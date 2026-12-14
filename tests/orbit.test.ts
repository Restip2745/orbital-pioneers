import { describe, expect, it } from 'vitest'
import { ARDEN } from '../src/data/planets/arden'
import {
  circularSpeed, deltaV, hohmannDv, orbitPosition, period, planeChangeDv, propellantFor, subSatellitePoint,
} from '../src/sim/orbit'
import { DEG, dirFromLatLon, latLonFromDir } from '../src/sim/geo'

describe('orbital mechanics', () => {
  it('matches Kepler for a 450 km orbit', () => {
    const T = period(ARDEN, 450)
    // μ = 4.2 · (3.9e6)² ≈ 6.39e13; a = 4.35e6 m → T ≈ 7,140 s
    expect(T).toBeGreaterThan(7000)
    expect(T).toBeLessThan(7300)
    expect(circularSpeed(ARDEN, 450)).toBeCloseTo(Math.sqrt(4.2 * 3.9e6 ** 2 / 4.35e6), 3)
  })

  it('Hohmann Δv is symmetric and zero for no change', () => {
    expect(hohmannDv(ARDEN, 400, 400)).toBe(0)
    expect(hohmannDv(ARDEN, 300, 900)).toBeCloseTo(hohmannDv(ARDEN, 900, 300), 6)
    expect(hohmannDv(ARDEN, 300, 900)).toBeGreaterThan(100)
  })

  it('plane change is expensive', () => {
    const v = circularSpeed(ARDEN, 450)
    expect(planeChangeDv(v, 30 * DEG)).toBeCloseTo(2 * v * Math.sin(15 * DEG), 6)
  })

  it('rocket equation round-trips', () => {
    const prop = propellantFor(10000, 1500, 900)
    expect(deltaV(10000, prop, 900)).toBeCloseTo(1500, 6)
  })

  it('position stays at orbital radius and inclination bounds latitude', () => {
    const o = { altKm: 450, inc: 40 * DEG, raan: 1, u0: 0 }
    let maxLat = 0
    for (let t = 0; t < period(ARDEN, 450); t += 60) {
      const p = orbitPosition(ARDEN, o, t)
      expect(Math.hypot(...p)).toBeCloseTo((3900 + 450) / 3900, 9)
      maxLat = Math.max(maxLat, Math.abs(subSatellitePoint(ARDEN, o, t).lat))
    }
    expect(maxLat / DEG).toBeGreaterThan(39)
    expect(maxLat / DEG).toBeLessThan(40.01)
  })

  it('lat/lon conversion round-trips', () => {
    for (const [la, lo] of [[0.3, 1.2], [-1.1, 5.9], [0, 0.01]]) {
      const d = dirFromLatLon(la, lo)
      const r = latLonFromDir(...d)
      expect(r.lat).toBeCloseTo(la, 9)
      expect(r.lon).toBeCloseTo(lo, 9)
    }
  })
})
