import { PLANETS } from '../data/registry'
import { FUEL_RUN_MIN_GAIN, Game } from './game'
import { assessSite, baseAdvice, topSites } from './advisor'
import { autoMeteor, type MeteorEvent } from './meteor'
import { autoMining } from './mining'
import { unlocked } from './unlock'
import { eventDef, resolveEvent } from './events'
import { MILESTONES } from './saga'
import { arkLandingCheck, landArk } from './landing'
import { TILE_COLS, TILE_ROWS } from './terrain'
import { transferToYard, moveYardCrew, yardNeed, yardProgress, segments as arkSegments, YARD_FULL_CREW } from './shipyard'
import { buildRoute, keepTarget, launchPioneers, OVERLAND, pioneerPlan, routesOf, tileKm } from './network'
import { answerNext, trialSites } from './nextgen'
import { levelOf } from './hinterland'
import { MOOR_KM } from './ocean'
import { bigWave, crisisPeakHs, forecastsWaves, waveToll } from './waves'
import { crisisCargo, evacuees, harden, hardenCost, readiness, type CrisisRecord } from './crisis'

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
 * It doesn't refit the ark or manage hinterlands. Only the yard-* strategies
 * build the shipyard; otherwise late milestones measure what outposts reach on
 * their own (they run autonomously by default).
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
  /** Meteorites come down anywhere, those near an outpost, those that struck, and the people they killed. */
  meteors: { seen: number; near: number; hits: number; deaths: number }
  requests: { sent: number; delayed: number }
  /** Asteroid mining, if it was played. */
  mining?: import('./mining').MiningState
  strategy: Strategy
  /** Ark methalox spent by what the player did (t), and brought back up from the ground. */
  fuel: { spent: Record<string, number>; returned: number; trips: Record<string, number>; emptySol?: number }
  /** ark-landing: sol the ark touched down, and how many were aboard (crew + sleepers). */
  arkLanded?: { sol: number; aboard: number }
  /** Sol each fuel building was first finished at any outpost. */
  firstBuilt: Record<string, number>
  /** Every crisis lived through, with its losses. */
  crises: (CrisisRecord & { people: number })[]
  /** Shipyard strategies: how the second ark went. */
  yard?: {
    /** Sol each segment was started / finished. */
    started: Record<string, number>
    done: Record<string, number>
    /** Tonnes delivered by route: ark hold, landers, launch facilities. */
    from: { ark: number; landers: number; launch: number }
    progress: number
    crew: number
    /** What was still missing at the end (t / units). */
    need: Record<string, number>
    /** Highest outpost level reached, sol each level was first reached. */
    levelAt: Record<string, number>
    reactorYears: number
  }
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
 * yard-early / yard-late / yard-robots / yard-max: play for the second ark
 *   (fuel-first underneath). The shipyard goes up at sol 20 (early) or once an
 *   outpost is Lv3; grown outposts plan lab, clean room, launch pad and mass
 *   driver and keep adding mines; crew moves into the yard; the ark makes
 *   electronics and hands its hold over (late: only once the ground makes
 *   electronics). yard-robots adds robots-first; yard-max also lifts parts and
 *   polymers by lander on ark fuel and adds Sabatier plants at launch pads.
 * land-early: the gravity-well play. Probe the best sites, land the ark on the
 *   best one that passes the landing check (no outposts by lander first),
 *   then grow from the ground: the ark base builds what its advice says, sends
 *   a pioneer team to the best free site in reach every 60 sols once it has
 *   people to spare, and plans the launch-complex chain (geothermal power,
 *   pad, fuel plant, lab, fab, chem, clean room, reactor, launch complex) plus
 *   extra fuel plants with their own power once the complex stands.
 * sea-city: ocean worlds. robots-first, then four more outposts on open, warm, slow water, all joined by sea lanes.
 */
export type Strategy = 'eager' | 'fuel-first' | 'robots-first' | 'ark-landing' | 'yard-early' | 'yard-late' | 'yard-robots' | 'yard-max' | 'land-early' | 'sea-city'
export const STRATEGIES: Strategy[] = ['eager', 'fuel-first', 'robots-first', 'ark-landing', 'yard-early', 'yard-late', 'yard-robots', 'yard-max', 'land-early', 'sea-city']

export interface AutoOptions {
  sols: number
  /** Planet archetype (default: Arden). */
  planetId?: string
  /** Ark blueprint / mission profile (default: hibernation). */
  missionId?: string
  /** Ice worlds: how to answer the ocean-life decision (default: the first option, protect). */
  ocean?: 'protect' | 'study' | 'exploit'
  /** Called with the finished game, for inspection. */
  inspect?: (g: Game) => void
  sampleEvery?: number
  strategy?: Strategy
  /** The planet's crises: get ready for each one (default), do nothing special, or play without them. */
  crisis?: 'prepare' | 'ignore' | 'off'
  /** Meteorites: build the telescope and take cover (default), do without the telescope, or play without them. */
  meteors?: 'watch' | 'blind' | 'off'
  /** Mine asteroids once the yard stands (yard strategies; default off). */
  mining?: boolean
  /** fuel-first: smallest ground surplus (t) worth an empty lander trip. */
  fuelRunMin?: number
  /** Simulation step between decisions (seconds of game time). */
  stepSec?: number
}

export function autoplay(seed: string, o: AutoOptions): RunReport {
  const g = new Game({ seed, missionId: o.missionId ?? 'hibernation', arrivalIncDeg: PLANETS[o.planetId ?? '']?.style === 'lunar' ? 85 : 30, planetId: o.planetId })
  const solSec = g.solSeconds
  const stepSec = o.stepSec ?? solSec / 4
  const sampleEvery = o.sampleEvery ?? 50
  const rep: RunReport = {
    seed, sols: o.sols, milestones: {}, deaths: {}, timeline: [],
    final: { ground: 0, humans: 0, bases: 0, stasis: 0, methalox: 0, outcome: null }, events: 0, meteors: { seen: 0, near: 0, hits: 0, deaths: 0 }, requests: { sent: 0, delayed: 0 },
    strategy: o.strategy ?? 'eager', fuel: { spent: {}, returned: 0, trips: {} }, firstBuilt: {}, crises: [],
  }
  const crisisPlay = o.crisis ?? 'prepare'
  /** People on the ground when each crisis began. */
  const crisisPops: number[] = []
  const frugal = rep.strategy !== 'eager'
  const arkLanding = rep.strategy === 'ark-landing'
  let landingProbed = false
  const yardPlay = rep.strategy.startsWith('yard-')
  const yardMax = rep.strategy === 'yard-max'
  const landEarly = rep.strategy === 'land-early'
  const seaCity = rep.strategy === 'sea-city'
  let lastPioneer = -Infinity
  let landProbes = 0
  /** land-early: what the ark base plans toward its own rocket to orbit. */
  const LIFT_PLAN = ['geothermal', 'pad', 'sabatier', 'lab', 'fab', 'chem', 'geothermal', 'cleanroom', 'reactor', 'launchpad']
  const robotsFirst = rep.strategy === 'robots-first' || rep.strategy === 'yard-robots' || yardMax || seaCity
  /** yard-max: an outpost already makes its own electronics. */
  const hasCleanroom = () => g.state.bases.some(b => b.buildings.some(x => x.def === 'cleanroom' && x.done))
  if (yardPlay) rep.yard = { started: {}, done: {}, from: { ark: 0, landers: 0, launch: 0 }, progress: 0, crew: 0, need: {}, levelAt: {}, reactorYears: 0 }
  /** Facilities a player aiming for the second ark plans at every outpost (each starts once unlocked and paid for). */
  const YARD_PLAN = ['mine', 'chem', 'fab', 'lab', 'mine', 'cleanroom', 'launchpad', 'massdriver'].filter(id => g.hasBuildingDef(id))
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
  /** The power plant to add next to a fuel plant: solar, or where the sun is no use (methane-sea worlds) a river dam or wind turbine. */
  const powerFor = (b: { col: number; row: number }) => g.terrain.ocean ? (g.tile(b.col, b.row).heat ?? 0) > 0.3 ? 'otec' : 'wind' : g.planet.tidalLock
    // Tidally locked: the sunward edge of the twilight band runs on solar, the nightward edge on wind.
    ? (g.buildingDef('solar').solarPeakKw ?? 0) * g.solarFactor(b).factor >= g.buildingDef('wind').power * g.groundFactor(g.buildingDef('wind'), b) ? 'solar' : 'wind'
    : !g.hasBuildingDef('solar') || !g.buildingDef('solar').hidden ? 'solar'
    : g.hasBuildingDef('hydro') && (g.tile(b.col, b.row).flow ?? 0) >= 0.3 ? 'hydro' : 'wind'
  const FUEL_START = ['pad', 'sabatier', 'icemine', 'solar']
  const FUEL_RUN_MIN = o.fuelRunMin ?? 18
  let fuelKitSent = false

  // Count deaths by cause: Game.kill and accident (groups) and Game.removePerson (named people).
  const gg = g as unknown as { kill(where: unknown, rate: number, cause: string): void; accident: Game['accident']; removePerson(id: number, cause: string): void }
  const kill = gg.kill.bind(g)
  gg.kill = (where, rate, cause) => {
    const before = g.totalHumans()
    kill(where, rate, cause)
    const n = before - g.totalHumans()
    if (n > 0) rep.deaths[cause] = (rep.deaths[cause] ?? 0) + n
  }
  const accident = gg.accident.bind(g)
  gg.accident = (b, expected, cause) => {
    const before = b.adults
    accident(b, expected, cause)
    if (b.adults < before) rep.deaths[cause] = (rep.deaths[cause] ?? 0) + 1
  }
  const remove = gg.removePerson.bind(g)
  gg.removePerson = (id, cause) => {
    const p = g.person(id)
    if (p && p.kind !== 'robot') rep.deaths[cause] = (rep.deaths[cause] ?? 0) + 1
    remove(id, cause)
  }
  g.onEvent = (kind, data) => {
    if (kind === 'waveHit') {
      const { dead } = data as { dead: number }
      if (dead) rep.deaths['巨浪打上甲板'] = (rep.deaths['巨浪打上甲板'] ?? 0) + dead
    }
    if (kind === 'meteor') { 
      const e = data as MeteorEvent
      if (e.base) rep.meteors.near++
      rep.meteors.seen++
      if (e.hit) rep.meteors.hits++
      rep.meteors.deaths += e.deaths
      if (e.deaths) rep.deaths['隕石撞擊'] = (rep.deaths['隕石撞擊'] ?? 0) + e.deaths
    }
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
    if (ev.defId === 'ocean_life' && o.ocean) {
      const want = ['protect', 'study', 'exploit'].indexOf(o.ocean)
      if (opts[want] && !opts[want].blocked) return want
    }
    // The city holds together: its parts stay in reach of each other, off the moorings.
    if (seaCity && ev.defId === 'sea_move') return 1
    const i = opts.findIndex(x => !x.blocked)
    return i < 0 ? 0 : i
  }

  /** sea-city: open water near the first outpost, warm and slow, too deep to moor: one more part of the city. */
  const seaSites = () => {
    const home = g.state.bases[0]
    const out: { col: number; row: number; score: number; blockers: string[] }[] = []
    for (let row = 3; row < TILE_ROWS - 3; row++) for (let col = 0; col < TILE_COLS; col++) {
      const t = g.tile(col, row)
      if ((t.shallowKm ?? 0) <= MOOR_KM || g.baseAt(col, row)) continue
      const a = assessSite(g, col, row)
      if (!a || a.blockers.length) continue
      const km = tileKm(g, col, row, home.col, home.row)
      if (km > OVERLAND.maxKm) continue
      out.push({ col, row, blockers: [], score: (t.heat ?? 0) * 2 - (t.curMs ?? 0) * 6 - km / 8000 })
    }
    return out.sort((a, b) => b.score - a.score).slice(0, 8)
  }

  const foundAt = (): boolean => {
    for (const s of seaCity && g.state.bases.length ? seaSites() : topSites(g, 8)) {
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
    // Introductions are read at once, as the dialogs do; the next one waits for that.
    g.state.featureNews = undefined
    if (g.state.budget) g.state.budget.news = undefined
    if (g.state.next?.ask) {
      const n = g.state.next
      answerNext(g, { offer: 'go', flaw: 'again', checker: 'crew', site: String(trialSites(g)[0]?.id), scope: 'both' }[n.ask!])
      n.news = undefined
    }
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

    // The telescope as soon as the ark can spare it, and whatever comes down after that.
    if (o.meteors === 'off') g.state.meteorNextT = Infinity
    else {
      if (o.meteors !== 'blind') {
        const sh = g.state.ship
        if (!sh.landed && unlocked(g, 'telescope') && !sh.facilities.includes('telescope') && !sh.fabQueue.some(j => j.id === 'telescope')) {
          if ((sh.items.electronics ?? 0) < 4 && !sh.fabQueue.some(j => j.id === 'electronics')) g.queueFab('product', 'electronics')
          g.queueFab('facility', 'telescope')
        }
      }
      autoMeteor(g)
    }
    if (o.mining) autoMining(g)

    // The planet's crisis: reinforce, fill the stores, and send back whoever can't be kept warm.
    const cr = g.state.crisis
    if (crisisPlay === 'off') g.state.crisisNextT = Infinity
    if (cr?.phase === 'warn') crisisPops[cr.n] = g.groundPopulation()
    // At sea sheltering is a standing order: back to work once the great waves are over.
    if (!cr && g.terrain.ocean) for (const b of g.state.bases) b.shelter = undefined
    if (crisisPlay === 'prepare' && cr) {
      const left = (cr.start - g.state.t) / g.solSeconds
      for (const b of g.state.bases) {
        const h = hardenCost(b)
        if (cr.phase === 'warn' && (h.can === h.n || h.can >= 8 || left < 3)) harden(g, b)
        const r = readiness(g, b)
        if (!r) continue
        const hs = crisisPeakHs(g, b)
        b.shelter = !r.ok || r.hard.done < r.hard.total / 2 || (hs !== undefined && waveToll(g, b, bigWave(hs).over, false).deaths > 0.3)
        b.shelterWarned = r.ok && r.hard.done >= r.hard.total / 2 && forecastsWaves(g)
        if (left < 5) { const n = evacuees(g, b); if (n > 0) spend('evacuate', () => g.sendToStasis(b.id, n)) }
        else if (left < 40 && (!r.ok || h.can < h.n) && !holding && g.landersFree() > 0 && !g.state.missions.some(m => m.kind === 'transport' && m.baseId === b.id)) {
          const load = crisisCargo(g, b)
          if (load) spend('crisis stores', () => g.transport(b.id, load))
        }
      }
    }

    // Survey, then the first outpost.
    if (!probed && g.scannedFraction() > 0.3) {
      for (const s of topSites(g, 3)) spend('probe', () => g.launchProbe(s.col, s.row))
      probed = true
    }
    const outpostFlying = g.state.missions.some(m => m.kind === 'outpost')
    if (!landEarly && probed && !g.state.bases.length && !outpostFlying && sol() > 3) {
      if (foundAt()) lastFound = sol()
    }

    // Fuel first: the first cargo brings what makes fuel on the ground.
    if (frugal && !landEarly && !holding && !fuelKitSent && g.state.bases.length && g.landersFree() > 0 && !g.state.ship.landed) {
      const b = g.state.bases[0]
      const start = FUEL_START.map(id => (id === 'solar' ? powerFor(b) : id))
      for (const id of start) g.planBuilding(b.id, id)
      if (spend('fuel plant kit', () => g.transport(b.id, g.suggestTransport(b, 'build', start))).ok) fuelKitSent = true
    }
    // Bring the surplus up whenever there is some.
    if (frugal && !holding) {
      for (const b of g.state.bases) {
        if (g.landersFree() < 1 || g.state.ship.stock.methalox > g.caps().methaloxT - 30) break
        // An empty lander burns ~10 t going down: only worth it for a nearly full load.
        // Once the shipyard stands, ground fuel goes into launches unless the ark is getting low.
        if (yardPlay && g.state.yard && g.state.ship.stock.methalox > 1500) break
        if (yardMax && g.state.yard && g.state.ship.stock.methalox > 700 && b.buildings.some(x => x.def === 'launchpad' && x.done)) continue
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
    // Gravity well: bring the ark down as soon as a probed site will take it.
    if (landEarly && probed && !g.state.ship.landed && !g.state.missions.length) {
      let best = null as { c: number; r: number; score: number } | null
      g.state.surveyed.forEach((v, i) => {
        if (!v) return
        const c = i % TILE_COLS, r = Math.floor(i / TILE_COLS)
        const a = assessSite(g, c, r)
        if (a && (!best || a.score > best.score) && arkLandingCheck(g, c, r).ok) best = { c, r, score: a.score }
      })
      if (best) {
        const aboard = g.state.ship.crew + g.state.ship.stasis
        if (!landArk(g, best.c, best.r)) rep.arkLanded = { sol: Math.floor(sol()), aboard }
      } else if (g.state.ship.probes > 0 && landProbes < 4) {
        // None of the probed sites will do: probe the next few.
        landProbes++
        for (const x of topSites(g, 3 + landProbes * 3).slice(-3)) spend('probe', () => g.launchProbe(x.col, x.row))
      }
    }
    if (landEarly && g.state.ship.landed) {
      const s = g.state
      for (const b of s.bases) {
        const lv = levelOf(b)
        if (b.ark || lv >= 3) {
          for (const id of LIFT_PLAN) {
            if (!g.hasBuildingDef(id)) continue
            const n = LIFT_PLAN.filter(x => x === id).length
            const have = b.buildings.filter(x => x.def === id).length + (b.plan ?? []).filter(x => x === id).length
            if (have >= n) continue
            if (g.canBuild(b, id).startsWith('需先達到')) continue
            if (id === 'launchpad' && !b.ark) continue
            g.planBuilding(b.id, id)
          }
        }
        if (b.ark) {
          // Metal is what everything here waits on (pioneer kits, routes, the launch complex): keep adding mines.
          if (b.rates.net.metals < 1.5 && b.buildings.filter(x => x.def === 'mine').length < 10 && !b.plan?.includes('mine') && !b.buildings.some(x => x.def === 'mine' && !x.done)) g.planBuilding(b.id, 'mine')
          // Children grow up and need beds.
          const pop = b.adults + b.children.reduce((a, c) => a + c.count, 0)
          if (b.rates.housing - pop < 24 && !b.plan?.includes('habitat') && !b.buildings.some(x => x.def === 'habitat' && !x.done)) g.planBuilding(b.id, 'habitat')
        }
        // The launch complex burns hydrogen: up to 8 electrolysis plants, each with geothermal power.
        if (b.buildings.some(x => x.def === 'launchpad' && x.done) && !s.liftoff && b.buildings.filter(x => x.def === 'sabatier').length < 8 && !b.plan?.includes('sabatier') && !g.canBuild(b, 'sabatier')) {
          g.planBuilding(b.id, 'sabatier')
          for (let i = 0; i < 4; i++) g.planBuilding(b.id, 'geothermal')
        }
      }
      // Pioneers from the biggest base to the best free site in reach.
      const home = [...s.bases].sort((a, c) => c.adults - a.adults)[0]
      if (home && sol() - lastPioneer > 60 && home.adults >= 60 && s.bases.length < 8 && !(s.convoys ?? []).some(c => c.kind === 'pioneer')) {
        // Regions are big on a big planet: a pioneer team reaches only the next few, so pick the best of those.
        let pick = null as { c: number; r: number; score: number } | null
        for (let r = 0; r < TILE_ROWS; r++) for (let c = 0; c < TILE_COLS; c++) {
          const a = assessSite(g, c, r)
          if (!a || a.blockers.length || (pick && a.score <= pick.score)) continue
          if (!pioneerPlan(g, home.id, c, r, 8).why) pick = { c, r, score: a.score }
        }
        if (pick && launchPioneers(g, home.id, pick.c, pick.r, g.suggestBaseName(), 8, Math.min(2, home.robots)).ok) lastPioneer = sol()
      }
      // No landers to supply them: every new outpost gets a convoy route from the base that sent it,
      // and plans what its advice says next (the route hauls the materials for a plan).
      for (const b of s.bases) {
        if (b === home) continue
        if (!routesOf(g, b.id).length) { buildRoute(g, home.id, b.id); continue }
        if (b.plan?.length || b.buildings.some(x => !x.done)) continue
        const next = baseAdvice(g, b).find(a => a.build && !g.canBuild(b, a.build).startsWith('需先達到'))
        if (next?.build) g.planBuilding(b.id, next.build)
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
      if (sh.stock.metals > 20 && sh.stock.parts > (yardMax && !hasCleanroom() ? 25 : 10) && sh.fabQueue.filter(j => j.id === 'robot').length < 2) g.queueFab('product', 'robot')
      const b = g.state.bases[0]
      const per = Math.floor(g.tier.lander.payloadT / 1.5)
      if (g.landersFree() > 0 && sh.robots >= Math.min(per, 8) && canSpend()) {
        spend('robots', () => g.transport(b.id, { colonists: 0, crew: 0, robots: Math.min(sh.robots, per), embryos: 0, stock: {}, items: {} }))
      }
    }

    if (yardPlay && rep.yard) {
      const s = g.state, sh = s.ship, yr = rep.yard
      const home = s.bases[0]
      // Build the shipyard: right away, or once the first outpost is a base (Lv3).
      const want = rep.strategy !== 'yard-late' ? !!home && sol() > 20 : s.bases.some(b => levelOf(b) >= 3)
      if (want && !s.yard && !sh.facilities.includes('shipyard') && !sh.fabQueue.some(j => j.id === 'shipyard')) g.queueFab('facility', 'shipyard')
      // Outposts work towards launch facilities (planned once, they start when unlocked and paid for).
      if (s.yard || sh.fabQueue.some(j => j.id === 'shipyard')) for (const b of s.bases) {
        if (b.ark) continue
        // Not before the outpost has grown: an early plan ties up the materials its beds need.
        if (g.basePopulation(b) < 40) continue
        for (const id of YARD_PLAN) if (!b.buildings.some(x => x.def === id && x.done) && !b.plan?.includes(id) && !b.buildings.some(x => x.def === id && !x.done)) {
          if (id === 'mine') continue
          if (g.canBuild(b, id).startsWith('需先達到') && id !== 'lab') continue
          g.planBuilding(b.id, id)
        }
        // yard-max: rockets need fuel: up to 4 Sabatier plants (each with its own solar) at an outpost with a launch pad.
        if (yardMax && b.buildings.some(x => x.def === 'launchpad' && x.done) && b.buildings.filter(x => x.def === 'sabatier').length < 4 && !b.plan?.includes('sabatier') && !g.canBuild(b, 'sabatier')) {
          g.planBuilding(b.id, 'sabatier')
          g.planBuilding(b.id, powerFor(b))
        }
        // Metal is what the second ark needs most: keep adding mines (and ice mines for the water) while output is thin.
        if (levelOf(b) >= 2 && !b.plan?.some(id => ['mine', 'icemine', 'chem', 'fab'].includes(id)) && !b.buildings.some(x => !x.done && ['mine', 'icemine', 'chem', 'fab'].includes(x.def))) {
          const mines = b.buildings.filter(x => x.def === 'mine').length
          // Only what the outpost can pay for itself: the ark's landers are not asked for it.
          if (b.rates.net.metals < 1.5 && mines < 10 && !g.canBuild(b, 'mine')) g.planBuilding(b.id, 'mine')
          // Polymers and parts only go up by rocket and run out last: more chem plants and fabs once there is metal.
          else if (s.yard && b.rates.net.polymers < 0.6 && b.buildings.filter(x => x.def === 'chem').length < 8 && !g.canBuild(b, 'chem')) g.planBuilding(b.id, 'chem')
          else if (s.yard && b.rates.net.parts < 0.5 && b.buildings.filter(x => x.def === 'fab').length < 5 && !g.canBuild(b, 'fab')) g.planBuilding(b.id, 'fab')
          else if (b.rates.net.water < 2 && b.buildings.filter(x => x.def === 'icemine').length < 8 && !g.canBuild(b, 'icemine')) g.planBuilding(b.id, 'icemine')
        }
      }
      if (yardMax && !hasCleanroom() && sh.stock.parts < 3 && (sh.items.electronics ?? 0) < 2 && g.landersFree() > 0 && sh.stock.methalox > 400) {
        const b = [...s.bases].sort((a, c) => c.stock.parts - a.stock.parts)[0]
        const n = Math.floor(Math.min(10, (b?.stock.parts ?? 0) - keepTarget(g, b!, 'parts')))
        if (b && n >= 4 && !s.missions.some(m => m.kind === 'transport' && m.baseId === b.id)) spend('uplift', () => g.launchUplift(b.id, { parts: n }))
      }
      if (s.yard) {
        // Crew into the yard (the ark keeps 2), and the ark's spare stock over.
        if (sh.crew > 2 && s.yard.crew < YARD_FULL_CREW) moveYardCrew(g, Math.min(sh.crew - 2, YARD_FULL_CREW - s.yard.crew))
        // The early player hands the ark's whole hold over; the patient one only once the ground makes its own electronics.
        const groundMade = s.bases.some(b => b.buildings.some(x => x.def === 'cleanroom' && x.done))
        if (rep.strategy === 'yard-early' || groundMade) yr.from.ark += transferToYard(g).moved
        // Ground-made electronics (a clean room) take over once one stands; until then the ark's fab line makes them.
        const groundE = groundMade
        const needE = (yardNeed(g).items.electronics ?? 0) + (groundE ? 0 : 6)
        if (needE > sh.items.electronics && sh.stock.parts >= 3 && sh.stock.polymers >= 1.5 && sh.fabQueue.filter(j => j.id === 'electronics').length < 2) g.queueFab('product', 'electronics')
        // Outposts waiting on electronics for a planned launch pad, clean room, … get some by the next lander.
        for (const b of s.bases) {
          if (g.landersFree() < 1 || holding) break
          const wants = (b.plan ?? []).filter(id => g.buildingDef(id).requiresItem === 'electronics').length
          if (!wants || (b.items.electronics ?? 0) >= wants || s.missions.some(m => m.kind === 'transport' && m.baseId === b.id)) continue
          const n = Math.min(sh.items.electronics, wants + 1)
          if (n < 1) continue
          spend('electronics', () => g.transport(b.id, { colonists: 0, crew: 0, robots: 0, embryos: 0, stock: {}, items: { electronics: n } }))
        }
        // Landers lift spare metal and water from outposts that refuel them.
        if (!holding && sh.stock.methalox > 300) {
          const need = yardNeed(g).stock
          for (const b of s.bases) {
            if (g.landersFree() < 1) break
            if (s.missions.some(m => m.kind === 'transport' && m.baseId === b.id)) continue
            const bag: Partial<Record<'metals' | 'water' | 'polymers' | 'parts', number>> = {}
            let room = g.tier.lander.payloadT
            for (const k of (yardMax ? ['parts', 'polymers', 'metals', 'water'] : ['metals', 'parts', 'polymers', 'water']) as ('metals' | 'parts' | 'polymers' | 'water')[]) {
              const n = Math.min(room, Math.max(0, b.stock[k] - keepTarget(g, b, k) - 2), Math.max(0, (need[k] ?? 0) - sh.stock[k]))
              if (n >= 1) { bag[k] = Math.floor(n); room -= Math.floor(n) }
            }
            const mass = Object.values(bag).reduce((a, v) => a + (v ?? 0), 0)
            if (mass < 12) continue
            const e = g.upliftEstimate(b.id, bag)
            // yard-max pays for the ascent from the ark's tanks when the load is parts and polymers (the mass driver can't carry them).
            const fine = (bag.parts ?? 0) + (bag.polymers ?? 0) >= 12 && sh.stock.methalox > 900
            if (e.why || !(e.groundRefuel || (yardMax && fine))) continue
            if (spend('uplift', () => g.launchUplift(b.id, bag)).ok) yr.from.landers += mass
          }
        }
      }
      for (const b of s.bases) {
        const lv = levelOf(b)
        for (let l = 2; l <= lv; l++) yr.levelAt[`lv${l}`] ??= Math.floor(sol())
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

    // sea-city: open sea lanes between the outposts, and make more floating kits once the ark's own are used.
    if (seaCity && g.state.bases.length) {
      const home = g.state.bases[0]
      for (const b of g.state.bases) if (b !== home && !routesOf(g, b.id).length) buildRoute(g, home.id, b.id)
      const sh = g.state.ship
      // Or from the sea itself: a crew sails out of the first outpost with a kit made there.
      if (g.state.bases.length < 5 && sh.outpostKits < 1 && home.adults >= 60 && sol() - lastPioneer > 60 && !(g.state.convoys ?? []).some(c => c.kind === 'pioneer')) {
        const to = seaSites().find(x => !pioneerPlan(g, home.id, x.col, x.row, 8).why)
        if (to && launchPioneers(g, home.id, to.col, to.row, g.suggestBaseName(), 8, Math.min(2, home.robots)).ok) lastPioneer = sol()
      }
      if (g.state.bases.length < 5 && sh.outpostKits < 1 && !sh.fabQueue.some(j => j.id === 'kit')) g.queueFab('product', 'kit')
    }

    // Expand.
    if (g.state.bases.length && g.state.bases.length < (seaCity ? 5 : 4) && sol() - lastFound > 60 && !outpostFlying
      && g.state.ship.outpostKits > 0 && g.state.ship.stasis >= 8 && g.landersFree() > 0 && (!frugal || g.state.ship.stock.methalox > (seaCity ? 250 : RESERVE + 200))) {
      if (foundAt()) lastFound = sol()
    }

    const before = g.state.ship.stock.methalox
    const liftedBefore = g.state.yard?.lifted ?? 0
    const arkBefore = rep.yard?.from.ark ?? 0
    g.advance(stepSec)
    if (rep.yard && g.state.yard) {
      rep.yard.from.launch += (g.state.yard.lifted - liftedBefore) - (rep.yard.from.ark - arkBefore)
      for (const d of arkSegments(g)) {
        const v = g.state.yard.segments[d.id]
        if (v !== undefined) rep.yard.started[d.id] ??= Math.floor(sol())
        if (v !== undefined && v >= 1) rep.yard.done[d.id] ??= Math.floor(sol())
      }
    }
    // Anything that raised the ark's tanks during the step came up from the ground.
    const gained = g.state.ship.stock.methalox - before
    if (gained > 0) rep.fuel.returned += gained
    if (rep.fuel.emptySol === undefined && g.state.ship.stock.methalox < 50) rep.fuel.emptySol = Math.floor(sol())
    for (const id of ['pad', 'sabatier', 'thermal', 'borehole', 'seawater', 'hydro', 'wind', 'reactor', 'chem', 'geothermal', 'cleanroom', 'launchpad']) {
      if (rep.firstBuilt[id] === undefined && g.state.bases.some(b => b.buildings.some(x => x.def === id && x.done))) rep.firstBuilt[id] = Math.floor(sol())
    }
    // Ice worlds: the first borehole to break through to the ocean.
    if (rep.firstBuilt.ocean === undefined && g.state.ocean) rep.firstBuilt.ocean = Math.floor(sol())

    const ground = g.groundPopulation()
    if (g.state.bases.length) everBase = true
    if (everBase && ground === 0 && rep.wipedSol === undefined) rep.wipedSol = Math.floor(sol())
    if (sol() >= nextSample) {
      rep.timeline.push({ sol: Math.floor(sol()), ground, humans: g.totalHumans(), bases: g.state.bases.length, methalox: Math.round(g.state.ship.stock.methalox) })
      nextSample += sampleEvery
    }
  }
  if (rep.yard) {
    const y = g.state.yard
    rep.yard.progress = yardProgress(g)
    rep.yard.crew = y?.crew ?? 0
    const n = yardNeed(g)
    rep.yard.need = Object.fromEntries([...Object.entries(n.stock), ...Object.entries(n.items)].filter(([, v]) => (v ?? 0) > 0.5).map(([k, v]) => [k, Math.round(v as number)]))
    if (!y) rep.yard.need = { shipyard: 1 }
    rep.yard.reactorYears = Math.round(g.state.ship.reactorYears * 10) / 10
  }
  rep.crises = (g.state.crisisLog ?? []).map((c, i) => ({ ...c, people: crisisPops[i] ?? 0 }))
  rep.final = {
    ground: g.groundPopulation(), humans: g.totalHumans(), bases: g.state.bases.length, stasis: g.state.ship.stasis,
    methalox: Math.round(g.state.ship.stock.methalox), outcome: g.state.outcome,
  }
  o.inspect?.(g)
  if (o.mining) rep.mining = g.state.mining
  return rep
}

/** Milestones in story order, for reports. */
export const MILESTONE_ORDER = MILESTONES.map(m => ({ id: m.id, name: m.name }))
