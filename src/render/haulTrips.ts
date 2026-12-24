/**
 * The timetable of the trucks between an outpost and one hinterland region.
 *
 * It is worked out from a clock alone, so nothing is stored or saved: time is
 * cut into slots, a slot may send one truck off, and where that truck is
 * follows from how long ago it left. Working more facilities out there fills
 * more of the slots; trucks already on the road keep their places.
 */
import type { Game } from '../sim/game'
import type { Annex, BaseState } from '../sim/state'

/** At most one truck leaves the outpost in this long, game seconds. */
export const SLOT = 1500
/** Loading or unloading, game seconds. */
export const DWELL = 2400
/** Pace near either end and out on the open road, m/s, and how far "near" goes, metres. */
export const V_NEAR = 5.5
const V_FAR = 9
const NEAR_M = 1500

export type Load = 'tank' | 'ore' | 'pods'

export interface Trip {
  k: number
  leg: 'out' | 'there' | 'back' | 'home'
  /** Metres from the outpost along the road. */
  s: number
  /** How far through its stop (0–1), while stopped at either end. */
  u: number
}

/** A fixed random number (0–1) for truck `k` of region `id`. */
export function chance(id: number, k: number, salt = 0): number {
  let h = Math.imul(id ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((k | 0) + 0x7f4a7c15, 0xc2b2ae35) ^ Math.imul(salt + 1, 0x27d4eb2f)
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d)
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39)
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296
}

/** Driving time over a road of `d` metres. */
export function legTime(d: number): number {
  return d <= 2 * NEAR_M ? d / V_NEAR : 2 * NEAR_M / V_NEAR + (d - 2 * NEAR_M) / V_FAR
}

/** Metres covered `t` seconds after setting off on a road of `d` metres. */
export function driven(t: number, d: number): number {
  const slow = Math.min(NEAR_M, d / 2) / V_NEAR
  const all = legTime(d)
  if (t <= slow) return Math.max(0, t) * V_NEAR
  if (t >= all - slow) return d - Math.max(0, all - t) * V_NEAR
  return NEAR_M + (t - slow) * V_FAR
}

/** Every truck out at clock time `t`; `share` is the part of the slots in use. */
export function tripsAt(id: number, t: number, d: number, share: number): Trip[] {
  const out: Trip[] = []
  const L = legTime(d)
  const whole = 2 * L + 2 * DWELL
  for (let k = Math.floor((t - whole) / SLOT) - 1; k * SLOT <= t; k++) {
    if (chance(id, k) >= share) continue
    const e = t - (k + 0.6 * chance(id, k, 1)) * SLOT
    if (e < 0 || e >= whole) continue
    if (e < L) out.push({ k, leg: 'out', s: driven(e, d), u: 0 })
    else if (e < L + DWELL) out.push({ k, leg: 'there', s: d, u: (e - L) / DWELL })
    else if (e < 2 * L + DWELL) out.push({ k, leg: 'back', s: d - driven(e - L - DWELL, d), u: 0 })
    else out.push({ k, leg: 'home', s: 0, u: (e - 2 * L - DWELL) / DWELL })
  }
  return out
}

/** What a facility out there sends home. */
const LOAD: Record<string, Load> = { mine: 'ore', icemine: 'tank', deepdrill: 'tank', chem: 'tank', atmo: 'tank', seawater: 'tank', floater: 'tank' }

/** How busy a hinterland road is, how long it is so far (metres) and what the trucks carry. */
export function haulage(g: Game, b: BaseState, a: Annex): { share: number; metres: number; loads: Load[] } {
  // Still being built: now and then a truck takes materials up to the head of the road.
  if (!a.done) return { share: a.progress > 0 ? 0.2 : 0, metres: a.km * 1000 * a.progress, loads: ['pods'] }
  let share = 0
  const loads: Load[] = []
  for (const x of b.buildings) {
    if (x.annex !== a.id) continue
    if (!x.done) { share += 0.15; loads.push('pods'); continue }
    if (x.broken) continue
    const load = LOAD[x.def]
    // Power comes home by cable: only the odd service run.
    if (load || g.buildingDef(x.def).category === 'extraction') { share += 0.33; loads.push(load ?? 'pods', load ?? 'pods') }
    else { share += 0.1; loads.push('pods') }
  }
  return { share: Math.min(0.85, share), metres: a.km * 1000, loads }
}
