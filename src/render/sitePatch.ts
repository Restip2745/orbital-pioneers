import * as THREE from 'three'
import type { LocalTerrain } from '../sim/localTerrain'
import type { MeshGround } from './planetMesh'

/**
 * The ground round one site as real geometry, out to the horizon.
 *
 * The planet mesh is ~60 km a facet, so close up it is a flat plane with
 * relief painted on in shading. Two polar grids lie over it here:
 *   - the near ground (3 km), dense in the middle where the buildings are:
 *     the site's LocalTerrain, graded with flat pads under the buildings and
 *     road beds between them;
 *   - the country round it (to ~30 km), which carries that ground on and adds
 *     the hills, mesas, ridges or dunes that stand on the horizon.
 * Every point is laid on the drawn planet face under it and the relief fades to
 * nothing at the rim, so the patch runs into the planet mesh (which cuts a hole
 * where it lies) without an edge.
 *
 * Vertices are kept relative to the site, in planet axes: as positions on the
 * unit sphere they would be rounded to steps of about 30 cm, which showed as
 * dark speckle on the ground in low sun.
 */

/** Building units are 60 m. */
const UNIT_M = 60
/** Radius of the near ground, building units (3 km). */
const NEAR = 3000 / UNIT_M
/** Height of a site's frame over the planet face (SceneView.placeOnGround), building units. */
const SITE_LIFT = 0.5 / UNIT_M
const RINGS = 96
const SEGS = 192
/** The country round it: twice the segments, rings growing with distance. */
const FAR_RINGS = 60
const FAR_SEGS = SEGS * 2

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

/** One polar grid: `rings`+1 circles of `segs` points. */
interface Grid {
  rings: number
  segs: number
  /** Site-frame x, z of each point, building units. */
  xz: Float32Array
  /** Relief above the planet face, before grading and after, building units. */
  raw: Float32Array
  h: Float32Array
  /** Radius of each circle, and height of each point as drawn (site frame), building units. */
  radii: Float32Array
  y: Float32Array
  /** The planet face there, relative to the site (planet axes, planet radii), and its drawn normal. */
  base: Float32Array
  nor: Float32Array
  geo: THREE.BufferGeometry
}

export interface PatchOptions {
  /** Radius of the whole patch, metres. */
  radiusM: number
  /** Radius kept level for people who walk on the bare planet face, metres (recon sites). */
  flatM?: number
}

export class SitePatch {
  /** Both grids, placed at the site; add to the planet group. */
  readonly group = new THREE.Group()
  readonly near: THREE.Mesh
  /** Patch radius, building units. */
  readonly radius: number
  /** The site's frame (building units → planet frame). */
  private readonly inv: THREE.Matrix4
  private readonly unit: number
  private readonly grids: Grid[] = []
  private pads: Pad[] = []
  private roads: RoadBed[] = []
  /** Ground worn bare by the haul trucks, by road: circles, building units. */
  private tracks = new Map<number, { x: number; z: number; r: number }[]>()
  private work: Generator<void, void, void> | null
  private readonly flat: number

  constructor(private readonly lt: LocalTerrain, private readonly frame: THREE.Matrix4, private readonly face: MeshGround, private readonly material: THREE.Material, opts: PatchOptions) {
    this.radius = Math.max(NEAR * 1.3, opts.radiusM / UNIT_M)
    this.flat = (opts.flatM ?? 0) / UNIT_M
    this.inv = frame.clone().invert()
    this.unit = new THREE.Vector3().setFromMatrixScale(frame).x
    this.group.position.setFromMatrixPosition(frame)
    this.near = new THREE.Mesh(new THREE.BufferGeometry(), material)
    this.work = this.build()
  }

  /** All built and in place. */
  get ready(): boolean {
    return this.work === null
  }

  /** Build a little more, for about `ms` milliseconds. True once it is all there. */
  step(ms: number): boolean {
    const end = performance.now() + ms
    while (this.work) {
      if (this.work.next().done) this.work = null
      if (performance.now() > end) break
    }
    return this.ready
  }

  private *build(): Generator<void, void, void> {
    const near = yield* this.grid(RINGS, SEGS, i => NEAR * (i / RINGS) ** 2)
    const far = yield* this.grid(FAR_RINGS, FAR_SEGS, i => i >= FAR_RINGS - 1 ? this.radius * (i === FAR_RINGS ? 1 : 0.999) : NEAR * (this.radius / NEAR) ** (i / (FAR_RINGS - 1)))
    // Where the two meet, the far grid's extra points lie on the near grid's edges: no cracks.
    for (let j = 1; j < FAR_SEGS; j += 2) far.raw[j] = (far.raw[j - 1] + far.raw[(j + 1) % FAR_SEGS]) / 2
    this.grids.push(near, far)
    this.shape(near)
    yield
    this.shape(far)
    this.near.geometry = near.geo
    this.near.receiveShadow = this.near.castShadow = true
    const out = new THREE.Mesh(far.geo, this.material)
    out.receiveShadow = true
    this.group.add(this.near, out)
  }

  private *grid(rings: number, segs: number, radiusAt: (i: number) => number): Generator<void, Grid, void> {
    const n = (rings + 1) * segs
    const g: Grid = {
      rings, segs,
      xz: new Float32Array(n * 2), raw: new Float32Array(n), h: new Float32Array(n),
      radii: Float32Array.from({ length: rings + 1 }, (_, i) => radiusAt(i)), y: new Float32Array(n),
      base: new Float32Array(n * 3), nor: new Float32Array(n * 3),
      geo: new THREE.BufferGeometry(),
    }
    const uv = new Float32Array(n * 2)
    const tint = new Float32Array(n)
    const p = new THREE.Vector3(), normal = new THREE.Vector3()
    const o = this.group.position
    let prevU = 0
    for (let i = 0; i <= rings; i++) {
      const r = radiusAt(i)
      for (let j = 0; j < segs; j++) {
        const a = (j / segs) * Math.PI * 2
        const k = i * segs + j
        const x = Math.cos(a) * r, z = Math.sin(a) * r
        g.xz[k * 2] = x
        g.xz[k * 2 + 1] = z
        g.raw[k] = this.natural(x, z)
        tint[k] = 1 + (this.lt.albedo(x * UNIT_M, z * UNIT_M) - 1) * this.fade(r)
        p.set(x, 0, z).applyMatrix4(this.frame).normalize()
        const R = this.face.at(p.x, p.y, p.z, normal)
        g.nor.set([normal.x, normal.y, normal.z], k * 3)
        g.base.set([p.x * R - o.x, p.y * R - o.y, p.z * R - o.z], k * 3)
        // The planet's own map coordinates (three.js sphere: x = -cos, z = sin).
        let u = Math.atan2(p.z, -p.x) / (Math.PI * 2)
        u -= Math.floor(u)
        if (k > 0 && Math.abs(u - prevU) > 0.5) u += u < prevU ? 1 : -1 // one side of the map seam
        prevU = u
        uv[k * 2] = u
        uv[k * 2 + 1] = Math.asin(Math.max(-1, Math.min(1, p.y))) / Math.PI + 0.5
      }
      if (i % 4 === 3) yield
    }
    const index: number[] = []
    for (let i = 0; i < rings; i++) {
      for (let j = 0; j < segs; j++) {
        const a = i * segs + j, b = i * segs + (j + 1) % segs
        const c = (i + 1) * segs + j, d = (i + 1) * segs + (j + 1) % segs
        if (radiusAt(i) > 0) index.push(a, b, c)
        index.push(b, d, c)
      }
    }
    g.geo.setIndex(index)
    g.geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3))
    g.geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3))
    g.geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
    g.geo.setAttribute('aTint', new THREE.BufferAttribute(tint, 1))
    g.geo.setAttribute('aGeo', new THREE.BufferAttribute(new Float32Array(n * 4), 4))
    yield
    return g
  }

  /** Relief fades out toward the rim, to meet the planet mesh flush. */
  private fade(r: number): number {
    return 1 - smooth(this.radius * 0.7, this.radius * 0.96, r)
  }

  /** Raw ground height (before grading) at a point, building units. */
  natural(x: number, z: number): number {
    const r = Math.hypot(x, z)
    if (r >= this.radius) return 0
    const h = (this.lt.heightM(x * UNIT_M, z * UNIT_M) + this.lt.farM(x * UNIT_M, z * UNIT_M)) / UNIT_M * this.fade(r)
    return this.flat ? h * smooth(this.flat, this.flat * 2.4, r) : h
  }

  /** Ground height after grading, building units: what things stand on. */
  ground(x: number, z: number): number {
    return this.grade(x, z, this.natural(x, z))
  }

  /** Height of the drawn triangles at a point (site frame, building units): what thin things laid on the ground must follow. Undefined outside the patch or before it is built. */
  drawn(x: number, z: number): number | undefined {
    const r = Math.hypot(x, z)
    if (!this.ready || r >= this.radius * 0.999) return undefined
    const { rings, segs, radii, y } = this.grids[r < NEAR ? 0 : 1]
    let i = 0, hi = rings
    while (hi - i > 1) { const m = (i + hi) >> 1; if (radii[m] <= r) i = m; else hi = m }
    let a = Math.atan2(z, x) / (Math.PI * 2) * segs
    if (a < 0) a += segs
    const j = Math.floor(a) % segs, j1 = (j + 1) % segs
    const u = a - Math.floor(a), v = (r - radii[i]) / (radii[i + 1] - radii[i])
    const A = y[i * segs + j], B = y[i * segs + j1], C = y[(i + 1) * segs + j], D = y[(i + 1) * segs + j1]
    // The same two triangles the mesh is made of.
    return u + v <= 1 ? A + (B - A) * u + (C - A) * v : D + (C - D) * (1 - u) + (B - D) * (1 - v)
  }

  /** The drawn ground under a planet-frame point lying on the planet face, in the planet frame. Undefined outside the patch. */
  drawnUnder(p: THREE.Vector3): THREE.Vector3 | undefined {
    const l = p.clone().applyMatrix4(this.inv)
    const y = this.drawn(l.x, l.z)
    return y === undefined ? undefined : l.setY(y).applyMatrix4(this.frame)
  }

  /** Distance from the planet's centre (planet radii) of the ground under a planet-frame point, or 0 outside the patch. */
  radiusUnder(p: THREE.Vector3): number {
    const q = p.clone().normalize()
    const R = this.face.at(q.x, q.y, q.z)
    const l = q.clone().multiplyScalar(R).applyMatrix4(this.inv)
    if (Math.hypot(l.x, l.z) >= this.radius) return 0
    return R + this.ground(l.x, l.z) * this.unit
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

  /** How worked a spot is by building: 1 on a pad or road, 0 on open ground. */
  worked(x: number, z: number): number {
    let w = 0
    for (const r of this.roads) {
      const dx = r.bx - r.ax, dz = r.bz - r.az
      const t = Math.max(0, Math.min(1, ((x - r.ax) * dx + (z - r.az) * dz) / Math.max(1e-9, dx * dx + dz * dz)))
      w = Math.max(w, 1 - smooth(0.1, 0.3, Math.hypot(x - (r.ax + dx * t), z - (r.az + dz * t))))
    }
    for (const p of this.pads) w = Math.max(w, 1 - smooth(0.55, 0.9, Math.max(Math.abs(x - p.x), Math.abs(z - p.z))))
    for (const track of this.tracks.values()) for (const t of track) if (Math.hypot(x - t.x, z - t.z) < t.r) return 1
    return w
  }

  /** Keep a haul road and its loading ground clear of rocks. */
  setTrack(road: number, track: { x: number; z: number; r: number }[]): void {
    this.tracks.set(road, track)
  }

  /** New layout: re-grade the pads and road beds. */
  setLayout(pads: Pad[], roads: RoadBed[]): void {
    this.pads = pads
    this.roads = roads
    if (this.grids.length) this.shape(this.grids[0])
  }

  /** Heights, positions, normals and the shader's ground data (aGeo) of one grid. */
  private shape(g: Grid): void {
    const { rings, segs, xz, raw, h } = g
    const pos = g.geo.attributes.position as THREE.BufferAttribute
    const nor = g.geo.attributes.normal as THREE.BufferAttribute
    const geoA = g.geo.attributes.aGeo as THREE.BufferAttribute
    const n = raw.length
    for (let k = 0; k < n; k++) h[k] = this.grade(xz[k * 2], xz[k * 2 + 1], raw[k])
    // The site's axes in planet axes.
    const e = this.frame.elements
    const ax = new THREE.Vector3(e[0], e[1], e[2]).normalize(), az = new THREE.Vector3(e[8], e[9], e[10]).normalize()
    const up = new THREE.Vector3(e[4], e[5], e[6]).normalize()
    const N = new THREE.Vector3()
    for (let i = 0; i <= rings; i++) {
      const i0 = Math.max(0, i - 1), i1 = Math.min(rings, i + 1)
      for (let j = 0; j < segs; j++) {
        const k = i * segs + j
        const x = xz[k * 2], z = xz[k * 2 + 1], r = Math.hypot(x, z)
        // Gradient of the height, along the ring and across it.
        let gx = 0, gz = 0, hollow = 0
        if (r > 0) {
          const ka = i0 * segs + j, kb = i1 * segs + j
          const ra = Math.hypot(xz[ka * 2], xz[ka * 2 + 1]), rb = Math.hypot(xz[kb * 2], xz[kb * 2 + 1])
          // At the seam between the grids, measure across it (the two must agree there).
          const seam = (i === 0 || i === rings) && r < this.radius * 0.99
          const cx = x / r, cz = z / r
          const step = r * (Math.PI * 2 / SEGS)
          const dr = seam
            ? (this.natural(x + cx * step, z + cz * step) - this.natural(x - cx * step, z - cz * step)) / (2 * step)
            : (h[kb] - h[ka]) / Math.max(1e-9, rb - ra)
          const jp = i * segs + (j + 1) % segs, jm = i * segs + (j + segs - 1) % segs
          const da = seam
            ? (this.natural(x - cz * step, z + cx * step) - this.natural(x + cz * step, z - cx * step)) / (2 * step)
            : (h[jp] - h[jm]) / (2 * r * Math.sin(Math.PI * 2 / segs))
          gx = dr * cx - da * cz
          gz = dr * cz + da * cx
          hollow = ((h[ka] + h[kb] + h[jp] + h[jm]) / 4 - h[k]) / Math.max(0.2, r * 0.03)
        }
        // Tilt the planet's own drawn normal by the relief, so the light carries on across the rim.
        N.fromArray(g.nor, k * 3).addScaledVector(ax, -gx).addScaledVector(az, -gz).normalize()
        nor.setXYZ(k, N.x, N.y, N.z)
        // The site's frame floats a hand's breadth over the face; the rim dips under the planet mesh.
        const lift = (h[k] + (r > this.radius * 0.9995 ? -0.5 : SITE_LIFT * this.fade(r))) * this.unit
        g.y[k] = (g.base[k * 3] * up.x + g.base[k * 3 + 1] * up.y + g.base[k * 3 + 2] * up.z + lift) / this.unit
        pos.setXYZ(k, g.base[k * 3] + up.x * lift, g.base[k * 3 + 1] + up.y * lift, g.base[k * 3 + 2] + up.z * lift)
        // Slope, hollow (+) or crest (−), height in metres, and the finest wavelength the grid itself carries (m).
        const carried = Math.max(250, r * UNIT_M * (Math.PI * 2 / segs) * 3) / Math.max(0.001, this.fade(r) * (this.flat ? smooth(this.flat, this.flat * 2.4, r) : 1))
        geoA.setXYZW(k, Math.hypot(gx, gz), Math.max(-1, Math.min(1, hollow)), h[k] * UNIT_M, Math.min(1e6, carried))
      }
    }
    pos.needsUpdate = nor.needsUpdate = geoA.needsUpdate = true
    g.geo.computeBoundingSphere()
  }

  dispose(): void {
    this.work = null
    for (const g of this.grids) g.geo.dispose()
    this.material.dispose()
  }
}

function smooth(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
