import type { PlanetArchetype } from '../data/types'
import { DEG, dirFromLatLon } from './geo'
import type { Noise3, Rng } from './rng'

interface Seamount { x: number; y: number; z: number; lat: number; lon: number; r: number; cosR: number; h: number }

/** Seamounts scattered over the sea floor. */
const SEAMOUNTS = 130
/** A peak never breaks the surface: waves cut it down to a shoal. */
const SHOAL_KM = 0.15

/**
 * The sea floor and the mean surface currents of a world that is all ocean.
 *
 * Floor: abyssal plains 4–5 km down, a few long volcanic ridges about 1.5 km
 * higher, trenches, and seamounts on a power law (most are low, a few reach
 * nearly to the surface).
 *
 * Currents: no continents stand in the way, so broad bands run round the
 * planet, westward in the trade-wind belt and eastward in the middle
 * latitudes. Meanders come from a stream function, so water neither piles up
 * nor vanishes anywhere.
 */
export class OceanField {
  private mounts: Seamount[] = []

  constructor(planet: PlanetArchetype, private n: Noise3, private n2: Noise3, rng: Rng) {
    for (let i = 0; i < SEAMOUNTS; i++) {
      const lat = Math.asin(rng.range(-1, 1)), lon = rng.range(0, Math.PI * 2)
      const [x, y, z] = dirFromLatLon(lat, lon)
      const h = 0.7 + 4.2 * Math.pow(rng.next(), 2.2)
      // Flanks of about 1 in 8.
      const r = (25 + 9 * h) / planet.radiusKm
      this.mounts.push({ x, y, z, lat, lon, r, cosR: Math.cos(r), h })
    }
  }

  /** Volcanic ridge, 0–1: long narrow chains where a noise field crosses zero. */
  ridgeAt(x: number, y: number, z: number): number {
    const v = Math.abs(this.n.fbm(x * 1.1 + 13, y * 1.1 - 4, z * 1.1 + 27, 2))
    return Math.max(0, 1 - v / 0.05)
  }

  private floorKm(x: number, y: number, z: number): number {
    const rough = 0.9 * this.n.fbm(x * 3 + 3, y * 3 + 9, z * 3 - 6, 5)
    const trench = Math.max(0, 1 - Math.abs(this.n2.fbm(x * 0.9 - 31, y * 0.9 + 6, z * 0.9, 2)) / 0.012)
    // Fracture zones break the crest up into high and low stretches.
    const crest = 1.3 + 1.1 * this.n2.noise(x * 9, y * 9 + 14, z * 9)
    return 4.6 - rough - crest * this.ridgeAt(x, y, z) + 2.4 * trench
  }

  /** Depth at a direction, km. */
  depthKm(x: number, y: number, z: number): number {
    let d = this.floorKm(x, y, z)
    for (const m of this.mounts) {
      const dot = x * m.x + y * m.y + z * m.z
      if (dot > m.cosR) d -= m.h * (1 - Math.acos(Math.min(1, dot)) / m.r)
    }
    return Math.max(SHOAL_KM, d)
  }

  /** The shallowest seamount in each region. */
  peaksByRegion(regionOf: (lat: number, lon: number) => number): Map<number, number> {
    const out = new Map<number, number>()
    for (const m of this.mounts) {
      const i = regionOf(m.lat, m.lon)
      out.set(i, Math.min(out.get(i) ?? Infinity, this.depthKm(m.x, m.y, m.z)))
    }
    return out
  }

  /** Hot vents: common along the ridges, now and then on a young seamount, none on the old plains. */
  ventAt(x: number, y: number, z: number, bed: string): number {
    const v = 0.5 + 0.9 * this.n2.fbm(x * 7 + 50, y * 7, z * 7, 3)
    const base = bed === 'ridge' ? 0.25 + 0.75 * v : bed === 'seamount' ? 1.3 * v - 0.35 : 0
    return Math.max(0, Math.min(1, base))
  }

  private stream(lat: number, lon: number): number {
    const [x, y, z] = dirFromLatLon(lat, lon)
    // Broad bands first, then meanders.
    return 0.055 * Math.sin(4 * lat) + 0.085 * this.n.fbm(x * 2.6 + 80, y * 2.6, z * 2.6 + 15, 3)
  }

  /** Mean surface current: components toward east and north, speed (m/s) and heading (degrees from north). */
  current(lat: number, lon: number): { e: number; n: number; ms: number; deg: number } {
    const h = 0.01
    const la = Math.max(-84 * DEG, Math.min(84 * DEG, lat))
    const e = -(this.stream(la + h, lon) - this.stream(la - h, lon)) / (2 * h)
    const n = (this.stream(la, lon + h) - this.stream(la, lon - h)) / (2 * h * Math.cos(la))
    return { e, n, ms: Math.hypot(e, n), deg: ((Math.atan2(e, n) / DEG) + 360) % 360 }
  }
}
