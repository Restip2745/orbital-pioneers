import * as THREE from 'three'
import type { LocalTerrain } from '../sim/localTerrain'
import { latLonFromDir } from '../sim/geo'

/**
 * The ground of one base site as real geometry, a few kilometres across.
 *
 * The planet mesh is ~60 km a facet, so close up it is a flat plane with
 * relief painted on in shading. Here a polar grid (dense in the middle, where
 * the buildings are) is displaced by the site's LocalTerrain, then graded:
 * flat pads cut and filled under the buildings and road beds between them.
 * Toward the rim the relief fades to nothing, so it meets the planet mesh
 * (which cuts a hole where the patch lies).
 *
 * Built in the base group's frame (building units, +Y up), then baked into
 * the planet's own frame so it can use the planet material as is.
 */

/** Building units are 60 m. */
const UNIT_M = 60
const RINGS = 96
const SEGS = 192

export interface Pad {
  x: number
  z: number
  /** Floor level of the pad, building units. */
  y: number
  /** Cut and fill to the floor level (false: stands on piles over the slope). */
  graded: boolean
}

export interface RoadBed {
  ax: number; az: number; ay: number
  bx: number; bz: number; by: number
}

export class SitePatch {
  readonly mesh: THREE.Mesh
  /** Patch radius, building units. */
  readonly radius: number
  private raw: Float32Array
  private local: Float32Array
  /** Graded height of every grid point, as drawn. */
  private drawnY: Float32Array
  private pads: Pad[] = []
  private roads: RoadBed[] = []

  constructor(private readonly lt: LocalTerrain, private readonly frame: THREE.Matrix4, radiusM: number, material: THREE.Material) {
    this.radius = radiusM / UNIT_M
    const n = (RINGS + 1) * SEGS
    this.local = new Float32Array(n * 3)
    this.raw = new Float32Array(n)
    this.drawnY = new Float32Array(n)
    const rim = new Float32Array(n)
    const tint = new Float32Array(n)
    for (let i = 0; i <= RINGS; i++) {
      const f = i / RINGS
      const r = this.radius * f * f
      for (let j = 0; j < SEGS; j++) {
        const a = (j / SEGS) * Math.PI * 2
        const k = i * SEGS + j
        const x = Math.cos(a) * r, z = Math.sin(a) * r
        this.local[k * 3] = x
        this.local[k * 3 + 2] = z
        this.raw[k] = lt.heightM(x * UNIT_M, z * UNIT_M) / UNIT_M * this.fade(r)
        rim[k] = smooth(0.55, 0.95, f * f)
        tint[k] = 1 + (lt.albedo(x * UNIT_M, z * UNIT_M) - 1) * this.fade(r)
      }
    }
    const index: number[] = []
    for (let i = 0; i < RINGS; i++) {
      for (let j = 0; j < SEGS; j++) {
        const a = i * SEGS + j, b = i * SEGS + (j + 1) % SEGS
        const c = (i + 1) * SEGS + j, d = (i + 1) * SEGS + (j + 1) % SEGS
        if (i > 0) index.push(a, b, c)
        index.push(b, d, c)
      }
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3))
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3))
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2))
    geo.setAttribute('aRim', new THREE.BufferAttribute(rim, 1))
    geo.setAttribute('aTint', new THREE.BufferAttribute(tint, 1))
    geo.setIndex(index)
    this.mesh = new THREE.Mesh(geo, material)
    this.mesh.receiveShadow = true
    this.mesh.castShadow = true
    this.rebuild()
  }

  /** Relief fades out over the outer third, to meet the planet mesh flush. */
  private fade(r: number): number {
    return 1 - smooth(this.radius * 0.6, this.radius * 0.97, r)
  }

  /** Raw ground height (before grading) at a point, building units. */
  natural(x: number, z: number): number {
    return this.lt.heightM(x * UNIT_M, z * UNIT_M) / UNIT_M * this.fade(Math.hypot(x, z))
  }

  /** Ground height after grading, building units: what things stand on. */
  ground(x: number, z: number): number {
    return this.grade(x, z, this.natural(x, z))
  }

  /** Height of the drawn triangles at a point, building units: what thin things laid on the ground must follow. */
  drawn(x: number, z: number): number {
    const r = Math.hypot(x, z)
    if (r >= this.radius) return 0
    const i = Math.min(RINGS - 1, Math.floor(RINGS * Math.sqrt(r / this.radius)))
    const r0 = this.radius * (i / RINGS) ** 2, r1 = this.radius * ((i + 1) / RINGS) ** 2
    let a = Math.atan2(z, x) / (Math.PI * 2) * SEGS
    if (a < 0) a += SEGS
    const j = Math.floor(a) % SEGS, j1 = (j + 1) % SEGS
    const u = a - Math.floor(a), v = (r - r0) / (r1 - r0)
    const h = this.drawnY
    const A = h[i * SEGS + j], B = h[i * SEGS + j1], C = h[(i + 1) * SEGS + j], D = h[(i + 1) * SEGS + j1]
    // The same two triangles the mesh is made of.
    return u + v <= 1 ? A + (B - A) * u + (C - A) * v : D + (C - D) * (1 - u) + (B - D) * (1 - v)
  }

  private grade(x: number, z: number, h: number): number {
    // Road beds first, so a pad wins where a road meets its building.
    for (const r of this.roads) {
      const dx = r.bx - r.ax, dz = r.bz - r.az
      const L2 = dx * dx + dz * dz
      const t = Math.max(0, Math.min(1, ((x - r.ax) * dx + (z - r.az) * dz) / Math.max(1e-9, L2)))
      const d = Math.hypot(x - (r.ax + dx * t), z - (r.az + dz * t))
      if (d > 0.45) continue
      const w = 1 - smooth(0.14, 0.45, d)
      h += (r.ay + (r.by - r.ay) * t - h) * w
    }
    for (const p of this.pads) {
      if (!p.graded) continue
      const d = Math.max(Math.abs(x - p.x), Math.abs(z - p.z))
      if (d > 0.75) continue
      // Cut-and-fill batters around the pad: about 1:2, then natural ground.
      const w = 1 - smooth(0.5, 0.75, d)
      h += (p.y - h) * w
    }
    return h
  }

  /** New layout: re-grade the pads and road beds. */
  setLayout(pads: Pad[], roads: RoadBed[]): void {
    this.pads = pads
    this.roads = roads
    this.rebuild()
  }

  private rebuild(): void {
    const geo = this.mesh.geometry
    const pos = geo.attributes.position as THREE.BufferAttribute
    const uv = geo.attributes.uv as THREE.BufferAttribute
    const v = new THREE.Vector3()
    let prevU = 0
    for (let k = 0; k < pos.count; k++) {
      const x = this.local[k * 3], z = this.local[k * 3 + 2]
      const y = this.grade(x, z, this.raw[k])
      this.drawnY[k] = y
      v.set(x, y, z).applyMatrix4(this.frame)
      pos.setXYZ(k, v.x, v.y, v.z)
      const { lat, lon } = latLonFromDir(v.x, v.y, v.z)
      let u = lon / (Math.PI * 2)
      u -= Math.floor(u)
      // Keep the patch on one side of the map seam.
      if (k > 0 && Math.abs(u - prevU) > 0.5) u += u < prevU ? 1 : -1
      prevU = u
      uv.setXY(k, u, lat / Math.PI + 0.5)
    }
    pos.needsUpdate = true
    uv.needsUpdate = true
    geo.computeVertexNormals()
    geo.computeBoundingSphere()
  }

  dispose(): void {
    this.mesh.geometry.dispose()
  }
}

function smooth(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
