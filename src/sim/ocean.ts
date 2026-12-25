/**
 * Life on a world that is all sea (planet style 'ocean').
 *
 * An outpost floats. Over a ridge or a seamount no more than MOOR_KM down it
 * can moor, and then it stays where it is for good. Everywhere else thrusters
 * hold it against the current, and the power that takes grows with the cube
 * of the current's speed: a calm patch costs next to nothing, a fast one more
 * than the rest of the outpost together.
 *
 *  - Adrift: power goes to life support first, then to holding the place, then
 *    to work. When what is left can't hold the outpost it drifts with the
 *    current, slower for whatever power there is, region by region, and works
 *    with the water it finds there. It stays where it is once power is back,
 *    or where the sea is shallow enough to drop an anchor.
 *  - Relocation: a floating outpost can be sent somewhere else at a walking
 *    pace. The current helps or hinders; most work stops on the way.
 *  - Deck: there is no ground, so facilities stand on deck places that are
 *    built (BuildingDef.deck and deckSlots).
 *  - Eddies: rings of fast water a hundred kilometres across that pass now and
 *    then, with warmer or colder water inside.
 *
 * Which outpost works which hinterland region and which sea route is open both
 * follow from where the outposts are now.
 */
import type { BuildingDef } from '../data/types'
import type { Game, Result } from './game'
import { WHO } from './game'
import { DEG, angularDistance, dirFromLatLon, latLonFromDir } from './geo'
import { annexAt, annexRange, regionSteps } from './hinterland'
import { ROUTE, routesOf, tileKm } from './network'
import { findAt } from './recon'
import { CITY } from './saga'
import { localGain } from './research'
import { liveCrisis } from './crisis'
import { weatherAt, weatherDef } from './weather'
import { TILE_COLS, TILE_ROWS, Terrain, type TileTruth } from './terrain'
import { clearAnnexes } from './oceanAnnex'
import type { Annex, BaseState } from './state'

const ok = (msg = ''): Result => ({ ok: true, msg })
const fail = (msg: string): Result => ({ ok: false, msg })

/** Deepest sea floor an outpost can moor to, km. */
export const MOOR_KM = 3
/** Speed through the water under tow, m/s (about 26 km a day), and the ark's. */
export const TOW_MS = 0.3
/** Extra power the thrusters take on the way, kW at full size. */
export const TOW_KW = 40
/** Wind and waves in a storm push like this much more current, m/s. */
const STORM_PUSH = 0.2
/** Batteries: hours of holding and life support an outpost can run on them. */
const BATTERY_H = 10
/** No outpost goes farther toward the poles than this. */
const MAX_LAT = 76 * DEG
/** Cold water a cyclone has stirred up stays at the surface this long, sols. */
const WAKE_SOLS = 12

export interface SeaState {
  /** Where the outpost is now (missing: the middle of its region). */
  lat: number
  lon: number
  /** Kilowatt-hours left in the batteries. */
  battery?: number
  /** Not enough power to hold: drifting since this time, from here. */
  adrift?: { t: number; col: number; row: number; km: number }
  /** Under way to another region. */
  move?: { col: number; row: number; km: number; done: number; t: number; held?: boolean }
  /** Cold water at the surface after a cyclone, until this time. */
  wake?: number
  /** When it last stopped drifting: a base on the edge of its power doesn't report every slip. */
  heldT?: number
  /** Kept from entering a neighbour's region: already said so. */
  tied?: boolean
  /** Last asked whether to move (autonomous outposts). */
  askedT?: number
}

export interface Eddy {
  id: number
  lat: number
  lon: number
  /** Heading of its slow drift, rad per sol. */
  vLat: number
  vLon: number
  /** Fastest water inside, m/s. */
  ms: number
  /** Warm core (lens of warm water) or cold core (deep water drawn up). */
  warm: boolean
  endT: number
  said?: boolean
}

/** Reach of an eddy: its ring is about 90 km across the radius, felt a little farther out. */
const EDDY_RAD_KM = 150

export const floats = (g: Game): boolean => g.terrain.ocean

export function seaPos(b: BaseState): { lat: number; lon: number } {
  return b.sea ? { lat: b.sea.lat, lon: b.sea.lon } : Terrain.center(b.col, b.row)
}

const canMoor = (t: Pick<TileTruth, 'shallowKm'>) => (t.shallowKm ?? Infinity) <= MOOR_KM

/** Anchored to the sea floor: it never moves again. */
export function moored(g: Game, b: BaseState): boolean {
  return floats(g) && canMoor(g.tile(b.col, b.row)) && !b.sea?.move && !b.sea?.adrift
}

/** Size of what the current pushes on: a new outpost is small, a town has the full frontal area. The ark is twice that. */
export function hullShare(b: BaseState): number {
  const n = b.buildings.filter(x => x.done && x.annex === undefined).length
  return Math.min(1, 0.35 + 0.65 * (n / 16)) * (b.ark ? 2 : 1)
}

/** Holding power, kW, for a full-sized outpost in a current of `ms`: ½·ρ·C·A·v³ at 50 % efficiency, 1,500 m² of front. */
export function holdKw(ms: number): number {
  return 0.5 * 1030 * 1500 * ms ** 3 / 0.5 / 1000
}

/** The current an outpost at this place feels now: the mean flow, passing eddies and a storm's push. */
export function currentAt(g: Game, lat: number, lon: number): { e: number; n: number; ms: number; deg: number; eddy?: Eddy; storm: boolean } {
  const c = g.terrain.deep!.current(lat, lon)
  let { e, n } = c
  const { col, row } = Terrain.tileAt(lat, lon)
  if (findAt(g, col, row)?.kind === 'lavaTube') { e *= 0.73; n *= 0.73 } // a lee: cube of 0.73 = 40 % of the power
  const x = eddyOver(g, lat, lon)
  if (x) {
    // Round and round: which way it pushes depends on the side of the eddy the outpost is on.
    const a = Math.atan2(lat - x.lat, (lon - x.lon) * Math.cos(lat)), k = x.ms * (x.warm ? -1 : 1) * Math.sign(lat || 1)
    e += -Math.sin(a) * k * 0.8
    n += Math.cos(a) * k * 0.8
  }
  const storm = g.stormOver(col, row)
  let ms = Math.hypot(e, n)
  if (storm) { const f = (ms + STORM_PUSH) / Math.max(0.01, ms); e *= f; n *= f; ms += STORM_PUSH }
  return { e, n, ms, deg: ((Math.atan2(e, n) / DEG) + 360) % 360, eddy: x, storm }
}

/** An eddy whose ring reaches this place. */
export function eddyOver(g: Game, lat: number, lon: number): Eddy | undefined {
  return (g.state.eddies ?? []).find(x => angularDistance(lat, lon, x.lat, x.lon) * g.planet.radiusKm < EDDY_RAD_KM)
}

/** What the thrusters want now, kW (0 when moored). */
export function seaLoadKw(g: Game, b: BaseState): number {
  if (!floats(g) || moored(g, b)) return 0
  const p = seaPos(b)
  if (b.sea?.move && !b.sea.move.held) return TOW_KW * hullShare(b)
  return holdKw(currentAt(g, p.lat, p.lon).ms) * hullShare(b) * localGain(g, 'hold')
}

/** Output of the ocean-thermal plants (and the iron they pump up) at a site, 1 = the warmest sea on an ordinary day. */
export function warmth(g: Game, site: { col: number; row: number }, b?: BaseState): number {
  const heat = g.tile(site.col, site.row).heat ?? 0
  if (heat <= 0) return 0
  const p = b && b.col === site.col && b.row === site.row ? seaPos(b) : Terrain.center(site.col, site.row)
  const x = eddyOver(g, p.lat, p.lon)
  const eddy = x ? (x.warm ? 1.15 : 0.8) : 1
  const home = g.state.bases.find(q => q.col === site.col && q.row === site.row)
  const wake = (home?.sea?.wake ?? 0) > g.state.t ? 0.75 : 1
  const find = findAt(g, site.col, site.row)?.kind === 'iceVein' ? 1.3 : 1
  // The cold-water pipe trails behind an outpost under way: half the water comes up.
  return (0.1 + 0.95 * heat) * eddy * wake * find * (home?.sea?.move ? 0.5 : 1)
}

// ── Batteries ─────────────────────────────────────────────────────────────

/** Split the power there is: life support, then holding the place, batteries helping both. Changes the charge when dtSols > 0. */
export function holdPower(g: Game, b: BaseState, gen: number, life: number, dtSols: number): { want: number; got: number; bridge: number } {
  const want = seaLoadKw(g, b)
  if (!floats(g)) return { want: 0, got: 0, bridge: 0 }
  const cap = (life + 30) * BATTERY_H
  const h = dtSols * g.solSeconds / 3600
  let charge = Math.min(cap, b.sea?.battery ?? cap)
  const lack = life + want - gen
  let add = 0
  if (lack > 0) {
    // They are only ever a bridge: judging how an outpost would get through a crisis leaves them out.
    add = h > 0 ? Math.min(lack, charge / h) : charge > cap * 0.05 && !g.crisisPreview ? lack : 0
    charge -= add * h
  } else charge = Math.min(cap, charge + Math.min(-lack, cap / 12) * h)
  if (h > 0 && (b.sea || charge < cap - 1e-6)) (b.sea ??= { ...Terrain.center(b.col, b.row) }).battery = charge
  return { want, got: Math.max(0, Math.min(want, gen + add - life)), bridge: add }
}

/** Speed an outpost is carried off at, m/s: what the thrusters can't hold. */
export function driftMs(ms: number, want: number, got: number): number {
  if (want <= 0) return 0
  return Math.max(0, ms * (1 - Math.cbrt(Math.max(0, Math.min(1, got / want)))))
}

// ── Deck ──────────────────────────────────────────────────────────────────

const deckUse = (d: BuildingDef) => d.deck ?? 1

/** Deck places at an outpost: used (with what is being built) and there. Hinterland rigs bring their own floats. */
export function deckOf(g: Game, b: BaseState): { used: number; slots: number; coming: number } {
  let used = 0, slots = 0, coming = 0
  for (const x of b.buildings) {
    if (x.annex !== undefined) continue
    const d = g.buildingDef(x.def)
    used += deckUse(d)
    if (d.deckSlots) { if (x.done) slots += d.deckSlots; else coming += d.deckSlots }
  }
  return { used, slots, coming }
}

/** Why this can't be put up here for reasons of the sea, or ''. */
export function oceanBlock(g: Game, b: BaseState, d: BuildingDef, site: { col: number; row: number }, annexId?: number): string {
  if (!floats(g)) return ''
  if (b.sea?.move) return '哨站正在搬遷，到了再蓋'
  const t = g.tile(site.col, site.row)
  if (d.maxDepthKm !== undefined) {
    if ((t.shallowKm ?? Infinity) > d.maxDepthKm) return `海太深（最淺 ${(t.shallowKm ?? 0).toFixed(1)} km），需要 ${d.maxDepthKm} km 以內`
    if ((t.vent ?? 0) < 0.1) return '這裡的海底沒有熱泉'
  }
  if (d.scalesWith === 'heat' && (t.heat ?? 0) < 0.05) return '這裡的海面太冷，沒有溫差可用'
  if (annexId === undefined) {
    const k = deckOf(g, b)
    if (deckUse(d) > 0 && k.used + deckUse(d) > k.slots) return `甲板滿了（${k.used} / ${k.slots} 個位置），這座要 ${deckUse(d)} 個。先在「物流」類加蓋甲板模組`
  }
  return ''
}

/** How much harder the sea is on an outpost's machinery: salt spray and growth all year; a crowded deck rolls more, and storms make it count. */
export function seaWear(g: Game, b: BaseState): number {
  if (!floats(g)) return 1
  const { used, slots } = deckOf(g, b)
  const crowd = Math.max(0, Math.min(1, (used / Math.max(1, slots) - 0.75) / 0.25))
  return 2 + (g.stormOver(b.col, b.row) ? 1.4 + 1.2 * crowd : 0.3 * crowd)
}

/** Building on a deck that heaves: cranes stand still in a swell, and everything is slower than on firm ground. */
export function seaWork(g: Game, b: BaseState): number {
  if (!floats(g)) return 1
  return Math.max(0.45, 0.8 - 0.08 * Math.max(0, (g.tile(b.col, b.row).waveM ?? 0) - 1))
}

// ── Relocation ────────────────────────────────────────────────────────────

export interface MovePlan {
  why: string
  km: number
  sols: number
  /** Power the thrusters take on the way, and what is left over for them today, kW. */
  kw: number
  spare: number
  /** Regions it passes. */
  path: { col: number; row: number }[]
  /** Outposts whose sea route will be out of reach there. */
  cut: BaseState[]
  /** Hinterland regions that will be out of reach there. */
  lost: Annex[]
  /** Holding power at the destination, kW (0 = can moor). */
  holdThere: number
}

function step(from: { lat: number; lon: number }, to: { lat: number; lon: number }, rad: number): { lat: number; lon: number } {
  const p = dirFromLatLon(from.lat, from.lon), q = dirFromLatLon(to.lat, to.lon)
  const w = angularDistance(from.lat, from.lon, to.lat, to.lon)
  if (w <= rad || w < 1e-7) return to
  const k = rad / w, s1 = Math.sin((1 - k) * w) / Math.sin(w), s2 = Math.sin(k * w) / Math.sin(w)
  return latLonFromDir(p[0] * s1 + q[0] * s2, p[1] * s1 + q[1] * s2, p[2] * s1 + q[2] * s2)
}

/** Speed over the ground on the way to a point, m/s: the tow plus or minus what the current adds along the way. */
function towMs(g: Game, b: BaseState, at: { lat: number; lon: number }, to: { lat: number; lon: number }, still = false): number {
  const c = still ? { ...g.terrain.deep!.current(at.lat, at.lon) } : currentAt(g, at.lat, at.lon)
  const nx = step(at, to, 0.002)
  let dl = nx.lon - at.lon
  if (dl > Math.PI) dl -= 2 * Math.PI
  if (dl < -Math.PI) dl += 2 * Math.PI
  const e = dl * Math.cos(at.lat), n = nx.lat - at.lat, l = Math.hypot(e, n) || 1
  // Against a strong current it still creeps ahead, by picking its way round the fastest water.
  return Math.max(0.06, (b.ark ? TOW_MS / 2 : TOW_MS) + 0.8 * (c.e * e + c.n * n) / l)
}

const toSols = (g: Game, km: number, ms: number) => (km * 1000) / Math.max(0.01, ms) / g.solSeconds

export function movePlan(g: Game, b: BaseState, col: number, row: number): MovePlan {
  const from = seaPos(b), to = Terrain.center(col, row)
  const km = angularDistance(from.lat, from.lon, to.lat, to.lon) * g.planet.radiusKm
  const path: { col: number; row: number }[] = []
  let sols = 0, at = from, left = km
  for (let i = 0; i < 400 && left > 1; i++) {
    const d = Math.min(60, left)
    sols += toSols(g, d, towMs(g, b, at, to, true))
    at = step(at, to, d / g.planet.radiusKm)
    left -= d
    const t = Terrain.tileAt(at.lat, at.lon), last = path[path.length - 1] ?? b
    if (t.col !== last.col || t.row !== last.row) path.push(t)
  }
  const kw = TOW_KW * hullShare(b)
  const cur = g.terrain.deep!.current(to.lat, to.lon)
  const v = g.tileView(col, row)
  const range = annexRange(g, b)
  const life = b.rates.lifePower ?? 0
  // Under way the ocean-thermal plants give half and most work stops.
  const spare = b.rates.powerGen * 0.75 - life
  const plan: MovePlan = {
    why: '', km, sols, kw, spare, path,
    cut: routesOf(g, b.id).map(r => g.state.bases.find(x => x.id === (r.a === b.id ? r.b : r.a))).filter((x): x is BaseState => !!x && tileKm(g, x.col, x.row, col, row) > ROUTE.maxKm),
    lost: (b.annexes ?? []).filter(a => regionSteps(col, row, a.col, a.row) > range),
    holdThere: (v.shallowKm ?? Infinity) <= MOOR_KM ? 0 : holdKw(cur.ms) * hullShare(b) * localGain(g, 'hold'),
  }
  const busy = g.baseAt(col, row), taken = annexAt(g, col, row)
  if (moored(g, b)) plan.why = '這座哨站錨定在海底，不能搬。'
  else if (b.sea?.move) plan.why = '已經在搬遷途中。'
  else if (b.sea?.adrift) plan.why = '哨站正在漂流，要先恢復供電才能搬遷。'
  else if (busy === b) plan.why = '哨站就在這裡。'
  else if (busy) plan.why = `「${busy.name}」已經在那裡。`
  else if (taken && taken.base !== b) plan.why = `那裡是「${taken.base.name}」的腹地。`
  else if (v.scan <= 0 && !v.surveyed) plan.why = '那片海還沒有掃描過，不知道有多深、海流多快。'
  else if (v.polarCap) plan.why = '那裡一年到頭結著海冰，平台會被擠壞。'
  else if (g.stormOver(b.col, b.row)) plan.why = '氣旋正壓在哨站上空，要等它過去才能啟程。'
  else if (g.state.missions.some(m => m.baseId === b.id && m.phase !== 'surface')) plan.why = '有登陸艇正在往返這座哨站，等它完成再啟程。'
  else if (spare < kw) plan.why = `電不夠：路上推進器要 ${Math.round(kw)} kW，扣掉維生只剩 ${Math.max(0, Math.round(spare))} kW。`
  return plan
}

/** Cast off for another region. */
export function startMove(g: Game, baseId: number, col: number, row: number): Result {
  const b = g.state.bases.find(x => x.id === baseId)
  if (!b || !floats(g)) return fail('找不到哨站。')
  const p = movePlan(g, b, col, row)
  if (p.why) return fail(p.why)
  const gone = clearAnnexes(g, b, p.lost)
  b.sea = { ...(b.sea ?? seaPos(b)), move: { col, row, km: p.km, done: 0, t: g.state.t }, tied: undefined }
  g.log('info', `「${b.name}」收起冷水管，啟程前往 ${g.tileName(col, row)}，${Math.round(p.km)} km，約 ${Math.round(p.sols)} sol。${gone}`, {
    to: `b:${b.id}`, who: WHO.pilot, say: `推進器全部上線，我們出發了。${Math.round(p.km)} km，慢慢走，大約 ${Math.round(p.sols)} sol 到。`,
  })
  g.onEvent('seaMove', { base: b })
  return ok()
}

/** Stop where it is now. */
export function stopMove(g: Game, baseId: number): Result {
  const b = g.state.bases.find(x => x.id === baseId)
  if (!b?.sea?.move) return fail('這座哨站沒有在搬遷。')
  b.sea.move = undefined
  g.log('info', `「${b.name}」停止搬遷，就地定位在 ${g.tileName(b.col, b.row)}。`, { to: `b:${b.id}`, who: WHO.pilot, say: '收到，就停在這裡。冷水管重新放下。' })
  return ok()
}

/** Why landers can't use an outpost for reasons of the sea, or ''. */
export function seaHold(b: BaseState): string {
  return b.sea?.move ? `「${b.name}」正在搬遷，登陸艇要等它定位後才能降落。` : ''
}

// ── Forecast ──────────────────────────────────────────────────────────────

/** Where the current would carry an outpost with no power to hold: the regions it enters and when (sols from now). */
export function driftPath(g: Game, b: BaseState, sols = 60): { col: number; row: number; sol: number }[] {
  let { lat, lon } = seaPos(b)
  const out: { col: number; row: number; sol: number }[] = []
  let at = { col: b.col, row: b.row }
  for (let t = 0; t < sols; t++) {
    const c = g.terrain.deep!.current(lat, lon)
    ;({ lat, lon } = shift(g, lat, lon, c.e, c.n, g.solSeconds))
    const x = Terrain.tileAt(lat, lon)
    if (x.col === at.col && x.row === at.row) continue
    at = x
    out.push({ ...x, sol: t + 1 })
    if (canMoor(g.tile(x.col, x.row))) break
  }
  return out
}

function shift(g: Game, lat: number, lon: number, e: number, n: number, sec: number): { lat: number; lon: number } {
  const R = g.planet.radiusKm * 1000
  const la = Math.max(-MAX_LAT, Math.min(MAX_LAT, lat + (n * sec) / R))
  const lo = lon + (e * sec) / (R * Math.cos(la))
  return { lat: la, lon: ((lo % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) }
}

// ── Running ───────────────────────────────────────────────────────────────

// ── The floating city ─────────────────────────────────────────────────────

export interface CityProgress { outposts: number; people: number; selfOk: boolean; sols: number }

/** The biggest group of floating outposts joined by open sea routes (moored ones may link them, but don't count as floating). */
export function cityProgress(g: Game): CityProgress {
  let best: BaseState[] = []
  const seen = new Set<number>()
  for (const b of g.state.bases) {
    if (seen.has(b.id)) continue
    const group = [b], todo = [b]
    seen.add(b.id)
    for (let x = todo.pop(); x; x = todo.pop()) {
      for (const r of routesOf(g, x.id)) {
        const n = !r.done || r.far ? undefined : g.state.bases.find(q => q.id === (r.a === x!.id ? r.b : r.a))
        if (n && !seen.has(n.id)) { seen.add(n.id); group.push(n); todo.push(n) }
      }
    }
    if (afloatIn(g, group) > afloatIn(g, best) || (afloatIn(g, group) === afloatIn(g, best) && people(g, group) > people(g, best))) best = group
  }
  return {
    outposts: afloatIn(g, best), people: people(g, best), selfOk: best.length > 0 && best.every(b => g.selfSupporting(b) && !b.sea?.adrift),
    sols: g.state.citySols ?? 0,
  }
}

const afloatIn = (g: Game, list: BaseState[]) => list.filter(b => !canMoor(g.tile(b.col, b.row)) && g.basePopulation(b) > 0).length
const people = (g: Game, list: BaseState[]) => list.reduce((a, b) => a + g.basePopulation(b), 0)

function stepCity(g: Game, dt: number): void {
  if (g.state.bases.length < CITY.outposts) { g.state.citySols = 0; return }
  const c = cityProgress(g)
  const holds = c.outposts >= CITY.outposts && c.people >= CITY.people && c.selfOk
  // A bad week doesn't undo two months: it only counts back.
  g.state.citySols = holds ? c.sols + dt : Math.max(0, c.sols - dt * 2)
}

export function stepOcean(g: Game, dt: number): void {
  if (!floats(g) || dt <= 0) return
  stepCity(g, dt)
  stepEddies(g, dt)
  for (const b of g.state.bases) {
    // Cyclones stir cold water up from below: the thermal plants feel it for days afterwards.
    if (g.tileInStorm(b.col, b.row)) (b.sea ??= { ...Terrain.center(b.col, b.row) }).wake = g.state.t + WAKE_SOLS * g.solSeconds
    if (b.sea?.move) tow(g, b, dt)
    else if (!moored(g, b)) drift(g, b, dt)
  }
}

function tow(g: Game, b: BaseState, dt: number): void {
  const sea = b.sea!, m = sea.move!
  const storm = g.stormOver(b.col, b.row)
  if (storm !== !!m.held) {
    m.held = storm
    g.log(storm ? 'warn' : 'info', storm ? `「${b.name}」在途中遇上氣旋，停下來頂著風浪定位。` : `風浪過去了，「${b.name}」繼續前進。`, { to: `b:${b.id}`, who: WHO.pilot })
  }
  const want = b.rates.sea?.want ?? 0, got = b.rates.sea?.got ?? 0
  const power = want > 0 ? Math.cbrt(Math.min(1, got / want)) : 1
  if (storm) { if (power < 0.98) drift(g, b, dt); return }
  if (power < 0.25) {
    // No power to go on: whatever holds it now has to come from the batteries or not at all.
    sea.move = undefined
    g.log('bad', `「${b.name}」在搬遷途中失去動力。`, { to: `b:${b.id}`, who: WHO.eng, say: '推進器沒電了，我們停在半路上！' })
    g.interrupted = true
    return
  }
  const to = Terrain.center(m.col, m.row)
  const at = { lat: sea.lat, lon: sea.lon }
  const v = towMs(g, b, at, to) * power
  const km = (v * dt * g.solSeconds) / 1000
  const left = angularDistance(at.lat, at.lon, to.lat, to.lon) * g.planet.radiusKm
  Object.assign(sea, step(at, to, km / g.planet.radiusKm))
  m.done = Math.min(m.km, m.done + km)
  if (km < left) { enter(g, b); return }
  sea.move = undefined
  if (g.baseAt(m.col, m.row) && g.baseAt(m.col, m.row) !== b) return
  settle(g, b, m.col, m.row)
  const t = g.tile(m.col, m.row)
  g.state.seaMoves = (g.state.seaMoves ?? 0) + 1
  g.log('good', `「${b.name}」抵達 ${g.tileName(m.col, m.row)}，${canMoor(t) ? '錨鏈抓住了海底，從此不會再移動' : '推進器定住位置，冷水管重新放下'}。`, {
    to: `b:${b.id}`, who: WHO.pilot, say: `到了。${canMoor(t) ? '錨已經抓牢，可以下探海底了。' : `這裡的海流每秒 ${currentAt(g, sea.lat, sea.lon).ms.toFixed(2)} 公尺，已經定位。`}`,
  })
  g.onEvent('seaArrived', { base: b })
}

function drift(g: Game, b: BaseState, dt: number): void {
  const p = seaPos(b)
  const c = currentAt(g, p.lat, p.lon)
  const r = b.rates.sea
  const v = r ? driftMs(c.ms, r.want, r.got) : 0
  const was = b.sea?.adrift
  // A few centimetres a second is within what the watch circle allows.
  if (v < 0.02) {
    if (!was || !b.sea) return
    b.sea.adrift = undefined
    b.sea.tied = undefined
    b.sea.heldT = g.state.t
    if (was.km < 15) return
    g.log('good', `「${b.name}」恢復動力，定位在 ${g.tileName(b.col, b.row)}，這次漂了 ${Math.round(was.km)} km。`, {
      to: `b:${b.id}`, who: WHO.eng, say: `推進器重新上線，我們停住了。一共漂了 ${Math.round(was.km)} km，冷水管和航線都要重新校正。`,
    })
    return
  }
  const sea = (b.sea ??= { ...p })
  if (!was) {
    sea.adrift = { t: g.state.t, col: b.col, row: b.row, km: 0 }
    if (g.state.t - (sea.heldT ?? -1e12) > 8 * g.solSeconds) {
      const next = driftPath(g, b)[0]
      g.log('bad', `「${b.name}」電力不足，開始漂流：每 sol 約 ${Math.round(v * g.solSeconds / 1000)} km${next ? `，大約 ${next.sol} sol 後漂進 ${g.tileName(next.col, next.row)}` : ''}。`, {
        to: `b:${b.id}`, who: WHO.eng, say: `推進器的電不夠，頂不住海流，我們在漂！${next ? `照這樣下去，大約 ${next.sol} sol 後就會漂進 ${g.tileName(next.col, next.row)}。` : ''}快把電補上！`,
      })
      g.interrupted = true
    }
  }
  const k = v / Math.max(0.01, c.ms), sec = dt * g.solSeconds
  const nx = shift(g, sea.lat, sea.lon, c.e * k, c.n * k, sec)
  sea.adrift!.km += (v * sec) / 1000
  Object.assign(sea, nx)
  if (!enter(g, b)) return
  const t = g.tile(b.col, b.row)
  const anchor = canMoor(t)
  if (anchor) sea.adrift = undefined
  g.log('warn', `「${b.name}」漂進 ${g.tileName(b.col, b.row)}：海面 ${Math.round(t.temperatureK - 273.15)} °C，${anchor ? `海底最淺只有 ${t.shallowKm!.toFixed(1)} km，趁機下錨停住了` : `水深約 ${t.depthKm!.toFixed(1)} km`}。`, {
    to: `b:${b.id}`, who: WHO.pilot,
  })
  if (anchor) g.interrupted = true
}

/** Update the region from the position. Returns true if it entered a new one. Another outpost's region stays closed: its tugs hold the visitor at the edge. */
function enter(g: Game, b: BaseState): boolean {
  const sea = b.sea!
  const t = Terrain.tileAt(sea.lat, sea.lon)
  if (t.col === b.col && t.row === b.row) return false
  const other = g.baseAt(t.col, t.row) ?? annexAt(g, t.col, t.row)?.base
  if (other && other !== b) {
    // Under way it passes at a distance and is counted in its last region until it is through.
    if (sea.move) return false
    const c = Terrain.center(b.col, b.row), half = 2.45 * DEG
    sea.lat = Math.max(c.lat - half, Math.min(c.lat + half, sea.lat))
    let dl = sea.lon - c.lon
    if (dl > Math.PI) dl -= 2 * Math.PI
    if (dl < -Math.PI) dl += 2 * Math.PI
    sea.lon = ((c.lon + Math.max(-half, Math.min(half, dl))) + 2 * Math.PI) % (2 * Math.PI)
    if (!sea.tied) {
      sea.tied = true
      g.log('info', `「${other.name}」派拖船拉住了漂過來的「${b.name}」。`, { to: [`b:${b.id}`, `b:${other.id}`], who: WHO.pilot, say: `「${other.name}」的拖船接上纜繩了，我們不會再往前漂。` })
    }
    return false
  }
  settle(g, b, t.col, t.row)
  return true
}

/** The outpost is in this region now: everything that depends on where it is follows. */
function settle(g: Game, b: BaseState, col: number, row: number): void {
  b.col = col
  b.row = row
  const i = row * TILE_COLS + col
  g.state.scan[i] = 1
  g.state.surveyed[i] = 1
  // A region it had taken into its hinterland and now sits in needs no route to it.
  g.onEvent('baseMoved', { base: b })
}

// ── Eddies ────────────────────────────────────────────────────────────────

/** Sols between eddies that come an outpost's way. */
const EDDY_EVERY = 110

function stepEddies(g: Game, dt: number): void {
  const s = g.state
  const list = (s.eddies ??= [])
  for (const x of list) { x.lat += x.vLat * dt; x.lon = ((x.lon + x.vLon * dt) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) }
  if (list.length) s.eddies = list.filter(x => x.endT > s.t)
  for (const b of s.bases) {
    if (s.t - b.founded < 20 * g.solSeconds || !g.rng.chance(dt / EDDY_EVERY)) continue
    // Born to the east, passing by at some distance: some miss.
    const p = seaPos(b), k = g.planet.radiusKm
    const ms = g.rng.chance(0.12) ? g.rng.range(0.7, 1.1) : g.rng.range(0.2, 0.45)
    const pace = g.rng.range(18, 32) / k
    const away = g.rng.range(420, 620) / k, side = g.rng.range(-130, 130) / k
    s.eddies.push({
      id: s.nextId++, lat: p.lat + side, lon: p.lon + away / Math.max(0.2, Math.cos(p.lat)), vLat: 0, vLon: -pace / Math.max(0.2, Math.cos(p.lat)),
      ms, warm: g.rng.chance(0.5), endT: s.t + (away * 2.4 / pace) * g.solSeconds,
    })
  }
  for (const x of s.eddies ?? []) {
    if (x.said) continue
    const b = s.bases.find(q => { const p = seaPos(q); return angularDistance(p.lat, p.lon, x.lat, x.lon) * g.planet.radiusKm < (g.hasWeatherSat ? 520 : 330) })
    if (!b) continue
    x.said = true
    const p = seaPos(b)
    const days = Math.max(0, (angularDistance(p.lat, p.lon, x.lat, x.lon) * g.planet.radiusKm - EDDY_RAD_KM) / (Math.abs(x.vLon) * Math.cos(x.lat) * g.planet.radiusKm))
    const kw = holdKw(x.ms + 0.1) * hullShare(b) * localGain(g, 'hold')
    const free = !moored(g, b)
    g.log(x.ms > 0.6 ? 'warn' : 'info', `一個大渦旋正朝「${b.name}」移動，約 ${Math.round(days)} sol 後抵達，水流最快每秒 ${x.ms.toFixed(1)} 公尺${free ? `，定位用電可能升到約 ${Math.round(kw)} kW` : ''}。`, {
      to: `b:${b.id}`, who: WHO.pilot, say: `浮標量到一個大渦旋，直徑快兩百公里，${x.warm ? '中心是暖水，溫差電廠會多發一點電' : '中心翻上冷水，溫差電廠的出力會掉'}。${free ? '它的水流會推著我們走，先把電準備好。' : '我們有錨，不會被帶走。'}`,
    })
    if (x.ms > 0.6 && free) g.interrupted = true
  }
}

// ── Advice ────────────────────────────────────────────────────────────────

/** How good a region is for a floating outpost, from what is known of it, 0–1 (also used by the site advisor). */
export function seaScore(v: { heat?: number; curMs?: number; shallowKm?: number; metal?: number; waveM?: number }): number {
  const calm = Math.max(0, Math.min(1, 1 - ((v.curMs ?? 0.3) - 0.08) / 0.4))
  const moor = (v.shallowKm ?? 9) <= MOOR_KM ? 1 : 0
  const ore = moor * Math.min(1, (v.metal ?? 0) * 1.4)
  const waves = Math.max(0, Math.min(1, 1 - ((v.waveM ?? 2) - 1.5) / 4))
  return 0.3 * (v.heat ?? 0) + 0.16 * Math.max(calm, moor) + 0.1 * moor + 0.34 * ore + 0.1 * waves
}

/** A clearly better free region within a few weeks' tow, for an outpost that floats. */
export function betterSpot(g: Game, b: BaseState, reach = 3): { col: number; row: number; gain: number } | undefined {
  if (!floats(g) || moored(g, b)) return undefined
  const here = seaScore(g.tileView(b.col, b.row))
  // Neighbours it trades with: nobody proposes to sail out of their reach.
  const mates = routesOf(g, b.id).filter(r => !r.far).map(r => g.state.bases.find(q => q.id === (r.a === b.id ? r.b : r.a))).filter(q => !!q)
  let best: { col: number; row: number; gain: number } | undefined
  for (let dr = -reach; dr <= reach; dr++) for (let dc = -reach; dc <= reach; dc++) {
    const row = b.row + dr, col = (b.col + dc + TILE_COLS) % TILE_COLS
    if (row < 2 || row >= TILE_ROWS - 2 || (!dr && !dc)) continue
    const v = g.tileView(col, row)
    if ((v.scan <= 0 && !v.surveyed) || v.polarCap || g.baseAt(col, row) || annexAt(g, col, row)) continue
    if (mates.some(q => tileKm(g, col, row, q!.col, q!.row) > ROUTE.maxKm)) continue
    const gain = seaScore(v) - here - 0.015 * Math.hypot(dr, dc)
    if (gain > (best?.gain ?? 0.12)) best = { col, row, gain }
  }
  return best
}

/** Underside of an outpost's decks over still water, m: clear of the crest of any wave but the rarest (see render/seaPlatform.ts). */
export const AIR_GAP_M = 18
/** Highest sea the crisis or a storm raises, m (significant wave height). */
const HS_MAX = 13

/** How high the sea runs at a region now, m (significant wave height: the mean of the highest third). Follows the wind; storms and the crisis raise it, and swell runs far out ahead of a storm. */
export function seaHs(g: Game, col: number, row: number): number {
  const usual = g.tile(col, row).waveM ?? 0
  const crisis = liveCrisis(g)
  // A cyclone builds much the same sea wherever it stands; what was running already comes on top.
  const storm = 4 + 1.6 * usual
  if (crisis?.def.globalStorm) return Math.min(HS_MAX, storm + 1.6 * crisis.severity)
  if (g.stormOver(col, row)) return Math.min(HS_MAX, storm)
  const [lo, hi] = weatherDef(g).windMs
  const wind = Math.max(0, Math.min(1, (weatherAt(g, col, row).windMs - lo) / (hi - lo)))
  let hs = usual * (0.7 + 0.7 * wind)
  const { lat, lon } = Terrain.center(col, row)
  const p = dirFromLatLon(lat, lon)
  for (const s of g.state.storms) {
    const q = dirFromLatLon(s.lat, s.lon)
    const off = Math.acos(Math.max(-1, Math.min(1, p[0] * q[0] + p[1] * q[1] + p[2] * q[2]))) - s.radius
    // Swell runs out ahead of the storm and dies down over a few hundred kilometres.
    if (off > 0) hs = Math.max(hs, hs + (0.7 * storm - hs) * Math.exp(-off / 0.12))
  }
  return Math.min(HS_MAX, hs)
}
