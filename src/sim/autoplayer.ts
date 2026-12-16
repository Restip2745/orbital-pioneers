import { FUEL_RUN_MIN_GAIN, Game } from './game'
import { baseAdvice, topSites } from './advisor'
import { eventDef, resolveEvent } from './events'
import { MILESTONES } from './saga'
import { arkLandingCheck, landArk } from './landing'
import { TILE_COLS, TILE_ROWS } from './terrain'

/**
 * A plain-rules player for balance runs: it follows the game's own advice the
 * way a careful first-time player would, never using hidden information.
 *
 * - probes the best-looking sites, founds the first outpost on the best one
 * - answers every supply request it can (delays the rest), takes the first
 *   available option on every event, sends rescues
 * - follows each outpost's urgent shipping advice, then wakes colonists into free beds
 * - founds another outpost every 60 sols while kits, landers and sleepers last (up to 4)
 *
 * It doesn't refit the ark, build the shipyard or manage hinterlands, so late
 * milestones measure what outposts reach on their own (they run autonomously by default).
 */

export interface RunReport {
  seed: string
  sols: number
  /** Sol each milestone was first reached. */
  milestones: Record<string, number>
  /** Deaths by cause (crew, colonists; robots excluded). */
  deaths: Record<string, number>
  /** Sol the ground population first fell to zero after an outpost stood, if it did. */
  wipedSol?: number
  /** Samples every `sampleEvery` sols. */
  timeline: { sol: number; ground: number; humans: number; bases: number; methalox: number }[]
  final: { ground: number; humans: number; bases: number; stasis: number; methalox: number; outcome: string | null }
  events: number
  requests: { sent: number; delayed: number }
  strategy: Strategy
  /** Ark methalox spent by what the player did (t), and brought back up from the ground. */
  fuel: { spent: Record<string, number>; returned: number; trips: Record<string, number>; emptySol?: number }
  /** ark-landing: sol the ark touched down, and how many were aboard (crew + sleepers). */
  arkLanded?: { sol: number; aboard: number }
  /** Sol each fuel building was first finished at any outpost. */
  firstBuilt: Record<string, number>
}

/**
 * eager: answer every request and shipping suggestion while fuel lasts.
 * fuel-first: land the first outpost with a landing pad, Sabatier plant and ice
 *   mine in its first cargo, keep 600 t of methalox in reserve for anything but
 *   life support, and send empty landers down only for a nearly full load of
 *   ground-made fuel.
 * robots-first: fuel-first, plus every robot aboard goes down early (a full
 *   lander of them whenever one is free) and the ark keeps building more from
 *   its own stock while there are 20 t of metal and 10 t of parts to spare.
 * ark-landing: fuel-first until the ark's methalox falls below 150 t, then (the
 *   last resort) land the ark itself on the best surveyed site and run it as a
 *   base: everyone aboard wakes up on the ground. Sites near the first outpost
 *   are probed in advance once the fuel is below 500 t.
 */
export type Strategy = 'eager' | 'fuel-first' | 'robots-first' | 'ark-landing'

export interface AutoOptions {
  sols: number
  sampleEvery?: number
  strategy?: Strategy
  /** fuel-first: smallest ground surplus (t) worth an empty lander trip. */
  fuelRunMin?: number
  /** Simulation step between decisions (seconds of game time). */
  stepSec?: number
}

export function autoplay(seed: string, o: AutoOptions): RunReport {
  const g = new Game({ seed, missionId: 'hibernation', arrivalIncDeg: 30 })
  const solSec = g.solSeconds
  const stepSec = o.stepSec ?? solSec / 4
  const sampleEvery = o.sampleEvery ?? 50
  const rep: RunReport = {
    seed, sols: o.sols, milestones: {}, deaths: {}, timeline: [],
    final: { ground: 0, humans: 0, bases: 0, stasis: 0, methalox: 0, outcome: null }, events: 0, requests: { sent: 0, delayed: 0 },
    strategy: o.strategy ?? 'eager', fuel: { spent: {}, returned: 0, trips: {} }, firstBuilt: {},
  }
  const frugal = rep.strategy !== 'eager'
  const arkLanding = rep.strategy === 'ark-landing'
  let landingProbed = false
  const robotsFirst = rep.strategy === 'robots-first'
  /** Run a player action and book the ark fuel it cost. */
  const spend = <T extends { ok: boolean }>(label: string, act: () => T): T => {
    const before = g.state.ship.stock.methalox
    const r = act()
    const used = before - g.state.ship.stock.methalox
    if (r.ok) {
      rep.fuel.spent[label] = (rep.fuel.spent[label] ?? 0) + used
      rep.fuel.trips[label] = (rep.fuel.trips[label] ?? 0) + 1
    }
    return r
  }
  /** Fuel the frugal player keeps back for life support and fuel runs. */
  const RESERVE = 600
  const canSpend = () => !frugal || g.state.ship.stock.methalox > RESERVE
  const FUEL_START = ['pad', 'sabatier', 'icemine', 'solar']
  const FUEL_RUN_MIN = o.fuelRunMin ?? 18
  let fuelKitSent = false

  // Count deaths by cause: Game.kill (groups) and Game.removePerson (named people).
  const gg = g as unknown as { kill(where: unknown, rate: number, cause: string): void; removePerson(id: number, cause: string): void }
  const kill = gg.kill.bind(g)
  gg.kill = (where, rate, cause) => {
    const before = g.totalHumans()
    kill(where, rate, cause)
    const n = before - g.totalHumans()
    if (n > 0) rep.deaths[cause] = (rep.deaths[cause] ?? 0) + n
  }
  const remove = gg.removePerson.bind(g)
  gg.removePerson = (id, cause) => {
    const p = g.person(id)
    if (p && p.kind !== 'robot') rep.deaths[cause] = (rep.deaths[cause] ?? 0) + 1
    remove(id, cause)
  }
  g.onEvent = (kind, data) => {
    if (kind === 'milestone') {
      const id = (data as { id: string }).id
      rep.milestones[id] ??= Math.floor(g.sol)
    }
  }

  let probed = false
  let lastFound = -Infinity
  let everBase = false
  let nextSample = 0
  const sol = () => g.sol

  const firstOpen = (evId: number): number => {
    const ev = g.state.events?.find(e => e.id === evId)
    if (!ev) return 0
    const base = g.state.bases.find(b => b.id === ev.baseId)
    if (!base) return 0
    const opts = eventDef(ev.defId)?.options(g, ev, base) ?? []
    const i = opts.findIndex(x => !x.blocked)
    return i < 0 ? 0 : i
  }

  const foundAt = (): boolean => {
    for (const s of topSites(g, 8)) {
      if (s.blockers.length || g.baseAt(s.col, s.row)) continue
      if (g.state.missions.some(m => m.kind === 'outpost' && m.col === s.col && m.row === s.row)) continue
      const r = spend('outpost', () => g.foundOutpost(s.col, s.row, g.suggestBaseName(), 8, 2))
      if (r.ok) return true
    }
    return false
  }

  while (sol() < o.sols && !g.state.outcome) {
    // While the ark waits for its landers to come home before it lands, no new trips.
    const holding = arkLanding && !g.state.ship.landed && g.state.ship.stock.methalox < 150
    // Decisions first.
    for (const ev of [...(g.state.events ?? [])]) {
      resolveEvent(g, ev.id, firstOpen(ev.id))
      rep.events++
    }
    for (const req of [...(g.state.requests ?? [])]) {
      const base = g.state.bases.find(b => b.id === req.baseId)
      if (!base) { g.resolveRequest(req.id, 'later'); continue }
      const send = !holding && (req.kind === 'fuel' || req.kind === 'life' || canSpend())
      const r = !send ? { ok: false } : req.kind === 'fuel'
        ? spend('fuel run', () => g.fuelRun(base.id))
        : spend(`request: ${req.kind}`, () => g.transport(base.id, g.suggestTransport(base, req.kind, req.forBuildings)))
      if (r.ok) { g.resolveRequest(req.id, 'sent'); rep.requests.sent++ } else { g.resolveRequest(req.id, 'later'); rep.requests.delayed++ }
    }
    for (const st of holding ? [] : [...(g.state.stranded ?? [])]) {
      if (!g.state.missions.some(m => m.rescueId === st.id)) spend('rescue', () => g.launchRescue(st.id))
    }

    // Survey, then the first outpost.
    if (!probed && g.scannedFraction() > 0.3) {
      for (const s of topSites(g, 3)) spend('probe', () => g.launchProbe(s.col, s.row))
      probed = true
    }
    const outpostFlying = g.state.missions.some(m => m.kind === 'outpost')
    if (probed && !g.state.bases.length && !outpostFlying && sol() > 3) {
      if (foundAt()) lastFound = sol()
    }

    // Fuel first: the first cargo brings what makes fuel on the ground.
    if (frugal && !holding && !fuelKitSent && g.state.bases.length && g.landersFree() > 0) {
      const b = g.state.bases[0]
      for (const id of FUEL_START) g.planBuilding(b.id, id)
      if (spend('fuel plant kit', () => g.transport(b.id, g.suggestTransport(b, 'build', FUEL_START))).ok) fuelKitSent = true
    }
    // Bring the surplus up whenever there is some.
    if (frugal && !holding) {
      for (const b of g.state.bases) {
        if (g.landersFree() < 1 || g.state.ship.stock.methalox > g.caps().methaloxT - 30) break
        // An empty lander burns ~10 t going down: only worth it for a nearly full load.
        if (g.fuelExportable(b) >= FUEL_RUN_MIN && g.fuelRunGain(b) >= FUEL_RUN_MIN_GAIN) spend('fuel run', () => g.fuelRun(b.id))
      }
    }

    // Last resort: bring the ark down before its fuel is gone.
    if (arkLanding && !g.state.ship.landed && g.state.bases.length) {
      const sh = g.state.ship
      const home = g.state.bases[0]
      const near = (c: number, r: number) => Math.hypot(Math.min(Math.abs(c - home.col), TILE_COLS - Math.abs(c - home.col)), r - home.row)
      if (sh.stock.methalox < 500 && !landingProbed) {
        // Survey flat, firm ground near the first outpost so there is somewhere to land.
        const cands: { c: number; r: number; d: number }[] = []
        for (let r = 2; r < TILE_ROWS - 2; r++) for (let c = 0; c < TILE_COLS; c++) {
          const d = near(c, r)
          const v = g.tileView(c, r)
          if (d >= 1 && d <= 6 && !v.surveyed && !g.baseAt(c, r) && (v.slopeDeg ?? 99) < 6 && !v.polarCap) cands.push({ c, r, d })
        }
        cands.sort((a, b) => a.d - b.d)
        for (const x of cands.slice(0, Math.min(4, g.state.ship.probes))) spend('probe', () => g.launchProbe(x.c, x.r))
        landingProbed = true
      }
      if (sh.stock.methalox < 150 && !g.state.missions.length) {
        let best: { c: number; r: number; d: number } | null = null
        for (let r = 2; r < TILE_ROWS - 2; r++) for (let c = 0; c < TILE_COLS; c++) {
          if (!arkLandingCheck(g, c, r).ok) continue
          const d = near(c, r)
          if (!best || d < best.d) best = { c, r, d }
        }
        if (best) {
          const aboard = sh.crew + sh.stasis
          if (!landArk(g, best.c, best.r)) rep.arkLanded = { sol: Math.floor(sol()), aboard }
        }
      }
    }
    // The landed ark is run by hand: build what the advice says, keeping every crew busy.
    for (const b of g.state.bases) {
      if (g.isAuto(b)) continue
      const queued = b.buildings.filter(x => !x.done).length
      if (queued >= g.buildCrews(b) + 1) continue
      const pick = baseAdvice(g, b).find(a => a.build && !g.canBuild(b, a.build))
      if (pick?.build) g.queueBuilding(b.id, pick.build, true)
    }

    // Robots first: build them on the ark and send them down by the lander-load.
    if (robotsFirst && g.state.bases.length) {
      const sh = g.state.ship
      if (sh.stock.metals > 20 && sh.stock.parts > 10 && sh.fabQueue.filter(j => j.id === 'robot').length < 2) g.queueFab('product', 'robot')
      const b = g.state.bases[0]
      const per = Math.floor(g.tier.lander.payloadT / 1.5)
      if (g.landersFree() > 0 && sh.robots >= Math.min(per, 8) && canSpend()) {
        spend('robots', () => g.transport(b.id, { colonists: 0, crew: 0, robots: Math.min(sh.robots, per), embryos: 0, stock: {}, items: {} }))
      }
    }

    // Keep outposts supplied.
    for (const b of holding ? [] : g.state.bases) {
      if (g.landersFree() < 1) break
      const adv = baseAdvice(g, b).find(a => a.transport && (a.urgent || a.transport === 'people' || a.transport === 'robots'))
      if (!adv?.transport) continue
      if (adv.transport !== 'life' && adv.transport !== 'fuel' && !canSpend()) continue
      if (adv.transport === 'fuel') spend('fuel run', () => g.fuelRun(b.id))
      else spend(`advice: ${adv.transport}`, () => g.transport(b.id, g.suggestTransport(b, adv.transport!, adv.waitingIds ?? [])))
    }

    // Expand.
    if (g.state.bases.length && g.state.bases.length < 4 && sol() - lastFound > 60 && !outpostFlying
      && g.state.ship.outpostKits > 0 && g.state.ship.stasis >= 8 && g.landersFree() > 0 && (!frugal || g.state.ship.stock.methalox > RESERVE + 200)) {
      if (foundAt()) lastFound = sol()
    }

    const before = g.state.ship.stock.methalox
    g.advance(stepSec)
    // Anything that raised the ark's tanks during the step came up from the ground.
    const gained = g.state.ship.stock.methalox - before
    if (gained > 0) rep.fuel.returned += gained
    if (rep.fuel.emptySol === undefined && g.state.ship.stock.methalox < 50) rep.fuel.emptySol = Math.floor(sol())
    for (const id of ['pad', 'sabatier']) {
      if (rep.firstBuilt[id] === undefined && g.state.bases.some(b => b.buildings.some(x => x.def === id && x.done))) rep.firstBuilt[id] = Math.floor(sol())
    }

    const ground = g.groundPopulation()
    if (g.state.bases.length) everBase = true
    if (everBase && ground === 0 && rep.wipedSol === undefined) rep.wipedSol = Math.floor(sol())
    if (sol() >= nextSample) {
      rep.timeline.push({ sol: Math.floor(sol()), ground, humans: g.totalHumans(), bases: g.state.bases.length, methalox: Math.round(g.state.ship.stock.methalox) })
      nextSample += sampleEvery
    }
  }
  rep.final = {
    ground: g.groundPopulation(), humans: g.totalHumans(), bases: g.state.bases.length, stasis: g.state.ship.stasis,
    methalox: Math.round(g.state.ship.stock.methalox), outcome: g.state.outcome,
  }
  return rep
}

/** Milestones in story order, for reports. */
export const MILESTONE_ORDER = MILESTONES.map(m => ({ id: m.id, name: m.name }))
