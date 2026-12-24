import { describe, expect, it } from 'vitest'
import { Game } from '../src/sim/game'
import { resolveEvent } from '../src/sim/events'
import { POINTS, defaultShares, leftOf, lifeKeepSols, moveShare, quota, roadWeight, stepBudget } from '../src/sim/budget'
import { buyPower, foodSols, reformDue, regimeLean, setRegime, stepRegimes, tradeTerms } from '../src/sim/regime'
import { policyFx } from '../src/sim/policy'
import type { BaseState } from '../src/sim/state'
import { TILE_COLS, TILE_ROWS } from '../src/sim/terrain'

const rich = { metals: 200, polymers: 200, parts: 200, water: 200, food: 20, oxygen: 50, methalox: 100 }

function world(seed: string) {
  const g = new Game({ seed, missionId: 'hibernation', arrivalIncDeg: 30 })
  g.stopOnDecisions = false
  return g
}
function sites(g: Game, n: number) {
  const out: { col: number; row: number }[] = []
  for (let r = 10; r < TILE_ROWS - 10 && out.length < n; r += 3) for (let c = 0; c < TILE_COLS && out.length < n; c += 5) {
    const t = g.tile(c, r)
    if (!g.liquid(c, r) && !t.polarCap && t.slopeDeg < 5) out.push({ col: c, row: r })
  }
  return out
}
function colony(seed: string, adults: number[]): { g: Game; bs: BaseState[] } {
  const g = world(seed)
  const at = sites(g, adults.length)
  const bs = adults.map((n, i) => g.foundBase(at[i].col, at[i].row, `站${i + 1}`, n, 4, rich))
  return { g, bs }
}
const total = (g: Game) => Object.values(g.state.budget!.shares).reduce((a, v) => a + v, 0)

describe('budget', () => {
  it('starts once there is something to share out, and the shares always add up', () => {
    const { g, bs } = colony('EC1', [8])
    stepBudget(g)
    expect(g.state.budget).toBeUndefined()
    const s = sites(g, 3)
    g.foundBase(s[1].col, s[1].row, '第二站', 8, 2, rich)
    stepBudget(g)
    expect(g.state.budget!.news).toBe('first')
    expect(total(g)).toBe(POINTS)
    g.foundBase(s[2].col, s[2].row, '第三站', 8, 2, rich)
    stepBudget(g)
    expect(total(g)).toBe(POINTS)
    expect(g.state.budget!.shares[g.state.bases[2].id]).toBeGreaterThan(0)
    for (let i = 0; i < 40; i++) moveShare(g, String(bs[0].id), 1)
    expect(g.state.budget!.shares.reserve).toBe(0)
    expect(moveShare(g, String(bs[0].id), 1)).not.toBe('')
    expect(total(g)).toBe(POINTS)
  })

  it('charges supply flights to the outpost and flies what its share covers', () => {
    const { g, bs } = colony('EC2', [8, 8])
    stepBudget(g)
    const b = bs[0]
    expect(quota(g, b.id)).toBeGreaterThan(50)
    const before = leftOf(g, b.id)
    g.state.requests = [{ id: 9001, baseId: b.id, kind: 'robots', title: '運送機器人', why: '', forBuildings: [], t: g.state.t, auto: true }]
    stepBudget(g)
    expect(g.state.requests).toHaveLength(0)
    expect(g.state.missions.some(m => m.kind === 'transport' && m.baseId === b.id)).toBe(true)
    expect(leftOf(g, b.id)).toBeLessThan(before)
  })

  it('hands a request back when the share is used up', () => {
    const { g, bs } = colony('EC3', [8, 8])
    stepBudget(g)
    g.state.budget!.spent[bs[0].id] = 1e4
    g.state.requests = [{ id: 9001, baseId: bs[0].id, kind: 'robots', title: '運送機器人', why: '', forBuildings: [], t: g.state.t, auto: true }]
    stepBudget(g)
    expect(g.state.requests[0].auto).toBeUndefined()
    expect(g.state.budget!.over).toContain(bs[0].id)
    expect(g.state.missions).toHaveLength(0)
  })

  it('default shares leave the roads as they were', () => {
    const { g, bs } = colony('EC4', [8, 8])
    expect(lifeKeepSols(g)).toBe(20)
    stepBudget(g)
    g.state.budget!.shares = defaultShares(g)
    expect(lifeKeepSols(g)).toBe(20)
    expect(roadWeight(g, bs[0])).toBeCloseTo(1, 1)
  })
})

describe('ways of sharing', () => {
  const ready = (g: Game, b: BaseState) => {
    g.state.t += 45 * g.solSeconds
    b.stock.food = g.basePopulation(b) * 0.0006 * 200
    expect(foodSols(g, b)).toBeGreaterThan(150)
    b.trust = 45
  }

  it('a big, well-stocked outpost asks for wages, and only once ready', () => {
    const { g, bs } = colony('EC5', [90])
    const b = bs[0]
    stepRegimes(g, 30)
    expect(reformDue(g, b)).toBe(false)
    ready(g, b)
    expect(regimeLean(g, b).id).toBe('wage')
    stepRegimes(g, 30)
    expect(reformDue(g, b)).toBe(true)
    b.nextAutoT = 0
    for (let i = 0; i < 48 && !g.state.events?.some(e => e.defId === 'reform'); i++) { g.state.events = []; g.advance(3600) }
    const ev = g.state.events!.find(e => e.defId === 'reform')!
    expect(resolveEvent(g, ev.id, 0)).not.toBe('')
    expect(b.regime).toBe(ev.vars.to)
  })

  it('a small one keeps sharing, a self-ruled one trades', () => {
    const { g, bs } = colony('EC6', [16])
    ready(g, bs[0])
    bs[0].trust = 70
    expect(regimeLean(g, bs[0]).id).toBe('commune')
    bs[0].charter = true
    expect(regimeLean(g, bs[0]).id).toBe('market')
  })

  it('refusing costs trust and puts it off', () => {
    const { g, bs } = colony('EC7', [90])
    const b = bs[0]
    ready(g, b)
    g.state.events = [{ id: 7, defId: 'reform', baseId: b.id, t: 0, people: [], vars: { to: 'wage', why: '' } }]
    const trust = b.trust!
    resolveEvent(g, 7, 2)
    expect(b.regime).toBeUndefined()
    expect(b.trust!).toBeLessThan(trust)
    stepRegimes(g, 30)
    expect(reformDue(g, b)).toBe(false)
  })

  it('credits are worth what there is to buy', () => {
    const { g, bs } = colony('EC8', [90])
    const b = bs[0]
    setRegime(g, b, 'wage')
    b.goods = 0
    for (let i = 0; i < 60; i++) stepRegimes(g, 1)
    expect(buyPower(b)).toBeLessThan(0.1)
    const poor = policyFx(g, b).labor
    expect(poor).toBeLessThan(1)
    b.goods = 20
    for (let i = 0; i < 60; i++) stepRegimes(g, 1)
    expect(buyPower(b)).toBeGreaterThan(1)
    expect(policyFx(g, b).labor).toBeGreaterThan(1.1)
    // Nobody goes without food for lack of credits.
    expect(policyFx(g, b).food).toBe(1)
  })

  it('the ration policy only reaches outposts on rations', () => {
    const { g, bs } = colony('EC9', [20, 20])
    g.state.policies = { rations: 'tight' }
    setRegime(g, bs[1], 'wage')
    expect(policyFx(g, bs[0]).food).toBeLessThan(1)
    expect(policyFx(g, bs[1]).food).toBe(1)
  })

  it('trading outposts want paying for materials, never for life support', () => {
    const { bs } = colony('EC10', [20, 20])
    bs[0].regime = 'market'
    expect(tradeTerms(bs[0], bs[1], 'metals', 2)).toEqual({ x: 1, pay: 0 })
    bs[1].goods = 1
    expect(tradeTerms(bs[0], bs[1], 'metals', 2)).toEqual({ x: 2, pay: 0.04 })
    expect(tradeTerms(bs[0], bs[1], 'oxygen', 2)).toEqual({ x: 2, pay: 0 })
  })

  it('a workshop turns materials into life goods, and it all survives a save', () => {
    const { g, bs } = colony('EC11', [30])
    const b = bs[0]
    setRegime(g, b, 'wage')
    b.goods = 0
    b.buildings.push({ uid: 99999, def: 'workshop', progress: 1, done: true, broken: false }, { uid: 99998, def: 'reactor', progress: 1, done: true, broken: false })
    g.computeRates(b, 1)
    expect(b.goodsRate!).toBeGreaterThan(0.03)
    expect(b.goods!).toBeGreaterThan(0.03)
    stepBudget(g)
    const g2 = new Game({ load: JSON.parse(g.serialize()) })
    expect(g2.state.bases[0].regime).toBe('wage')
    g2.advance(g2.solSeconds)
    expect(Number.isFinite(g2.state.bases[0].stock.metals)).toBe(true)
  })
})
