import * as THREE from 'three'
import { cloneModel } from './assets'

/**
 * Ground-base dressing that is not a building itself: the roads, pipelines and
 * pressurised walkways that join neighbouring buildings, and the working
 * construction site (foundation, rising structure, tower crane, work rovers)
 * of a building that is still going up. Units are building units (1 ≈ 60 m),
 * in the base group's frame (+Y up).
 */

/** Building types people walk between in shirt sleeves: these get walkway tubes. */
const PRESSURISED = new Set([
  'outpost', 'habitat', 'berm', 'greenhouse', 'gestation', 'lab', 'fab', 'robotworks', 'cleanroom', 'depot', 'atmo', 'arkhull',
])

export interface SiteSlot {
  uid: number
  def: string
  done: boolean
  /** Grid position in the base's frame. */
  x: number
  z: number
}

const roadMat = new THREE.MeshStandardMaterial({ color: 0x5c534c, roughness: 1 })
const roadEdgeMat = new THREE.MeshStandardMaterial({ color: 0x7a6e64, roughness: 1 })
const pipeMat = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, metalness: 0.7, roughness: 0.4 })
const pipeHotMat = new THREE.MeshStandardMaterial({ color: 0xc99a3c, metalness: 0.9, roughness: 0.3 })
const tubeMat = new THREE.MeshStandardMaterial({ color: 0xe6e3dc, metalness: 0.1, roughness: 0.6 })
const collarMat = new THREE.MeshStandardMaterial({ color: 0x44484e, metalness: 0.6, roughness: 0.5 })
const lampMat = new THREE.MeshBasicMaterial({ color: 0xffc070 })
const trestleMat = new THREE.MeshStandardMaterial({ color: 0x44484e, metalness: 0.6, roughness: 0.5 })

const unitBox = new THREE.BoxGeometry(1, 1, 1)
const unitCyl = new THREE.CylinderGeometry(1, 1, 1, 12)
unitCyl.rotateZ(Math.PI / 2) // along X

/**
 * Half-width of a building's footprint where links meet it (building units).
 * The landed ark stands in a cleared ring: its links end at its ground airlocks.
 */
const ARK_REACH = 1.12
function reach(s: SiteSlot): number {
  return s.def === 'arkhull' ? ARK_REACH : 0.38
}

/** A link joins each building to the neighbour nearest the base centre (a tree, so no doubled roads). */
export function siteLinks(slots: SiteSlot[]): [SiteSlot, SiteSlot][] {
  const byPos = new Map(slots.map(s => [key(s.x, s.z), s]))
  const step = 1.25
  const out: [SiteSlot, SiteSlot][] = []
  // The landed ark leaves the first ring empty: the next ring reaches across to it along the axes.
  const hub = slots.find(s => s.def === 'arkhull' && s.x === 0 && s.z === 0)
  for (const s of slots) {
    const here = Math.abs(s.x) + Math.abs(s.z)
    let best: SiteSlot | undefined
    if (hub && s !== hub && (s.x === 0 || s.z === 0) && Math.abs(here - 2 * step) < 1e-6) { out.push([s, hub]); continue }
    for (const [dx, dz] of [[step, 0], [-step, 0], [0, step], [0, -step]]) {
      const n = byPos.get(key(s.x + dx, s.z + dz))
      if (!n) continue
      const d = Math.abs(n.x) + Math.abs(n.z)
      if (d >= here - 1e-6) continue
      if (!best || d < Math.abs(best.x) + Math.abs(best.z) || (d === Math.abs(best.x) + Math.abs(best.z) && n.uid < best.uid)) best = n
    }
    if (best) out.push([s, best])
  }
  return out
}

function key(x: number, z: number): string {
  return `${Math.round(x * 4)},${Math.round(z * 4)}`
}

/** Roads always (graded first); pipes once both ends work; a walkway tube between two pressurised buildings. */
export function buildLinks(slots: SiteSlot[]): THREE.Group {
  const g = new THREE.Group()
  for (const [a, b] of siteLinks(slots)) {
    const dx = b.x - a.x, dz = b.z - a.z
    const len = Math.hypot(dx, dz)
    const ux = dx / len, uz = dz / len
    const yaw = Math.atan2(-uz, ux)
    const mid = (k: number) => new THREE.Vector3(a.x + dx * k, 0, a.z + dz * k)
    // Road: compacted regolith with lighter shoulders, centre to centre (to the airlock for the ark).
    const roadLen = len - (b.def === 'arkhull' ? reach(b) - 0.08 : 0)
    const roadMid = mid(roadLen / 2 / len)
    const road = new THREE.Mesh(unitBox, roadMat)
    road.scale.set(roadLen, 0.006, 0.18)
    road.position.copy(roadMid).setY(0.003)
    road.rotation.y = yaw
    g.add(road)
    for (const side of [-1, 1]) {
      const edge = new THREE.Mesh(unitBox, roadEdgeMat)
      edge.scale.set(roadLen, 0.004, 0.03)
      edge.position.copy(roadMid).add(new THREE.Vector3(-uz, 0, ux).multiplyScalar(side * 0.105)).setY(0.002)
      edge.rotation.y = yaw
      g.add(edge)
    }
    if (!a.done || !b.done) continue
    // The gap between the two footprints (buildings are about 1 wide on a 1.25 grid), plus a little into each.
    const ra = reach(a), rb = reach(b)
    const span = len - ra - rb
    const centre = mid((ra + span / 2) / len)
    const side = new THREE.Vector3(-uz, 0, ux)
    // Utility pipes on low trestles: water/fuel (white-grey) and a hot loop (gold).
    for (const [off, mat, r] of [[0.13, pipeMat, 0.012], [0.16, pipeHotMat, 0.009]] as const) {
      const p = new THREE.Mesh(unitCyl, mat)
      p.scale.set(span, r, r)
      p.position.copy(centre).addScaledVector(side, off).setY(0.05)
      p.rotation.y = yaw
      g.add(p)
    }
    for (const k of [-0.3, 0, 0.3]) {
      const t = new THREE.Mesh(unitBox, trestleMat)
      t.scale.set(0.012, 0.05, 0.06)
      t.position.copy(centre).addScaledVector(new THREE.Vector3(ux, 0, uz), k * span).addScaledVector(side, 0.145).setY(0.025)
      t.rotation.y = yaw
      g.add(t)
    }
    if (PRESSURISED.has(a.def) && PRESSURISED.has(b.def)) {
      const tube = new THREE.Mesh(unitCyl, tubeMat)
      tube.scale.set(span, 0.05, 0.05)
      tube.position.copy(centre).setY(0.06)
      tube.rotation.y = yaw
      g.add(tube)
      for (const k of [-0.5, 0, 0.5]) {
        const c = new THREE.Mesh(unitCyl, collarMat)
        c.scale.set(0.02, 0.056, 0.056)
        c.position.copy(centre).addScaledVector(new THREE.Vector3(ux, 0, uz), k * span).setY(0.06)
        c.rotation.y = yaw
        g.add(c)
      }
      for (const k of [-0.25, 0.25]) {
        const l = new THREE.Mesh(unitBox, lampMat)
        l.scale.set(0.03, 0.012, 0.004)
        l.position.copy(centre).addScaledVector(new THREE.Vector3(ux, 0, uz), k * span).addScaledVector(side, 0.05).setY(0.07)
        l.rotation.y = yaw
        g.add(l)
      }
    }
  }
  g.traverse(o => { o.castShadow = false })
  return g
}

// ── Construction site ─────────────────────────────────────────────────────

const slabMat = new THREE.MeshStandardMaterial({ color: 0x6a645e, roughness: 0.95 })
const stakeMat = new THREE.MeshBasicMaterial({ color: 0xffb040 })
const cageMat = new THREE.LineBasicMaterial({ color: 0xffcc55, transparent: true, opacity: 0.55 })

/** Rovers on site are drawn this many times life size so they read at base zoom. */
const ROVER_SCALE = 4 / 60

/**
 * A building that is still going up: its structure is revealed from the ground
 * up as progress climbs (a clipping plane at the current height), on a
 * foundation slab, under a scaffold cage, with a slewing tower crane and a
 * couple of work rovers driving around the site.
 */
export class ConstructionSite {
  private readonly plane = new THREE.Plane()
  private readonly added: THREE.Object3D[] = []
  private readonly swapped: { mesh: THREE.Mesh; material: THREE.Material | THREE.Material[] }[] = []
  private readonly height: number
  private readonly jib?: THREE.Object3D
  private readonly rovers: THREE.Object3D[] = []
  private readonly cage: THREE.LineSegments
  /** Offset into the work cycle, game seconds, so sites don't move in step. */
  private readonly t0 = Math.random() * 3600

  constructor(private readonly obj: THREE.Object3D) {
    // Height of the structure (above ground) from the model's own bounds.
    const box = new THREE.Box3()
    obj.updateMatrixWorld(true)
    const inv = obj.matrixWorld.clone().invert()
    obj.traverse(o => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      m.geometry.computeBoundingBox()
      box.union(m.geometry.boundingBox!.clone().applyMatrix4(m.matrixWorld).applyMatrix4(inv))
    })
    this.height = Math.max(0.15, box.isEmpty() ? 0.4 : box.max.y)
    // Give the structure its own materials, clipped at the build height.
    obj.traverse(o => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      this.swapped.push({ mesh: m, material: m.material })
      const clip = (mat: THREE.Material) => { const c = mat.clone(); c.clippingPlanes = [this.plane]; c.clipShadows = true; return c }
      m.material = Array.isArray(m.material) ? m.material.map(clip) : clip(m.material)
    })
    // Foundation slab and corner stakes.
    const slab = new THREE.Mesh(unitBox, slabMat)
    slab.scale.set(0.98, 0.012, 0.98)
    slab.position.y = 0.006
    this.add(slab)
    for (const [x, z] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]) {
      const s = new THREE.Mesh(unitBox, stakeMat)
      s.scale.set(0.015, 0.05, 0.015)
      s.position.set(x, 0.025, z)
      this.add(s)
    }
    // Scaffold cage around the whole intended volume.
    const h = this.height + 0.05
    this.cage = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(0.9, h, 0.9, 3, Math.max(2, Math.round(h / 0.15)), 3)), cageMat)
    this.cage.position.y = h / 2
    this.add(this.cage)
    // Tower crane at a corner, tall enough to clear the building.
    const mast = cloneModel('CraneMast')
    const jib = cloneModel('CraneJib')
    if (mast && jib) {
      const crane = new THREE.Group()
      const k = Math.max(1, (this.height + 0.25) / 0.9)
      crane.add(mast)
      jib.position.y = 0.9
      crane.add(jib)
      crane.scale.setScalar(k)
      crane.position.set(0.56, 0, 0.56)
      this.add(crane)
      this.jib = jib
    }
    for (let i = 0; i < 2; i++) {
      const r = cloneModel('Rover')
      if (!r) break
      r.scale.setScalar(ROVER_SCALE)
      this.add(r)
      this.rovers.push(r)
    }
  }

  private add(o: THREE.Object3D): void {
    o.userData.site = true
    this.obj.add(o)
    this.added.push(o)
  }

  /**
   * Show the structure up to `progress` (0–1). The first tenth is groundwork: only the slab.
   * `gameT` is the game clock (seconds): crane and rovers work at game pace, so they stop when paused.
   */
  update(progress: number, gameT: number): void {
    const built = Math.min(1, Math.max(0, (progress - 0.1) / 0.85))
    this.obj.updateMatrixWorld(true)
    const up = new THREE.Vector3(0, 1, 0).transformDirection(this.obj.matrixWorld)
    const at = this.obj.localToWorld(new THREE.Vector3(0, Math.max(0.002, built * this.height), 0))
    // Keep what is below the plane: normal points down.
    this.plane.setFromNormalAndCoplanarPoint(up.negate(), at)
    // Game seconds: the crane slews back and forth every ten minutes or so, a rover lap takes about four.
    const t = gameT + this.t0
    if (this.jib) this.jib.rotation.y = Math.sin(t * (Math.PI * 2 / 600)) * 1.6
    this.rovers.forEach((r, i) => {
      // Laps round the site, one each way, pausing now and then at the work face.
      const dir = i ? -1 : 1
      const a = dir * t * (Math.PI * 2 / 240) + i * Math.PI
      const R = 0.62 + 0.05 * Math.sin(t * (Math.PI * 2 / 90) + i)
      r.position.set(Math.cos(a) * R, 0, Math.sin(a) * R)
      r.rotation.y = -a + (dir > 0 ? Math.PI : 0)
    })
  }

  dispose(): void {
    for (const o of this.added) this.obj.remove(o)
    this.cage.geometry.dispose()
    for (const s of this.swapped) {
      const cur = s.mesh.material
      ;(Array.isArray(cur) ? cur : [cur]).forEach(m => m.dispose())
      s.mesh.material = s.material
    }
  }
}
