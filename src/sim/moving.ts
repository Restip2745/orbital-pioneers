/**
 * People move to where life is better. Once credits buy things somewhere, the
 * outposts are no longer all the same, and those joined by an open road can be
 * compared. While a neighbour is clearly better off and has beds free, more
 * and more people here want to go; in the end a group asks the commander (the
 * 'moveout' event). Nobody leaves without an answer.
 */
import type { Game } from './game'
import type { BaseState } from './state'
import { routeBetween } from './network'
import { buyPower, foodSols, regimeOf } from './regime'
import { trustOf } from './saga'

/** How much better life must be elsewhere before anyone thinks of moving. */
export const MOVE_GAP = 12
/** Adults an outpost needs before people can be spared. */
export const MOVE_ADULTS = 12
/** Sols for the wish to grow into a request, at a gap of 20. */
const PULL_SOLS = 25

export interface Living { score: number; good: string[]; bad: string[] }

/** What life is like here, around 0 for a plain outpost on rations, and what makes it so. */
export function living(g: Game, b: BaseState): Living {
  const good: string[] = [], bad: string[] = []
  let score = 0
  if (regimeOf(b).paid) {
    const p = buyPower(b)
    score += 6 + (p - 0.6) * 40
    if (p >= 0.9) good.push('點數買得到想要的東西')
    else if (p < 0.5) bad.push('有點數卻買不到東西')
  } else if (b.regime === 'commune') score += 4
  const crowd = g.crowding(b)
  score -= Math.min(30, crowd * 60)
  if (crowd > 0.05) bad.push('住得太擠')
  const trust = trustOf(b)
  score += (trust - 60) * 0.25
  if (trust < 45) bad.push('對指揮部失望')
  if (foodSols(g, b) < 45) { score -= 15; bad.push('存糧不多') }
  return { score, good, bad }
}

export interface Pull { to: BaseState; gap: number; beds: number; why: string[] }

/** The neighbour people here would rather live in, or null. */
export function movePull(g: Game, b: BaseState): Pull | null {
  if (b.adults < MOVE_ADULTS || g.state.crisis?.phase === 'on') return null
  const here = living(g, b)
  let best: Pull | null = null
  for (const to of g.state.bases) {
    // Before anyone is paid, every outpost offers the same.
    if (to === b || !(regimeOf(to).paid || regimeOf(b).paid)) continue
    if (!routeBetween(g, b.id, to.id)?.done || foodSols(g, to) < 45) continue
    const onTheWay = (g.state.convoys ?? []).reduce((a, c) => a + (c.to === to.id ? c.adults : 0), 0)
    const beds = Math.floor(to.rates.housing - g.basePopulation(to) - onTheWay)
    if (beds < 2) continue
    const there = living(g, to)
    const gap = there.score - here.score
    if (gap < MOVE_GAP || (best && best.gap >= gap)) continue
    best = { to, gap, beds, why: [...there.good.map(x => `「${to.name}」${x}`), ...here.bad.map(x => `這裡${x}`)].slice(0, 2) }
    if (!best.why.length) best.why = [`「${to.name}」的日子比較好過`]
  }
  return best
}

/** How many want to go: about a tenth, never so many that the outpost can't run. */
export function moverCount(b: BaseState, p: Pull): number {
  return Math.max(2, Math.min(8, p.beds, Math.round(b.adults * 0.1)))
}

export function stepMoving(g: Game, dtSols: number): void {
  if (dtSols <= 0) return
  for (const b of g.state.bases) {
    const p = movePull(g, b)
    const now = b.pull ?? 0
    // An answered request has to wear off first (below zero), and a wish fades once life evens out.
    if (p) b.pull = Math.min(1, now + dtSols / PULL_SOLS * Math.min(2, p.gap / 20))
    else if (now > 0) b.pull = Math.max(0, now - dtSols / PULL_SOLS)
    else if (now < 0) b.pull = Math.min(0, now + dtSols / PULL_SOLS)
    if (!b.pull) b.pull = undefined
  }
}

export function moveDue(g: Game, b: BaseState): boolean {
  return (b.pull ?? 0) >= 1 && !!movePull(g, b)
}
