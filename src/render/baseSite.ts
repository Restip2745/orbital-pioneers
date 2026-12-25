import * as THREE from 'three'
import { cloneModel } from './assets'
import { seaBridge } from './seaPlatform'

/**
 * Ground-base dressing that is not a building itself: the roads, pipelines and
 * pressurised walkways that join neighbouring buildings, and the working
 * construction site (foundation, rising structure, tower crane, work rovers)
 * of a building that is still going up. Units are building units (1 ≈ 60 m),
 * in the base group's frame (+Y up).
 */

/** Building types people walk between in shirt sleeves: these get walkway tubes. */
const PRESSURISED = new Set([
  'outpost', 'habitat', 'berm', 'greenhouse', 'gestation', 'lab', 'fab', 'robotworks', 'cleanroom', 'depot', 'atmo', 'arkhull', 'workshop',
])

export interface SiteSlot {
  uid: number
  def: string
  done: boolean
  /** Grid position in the base's frame. */
  x: number
  z: number
  /** Ground level where links meet it (the site has relief). */
  y?: number
}

const roadMat = new THREE.MeshStandardMaterial({ color: 0x5c534c, roughness: 1 })
const roadEdgeMat = new THREE.MeshStandardMaterial({ color: 0x7a6e64, roughness: 1 })
/** Roads are packed from the local ground: grey on a moon, brownish elsewhere. */
export function setRoadGround(lunar: boolean): void {
  roadMat.color.setHex(lunar ? 0x565656 : 0x5c534c)
  roadEdgeMat.color.setHex(lunar ? 0x777674 : 0x7a6e64)
}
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

/**
 * A link joins each building to its nearest neighbour that is closer to the
 * base centre (a tree, so no doubled roads). Buildings go where the ground
 * allows, so a neighbour may be a diagonal or a few steps away.
 */
export function siteLinks(slots: SiteSlot[]): [SiteSlot, SiteSlot][] {
  const step = 1.25
  const out: [SiteSlot, SiteSlot][] = []
  // The landed ark leaves the first ring empty: the next ring reaches across to it along the axes.
  const hub = slots.find(s => s.def === 'arkhull' && s.x === 0 && s.z === 0)
  for (const s of slots) {
    const here = Math.hypot(s.x, s.z)
    if (hub && s !== hub && (s.x === 0 || s.z === 0) && Math.abs(here - 2 * step) < 1e-6) { out.push([s, hub]); continue }
    let best: SiteSlot | undefined, bestD = Infinity
    for (const n of slots) {
      if (n === s || Math.hypot(n.x, n.z) >= here - 1e-6) continue
      const d = Math.hypot(n.x - s.x, n.z - s.z)
      if (d < bestD - 1e-6 || (Math.abs(d - bestD) < 1e-6 && best && n.uid < best.uid)) { best = n; bestD = d }
    }
    if (best) out.push([s, best])
  }
  return out
}

/** Roads always (graded first); pipes once both ends work; a walkway tube between two pressurised buildings. Over the sea (`afloat`) the road is a bridge from deck to deck. */
export function buildLinks(slots: SiteSlot[], afloat = false): THREE.Group {
  const g = new THREE.Group()
  const X = new THREE.Vector3(1, 0, 0)
  for (const [a, b] of siteLinks(slots)) {
    const ay = a.y ?? 0, by = b.y ?? 0
    const dx = b.x - a.x, dz = b.z - a.z
    const len = Math.hypot(dx, dz)
    const ux = dx / len, uz = dz / len
    // Along the link, climbing or dropping with the graded road bed.
    const along = new THREE.Vector3(dx, by - ay, dz).normalize()
    const len3 = len / Math.max(1e-6, Math.hypot(along.x, along.z))
    const tilt = new THREE.Quaternion().setFromUnitVectors(X, along)
    const mid = (k: number) => new THREE.Vector3(a.x + dx * k, ay + (by - ay) * k, a.z + dz * k)
    const lay = (m: THREE.Object3D, at: THREE.Vector3, lift: number) => {
      m.position.copy(at).setY(at.y + lift)
      m.quaternion.copy(tilt)
      g.add(m)
    }
    if (afloat) {
      // From inside one deck's edge to inside the other's.
      const edge = (x: SiteSlot, room: number) => Math.min(room, x.def === 'arkhull' ? 1.7 : 0.3)
      const from = edge(a, len - 0.4), to = edge(b, len - from - 0.1)
      lay(seaBridge(len - from - to), mid((from + (len - from - to) / 2) / len), 0.002)
    }
    // Road: compacted regolith with lighter shoulders, centre to centre (to the airlock for the ark).
    const roadK = (len - (b.def === 'arkhull' ? reach(b) - 0.08 : 0)) / len
    const roadMid = mid(roadK / 2)
    const road = new THREE.Mesh(unitBox, afloat ? trestleMat : roadMat)
    road.scale.set(len3 * roadK, 0.006, 0.18)
    lay(road, roadMid, 0.003)
    const side = new THREE.Vector3(-uz, 0, ux)
    for (const sd of [-1, 1]) {
      const edge = new THREE.Mesh(unitBox, afloat ? collarMat : roadEdgeMat)
      edge.scale.set(len3 * roadK, 0.004, 0.03)
      lay(edge, roadMid.clone().addScaledVector(side, sd * 0.105), 0.002)
    }
    if (!a.done || !b.done) continue
    // The gap between the two footprints (buildings are about 1 wide on a 1.25 grid), plus a little into each.
    const ra = reach(a), rb = reach(b)
    const span = len - ra - rb
    if (span <= 0.02) continue
    const centre = mid((ra + span / 2) / len)
    const spanK = span / len
    // Utility pipes on low trestles: water/fuel (white-grey) and a hot loop (gold).
    for (const [off, mat, r] of [[0.13, pipeMat, 0.012], [0.16, pipeHotMat, 0.009]] as const) {
      const p = new THREE.Mesh(unitCyl, mat)
      p.scale.set(span * len3 / len, r, r)
      lay(p, centre.clone().addScaledVector(side, off), 0.05)
    }
    for (const k of [-0.3, 0, 0.3]) {
      const t = new THREE.Mesh(unitBox, trestleMat)
      t.scale.set(0.012, 0.05, 0.06)
      const at = mid((ra + span / 2) / len + k * spanK).addScaledVector(side, 0.145)
      t.position.copy(at).setY(at.y + 0.025)
      t.rotation.y = Math.atan2(-uz, ux)
      g.add(t)
    }
    if (PRESSURISED.has(a.def) && PRESSURISED.has(b.def)) {
      const tube = new THREE.Mesh(unitCyl, tubeMat)
      tube.scale.set(span * len3 / len, 0.05, 0.05)
      lay(tube, centre, 0.06)
      for (const k of [-0.5, 0, 0.5]) {
        const c = new THREE.Mesh(unitCyl, collarMat)
        c.scale.set(0.02, 0.056, 0.056)
        lay(c, mid((ra + span / 2) / len + k * spanK), 0.06)
      }
      for (const k of [-0.25, 0.25]) {
        const l = new THREE.Mesh(unitBox, lampMat)
        l.scale.set(0.03, 0.012, 0.004)
        lay(l, mid((ra + span / 2) / len + k * spanK).addScaledVector(side, 0.05), 0.07)
      }
    }
  }
  g.traverse(o => { o.castShadow = false })
  return g
}

const pileMat = new THREE.MeshStandardMaterial({ color: 0x6d6a66, metalness: 0.5, roughness: 0.6 })
const insulatedMat = new THREE.MeshStandardMaterial({ color: 0xd9dcd6, metalness: 0.1, roughness: 0.7 })
const deckMat = new THREE.MeshStandardMaterial({ color: 0x55524e, metalness: 0.4, roughness: 0.8 })

/**
 * Foundation for a building on a steep slope: a deck at floor level on piles
 * down to the ground at each corner (white lagging on ice, so the piles don't
 * melt their way into the shell). `drops` are the corner depths below the
 * floor, building units, in the order (−,−) (+,−) (+,+) (−,+).
 */
export function buildPiles(drops: number[], insulated: boolean): THREE.Group {
  const g = new THREE.Group()
  const deck = new THREE.Mesh(unitBox, deckMat)
  deck.scale.set(0.92, 0.025, 0.92)
  deck.position.y = -0.0125
  g.add(deck)
  const corners = [[-0.4, -0.4], [0.4, -0.4], [0.4, 0.4], [-0.4, 0.4]]
  corners.forEach(([x, z], i) => {
    const h = Math.max(0.03, drops[i] + 0.06)
    const p = new THREE.Mesh(unitCylY, insulated ? insulatedMat : pileMat)
    p.scale.set(0.035, h, 0.035)
    p.position.set(x, -h / 2, z)
    g.add(p)
  })
  // Cross-bracing on the two tallest sides.
  const tall = Math.max(...drops)
  if (tall > 0.12) {
    for (const [x0, z0, x1, z1] of [[-0.4, -0.4, 0.4, -0.4], [0.4, -0.4, 0.4, 0.4], [0.4, 0.4, -0.4, 0.4], [-0.4, 0.4, -0.4, -0.4]]) {
      const b = new THREE.Mesh(unitBox, pileMat)
      const h = tall * 0.6
      const L = Math.hypot(0.8, h)
      b.scale.set(L, 0.012, 0.012)
      b.position.set((x0 + x1) / 2, -tall * 0.35, (z0 + z1) / 2)
      b.rotation.y = Math.atan2(-(z1 - z0), x1 - x0)
      b.rotateZ(Math.atan2(h, 0.8))
      g.add(b)
    }
  }
  return g
}

const unitCylY = new THREE.CylinderGeometry(1, 1, 1, 10)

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
  private readonly cage?: THREE.LineSegments
  /** Offset into the work cycle, game seconds, so sites don't move in step. */
  private readonly t0 = Math.random() * 3600

  /** `afloat`: on a deck over the sea, so the crane stands on it and nothing drives round it. */
  constructor(private readonly obj: THREE.Object3D, afloat = false) {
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
    const scaffold = cloneModel('Scaffold')
    if (scaffold) {
      scaffold.scale.set(0.9, h, 0.9)
      this.add(scaffold)
    } else {
      this.cage = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(0.9, h, 0.9, 3, Math.max(2, Math.round(h / 0.15)), 3)), cageMat)
      this.cage.position.y = h / 2
      this.add(this.cage)
    }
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
      crane.position.set(0.56, 0, 0.56).multiplyScalar(afloat ? 0.8 : 1)
      this.add(crane)
      this.jib = jib
    }
    for (let i = 0; i < (afloat ? 0 : 2); i++) {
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
    this.cage?.geometry.dispose()
    for (const s of this.swapped) {
      const cur = s.mesh.material
      ;(Array.isArray(cur) ? cur : [cur]).forEach(m => m.dispose())
      s.mesh.material = s.material
    }
  }
}
