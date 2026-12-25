/**
 * Research past the basics. The first topics (RESEARCH in game.ts) come by themselves; after
 * them the ark's AGI proposes directions and the commander picks one, which every new point
 * then goes into. Changing direction keeps what was already put in. With no answer the AGI
 * starts its first proposal, so research never stands still.
 */
import { AGI_NAME } from '../data/agi'
import { LOCAL_POINTS, LOCAL_STUDIES, STUDIES, type LocalGain, type StudyDef, type StudyId } from '../data/studies'
import { reconResearch } from './recon'
import type { Game } from './game'
import { WHO } from './game'
import { baseResearch } from './hinterland'
import { nextFeeding } from './nextgen'
import { turnSols } from './longnight'
import { MOOR_KM } from './ocean'
import { condition, remember, shiftTrust } from './saga'
import type { BaseState } from './state'

export interface StudyState {
  /** The direction points go into now. */
  cur?: StudyId
  /** Points put into each so far. */
  pts: Partial<Record<StudyId, number>>
  done: StudyId[]
  /** Points waiting for a direction. */
  bank: number
  /** The AGI's proposals, best first, and when it made them (while there is no direction). */
  offer?: StudyId[]
  offerT?: number
  /** The proposals are waiting to be shown. */
  news?: boolean
}

export const OFFERS = 3
/** Without an answer the AGI picks by itself after this long. */
export const PICK_SOLS = 10
/** Points gathered before directions existed count for at most this much. */
export const BANK_MAX = 200
/** Labour and hands beyond this many people or robots add no more observations. */
const OBSERVERS = 20

/** Research points a sol, from teams in the field, the ark's labs and the outposts. */
export function researchRate(g: Game): number {
  let pts = g.caps().research
  for (const m of g.state.missions) if (m.kind === 'recon' && m.phase === 'surface') pts += reconResearch(g, m)
  for (const b of g.state.bases) pts += Math.min(b.adults, OBSERVERS) * 0.05 + Math.min(b.robots, OBSERVERS) * 0.01 + baseResearch(g, b)
  return pts
}

export const studied = (g: Game, id: StudyId): boolean => !!g.state.study?.done.includes(id) || g.state.agi?.study === id

/** What this world's own subject multiplies, once studied (1 = nothing). */
export function localGain(g: Game, gain: LocalGain): number {
  const l = LOCAL_STUDIES[g.state.planetId]
  return l?.gain === gain && studied(g, 'local') ? l.mul : 1
}

/** Every direction this world offers, in its own words. */
export function studyList(g: Game): StudyDef[] {
  const l = LOCAL_STUDIES[g.state.planetId]
  const all = l ? [...STUDIES, { id: 'local' as const, points: LOCAL_POINTS, name: l.name, icon: l.icon, effect: l.effect }] : STUDIES
  return all.map(d => ({
    ...d, name: g.loc(d.name),
    // A sealed ocean gives knowledge, not seawater.
    effect: g.loc(d.id === 'local' && l?.gain === 'ocean' && g.state.ocean?.choice === 'protect' ? '不動用海水，只從封存的樣本了解海洋裡的訊號' : d.id === 'weather' && g.terrain.ocean ? `${d.effect}，巨浪預警的期間也縮短一半` : d.effect),
  }))
}

export const studyDef = (g: Game, id: StudyId): StudyDef => studyList(g).find(d => d.id === id)!

const has = (g: Game, test: (d: ReturnType<Game['buildingDef']>) => boolean) =>
  g.state.bases.some(b => b.buildings.some(x => x.done && test(g.buildingDef(x.def))))

/** Is there anything here for it to improve yet? */
export function studyOpen(g: Game, id: StudyId): boolean {
  if (id === 'fab') return has(g, d => d.id === 'cleanroom')
  if (id !== 'local') return true
  switch (LOCAL_STUDIES[g.state.planetId]?.gain) {
    case 'ice': return has(g, d => d.scalesWith === 'ice')
    case 'ocean': return !!g.state.ocean?.choice
    case 'chem': return has(g, d => d.id === 'chem')
    case 'hold': return g.state.bases.some(b => b.adults > 0 && (g.tile(b.col, b.row).shallowKm ?? 0) > MOOR_KM)
    case 'wind': return has(g, d => d.id === 'wind')
    case 'life': return g.state.bases.some(b => b.adults > 0 && g.state.t - b.founded >= turnSols(g) * g.solSeconds)
    case 'liftoff': return has(g, d => !!d.launch) && !g.state.liftoff
    default: return false
  }
}

/** Sols until the first of water or oxygen runs out somewhere people live. */
function driest(g: Game): { b: BaseState; sols: number } | undefined {
  let out: { b: BaseState; sols: number } | undefined
  for (const b of g.state.bases) {
    if (b.adults < 1) continue
    for (const k of ['water', 'oxygen'] as const) {
      const net = b.rates.net[k]
      if (net < 0 && (!out || b.stock[k] / -net < out.sols)) out = { b, sols: b.stock[k] / -net }
    }
  }
  return out
}

/** How much the AGI would like a direction now, and what it says about it. */
export function studyCase(g: Game, id: StudyId): { want: number; why: string } {
  const s = g.state
  switch (id) {
    case 'weather': {
      const hit = s.bases.find(b => b.rates.inStorm)
      const out = s.missions.filter(m => m.kind === 'recon').length
      if (hit) return { want: 3, why: `「${hit.name}」正在風暴中。早幾天知道天氣，就能先安排好運輸。` }
      return out ? { want: 2, why: '有偵查隊在外面，天氣看得越遠，行程越好安排。' } : { want: 1, why: '登陸艇和外勤都看天氣，預報越遠越好安排。' }
    }
    case 'health': {
      const b = [...s.bases].filter(x => x.adults > 0).sort((a, c) => c.dose - a.dose)[0]
      if (b && b.dose > 200) return { want: 4, why: `「${b.name}」的累積劑量已經偏高，居民撐得越久越危險。` }
      return { want: 1.2, why: '劑量會一年一年累積，越早研究，受惠的人越多。' }
    }
    case 'wear': {
      const down = s.bases.reduce((a, b) => a + b.buildings.filter(x => x.broken).length, 0)
      if (down) return { want: 2.5 + Math.min(1, down / 4), why: `現在有 ${down} 座設施故障。少壞一點，就少用一點零件。` }
      if (!s.ship.landed && condition(g) < 0.85) return { want: 2.6, why: `方舟的船況剩 ${Math.round(condition(g) * 100)}%，我想讓它老得慢一點。` }
      return { want: 1.4, why: '設施越多，故障和零件的開銷就越大。' }
    }
    case 'loop': {
      const d = driest(g)
      if (d && d.sols < 120) return { want: 5, why: `「${d.b.name}」的水或氧氣正在減少，約 ${Math.round(d.sols)} sol 後用完。` }
      return { want: 1.6, why: '每個人用得少一點，同樣的設備就能養活更多人。' }
    }
    case 'fab': return s.yard && !s.yard.complete
      ? { want: 3.5, why: '第二艘方舟需要很多精密電子模組，產量會決定它多快完工。' }
      : { want: 1.8, why: '無塵電子廠已經開工，產量還有提高的空間。' }
    case 'local': return { want: 2.2, why: g.loc(LOCAL_STUDIES[s.planetId]?.why ?? '') }
  }
}

/** Directions not finished that make sense now, the AGI's favourite first. */
export function ranked(g: Game): StudyId[] {
  return studyList(g).map(d => d.id).filter(id => !studied(g, id) && studyOpen(g, id))
    .map((id, i) => ({ id, i, want: studyCase(g, id).want }))
    .sort((a, b) => b.want - a.want || a.i - b.i).map(x => x.id)
}

/** What the player can choose from: the standing proposals, or, with work under way, that, anything half done and fresh ideas. */
export function choices(g: Game): StudyId[] {
  const st = g.state.study
  if (!st) return []
  if (!st.cur) return st.offer ?? []
  const begun = STUDIES.map(d => d.id).concat('local').filter(id => id !== st.cur && !st.done.includes(id) && (st.pts[id] ?? 0) > 0)
  const out = [st.cur, ...begun]
  for (const id of ranked(g)) if (out.length <= OFFERS && !out.includes(id)) out.push(id)
  return out
}

/** Sols until a direction is finished at today's rate (Infinity = nothing coming in). */
export function studySols(g: Game, id: StudyId): number {
  const st = g.state.study
  const left = studyDef(g, id).points - (st?.pts[id] ?? 0) - (st?.bank ?? 0)
  const rate = researchRate(g)
  return left <= 0 ? 0 : rate > 0 ? left / rate : Infinity
}

/** Put every new point into this from now on. */
export function chooseStudy(g: Game, id: StudyId): boolean {
  const st = g.state.study
  if (!st || !choices(g).includes(id)) return false
  start(g, id)
  return true
}

function start(g: Game, id: StudyId): void {
  const st = g.state.study!
  st.cur = id
  st.offer = st.offerT = st.news = undefined
  feed(g, 0)
}

/** New points, and any that were waiting, go into the current direction. */
function feed(g: Game, pts: number): void {
  const st = g.state.study!
  if (!st.cur) { st.bank += pts; return }
  const id = st.cur
  const def = studyDef(g, id)
  const sum = (st.pts[id] ?? 0) + st.bank + pts
  st.bank = Math.max(0, sum - def.points)
  st.pts[id] = Math.min(def.points, sum)
  if (sum < def.points) return
  st.done.push(id)
  st.cur = undefined
  finish(g, id, def)
}

const post = (g: Game) => (g.state.ship.landed ? `b:${g.state.ship.landed.baseId}` : 'ship')

function finish(g: Game, id: StudyId, def: StudyDef): void {
  g.log('good', `研究完成：${def.name}（${def.effect}）。`, { to: post(g), who: WHO.agi, say: `「${def.name}」研究完成了。${def.effect}。` })
  const o = g.state.ocean
  if (id !== 'local' || LOCAL_STUDIES[g.state.planetId]?.gain !== 'ocean' || !o) return
  // What the signal in the seawater was: careful hands learn more, and people remember which it was.
  const kept = o.choice === 'protect'
  const text = o.choice === 'exploit' ? '海水裡的有機膜確實來自微生物，但提取廠的樣本已經混雜，看不清它們原本怎麼生活' : '海水裡的有機膜確實來自微生物，靠熱泉的化學能生活，和地球生命沒有關係'
  g.log('good', `${g.planet.name}的海洋裡有生命：${text}。`, { to: post(g), who: WHO.agi, say: `指揮官，可以確定了。${text}。` })
  for (const b of g.state.bases) {
    if (b.adults < 1) continue
    shiftTrust(g, b, kept ? 6 : o.choice === 'study' ? 3 : -3, kept ? '我們保護了這片海' : '海洋裡有生命')
    remember(g, b, kept ? 6 : o.choice === 'study' ? 3 : -4, kept ? '後來證實海裡真的有生命，而方舟早就決定保護它們' : '後來證實海裡真的有生命', [])
  }
}

function propose(g: Game): void {
  const st = g.state.study!
  const offer = ranked(g).slice(0, OFFERS)
  if (!offer.length) return
  st.offer = offer
  st.offerT = g.state.t
  st.news = true
  g.interrupted = true
}

/** Once a step, with the points it brought. `basics`: every basic topic is worked out. */
export function stepStudy(g: Game, pts: number, basics: boolean): void {
  const s = g.state
  if (!s.study) {
    // One introduction at a time (sim/unlock.ts).
    if (!basics || !s.bases.length || s.featureNews || s.budget?.news || s.t < (s.featureT ?? 0)) return
    s.study = { pts: {}, done: s.agi?.study ? [s.agi.study] : [], bank: Math.min(BANK_MAX, Math.max(0, s.research - 100)) }
    s.featureT = s.t + g.solSeconds
    pts = 0
  }
  const st = s.study
  feed(g, pts)
  // While the points go into the next generation, no new proposals.
  if (st.cur || nextFeeding(g)) return
  // With nothing left to study, points wait, up to a limit.
  if (!st.offer) { st.bank = Math.min(BANK_MAX, st.bank); propose(g); return }
  if (s.t - (st.offerT ?? s.t) < PICK_SOLS * g.solSeconds) return
  const id = st.offer.find(x => studyOpen(g, x)) ?? st.offer[0]
  start(g, id)
  g.log('info', `${AGI_NAME}開始研究「${studyDef(g, id).name}」。`, { to: post(g), who: WHO.agi, say: `我先從「${studyDef(g, id).name}」開始研究。想換方向，隨時告訴我。` })
}
