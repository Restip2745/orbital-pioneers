import * as THREE from 'three'
import { AIR_GAP_M } from '../sim/waves'
import { cloneModel } from './assets'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

/**
 * What holds a facility up over the sea: a deck box on columns, like a
 * semi-submersible rig. The buoyancy is far down where the waves don't reach;
 * only slim columns pass through the surface, so the swell runs between them.
 *
 * Height: real rigs keep the underside of the deck about 13 to 20 m over still
 * water. A cyclone's worst single waves here are some 26 m from trough to
 * crest, about 16 m of it above the mean, and pass under AIR_GAP_M. Those of
 * the great wave season can be higher and come over the deck (sim/waves.ts).
 *
 * Units are building units (60 m); y = 0 is the top of the deck.
 */
/** Depth of the deck box, building units. */
export const DECK_BOX = 0.07
/** Top of the deck over the mean sea, building units. */
export const SEA_DECK = AIR_GAP_M / 60 + DECK_BOX
/** Columns go on down this far below the mean sea, deeper than any trough. */
const DRAFT = 0.4

const steel = new THREE.MeshStandardMaterial({ color: 0xb9bfc4, roughness: 0.55, metalness: 0.35 })
const splash = new THREE.MeshStandardMaterial({ color: 0xd8862a, roughness: 0.6, metalness: 0.2 })
const wet = new THREE.MeshStandardMaterial({ color: 0x3a3230, roughness: 0.45, metalness: 0.2 })
const box = new THREE.MeshStandardMaterial({ color: 0x6f757c, roughness: 0.6, metalness: 0.45 })

const cache = new Map<string, { geo: THREE.BufferGeometry; mat: THREE.Material }[]>()

function rod(a: THREE.Vector3, b: THREE.Vector3, r: number, sides = 6): THREE.BufferGeometry {
  const d = b.clone().sub(a)
  const g = new THREE.CylinderGeometry(r, r, d.length(), sides)
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()))
  return g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2)
}

/** Columns and braces at these places under a deck. */
function legs(key: string, at: [number, number][], r: number, braces: [number, number][]): THREE.Group {
  let parts = cache.get(key)
  if (!parts) {
    const s: THREE.BufferGeometry[] = [], o: THREE.BufferGeometry[] = [], w: THREE.BufferGeometry[] = []
    const cyl = (list: THREE.BufferGeometry[], x: number, z: number, top: number, low: number, rr: number) =>
      list.push(new THREE.CylinderGeometry(rr, rr, top - low, 16, 1, true).translate(x, (top + low) / 2, z))
    const sea = -SEA_DECK
    for (const [x, z] of at) {
      cyl(s, x, z, -DECK_BOX, sea + 0.16, r)
      cyl(o, x, z, sea + 0.16, sea + 0.06, r * 1.01)
      cyl(w, x, z, sea + 0.06, sea - DRAFT, r)
      // Flare where the column takes the deck's weight.
      s.push(new THREE.CylinderGeometry(r * 1.45, r, 0.05, 16, 1, true).translate(x, -DECK_BOX - 0.025, z))
    }
    for (const [i, j] of braces) {
      const [ax, az] = at[i], [bx, bz] = at[j]
      const mid = new THREE.Vector3((ax + bx) / 2, -DECK_BOX, (az + bz) / 2)
      s.push(rod(new THREE.Vector3(ax, sea + 0.17, az), mid, r * 0.2), rod(new THREE.Vector3(bx, sea + 0.17, bz), mid, r * 0.2))
    }
    parts = ([[s, steel], [o, splash], [w, wet]] as const).map(([list, mat]) => ({ geo: mergeGeometries(list.map(g => g.toNonIndexed()))!, mat }))
    cache.set(key, parts)
  }
  const g = new THREE.Group()
  for (const p of parts) g.add(new THREE.Mesh(p.geo, p.mat))
  return g
}

/** Four columns under a square deck `w` by `d`. */
export function deckLegs(w: number, d: number, r = 0.075): THREE.Group {
  const x = w * 0.37, z = d * 0.37
  return legs(`4:${w}:${d}:${r}`, [[-x, -z], [x, -z], [x, z], [-x, z]], r, [[0, 1], [1, 2], [2, 3], [3, 0]])
}

/** One column: a spar buoy. */
export function sparLeg(r: number): THREE.Group {
  return legs(`1:${r}`, [[0, 0]], r, [])
}

/** Where the petals of an ark's deck hinge, and how far they reach: past its landing feet, short of the next decks. */
const ARK_IN = 0.9, ARK_OUT = 1.9

/**
 * The deck an ark carries folded up round its foot (the 海上降落模組) and unfolds
 * once it is in the water: eight petals, and under each a column that slides out.
 * The columns' buoyancy then lifts ship and deck clear of the waves.
 */
export class ArkDeck {
  readonly group = new THREE.Group()
  private readonly petals: THREE.Group[] = []
  private readonly columns: THREE.Object3D[] = []
  private readonly middle: THREE.Object3D

  constructor() {
    const k = Math.tan(Math.PI / 8)
    this.middle = new THREE.Mesh(new THREE.CylinderGeometry(ARK_IN / Math.cos(Math.PI / 8), ARK_IN / Math.cos(Math.PI / 8), DECK_BOX, 8).rotateY(Math.PI / 8).translate(0, -DECK_BOX / 2 - 0.002, 0), box)
    this.group.add(this.middle)
    for (let i = 0; i < 8; i++) {
      const arm = new THREE.Group(), petal = new THREE.Group()
      arm.rotation.y = i * Math.PI / 4
      petal.position.x = ARK_IN
      const plate = cloneModel('O_arkpetal') ?? new THREE.Mesh(new THREE.BoxGeometry(ARK_OUT - ARK_IN, DECK_BOX, ARK_OUT * k * 1.8).translate((ARK_IN + ARK_OUT) / 2, -DECK_BOX / 2, 0), box)
      plate.position.x = -ARK_IN
      petal.add(plate)
      arm.add(petal)
      const column = legs('ark', [[1.5, 0]], 0.15, [])
      column.position.y = -DECK_BOX
      for (const m of column.children) m.position.y = DECK_BOX
      arm.add(column)
      this.petals.push(petal)
      this.columns.push(column)
      this.group.add(arm)
    }
  }

  /** `open`: petals folded up against the ship (0) or flat (1). `out`: columns drawn in (0) or at full length (1). */
  set(open: number, out: number): void {
    for (const p of this.petals) p.rotation.z = (1 - open) * Math.PI * 0.485
    for (const c of this.columns) { c.visible = out > 0.01; c.scale.y = Math.max(0.01, out) }
    // The middle closes under the engine once that has stopped.
    this.middle.visible = open > 0.5
  }
}

/** What stands under a facility on an ocean world. */
export function seaLegs(def: string): THREE.Group {
  switch (def) {
    case 'arkhull': return new ArkDeck().group
    // On floats of their own.
    case 'wind': case 'commtower': return sparLeg(0.12)
    case 'subhab': return sparLeg(0.14)
    case 'deck': return deckLegs(1.04, 1.04)
    case 'seapad': return deckLegs(1.2, 1.2, 0.07)
    default: return deckLegs(1.04, 1.04)
  }
}

/** A foot and cable bridge between two decks, `len` long along x. */
export function seaBridge(len: number): THREE.Group {
  const key = `bridge:${len.toFixed(3)}`
  let parts = cache.get(key)
  if (!parts) {
    const s: THREE.BufferGeometry[] = [], b: THREE.BufferGeometry[] = []
    b.push(new THREE.BoxGeometry(len, 0.012, 0.36).translate(0, -0.007, 0.02).toNonIndexed())
    for (const z of [-0.155, 0.195]) {
      // Lattice girder under the edge and a rail over it.
      s.push(new THREE.BoxGeometry(len, 0.008, 0.008).translate(0, 0.03, z).toNonIndexed(), new THREE.BoxGeometry(len, 0.01, 0.01).translate(0, -0.06, z).toNonIndexed())
      const n = Math.max(2, Math.round(len / 0.07))
      for (let i = 0; i < n; i++) {
        const x0 = -len / 2 + len * i / n, x1 = x0 + len / n
        s.push(rod(new THREE.Vector3(x0, i % 2 ? -0.06 : -0.01, z), new THREE.Vector3(x1, i % 2 ? -0.01 : -0.06, z), 0.004, 4).toNonIndexed())
        s.push(new THREE.BoxGeometry(0.005, 0.035, 0.005).translate(x0, 0.012, z).toNonIndexed())
      }
    }
    parts = [{ geo: mergeGeometries(b)!, mat: box }, { geo: mergeGeometries(s)!, mat: steel }]
    cache.set(key, parts)
  }
  const g = new THREE.Group()
  for (const p of parts) g.add(new THREE.Mesh(p.geo, p.mat))
  return g
}

/** Inflated floats a lander stands on when it comes down on open water (y = 0: under its feet), life-size metres. */
export function landerFloats(reachM: number): THREE.Group {
  const g = new THREE.Group()
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + i * Math.PI / 2
    const f = new THREE.Mesh(new THREE.CapsuleGeometry(1.7, reachM * 0.8, 6, 14), splash)
    f.rotation.set(Math.PI / 2, 0, 0)
    f.position.set(Math.cos(a) * reachM * 0.72, -0.4, Math.sin(a) * reachM * 0.72)
    const holder = new THREE.Group()
    f.rotation.set(0, 0, Math.PI / 2)
    f.position.set(0, -0.4, 0)
    holder.add(f)
    holder.position.set(Math.cos(a + Math.PI / 4) * reachM * 0.75, 0, Math.sin(a + Math.PI / 4) * reachM * 0.75)
    holder.rotation.y = -(a + Math.PI / 4) + Math.PI / 2
    g.add(holder)
  }
  return g
}
