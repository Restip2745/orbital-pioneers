import type { PlanetArchetype } from '../data/types'
import { DEG, latLonFromDir, type Vec3 } from './geo'

export const G0 = 9.80665

/** A circular orbit. Angles in radians, altitude in km, times in seconds. */
export interface Orbit {
  altKm: number
  inc: number
  /** Longitude of the ascending node in the inertial frame. */
  raan: number
  /** Argument of latitude at t = 0. */
  u0: number
}

/** Gravitational parameter μ = g·R², m³/s². */
export function mu(p: PlanetArchetype): number {
  const r = p.radiusKm * 1000
  return p.gravity * r * r
}

export function semiMajorM(p: PlanetArchetype, altKm: number): number {
  return (p.radiusKm + altKm) * 1000
}

export function circularSpeed(p: PlanetArchetype, altKm: number): number {
  return Math.sqrt(mu(p) / semiMajorM(p, altKm))
}

/** Orbital period, s: T = 2π √(a³/μ). */
export function period(p: PlanetArchetype, altKm: number): number {
  const a = semiMajorM(p, altKm)
  return 2 * Math.PI * Math.sqrt((a * a * a) / mu(p))
}

export function meanMotion(p: PlanetArchetype, altKm: number): number {
  return (2 * Math.PI) / period(p, altKm)
}

/** Two-burn Hohmann transfer between circular orbits, m/s. */
export function hohmannDv(p: PlanetArchetype, alt1Km: number, alt2Km: number): number {
  const m = mu(p)
  const r1 = semiMajorM(p, alt1Km), r2 = semiMajorM(p, alt2Km)
  if (Math.abs(r1 - r2) < 1) return 0
  const at = (r1 + r2) / 2
  const v1 = Math.sqrt(m / r1), v2 = Math.sqrt(m / r2)
  const vp = Math.sqrt(m * (2 / r1 - 1 / at))
  const va = Math.sqrt(m * (2 / r2 - 1 / at))
  return Math.abs(vp - v1) + Math.abs(v2 - va)
}

/** Simple plane change at speed v by angle Δi, m/s. */
export function planeChangeDv(v: number, dInc: number): number {
  return 2 * v * Math.sin(Math.abs(dInc) / 2)
}

/** Tsiolkovsky: propellant (same units as m0) to give Δv to initial mass m0. */
export function propellantFor(m0: number, dv: number, isp: number): number {
  return m0 * (1 - Math.exp(-dv / (isp * G0)))
}

/** Tsiolkovsky: Δv available from a wet mass and propellant load. */
export function deltaV(wet: number, prop: number, isp: number): number {
  if (prop <= 0 || wet <= prop) return 0
  return isp * G0 * Math.log(wet / (wet - prop))
}

/** Argument of latitude at time t. */
export function argLat(p: PlanetArchetype, o: Orbit, t: number): number {
  return o.u0 + meanMotion(p, o.altKm) * t
}

/**
 * Inertial position on a circular orbit as a unit-radius-scaled vector
 * (planet radius = 1). The planet spins about +Y in the same sense as
 * three.js `rotation.y`, and prograde orbits move the same way.
 */
export function orbitPosition(p: PlanetArchetype, o: Orbit, t: number, out: Vec3 = [0, 0, 0]): Vec3 {
  return orbitPositionAtU(p, o, argLat(p, o, t), out)
}

export function orbitPositionAtU(p: PlanetArchetype, o: Orbit, u: number, out: Vec3 = [0, 0, 0]): Vec3 {
  const r = (p.radiusKm + o.altKm) / p.radiusKm
  const cO = Math.cos(o.raan), sO = Math.sin(o.raan)
  const ci = Math.cos(o.inc), si = Math.sin(o.inc)
  // Node vector N = rotY(Ω)·X ; in-plane perpendicular M = cos i · rotY(Ω)·(−Z) + sin i · Y
  const Nx = cO, Nz = -sO
  const Mx = ci * -sO, My = si, Mz = ci * -cO
  const cu = Math.cos(u), su = Math.sin(u)
  out[0] = r * (cu * Nx + su * Mx)
  out[1] = r * (su * My)
  out[2] = r * (cu * Nz + su * Mz)
  return out
}

/** Planet rotation angle at time t, radians. */
export function planetRotation(p: PlanetArchetype, t: number): number {
  return (2 * Math.PI * t) / ((p.rotationHours ?? p.dayHours) * 3600)
}

/** Where the sun is in the sky's own frame (the scene lights the planet from here). */
export function sunFixed(p: PlanetArchetype): Vec3 {
  return [1, p.sunLatDeg === undefined ? 0.12 : Math.hypot(1, 0.35) * Math.tan(p.sunLatDeg * DEG), 0.35]
}

/** Convert an inertial vector to the planet-fixed frame at time t. */
export function inertialToFixed(p: PlanetArchetype, v: Vec3, t: number): Vec3 {
  const th = planetRotation(p, t)
  const c = Math.cos(th), s = Math.sin(th)
  // rotY(−θ)
  return [c * v[0] - s * v[2], v[1], s * v[0] + c * v[2]]
}

/** Sub-satellite point (planet-fixed lat/lon) at time t. */
export function subSatellitePoint(p: PlanetArchetype, o: Orbit, t: number): { lat: number; lon: number } {
  const v = inertialToFixed(p, orbitPosition(p, o, t), t)
  return latLonFromDir(v[0], v[1], v[2])
}

/** Ground swath half-width, radians, for the scanner at this altitude. */
export function swathHalfWidth(swathDeg: number, altKm: number): number {
  return (swathDeg / 2) * DEG * Math.max(0.5, Math.min(3, altKm / 400))
}

/** Scan quality 0–1: lower orbits resolve more detail. */
export function scanQuality(altKm: number): number {
  return Math.max(0.2, Math.min(1, 1.15 - altKm / 1500))
}
