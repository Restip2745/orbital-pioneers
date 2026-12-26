/**
 * Meteorites a metre across and up: where they come down, what they leave, and
 * seeing them coming.
 *
 * They fall at the rate measured on real worlds (see IMPACTS), anywhere on the
 * planet. Nothing steers them toward an outpost: an outpost is struck only when
 * a fall happens to land within reach of it, which almost no game will see.
 * What a colony does see is craters: a fresh one far away lays open what lies
 * under the ground, is worth studying, and a big one raises dust.
 *
 *  - rock  (1–10 m): seen hours ahead. Wrecks a facility or two if it strikes.
 *  - house (10–35 m): about two days. Can ruin an outpost.
 *  - hill  (35–100 m): about a week. Ruins a whole area.
 *  - giant (100 m and up): one to three months. A mining ship can push it aside (see mining.ts).
 *
 * A space telescope gives the full warning. A lab's small telescope on the
 * ground, or the ark's navigation cameras, only catch the larger ones late.
 * With thick air the small ones never reach the ground and the larger ones
 * burst on the way down: a blast wave instead of a crater.
 *
 * Only a fall that comes down near an outpost raises an alert. The forecast
 * gives a landing area with the outpost somewhere inside it. The area shrinks
 * as the rock comes closer; either the outpost drops out of it, or the odds go
 * up. The odds shown are the true ones: `keep()` is the chance that a rock
 * which will miss has not been ruled out yet, and Bayes does the rest.
 *
 * The whole schedule comes from its own dice, so it is laid down by the seed
 * and doesn't disturb anything else in the game.
 */
import { AGI_NAME } from '../data/agi'
import { breakable } from './crisis'
import { DEG, angularDistance } from './geo'
import { WHO, STOCK_NAMES, type Game } from './game'
import { Rng, hashSeed } from './rng'
import { remember, shiftTrust } from './saga'
import { standing } from './setup'
import type { BaseState, Stock } from './state'
import { Terrain } from './terrain'

export type MeteorKind = 'rock' | 'house' | 'hill' | 'giant'
export type MeteorOrder = 'cover' | 'evac'

export interface MeteorState {
  /** 0 for the first one of the game. */
  n: number
  kind: MeteorKind
  /** Across, m. */
  size: number
  /** When it comes down. */
  t: number
  /** The outpost it comes down on, or near. */
  baseId: number
  hit: boolean
  /** 0–1: how soon a miss shows (see keep()), and how far off it lands; for a hit, how far from the centre. */
  luck: number
  /** Where it comes down, rad (missing = at the outpost). */
  lat?: number
  lon?: number
  /** When somebody first saw it. */
  seen?: number
  /** Known to miss. */
  clear?: boolean
  /** The player has been told that the odds have gone up. */
  near?: boolean
  order?: MeteorOrder
  orderT?: number
  /** A mining ship is on it, and will have pushed it aside by then. */
  push?: number
  /** Stores are being moved apart since. */
  spreadT?: number
}

/** One coming down, for the map and the auto-player. `base`: the outpost it came down on or near; `air` = it burst before reaching the ground. */
export interface MeteorEvent { lat: number; lon: number; base?: BaseState; hit: boolean; size: number; air: boolean; heading: number; deaths: number }

/** A fresh crater somebody has found. `d`: across, m. */
export interface FreshCrater { lat: number; lon: number; d: number; t: number }

/** How the last one that struck went. */
export interface MeteorRecord {
  kind: MeteorKind
  size: number
  t: number
  baseId: number
  /** Hours of warning there were (0 = none). */
  warned: number
  order?: MeteorOrder
  deaths: number
  /** Facilities knocked out, and those that have to be rebuilt. */
  broken: string[]
  wrecked: string[]
  lost: Partial<Stock>
}

interface Kind {
  name: string
  /** Across, m. */
  size: [number, number]
  /** How far ahead a space telescope sees it, hours. */
  lead: [number, number]
  /** What the ark's cameras manage, hours. */
  ship: number
  /** It does harm this far away, km. */
  reachKm: number
  /** At the very centre: chance of dying in the open, and of a facility breaking or having to be rebuilt. */
  deadly: number
  smash: number
  wreck: number
  /** Share of the stores lost. */
  spill: number
  /** What sitting it out in the shielded habitat leaves of the danger to people. */
  cover: number
}

export const METEORS: Record<MeteorKind, Kind> = {
  rock: { name: '小型隕石', size: [1, 10], lead: [5, 21], ship: 0, reachKm: 0.5, deadly: 0.05, smash: 0, wreck: 0, spill: 0, cover: 0.1 },
  house: { name: '中型隕石', size: [10, 35], lead: [42, 56], ship: 3, reachKm: 8, deadly: 0.22, smash: 0.7, wreck: 0.2, spill: 0.3, cover: 0.3 },
  hill: { name: '大型隕石', size: [35, 100], lead: [150, 200], ship: 10, reachKm: 40, deadly: 0.6, smash: 0.95, wreck: 0.5, spill: 0.5, cover: 0.45 },
  giant: { name: '巨型隕石', size: [100, 150], lead: [1200, 2200], ship: 30, reachKm: 110, deadly: 0.85, smash: 1, wreck: 0.8, spill: 0.8, cover: 0.75 },
}

/** Above this pressure (kPa) small ones burn up and larger ones burst in the air. */
const THICK_AIR = 20
/** What an air burst leaves of the harm done at the ground. */
const BURST = 0.4
/**
 * How often bodies of at least `at` m strike a square km of each kind of world, per Earth year, and how
 * much rarer larger ones are (rate ∝ size^-slope). Sources in docs/meteors/README.md:
 *  - mars:  InSight's quakes and orbital images, 0.45–0.84 craters of 100 m and up a year (a body of ~6 m).
 *  - inner: Earth's fireballs: 1 m every week or two, 10 m every 15–20 years, 20 m every 50–100.
 *  - outer: comets only. Titan's craters of 10 km, carried down to metres: a rough guess, ~1/40 of Earth's.
 */
export const IMPACTS = {
  mars: { at: 6, perKm2: 0.6 / 1.45e8, slope: 2.5 },
  inner: { at: 1, perKm2: 37 / 5.1e8, slope: 2.7 },
  outer: { at: 1, perKm2: 1.8e-9, slope: 2.5 },
}
const YEAR = 365.25 * 86400
/** The smallest that are followed, m: without air a metre still digs a crater, elsewhere three. */
const SMALLEST = { airless: 1, air: 3 }
const LARGEST = 150
/** An alert covers falls within this many times the reach of the harm; the outpost's share of that area is the odds at first sight. */
const ZONE = 6.3
export const FIRST_ODDS = 1 / ZONE ** 2
/** A crater is about this many times as wide as what made it (150 m from 5–12 m on Mars in 2021). */
const CRATER = 17
/** From here a crater shows what lies under the region, and from here a fall raises dust over it, m. */
const BARES = 100
const DUSTY = 20
const KEPT = 40
/** The odds that a miss has still not been ruled out when the rock comes down. */
const LAST_DOUBT = 0.015
/** How well each observer narrows the landing area down, against a space telescope. */
const SHARP = { telescope: 1, lab: 0.6, ark: 0.5 }
/** A ground telescope sees them this much later than one in space. */
const LAB_LEAD = 0.25
/** Hours it takes to get everybody out of reach (plus one per `EVAC_CREW` people), and to move the stores apart. */
const EVAC_HOURS: Record<MeteorKind, number> = { rock: 0, house: 6, hill: 14, giant: 30 }
const EVAC_CREW = 25
const SPREAD_HOURS = 8
/** Only so many work outside when a small one strikes, however big the outpost. */
const OUTSIDE = 40
/** A wrecked facility starts over from here. */
const REBUILD_FROM = 0.4
/** The odds from which the player is told again, and from which leaving is worth it. */
export const LIKELY = 0.5
const AWAY = '撤離避開隕石'
const SPREADING = '分散存放物資'
const HOUR = 3600

export type Observer = keyof typeof SHARP

const dice = (g: Game, n: number, what: string) => new Rng(hashSeed(`${g.state.seed}/meteor/${n}/${what}`)).next()
const between = (r: readonly [number, number], u: number) => r[0] + (r[1] - r[0]) * u

export const thickAir = (g: Game): boolean => !g.planet.airless && g.state.climate.pressureKPa >= THICK_AIR

export const hasTelescope = (g: Game): boolean => g.state.ship.facilities.some(id => g.tier.orbital.find(o => o.id === id)?.telescope)

/** Who is watching the sky: the best there is. */
export function observer(g: Game): Observer | undefined {
  if (hasTelescope(g)) return 'telescope'
  // Under the orange haze of a methane world nothing on the ground sees the stars.
  if (g.planet.style !== 'methaneSea' && g.state.bases.some(b => g.hasBuilding(b, 'lab'))) return 'lab'
  return g.state.ship.landed ? undefined : 'ark'
}

/** Hours ahead a telescope in space sees this one. */
const fullLead = (g: Game, m: MeteorState) => between(METEORS[m.kind].lead, dice(g, m.n, 'lead'))

/** Hours ahead the colony sees it as things stand (0 = not at all). */
function leadNow(g: Game, m: MeteorState): number {
  const o = observer(g), full = fullLead(g, m)
  const ship = g.state.ship.landed ? 0 : METEORS[m.kind].ship
  return o === 'telescope' ? full : o === 'lab' ? Math.max(ship, m.kind === 'rock' ? 0 : full * LAB_LEAD) : ship
}

const hoursLeft = (g: Game, m: MeteorState) => Math.max(0, (m.t - g.state.t) / HOUR)

/** The chance that a rock which will miss is still not ruled out now. */
function keep(g: Game, m: MeteorState): number {
  const far = Math.min(1, hoursLeft(g, m) / fullLead(g, m))
  // Slow at first, then to within a km or two over the last hours.
  return 1 - SHARP[observer(g) ?? 'ark'] * (1 - LAST_DOUBT) * (1 - far ** 3)
}

export interface MeteorView {
  m: MeteorState
  b: BaseState
  hours: number
  /** The chance that it strikes the outpost, by what is known now. */
  odds: number
  /** The landing area still possible, km across half. */
  zoneKm: number
  by: Observer
}

/** The one that has been seen coming and may still strike. */
export function meteorView(g: Game): MeteorView | undefined {
  const m = g.state.meteor
  const b = m && g.state.bases.find(x => x.id === m.baseId)
  if (!m || !b || m.seen === undefined || m.clear) return undefined
  const k = METEORS[m.kind]
  const odds = FIRST_ODDS / (FIRST_ODDS + (1 - FIRST_ODDS) * keep(g, m))
  // Anywhere in the area is as likely as anywhere else, so the odds are the share of it within reach of the outpost.
  return { m, b, hours: hoursLeft(g, m), odds, zoneKm: k.reachKm / Math.sqrt(odds), by: observer(g) ?? 'ark' }
}

// ── What can be done ──────────────────────────────────────────────────────

/** Hours it takes to get everyone at this outpost out of reach. */
export const evacHours = (b: BaseState, kind: MeteorKind): number => EVAC_HOURS[kind] + b.adults / EVAC_CREW

const share = (g: Game, from: number | undefined, hours: number) => (from === undefined ? 0 : Math.max(0, Math.min(1, (g.state.t - from) / (hours * HOUR))))

/** How much of the way out of reach they are, 0–1. */
export const awayShare = (g: Game, b: BaseState, m: MeteorState): number => (m.order === 'evac' ? share(g, m.orderT, evacHours(b, m.kind)) : 0)
export const spreadShare = (g: Game, m: MeteorState): number => share(g, m.spreadT, SPREAD_HOURS)

/** This outpost has stopped work and is waiting for one to come down (see crisis.ts sheltering). */
export function meteorShelter(g: Game, b: BaseState): boolean {
  const m = g.state.meteor
  return !!m && m.baseId === b.id && !!m.order && !m.clear
}

/** Landers keep clear of an outpost while one may come down on it. */
export function meteorHold(g: Game, col: number, row: number): boolean {
  const v = meteorView(g)
  return !!v && v.b.col === col && v.b.row === row && v.hours < 6
}

export function canEvacuate(g: Game): string {
  const v = meteorView(g)
  if (!v) return '沒有需要避開的隕石。'
  if (v.m.kind === 'rock') return '影響範圍只有一兩座設施，躲進有屏蔽的艙室就夠了。'
  return v.hours < evacHours(v.b, v.m.kind) * 0.5 ? '時間不夠，走到一半反而更危險。' : ''
}

const dropMods = (b: BaseState, ...why: string[]) => { b.mods = b.mods?.filter(x => !why.includes(x.why)) }

/** Tell the outpost what to do; undefined = back to work. Returns '' or why not. */
export function orderMeteor(g: Game, order: MeteorOrder | undefined): string {
  const v = meteorView(g)
  if (!v) return '沒有需要避開的隕石。'
  if (order === v.m.order) return ''
  const why = order === 'evac' ? canEvacuate(g) : ''
  if (why) return why
  dropMods(v.b, AWAY)
  v.m.order = order
  v.m.orderT = order && g.state.t
  if (order === 'evac') v.b.mods = [...(v.b.mods ?? []), { laborMul: 0.02, until: v.m.t + g.solSeconds * 0.3, why: AWAY }]
  g.log('info', order === 'evac' ? `「${v.b.name}」開始撤離。` : order ? `「${v.b.name}」停工掩蔽。` : `「${v.b.name}」恢復工作。`, {
    to: `b:${v.b.id}`, say: order === 'evac' ? `收到，全員${g.terrain.ocean ? '上船' : '上車'}，約 ${Math.ceil(evacHours(v.b, v.m.kind))} 小時後離開危險範圍。` : order ? '收到。關閉管線閥門，所有人進有屏蔽的艙室。' : '收到，恢復工作。',
  })
  return ''
}

/** Move the stores apart so that one strike can't take them all. */
export function spreadStores(g: Game): string {
  const v = meteorView(g)
  if (!v || v.m.spreadT !== undefined) return '物資已經在分散了。'
  if (v.m.kind === 'rock') return '這麼小的隕石波及不到倉庫。'
  v.m.spreadT = g.state.t
  g.addLaborMod(v.b, 0.6, SPREAD_HOURS * HOUR / g.solSeconds, SPREADING)
  g.log('info', `「${v.b.name}」把物資分散存放。`, { to: `b:${v.b.id}`, who: WHO.cargo, say: `開始把物資分開放，全部搬完約 ${SPREAD_HOURS} 小時。` })
  return ''
}

/** What a direct strike would cost on average if the outpost did this, by the time the rock is here. */
export function meteorToll(g: Game, v: MeteorView, order: MeteorOrder | undefined): { deaths: number; broken: number; spill: number } {
  const k = METEORS[v.m.kind], air = thickAir(g) ? BURST : 1, force = 0.55
  const out = order !== 'evac' ? 0 : v.m.order === 'evac' && v.m.orderT !== undefined
    ? Math.min(1, (v.m.t - v.m.orderT) / HOUR / evacHours(v.b, v.m.kind)) : Math.min(1, v.hours / evacHours(v.b, v.m.kind))
  const list = breakable(v.b).filter(x => !x.broken)
  return {
    deaths: people(v.b, v.m.kind) * k.deadly * force * air * (order === 'cover' ? k.cover : 1 - 0.97 * out),
    broken: v.m.kind === 'rock' ? Math.min(1.4, list.length) : list.reduce((a, x) => a + k.smash * force * (x.hard ? 0.5 : 1) * (0.5 + 0.5 * air), 0),
    spill: k.spill * force * air * (v.m.spreadT !== undefined ? 0.3 : 1),
  }
}

const people = (b: BaseState, kind: MeteorKind) => (kind === 'rock' ? Math.min(OUTSIDE, b.adults) : b.adults)

// ── Running ───────────────────────────────────────────────────────────────

/** Bodies of at least `size` m coming down on the whole planet, per Earth year. */
export function impactsPerYear(g: Game, size: number): number {
  const f = IMPACTS[g.planet.impacts ?? 'inner']
  return f.perKm2 * 4 * Math.PI * g.planet.radiusKm ** 2 * (f.at / size) ** f.slope
}
export const smallest = (g: Game): number => (g.planet.airless ? SMALLEST.airless : SMALLEST.air)

export const kindOf = (size: number): MeteorKind => (size < METEORS.house.size[0] ? 'rock' : size < METEORS.hill.size[0] ? 'house' : size < METEORS.giant.size[0] ? 'hill' : 'giant')

/** The next one: anywhere on the planet, small ones far more often than large. */
function create(g: Game, n: number): void {
  const s = g.state
  const size = Math.min(LARGEST, smallest(g) * Math.max(1e-9, dice(g, n, 'size')) ** (-1 / IMPACTS[g.planet.impacts ?? 'inner'].slope))
  const kind = kindOf(size), k = METEORS[kind]
  const lat = Math.asin(2 * dice(g, n, 'lat') - 1), lon = dice(g, n, 'lon') * Math.PI * 2
  const near = standing(g).filter(b => b.adults > 0).map(b => { const c = Terrain.center(b.col, b.row); return { b, x: angularDistance(lat, lon, c.lat, c.lon) * g.planet.radiusKm / k.reachKm } }).sort((a, b) => a.x - b.x)[0]
  if (!near || near.x > ZONE || (kind === 'rock' && thickAir(g))) { farFall(g, n, size, lat, lon); return }
  const hit = near.x < 1
  const m: MeteorState = { n, kind, size: Math.round(size), t: 0, baseId: near.b.id, hit, luck: hit ? near.x ** 2 : (near.x ** 2 - 1) / (ZONE ** 2 - 1), lat, lon }
  m.t = s.t + fullLead(g, m) * HOUR
  s.meteor = m
}

/** One that comes down where nobody lives. */
function farFall(g: Game, n: number, size: number, lat: number, lon: number): void {
  const air = thickAir(g)
  g.onEvent('meteor', { lat, lon, hit: false, size, air, heading: dice(g, n, 'heading') * Math.PI * 2, deaths: 0 } satisfies MeteorEvent)
  if (air) {
    const at = Terrain.tileAt(lat, lon)
    if (size >= METEORS.house.size[0]) g.log('info', `一顆直徑約 ${Math.round(size)} 公尺的隕石在${g.tileName(at.col, at.row)}上空炸開，附近沒有人。`, { to: 'ship', who: WHO.agi })
  } else crater(g, n, size, lat, lon)
  after(g, n)
}

/** A new crater: found or not, and what it does to the country around it. */
function crater(g: Game, n: number, size: number, lat: number, lon: number): void {
  const s = g.state, { col, row } = Terrain.tileAt(lat, lon), i = Terrain.index(col, row)
  const d = Math.round(size * CRATER / 5) * 5, name = g.tileName(col, row)
  // Dust hangs over the region for days, seen or not.
  const dusty = size >= DUSTY && g.planet.impacts === 'mars'
  if (dusty) {
    const r = Math.min(14, 4 + size / 10) * DEG
    s.storms.push({ id: s.nextId++, lat, lon, radius: r * 0.4, maxRadius: r, startT: s.t, endT: s.t + (4 + size / 10) * g.solSeconds, vLat: 0, vLon: 0.5 * DEG })
  }
  // The telescope says where it will land; without one, somebody has to come across it in the pictures.
  const watched = hasTelescope(g)
  if (!watched && dice(g, n, 'found') > (size >= DUSTY ? 1 : 0.3)) return
  s.craters = [...(s.craters ?? []), { lat, lon, d, t: s.t }].slice(-KEPT)
  const pts = Math.min(25, Math.round(2 + d / 25))
  s.research += pts
  const bares = d >= BARES && !s.surveyed[i]
  if (bares) {
    s.surveyed[i] = 1
    g.onEvent('surveyed', { col, row })
  }
  const under = g.planet.style === 'iceShell' ? '底下乾淨的冰' : '地底的岩層和冰'
  g.log('info', `隕石在${name}砸出直徑約 ${d} 公尺的新坑，研究 +${pts}${bares ? '，這個區域的地面資料已確認' : ''}${dusty ? '。揚起的沙塵正在附近擴散' : ''}。`, {
    to: 'ship', who: WHO.agi,
    say: `${watched ? `望遠鏡先算出了落點，${name}多了一個` : `比對軌道影像，發現${name}多了一個`}直徑約 ${d} 公尺的新隕石坑。${bares ? `${under}都翻出來了，不用派探測器就能確認那一帶的地面。` : '光譜資料已經收下來分析。'}${dusty ? '沙塵會在那一帶飄好幾天。' : ''}`,
  })
}

/** How long until the next: chance alone, at the planet's rate. */
const schedule = (g: Game, n: number) => {
  g.state.meteorNextT = g.state.t - Math.log(1 - dice(g, n, 'gap')) / impactsPerYear(g, smallest(g)) * YEAR
}

function after(g: Game, n: number): void {
  g.state.meteorN = n + 1
  schedule(g, n + 1)
}

const BY: Record<Observer, string> = { telescope: '太空望遠鏡', lab: '研究站的望遠鏡', ark: '方舟的導航相機' }

/** Time left in words. */
export const hoursWords = (g: Game, h: number): string => (h * HOUR > 2 * g.solSeconds ? `約 ${(h * HOUR / g.solSeconds).toFixed(1)} sol` : h < 1 ? '不到 1 小時' : `約 ${Math.round(h)} 小時`)

export function stepMeteors(g: Game): void {
  const s = g.state
  if (!s.bases.length) return
  const m = s.meteor
  if (!m) {
    const n = s.meteorN ?? 0
    if (s.meteorNextT === undefined) schedule(g, n)
    if (s.t < s.meteorNextT!) return
    create(g, n)
    return
  }
  const b = s.bases.find(x => x.id === m.baseId)
  if (!b) { done(g); return }
  const missed = !m.hit && !m.clear && keep(g, m) < m.luck
  if (m.seen === undefined) {
    if (hoursLeft(g, m) > 0 && hoursLeft(g, m) <= leadNow(g, m)) {
      m.seen = s.t
      // Seen late, and already known to pass: nothing to tell anyone.
      if (missed) m.clear = true
      else announce(g)
    }
  } else if (missed) clearOf(g, m, b)
  else if (!m.clear && !m.near) {
    const v = meteorView(g)!
    if (v.odds >= LIKELY && m.kind !== 'rock' && v.hours < fullLead(g, m) * 0.6) {
      m.near = true
      if (m.order !== 'evac') { s.meteorNews = 'near'; g.interrupted = true }
      g.log('warn', `${AGI_NAME}：隕石落在「${b.name}」的機率升到 ${Math.round(v.odds * 100)}%，還有${hoursWords(g, v.hours)}。`, { to: ['ship', `b:${b.id}`], who: WHO.agi })
    }
  }
  if (s.t >= m.t) comeDown(g, m, b)
}

function announce(g: Game): void {
  const v = meteorView(g)!
  const { m, b } = v
  g.state.meteorNews = 'warn'
  g.interrupted = true
  g.log('warn', `隕石預警：直徑約 ${m.size} 公尺，${hoursWords(g, v.hours)}後可能落在「${b.name}」附近。`, {
    to: ['ship', `b:${b.id}`], who: WHO.agi,
    say: `${BY[v.by]}看到一顆直徑約 ${m.size} 公尺的隕石，${hoursWords(g, v.hours)}後落下。「${b.name}」在可能的落點範圍裡，機率約 ${Math.round(v.odds * 100)}%。`,
  })
}

/** The outpost has dropped out of the landing area. */
function clearOf(g: Game, m: MeteorState, b: BaseState): void {
  const gone = m.order === 'evac'
  m.clear = true
  standDown(g, m, b)
  g.state.meteorNews = undefined
  g.log('good', `隕石不會落在「${b.name}」，警報解除。`, { to: ['ship', `b:${b.id}`], who: WHO.agi, say: `落點算得更準了，「${b.name}」已經不在範圍裡。警報解除，可以恢復工作。` })
  // Having to leave for nothing wears a little on people's patience.
  if (gone) shiftTrust(g, b, -2, '為了隕石警報白跑一趟')
}

/** Back to work; those who left are on their way home. */
function standDown(g: Game, m: MeteorState, b: BaseState): void {
  if (m.order === 'evac') {
    const home = awayShare(g, b, m) * evacHours(b, m.kind) * HOUR
    for (const x of b.mods ?? []) if (x.why === AWAY) x.until = g.state.t + home
  }
}

/** A mining ship has pushed it far enough aside. */
export function deflected(g: Game): void {
  const m = g.state.meteor, b = m && g.state.bases.find(x => x.id === m.baseId)
  if (!m || m.push === undefined || !b) return
  m.hit = false
  // It still comes down, a few hundred km away.
  m.luck = Math.max(m.luck, 0.4)
  if (m.lat !== undefined) m.lat += (m.lat > 0 ? -400 : 400) / g.planet.radiusKm
  if (m.clear) return
  m.clear = true
  standDown(g, m, b)
  g.state.meteorNews = undefined
  g.log('good', `採礦船把隕石推開了，它不會落在「${b.name}」。`, { to: ['ship', `b:${b.id}`], who: WHO.agi, say: `推開了，落點移到幾百公里外的無人區。「${b.name}」安全了。` })
  shiftTrust(g, b, 6, '採礦船把隕石推開')
  remember(g, b, 1, '那顆大隕石，是採礦船替我們推開的')
}

function done(g: Game): void {
  const s = g.state
  const n = s.meteor?.n ?? -1
  s.meteor = undefined
  after(g, n)
}

function comeDown(g: Game, m: MeteorState, b: BaseState): void {
  const s = g.state, k = METEORS[m.kind], air = thickAir(g)
  const c = Terrain.center(b.col, b.row), lat = m.lat ?? c.lat, lon = m.lon ?? c.lon
  const event = (deaths: number) => g.onEvent('meteor', { lat, lon, base: b, hit: m.hit, size: m.size, air, heading: dice(g, m.n, 'heading') * Math.PI * 2, deaths } satisfies MeteorEvent)
  if (!m.hit) {
    // The later a miss showed, the closer it comes down.
    const km = Math.max(1, Math.round(k.reachKm * Math.sqrt(1 + (ZONE ** 2 - 1) * m.luck)))
    event(0)
    if (!air) crater(g, m.n, m.size, lat, lon)
    if (!m.clear) {
      standDown(g, m, b)
      g.log(m.seen === undefined ? 'warn' : 'good', air
        ? `一顆直徑約 ${m.size} 公尺的隕石在「${b.name}」${km} km 外的高空炸開，哨站沒有受損。`
        : `一顆直徑約 ${m.size} 公尺的隕石落在「${b.name}」${km} km 外，哨站沒有受損。`, {
        to: `b:${b.id}`, say: air ? '天邊閃了一下，過了一會兒才聽到悶響。大家都沒事。' : '地平線那頭亮了一下，接著腳下震了幾秒。大家都沒事。' })
      if (m.order === 'evac') shiftTrust(g, b, 1, '隕石落在附近，撤離是對的')
    }
    s.meteorNews = undefined
    done(g)
    return
  }
  event(strike(g, m, b, air))
  done(g)
}

/** Returns how many died. */
function strike(g: Game, m: MeteorState, b: BaseState, air: boolean): number {
  const s = g.state, k = METEORS[m.kind]
  const force = 1 - 0.7 * Math.sqrt(m.luck)
  const burst = air ? BURST : 1
  const warned = m.seen === undefined ? 0 : (m.t - m.seen) / HOUR
  const list = breakable(b).filter(x => !x.broken)
  const broken: string[] = [], wrecked: string[] = []
  const hurt = (x: (typeof list)[number], ruin: boolean) => {
    const name = g.buildingDef(x.def).name
    if (ruin) {
      x.done = false
      x.progress = REBUILD_FROM
      wrecked.push(name)
    } else {
      x.broken = true
      x.downUntil = s.t + g.solSeconds
      broken.push(name)
    }
  }
  if (m.kind === 'rock') {
    // One facility takes it, sometimes the one beside it as well. Reinforcing doesn't stop a rock this size, but the walls hold together.
    const pool = [...list]
    for (let i = 0; i < (g.roll(0.4) ? 2 : 1) && pool.length; i++) {
      const x = pool.splice(Math.floor(g.random() * pool.length), 1)[0]
      hurt(x, i === 0 && !x.hard && g.roll(0.4))
    }
  } else for (const x of list) {
    if (x.annex) continue
    const p = force * (x.hard ? 0.5 : 1)
    const ruin = g.roll(k.wreck * p * burst * (g.buildingDef(x.def).category === 'living' ? 0.5 : 1))
    if (ruin || g.roll(k.smash * p * (0.5 + 0.5 * burst))) hurt(x, ruin)
  }
  // Who is outside, who is behind a shield, and who is far away. With a warning people take cover by themselves at the last minute.
  const spare = m.order === 'cover' ? k.cover : m.order === 'evac' ? 1 - 0.97 * awayShare(g, b, m) : warned > 0.5 ? (1 + k.cover) / 2 : 1
  const risk = k.deadly * force * burst * spare
  let deaths = 0
  for (let i = 0; i < people(b, m.kind); i++) if (g.roll(risk)) deaths++
  deaths = Math.min(deaths, Math.max(0, b.adults - 1))
  // Stores: what stood together is lost together.
  const lost: Partial<Stock> = {}
  const spill = k.spill * force * burst * (1 - 0.7 * spreadShare(g, m))
  if (spill > 0) for (const key of Object.keys(b.stock) as (keyof Stock)[]) {
    const n = b.stock[key] * spill
    if (n < 0.05) continue
    b.stock[key] -= n
    lost[key] = n
  }
  s.meteorLast = { kind: m.kind, size: m.size, t: s.t, baseId: b.id, warned, order: m.order, deaths, broken, wrecked, lost }
  s.meteorNews = 'hit'
  g.interrupted = true
  const what = [broken.length && `${broken.length} 座設施故障`, wrecked.length && `${wrecked.length} 座全毀`].filter(Boolean).join('、') || '設施都撐住了'
  g.log('bad', `直徑約 ${m.size} 公尺的隕石${air ? `在「${b.name}」上空炸開` : `擊中「${b.name}」`}，${what}。`, {
    to: ['ship', `b:${b.id}`], who: WHO.fix, say: `${air ? '隕石在頭頂上炸開，震波掃過整個基地' : '隕石打中我們了'}！${what}。`,
  })
  if (deaths) g.lose(b, deaths, '隕石撞擊')
  if (m.order === 'evac' && !deaths) {
    shiftTrust(g, b, 8, '隕石來之前就讓大家撤離')
    remember(g, b, 1, '上次隕石來，方舟提早讓我們撤離，一個人都沒少')
  } else if (m.order && !deaths) shiftTrust(g, b, 4, '隕石來之前就讓大家躲好')
  if (m.order === 'evac') for (const x of b.mods ?? []) if (x.why === AWAY) x.until = s.t + evacHours(b, m.kind) * HOUR
  return deaths
}

/** What a sensible commander does (the auto-player). */
export function autoMeteor(g: Game): void {
  const v = meteorView(g)
  g.state.meteorNews = undefined
  if (!v) return
  if (v.m.kind !== 'rock' && v.m.spreadT === undefined && v.odds > 0.35) spreadStores(g)
  // Months of warning: leaving can wait for the last days, and with a ship on it nobody has to.
  if (v.m.order === 'evac' || (v.m.kind === 'giant' && (v.m.push !== undefined || v.hours > evacHours(v.b, v.m.kind) * 2))) return
  if (v.odds >= LIKELY && !canEvacuate(g)) orderMeteor(g, 'evac')
  // Stopping work days ahead costs more than it saves.
  else if (v.hours < 12 && !v.m.order) orderMeteor(g, 'cover')
}

export const stockWords = (o: Partial<Stock>): string => Object.entries(o).map(([k, v]) => `${STOCK_NAMES[k as keyof Stock]} ${(v ?? 0).toFixed(1)} t`).join('、')
