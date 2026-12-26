import * as THREE from 'three'
import type { PlanetArchetype } from '../data/types'
import { terrainKind } from '../sim/localTerrain'
import { Rng, hashSeed } from '../sim/rng'
import type { SitePatch } from './sitePatch'

/**
 * Loose rocks and blocks lying round a site as real bodies, so the ground has
 * outlines and shadows of its own next to the buildings. Many small ones, a few
 * the size of a truck, in drifts; none on pads and roads. Shapes by world:
 * angular basalt, shattered ice, rounded ice cobbles, weathered boulders.
 */

const UNIT_M = 60
/** How far out they lie, metres. */
const REACH_M = 650

interface RockLook {
  /** How many at full quality; metres across: smallest, largest. */
  count: number
  size: [number, number]
  /** 0 broken … 1 river-worn. */
  round: number
  /** Colour against the ground's. */
  tint: [number, number, number]
}

const LOOKS: Record<ReturnType<typeof terrainKind>, RockLook> = {
  rocky: { count: 1500, size: [0.45, 7], round: 0, tint: [0.72, 0.64, 0.62] },
  superEarth: { count: 1100, size: [0.45, 5], round: 0.55, tint: [1.25, 1.25, 1.25] },
  iceShell: { count: 750, size: [0.4, 8], round: 0, tint: [1.02, 1.12, 1.25] },
  methaneSea: { count: 900, size: [0.3, 2.2], round: 1, tint: [2.4, 2.2, 1.95] },
  tidalLock: { count: 1300, size: [0.45, 6], round: 0.15, tint: [0.95, 0.88, 0.88] },
  lunar: { count: 1000, size: [0.4, 6], round: 0.25, tint: [1.22, 1.21, 1.19] },
  ocean: { count: 0, size: [0.4, 1], round: 1, tint: [1, 1, 1] },
}

/** A few shapes per world, each about 1 across. */
function shapes(round: number, seed: number, low: boolean): THREE.BufferGeometry[] {
  const rng = new Rng(seed)
  return Array.from({ length: 4 }, () => {
    const geo = new THREE.IcosahedronGeometry(0.5, low || round < 0.4 ? 1 : 2)
    const pos = geo.attributes.position as THREE.BufferAttribute
    // Broken faces: planes that slice the ball.
    const cuts = Array.from({ length: 9 }, () => {
      const n = new THREE.Vector3(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).normalize()
      return { n, d: rng.range(0.24, 0.42) }
    })
    const flat = new THREE.Vector3(1, rng.range(0.55, 0.8), rng.range(0.7, 1))
    const v = new THREE.Vector3()
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i)
      const o = v.clone()
      for (const c of cuts) {
        const over = v.dot(c.n) - c.d
        if (over > 0) v.addScaledVector(c.n, -over)
      }
      v.lerp(o, round * 0.85).multiply(flat)
      pos.setXYZ(i, v.x, v.y, v.z)
    }
    if (round > 0.4) {
      // Icosahedron faces share no vertices: average the normals by direction for a smooth stone.
      geo.computeVertexNormals()
      const nor = geo.attributes.normal as THREE.BufferAttribute
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).divide(flat).normalize().divide(flat).normalize()
        nor.setXYZ(i, v.x, v.y, v.z)
      }
    } else geo.computeVertexNormals()
    return geo
  })
}

const shapeCache = new Map<string, THREE.BufferGeometry[]>()

export class GroundRocks {
  readonly group = new THREE.Group()
  private readonly spots: { x: number; z: number; s: number; q: THREE.Quaternion; shape: number; shade: number }[] = []
  private readonly meshes: THREE.InstancedMesh[] = []
  private readonly mat: THREE.MeshStandardMaterial

  /**
   * In the site's own frame (building units). `ground` is the linear colour of the map there;
   * `clearM` keeps the middle free of anything taller than a boot (people walk there).
   */
  constructor(planet: PlanetArchetype, private readonly patch: SitePatch, ground: THREE.Color, seed: string, low: boolean, clearM = 0) {
    const kind = terrainKind(planet)
    const look = LOOKS[kind]
    const geos = shapeCache.get(`${kind}:${low}`) ?? shapes(look.round, 77, low)
    shapeCache.set(`${kind}:${low}`, geos)
    const rng = new Rng(hashSeed(`${seed}:rocks`))
    const drifts = Array.from({ length: 26 }, () => {
      const a = rng.range(0, Math.PI * 2), r = REACH_M * Math.sqrt(rng.next())
      return { x: Math.cos(a) * r, z: Math.sin(a) * r, w: rng.range(18, 90) }
    })
    const n = Math.round(look.count * (low ? 0.35 : 1))
    for (let i = 0; i < n; i++) {
      let x: number, z: number
      if (rng.next() < 0.6) {
        const d = drifts[Math.floor(rng.next() * drifts.length)]
        const a = rng.range(0, Math.PI * 2), r = d.w * Math.sqrt(-Math.log(1 - 0.98 * rng.next()))
        x = d.x + Math.cos(a) * r
        z = d.z + Math.sin(a) * r
      } else {
        const a = rng.range(0, Math.PI * 2), r = REACH_M * Math.pow(rng.next(), 0.75)
        x = Math.cos(a) * r
        z = Math.sin(a) * r
      }
      // Rock sizes follow a power law: each doubling is several times rarer.
      const s = Math.min(look.size[1], look.size[0] * Math.pow(1 - rng.next(), -1 / 2.1))
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rng.range(-0.35, 0.35), rng.range(0, Math.PI * 2), rng.range(-0.35, 0.35)))
      const shape = Math.floor(rng.next() * geos.length), shade = rng.range(0.75, 1.2)
      if (Math.hypot(x, z) < clearM && s > 0.6) continue
      this.spots.push({ x: x / UNIT_M, z: z / UNIT_M, s: s / UNIT_M, q, shape, shade })
    }
    this.mat = new THREE.MeshStandardMaterial({ color: ground.clone().multiply(new THREE.Color(...look.tint)), roughness: 0.95, metalness: 0 })
    geos.forEach((g, k) => {
      const count = this.spots.filter(p => p.shape === k).length
      const m = new THREE.InstancedMesh(g, this.mat, Math.max(1, count))
      m.castShadow = m.receiveShadow = true
      m.frustumCulled = false
      this.meshes.push(m)
      this.group.add(m)
    })
    this.place()
  }

  /** Set the rocks on the ground as it now is; those in the way of building are gone. */
  place(): void {
    const at = this.meshes.map(() => 0)
    const m = new THREE.Matrix4(), p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color()
    for (const r of this.spots) {
      if (this.patch.worked(r.x, r.z) > 0.05) continue
      p.set(r.x, this.patch.ground(r.x, r.z) + r.s * 0.12, r.z)
      m.compose(p, r.q, s.setScalar(r.s))
      const mesh = this.meshes[r.shape], i = at[r.shape]++
      mesh.setMatrixAt(i, m)
      mesh.setColorAt(i, c.setScalar(r.shade))
    }
    this.meshes.forEach((mesh, k) => {
      mesh.count = at[k]
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    })
  }

  dispose(): void {
    for (const m of this.meshes) m.dispose()
    this.mat.dispose()
  }
}
