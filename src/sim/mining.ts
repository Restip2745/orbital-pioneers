/**
 * Mining asteroids: a slow, large investment for a colony with a shipyard.
 *
 * The space telescope finds rocks on orbits close to the planet's own. The yard
 * builds a nuclear ship crewed by robots (nobody could rescue people out there).
 * At the rock it cuts ore, packs it in 10 t boxes with a beacon each, and in a
 * launch window an electric rail shoots them off, about a hundred to a batch.
 * They coast for a year or so. At this end tugs find them by their beacons, slow
 * them down and take them to a refinery station in high orbit.
 *
 * Boxes are always aimed to pass beside the planet: what isn't slowed flies on.
 *
 * How often a window comes, how long it lasts and how long the boxes fly are
 * fitted to transfers worked out between slightly different orbits around the
 * planet's star (docs/mining/README.md). The closer the orbit, the less push it
 * takes, and the rarer the windows.
 *
 * Everything here rolls its own dice, so the rest of the game is not disturbed.
 */
import { WHO, type Game } from './game'
import { BULK_KEYS } from './blueprint'
import { deflected, meteorView } from './meteor'
import { agiGen } from './nextgen'
import { Rng, hashSeed } from './rng'
import { yardNeed } from './shipyard'
import type { Stock } from './state'
import { unlocked } from './unlock'

export type OreType = 'stone' | 'carbon' | 'metal'

export const ORES: Record<OreType, { name: string; gives: Partial<Stock>; use: string }> = {
  stone: { name: '石質', gives: { metals: 0.2 }, use: '金屬' },
  carbon: { name: '含碳含水', gives: { water: 0.12, polymers: 0.035, methalox: 0.05 }, use: '水、聚合物和推進劑' },
  metal: { name: '金屬', gives: { metals: 0.9 }, use: '大量金屬' },
}

export interface Asteroid {
  id: number
  name: string
  type: OreType
  /** Across, m. */
  size: number
  /** One turn, hours. */
  spinH: number
  /** A heap of loose stones instead of solid rock. */
  rubble: boolean
  /** How much wider or narrower its orbit is than the planet's, as a share. */
  off: number
  /** When it was found, and when its first window opens. */
  found: number
  first: number
  /** The type is known from here on. */
  typed: number
  /** A probe on its way (when it arrives), and whether the inside is known. */
  probe?: number
  known?: boolean
  /** Boxed ore waiting there, t. */
  ore: number
}

export interface Miner {
  id: number
  name: string
  /** At the yard, under way, at a rock, or pushing a dangerous one aside. */
  at: 'yard' | 'way' | 'site' | 'push'
  /** The rock it is at or heading for; missing = the yard. */
  ast?: number
  /** Arrival (under way, pushing), or when it is set up and digging (at a rock). */
  t: number
  /** Repair kits left. */
  spares: number
  /** Digging speed, 1 = everything works. */
  rate: number
  /** This window (its number), the batches sent in it, and how the worn rail is being used. */
  win?: number
  sent: number
  rail?: 'gentle' | 'hard'
  /** The rail is busy until. */
  busy: number
}

export interface OreBatch {
  id: number
  ast: number
  type: OreType
  /** t of ore still on the way. */
  ore: number
  left: number
  at: number
  warned?: boolean
}

export type TroubleKind = 'rail' | 'anchor' | 'robots' | 'path' | 'beacon'
export interface Trouble { kind: TroubleKind; ship?: number; batch?: number; t: number }

export interface MiningState {
  /** Sols the telescope has spent looking for rocks to mine. */
  looked: number
  list: Asteroid[]
  /** The search is over and the player has been told. */
  told?: boolean
  ships: Miner[]
  shipN: number
  batches: OreBatch[]
  /** Ore at the refinery station, t. */
  pile: Record<OreType, number>
  /** Products there is no room for elsewhere, and the tugs' own tank, t. */
  goods: Partial<Stock>
  tank: number
  trouble?: Trouble
  /** Next look for trouble. */
  troubleT: number
  dice: number
  /** Everything refined so far, t. */
  made: Partial<Stock>
}

/** One batch, t of ore, and how many the rail manages in a window. */
export const BATCH = 1000
export const MAX_BATCHES = 3
/** Not worth a launch below this, t. */
const LEAST = 200
/** Sols the rail takes for a batch. */
const RAIL_SOLS = 21
/** Digging and boxing, t of ore per sol. */
export const DIG = 5
/** Sols to anchor and set up, and what loose rubble does (nets first, then slower going). */
const SETUP = 30
const SETUP_RUBBLE = 80
const RUBBLE = 0.6
/** Refining, t of ore per sol. */
const REFINE = 20
/** The refinery's tank for the tugs, t. */
export const TANK = 120
/** What the ark keeps for its landers when the tugs draw on it, t. */
const ARK_FUEL = 40
export const MAX_SHIPS = 3
/** The yard builds its robots too (in the cost): the ark has few to spare and may be unable to make more. */
export const MINER = { cost: { metals: 130, polymers: 23, parts: 66 } as Partial<Stock>, items: { electronics: 20 } as Record<string, number>, robots: 12, sols: 45 }
const SPARES = 2
/** The ship flies this share of the time boxes need: it can push all the way. */
const SHIP_TRIP = 0.55
/** Sols of watching until the search is complete, and until a new rock's type is known. */
const SEARCH = 110
const TYPING = 25
/** Stones this quick would fly apart if they were loose, hours. */
const SPIN_LIMIT = 2.2
/** Trouble: looked for this often, sols; the chance each time per ship at work and per batch under way; days to answer. */
const TROUBLE_EVERY = 40
const TROUBLE_SHIP = 0.13
const TROUBLE_BATCH = 0.06
const ANSWER_SOLS = 10
/** Sols to reach a dangerous rock and push it, from the yard and from a mining site. */
export const PUSH_SOLS = { yard: 30, site: 55 }

/**
 * When a game has a usable rock at all, the first one found has its first window
 * this many years after its discovery. Later windows come at their real rate.
 * Without this rule (null) some games would see none before the second ark is done.
 */
export const FIRST_WINDOW_YEARS: readonly [number, number] | null = [1, 3]

const YEAR = 365.25 * 86400
const NAMES = ['馬鈴薯', '核桃', '煤球', '海膽', '菱角', '花生', '鐵砧', '芋頭', '年糕', '石榴', '荔枝', '紅豆']

const fixed = (g: Game, what: string) => new Rng(hashSeed(`${g.state.seed}/mining/${what}`)).next()
/** One more roll of the mining dice. */
const roll = (g: Game, m: MiningState) => fixed(g, `roll/${m.dice++}`)
const lerp = (a: number, b: number, u: number) => a + (b - a) * u

// ── Orbits ────────────────────────────────────────────────────────────────

/** Length of the planet's year, in Earth years, for a star like the sun. */
const planetYear = (g: Game) => Math.pow(g.planet.insolation, -0.75)

/** Too far off for boxes shot from a rail to arrive slowly enough to be caught. */
export const outOfReach = (a: Asteroid): boolean => a.off > 0.13

/** Years between windows, how long one lasts, and how long the boxes fly (s). */
export function orbitFacts(g: Game, a: Asteroid): { every: number; open: number; flight: number; trip: number; brake: number; fuel: number } {
  const y = planetYear(g), u = (a.off - 0.05) / 0.05
  const every = lerp(5.6 * Math.pow(y, 0.62), 8.6 * Math.pow(y, 0.52), u) * YEAR
  const open = Math.max(0.4, lerp(4.2 * Math.pow(y, 1.22), 2.1 * Math.pow(y, 1.55), u)) / 12 * YEAR
  const flight = lerp(9 * y, 7.2 * y, u) / 12 * YEAR
  // Slowing from the speed of arrival into a long ellipse out to 100 radii, close over the planet.
  const v = lerp(0.5, 0.8, u), R = g.planet.radiusKm, mu = g.planet.gravity * 1e-3 * R * R, r = R + g.planet.minOrbitKm
  const brake = (Math.sqrt(v * v + 2 * mu / r) - Math.sqrt(2 * mu / r - 2 * mu / (r + 100 * R))) * 1000
  return { every, open, flight, trip: flight * SHIP_TRIP, brake, fuel: BATCH * (1 - Math.exp(-brake / 2943)) }
}

export interface Window { n: number; start: number; end: number }

/** The window open at `t`, or the next one. */
export function windowAt(g: Game, a: Asteroid, t = g.state.t): Window | undefined {
  if (outOfReach(a)) return undefined
  const f = orbitFacts(g, a)
  let start = a.first
  for (let n = 0; n < 200; n++) {
    const end = start + f.open * lerp(0.85, 1.15, fixed(g, `open/${a.id}/${n}`))
    if (end > t) return { n, start, end }
    start += f.every * lerp(0.85, 1.15, fixed(g, `every/${a.id}/${n}`))
  }
  return undefined
}

// ── Looking ───────────────────────────────────────────────────────────────

/** Mining is possible around this planet, and somebody has brought it up. */
export const miningOpen = (g: Game): boolean => !!g.planet.asteroids && unlocked(g, 'mining')
const facility = (g: Game, what: 'telescope' | 'refinery') => g.state.ship.facilities.some(id => g.tier.orbital.find(o => o.id === id)?.[what])
export const hasRefinery = (g: Game): boolean => facility(g, 'refinery')

export function mining(g: Game): MiningState {
  return (g.state.mining ??= {
    looked: 0, list: [], ships: [], shipN: 0, batches: [], pile: { stone: 0, carbon: 0, metal: 0 }, goods: {}, tank: 0, troubleT: 0, dice: 0, made: {},
  })
}

/** What there is to find around this planet, in the order it is found: within reach, and sols of watching it takes. */
export function hidden(g: Game): { near: boolean; at: number }[] {
  const u = fixed(g, 'count')
  const near = u < 0.25 ? 0 : u < 0.55 ? 1 : u < 0.82 ? 2 : 3
  const far = fixed(g, 'far') < 0.55 ? 1 : near ? 0 : 2
  return Array.from({ length: near + far }, (_, i) => ({
    near: i < near,
    // The first good one early on: it is the reason to go on looking.
    at: i === 0 && near ? lerp(8, 25, fixed(g, 'at/0')) : lerp(25, SEARCH - 5, fixed(g, `at/${i}`)),
  }))
}

function find(g: Game, m: MiningState, id: number, near: boolean): void {
  const s = g.state, d = (what: string) => fixed(g, `${id}/${what}`)
  const k = d('type'), spinH = d('fast') < 0.25 ? lerp(0.4, 2, d('spin')) : lerp(2.6, 14, d('spin'))
  const a: Asteroid = {
    id, name: NAMES[(Math.floor(fixed(g, 'name') * NAMES.length) + id * 5) % NAMES.length],
    type: k < 0.58 ? 'stone' : k < 0.93 ? 'carbon' : 'metal',
    size: Math.round(lerp(18, 95, d('size') ** 1.6)) * 10, spinH, rubble: spinH > SPIN_LIMIT && d('rubble') < 0.5,
    off: near ? lerp(0.04, 0.12, d('off')) : lerp(0.15, 0.3, d('off')),
    found: s.t, first: 0, typed: s.t + TYPING * g.solSeconds, ore: 0,
  }
  a.first = s.t + (id === 0 && near && FIRST_WINDOW_YEARS ? lerp(...FIRST_WINDOW_YEARS, d('first')) * YEAR : d('first') * orbitFacts(g, a).every)
  m.list.push(a)
  g.log('info', `太空望遠鏡找到小行星「${a.name}」，直徑約 ${a.size} m。`, {
    to: 'ship', who: WHO.agi,
    say: near ? `找到一顆軌道很近的小行星，暫時叫它「${a.name}」，直徑約 ${a.size} 公尺。再觀測約 ${TYPING} sol 就能知道成分。` : `又看到一顆小行星，直徑約 ${a.size} 公尺，可惜軌道差太遠，礦箱送不過來。`,
  })
}

export const typeKnown = (g: Game, a: Asteroid): boolean => g.state.t >= a.typed
/** Share of the search done, 0–1. */
export const searched = (m: MiningState): number => Math.min(1, m.looked / SEARCH)

function stepSearch(g: Game, m: MiningState, dt: number): void {
  if (!m.told && facility(g, 'telescope')) {
    m.looked += dt
    hidden(g).forEach((h, i) => { if (m.looked >= h.at && !m.list.some(a => a.id === i)) find(g, m, i, h.near) })
    if (m.looked >= SEARCH) {
      m.told = true
      const n = m.list.filter(a => !outOfReach(a)).length
      g.log(n ? 'good' : 'info', n ? `巡天完成，附近有 ${n} 顆可以開採的小行星。` : '巡天完成，附近沒有適合開採的小行星。', {
        to: 'ship', who: WHO.agi, say: n ? `這一帶都找過一遍了，可以開採的小行星有 ${n} 顆。` : '這一帶都找過一遍了，沒有一顆適合開採。這條路在這顆星球走不通，資源還是要靠地面。',
      })
    }
  }
  for (const a of m.list) if (a.probe !== undefined && g.state.t >= a.probe) {
    a.probe = undefined
    a.known = true
    g.log('info', `探測器抵達「${a.name}」：${a.rubble ? '內部是鬆散的碎石堆' : '內部是實心的岩體'}。`, {
      to: 'ship', who: WHO.agi, say: a.rubble ? `「${a.name}」是一堆鬆散的碎石，還是可以開採，但要先用網袋包住，架設和開採都比較慢。` : `「${a.name}」是實心的，固定和切割都不成問題。`,
    })
  }
}

/** Solid for certain: nothing loose holds together at that spin. */
export const surelySolid = (a: Asteroid): boolean => a.spinH <= SPIN_LIMIT || (!!a.known && !a.rubble)

export function sendProbe(g: Game, id: number): string {
  const a = mining(g).list.find(x => x.id === id), sh = g.state.ship
  if (!a || a.known || a.probe !== undefined) return '這顆已經派過探測器了。'
  if (sh.landed) return '方舟已經降落，沒辦法放出探測器。'
  if (sh.probes < 1) return '沒有探測器了，可以在「製造」生產。'
  sh.probes--
  a.probe = g.state.t + orbitFacts(g, a).trip * 0.8
  g.log('info', `探測器出發前往小行星「${a.name}」。`, { to: 'ship', who: WHO.nav, say: `探測器放出去了，目標「${a.name}」。` })
  return ''
}

// ── Ships ─────────────────────────────────────────────────────────────────

export interface YardJob { name: string; cost: Partial<Stock>; items: Record<string, number>; sols: number }

/** What the yard is asked to build besides the ark. The refinery goes up here too: the outposts' rockets and mass
 *  drivers bring its materials straight to the yard, where the ark would need lander after lander. */
export function yardJob(g: Game, what: 'miner' | 'refinery'): YardJob {
  if (what === 'miner') return { name: '採礦船', ...MINER }
  const d = g.tier.orbital.find(o => o.refinery)!
  return { name: d.name, cost: d.cost, items: { electronics: d.electronics ?? 0 }, sols: d.buildSols }
}

/** Why the yard can't take on a mining ship or the refinery ('' = it can). */
export function canOrder(g: Game, what: 'miner' | 'refinery'): string {
  const y = g.state.yard
  if (!miningOpen(g)) return '還沒有這項設施。'
  if (!y) return '要先有軌道船塢。'
  if (what === 'refinery' && hasRefinery(g)) return '已經有高軌加工站了。'
  if (y.job) return y.job.what === what ? '船塢已經在造了。' : `船塢要先造完${yardJob(g, y.job.what).name}。`
  if (what === 'miner' && mining(g).ships.length >= MAX_SHIPS) return `最多同時運作 ${MAX_SHIPS} 艘。`
  return ''
}

export function orderJob(g: Game, what: 'miner' | 'refinery'): string {
  const why = canOrder(g, what)
  if (why) return why
  const y = g.state.yard!, { name } = yardJob(g, what)
  y.job = { what }
  const busy = Object.values(y.segments).some(p => p < 1)
  g.log('info', `軌道船塢接下${name}的工作。`, { to: 'ship', who: WHO.eng, say: `${name}排進船塢了，${busy ? '手上這段方舟做完就換它，' : ''}材料到齊就開工。` })
  return ''
}
export const orderMiner = (g: Game): string => orderJob(g, 'miner')

/** Back out while nothing has been cut yet; what has been delivered stays in the yard. */
export function cancelJob(g: Game): string {
  const y = g.state.yard
  if (!y?.job || y.job.p !== undefined) return '已經開工，不能取消。'
  g.log('info', `取消建造${yardJob(g, y.job.what).name}，船塢繼續組裝方舟。`)
  y.job = undefined
  return ''
}

/** The materials are in the yard: start cutting (called by the yard). */
export function startJob(g: Game): boolean {
  const y = g.state.yard!, d = yardJob(g, y.job!.what), cost = Object.entries(d.cost) as [keyof Stock, number][]
  if (!cost.every(([k, v]) => y.stock[k] >= v - 1e-6) || !Object.entries(d.items).every(([k, v]) => (y.items[k] ?? 0) >= v)) return false
  for (const [k, v] of cost) y.stock[k] = Math.max(0, y.stock[k] - v)
  for (const [k, v] of Object.entries(d.items)) y.items[k] -= v
  y.job!.p = 0
  g.log('info', `軌道船塢開始建造${d.name}。`, { to: 'ship', who: WHO.eng, say: `${d.name}開工了，人手足夠的話約 ${d.sols} sol。` })
  return true
}

/** The yard has finished what was ordered. */
export function finishJob(g: Game, what: 'miner' | 'refinery'): void {
  if (what === 'miner') return launchMiner(g)
  g.state.ship.facilities.push('refinery')
  g.onEvent('facility', 'refinery')
  g.log('good', '高軌加工站完成。', { to: 'ship', who: WHO.eng, say: '高軌加工站組裝完成，已經升到高軌道，拖船待命。' })
}

/** The yard has finished one. */
export function launchMiner(g: Game): void {
  const m = mining(g)
  m.shipN++
  m.ships.push({ id: g.state.nextId++, name: `採礦船 ${m.shipN} 號`, at: 'yard', t: g.state.t, spares: SPARES, rate: 1, sent: 0, busy: 0 })
  g.log('good', `採礦船 ${m.shipN} 號完工。`, { to: 'ship', who: WHO.eng, say: `採礦船 ${m.shipN} 號完工，機器人都上船了。選好小行星就能出發。` })
}

/** What sending this ship to a rock now would come to. */
export interface Outlook {
  /** When it arrives and starts digging, s. */
  ready: number
  /** The window it would make, and t of ore boxed by its end. */
  win?: Window
  ore: number
  /** The first boxes reach the planet. */
  first?: number
}

export function outlook(g: Game, a: Asteroid, from: number = g.state.t, settled = false): Outlook {
  const f = orbitFacts(g, a), loose = a.known || settled ? a.rubble : false
  const ready = settled ? from : from + f.trip + (loose ? SETUP_RUBBLE : SETUP) * g.solSeconds
  let win = windowAt(g, a, ready + 15 * g.solSeconds)
  const boxed = (w: Window) => a.ore + (w.end - ready) / g.solSeconds * DIG * (loose ? RUBBLE : 1)
  if (win && boxed(win) < LEAST) win = windowAt(g, a, win.end + 1)
  if (!win) return { ready, ore: 0 }
  const ore = Math.min(BATCH * MAX_BATCHES, boxed(win))
  const enough = ready + Math.max(0, Math.min(ore, BATCH) - a.ore) / (DIG * (loose ? RUBBLE : 1)) * g.solSeconds
  return { ready, win, ore, first: Math.min(win.end, Math.max(win.start, enough)) + f.flight }
}

export function sendMiner(g: Game, shipId: number, astId: number | undefined): string {
  const m = mining(g), v = m.ships.find(x => x.id === shipId), a = m.list.find(x => x.id === astId)
  if (!v || (v.at !== 'yard' && v.at !== 'site')) return '這艘船正在路上。'
  if (astId !== undefined && (!a || outOfReach(a))) return '這顆小行星太遠了，礦箱送不過來。'
  if (v.ast === astId) return '它已經在那裡了。'
  if (a && m.ships.some(x => x !== v && x.ast === a.id)) return '已經有一艘船在那顆小行星了。'
  if (v.busy > g.state.t) return '彈射軌道還在送礦箱，送完才能走。'
  const here = m.list.find(x => x.id === v.ast)
  const trip = orbitFacts(g, a ?? here!).trip
  if (m.trouble?.ship === v.id) m.trouble = undefined
  Object.assign(v, { at: 'way', ast: a?.id, t: g.state.t + trip, sent: 0, win: undefined, rail: undefined })
  g.log('info', a ? `${v.name}出發前往「${a.name}」。` : `${v.name}返航。`, {
    to: 'ship', who: WHO.nav, say: a ? `${v.name}點火了，目標「${a.name}」，路上約 ${longWords(g, trip)}。${here && here.ore > LEAST ? '留在原地的礦箱還在，以後可以回去送。' : ''}` : `${v.name}開始返航，回到船塢會整修並補滿備品。`,
  })
  return ''
}

/** A length of time in words: sols when short, then months and years as well. */
export function longWords(g: Game, sec: number): string {
  const sols = Math.max(0, Math.round(sec / g.solSeconds)), mo = sec / YEAR * 12
  return mo < 2 ? `${sols} sol` : mo < 18 ? `${Math.round(mo)} 個月（${sols.toLocaleString()} sol）` : `${(mo / 12).toFixed(1)} 年（${sols.toLocaleString()} sol）`
}

const solid = (a: Asteroid) => (a.rubble ? RUBBLE : 1)

function stepShip(g: Game, m: MiningState, v: Miner, dt: number): void {
  const s = g.state, a = m.list.find(x => x.id === v.ast)
  if (v.at === 'push' && s.t >= v.t) {
    // Pushing done; it heads back to where it was.
    deflected(g)
    v.at = 'way'
    v.t = s.t + (a ? PUSH_SOLS.site : PUSH_SOLS.yard) * 0.6 * g.solSeconds
    return
  }
  if (v.at === 'way' && s.t >= v.t) {
    if (!a) {
      Object.assign(v, { at: 'yard', spares: SPARES, rate: 1 })
      g.log('info', `${v.name}回到船塢，整修完畢。`, { to: 'ship', who: WHO.eng, say: `${v.name}回來了，檢查和補備品都做好了。` })
      return
    }
    const news = !a.known && !surelySolid(a)
    a.known = true
    v.at = 'site'
    v.t = s.t + (a.rubble ? SETUP_RUBBLE : SETUP) * g.solSeconds
    g.log(a.rubble && news ? 'warn' : 'good', `${v.name}抵達「${a.name}」，開始架設。`, {
      to: 'ship', who: WHO.agi, say: `${v.name}到了「${a.name}」。${news ? a.rubble ? '裡面比預期鬆散，得先用網袋包住，' : '岩體是實心的，' : ''}架設約 ${a.rubble ? SETUP_RUBBLE : SETUP} sol 後開始開採。`,
    })
    return
  }
  if (v.at !== 'site' || !a) return
  const work = Math.min(dt, Math.max(0, (s.t - v.t) / g.solSeconds))
  if (work <= 0) return
  a.ore = Math.min(BATCH * MAX_BATCHES, a.ore + DIG * solid(a) * v.rate * work)
  const w = windowAt(g, a)
  if (!w || s.t < w.start) return
  if (v.win !== w.n) {
    Object.assign(v, { win: w.n, sent: 0, rail: undefined })
    g.log('info', `「${a.name}」的發射窗口開了，還有 ${longWords(g, w.end - s.t)}。`, { to: 'ship', who: WHO.agi, say: `「${a.name}」的窗口開了，${v.name}已經裝好 ${Math.round(a.ore).toLocaleString()} t 礦石，${a.ore >= BATCH ? '開始彈射。' : `滿 ${BATCH.toLocaleString()} t 就彈射，窗口關閉前會把剩下的一起送出。`}` })
  }
  const rail = RAIL_SOLS * (v.rail === 'gentle' ? 2 : 1) * g.solSeconds
  if (s.t < v.busy || v.sent >= MAX_BATCHES) return
  // Full batches as they come; near the end whatever there is.
  const last = w.end - s.t < rail * 1.1
  if (a.ore < (last ? LEAST : BATCH) || w.end <= s.t) return
  const ore = Math.min(BATCH, a.ore)
  a.ore -= ore
  v.sent++
  v.busy = s.t + rail
  m.batches.push({ id: s.nextId++, ast: a.id, type: a.type, ore: ore * (v.rail === 'hard' ? 0.85 : 0.98), left: s.t, at: s.t + rail / 2 + orbitFacts(g, a).flight })
  g.log('good', `${v.name}送出第 ${v.sent} 批礦箱，約 ${Math.round(ore).toLocaleString()} t。`, {
    to: 'ship', who: WHO.agi, say: `${v.name}開始彈射，這批約 ${Math.round(ore / 10)} 箱，每箱都有信標。${longWords(g, orbitFacts(g, a).flight)}後抵達。${hasRefinery(g) ? '' : '在那之前要把高軌加工站造好，不然沒有人接。'}`,
  })
}

// ── Receiving ─────────────────────────────────────────────────────────────

/** Propellant the tugs can use, t. */
export const tugFuel = (g: Game): number => mining(g).tank + (g.state.ship.landed ? 0 : Math.max(0, g.state.ship.stock.methalox - ARK_FUEL))
/** Propellant it takes to slow this much ore, t. */
export const fuelFor = (g: Game, b: OreBatch): number => orbitFacts(g, mining(g).list.find(a => a.id === b.ast)!).fuel * b.ore / BATCH

/** Fill the refinery's tank from the ark (it can't once the ark is down). */
export function fillTank(g: Game): string {
  const m = mining(g), sh = g.state.ship
  if (!hasRefinery(g)) return '還沒有高軌加工站。'
  if (sh.landed) return '方舟已經降落，不能從這裡加注。'
  const n = Math.min(TANK - m.tank, sh.stock.methalox - ARK_FUEL)
  if (n <= 0.5) return m.tank >= TANK - 0.5 ? '拖船的燃料槽已經滿了。' : `方舟的甲烷液氧只剩給登陸艇的 ${ARK_FUEL} t。`
  sh.stock.methalox -= n
  m.tank += n
  return ''
}

function burn(g: Game, m: MiningState, want: number): number {
  const sh = g.state.ship, own = Math.min(m.tank, want), rest = sh.landed ? 0 : Math.min(want - own, Math.max(0, sh.stock.methalox - ARK_FUEL))
  m.tank -= own
  sh.stock.methalox -= rest
  return own + rest
}

function stepBatches(g: Game, m: MiningState): void {
  const s = g.state
  for (const b of [...m.batches]) {
    const need = fuelFor(g, b), have = tugFuel(g), left = (b.at - s.t) / g.solSeconds
    if (!b.warned && left < 60) {
      b.warned = true
      const no = !hasRefinery(g)
      if (no || have < need) g.log('warn', no ? `礦箱再 ${Math.ceil(left)} sol 就到，還沒有高軌加工站可以接收。` : `礦箱再 ${Math.ceil(left)} sol 就到，拖船的推進劑不夠。`, {
        to: 'ship', who: WHO.agi, say: no ? `礦箱再 ${Math.ceil(left)} sol 就到，但還沒有高軌加工站。來不及接的礦箱會從行星旁邊飛走，追不回來。` : `礦箱再 ${Math.ceil(left)} sol 就到。讓它們減速要 ${Math.round(need)} t 甲烷液氧，現在能用的只有 ${Math.round(have)} t，請先補足。`,
      })
    }
    if (s.t < b.at) continue
    m.batches = m.batches.filter(x => x !== b)
    if (m.trouble?.batch === b.id) m.trouble = undefined
    if (!hasRefinery(g)) {
      g.log('bad', `沒有加工站接收，${Math.round(b.ore).toLocaleString()} t 礦石飛過行星，沒有入軌。`, { to: 'ship', who: WHO.agi, say: '礦箱全部從行星旁邊飛過去了，我們沒有加工站可以接，很可惜。' })
      continue
    }
    const share = Math.min(1, burn(g, m, need) / need)
    const got = b.ore * share * lerp(0.96, 1, roll(g, m))
    m.pile[b.type] += got
    g.log(share < 0.95 ? 'warn' : 'good', `一批${ORES[b.type].name}礦箱減速入軌，${Math.round(got).toLocaleString()} t 送進加工站。`, {
      to: 'ship', who: WHO.agi, say: share < 0.95 ? `推進劑不夠，只接下 ${Math.round(got).toLocaleString()} t，其他的箱子飛走了。` : `拖船循著信標把礦箱一箱一箱接下來了，共 ${Math.round(got).toLocaleString()} t，加工站開始煉。`,
    })
  }
}

function stepRefinery(g: Game, m: MiningState, dt: number): void {
  let can = hasRefinery(g) ? REFINE * dt : 0
  for (const k of Object.keys(m.pile) as OreType[]) {
    const n = Math.min(can, m.pile[k])
    if (n <= 0) continue
    m.pile[k] = m.pile[k] - n < 1e-6 ? 0 : m.pile[k] - n
    can -= n
    for (const [x, v] of Object.entries(ORES[k].gives) as [keyof Stock, number][]) {
      m.goods[x] = (m.goods[x] ?? 0) + v * n
      m.made[x] = (m.made[x] ?? 0) + v * n
    }
    if (!m.pile[k]) g.log('good', `加工站煉完這批${ORES[k].name}礦石。`, { to: 'ship', who: WHO.agi })
  }
  hand(g, m)
}

/** Products go to the yard first, then the ark's holds; from a landed ark's sky they drop to it in capsules. */
function hand(g: Game, m: MiningState): void {
  if (!Object.values(m.goods).some(v => v > 0)) return
  const s = g.state, sh = s.ship, need = yardNeed(g).stock
  const move = (k: keyof Stock, n: number, to: (n: number) => void) => {
    n = Math.min(n, m.goods[k] ?? 0)
    if (n <= 0) return
    m.goods[k]! -= n
    to(n)
  }
  move('methalox', TANK - m.tank, n => { m.tank += n })
  for (const k of Object.keys(m.goods) as (keyof Stock)[]) {
    if (s.yard) move(k, need[k] ?? 0, n => { s.yard!.stock[k] += n })
    const down = sh.landed && s.bases.find(b => b.id === sh.landed!.baseId)
    if (down) move(k, Infinity, n => { down.stock[k] += n })
    else if (!sh.landed) move(k, (BULK_KEYS as readonly string[]).includes(k) ? g.cargoRoom() : g.caps().methaloxT - sh.stock.methalox, n => { sh.stock[k] += n })
  }
}

// ── Trouble ───────────────────────────────────────────────────────────────

interface TroubleDef {
  title: string
  say: (g: Game, v?: Miner, b?: OreBatch) => string
  /** The first is what happens when nobody answers. */
  options: { name: string; note: (g: Game, v?: Miner, b?: OreBatch) => string; off?: (g: Game, v?: Miner, b?: OreBatch) => string; run: (g: Game, m: MiningState, v?: Miner, b?: OreBatch) => string }[]
}

const stop = (g: Game, v: Miner, sols: number) => { v.t = Math.max(v.t, g.state.t) + sols * g.solSeconds }
const spend = (g: Game, m: MiningState, n: number) => burn(g, m, n) >= n - 0.01

export const TROUBLES: Record<TroubleKind, TroubleDef> = {
  rail: {
    title: '彈射軌道磨損',
    say: (_, v) => `${v!.name}的彈射軌道磨損得比預期快，再照原來的力道送，礦箱會開始偏離路徑。`,
    options: [
      { name: '放慢彈射', note: () => '每批多花一倍時間，這個窗口可能少送一批。', run: (_, _m, v) => { v!.rail = 'gentle'; return '改成慢慢送，每一箱都瞄準再放。' } },
      { name: '照原速送', note: () => '這個窗口的礦箱約有 15% 會飛偏。', run: (_, _m, v) => { v!.rail = 'hard'; return '照原來的速度繼續送。' } },
    ],
  },
  anchor: {
    title: '固定點鬆脫',
    say: (_, v) => `${v!.name}鑽進一層鬆散的碎石，有幾個固定點鬆掉了，現在先停工。`,
    options: [
      { name: '原地重新固定', note: () => '停工約 30 sol，已裝箱的礦石不受影響。', run: (g, _m, v) => { stop(g, v!, 30); return '機器人開始重新打固定點。' } },
      { name: '換到旁邊的岩面', note: () => '停工約 6 sol，但要放棄四成已裝箱的礦石。', run: (g, m, v) => { stop(g, v!, 6); const a = m.list.find(x => x.id === v!.ast); if (a) a.ore *= 0.6; return '換位置了，搬不走的箱子留在原地。' } },
    ],
  },
  robots: {
    title: '切割臂和機器人損壞',
    say: (_, v) => `${v!.name}的一支切割臂卡死，有三台機器人跟著停擺。`,
    options: [
      { name: '用備品修好', note: (_, v) => `停工約 12 sol，備品剩 ${v!.spares - 1} 組。返航整修才能補滿。`, off: (_, v) => (v!.spares > 0 ? '' : '備品已經用完了。'), run: (g, _m, v) => { v!.spares--; stop(g, v!, 12); return '備品夠，機器人自己動手修。' } },
      { name: '減產撐著', note: () => '開採速度降為七成，直到返航整修。', run: (_, _m, v) => { v!.rate *= 0.7; return '剩下的機器人繼續做，速度會慢一些。' } },
    ],
  },
  path: {
    title: '一串礦箱偏離路徑',
    say: (_, _v, b) => `途中有一串礦箱偏離路徑，約 ${Math.round(b!.ore * 0.03)} 箱。拖船現在出發還追得上。`,
    options: [
      { name: '派拖船修正', note: () => '用掉 15 t 甲烷液氧，礦箱都能保住。', off: g => (tugFuel(g) >= 15 && hasRefinery(g) ? '' : hasRefinery(g) ? '拖船的推進劑不夠。' : '還沒有加工站的拖船。'), run: (g, m) => (spend(g, m, 15) ? '拖船出發，把路徑修正回來了。' : '推進劑不夠。') },
      { name: '放棄這一串', note: () => '這批礦石少三成。它們會從行星旁邊飛過，沒有危險。', run: (_, _m, _v, b) => { b!.ore *= 0.7; return '那一串不追了，其他的照常抵達。' } },
    ],
  },
  beacon: {
    title: '信標失聯',
    say: () => '有一組礦箱的信標不再回應，只知道它們最後的路徑。',
    options: [
      { name: '依最後路徑搜尋', note: () => '用掉 8 t 甲烷液氧，約七成機會找到。', off: g => (tugFuel(g) >= 8 && hasRefinery(g) ? '' : hasRefinery(g) ? '拖船的推進劑不夠。' : '還沒有加工站的拖船。'), run: (g, m, _v, b) => { spend(g, m, 8); if (roll(g, m) < 0.7) return '找到了，礦箱都在預計的路徑附近。'; b!.ore *= 0.85; return '找了一圈沒有找到，只好放棄那一組。' } },
      { name: '放棄這一組', note: () => '這批礦石少 15%。', run: (_, _m, _v, b) => { b!.ore *= 0.85; return '那一組不找了。' } },
    ],
  },
}

export function troubleNow(g: Game): { trouble: Trouble; def: TroubleDef; ship?: Miner; batch?: OreBatch } | undefined {
  const m = g.state.mining, x = m?.trouble
  return x && { trouble: x, def: TROUBLES[x.kind], ship: m.ships.find(v => v.id === x.ship), batch: m.batches.find(b => b.id === x.batch) }
}

export function answerTrouble(g: Game, i: number): string {
  const x = troubleNow(g), o = x?.def.options[i], m = mining(g)
  if (!x || !o) return '這件事已經處理了。'
  const off = o.off?.(g, x.ship, x.batch)
  if (off) return off
  m.trouble = undefined
  const said = o.run(g, m, x.ship, x.batch)
  g.log('info', `${x.def.title}：${o.name}。`, { to: 'ship', who: WHO.agi, say: said })
  return ''
}

function stepTrouble(g: Game, m: MiningState): void {
  const s = g.state
  if (m.trouble) {
    if (s.t < m.trouble.t + ANSWER_SOLS * g.solSeconds) return
    if (answerTrouble(g, 0)) answerTrouble(g, 1)
    return
  }
  if (s.t < m.troubleT) return
  m.troubleT = s.t + TROUBLE_EVERY * g.solSeconds
  // The next generation of the ark's AGI foresees more of it.
  const calm = agiGen(g) > 1 || s.next?.stage === 'done' ? 0.6 : 1
  for (const v of m.ships) if (v.at === 'site' && s.t > v.t && roll(g, m) < TROUBLE_SHIP * calm) {
    const a = m.list.find(x => x.id === v.ast)
    const kind: TroubleKind = v.busy > s.t && !v.rail ? 'rail' : roll(g, m) < (a?.rubble ? 0.7 : 0.4) ? 'anchor' : 'robots'
    return raise(g, m, { kind, ship: v.id, t: s.t })
  }
  for (const b of m.batches) if (b.at - s.t > 30 * g.solSeconds && roll(g, m) < TROUBLE_BATCH * calm) {
    return raise(g, m, { kind: roll(g, m) < 0.5 ? 'path' : 'beacon', batch: b.id, t: s.t })
  }
}

function raise(g: Game, m: MiningState, x: Trouble): void {
  m.trouble = x
  g.interrupted = true
  const v = m.ships.find(a => a.id === x.ship), b = m.batches.find(a => a.id === x.batch)
  g.log('warn', `小行星採礦：${TROUBLES[x.kind].title}。`, { to: 'ship', who: WHO.agi, say: TROUBLES[x.kind].say(g, v, b) })
}

// ── Pushing a dangerous one aside ─────────────────────────────────────────

/** The ship that could get there soonest, and the sols it needs in all. */
export function pusher(g: Game): { ship: Miner; sols: number } | undefined {
  const free = g.state.mining?.ships.filter(v => v.at === 'yard' || (v.at === 'site' && v.busy <= g.state.t)) ?? []
  const ship = free.find(v => v.at === 'yard') ?? free[0]
  return ship && { ship, sols: ship.at === 'yard' ? PUSH_SOLS.yard : PUSH_SOLS.site }
}

export function canPush(g: Game): string {
  const v = meteorView(g)
  if (!v || v.m.kind !== 'giant') return '沒有需要推開的隕石。'
  if (v.m.push !== undefined) return '採礦船已經出發了。'
  const p = pusher(g)
  if (!p) return g.state.mining?.ships.length ? '採礦船都在路上，趕不過去。' : '還沒有採礦船。'
  return v.hours * 3600 < p.sols * g.solSeconds ? '時間不夠，採礦船趕不到。' : ''
}

export function pushRock(g: Game): string {
  const why = canPush(g)
  if (why) return why
  const { ship, sols } = pusher(g)!
  if (mining(g).trouble?.ship === ship.id) mining(g).trouble = undefined
  ship.at = 'push'
  ship.t = g.state.t + sols * g.solSeconds
  g.state.meteor!.push = ship.t
  g.log('info', `${ship.name}出發去推開隕石。`, { to: 'ship', who: WHO.agi, say: `${ship.name}出發了。它會固定在隕石上，用彈射軌道一直往旁邊射出碎石，約 ${sols} sol 後把落點推到幾百公里外。` })
  return ''
}

// ── Running ───────────────────────────────────────────────────────────────

export function stepMining(g: Game, dt: number): void {
  if (!miningOpen(g)) return
  const m = mining(g)
  stepSearch(g, m, dt)
  for (const v of m.ships) stepShip(g, m, v, dt)
  stepBatches(g, m)
  stepRefinery(g, m, dt)
  stepTrouble(g, m)
}

/** The best rock to go to now: the one that pays first, weighted by what it holds. */
export function bestTarget(g: Game): Asteroid | undefined {
  const m = mining(g)
  const worth = (a: Asteroid) => { const o = outlook(g, a); return o.first ? o.ore * { stone: 1, carbon: 0.7, metal: 4 }[a.type] / (o.first - g.state.t) : 0 }
  return m.list.filter(a => typeKnown(g, a) && !outOfReach(a) && !m.ships.some(v => v.ast === a.id)).sort((a, b) => worth(b) - worth(a)).find(a => worth(a) > 0)
}

/** Boxes are dug or on their way and there is nothing to catch them with. */
export const refineryWanted = (g: Game): boolean => {
  const m = mining(g)
  return !hasRefinery(g) && (m.batches.length > 0 || m.ships.some(v => v.at === 'site'))
}

/** What a sensible commander does (the auto-player). */
export function autoMining(g: Game): void {
  if (!miningOpen(g)) return
  const m = mining(g)
  if (m.trouble && answerTrouble(g, 0)) answerTrouble(g, 1)
  const goal = bestTarget(g)
  // The auto-player barely keeps one project going: the ark's frame comes first.
  const y = g.state.yard
  if (goal && !m.ships.length && y && !y.job && (y.complete || Object.keys(y.segments).length >= 2)) orderMiner(g)
  const idle = m.ships.find(v => v.at === 'yard')
  if (idle && goal) sendMiner(g, idle.id, goal.id)
  if (refineryWanted(g)) orderJob(g, 'refinery')
  if (!canPush(g)) pushRock(g)
}

