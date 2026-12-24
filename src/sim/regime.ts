/**
 * How an outpost runs its own economy. Everyone starts on mission rations, the
 * way a polar station or a submarine does. Once an outpost has enough people
 * and stores, private swaps of rations and work hours grow into something more
 * settled, and the outpost asks to run things that way (the 'reform' event):
 *  - commune: a hard place, or people close to the command, keep sharing;
 *  - wage: plenty in store and work worth paying for: credits, and life goods to spend them on;
 *  - market: a self-ruled outpost trades with the others instead of giving.
 * Which one is not random: it follows from where the outpost stands and what
 * the commander did (see regimeLean). Air, water, basic food and a bed are
 * guaranteed everywhere; credits only ever buy life goods.
 */
import type { Game } from './game'
import { PERSON } from './game'
import type { BaseState, Stock } from './state'
import type { PolicyEffects } from './policy'
import { baseSpecialty, routeCut } from './network'
import { shiftTrust, trustOf } from './saga'

export type RegimeId = 'ration' | 'commune' | 'wage' | 'market'

export interface RegimeDef {
  id: RegimeId
  name: string
  /** One line: how things are handed out. */
  desc: string
  pro: string
  con: string
  /** People spend credits on life goods here. */
  paid?: boolean
  /** Life-support and materials it keeps before giving any away (1 = the usual). */
  keep: number
}

export const REGIMES: Record<RegimeId, RegimeDef> = {
  ration: {
    id: 'ration', name: '任務配給', keep: 1,
    desc: '吃住和工作都由任務安排，像南極站一樣。', pro: '完全聽從調度', con: '沒有額外的幹勁',
  },
  commune: {
    id: 'commune', name: '共同配給', keep: 1,
    desc: '大家自己商量怎麼分，有難一起扛。', pro: '衝突少四成、危機中意外 −30%，信任慢慢上升，盈餘照常支援別人', con: '建造 −3%',
  },
  wage: {
    id: 'wage', name: '薪資制', keep: 1.5, paid: true,
    desc: '基本生活有保障，工作領點數，點數可以買生活物資。', pro: '生活物資充足時，建造和產量最多 +12%', con: '缺生活物資時幹勁和信任下滑；會多留庫存，盈餘給得比較少',
  },
  market: {
    id: 'market', name: '自治交易', keep: 1.5, paid: true,
    desc: '自己定規則，盈餘用交易的方式給出去。', pro: '生活物資充足時，建造和產量最多 +15%', con: '對方要用生活物資付帳，否則建材只給一半（維生物資不收費）',
  },
}

/** Life goods one adult buys, t per sol: clothes, better food, tools and games. */
export const GOODS_PER_ADULT = 0.0004
/** Goods paid per tonne of materials bought from a trading outpost. */
export const TRADE_PRICE = 0.02
/** People it takes before the way things are shared out becomes a question. */
export const REFORM = { adults: 40, communeAdults: 12, sols: 40, foodSols: 60 }
/** Sols for private swaps to grow into a proposal once the conditions hold. */
const DRIFT_SOLS = 25

export function regimeOf(b: BaseState): RegimeDef {
  return REGIMES[b.regime ?? 'ration']
}

export function goodsDemand(b: BaseState): number {
  return regimeOf(b).paid ? b.adults * GOODS_PER_ADULT : 0
}

/** What credits are worth here, 0–1.1. */
export function buyPower(b: BaseState): number {
  return b.buyPower ?? 0.6
}

export function buyWord(b: BaseState): { word: string; cls: string } {
  const p = buyPower(b)
  return p >= 0.9 ? { word: '寬裕', cls: 'good' } : p >= 0.5 ? { word: '普通', cls: '' } : { word: '吃緊', cls: 'bad' }
}

/** What the outpost's own rules add to the colony's policies. */
export function regimeFx(b: BaseState): Partial<PolicyEffects> {
  const p = buyPower(b)
  switch (b.regime) {
    case 'commune': return { labor: 0.97, trust: 5, accidents: 0.7, events: { dispute: 0.6 } }
    case 'wage': return { labor: 0.92 + 0.2 * Math.min(1, p), output: 0.94 + 0.18 * Math.min(1, p), trust: (p - 0.6) * 20 - (b.levy ? 5 : 0), events: { dispute: p < 0.5 ? 1.6 : 1 } }
    case 'market': return { labor: 0.95 + 0.2 * Math.min(1, p), output: 0.97 + 0.18 * Math.min(1, p), trust: (p - 0.6) * 14 - (b.levy ? 5 : 0), events: { dispute: p < 0.5 ? 1.4 : 1 } }
    default: return {}
  }
}

// ── Where an outpost is heading ───────────────────────────────────────────────

/** Sols the food on hand would last everyone, with nothing grown. */
export function foodSols(g: Game, b: BaseState): number {
  const pop = g.basePopulation(b)
  return pop > 0 ? b.stock.food / (pop * PERSON.food) : Infinity
}

export interface Lean { id: RegimeId; reasons: string[] }

/** The way of sharing this outpost is leaning toward, and why. */
export function regimeLean(g: Game, b: BaseState): Lean {
  if (b.charter) return { id: 'market', reasons: ['已經自治，想用交易的方式和別人往來'] }
  const sp = baseSpecialty(g, b).id
  const wage: string[] = [], share: string[] = []
  let w = 0, c = 0
  if (sp === 'mining' || sp === 'coast' || sp === 'river') { w += 2; wage.push('這裡的產出是別人都要的') }
  if (sp === 'ice' || sp === 'highland' || sp === 'dusk') { c += 2; share.push('這裡的人習慣為整個殖民地服務') }
  const food = foodSols(g, b)
  if (food > 120) { w += 2; wage.push('糧食存得夠多，大家想要更好的生活') }
  else if (food < 75) { c += 2; share.push('存糧不多，分著用比較安心') }
  if (b.adults < REFORM.adults) { c += 3; share.push('人不多，彼此都認識') }
  if (b.adults >= 80) { w += 1; wage.push('人多了，彼此不再都認識') }
  if (g.tile(b.col, b.row).radiation > 0.8) { c += 1; share.push('環境嚴苛，少不了彼此照應') }
  if ((g.state.crisisLog?.length ?? 0) > 0 && b.founded < (g.state.crisisLog![0].start)) { c += 1; share.push('一起撐過行星危機') }
  if (trustOf(b) >= 75) { c += 1; share.push('信任指揮部的安排') }
  else if (trustOf(b) < 50) { w += 1; wage.push('不想再什麼都等指揮部分配') }
  // An outpost that already shares needs a good reason to start counting.
  if (b.regime === 'commune') w -= 1
  return c > w || (c === w && b.regime === 'commune') ? { id: 'commune', reasons: share } : { id: 'wage', reasons: wage.length ? wage : ['人和物資都夠了'] }
}

export interface ReformStep { label: string; ok: boolean; prog: string }

/** What still stands between this outpost and new rules ([] = nothing to change). */
export function reformSteps(g: Game, b: BaseState): ReformStep[] {
  const to = regimeLean(g, b).id
  if (!canTurn(b, to)) return []
  const need = to === 'commune' ? REFORM.communeAdults : REFORM.adults
  const age = (g.state.t - b.founded) / g.solSeconds
  const food = foodSols(g, b)
  return [
    { label: '成年居民', ok: b.adults >= need, prog: `${b.adults} / ${need}` },
    { label: '成立時間', ok: age >= REFORM.sols, prog: `${Math.floor(Math.min(age, REFORM.sols))} / ${REFORM.sols} sol` },
    { label: '存糧', ok: food >= REFORM.foodSols, prog: `${Math.floor(Math.min(999, food))} / ${REFORM.foodSols} sol` },
  ]
}

/** Rations turn into anything, a grown commune may start paying wages, and a charter ends in trade. */
function canTurn(b: BaseState, to: RegimeId): boolean {
  const now = b.regime ?? 'ration'
  return now !== to && (now === 'ration' || to === 'market' || (now === 'commune' && to === 'wage'))
}

/** Take up new rules. `levy`: they agreed to go on supporting the others on the old terms. */
export function setRegime(g: Game, b: BaseState, id: RegimeId, levy = false): void {
  const was = regimeOf(b)
  b.regime = id === 'ration' ? undefined : id
  b.levy = levy || undefined
  b.drift = undefined
  if (REGIMES[id].paid && !was.paid) {
    b.goods = (b.goods ?? 0) + 0.5 // what people have been making on the side
    b.buyPower = 0.6
  }
  g.log('info', `「${b.name}」改行${REGIMES[id].name}${levy ? '，並承諾照舊支援其他哨站' : ''}。`)
}

/** Goods made per sol at this outpost (last step's figure, for the panel). */
export function goodsMade(b: BaseState): number {
  return b.goodsRate ?? 0
}

/** Making life goods by hand from materials set aside for it, t per sol. */
const CRAFT_RATE = 0.15

function stepGoods(b: BaseState, dtSols: number): void {
  if (b.craft) {
    const n = Math.min(b.craft, CRAFT_RATE * dtSols, b.stock.polymers * 1.5, b.stock.metals * 3)
    b.stock.polymers -= n / 1.5
    b.stock.metals -= n / 3
    b.goods = (b.goods ?? 0) + n
    b.craft = b.craft - n > 1e-6 ? b.craft - n : undefined
  }
  const demand = goodsDemand(b)
  if (!demand) return
  const want = demand * dtSols
  const got = Math.min(want, b.goods ?? 0)
  b.goods = (b.goods ?? 0) - got
  // Credits are worth what there is to buy; a comfortable store lifts it a little above par.
  const stocked = b.goods > demand * 30
  const target = want > 0 ? got / want * (stocked ? 1.1 : 1) : 1
  b.buyPower = buyPower(b) + (target - buyPower(b)) * Math.min(1, dtSols / 12)
}

/** Trucks carry spare life goods to outposts where credits buy too little. */
function shareGoods(g: Game, dtSols: number): void {
  const s = g.state
  for (const r of s.routes ?? []) {
    if (!r.done || r.auto === false || routeCut(g, r)) continue
    const a = s.bases.find(b => b.id === r.a), b = s.bases.find(x => x.id === r.b)
    if (!a || !b) continue
    for (const [from, to] of [[a, b], [b, a]]) {
      const spare = (from.goods ?? 0) - goodsDemand(from) * 40, lack = goodsDemand(to) * 20 - (to.goods ?? 0)
      const n = Math.min(spare, lack, 0.5 * dtSols)
      if (n <= 1e-9) continue
      from.goods = (from.goods ?? 0) - n
      to.goods = (to.goods ?? 0) + n
    }
  }
}

/** Private swaps grow while the conditions hold. The proposal itself comes with the outpost's next report. */
function stepDrift(g: Game, b: BaseState, dtSols: number): void {
  const steps = reformSteps(g, b)
  if (!steps.length || b.ark && b.adults < REFORM.adults) { b.drift = undefined; return }
  const ok = steps.every(x => x.ok) && g.state.crisis?.phase !== 'on'
  const before = b.drift ?? 0
  b.drift = ok ? Math.min(1, before + dtSols / DRIFT_SOLS) : before
  if (before < 0.5 && b.drift >= 0.5 && !b.charter) {
    g.log('info', `「${b.name}」有人開始私下交換配給和工時。`, { to: `b:${b.id}`, say: '最近有人用甜點配給換別人的夜班。不算違規，但越來越多人這樣做了。' })
  }
}

export function reformDue(g: Game, b: BaseState): boolean {
  return (b.drift ?? 0) >= 1 && canTurn(b, regimeLean(g, b).id) && g.state.crisis?.phase !== 'on'
}

export function stepRegimes(g: Game, dtSols: number): void {
  if (dtSols <= 0) return
  for (const b of g.state.bases) {
    stepGoods(b, dtSols)
    stepDrift(g, b, dtSols)
  }
  shareGoods(g, dtSols)
}

/**
 * Terms of trade on a road: how much of `x` tonnes the giver lets go, and the
 * goods the taker hands over. Air, water and food are never charged for.
 */
export function tradeTerms(from: BaseState, to: BaseState, k: keyof Stock, x: number): { x: number; pay: number } {
  if (from.regime !== 'market' || from.levy || k === 'food' || k === 'water' || k === 'oxygen') return { x, pay: 0 }
  const paid = Math.min(x, (to.goods ?? 0) / TRADE_PRICE)
  return { x: paid + (x - paid) * 0.5, pay: paid * TRADE_PRICE }
}

export function refuseReform(g: Game, b: BaseState): void {
  b.drift = -2 // about 75 sols before it comes up again
  shiftTrust(g, b, -10, '改制的提議被拒絕')
}
