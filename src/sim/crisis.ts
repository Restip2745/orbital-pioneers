/**
 * The planet's great crisis (see data/crises.ts): scheduled, foreseen, lived
 * through, and looked back on.
 *
 *  - Some 50 sols ahead the ark sees it coming and the player gets a warning
 *    with a readiness check for every outpost: life-support power, stores and
 *    spare parts, judged by running the outpost's own numbers under crisis
 *    conditions.
 *  - Until it starts the player can reinforce an outpost, ship stores, add
 *    power that keeps working, send people back to sleep, and choose whether
 *    an outpost shelters or keeps working through it.
 *  - Part-way through, the least prepared outpost brings a decision.
 *  - Afterwards there is a tally, trust moves with it, and the next one is
 *    seen a little earlier, but is a little worse.
 */
import { studied } from './research'
import { crisisFor, type CrisisDef } from '../data/crises'
import type { Game } from './game'
import type { BaseState, BuildingState, Stock, TransportPayload } from './state'
import { seaWear } from './ocean'
import { forecastsWaves, inWaveWindow } from './waves'
import { hasTelescope, meteorShelter } from './meteor'
import { policyFx } from './policy'
import { remember, shiftTrust } from './saga'

export interface CrisisState {
  /** 0 for the first one of the game. */
  n: number
  phase: 'warn' | 'on'
  start: number
  end: number
  severity: number
  /** The mid-crisis decision has been raised. */
  mid?: boolean
  /** Ocean worlds: the last crest of the swell the AGI has warned of. */
  warned?: number
  /** Recon teams in the field have been warned. */
  teams?: boolean
  /** People lost and facilities broken while it lasted, by base id. */
  deaths: Record<string, number>
  broken: Record<string, number>
}

export interface CrisisRecord { n: number; name: string; start: number; end: number; deaths: number; broken: number }

const LEAD_SOLS = 45
/** Warning time added by a weather satellite or an orbital or ground lab. */
const LEAD_WATCH = 12
/** Crises that come from space show in a telescope this much earlier. */
const LEAD_SKY = 12
/** Warning time added by each crisis lived through, up to three. */
const LEAD_LORE = 5
/** Facilities under a normal wear rate break this often per sol (see Game.computeRates). */
export const WEAR_PER_SOL = 0.0015
/** Reinforced facilities break this much less: every day, and in a crisis. */
const HARD_EVERYDAY = 0.7
const HARD_CRISIS = 0.25
/** Patched up with old parts: breaks this much more until reinforced. */
export const WORN_WEAR = 2.5
export const HARDEN = { metals: 0.4, parts: 0.15, laborMul: 0.7, sols: 5 }
/** Chance per person per sol of dying in an accident outside during a crisis, working on as usual at an outpost with nothing reinforced. */
const ACCIDENT = 0.0011
/** Only so many work outside, however big the outpost. */
const OUTSIDE = 120

export function crisisDef(g: Game): CrisisDef | undefined {
  return crisisFor(g.state.planetId)
}

/** The crisis whose effects apply now (or are being previewed), with its severity. */
export function liveCrisis(g: Game): { def: CrisisDef; severity: number } | undefined {
  const c = g.state.crisis
  const def = crisisDef(g)
  if (!c || !def || (c.phase !== 'on' && !g.crisisPreview)) return undefined
  return { def, severity: c.severity }
}

/** Run something as if the coming crisis were already here. */
export function underCrisis<T>(g: Game, f: () => T): T {
  const was = g.crisisPreview
  g.crisisPreview = true
  try { return f() } finally { g.crisisPreview = was }
}

/** How a loss or gain factor stated for severity 1 looks at this severity. */
const scaled = (f: number, severity: number) => (f >= 1 ? 1 + (f - 1) * severity : Math.max(0.05, 1 - (1 - f) * severity))

export function crisisSolar(g: Game): number {
  const c = liveCrisis(g)
  return c?.def.solar === undefined ? 1 : scaled(c.def.solar, c.severity)
}

export function crisisLifePower(g: Game): number {
  const c = liveCrisis(g)
  return c?.def.lifePower === undefined ? 1 : scaled(c.def.lifePower, c.severity)
}

/** Output of a power plant that lives off the ground or the wind. */
export function crisisPower(g: Game, d: { id: string; scalesWith?: string }): number {
  const c = liveCrisis(g)
  const f = c?.def.power?.[d.scalesWith ?? ''] ?? (d.id === 'wind' ? c?.def.power?.windmill : undefined)
  return c && f !== undefined ? scaled(f, c.severity) : 1
}

export function crisisStorms(g: Game): number {
  const c = liveCrisis(g)
  return c?.def.stormMul ? scaled(c.def.stormMul, c.severity) : 1
}

/** Does the crisis itself put this whole world under a storm? */
export function crisisOvercast(g: Game): boolean {
  return !!liveCrisis(g)?.def.globalStorm
}

/** This outpost is sitting the crisis out (at sea, any storm): only what keeps people alive runs. */
export function sheltering(g: Game, b: BaseState): boolean {
  if (meteorShelter(g, b) && !g.crisisPreview) return true
  if (!b.shelter) return false
  if (!g.terrain.ocean) return !!liveCrisis(g)
  // Working on between the extreme waves takes a forecast of them.
  if (liveCrisis(g)) return !b.shelterWarned || g.crisisPreview || !forecastsWaves(g) || inWaveWindow(g)
  return g.stormOver(b.col, b.row)
}

/** Facilities that stay on while an outpost shelters. */
export function runsInShelter(g: Game, x: BuildingState): boolean {
  const d = g.buildingDef(x.def)
  return d.category === 'living' || d.category === 'energy' || d.id === 'icemine' || d.id === 'deepdrill' || d.power >= 0
}

/** Breakdown rate of one facility relative to an ordinary one on an ordinary day. */
export function wearMul(g: Game, b: BaseState, x: BuildingState): number {
  let m = (g.buildingDef(x.def).wear ?? 1) * policyFx(g, b).wear * (x.worn ? WORN_WEAR : 1) * (studied(g, 'wear') ? 0.7 : 1)
  m *= seaWear(g, b)
  const c = liveCrisis(g)
  if (!c) return m * (x.hard ? HARD_EVERYDAY : 1)
  m *= scaled(c.def.wear, c.severity) * (x.hard ? HARD_CRISIS : 1) * (b.crisisGuard ? 0.5 : 1)
  return sheltering(g, b) && !runsInShelter(g, x) ? m * 0.3 : m
}

/** Facilities that can break at all, and so can be reinforced. */
export const breakable = (b: BaseState): BuildingState[] => b.buildings.filter(x => x.done && x.def !== 'outpost' && x.def !== 'arkhull')

// ── Readiness ─────────────────────────────────────────────────────────────

export interface Readiness {
  /** Power left for life support during the crisis, kW. */
  power: { have: number; need: number; ok: boolean }
  /** What the stores need on top of what is there, tonnes. */
  short: Partial<Record<'food' | 'water' | 'oxygen' | 'parts', number>>
  hard: { done: number; total: number }
  /** Nobody should die here if nothing else goes wrong. */
  ok: boolean
  /** People the outpost can't keep warm and breathing on its crisis power. */
  excess: number
}

/** How this outpost would get through the crisis as it stands (the rest of it, once it has begun). */
export function readiness(g: Game, b: BaseState): Readiness | null {
  const c = g.state.crisis
  if (!c) return null
  const sols = Math.max(0, c.end - Math.max(c.start, g.state.t)) / g.solSeconds
  const keep = b.rates
  const { r, wear, kw } = underCrisis(g, () => {
    g.computeRates(b, 0)
    return { r: b.rates, wear: breakable(b).reduce((a, x) => a + wearMul(g, b, x), 0), kw: g.personKwAt(b) }
  })
  b.rates = keep
  const short: Readiness['short'] = {}
  for (const k of ['food', 'water', 'oxygen'] as const) {
    const lack = -r.net[k] * sols * 1.1 - b.stock[k]
    if (lack > 0.005) short[k] = lack
  }
  // Repairs take 0.5 t each; a few more than the average number of breakdowns.
  const repairs = wear * WEAR_PER_SOL * sols * 0.5 * 1.3
  const parts = repairs - Math.min(0, r.net.parts) * sols - b.stock.parts
  if (parts > 0.05) short.parts = parts
  // Afloat, an outpost that can't hold its place is lost in the waves as well.
  const need = (r.lifePower ?? r.powerUse) + (r.sea?.want ?? 0)
  const pop = g.basePopulation(b)
  const ok = r.powerGen >= need
  const list = breakable(b)
  return {
    power: { have: r.powerGen, need, ok }, short,
    hard: { done: list.filter(x => x.hard).length, total: list.length },
    ok: pop === 0 || (ok && !Object.keys(short).length),
    excess: ok ? 0 : Math.min(pop, Math.ceil((need - r.powerGen) / kw)),
  }
}

export function crisisLead(g: Game): number {
  const watch = g.hasWeatherSat || g.caps().research > 0 || g.state.bases.some(b => g.hasBuilding(b, 'lab'))
  return LEAD_SOLS + (watch ? LEAD_WATCH : 0) + (crisisDef(g)?.sky && hasTelescope(g) ? LEAD_SKY : 0) + LEAD_LORE * Math.min(3, g.state.crisisLog?.length ?? 0)
}

// ── Preparing ─────────────────────────────────────────────────────────────

/** What is still to be reinforced, what all of it takes, and how much of it the stores cover now. */
export function hardenCost(b: BaseState): { n: number; metals: number; parts: number; can: number } {
  const n = breakable(b).filter(x => !x.hard || x.worn).length
  const can = Math.floor(Math.min(b.stock.metals / HARDEN.metals, b.stock.parts / HARDEN.parts) + 1e-6)
  return { n, metals: n * HARDEN.metals, parts: n * HARDEN.parts, can: Math.min(n, can) }
}

/** Reinforce as much of this outpost as its materials allow, what keeps people alive first. Returns '' or why not. */
export function harden(g: Game, b: BaseState, dry = false): string {
  const c = hardenCost(b)
  if (!c.n) return '所有設施都已經加固。'
  if (!c.can) return `材料不夠：每座設施需要金屬 ${HARDEN.metals} t、零件 ${HARDEN.parts} t。`
  if (dry) return ''
  const vital = (x: BuildingState) => { const k = g.buildingDef(x.def).category; return k === 'living' ? 0 : k === 'energy' ? 1 : 2 }
  const list = breakable(b).filter(x => !x.hard || x.worn).sort((p, q) => vital(p) - vital(q)).slice(0, c.can)
  b.stock.metals = Math.max(0, b.stock.metals - c.can * HARDEN.metals)
  b.stock.parts = Math.max(0, b.stock.parts - c.can * HARDEN.parts)
  for (const x of list) { x.hard = true; x.worn = undefined }
  g.addLaborMod(b, HARDEN.laborMul, HARDEN.sols, '加固設施')
  const rest = c.n - c.can
  g.log('good', `「${b.name}」加固了 ${c.can} 座設施${rest ? `，還有 ${rest} 座等材料` : ''}。`, { to: `b:${b.id}`, who: '工程|建造|技師', say: `${c.can} 座設施加固好了${rest ? `，剩下 ${rest} 座要等材料` : ''}。` })
  return ''
}

/** The lander load that fills this outpost's gaps for the crisis, then what reinforcing it still lacks (null = nothing missing, or nothing to send). */
export function crisisCargo(g: Game, b: BaseState): TransportPayload | null {
  const r = readiness(g, b)
  if (!r) return null
  const h = hardenCost(b)
  const want = {
    ...r.short,
    parts: Math.max(r.short.parts ?? 0, 0) + Math.max(0, h.parts - (r.short.parts ? 0 : b.stock.parts)),
    metals: Math.max(0, h.metals - b.stock.metals),
  }
  const stock: Partial<Stock> = {}
  let room = g.tier.lander.payloadT
  for (const k of ['oxygen', 'water', 'food', 'parts', 'metals'] as const) {
    const n = Math.min(room, g.state.ship.stock[k], Math.ceil((want[k] ?? 0) * 10) / 10)
    if (n >= 0.05) { stock[k] = n; room -= n }
  }
  if (!Object.keys(stock).length) return null
  return { colonists: 0, crew: 0, robots: 0, embryos: 0, stock, items: {} }
}

/** A lander takes back the people an outpost can't support: how many (0 = none need to, or none can). */
export function evacuees(g: Game, b: BaseState): number {
  if (g.state.ship.landed) return 0
  return Math.max(0, Math.min(readiness(g, b)?.excess ?? 0, b.adults - 1, g.tier.lander.passengers))
}

// ── Running ───────────────────────────────────────────────────────────────

const total = (o: Record<string, number>) => Object.values(o).reduce((a, v) => a + v, 0)

/** Books a loss while the crisis lasts. */
export function crisisLoss(g: Game, b: BaseState, kind: 'deaths' | 'broken', n = 1): void {
  const c = g.state.crisis
  if (c?.phase === 'on') c[kind][b.id] = (c[kind][b.id] ?? 0) + n
}

export function stepCrisis(g: Game, dtSols: number): void {
  const s = g.state
  const def = crisisDef(g)
  if (!def || !s.bases.length) return
  const sol = g.solSeconds
  // The first comes once the colony has found its feet; on a save from before crises, a fair while from now.
  s.crisisNextT ??= Math.max(s.t + 75 * sol, (230 + g.random() * 40) * sol)
  const c = s.crisis
  if (!c) {
    const lead = crisisLead(g)
    if (s.t < s.crisisNextT - lead * sol) return
    const n = s.crisisLog?.length ?? 0
    const severity = Math.min(1.3, 0.85 + 0.15 * n)
    const start = Math.max(s.crisisNextT, s.t + 20 * sol)
    s.crisis = { n, phase: 'warn', start, end: start + def.sols * severity * sol, severity, deaths: {}, broken: {} }
    s.crisisNews = 'warn'
    g.interrupted = true
    g.log('warn', `預警：約 ${Math.round((start - s.t) / sol)} sol 後進入「${def.name}」，預計持續 ${Math.round(def.sols * severity)} sol。`, { to: 'ship', who: 'AGI', say: `「${def.name}」快來了，大約還有 ${Math.round((start - s.t) / sol)} sol。各哨站該開始準備了。` })
    return
  }
  if (c.phase === 'warn') {
    // Teams that would be caught in the field get the usual pull-out question.
    if (def.globalStorm && !c.teams && s.t >= c.start - 2 * sol) {
      c.teams = true
      for (const m of s.missions) if (m.kind === 'recon' && !m.road && m.phase === 'surface' && !m.stormWarned) {
        m.stormWarned = true
        ;(s.stormAlerts ??= []).push(m.id)
        g.interrupted = true
      }
    }
    if (s.t < c.start) return
    c.phase = 'on'
    if (def.globalStorm) s.storms.push({ id: s.nextId++, lat: 0, lon: 0, radius: Math.PI, maxRadius: Math.PI, global: true, crisis: true, startT: s.t, endT: c.end })
    s.crisisNews = 'start'
    g.interrupted = true
    g.log('bad', `「${def.name}」開始了，預計持續 ${Math.round((c.end - c.start) / sol)} sol。`, { to: ['ship', ...s.bases.map(b => `b:${b.id}`)], who: 'AGI' })
    g.onEvent('crisis', { phase: 'start' })
    return
  }
  if (s.t >= c.end) { finish(g, def); return }
  // Whoever goes on working outside takes the risk.
  const acc = ACCIDENT * c.severity
  for (const b of s.bases) if (!sheltering(g, b) && b.adults > 0) {
    const list = breakable(b)
    const hard = list.length ? list.filter(x => x.hard).length / list.length : 0
    g.accident(b, acc * policyFx(g, b).accidents * (1 - 0.75 * hard) * Math.min(OUTSIDE, b.adults) * dtSols, `「${def.name}」期間的戶外作業意外`)
  }
  if (!c.mid && s.t >= c.start + (c.end - c.start) * 0.35) {
    // The least prepared outpost with people in it, if it isn't busy with something else.
    const list = s.bases.filter(b => b.adults >= 3 && !s.events?.some(e => e.baseId === b.id))
    if (!list.length) return
    const gap = (b: BaseState) => { const r = readiness(g, b)!; return (r.ok ? 0 : 2) + (r.hard.total ? 1 - r.hard.done / r.hard.total : 0) + Math.min(0.5, b.adults / 1000) }
    const b = list.reduce((a, x) => (gap(x) > gap(a) ? x : a))
    c.mid = true
    const p = g.pickOne(g.peopleAt(b.id).filter(x => /工程|技師|建造|維修/.test(x.role))) ?? g.pickOne(g.peopleAt(b.id))
    ;(s.events ??= []).push({ id: s.nextId++, defId: 'crisis_mid', baseId: b.id, t: s.t, people: p ? [p.id] : [], vars: { n0: p?.name ?? '' } })
    g.log('warn', `「${b.name}」：${def.mid.title}。`)
    g.interrupted = true
    g.onEvent('outpostEvent', s.events[s.events.length - 1])
  }
}

function finish(g: Game, def: CrisisDef): void {
  const s = g.state
  const c = s.crisis!
  const deaths = total(c.deaths), broken = total(c.broken)
  ;(s.crisisLog ??= []).push({ n: c.n, name: def.name, start: c.start, end: c.end, deaths, broken })
  for (const b of s.bases) {
    b.crisisGuard = undefined
    // At sea it is a standing order: every storm raises waves.
    if (!g.terrain.ocean) b.shelter = undefined
    if (b.founded > c.start || g.basePopulation(b) === 0) continue
    const lost = c.deaths[b.id] ?? 0
    // The deaths themselves already cost trust; this is what people make of how it was handled.
    if (lost) remember(g, b, -1, `上次「${def.name}」我們失去了 ${lost} 個人`)
    else {
      shiftTrust(g, b, 6, `平安度過「${def.name}」`)
      remember(g, b, 1, `上次「${def.name}」準備充分，一個人都沒少`)
    }
  }
  s.crisis = undefined
  s.storms = s.storms.filter(st => !st.crisis)
  s.crisisNextT = c.start + def.every * (0.95 + 0.1 * g.random()) * g.solSeconds
  s.crisisNews = 'end'
  g.interrupted = true
  g.log(deaths ? 'warn' : 'good', `「${def.name}」結束。${deaths ? `失去 ${deaths} 人` : '無人死亡'}，${broken} 座設施故障過。`, { to: ['ship', ...s.bases.map(b => `b:${b.id}`)], who: 'AGI' })
  g.onEvent('crisis', { phase: 'end' })
}

/** As ready as it takes: nobody should die for lack of anything, and at least half of the facilities are reinforced. */
export function prepared(r: Readiness): boolean {
  return r.ok && r.hard.done >= r.hard.total / 2
}
