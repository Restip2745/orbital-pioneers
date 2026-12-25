/**
 * How high the sea runs on an ocean world, and what happens when a wave comes
 * over the deck.
 *
 * Two different numbers matter. The significant height (Hs) is the mean of the
 * highest third of the waves: what a sailor would call the height of the sea.
 * Among the thousands of waves of one storm the highest single one is about
 * twice that, now and then more. A steep wave stands about 0.6 of its height
 * above still water, so with decks AIR_GAP_M up it takes a single wave of
 * 30 m to reach them. On Earth the highest single wave measured by a buoy is
 * just under 24 m; with this world's weaker gravity and no coast to stop the
 * swell they grow to about 40.
 *
 * Cyclones hardly ever get there. The crisis does: its swell comes in crests a
 * few sols apart, and each crest brings every outpost one biggest wave. Once
 * that has been researched the ark's AGI can say in which span of days a crest
 * is likely, never the hour; the waves themselves stay as high as they are.
 */
import { AGI_NAME } from '../data/agi'
import type { Game } from './game'
import type { BaseState } from './state'
import { crisisDef, crisisLoss, liveCrisis, sheltering } from './crisis'
import { WHO } from './game'
import { dirFromLatLon } from './geo'
import { floats, seaPos } from './ocean'
import { studied } from './research'
import { Rng, hashSeed } from './rng'
import { Terrain } from './terrain'
import { weatherAt, weatherDef } from './weather'

/** Underside of an outpost's decks over still water, m (see render/seaPlatform.ts). */
export const AIR_GAP_M = 18
/** Significant height of the highest sea there is, and of the highest a cyclone raises, m. */
const HS_MAX = 20
const HS_STORM = 14
/** The biggest single wave of a storm against its significant height: what to expect, and the most there ever is. */
export const BIG = 2
const BIG_MAX = 2.35
/** How much of a wave's height stands above still water. */
export const CREST = 0.6
/** Sols between two crests of the crisis's swell, when the first comes, how far either way each strays, and how long one lasts. */
const CREST_EVERY = 6
const CREST_FIRST = 3
const CREST_STRAY = 1.5
const CREST_WIDTH = 0.9
/** The forecast: how long a span it gives, and how far ahead it sees the start of one, sols. */
const WINDOW = 3
const FORESEEN = 2.5
/** Chance of dying per person at work and metre of water over the deck's underside. */
const DEADLY = 0.012
/** Only so many are out on deck, however big the outpost. */
const EXPOSED = 120
/** Sheltering, everyone is behind watertight doors. */
const SHELTERED = 0.1
/** Chance of a facility on deck breaking per metre, and how much less when it is reinforced. */
const SMASH = 0.05
const SMASH_HARD = 0.3
/** Nobody goes out to repair what a wave broke before the crest of the swell has passed, sols. */
const REPAIR_SOLS = 3

/** What a cyclone raises over what usually runs here. */
const stormHs = (usual: number) => 4.5 + 1.9 * usual

/** The crisis's sea at a region, `up` = 0 between two crests of the swell, 1 on top of one. */
const crisisHs = (usual: number, severity: number, up: number) => Math.min(HS_MAX, stormHs(usual) + 1.2 * severity + (2.8 + 3 * severity) * up)

/** How high the sea runs at a region now, m (significant height). Follows the wind; storms and the crisis raise it, and swell runs far out ahead of a storm. */
export function seaHs(g: Game, col: number, row: number): number {
  const usual = g.tile(col, row).waveM ?? 0
  const crisis = liveCrisis(g)
  if (crisis?.def.globalStorm) {
    const k = g.state.crisis!.phase === 'on' ? lastCrest(g) : -1
    const off = Math.min(...[k, k + 1].filter(i => i >= 0).map(i => Math.abs(g.state.t - crestT(g, i)))) / g.solSeconds
    return crisisHs(usual, crisis.severity, Math.exp(-((off / CREST_WIDTH) ** 2)))
  }
  const storm = Math.min(HS_STORM, stormHs(usual))
  if (g.stormOver(col, row)) return storm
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
  return Math.min(HS_STORM, hs)
}

/** The biggest single wave to expect in a sea of this significant height, m, and how far its crest comes over the underside of the decks (below 0: it passes under). `worst`: the biggest there could be. */
export function bigWave(hs: number, worst = false): { m: number; over: number } {
  const m = hs * (worst ? BIG_MAX : BIG)
  return { m, over: m * CREST - AIR_GAP_M }
}

/** The highest sea the coming (or present) crisis brings to an outpost, m; undefined when none is in sight. */
export function crisisPeakHs(g: Game, b: BaseState): number | undefined {
  const c = g.state.crisis
  if (!c || !floats(g) || !crisisDef(g)?.globalStorm) return undefined
  return crisisHs(g.tile(b.col, b.row).waveM ?? 0, c.severity, 1)
}

// ── The crests of the season, and seeing them coming ──────────────────────

/** A fixed random number for crest `k` of the present crisis: the season is laid down when it is foreseen, whoever looks. */
const dice = (g: Game, k: number, what: string) => new Rng(hashSeed(`${g.state.seed}/${g.state.crisis!.n}/${what}/${k}`)).next()

/** When crest `k` of the swell comes: about every CREST_EVERY sols, never to the day. */
export const crestT = (g: Game, k: number): number =>
  g.state.crisis!.start + (CREST_FIRST + k * CREST_EVERY + (dice(g, k, 'crest') * 2 - 1) * CREST_STRAY) * g.solSeconds

/** The last crest that has passed by now, -1 = none yet. */
function lastCrest(g: Game): number {
  let k = Math.floor(((g.state.t - g.state.crisis!.start) / g.solSeconds - CREST_FIRST + CREST_STRAY) / CREST_EVERY)
  while (k >= 0 && crestT(g, k) > g.state.t) k--
  return Math.max(-1, k)
}

/** The AGI can tell when the extreme waves are likely (a topic of research). */
export const forecastsWaves = (g: Game): boolean => floats(g) && g.state.unlocked.includes('waveForecast')

export interface WaveWindow { k: number; from: number; to: number }
/**
 * The span in which the next extreme waves may come, as the AGI works it out from the buoys. It can't tell the hour:
 * the crest lies somewhere inside. Undefined without the research, outside the season, or with nothing in sight yet.
 */
export function waveWindow(g: Game): WaveWindow | undefined {
  const c = g.state.crisis
  if (!c || !forecastsWaves(g) || !crisisDef(g)?.globalStorm) return undefined
  const width = studied(g, 'weather') ? WINDOW / 2 : WINDOW
  const seen = g.state.t + FORESEEN * g.solSeconds
  for (let k = Math.max(0, c.phase === 'on' ? lastCrest(g) : 0); ; k++) {
    const t = crestT(g, k)
    if (t >= c.end) return undefined
    const from = Math.max(c.start, t - width * (0.25 + 0.5 * dice(g, k, 'window')) * g.solSeconds)
    if (from > seen) return undefined
    const to = Math.min(c.end, from + width * g.solSeconds)
    if (to > g.state.t) return { k, from, to }
  }
}

/** Is this a time the AGI has warned of? */
export function inWaveWindow(g: Game): boolean {
  const w = waveWindow(g)
  return !!w && w.from <= g.state.t
}

/** The span in sols from now, in words. */
export function windowWords(g: Game, w: WaveWindow): string {
  const at = (t: number) => Math.max(0, (t - g.state.t) / g.solSeconds).toFixed(1)
  return w.from - g.state.t < 0.05 * g.solSeconds ? `現在起 ${at(w.to)} sol 內` : `${at(w.from)} 到 ${at(w.to)} sol 後`
}

/** Tell the ark and every outpost with people once per crest. Written messages get through even where the storm has cut the AGI's link. */
function warnOfWaves(g: Game): void {
  const c = g.state.crisis, w = waveWindow(g)
  if (!c || !w || (c.warned ?? -1) >= w.k) return
  c.warned = w.k
  const list = g.state.bases.filter(b => b.adults > 0)
  if (!list.length) return
  const worst = list.map(b => ({ b, big: bigWave(crisisPeakHs(g, b)!, true) })).sort((x, y) => y.big.over - x.big.over)[0]
  const open = list.filter(b => !b.shelter && bigWave(crisisPeakHs(g, b)!, true).over > 0)
  const when = windowWords(g, w)
  g.log('warn', `${AGI_NAME}預警：${when}可能出現極端巨浪，「${worst.b.name}」一帶最高約 ${Math.round(worst.big.m)} 公尺。`, {
    to: ['ship', ...list.map(b => `b:${b.id}`)], who: WHO.agi,
    say: `浮標的湧浪週期又拉長了。${when}可能出現極端巨浪，準確時刻我算不出來。${open.length ? `「${open[0].name}」${open.length > 1 ? `等 ${open.length} 座哨站` : ''}還在照常工作，建議先停工避難。` : '各哨站會按計畫避難。'}`,
  })
  g.interrupted = true
}

/** Facilities that stand on deck and can be hit by a wave. */
export const onDeck = (g: Game, b: BaseState) => b.buildings.filter(x => x.done && !x.broken && x.def !== 'outpost' && x.def !== 'arkhull' && !x.annex && (g.buildingDef(x.def).deck ?? 1) > 0)

/** What a wave this far over the deck's underside costs an outpost on average as it stands now. */
export function waveToll(g: Game, b: BaseState, over: number, sheltered: boolean): { deaths: number; broken: number } {
  if (over <= 0) return { deaths: 0, broken: 0 }
  const list = onDeck(g, b)
  const hard = list.length ? list.filter(x => x.hard).length / list.length : 0
  return {
    deaths: Math.min(EXPOSED, b.adults) * DEADLY * over * (1 - 0.6 * hard) * (sheltered ? SHELTERED : 1),
    broken: list.reduce((a, x) => a + Math.min(0.9, SMASH * over * (x.hard ? SMASH_HARD : 1)), 0),
  }
}

/** One wave of `m` metres reaches an outpost. */
export function waveHits(g: Game, b: BaseState, m: number): void {
  const over = m * CREST - AIR_GAP_M
  if (over <= 0) return
  const safe = sheltering(g, b)
  const toll = waveToll(g, b, over, safe)
  const smashed = onDeck(g, b).filter(x => g.random() < Math.min(0.9, SMASH * over * (x.hard ? SMASH_HARD : 1)))
  for (const x of smashed) { x.broken = true; x.downUntil = g.state.t + REPAIR_SOLS * g.solSeconds; crisisLoss(g, b, 'broken') }
  const n = Math.min(EXPOSED, b.adults)
  let dead = 0
  for (let i = 0; i < n; i++) if (g.random() < toll.deaths / n) dead++
  // An outpost isn't wiped out by one wave.
  dead = Math.min(dead, Math.max(0, b.adults - 2))
  const names = [...new Set(smashed.map(x => g.buildingDef(x.def).name))]
  const hit = names.length ? `打壞了${names.slice(0, 3).join('、')}${names.length > 3 ? '等設施' : ''}` : '設施都沒有受損'
  g.log(dead || smashed.length ? 'bad' : 'warn', `一道 ${Math.round(m)} 公尺高的巨浪打上「${b.name}」的甲板，${hit}。${safe ? '所有人都在水密門後避難。' : ''}`, {
    to: `b:${b.id}`, who: WHO.eng, say: `${Math.round(m)} 公尺的浪打上甲板了！${names.length ? `${names[0]}受損。` : '設施都還撐著。'}`,
  })
  if (dead) { g.lose(b, dead, '巨浪打上甲板'); g.interrupted = true }
  g.onEvent('waveHit', { base: b, m, dead })
}

/** The biggest single wave out of a storm's thousands: twice the significant height, give or take. */
export function drawWave(g: Game, hs: number): number {
  const u = Math.max(1e-6, Math.min(1 - 1e-6, g.random()))
  return hs * Math.min(BIG_MAX, BIG - 0.07 - 0.13 * Math.log(-Math.log(u)))
}

export function stepWaves(g: Game): void {
  const s = g.state
  const c = s.crisis
  const crisis = liveCrisis(g)?.def.globalStorm ? c! : undefined
  if (floats(g)) warnOfWaves(g)
  const at = crisis ? lastCrest(g) : -1
  for (const b of s.bases) {
    if (crisis) {
      const id = `${crisis.n}:${at}`
      if (at < 0 || b.sea?.crest === id || b.founded > crestT(g, at)) continue
      ;(b.sea ??= { ...seaPos(b) }).crest = id
      waveHits(g, b, drawWave(g, crisisPeakHs(g, b)!))
    } else if (g.stormOver(b.col, b.row)) {
      const gale = (b.sea ??= { ...seaPos(b) }).gale ??= { t: s.t }
      if (gale.hit || s.t - gale.t < 0.4 * g.solSeconds) continue
      gale.hit = true
      waveHits(g, b, drawWave(g, seaHs(g, b.col, b.row)))
    } else if (b.sea?.gale) b.sea.gale = undefined
  }
}
