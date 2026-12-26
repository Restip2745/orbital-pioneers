import type { BuildingDef, PlanetArchetype } from '../data/types'
import { Noise3, Rng, hashSeed } from './rng'
import type { TileTruth } from './terrain'

/**
 * The ground of one base site, a few kilometres across, at true scale.
 *
 * The planet's height field is ~25 km a sample, far too coarse to say whether
 * a habitat stands on a crater wall. This adds the landforms a base actually
 * has to deal with, shaped by what each world is like:
 *   - rocky (Arden b): simple craters (depth ≈ 0.2 × diameter, raised rims),
 *     rolling highlands and now and then a scarp;
 *   - ice shell (Talis c): flat ice plains cut by double ridges 100–250 m high
 *     with steep flanks, and tilted blocks where the shell is chaos terrain;
 *   - methane sea (Seran d): long linear dunes 1.5–3 km apart and up to
 *     ~150 m tall, aligned with the prevailing wind, flat interdunes, few craters;
 *   - tidally locked (Lowen e): rugged, wind-carved ridges (yardangs) a few
 *     hundred metres high;
 *   - super-Earth (Graven f, 1.65 g): rock can't hold up steep relief and
 *     weather wears it down: low rolling hills and stream valleys;
 *   - global ocean (Nerin h): the sea, flat: outposts float on it;
 *   - airless moon (Miren g): craters on craters, their edges softened by
 *     aeons of micrometeorites; smooth rolling highlands, nearly flat maria.
 *
 * Heights are metres relative to the landing point; x and z are metres in the
 * base's own frame (the renderer's +X / +Z). The landing point itself (where
 * the first module, or the ark, came down) is graded flat.
 */

/** Building-site lattice step, metres (1.25 building units of 60 m). */
export const SITE_STEP_M = 75
/** How far out a base can spread, in lattice steps from the centre. */
export const SITE_RINGS = 7
/** Half-size of a footprint the slope is judged over, metres. */
const FOOT_M = 32
/** Radius of the graded landing area at the centre, metres. */
const LANDING_M = 90

/** The scenery beyond the site (LocalTerrain.farM) starts here and is full from here, metres. */
export const FAR_FROM_M = 1200
const FAR_FULL_M = 8000

export type SiteClass = 0 | 1 | 2 | 3

export interface SiteClassInfo {
  name: string
  /** Short reason shown in the build menu. */
  note: string
}

/** Slope classes: flat, graded, piled / terraced, cliff. */
export const SITE_CLASS: SiteClassInfo[] = [
  { name: '平地', note: '直接施工' },
  { name: '緩坡', note: '需先整地' },
  { name: '陡坡', note: '需打樁或做梯田' },
  { name: '懸崖', note: '無法施工' },
]

/** Slope for display: a decimal near the class limits, so 4.6° doesn't read as a flat 5°. */
export function fmtSlope(deg: number): string {
  return deg < 20 ? `${(Math.floor(deg * 10) / 10).toFixed(1)}°` : `${Math.floor(deg)}°`
}

export function siteClass(slopeDeg: number): SiteClass {
  return slopeDeg < 5 ? 0 : slopeDeg < 15 ? 1 : slopeDeg < 30 ? 2 : 3
}

/** Buildings that need a level, unbroken floor: never on piles. */
const NEEDS_LEVEL = new Set(['greenhouse', 'pad', 'launchpad', 'massdriver', 'arkhull', 'outpost'])
/** Masts and turbines: the higher the better. */
function likesHigh(def: BuildingDef): boolean {
  return def.id === 'commtower' || def.scalesWith === 'wind'
}

type Kind = 'rocky' | 'superEarth' | 'iceShell' | 'methaneSea' | 'tidalLock' | 'lunar' | 'ocean'

export function terrainKind(p: PlanetArchetype): Kind {
  if (p.style && p.style !== 'rocky') return p.style
  return p.gravity > 12 ? 'superEarth' : 'rocky'
}

interface Crater { x: number; z: number; d: number; depth: number }
interface Ridge { nx: number; nz: number; off: number; w: number; h: number; wob: number }

export class LocalTerrain {
  readonly kind: Kind
  private n: Noise3
  private craters: Crater[] = []
  private ridges: Ridge[] = []
  /** Methane-sea dunes: crest normal, wavelength, height. */
  private dune = { nx: 1, nz: 0, lambda: 2000, h: 0, phase: 0 }
  private scarp?: { nx: number; nz: number; off: number; h: number }
  /** The country beyond the building ground (see farM): big old craters. */
  private farCraters: Crater[] = []
  /** Overall roughness from the region's slope, ~0.5–1.6. */
  private k: number
  private h0 = 0

  constructor(readonly planet: PlanetArchetype, readonly tile: TileTruth, seedText: string) {
    const seed = hashSeed(seedText)
    this.n = new Noise3(seed)
    const rng = new Rng(seed ^ 0x2c1b3c6d)
    this.kind = terrainKind(planet)
    this.k = Math.max(0.55, Math.min(1.6, (tile.slopeDeg + 2) / 7))
    const k = this.k
    // Keep big features out of the landing area: the lander or ark chose a flat spot.
    const awayFromCentre = (minR: number, maxR: number): [number, number] => {
      const a = rng.range(0, Math.PI * 2), r = rng.range(minR, maxR)
      return [Math.cos(a) * r, Math.sin(a) * r]
    }
    const craterCount = { rocky: 16, superEarth: 2, iceShell: 3, methaneSea: 2, tidalLock: 9, lunar: 30, ocean: 0 }[this.kind]
    for (let i = 0; i < craterCount; i++) {
      // Power-law sizes: many small, a few big.
      const d = 70 + 1300 * Math.pow(rng.next(), 2.6) * (this.kind === 'rocky' ? 1 : this.kind === 'lunar' ? 0.75 : 0.6)
      // On an airless moon most are old and worn to shallow dimples; one in five is still a sharp bowl.
      const fresh = this.kind === 'lunar' ? (rng.next() < 0.2 ? rng.range(0.7, 1) : rng.range(0.15, 0.5))
        : rng.range(0.35, 1) * (this.kind === 'superEarth' ? 0.3 : 1)
      const [x, z] = awayFromCentre(d * 0.5 + LANDING_M + 40, 2600)
      this.craters.push({ x, z, d, depth: 0.2 * d * fresh })
    }
    if (this.kind === 'iceShell') {
      const count = rng.next() < 0.5 ? 2 : 3
      for (let i = 0; i < count; i++) {
        const a = rng.range(0, Math.PI)
        const w = rng.range(160, 320)
        const side = rng.next() < 0.5 ? -1 : 1
        this.ridges.push({ nx: Math.cos(a), nz: Math.sin(a), off: side * rng.range(w * 2.2 + LANDING_M, 1600), w, h: rng.range(90, 240) * Math.min(1.3, k), wob: rng.range(0.05, 0.15) })
      }
    }
    if (this.kind === 'methaneSea') {
      // Titan's dunes run roughly east–west; here, along the base frame's x, give or take.
      const a = Math.PI / 2 + rng.range(-0.3, 0.3)
      // Inside a sand sea dunes stand 100–150 m; out on the plains only low drifts.
      const field = (tile.dunes ?? 0) * (1 - 0.8 * (tile.sea ?? 0))
      const lambda = rng.range(1500, 3000)
      this.dune = { nx: Math.cos(a), nz: Math.sin(a), lambda, h: Math.min(150, 15 + 150 * field), phase: 0 }
    }
    if ((this.kind === 'rocky' || this.kind === 'tidalLock') && rng.next() < 0.6) {
      const a = rng.range(0, Math.PI * 2)
      this.scarp = { nx: Math.cos(a), nz: Math.sin(a), off: rng.range(350, 1200), h: rng.range(30, 90) * k }
    }
    this.h0 = this.raw(0, 0)
    const farCount = { rocky: 9, superEarth: 0, iceShell: 2, methaneSea: 0, tidalLock: 4, lunar: 14, ocean: 0 }[this.kind]
    // Their own random stream, so the near ground (and what is built on it) never depends on them.
    const far = new Rng(seed ^ 0x51f0a7b3)
    for (let i = 0; i < farCount; i++) {
      const d = 1200 + 5600 * Math.pow(far.next(), 1.8)
      const a = far.range(0, Math.PI * 2), r = far.range(d * 0.9 + 3500, 26000)
      this.farCraters.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, d, depth: 0.11 * d * far.range(0.4, 1) * (this.kind === 'iceShell' ? 0.4 : 1) })
    }
  }

  /**
   * The country round the site, metres, on top of heightM: what stands on the
   * horizon. For the eye only. It is zero out to FAR_FROM_M, well past the last
   * building plot, so slopes and building rules never see it.
   *   - Arden: stepped mesas and big worn craters;
   *   - Talis: more long ridges and low swells, nothing tall (ice creeps flat);
   *   - Seran: rounded water-ice mountains standing out of the dunes;
   *   - Lowen: sharp wind-cut ranges;
   *   - Graven: broad worn ranges, half the height, cut by valleys (1.65 g);
   *   - Miren: big smooth, rounded massifs (as around Apollo 17's valley) and
   *     crater rims; out on a mare only low wrinkle ridges.
   */
  farM(x: number, z: number): number {
    const r = Math.hypot(x, z)
    if (r <= FAR_FROM_M) return 0
    const grow = smooth(FAR_FROM_M, FAR_FULL_M, r)
    const k = 0.6 + 0.4 * this.k
    let h = 0
    switch (this.kind) {
      case 'rocky': {
        const m = this.fbm(x, z, 11000, 4, 51)
        const edge = this.fbm(x, z, 1300, 3, 53) * 0.05
        // Two benches of hard caprock with scree between them.
        h = 330 * smooth(0.06, 0.13, m + edge) + 260 * smooth(0.2, 0.26, m + edge) + 420 * m
        break
      }
      case 'superEarth': {
        const m = this.fbm(x, z, 12000, 4, 51)
        const v = Math.abs(this.fbm(x, z, 5200, 3, 57))
        h = 900 * Math.max(0, m + 0.12) - 130 * (1 - smooth(0, 0.12, v))
        break
      }
      case 'iceShell': {
        h = this.fbm(x, z, 9000, 3, 51) * 130
        for (let i = 0; i < 3; i++) {
          const a = 0.5 + i * 1.13 + this.tile.elevationKm, w = 1100 + 260 * i
          const off = (i % 2 ? -1 : 1) * (6500 + 4300 * i)
          const d = x * Math.cos(a) + z * Math.sin(a) - off + this.fbm(x, z, 9000, 2, 61 + i) * 2600
          const crest = (c: number) => Math.exp(-(((d - c) / (w * 0.5)) ** 2))
          h += (170 + 50 * i) * (crest(-w * 0.62) + crest(w * 0.62))
        }
        break
      }
      case 'methaneSea': {
        const m = this.fbm(x, z, 13000, 2, 51)
        const ridge = this.n.ridged(x / 9000 + 3, z / 6000 - 8, 2.3, 4)
        h = smooth(0.02, 0.3, m) * (180 + 1100 * ridge)
        break
      }
      case 'tidalLock': {
        const ridge = this.n.ridged(x / 12000 + 3, z / 5500 - 8, 2.3, 5)
        h = (ridge - 0.3) * 1150 * smooth(-0.25, 0.25, this.fbm(x, z, 16000, 2, 51))
        break
      }
      case 'lunar': {
        const mare = this.tile.mare ?? 0
        const m = this.fbm(x, z, 12000, 3, 51)
        // Rounded tops: nothing here ever carved an edge, only softened it.
        h = (1700 * Math.pow(smooth(0.02, 0.42, m), 1.3) + 260 * m) * (1 - 0.9 * mare)
        const wrinkle = Math.pow(1 - Math.min(1, Math.abs(this.fbm(x, z, 9000, 2, 57)) * 3), 8)
        h += 120 * wrinkle * mare
        break
      }
    }
    for (const c of this.farCraters) {
      const q = Math.hypot(x - c.x, z - c.z) / (c.d / 2) * (1 + 0.35 * this.fbm(x, z, c.d * 0.45, 2, 71))
      if (q > 3) continue
      // Old and filled in: a flat floor, slumped walls, a low rim.
      if (q < 1) h += c.depth * (smooth(0.45, 1, q) - 1) + c.depth * 0.3
      else h += c.depth * 0.3 * Math.pow(q, -3)
    }
    return h * k * grow
  }

  private fbm(x: number, z: number, scale: number, oct: number, salt = 0): number {
    return this.n.fbm(x / scale + salt, z / scale - salt * 0.7, salt * 0.37, oct)
  }

  /** Height before the landing area is graded, metres. */
  private raw(x: number, z: number): number {
    const k = this.k
    // Far out only the big shapes are drawn: the horizon's grid is too coarse for the small ones.
    const fine = 1 - smooth(5000, 11000, Math.hypot(x, z))
    let h = 0
    switch (this.kind) {
      case 'rocky':
        h = this.fbm(x, z, 2600, fine > 0 ? 4 : 2) * 200 * k + this.fbm(x, z, 520, 3, 11) * 24 * k * fine
        break
      case 'tidalLock': {
        // Yardangs: ridges stretched along the steady terminator wind.
        const yard = this.n.ridged(x / 2400 + 5, z / 800 - 3, 1.7, 2)
        h = this.fbm(x, z, 3000, 4) * 260 * k + (yard - 0.5) * 130 * k * fine + this.fbm(x, z, 400, 3, 7) * 18 * k * fine
        break
      }
      case 'superEarth': {
        h = this.fbm(x, z, 3200, 4) * 150 * k + this.fbm(x, z, 900, 3, 5) * 30 * k * fine
        // Stream valleys: where a slow noise crosses zero, a soft V cut into the hills.
        const v = Math.abs(this.fbm(x, z, 2200, 3, 21))
        h -= 55 * k * (1 - smooth(0, 0.09, v)) * fine
        break
      }
      case 'lunar': {
        const high = 1 - (this.tile.mare ?? 0)
        h = this.fbm(x, z, 2800, fine > 0 ? 3 : 2) * (45 + 150 * high) * k + this.fbm(x, z, 420, 2, 11) * 9 * fine
        break
      }
      case 'iceShell': {
        h = this.fbm(x, z, 1800, 3) * 18 + this.fbm(x, z, 250, 2, 3) * 4 * fine
        for (const r of this.ridges) {
          const wob = this.fbm(x, z, 1500, 2, r.off) * r.w * 3 * r.wob * 10
          const d = x * r.nx + z * r.nz - r.off + wob
          // Two crests with a trough between them; flanks steepen to ~35–40°.
          const crest = (c: number) => Math.exp(-(((d - c) / (r.w * 0.55)) ** 2))
          h += r.h * (crest(-r.w * 0.6) + crest(r.w * 0.6)) * 0.85 * fine
        }
        const chaos = this.tile.chaos ?? 0
        if (chaos > 0.15 && fine > 0) {
          // Rafts of old crust, broken off, tilted and frozen into a hummocky matrix.
          // A warped, rotated lattice so they don't line up like paving.
          const cs = 420
          const wx = x * 0.866 - z * 0.5 + this.fbm(x, z, 700, 2, 41) * cs * 0.9
          const wz = x * 0.5 + z * 0.866 + this.fbm(x, z, 700, 2, 43) * cs * 0.9
          const cx = Math.floor(wx / cs), cz = Math.floor(wz / cs)
          const fx = wx / cs - cx - 0.5, fz = wz / cs - cz - 0.5
          const hash = Math.abs((Math.sin(cx * 127.1 + cz * 311.7) * 43758.5453) % 1)
          const tilt = (Math.sin(cx * 269.5 + cz * 183.3) * 12543.2) % 1
          const size = 0.26 + 0.14 * hash
          const edge = Math.pow(Math.pow(Math.abs(fx), 3) + Math.pow(Math.abs(fz), 3), 1 / 3)
          const block = 1 - smooth(size, size + 0.1, edge)
          h += fine * block * chaos * (40 + 80 * hash) * (1 + 0.6 * tilt * (fx + 0.5 * fz))
          h += this.fbm(x, z, 120, 2, 9) * 14 * chaos * fine
        }
        break
      }
      case 'methaneSea': {
        const d = this.dune
        const u = (x * d.nx + z * d.nz) / d.lambda + this.fbm(x, z, 4000, 2, 13) * 0.6
        // Flat interdunes, rounded crests; the along-crest height swells and fades.
        const c = 0.5 + 0.5 * Math.cos(u * Math.PI * 2)
        const along = 0.65 + 0.35 * this.fbm(x, z, 2500, 2, 17)
        h = d.h * Math.pow(c, 2.2) * along + this.fbm(x, z, 2200, 3) * 25 + this.fbm(x, z, 300, 2, 4) * 3
        break
      }
    }
    for (const c of this.craters) {
      const r = Math.hypot(x - c.x, z - c.z) / (c.d / 2)
      if (r > 3) continue
      // Bowl inside, raised rim, ejecta thinning outward.
      if (r < 1) h += c.depth * (r * r - 1) + c.depth * 0.22
      else h += c.depth * 0.22 * Math.pow(r, -3)
    }
    if (this.scarp) {
      const s = this.scarp
      const d = x * s.nx + z * s.nz - s.off + this.fbm(x, z, 900, 2, 31) * 160
      h += s.h * smooth(-45, 45, d)
    }
    return h
  }

  /**
   * Ground brightness multiplier for the renderer, ~0.75–1.2. On a methane
   * world the dunes are dark organic sand and the interdunes pale, washed
   * gravel (as Cassini's radar saw on Titan), which is what makes the dune
   * field readable under a flat, hazy sky.
   */
  albedo(x: number, z: number): number {
    if (this.kind !== 'methaneSea' || this.dune.h < 30) return 1
    const d = this.dune
    const u = (x * d.nx + z * d.nz) / d.lambda + this.fbm(x, z, 4000, 2, 13) * 0.6
    const c = 0.5 + 0.5 * Math.cos(u * Math.PI * 2)
    return 1.22 - 0.5 * smooth(0.15, 0.6, c) * Math.min(1, d.h / 120)
  }

  /** Ground height, metres above the landing point. */
  heightM(x: number, z: number): number {
    const r = Math.hypot(x, z)
    const flat = 1 - smooth(LANDING_M, LANDING_M * 2.4, r)
    return (this.raw(x, z) - this.h0) * (1 - flat)
  }

  private slopeMemo = new Map<string, number>()
  private heightMemo = new Map<string, number>()

  /** Height at a lattice point, remembered (plans ask again and again). */
  siteHeight(x: number, z: number): number {
    const key = `${x},${z}`
    let v = this.heightMemo.get(key)
    if (v === undefined) { v = this.heightM(x, z); this.heightMemo.set(key, v) }
    return v
  }

  /** Steepest slope across a footprint centred here, degrees (remembered per point). */
  footprintSlope(x: number, z: number): number {
    const key = `${x},${z}`
    let v = this.slopeMemo.get(key)
    if (v === undefined) { v = this.measureSlope(x, z); this.slopeMemo.set(key, v) }
    return v
  }

  private measureSlope(x: number, z: number): number {
    const f = FOOT_M
    const pts = [[0, 0], [f, 0], [-f, 0], [0, f], [0, -f], [f * 0.7, f * 0.7], [-f * 0.7, -f * 0.7], [f * 0.7, -f * 0.7], [-f * 0.7, f * 0.7]]
    const hs = pts.map(([dx, dz]) => this.heightM(x + dx, z + dz))
    let worst = 0
    for (let i = 1; i < pts.length; i++) worst = Math.max(worst, Math.abs(hs[i] - hs[0]) / Math.hypot(pts[i][0], pts[i][1]))
    // Across the whole pad, not just from the middle.
    worst = Math.max(worst, Math.abs(hs[1] - hs[2]) / (2 * f), Math.abs(hs[3] - hs[4]) / (2 * f))
    return Math.atan(worst) * 180 / Math.PI
  }
}

function smooth(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** Where a new building goes, what the ground there is like, and what that does to the job. */
export interface SitePlan {
  /** Lattice position, building units (60 m) in the base frame. */
  x: number
  z: number
  slopeDeg: number
  cls: SiteClass
  /** Multiplies the labour to build it. */
  laborMul: number
  /** Multiplies its metal cost (piles, footings). */
  metalMul: number
  /** Short note on the ground work, e.g. 緩坡 7° · 需先整地. */
  note: string
}

/** Per-world foundation work, by slope class (0 flat, 1 graded, 2 piled). */
function groundWork(kind: Kind, cls: SiteClass): { labor: number; metal: number; how: string } {
  const base = [
    { labor: 1, metal: 1, how: '直接施工' },
    { labor: 1.35, metal: 1, how: '需先整地' },
    { labor: 1.8, metal: 1.3, how: '需打樁或做梯田' },
  ][Math.min(2, cls)]
  const r = { ...base }
  if (kind === 'iceShell' && cls === 2) { r.metal = 1.45; r.how = '需打隔熱樁（熱會讓冰潛移）' }
  if (kind === 'methaneSea') { r.labor *= 1.15; r.how = cls === 0 ? '軟沙地，需先鋪墊層' : r.how + '，再鋪墊層' }
  if (kind === 'superEarth' && cls >= 1) { r.metal *= 1.15; r.how += '（1.65 g，地基加重）' }
  return r
}

/**
 * Pick the spot for a new building: the closest free lattice point, nudged
 * toward flat ground (and masts toward high ground). `taken` lists occupied
 * lattice points in building units.
 */
export function planSite(lt: LocalTerrain, def: BuildingDef, taken: { x: number; z: number }[], reserveRing1: boolean): SitePlan | undefined {
  const step = SITE_STEP_M / 60
  const used = new Set(taken.map(t => `${Math.round(t.x / step)},${Math.round(t.z / step)}`))
  // The centre is the graded landing area: first come, first served.
  if (def.id === 'outpost' || def.id === 'arkhull') {
    if (!used.has('0,0')) return { x: 0, z: 0, slopeDeg: 0, cls: 0, laborMul: 1, metalMul: 1, note: '著陸區平地' }
  }
  let best: (SitePlan & { score: number }) | undefined
  const level = NEEDS_LEVEL.has(def.id)
  const high = likesHigh(def)
  const isBerm = def.id === 'berm'
  for (let i = -SITE_RINGS; i <= SITE_RINGS; i++) {
    for (let j = -SITE_RINGS; j <= SITE_RINGS; j++) {
      if (used.has(`${i},${j}`)) continue
      const ring = Math.max(Math.abs(i), Math.abs(j))
      if (reserveRing1 && ring <= 1) continue
      const xm = i * SITE_STEP_M, zm = j * SITE_STEP_M
      const slope = lt.footprintSlope(xm, zm)
      const cls = siteClass(slope)
      if (cls === 3) continue
      if (level && cls >= 2) continue
      // Close in is best (short roads and walkways); poorer ground has to be worth the walk.
      let score = Math.hypot(i, j) + [0, 1.6, 4.5][cls]
      if (high) score -= lt.siteHeight(xm, zm) / 25
      // Dug into a hillside, a berm moves less regolith.
      if (isBerm && cls >= 1) score -= 2
      if (!best || score < best.score) {
        const w = groundWork(lt.kind, cls)
        let laborMul = w.labor, note = `${SITE_CLASS[cls].name} ${fmtSlope(slope)} · ${w.how}`
        if (isBerm && cls >= 1) { laborMul = 0.6; note = `${SITE_CLASS[cls].name} ${fmtSlope(slope)} · 依山開挖，覆土省工` }
        best = { x: i * step, z: j * step, slopeDeg: slope, cls, laborMul, metalMul: w.metal, note, score }
      }
    }
  }
  if (!best) return undefined
  const { score: _s, ...plan } = best
  return plan
}
