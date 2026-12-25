import type { PlanetArchetype } from '../data/types'
import { Noise3, Rng, hashSeed } from './rng'
import { DEG, dirFromLatLon } from './geo'
import { LunarField } from './lunarTerrain'
import { OceanField } from './oceanTerrain'

/** Tile grid: 5° cells, 72 × 36. Row 0 is the north. */
export const TILE_COLS = 72
export const TILE_ROWS = 36
export const TILE_DEG = 180 / TILE_ROWS

/** Ground truth of one cell. Players see estimates of this until surveyed. */
export interface TileTruth {
  /** Mean elevation relative to datum, km. */
  elevationKm: number
  /** Mean slope over ~20 km, degrees. */
  slopeDeg: number
  /** Water-ice richness 0–1 (neutron spectrometer signal). */
  ice: number
  /** Depth to the ice table, m. */
  iceDepthM: number
  /** Metal ore richness 0–1. */
  metal: number
  /** Perchlorate toxicity of the soil 0–1. */
  toxicity: number
  /** Ground bearing strength 0–1 (low = soft dunes, sinkholes). */
  bearing: number
  /** Surface dose, mSv/sol. */
  radiation: number
  /** Mean surface temperature, K (at the planet's starting climate). */
  temperatureK: number
  /** Surface type tags used by building envelopes. */
  polarCap: boolean
  /** Ice-shell worlds: thickness of the ice over the ocean, km. */
  shellKm?: number
  /** Ice-shell worlds: carbon (CO₂ frost, organics in salt stains) 0–1. */
  carbon?: number
  /** Ice-shell worlds: ocean warmth reachable under a thin shell 0–1. */
  heat?: number
  /** Ice-shell worlds: chaos terrain (brine welled up and refroze) 0–1. */
  chaos?: number
  /** Methane-sea worlds: share of the region under liquid hydrocarbons, 0–1. */
  sea?: number
  /** Methane-sea worlds: the region is open sea (no landing, floating platforms only). */
  liquid?: boolean
  /** Methane-sea worlds: land on the coast (a sea next door or inside it). */
  shore?: boolean
  /** Methane-sea worlds: river runoff from methane rain, 0–1 (hydro power). */
  flow?: number
  /** Methane-sea worlds: dark organic dune field 0–1. */
  dunes?: number
  /** Tidally locked worlds: sine of the star's elevation, −1 (anti-stellar point) to 1 (star overhead); 0 on the terminator. */
  sun?: number
  /** Tidally locked worlds: steady terminator wind 0–1 (wind turbines). */
  wind?: number
  /** Tidally locked worlds: inside the twilight band where people can live. */
  habitable?: boolean
  /** Moon-like worlds: share of the time the region's highest ground is in sunlight. */
  lit?: number
  /** Moon-like worlds: cold trap 0–1, hollows the sun never reaches. */
  trap?: number
  /** Moon-like worlds: dark basalt plain 0–1. */
  mare?: number
  /** Ocean worlds: mean depth of the region and its shallowest point, km. The shallowest point decides what can be moored or mined there. */
  depthKm?: number
  shallowKm?: number
  /** Ocean worlds: what the sea floor is like. */
  bed?: Seabed
  /** Ocean worlds: hydrothermal vents on the shallow ground, 0–1 (also the grade of their ore). */
  vent?: number
  /** Ocean worlds: mean surface current, m/s, and where it flows to, degrees from north. */
  curMs?: number
  curDeg?: number
  /** Ocean worlds: ordinary wave height, m. */
  waveM?: number
  /** Ocean worlds: a peak close under the surface, where strong tides make whirlpools that endanger small craft. */
  whirl?: boolean
}

export type Seabed = 'plain' | 'ridge' | 'seamount' | 'trench'

/** Day side, twilight band or night side of a tidally locked world. */
export type TidalZone = 'day' | 'band' | 'night'

interface Crater {
  x: number; y: number; z: number
  /** cos of angular radius. */
  cosR: number
  r: number
  depth: number
}

/**
 * Procedural planet terrain. One seeded noise field drives everything — the
 * mesh, the colour map and the per-tile resource data — so what the player
 * sees matches the numbers: ice sits in cold basins, ore in crater rims and
 * uplands.
 */
export class Terrain {
  readonly seed: number
  private n: Noise3
  private n2: Noise3
  private craters: Crater[] = []
  private moon?: LunarField
  /** Ocean worlds: the sea floor and the currents over it. */
  readonly deep?: OceanField
  readonly tiles: TileTruth[] = []
  /** Dichotomy axis: one hemisphere is lowland, like Mars. */
  private dich: [number, number, number]
  /** Methane-sea worlds: the sea surface in normalised height (seas fill everything below it). */
  private seaH = -Infinity

  constructor(readonly planet: PlanetArchetype, seedText: string | number) {
    this.seed = hashSeed(seedText)
    this.n = new Noise3(this.seed)
    this.n2 = new Noise3(this.seed ^ 0x9e3779b9)
    const rng = new Rng(this.seed ^ 0x51ed270b)
    const dl = rng.range(-0.6, 0.6), dlo = rng.range(0, Math.PI * 2)
    this.dich = dirFromLatLon(dl, dlo)
    if (this.lunar) this.moon = new LunarField(planet, this.n, this.n2, rng)
    else if (this.ocean) this.deep = new OceanField(planet, this.n, this.n2, rng)
    else for (let i = 0; i < planet.terrain.craters; i++) {
      const lat = Math.asin(rng.range(-1, 1))
      const lon = rng.range(0, Math.PI * 2)
      const [x, y, z] = dirFromLatLon(lat, lon)
      // Power-law size distribution: many small, a few large basins.
      const r = (0.012 + 0.16 * Math.pow(rng.next(), 4)) * (i < 2 ? 3 : 1)
      this.craters.push({ x, y, z, r, cosR: Math.cos(r * 1.4), depth: 0.25 + 0.5 * rng.next() })
    }
    if (this.methaneSea) this.seaH = this.findSeaLevel(rng)
    this.buildTiles()
  }

  get iceShell(): boolean {
    return this.planet.style === 'iceShell'
  }

  get methaneSea(): boolean {
    return this.planet.style === 'methaneSea'
  }

  /** Airless and battered: maria, highlands, polar cold traps, a sun that takes weeks to go round. */
  get lunar(): boolean {
    return this.planet.style === 'lunar'
  }

  /** One sea over the whole planet: nothing stands above the water, so depth and currents take the place of slope. */
  get ocean(): boolean {
    return this.planet.style === 'ocean'
  }

  get tidal(): boolean {
    return !!this.planet.tidalLock
  }

  // ── Moon-like worlds ────────────────────────────────────────────────────

  /** Dark basalt plain, 0–1. */
  mareAt(x: number, y: number, z: number): number {
    return this.moon?.mareAt(x, y, z) ?? 0
  }

  // ── Tidally locked worlds ───────────────────────────────────────────────

  /** Planet-fixed direction of the star (unit vector), or null if the world turns. */
  get starDir(): [number, number, number] | null {
    const t = this.planet.tidalLock
    return t ? dirFromLatLon(0, t.substellarLonDeg * DEG) : null
  }

  /** Sine of the star's elevation at a direction: 1 overhead, 0 on the terminator, −1 at the anti-stellar point. */
  sunAt(x: number, y: number, z: number): number {
    const s = this.starDir
    return s ? x * s[0] + y * s[1] + z * s[2] : 0
  }

  /** Sine of the star's elevation at a lat/lon. */
  sunAtLatLon(lat: number, lon: number): number {
    const [x, y, z] = dirFromLatLon(lat, lon)
    return this.sunAt(x, y, z)
  }

  /** Sine of the band's edge elevation: within ±this of the terminator, people can live. */
  get bandSin(): number {
    return Math.sin((this.planet.tidalLock?.bandDeg ?? 90) * DEG)
  }

  zoneOf(sun: number): TidalZone {
    const b = this.bandSin
    return sun > b ? 'day' : sun < -b ? 'night' : 'band'
  }

  /**
   * Glacier cover 0–1: on the night side the air's water froze out long ago
   * into ice sheets kilometres thick; they thin toward the terminator and
   * survive only in shadowed hollows past it.
   */
  glacierAt(x: number, y: number, z: number): number {
    const sun = this.sunAt(x, y, z)
    const lobe = 0.12 * this.n.fbm(x * 3 + 13, y * 3 - 7, z * 3 + 2, 3)
    return smoothstep(0.06, -0.3, sun + lobe)
  }

  /** Steady wind 0–1: strongest across the terminator, where cold night air spills toward the day side. */
  windAt(x: number, y: number, z: number): number {
    const sun = this.sunAt(x, y, z)
    const gap = 0.5 + 0.5 * this.n2.noise(x * 4 - 3, y * 4 + 11, z * 4)
    return clamp01(Math.exp(-(((sun + 0.05) / 0.3) ** 2)) * (0.55 + 0.6 * gap))
  }

  /** Methane-sea worlds: elevation of the sea surface, km (−Infinity elsewhere). */
  get seaLevelKm(): number {
    return this.seaH * this.planet.terrain.reliefKm * 0.5
  }

  // ── Methane-sea worlds ──────────────────────────────────────────────────

  /** How far toward the polar lowlands, 0–1: the north sinks deeper than the south, so most seas lie there. */
  private polar(y: number): number {
    const lat = Math.abs(Math.asin(Math.max(-1, Math.min(1, y)))) / DEG
    return smoothstep(40, 85, lat) * (y > 0 ? 1 : 0.55)
  }

  /** Bedrock height (water ice under organic sand), normalised, before the seas fill in. */
  private methaneFloor(x: number, y: number, z: number): number {
    const t = this.planet.terrain
    const f = t.frequency
    const base = this.n.fbm(x * f + 11, y * f + 7, z * f + 3, t.octaves)
    // Bright, rugged water-ice uplands: ridged chains where a second field is high.
    const mask = smoothstep(0.05, 0.35, this.n.noise(x * 0.8 + 40, y * 0.8, z * 0.8))
    const ridge = this.n2.ridged(x * f * 1.9, y * f * 1.9, z * f * 1.9, 5)
    let h = base + 0.9 * (ridge - 0.45) * mask * 2 - 0.5 * this.polar(y)
    for (const c of this.craters) {
      const dot = x * c.x + y * c.y + z * c.z
      if (dot < c.cosR) continue
      const ang = Math.acos(Math.min(1, dot)) / c.r
      // Few craters survive the rain and the sand; those that do are shallow.
      if (ang < 1) h -= 0.4 * c.depth * (1 - ang * ang) * Math.min(1, c.r * 12)
      h += 0.25 * c.depth * Math.exp(-(((ang - 1) / 0.18) ** 2)) * Math.min(1, c.r * 12)
    }
    return h
  }

  /** The sea surface that drowns `seaCover` of the planet, from a fixed sample of directions. */
  private findSeaLevel(rng: Rng): number {
    const n = 6000
    const hs: number[] = []
    for (let i = 0; i < n; i++) {
      const y = rng.range(-1, 1), a = rng.range(0, Math.PI * 2), r = Math.sqrt(1 - y * y)
      hs.push(this.methaneFloor(r * Math.cos(a), y, r * Math.sin(a)))
    }
    hs.sort((a, b) => a - b)
    return hs[Math.floor(n * (this.planet.terrain.seaCover ?? 0.08))]
  }

  /** Depth of liquid at a direction, normalised (0 = dry land). */
  seaDepth(x: number, y: number, z: number): number {
    return Math.max(0, this.seaH - this.methaneFloor(x, y, z))
  }

  /** Linear dunes in the dry low latitudes, 0–1: wind-blown organic sand that covers the ice. */
  dunesAt(x: number, y: number, z: number): number {
    const lat = Math.abs(Math.asin(Math.max(-1, Math.min(1, y)))) / DEG
    const belt = smoothstep(38, 18, lat)
    const field = smoothstep(-0.1, 0.25, this.n2.fbm(x * 2.4 + 5, y * 2.4 - 9, z * 2.4 + 2, 3))
    return belt * field * (1 - smoothstep(-0.1, 0.5, this.methaneFloor(x, y, z) - this.seaH - 0.6))
  }

  /** Ice-shell worlds: 0 = thinnest shell, 1 = thickest. Broad warm and cold provinces. */
  shellNorm(x: number, y: number, z: number): number {
    const v = 0.5 + 0.85 * this.n.fbm(x * 1.3 + 71, y * 1.3 - 12, z * 1.3 + 5, 4)
    return clamp01(v)
  }

  /** Shell thickness, km. */
  shellKm(x: number, y: number, z: number): number {
    const [a, b] = this.planet.terrain.shellKm ?? [5, 30]
    return a + (b - a) * Math.pow(this.shellNorm(x, y, z), 1.2)
  }

  /** Chaos terrain where the shell is thin: 0–1. */
  chaosAt(x: number, y: number, z: number): number {
    return smoothstep(0.34, 0.14, this.shellNorm(x, y, z))
  }

  /**
   * Tidal cracks: long thin lines where noise fields cross zero, at three
   * scales. `width` < 1 gives the broad salt-stained halo around each crack.
   */
  lineae(x: number, y: number, z: number, width = 1): number {
    const k = 60 * width
    const a = 1 - Math.abs(this.n2.noise(x * 2.1 + 9, y * 2.1, z * 2.1 - 4))
    const b = 1 - Math.abs(this.n.noise(x * 3.7 - 20, y * 3.7 + 3, z * 3.7))
    const c = 1 - Math.abs(this.n2.noise(x * 7.3, y * 7.3 + 40, z * 7.3))
    return Math.max(Math.pow(a, k), 0.8 * Math.pow(b, k * 1.3), 0.5 * Math.pow(c, k * 1.8))
  }

  private iceHeight(x: number, y: number, z: number): number {
    const f = this.planet.terrain.frequency
    const base = 0.45 * this.n.fbm(x * f + 11, y * f + 7, z * f + 3, this.planet.terrain.octaves)
    const chaos = this.chaosAt(x, y, z)
    // Double ridges along the cracks; chaos terrain breaks them into jumbled blocks.
    let h = base + 0.7 * this.lineae(x, y, z) * (1 - chaos)
    h += chaos * (0.9 * this.n2.fbm(x * 28, y * 28, z * 28, 3) - 0.3)
    for (const c of this.craters) {
      const dot = x * c.x + y * c.y + z * c.z
      if (dot < c.cosR) continue
      const ang = Math.acos(Math.min(1, dot)) / c.r
      // Ice relaxes: shallow bowls, low rims.
      if (ang < 1) h -= 0.5 * c.depth * (1 - ang * ang) * Math.min(1, c.r * 12)
      h += 0.2 * c.depth * Math.exp(-(((ang - 1) / 0.18) ** 2)) * Math.min(1, c.r * 12)
    }
    return h
  }

  /** Normalised height in roughly [-1, 1] for a unit direction. */
  height(x: number, y: number, z: number): number {
    if (this.moon) return this.moon.height(x, y, z)
    if (this.ocean) return 0
    if (this.iceShell) return this.iceHeight(x, y, z)
    if (this.methaneSea) return Math.max(this.seaH, this.methaneFloor(x, y, z))
    const t = this.planet.terrain
    const f = t.frequency
    const base = this.n.fbm(x * f + 11, y * f + 7, z * f + 3, t.octaves)
    const ridge = this.n2.ridged(x * f * 1.7, y * f * 1.7, z * f * 1.7, 5)
    const mask = Math.max(0, this.n.noise(x * 0.9 + 40, y * 0.9, z * 0.9))
    const d = x * this.dich[0] + y * this.dich[1] + z * this.dich[2]
    let h = 1.15 * base + 0.55 * (ridge - 0.45) * mask * 2 + 0.28 * smooth(d * 2.2)
    for (const c of this.craters) {
      const dot = x * c.x + y * c.y + z * c.z
      if (dot < c.cosR) continue
      const ang = Math.acos(Math.min(1, dot)) / c.r
      if (ang < 1) h -= c.depth * (1 - ang * ang) * Math.min(1, c.r * 12)
      h += 0.35 * c.depth * Math.exp(-(((ang - 1) / 0.18) ** 2)) * Math.min(1, c.r * 12)
    }
    return h
  }

  /** Elevation in km for a direction. */
  elevationKm(x: number, y: number, z: number): number {
    return this.height(x, y, z) * this.planet.terrain.reliefKm * 0.5
  }

  /** Albedo variation for the colour map: broad dark plains plus fine mottling, ~[0.7, 1.2]. */
  albedo(x: number, y: number, z: number): number {
    if (this.moon) return this.moon.albedo(x, y, z)
    const broad = this.n.fbm(x * 2.2 - 17, y * 2.2 + 31, z * 2.2, 4)
    const fine = this.n2.fbm(x * 24, y * 24, z * 24, 3)
    return 0.95 + 0.38 * broad + 0.12 * fine
  }

  /** Is this direction inside a polar ice cap (visual + surface tag)? */
  isCap(lat: number, x: number, y: number, z: number): boolean {
    const capLat = this.planet.terrain.polarCapLat * DEG
    const wobble = 4 * DEG * this.n.noise(x * 3 + 5, y * 3, z * 3 + 9)
    return Math.abs(lat) > capLat + wobble
  }

  /** Local climate temperature before terraforming, K (lon only matters on a tidally locked world). */
  localTemperature(lat: number, elevKm: number, globalK: number, lon = 0): number {
    const tl = this.planet.tidalLock
    if (tl) {
      // The star never moves: the day side bakes, the night side holds the cold. Air carries some heat across.
      const sun = this.sunAtLatLon(lat, lon)
      const k = sun >= 0
        ? tl.terminatorK + (tl.substellarK - tl.terminatorK) * Math.pow(sun, 0.7)
        : tl.nightK + (tl.terminatorK - tl.nightK) * Math.exp(sun * 4)
      return k + (globalK - this.planet.temperatureK) - 1.2 * elevKm
    }
    // No air to share the heat: each latitude keeps what the sun gives it there.
    if (this.lunar) return globalK - 142 * (1 - Math.pow(Math.max(0, Math.cos(lat)), 0.7))
    // Deep water carries heat toward the poles and hardly changes from day to day.
    if (this.ocean) return globalK + 10.2 - 30.6 * Math.sin(lat) ** 2
    // A thick atmosphere evens out the climate: a few kelvin from equator to pole.
    if (this.methaneSea) return globalK + 1.5 - 4 * Math.sin(lat) ** 2 - 0.8 * elevKm
    return globalK + 22 - 60 * Math.sin(lat) ** 2 - 1.5 * elevKm
  }

  static index(col: number, row: number): number {
    return row * TILE_COLS + col
  }

  static center(col: number, row: number): { lat: number; lon: number } {
    return { lat: (90 - (row + 0.5) * TILE_DEG) * DEG, lon: (col + 0.5) * TILE_DEG * DEG }
  }

  static tileAt(lat: number, lon: number): { col: number; row: number } {
    const row = Math.min(TILE_ROWS - 1, Math.max(0, Math.floor((90 - lat / DEG) / TILE_DEG)))
    let l = lon / DEG
    l = ((l % 360) + 360) % 360
    const col = Math.min(TILE_COLS - 1, Math.floor(l / TILE_DEG))
    return { col, row }
  }

  private buildTiles(): void {
    if (this.iceShell) return this.buildIceTiles()
    if (this.methaneSea) return this.buildMethaneTiles()
    if (this.tidal) return this.buildTidalTiles()
    if (this.lunar) return this.buildLunarTiles()
    if (this.deep) return this.buildOceanTiles(this.deep)
    const p = this.planet
    const capLat = p.terrain.polarCapLat
    for (let row = 0; row < TILE_ROWS; row++) {
      for (let col = 0; col < TILE_COLS; col++) {
        const { lat, lon } = Terrain.center(col, row)
        // Average elevation from a 3×3 sample patch.
        let sum = 0, cap = 0
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
          const la = lat + a * TILE_DEG * DEG * 0.33
          const lo = lon + b * TILE_DEG * DEG * 0.33
          const [x, y, z] = dirFromLatLon(la, lo)
          sum += this.elevationKm(x, y, z)
          if (this.isCap(la, x, y, z)) cap++
        }
        const elev = sum / 9
        // Slope from elevation differences ~20 km apart.
        const stepRad = 20 / p.radiusKm
        const [cx, cy, cz] = dirFromLatLon(lat, lon)
        const h0 = this.elevationKm(cx, cy, cz)
        let maxD = 0
        for (const [dla, dlo] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const [x, y, z] = dirFromLatLon(lat + dla * stepRad, lon + dlo * stepRad / Math.max(0.2, Math.cos(lat)))
          maxD = Math.max(maxD, Math.abs(this.elevationKm(x, y, z) - h0))
        }
        // Exaggerate a little: sub-grid roughness the 20 km sample misses.
        const rough = Math.abs(this.n2.noise(cx * 9, cy * 9, cz * 9))
        const slopeDeg = Math.atan(maxD / 20) / DEG * 4 + rough * 9

        const absLat = Math.abs(lat / DEG)
        const polar = smoothstep(capLat - 40, capLat - 2, absLat)
        const basin = clamp01(-elev / (p.terrain.reliefKm * 0.3))
        const iceNoise = 0.5 + 0.5 * this.n.noise(cx * 4 + 100, cy * 4, cz * 4)
        const isCap = cap >= 5
        const ice = clamp01(isCap ? 0.95 : 0.65 * polar + 0.45 * basin + 0.35 * (iceNoise - 0.5) + 0.05)
        const iceDepthM = isCap ? 0.2 : Math.max(0.5, 40 * (1 - ice) * (0.6 + 0.8 * iceNoise))

        const metalNoise = this.n2.fbm(cx * 3 + 50, cy * 3, cz * 3, 3)
        const crater = this.craterProximity(cx, cy, cz)
        const metal = clamp01(0.35 + 0.9 * metalNoise + 0.35 * crater + 0.04 * elev)
        const toxicity = clamp01(0.45 + 0.9 * this.n.fbm(cx * 2.5 - 30, cy * 2.5, cz * 2.5, 3))
        const bearing = clamp01(0.6 + 1.1 * this.n2.fbm(cx * 3.3, cy * 3.3 - 20, cz * 3.3, 3) - (isCap ? 0.25 : 0))
        const radiation = p.surfaceRadiation * (1 + 0.035 * elev)
        const temperatureK = this.localTemperature(lat, elev, p.temperatureK, lon)

        this.tiles.push({
          elevationKm: elev, slopeDeg, ice, iceDepthM, metal, toxicity, bearing,
          radiation, temperatureK, polarCap: isCap,
        })
      }
    }
  }

  /** Ice-shell worlds: water is the ground; metal, carbon and warmth are what's scarce. */
  private buildIceTiles(): void {
    const p = this.planet
    for (let row = 0; row < TILE_ROWS; row++) {
      for (let col = 0; col < TILE_COLS; col++) {
        const { lat, lon } = Terrain.center(col, row)
        let sum = 0, lines = 0, halo = 0, shell = 0, chaos = 0
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
          const [x, y, z] = dirFromLatLon(lat + a * TILE_DEG * DEG * 0.33, lon + b * TILE_DEG * DEG * 0.33)
          sum += this.elevationKm(x, y, z)
          lines += this.lineae(x, y, z)
          halo += this.lineae(x, y, z, 0.15)
          shell += this.shellKm(x, y, z)
          chaos += this.chaosAt(x, y, z)
        }
        const elev = sum / 9
        lines /= 9; halo /= 9; shell /= 9; chaos /= 9
        const stepRad = 20 / p.radiusKm
        const [cx, cy, cz] = dirFromLatLon(lat, lon)
        const h0 = this.elevationKm(cx, cy, cz)
        let maxD = 0
        for (const [dla, dlo] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const [x, y, z] = dirFromLatLon(lat + dla * stepRad, lon + dlo * stepRad / Math.max(0.2, Math.cos(lat)))
          maxD = Math.max(maxD, Math.abs(this.elevationKm(x, y, z) - h0))
        }
        const rough = Math.abs(this.n2.noise(cx * 9, cy * 9, cz * 9))
        // Ridges and chaos blocks are rough at lander scale even where the mean slope is gentle.
        const slopeDeg = Math.atan(maxD / 20) / DEG * 4 + rough * 5 + 10 * lines + 9 * chaos

        const crater = this.craterProximity(cx, cy, cz)
        const mNoise = this.n2.fbm(cx * 3 + 50, cy * 3, cz * 3, 3)
        const heat = clamp01((14 - shell) / 10)
        const metal = clamp01(0.08 + 0.6 * chaos + 0.25 * heat + 0.6 * crater + 0.45 * mNoise)
        const cNoise = this.n.fbm(cx * 3.5 - 8, cy * 3.5 + 21, cz * 3.5, 3)
        const carbon = clamp01(0.03 + 0.55 * halo + 0.45 * chaos + 0.35 * cNoise)
        const toxicity = clamp01(0.4 + 0.9 * this.n.fbm(cx * 2.5 - 30, cy * 2.5, cz * 2.5, 3))
        const bearing = clamp01(0.85 + 0.6 * this.n2.fbm(cx * 3.3, cy * 3.3 - 20, cz * 3.3, 3) - 0.45 * chaos)

        this.tiles.push({
          elevationKm: elev, slopeDeg, ice: clamp01(0.92 + 0.06 * cNoise), iceDepthM: 0.3 + 0.5 * chaos,
          metal, toxicity, bearing,
          radiation: p.surfaceRadiation, temperatureK: this.localTemperature(lat, elev, p.temperatureK), polarCap: false,
          shellKm: shell, carbon, heat, chaos,
        })
      }
    }
  }

  /** Methane-sea worlds: water ice is the bedrock, organics are the sand; fuel is everywhere, metal and sunlight are not. */
  private buildMethaneTiles(): void {
    const p = this.planet
    for (let row = 0; row < TILE_ROWS; row++) {
      for (let col = 0; col < TILE_COLS; col++) {
        const { lat, lon } = Terrain.center(col, row)
        let sum = 0, wet = 0, dunes = 0, floor = 0
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
          const [x, y, z] = dirFromLatLon(lat + a * TILE_DEG * DEG * 0.33, lon + b * TILE_DEG * DEG * 0.33)
          sum += this.elevationKm(x, y, z)
          floor += this.methaneFloor(x, y, z)
          if (this.seaDepth(x, y, z) > 0) wet++
          dunes += this.dunesAt(x, y, z)
        }
        const elev = sum / 9
        const sea = wet / 9
        dunes /= 9
        const stepRad = 20 / p.radiusKm
        const [cx, cy, cz] = dirFromLatLon(lat, lon)
        const h0 = this.elevationKm(cx, cy, cz)
        let maxD = 0
        for (const [dla, dlo] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const [x, y, z] = dirFromLatLon(lat + dla * stepRad, lon + dlo * stepRad / Math.max(0.2, Math.cos(lat)))
          maxD = Math.max(maxD, Math.abs(this.elevationKm(x, y, z) - h0))
        }
        const rough = Math.abs(this.n2.noise(cx * 9, cy * 9, cz * 9))
        const slopeDeg = Math.atan(maxD / 20) / DEG * 4 + rough * 6 + 3 * dunes
        // Height above the sea, 0–1 of the relief: the uplands are bare ice, the lowlands sand and mud.
        const above = clamp01((floor / 9 - this.seaH) / 1.2)
        const upland = smoothstep(0.35, 0.8, above)
        const absLat = Math.abs(lat / DEG)
        // Methane rain falls mostly at high latitudes and on the uplands; it runs off in rivers toward the seas.
        const rain = 0.3 + 0.7 * smoothstep(25, 65, absLat)
        const rNoise = 0.5 + 0.5 * this.n.noise(cx * 5 - 31, cy * 5 + 7, cz * 5)
        const flow = clamp01(rain * (0.3 + 0.9 * Math.min(1, slopeDeg / 4)) * (0.35 + 0.9 * rNoise) * (1 - 0.8 * dunes) * (1 - sea))
        const crater = this.craterProximity(cx, cy, cz)
        const metal = clamp01(0.1 + 0.8 * crater + 0.4 * this.n2.fbm(cx * 3 + 50, cy * 3, cz * 3, 3) + 0.1 * upland)
        const cNoise = this.n.fbm(cx * 3.5 - 8, cy * 3.5 + 21, cz * 3.5, 3)
        const carbon = clamp01(0.3 + 0.6 * dunes + 0.25 * sea + 0.25 * cNoise - 0.25 * upland)
        const ice = clamp01(0.45 + 0.45 * upland - 0.4 * dunes + 0.15 * cNoise)
        const iceDepthM = 0.4 + 9 * dunes + 3 * (1 - upland) * (1 - dunes)
        // Tholin dust settling out of the haze: nitriles and cyanides, worst in the dune sand.
        const toxicity = clamp01(0.35 + 0.35 * dunes + 0.6 * this.n.fbm(cx * 2.5 - 30, cy * 2.5, cz * 2.5, 3))
        const bearing = clamp01(0.75 + 0.6 * this.n2.fbm(cx * 3.3, cy * 3.3 - 20, cz * 3.3, 3) - 0.35 * dunes - 0.6 * sea + 0.15 * upland)
        this.tiles.push({
          elevationKm: elev, slopeDeg, ice, iceDepthM, metal, toxicity, bearing,
          radiation: p.surfaceRadiation, temperatureK: this.localTemperature(lat, elev, p.temperatureK), polarCap: false,
          carbon, sea, liquid: sea >= 0.55, shore: false, flow, dunes,
        })
      }
    }
    // Coasts: dry regions with some sea in them, or open sea next door.
    for (let row = 0; row < TILE_ROWS; row++) {
      for (let col = 0; col < TILE_COLS; col++) {
        const t = this.tiles[Terrain.index(col, row)]
        if (t.liquid) continue
        let near = (t.sea ?? 0) > 0
        for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const r = row + dr
          if (r < 0 || r >= TILE_ROWS) continue
          if (this.tiles[Terrain.index((col + dc + TILE_COLS) % TILE_COLS, r)].liquid) near = true
        }
        t.shore = near
        // Rivers end at the coast: the most runoff to tap there.
        if (near) t.flow = clamp01((t.flow ?? 0) * 1.35 + 0.1)
      }
    }
  }

  /**
   * Tidally locked worlds: a rocky crust like Arden's, sorted by the star.
   * The day side is dry, sun-scoured bare rock (ore shows at the surface);
   * the night side lies under ice sheets; the band between has some of each,
   * wetter toward the night and sunnier toward the day.
   */
  private buildTidalTiles(): void {
    const p = this.planet
    for (let row = 0; row < TILE_ROWS; row++) {
      for (let col = 0; col < TILE_COLS; col++) {
        const { lat, lon } = Terrain.center(col, row)
        let sum = 0, glacier = 0, wind = 0
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
          const [x, y, z] = dirFromLatLon(lat + a * TILE_DEG * DEG * 0.33, lon + b * TILE_DEG * DEG * 0.33)
          sum += this.elevationKm(x, y, z)
          glacier += this.glacierAt(x, y, z)
          wind += this.windAt(x, y, z)
        }
        const elev = sum / 9
        glacier /= 9
        wind /= 9
        const stepRad = 20 / p.radiusKm
        const [cx, cy, cz] = dirFromLatLon(lat, lon)
        const h0 = this.elevationKm(cx, cy, cz)
        let maxD = 0
        for (const [dla, dlo] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const [x, y, z] = dirFromLatLon(lat + dla * stepRad, lon + dlo * stepRad / Math.max(0.2, Math.cos(lat)))
          maxD = Math.max(maxD, Math.abs(this.elevationKm(x, y, z) - h0))
        }
        const rough = Math.abs(this.n2.noise(cx * 9, cy * 9, cz * 9))
        const slopeDeg = Math.atan(maxD / 20) / DEG * 4 + rough * 9 + 4 * glacier * rough
        const sun = this.sunAt(cx, cy, cz)
        const basin = clamp01(-elev / (p.terrain.reliefKm * 0.3))
        const iceNoise = 0.5 + 0.5 * this.n.noise(cx * 4 + 100, cy * 4, cz * 4)
        // Past the terminator, frost and buried ice in the hollows; on the night side, the ice sheet itself.
        const night = smoothstep(0.2, -0.2, sun)
        const ice = clamp01(Math.max(0.95 * glacier, 0.05 + 0.55 * night + 0.35 * basin * night + 0.3 * (iceNoise - 0.5) - 0.25 * smoothstep(0, 0.4, sun)))
        const iceDepthM = glacier > 0.6 ? 0.2 : Math.max(0.4, 45 * (1 - ice) * (0.6 + 0.8 * iceNoise))
        const metalNoise = this.n2.fbm(cx * 3 + 50, cy * 3, cz * 3, 3)
        const crater = this.craterProximity(cx, cy, cz)
        // The ice sheets bury the rock; the day side's bare, wind-scoured rock shows its ore.
        const metal = clamp01(0.3 + 0.9 * metalNoise + 0.35 * crater + 0.2 * smoothstep(-0.1, 0.5, sun) - 0.55 * glacier)
        const toxicity = clamp01(0.4 + 0.25 * smoothstep(0, 0.6, sun) + 0.8 * this.n.fbm(cx * 2.5 - 30, cy * 2.5, cz * 2.5, 3))
        const bearing = clamp01(0.62 + 1.1 * this.n2.fbm(cx * 3.3, cy * 3.3 - 20, cz * 3.3, 3) - 0.3 * glacier)
        // The star's flares: the full dose under it, the planet itself for a shield on the night side.
        const radiation = p.surfaceRadiation * (0.35 + 1.4 * Math.max(0, sun)) * (1 + 0.035 * elev)
        this.tiles.push({
          elevationKm: elev, slopeDeg, ice, iceDepthM, metal, toxicity, bearing, radiation,
          temperatureK: this.localTemperature(lat, elev, p.temperatureK, lon), polarCap: false,
          sun, wind, habitable: this.zoneOf(sun) === 'band',
        })
      }
    }
  }

  /**
   * Moon-like worlds. Two rules shape the map:
   * - the ground is dry rock except where the sun never reaches. Near the poles
   *   it only grazes the horizon, so crater floors stay dark for good and have
   *   collected ice (with frozen carbon and nitrogen in it) for billions of years;
   * - by the same token a high ridge there looks over the horizon and stays in
   *   the sun long after the plain below has gone dark. A height h sees the sun
   *   √(2h/R) further round.
   */
  private buildLunarTiles(): void {
    const p = this.planet, moon = this.moon!
    const elev: number[] = [], peak: number[] = []
    const samples: { low: number; mare: number }[] = []
    for (let row = 0; row < TILE_ROWS; row++) {
      for (let col = 0; col < TILE_COLS; col++) {
        const { lat, lon } = Terrain.center(col, row)
        const hs: number[] = []
        let mare = 0
        for (let a = -1.5; a < 2; a++) for (let b = -1.5; b < 2; b++) {
          const [x, y, z] = dirFromLatLon(lat + a * TILE_DEG * DEG * 0.28, lon + b * TILE_DEG * DEG * 0.28)
          hs.push(this.elevationKm(x, y, z))
          mare += moon.mareAt(x, y, z) / 16
        }
        const mean = hs.reduce((q, h) => q + h, 0) / hs.length
        elev.push(mean)
        peak.push(Math.max(...hs))
        samples.push({ low: hs.filter(h => h < mean - 0.35).length / hs.length, mare })
      }
    }
    for (let row = 0; row < TILE_ROWS; row++) {
      for (let col = 0; col < TILE_COLS; col++) {
        const i = Terrain.index(col, row)
        const { lat, lon } = Terrain.center(col, row)
        const { low, mare } = samples[i]
        // The country round about, some 200 km out, sets the horizon.
        let ring = 0
        for (let k = 0; k < 8; k++) {
          const a = k * Math.PI / 4, d = 200 / p.radiusKm
          const [x, y, z] = offset(lat, lon, Math.cos(a) * d, Math.sin(a) * d)
          ring += this.elevationKm(x, y, z) / 8
        }
        const above = Math.max(0, peak[i] - ring)
        const dip = Math.sqrt(2 * above / p.radiusKm)
        // Share of a turn with sin φ·sin δ + cos φ·cos δ·cos H above the dipped horizon.
        const dec = (p.sunLatDeg ?? 0) * DEG
        const cosH = (-dip - Math.sin(lat) * Math.sin(dec)) / Math.max(1e-6, Math.cos(lat) * Math.cos(dec))
        // Other peaks still cross the sun now and then: the best real ridges manage 80–90 %.
        const lit = Math.min(0.86, Math.acos(Math.max(-1, Math.min(1, cosH))) / Math.PI)

        const stepRad = 20 / p.radiusKm
        const [cx, cy, cz] = dirFromLatLon(lat, lon)
        const h0 = this.elevationKm(cx, cy, cz)
        let maxD = 0
        for (const [n, e] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const [x, y, z] = offset(lat, lon, n * stepRad, e * stepRad)
          maxD = Math.max(maxD, Math.abs(this.elevationKm(x, y, z) - h0))
        }
        const rough = Math.abs(this.n2.noise(cx * 9, cy * 9, cz * 9))
        const slopeDeg = (Math.atan(maxD / 20) / DEG * 1.6 + rough * 9) * (1 - 0.6 * mare) + 0.6

        const absLat = Math.abs(lat / DEG)
        const iceNoise = 0.5 + 0.5 * this.n.noise(cx * 9 + 100, cy * 9, cz * 9)
        // Shadowed for good: rare at 70°, every hollow at 85°; a region that is mostly sunlit ridge has few of them.
        const trap = clamp01(smoothstep(67, 84, absLat) * (0.3 + 1.6 * low) * (0.55 + 0.9 * iceNoise) * (1 - 0.85 * smoothstep(0.58, 0.78, lit)))
        const ice = clamp01(0.01 + 0.95 * trap)
        const iceDepthM = 1 + 14 * (1 - trap) * (0.6 + 0.8 * iceNoise)
        const carbon = clamp01(0.85 * trap * (0.7 + 0.6 * (1 - iceNoise)))
        const metalNoise = this.n2.fbm(cx * 3 + 50, cy * 3, cz * 3, 3)
        const metal = clamp01(0.24 + 0.42 * mare + 0.7 * metalNoise + 0.12 * moon.rimAt(cx, cy, cz))
        // Every grain is a splinter: nothing here has ever been rounded by wind or water.
        const toxicity = clamp01(0.42 + 0.12 * mare + 0.6 * this.n.fbm(cx * 2.5 - 30, cy * 2.5, cz * 2.5, 3))
        const bearing = clamp01(0.7 + 0.12 * mare + 0.8 * this.n2.fbm(cx * 3.3, cy * 3.3 - 20, cz * 3.3, 3) - 0.1 * trap)
        this.tiles.push({
          elevationKm: elev[i], slopeDeg, ice, iceDepthM, metal, toxicity, bearing,
          radiation: p.surfaceRadiation, temperatureK: this.localTemperature(lat, elev[i], p.temperatureK), polarCap: false,
          carbon, lit, trap, mare,
        })
      }
    }
  }

  /** Ocean worlds: the numbers that matter are the depth, the current, the warmth of the surface water and the vents. */
  private buildOceanTiles(deep: OceanField): void {
    const p = this.planet
    const peaks = deep.peaksByRegion((lat, lon) => { const { col, row } = Terrain.tileAt(lat, lon); return Terrain.index(col, row) })
    for (let row = 0; row < TILE_ROWS; row++) {
      for (let col = 0; col < TILE_COLS; col++) {
        const { lat, lon } = Terrain.center(col, row)
        let sum = 0, top = Infinity
        for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) {
          const d = deep.depthKm(...dirFromLatLon(lat + a * TILE_DEG * DEG * 0.22, lon + b * TILE_DEG * DEG * 0.22))
          sum += d / 25
          top = Math.min(top, d)
        }
        // A seamount a few tens of kilometres across slips between the samples: its own peak counts.
        const peak = peaks.get(Terrain.index(col, row)) ?? Infinity
        const shallowKm = Math.min(top, peak)
        const [x, y, z] = dirFromLatLon(lat, lon)
        const ridge = deep.ridgeAt(x, y, z)
        const bed: Seabed = sum > 5.6 ? 'trench' : ridge > 0.45 ? 'ridge' : shallowKm < sum - 1.5 ? 'seamount' : 'plain'
        const cur = deep.current(lat, lon)
        const temperatureK = this.localTemperature(lat, 0, p.temperatureK)
        const vent = deep.ventAt(x, y, z, bed)
        const absLat = Math.abs(lat / DEG)
        this.tiles.push({
          elevationKm: 0, slopeDeg: 0, ice: 0, iceDepthM: 0, toxicity: 0, bearing: 1,
          metal: vent, radiation: p.surfaceRadiation, temperatureK, polarCap: temperatureK < 271.4,
          depthKm: sum, shallowKm, bed, vent,
          curMs: cur.ms, curDeg: cur.deg,
          // Westerlies and the empty fetch of a planet without coasts: the middle latitudes are the roughest.
          waveM: 1.4 + 3.2 * Math.exp(-(((absLat - 50) / 16) ** 2)) + 0.7 * (0.5 + 0.5 * this.n.noise(x * 4 + 60, y * 4, z * 4)),
          // Warm surface water over water at 4 °C: nothing useful below 14 K of difference.
          heat: clamp01((temperatureK - 277.2 - 14) / 8.5),
          whirl: shallowKm < 0.6,
        })
      }
    }
  }

  private craterProximity(x: number, y: number, z: number): number {
    let best = 0
    for (const c of this.craters) {
      const dot = x * c.x + y * c.y + z * c.z
      if (dot < c.cosR) continue
      const ang = Math.acos(Math.min(1, dot)) / c.r
      best = Math.max(best, Math.exp(-(((ang - 1) / 0.3) ** 2)))
    }
    return best
  }
}

/** The direction a small step (radians north and east) away from a place: safe right up to the poles. */
function offset(lat: number, lon: number, north: number, east: number): [number, number, number] {
  const c = dirFromLatLon(lat, lon)
  const n = dirFromLatLon(lat + Math.PI / 2, lon)
  const e = dirFromLatLon(0, lon + Math.PI / 2)
  const v = [0, 1, 2].map(i => c[i] + n[i] * north + e[i] * east)
  const l = Math.hypot(v[0], v[1], v[2])
  return [v[0] / l, v[1] / l, v[2] / l]
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v
}

function smoothstep(a: number, b: number, v: number): number {
  const t = clamp01((v - a) / (b - a))
  return t * t * (3 - 2 * t)
}

function smooth(v: number): number {
  return Math.tanh(v)
}
