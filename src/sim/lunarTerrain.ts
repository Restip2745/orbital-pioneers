import type { PlanetArchetype } from '../data/types'
import { DEG, dirFromLatLon, latLonFromDir } from './geo'
import { Noise3, Rng } from './rng'

/**
 * The face of an airless, dead world: nothing has worn it down but impacts.
 * Bright, crater-crowded highlands; a few giant basins flooded long ago by
 * basalt, now dark flat maria with few craters; young craters with bright rays.
 */

interface Crater {
  x: number; y: number; z: number
  /** Angular radius of the rim. */
  r: number
  cosReach: number
  depth: number
  rim: number
  /** 0 = worn, 1 = fresh (sharp rim, bright rays). */
  fresh: number
  ray: number
}

const BIN = 6
const COLS = 360 / BIN, ROWS = 180 / BIN
/** How far past its rim a crater still shapes the ground (radii). */
const REACH = 1.9
/** Rays of a young crater run this far (radii). */
const RAY = 7

export class LunarField {
  private bins: Crater[][] = Array.from({ length: COLS * ROWS }, () => [])
  private rays: Crater[] = []
  private basins: { x: number; y: number; z: number; r: number }[] = []

  constructor(planet: PlanetArchetype, private n: Noise3, private n2: Noise3, rng: Rng) {
    // The maria sit mostly on one side, where the crust is thinner.
    const side = rng.range(0, Math.PI * 2)
    for (let i = 0; i < 7; i++) {
      const [x, y, z] = dirFromLatLon(Math.asin(rng.range(-0.75, 0.75)), side + rng.range(-1.35, 1.35))
      this.basins.push({ x, y, z, r: rng.range(0.2, 0.42) })
    }
    for (let i = 0; i < planet.terrain.craters; i++) {
      const [x, y, z] = dirFromLatLon(Math.asin(rng.range(-1, 1)), rng.range(0, Math.PI * 2))
      // Power law: a great many small ones, a few hundreds of kilometres across.
      const r = Math.min(0.14, 0.0105 * Math.pow(Math.max(1e-4, 1 - rng.next()), -0.52))
      const fresh = rng.next() ** 1.6
      // Small craters are bowls a fifth as deep as wide; big ones are flat-floored and level off near 4 km.
      const km = 2 * r * planet.radiusKm
      const depthKm = Math.min(0.2 * km, 1.05 * Math.pow(km, 0.3)) * (0.4 + 0.6 * fresh)
      // Nothing small keeps its old crater next to a flooded plain: the lava buried it.
      const buried = this.mareAt(x, y, z) > 0.5 && rng.next() < 0.85
      if (buried) continue
      const half = planet.terrain.reliefKm * 0.5
      const c: Crater = {
        x, y, z, r, cosReach: Math.cos(Math.min(Math.PI, r * REACH)), depth: depthKm / half,
        rim: 0.25 * depthKm / half, fresh, ray: fresh > 0.86 && r > 0.013 && r < 0.075 ? (fresh - 0.86) / 0.14 : 0,
      }
      this.bin(c, r * REACH)
      if (c.ray > 0) this.rays.push(c)
    }
  }

  private bin(c: Crater, reach: number): void {
    const { lat, lon } = latLonFromDir(c.x, c.y, c.z)
    const r0 = Math.max(0, Math.floor((90 - (lat + reach) / DEG) / BIN)), r1 = Math.min(ROWS - 1, Math.floor((90 - (lat - reach) / DEG) / BIN))
    for (let row = r0; row <= r1; row++) {
      // Widest longitude span the cap covers in this band.
      const edge = Math.min(Math.PI / 2, Math.abs(lat) + reach)
      const s = Math.sin(reach) / Math.max(1e-6, Math.cos(lat))
      const span = edge >= Math.PI / 2 - 1e-6 || s >= 1 ? Math.PI : Math.asin(s)
      const c0 = Math.floor((lon - span) / DEG / BIN), c1 = Math.floor((lon + span) / DEG / BIN)
      for (let k = c0; k <= Math.min(c1, c0 + COLS - 1); k++) this.bins[row * COLS + (((k % COLS) + COLS) % COLS)].push(c)
    }
  }

  private near(x: number, y: number, z: number): Crater[] {
    const { lat, lon } = latLonFromDir(x, y, z)
    const row = Math.min(ROWS - 1, Math.max(0, Math.floor((90 - lat / DEG) / BIN)))
    const col = Math.min(COLS - 1, Math.floor(lon / DEG / BIN))
    return this.bins[row * COLS + col]
  }

  /** Flooded with dark basalt, 0–1. */
  mareAt(x: number, y: number, z: number): number {
    // Height, colour and tile data ask about the same spot one after another.
    const l = this.last
    if (l.x !== x || l.y !== y || l.z !== z) this.last = { x, y, z, v: this.mare(x, y, z) }
    return this.last.v
  }

  private last = { x: NaN, y: NaN, z: NaN, v: 0 }

  private mare(x: number, y: number, z: number): number {
    // Far from every basin the ragged edge can't reach: no need to work it out.
    let edge = Infinity
    for (const b of this.basins) edge = Math.min(edge, Math.acos(Math.max(-1, Math.min(1, x * b.x + y * b.y + z * b.z))) / b.r)
    if (edge > 1.9) return 0
    const wob = 0.78 * this.n.fbm(x * 2.9 + 31, y * 2.9 - 7, z * 2.9 + 3, 6) + 0.14 * this.n2.fbm(x * 13, y * 13 + 9, z * 13, 3)
    return 1 - smoothstep(0.78, 0.96, edge + wob)
  }

  /** Normalised height, roughly −1 to 1. */
  height(x: number, y: number, z: number): number {
    const f = 1.7
    const mare = this.mareAt(x, y, z)
    const up = mare >= 1 ? 0 : 0.28 + 0.62 * this.n.fbm(x * f + 11, y * f + 7, z * f + 3, 5) + 0.1 * this.n2.fbm(x * 14, y * 14, z * 14, 3)
    // Lava found its level: maria are nearly flat, with low wrinkle ridges.
    const wrinkle = mare <= 0 ? 0 : Math.pow(1 - Math.abs(this.n2.noise(x * 6 + 3, y * 6 - 5, z * 6)), 14)
    let h = up * (1 - mare) + (mare <= 0 ? 0 : mare * (-0.42 + 0.05 * wrinkle + 0.03 * this.n.noise(x * 5, y * 5, z * 5)))
    // Slumped, overlapped rims: no crater is a perfect circle.
    let warp = 0
    for (const c of this.near(x, y, z)) {
      const dot = x * c.x + y * c.y + z * c.z
      if (dot < c.cosReach) continue
      warp ||= 1 + 0.13 * this.n2.fbm(x * 19 + 4, y * 19, z * 19 - 8, 2)
      const q = Math.acos(Math.min(1, dot)) / c.r * warp
      const flat = Math.min(0.72, c.r * 14)
      // Flat floor (wider in big craters), terraced wall, raised rim thinning outward.
      if (q < 1) h += c.depth * (smoothstep(flat, 1, q) - 1) + c.rim * smoothstep(0.75, 1, q)
      else h += c.rim * Math.pow(q, -5) * (1 - smoothstep(1.5, REACH, q))
      // Central peaks: the floor rebounds in craters over ~50 km.
      if (c.r > 0.02 && q < 0.25) h += 0.35 * c.depth * Math.exp(-((q / 0.1) ** 2))
    }
    // Craters on craters don't add up for ever: slumping fills the deepest holes.
    return h < -0.7 ? -0.7 + 0.45 * Math.tanh((h + 0.7) / 0.45) : h
  }

  /** On a crater's rim or wall, 0–1. */
  rimAt(x: number, y: number, z: number): number {
    let best = 0
    for (const c of this.near(x, y, z)) {
      const dot = x * c.x + y * c.y + z * c.z
      if (dot < c.cosReach) continue
      const q = Math.acos(Math.min(1, dot)) / c.r
      best = Math.max(best, Math.exp(-(((q - 1) / 0.3) ** 2)))
    }
    return best
  }

  /** Bright young ejecta and rays, 0–1. */
  rayAt(x: number, y: number, z: number): number {
    let v = 0
    for (const c of this.rays) {
      const dot = x * c.x + y * c.y + z * c.z
      if (dot < Math.cos(c.r * RAY)) continue
      const q = Math.acos(Math.min(1, dot)) / c.r
      // Streaks fan out from the crater: noise that only depends on the bearing.
      const dx = x - c.x * dot, dy = y - c.y * dot, dz = z - c.z * dot
      const l = Math.max(1e-6, Math.hypot(dx, dy, dz))
      const streak = 0.5 + 0.5 * this.n2.noise(dx / l * 5 + c.x * 40, dy / l * 5 + c.y * 40, dz / l * 5 + c.z * 40)
      const fan = smoothstep(0.52, 0.8, streak) * (1 - smoothstep(1.5, RAY, q))
      v = Math.max(v, c.ray * Math.max(1 - smoothstep(0.8, 1.5 + 0.9 * streak, q), 0.65 * fan))
    }
    return v
  }

  /** Brightness of the ground relative to ordinary highland. */
  albedo(x: number, y: number, z: number): number {
    const mottle = 0.12 * this.n.fbm(x * 3 - 17, y * 3 + 31, z * 3, 4) + 0.1 * this.n2.fbm(x * 26, y * 26, z * 26, 3)
    return (1 + mottle) * (1 - 0.4 * this.mareAt(x, y, z)) + 0.42 * this.rayAt(x, y, z)
  }
}

function smoothstep(a: number, b: number, v: number): number {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
