/**
 * Could an outpost sit out a long storm? An estimate from its own stores and power plants, made
 * long before any storm is in sight: solar power drops for weeks, the works slow down with it, and
 * people go on eating and breathing. The ark's AGI warns; the commander decides.
 */
import { AGI_NAME } from '../data/agi'
import type { Forecast } from './forecast'
import type { Game } from './game'
import { STOCK_NAMES, WHO } from './game'
import type { BaseState } from './state'

/** Smaller outposts live from delivery to delivery anyway. */
export const RESERVE_POP = 12
/** Sols before the same outpost is mentioned again. */
const REMIND_SOLS = 150
const LIFE = ['oxygen', 'water', 'food'] as const
type Life = typeof LIFE[number]

export interface StormReserve {
  /** Length of a long storm here, sols. */
  sols: number
  /** Life-support power under the storm, kW. */
  power: { have: number; need: number; ok: boolean }
  /** What would run out before the storm ends, soonest first: after how many sols, and how much more to store, tonnes. */
  lack: { k: Life; lasts: number; short: number }[]
  ok: boolean
}

/** How long a long (not freak) storm lasts on this world, sols. 0 = no storms. */
export const longStorm = (g: Game): number => (g.planet.dustStormChance > 0 ? g.planet.storms?.sols?.[1] ?? 60 : 0)

/** Run something as if a storm lay over the whole world. */
export function underStorm<T>(g: Game, f: () => T): T {
  const was = g.stormPreview
  g.stormPreview = true
  try { return f() } finally { g.stormPreview = was }
}

/** Null where there is nothing to say: no storms, too few people, or a storm or crisis already here (they have their own advice). */
export function stormReserve(g: Game, b: BaseState): StormReserve | null {
  const sols = longStorm(g)
  if (!sols || g.state.crisis || b.rates.inStorm || g.basePopulation(b) < RESERVE_POP) return null
  const { rates: keep, goodsRate } = b
  const r = underStorm(g, () => { g.computeRates(b, 0); return b.rates })
  b.rates = keep
  b.goodsRate = goodsRate
  const lack = LIFE.flatMap(k => {
    const use = -r.net[k]
    return use > 1e-6 && b.stock[k] < use * sols ? [{ k, lasts: b.stock[k] / use, short: use * sols - b.stock[k] }] : []
  }).sort((x, y) => x.lasts - y.lasts)
  const need = r.lifePower ?? r.powerUse
  const power = { have: r.powerGen, need, ok: r.powerGen >= need }
  return { sols, power, lack, ok: power.ok && !lack.length }
}

const n = (v: number) => (v < 10 ? v.toFixed(1) : String(Math.round(v)))

/** What the AGI expects of a long storm here, or null if the outpost would come through. */
export function forecastReserve(g: Game, b: BaseState, r = stormReserve(g, b)): Forecast | null {
  if (!r || r.ok) return null
  const first = r.lack[0]
  const parts = [
    ...(r.power.ok ? [] : [`維生電力只剩 ${Math.round(r.power.have)} kW，需要 ${Math.round(r.power.need)} kW`]),
    ...(first ? [`${STOCK_NAMES[first.k]}大約第 ${Math.max(1, Math.round(first.lasts))} sol 就會用完`] : []),
  ]
  return {
    text: `這裡的沙塵暴最長會吹約 ${r.sols} sol。以「${b.name}」現在的存量和發電，${parts.join('，')}。`,
    sure: 'mid', why: '存量和用量算得準，但下一場沙塵暴何時來、會吹多久，我還不知道。',
  }
}

/** What to do about the stores, in words. */
export function storeMore(r: StormReserve): string {
  return r.lack.map(x => `${STOCK_NAMES[x.k]} ${n(x.short)} t`).join('、')
}

/** The AGI speaks up once per outpost, and again only after a long while or once the outpost has slipped back. */
export function stepReserve(g: Game): void {
  const s = g.state
  for (const b of s.bases) {
    if ((b.reserveCheckT ?? 0) > s.t) continue
    b.reserveCheckT = s.t + g.solSeconds
    const r = stormReserve(g, b)
    if (!r) continue
    if (r.ok) { delete b.reserveSaid; continue }
    if (b.reserveSaid !== undefined && s.t - b.reserveSaid < REMIND_SOLS * g.solSeconds) continue
    b.reserveSaid = s.t
    const f = forecastReserve(g, b, r)!
    const todo = [...(r.power.ok ? [] : ['加蓋發電設施']), ...(r.lack.length ? [`多存${storeMore(r)}`] : [])].join('，')
    g.log('warn', `${AGI_NAME}提醒：「${b.name}」還撐不過一場長沙塵暴，建議${todo}。`, {
      to: ['ship', `b:${b.id}`], who: WHO.agi, say: `現在天氣還好，但我想先提醒一件事。${f.text}我建議趁現在${todo}。`,
    })
  }
}
