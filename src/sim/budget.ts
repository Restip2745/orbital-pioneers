/**
 * The commander's budget. Every 30 sols the ark's lander fuel above its safety
 * line is shared out in twentieths: so much for each outpost, the great project
 * (the second ark), and a safety reserve. Inside its share an outpost's requests
 * are flown without asking; past it, the request comes to the commander.
 *
 * The same shares set who is served first on the roads (so they still matter
 * once the ark has landed), how fast outposts send material up to the shipyard,
 * and how many sols of life support outposts keep before giving any away.
 */
import { yardBusy } from './shipyard'
import type { Game } from './game'
import { nightRoom } from './longnight'
import type { BaseState, SupplyRequest } from './state'

export const POINTS = 20
export const PERIOD_SOLS = 30
/** Shares at which the shipyard and the reserve work the way they did before there was a budget. */
export const PROJECT_FULL = 6
export const RESERVE_NORMAL = 6
/** Share of the fuel above the safety line that one period may use. */
const POOL_SHARE = 0.35
const LEAN_SHARE = 0.15
/** An automatic delivery that can't leave for this long goes to the commander after all. */
const WAIT_SOLS = 6

export interface BudgetState {
  /** Period number (1 = the first). */
  n: number
  start: number
  /** Lander fuel shared out this period, t. */
  pool: number
  /** Twentieths: 'reserve', 'project' or an outpost's id. */
  shares: Record<string, number>
  /** Fuel used this period, by outpost id, t. */
  spent: Record<string, number>
  /** Outposts whose requests went past their share this period. */
  over: number[]
  /** Deliveries flown from the budget this period. */
  flown: number
  /** What last period came to. */
  last?: { pool: number; spent: Record<string, number>; flown: number; over: number[] }
  /** Period in which the commander was last asked to look at it. */
  asked?: number
  /** A budget dialog waiting to be shown. */
  news?: 'first' | 'period'
}

export function hasProject(g: Game): boolean {
  return !!g.state.yard && yardBusy(g.state.yard)
}

/** Everyone the budget is shared between, in display order. */
export function recipients(g: Game): string[] {
  return [...g.state.bases.map(b => String(b.id)), ...(hasProject(g) ? ['project'] : []), 'reserve']
}

export function shareOf(g: Game, id: string): number {
  return g.state.budget?.shares[id] ?? 0
}

export function defaultShares(g: Game): Record<string, number> {
  const out: Record<string, number> = { reserve: RESERVE_NORMAL }
  if (hasProject(g)) out.project = PROJECT_FULL
  const left = POINTS - RESERVE_NORMAL - (out.project ?? 0)
  const bs = g.state.bases
  bs.forEach((b, i) => { out[b.id] = Math.floor(left / bs.length) + (i < left % bs.length ? 1 : 0) })
  return out
}

/** Keep the shares adding up to 20 as outposts and projects come and go. */
function tidy(g: Game): boolean {
  const bu = g.state.budget!
  const ids = recipients(g)
  let changed = false
  for (const id of Object.keys(bu.shares)) if (!ids.includes(id)) { bu.shares.reserve = (bu.shares.reserve ?? 0) + bu.shares[id]; delete bu.shares[id]; changed = true }
  for (const id of ids) {
    if (bu.shares[id] !== undefined) continue
    bu.shares[id] = 0
    // A newcomer gets a start from whoever has most.
    const want = id === 'project' ? PROJECT_FULL : 2
    for (let i = 0; i < want; i++) {
      const top = ids.filter(x => x !== id).sort((a, b) => (bu.shares[b] ?? 0) - (bu.shares[a] ?? 0))[0]
      if (!top || bu.shares[top] <= 1) break
      bu.shares[top]--
      bu.shares[id]++
    }
    changed = true
  }
  return changed
}

/** Give a recipient one share more or less; the reserve takes the other side (or, for the reserve, the largest share). */
export function moveShare(g: Game, id: string, dir: 1 | -1): string {
  const bu = g.state.budget
  if (!bu || bu.shares[id] === undefined) return '還沒有開始分配運力。'
  const others = Object.keys(bu.shares).filter(x => x !== id).sort((a, b) => bu.shares[b] - bu.shares[a])
  const other = id !== 'reserve' ? 'reserve' : others[0]
  if (!other) return '沒有其他對象可以調整。'
  const from = dir > 0 ? other : id, to = dir > 0 ? id : other
  if (bu.shares[from] < 1) return from === 'reserve' ? '安全儲備已經用完，先調低其他項目。' : '已經是 0 了。'
  bu.shares[from]--
  bu.shares[to]++
  return ''
}

function poolNow(g: Game): number {
  const s = g.state
  if (s.ship.landed || !s.bases.length) return 0
  const { early, last } = g.arkFuelLines()
  const fuel = s.ship.stock.methalox
  // Under the first warning line there is still a little to share out, down to the last two trips.
  return Math.max(0, (fuel - early) * POOL_SHARE, (fuel - last) * LEAN_SHARE)
}

/** Lander fuel an outpost may use this period, t. */
export function quota(g: Game, baseId: number): number {
  return (g.state.budget?.pool ?? 0) * shareOf(g, String(baseId)) / POINTS
}

export function leftOf(g: Game, baseId: number): number {
  return quota(g, baseId) - (g.state.budget?.spent[baseId] ?? 0)
}

/** Every supply flight counts, whoever ordered it. */
export function charge(g: Game, baseId: number, fuel: number): void {
  const bu = g.state.budget
  if (bu) bu.spent[baseId] = (bu.spent[baseId] ?? 0) + fuel
}

export function periodLeft(g: Game): number {
  const bu = g.state.budget
  return bu ? Math.max(0, PERIOD_SOLS - (g.state.t - bu.start) / g.solSeconds) : 0
}

/** What it takes before there is enough going on to budget for. */
export function budgetDue(g: Game): boolean {
  const s = g.state
  return s.bases.length >= 2 || (s.bases.length > 0 && g.groundPopulation() >= 40)
}

function fuelFor(g: Game, b: BaseState, r: SupplyRequest): number {
  return g.landerEstimate(b.col, b.row, g.payloadMass(g.suggestTransport(b, r.kind, r.forBuildings))).total
}

/** Can this request go out on the outpost's own budget? (A fuel run pays for itself; life support may dip into the reserve.) */
export function covered(g: Game, b: BaseState, r: SupplyRequest): boolean {
  const bu = g.state.budget
  if (!bu || g.state.ship.landed || shareOf(g, String(b.id)) < 1) return false
  if (r.kind === 'fuel') return true
  // Nobody is woken into an outpost that can't keep them warm; that is for the commander to judge.
  if (r.kind === 'people' && (b.rates.powerMean ?? b.rates.powerGen) - b.rates.powerUse < g.tier.lander.passengers * g.personKwAt(b)) return false
  if (r.kind === 'people' && nightRoom(g, b) < g.tier.lander.passengers / 2) return false
  const extra = r.kind === 'life' ? bu.pool * shareOf(g, 'reserve') / POINTS : 0
  return fuelFor(g, b, r) <= leftOf(g, b.id) + extra
}

/** Put a new request on the outpost's budget if it fits; otherwise note that it went past it. Returns true if nobody needs to be asked. */
export function takeOn(g: Game, b: BaseState, r: SupplyRequest): boolean {
  const bu = g.state.budget
  if (!bu) return false
  if (covered(g, b, r)) { r.auto = true; return true }
  if (!bu.over.includes(b.id)) bu.over.push(b.id)
  return false
}

/** Fly what the budget covers, as landers come free. */
function dispatch(g: Game): void {
  const s = g.state
  const bu = s.budget!
  for (const r of g.requestQueue()) {
    if (!r.auto) continue
    const b = s.bases.find(x => x.id === r.baseId)
    if (!b) { s.requests = s.requests!.filter(x => x !== r); continue }
    if (!covered(g, b, r)) { release(g, r); if (!bu.over.includes(b.id)) bu.over.push(b.id); continue }
    if (g.landersFree() > 0) {
      const ok = r.kind === 'fuel' ? g.fuelRun(b.id).ok : g.transport(b.id, g.suggestTransport(b, r.kind, r.forBuildings)).ok
      if (ok) {
        bu.flown++
        g.log('info', `「${b.name}」的請求「${r.title}」在本期運力份額內，已經出發。`)
        g.resolveRequest(r.id, 'sent')
        continue
      }
    }
    if (s.t - r.t > WAIT_SOLS * g.solSeconds) release(g, r)
  }
}

/** Hand an automatic delivery back to the commander. */
export function release(g: Game, r: SupplyRequest): void {
  r.auto = undefined
  if (g.state.requestPopups !== false || r.kind === 'life') g.interrupted = true
  g.onEvent('request', r)
}

function open(g: Game): void {
  const bu = g.state.budget!
  bu.start = g.state.t
  bu.pool = poolNow(g)
  bu.spent = {}
  bu.over = []
  bu.flown = 0
}

export function stepBudget(g: Game): void {
  const s = g.state
  if (!s.budget) {
    if (!budgetDue(g)) return
    s.budget = { n: 1, start: s.t, pool: 0, shares: defaultShares(g), spent: {}, over: [], flown: 0, news: 'first', asked: 1 }
    open(g)
    g.log('info', '第一期運力分配開始：各哨站在自己的份額內，補給會自動出發。')
    g.interrupted = true
    return
  }
  const bu = s.budget
  const newcomer = tidy(g)
  if (s.t - bu.start >= PERIOD_SOLS * g.solSeconds) {
    bu.last = { pool: bu.pool, spent: bu.spent, flown: bu.flown, over: bu.over }
    // Someone ran out while there was fuel to move around: worth a look, but not every month.
    const ask = bu.over.length > 0 && bu.n - (bu.asked ?? 0) >= 3
    bu.n++
    open(g)
    g.log('info', `第 ${bu.n} 期運力分配開始${s.ship.landed ? '' : `：可用運力約 ${Math.round(bu.pool)} t 燃料`}。`)
    if (ask && bu.pool > 15) { bu.asked = bu.n; bu.news = 'period'; g.interrupted = true }
  } else if (newcomer && s.bases.length > 1 && !s.ship.landed) { bu.asked = bu.n; bu.news = 'period'; g.interrupted = true }
  dispatch(g)
}

// ── What else the shares decide ───────────────────────────────────────────────

/** Materials an outpost is topped up to on the roads, relative to an equal split. */
export function roadWeight(g: Game, b: BaseState): number {
  const bu = g.state.budget
  if (!bu) return 1
  const bs = g.state.bases
  const avg = bs.reduce((a, x) => a + shareOf(g, String(x.id)), 0) / Math.max(1, bs.length)
  if (avg <= 0) return 1
  return Math.max(0.5, Math.min(2, 0.5 + 0.5 * shareOf(g, String(b.id)) / avg))
}

/** Sols of life support an outpost keeps before giving any away (20 without a budget). */
export function lifeKeepSols(g: Game): number {
  return g.state.budget ? Math.max(5, 20 + (shareOf(g, 'reserve') - RESERVE_NORMAL) * 2.5) : 20
}

/** How much of their launch capacity outposts give the second ark. */
export function projectRate(g: Game): number {
  return g.state.budget && hasProject(g) ? Math.min(1, shareOf(g, 'project') / PROJECT_FULL) : 1
}

