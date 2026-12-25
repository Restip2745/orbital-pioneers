/**
 * Nights many sols long, on worlds that turn slowly (PlanetArchetype.rotationHours).
 *
 * The colony keeps its 24-hour working day, but the sun is up for some two
 * weeks and gone for two. Panels give nothing at night; reactors and beamed
 * power carry on; regenerative fuel cells take up spare power by day and give
 * part of it back after sunset. Life support always comes first, then the
 * stores for the night, and industry runs on what is left.
 *
 * Near the poles the sun only skims the horizon, so a high ridge there stays
 * lit most of the time (TileTruth.lit).
 */
import { inertialToFixed, sunFixed } from './orbit'
import { latLonFromDir } from './geo'
import type { Game } from './game'
import { PERSON } from './game'
import { localGain } from './research'
import type { BaseState } from './state'
import { Terrain } from './terrain'

/** Panels on masts that follow the sun, less dust, heat and wiring: share of full sunlight they turn in. */
export const TRACKING = 0.72
/** Store this much more for the night than life support should need. */
const MARGIN = 1.25
/** The sun takes this long to clear the horizon, as a share of a turn. */
const EDGE = 0.0015

export const hasLongNight = (g: Game): boolean => !!g.planet.rotationHours

/** Sols from one sunrise to the next. */
export const turnSols = (g: Game): number => (g.planet.rotationHours ?? g.planet.dayHours) / g.planet.dayHours

export interface SunPhase {
  up: boolean
  /** Sunlight on the panels, 0–1. */
  light: number
  /** Sols until sunset (by day) or sunrise (at night). */
  left: number
  daySols: number
  nightSols: number
}

/** Where a region stands in its day and night. */
export function sunPhase(g: Game, site: { col: number; row: number }, t = g.state.t): SunPhase {
  const lit = g.tile(site.col, site.row).lit ?? 0.5
  const turn = turnSols(g)
  const sun = inertialToFixed(g.planet, sunFixed(g.planet), t)
  const noon = latLonFromDir(sun[0], sun[1], sun[2]).lon
  // Share of a turn past local noon, −0.5…0.5; it grows with time.
  let h = (Terrain.center(site.col, site.row).lon - noon) / (Math.PI * 2)
  h -= Math.round(h)
  const half = lit / 2
  const up = Math.abs(h) < half
  return {
    up,
    light: Math.max(0, Math.min(1, 0.5 + (half - Math.abs(h)) / (2 * EDGE))),
    left: (up ? half - h : h > 0 ? 1 - half - h : -half - h) * turn,
    daySols: lit * turn, nightSols: (1 - lit) * turn,
  }
}

export interface Balance {
  /** Power for life support and industry now, kW. */
  gen: number
  /** Into the stores (negative: out of them), kW. */
  flow: number
  /** The stores after this step, MWh. */
  charge: number
  /** Usual power through the day (after filling the stores) and in the dark, kW. */
  day: number
  dark: number
  /** Power there could be through a whole night, with the stores full, kW. */
  night: number
  stored: number
  /** Power until the next sunrise as things stand: from what is in the stores, plus what will still go in before sunset, kW. */
  ready: number
}

interface Load { life: number; industry: number }
interface Store { kw: number; mwh: number; efficiency: number; charge: number }

/**
 * Power now, and over a whole turn. `now` is what the plants give this moment;
 * `firm` what they give in the dark; `sunny` what the sun adds by day.
 */
export function balancePower(p: SunPhase, now: number, firm: number, sunny: number, use: Load, st: Store, hours: number): Balance {
  const nightH = Math.max(1, p.nightSols * 24), dayH = Math.max(1, p.daySols * 24)
  // Over a turn: full stores spread evenly over the night, and what it takes to fill them by day.
  const stored = Math.min(st.kw, st.mwh * 1000 / nightH)
  const night = firm + stored
  const spareDay = Math.max(0, firm + sunny - use.life)
  // Storing loses more than half: put by what life support will need, and beyond that only what industry can't use.
  const must = Math.min(stored, Math.max(0, use.life - firm) * MARGIN) * nightH / st.efficiency / dayH
  const fill = Math.min(stored * nightH / st.efficiency / dayH, spareDay, Math.max(must, spareDay - use.industry))
  const day = firm + sunny - fill
  const dark = firm + fill * st.efficiency * dayH / nightH

  const step = Math.max(hours, 1e-3), left = Math.max(1, p.left * 24)
  const have = st.charge * 1000
  let flow = 0
  if (now < use.life || !p.up) {
    const deficit = Math.min(Math.max(0, use.life - now), st.kw)
    // Industry gets only what life support won't need before the sun is back.
    const spare = p.up ? 0 : Math.max(0, have - deficit * left * 1.05) / left
    const wanted = Math.max(0, use.life + use.industry - Math.max(now, use.life))
    flow = -Math.min(have / step, st.kw, deficit + Math.min(spare, wanted))
  }
  if (now > use.life && flow === 0 && st.mwh > 0) {
    const room = (st.mwh * 1000 - have) / st.efficiency
    // Ahead of industry goes only what life support needs to reach the next sunrise.
    const goal = Math.min(st.mwh * 1000, Math.max(0, use.life - firm) * MARGIN * (p.up ? nightH : left))
    const need = Math.max(0, goal - have) / st.efficiency / left * 1.15
    flow = Math.max(0, Math.min(now - use.life, st.kw * 3, room / step, Math.max(need, now - use.life - use.industry)))
  }
  const charge = Math.max(0, Math.min(st.mwh, (have + (flow > 0 ? flow * st.efficiency : flow) * hours) / 1000))
  // What this coming (or present) night really has to live on: a new store starts out empty.
  const dusk = p.up ? Math.min(st.mwh * 1000, charge * 1000 + Math.min(Math.max(0, now - use.life), st.kw * 3) * st.efficiency * left) : charge * 1000
  const ready = firm + Math.min(st.kw, dusk / (p.up ? nightH : left))
  return { gen: now - flow, flow, charge, day, dark, night, stored, ready }
}

/** Life-support power left over through the night, kW (Infinity where nights are short). */
export function nightSpare(b: BaseState): number {
  const n = b.rates.night
  return n ? Math.min(n.gen, n.ready) - (b.rates.lifePower ?? 0) : Infinity
}

/** Will this outpost's people have power until the next sunrise? */
export const nightOk = (b: BaseState): boolean => nightSpare(b) > -0.5

/** How many more people the outpost can keep warm through the night. */
export const nightRoom = (g: Game, b: BaseState): number => Math.max(0, Math.floor(nightSpare(b) / (PERSON.powerKw * (g.planet.lifePowerMul ?? 1) * localGain(g, 'life'))))
