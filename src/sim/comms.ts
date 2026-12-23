/**
 * The ark as the colony's hub in orbit. From a low orbit the ship sees any
 * one outpost for only a few minutes per pass, so:
 *  - landers can only leave for a site while the ship passes close enough
 *    (the descent's cross-range limit); otherwise they wait for the next pass;
 *  - outposts talk to the ship (and through it, to each other) only during a
 *    pass, unless a relay satellite or a chain of ground relay towers links
 *    them in.
 * Out of contact, an outpost runs on its own: teleoperated robots slow down
 * and its reports wait for the next pass.
 */
import type { Game } from './game'
import { Terrain } from './terrain'
import { DEG, angularDistance } from './geo'
import { subSatellitePoint } from './orbit'
import type { BaseState } from './state'
import { baseSpecialty, routeBetween, tileKm } from './network'

/** Ground-to-ship central angle for a minimum elevation, rad. */
export function coverageAngle(g: Game, minElevDeg: number): number {
  const R = g.planet.radiusKm
  const h = g.state.orbit.altKm
  const e = minElevDeg * DEG
  return Math.acos((R * Math.cos(e)) / (R + h)) - e
}

/** Comms need the ship 10° above the horizon. */
export const COMM_ELEV = 10
/** A lander's descent can reach sites with the ship at least 20° up (cross-range). */
export const LAND_ELEV = 20

export function shipSees(g: Game, col: number, row: number, minElevDeg: number, t = g.state.t): boolean {
  const c = Terrain.center(col, row)
  const sub = subSatellitePoint(g.planet, g.state.orbit, t)
  return angularDistance(c.lat, c.lon, sub.lat, sub.lon) < coverageAngle(g, minElevDeg)
}

const windowCache = new Map<string, { t: number | null; from: number; until: number }>()

/**
 * When the ship next passes within reach of a tile (now, if it already is).
 * Searches up to `horizonSols` ahead; null if the orbit never gets there
 * (a site at a higher latitude than the orbit's inclination can reach).
 */
export function nextPass(g: Game, col: number, row: number, minElevDeg: number, horizonSols = 3): number | null {
  const s = g.state
  const o = s.orbit
  const key = `${s.seed},${s.planetId},${col},${row},${minElevDeg},${o.altKm.toFixed(1)},${o.inc.toFixed(4)},${o.raan.toFixed(4)},${(o.u0 ?? 0).toFixed(4)}`
  const hit = windowCache.get(key)
  // (Time also goes back: an earlier save, or a new game on the same seed.)
  if (hit && s.t >= hit.from && s.t <= hit.until && (hit.t === null || hit.t >= s.t)) return hit.t
  const step = 120
  const end = s.t + horizonSols * g.solSeconds
  let found: number | null = null
  for (let t = s.t; t <= end; t += step) {
    if (shipSees(g, col, row, minElevDeg, t)) { found = t; break }
  }
  // A pass found stays valid until it starts; "none" is rechecked every few minutes.
  windowCache.set(key, { t: found, from: s.t, until: found ?? s.t + 300 })
  if (windowCache.size > 2000) windowCache.clear()
  return found
}

/** Why a lander can't be sent to this tile with the current orbit, or ''. */
export function landingWindowBlock(g: Game, col: number, row: number): string {
  return nextPass(g, col, row, LAND_ELEV) === null ? '方舟目前的軌道經過不了這裡附近，登陸艇無法抵達。請調整軌道傾角。' : ''
}

// ── Contact network ──────────────────────────────────────────────────────

export function hasRelaySat(g: Game): boolean {
  return g.state.ship.facilities.some(id => g.tier.orbital.find(o => o.id === id)?.robotEfficiency)
}

export function hasTower(_g: Game, b: BaseState): boolean {
  return !!b.ark || b.buildings.some(x => x.def === 'commtower' && x.done && !x.broken)
}

/** How far two relay towers reach each other, km (farther from a highland). */
export function towerRange(g: Game, a: BaseState, b: BaseState): number {
  return baseSpecialty(g, a).id === 'highland' || baseSpecialty(g, b).id === 'highland' ? 1500 : 800
}

let contactMemo: { t0: number; t: number; sig: string; frac: Map<number, number> } | null = null

/** Bases in view at one instant, with the tower chain passing the link along. */
function linkedAt(g: Game, t: number): Set<number> {
  const s = g.state
  const set = new Set<number>()
  // Once the ark has landed, it is the hub on the ground: the network reaches out from it.
  if (s.ship.landed) set.add(s.ship.landed.baseId)
  else for (const b of s.bases) if (shipSees(g, b.col, b.row, COMM_ELEV, t)) set.add(b.id)
  if (!set.size) return set
  // Relay towers pass the link along: any base joined (by tower range, or a tower at each end of a route) to one in view.
  const towers = s.bases.filter(b => hasTower(g, b))
  let grew = true
  while (grew) {
    grew = false
    for (const b of towers) {
      if (set.has(b.id)) continue
      const link = towers.some(o => set.has(o.id) && (tileKm(g, b.col, b.row, o.col, o.row) <= towerRange(g, b, o) || !!routeBetween(g, b.id, o.id)?.done))
      if (link) { set.add(b.id); grew = true }
    }
    // A base without a tower still hears a tower base next door (one hop).
    for (const b of s.bases) {
      if (set.has(b.id) || hasTower(g, b)) continue
      if (towers.some(o => set.has(o.id) && tileKm(g, b.col, b.row, o.col, o.row) <= 400)) { set.add(b.id); grew = true }
    }
  }
  return set
}

/**
 * Share of the current simulation step each base spent in contact (0–1).
 * Passes last minutes and a step can be an hour, so the step is sampled
 * every two minutes rather than judged at its end.
 */
export function contactFractions(g: Game): Map<number, number> {
  const s = g.state
  const t0 = Math.min(s.t, g.stepStart ?? s.t)
  const sig = `${s.ship.landed ? 'L' : ''}${s.bases.length},${s.ship.facilities.length},${s.orbit.altKm},${s.orbit.inc},${s.bases.reduce((a, b) => a + b.buildings.length, 0)}`
  if (contactMemo && contactMemo.t === s.t && contactMemo.t0 === t0 && contactMemo.sig === sig) return contactMemo.frac
  const frac = new Map<number, number>()
  if (hasRelaySat(g)) for (const b of s.bases) frac.set(b.id, 1)
  else if (s.bases.length) {
    const n = Math.max(1, Math.ceil((s.t - t0) / 120))
    for (let i = 0; i < n; i++) {
      const t = n === 1 ? s.t : t0 + ((i + 0.5) / n) * (s.t - t0)
      for (const id of linkedAt(g, t)) frac.set(id, (frac.get(id) ?? 0) + 1 / n)
    }
  }
  contactMemo = { t0, t: s.t, sig, frac }
  return frac
}

/** Bases in contact with the ship (at some point during the current step). */
export function contactSet(g: Game): Set<number> {
  return new Set(contactFractions(g).keys())
}

export function inContact(g: Game, b: BaseState): boolean {
  return contactFractions(g).has(b.id)
}

/** Live status for the panels: linked right now? */
export function linkedNow(g: Game, b: BaseState): boolean {
  return hasRelaySat(g) || linkedAt(g, g.state.t).has(b.id)
}

/** How a base is linked: 'relay' sat, 'tower' chain, 'pass' (ship overhead), or 'none'. */
export function contactVia(g: Game, b: BaseState): 'relay' | 'tower' | 'pass' | 'none' {
  if (!linkedNow(g, b)) return 'none'
  if (hasRelaySat(g)) return 'relay'
  if (!g.state.ship.landed && shipSees(g, b.col, b.row, COMM_ELEV)) return 'pass'
  return 'tower'
}

/** Robots out of contact can't be teleoperated: they fall back to slow autonomy. */
export const OFFLINE_ROBOT_EFF = 0.7
