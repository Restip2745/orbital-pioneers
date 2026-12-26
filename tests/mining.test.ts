import { describe, expect, it } from 'vitest'
import { Game } from '../src/sim/game'
import {
  BATCH, MAX_BATCHES, MINER, ORES, answerTrouble, bestTarget, canPush, fillTank, hidden, mining, orbitFacts, orderJob, orderMiner, outOfReach, outlook,
  pushRock, sendMiner, sendProbe, stepMining, windowAt, type Asteroid, type Miner,
} from '../src/sim/mining'
import { METEORS, meteorView, stepMeteors } from '../src/sim/meteor'
import { createYard, stepYard, transferToYard, yardNeed } from '../src/sim/shipyard'
import { stepUnlocks, unlocked } from '../src/sim/unlock'
import { introView } from '../src/ui/intro'
import { meteorDialog } from '../src/ui/meteor'
import { miningPanel, troubleDialog } from '../src/ui/mining'
import { yardPanel } from '../src/ui/yard'

const YEAR = 365.25 * 86400

/** An outpost, a shipyard with a full crew and a telescope, with mining open. */
function colony(planetId = 'cold-arid-rocky', seed = 'mine'): Game {
  const g = new Game({ seed, planetId, missionId: 'hibernation', arrivalIncDeg: 30 })
  g.state.bases.push({
    id: g.state.nextId++, name: '測試站', col: 5, row: 10, founded: g.state.t, adults: 40, children: [], robots: 20, embryos: 0, buildings: [],
    stock: { metals: 20, polymers: 10, parts: 10, water: 40, food: 30, oxygen: 20, methalox: 10 }, items: {},
  } as never)
  createYard(g).crew = 12
  g.state.ship.facilities.push('telescope', 'shipyard')
  g.state.features = ['mining']
  g.state.ship.stock.methalox = 400
  return g
}

/** Only the mining and the yard move: days go by without the rest of the game. */
function pass(g: Game, sols: number, each?: () => void): void {
  for (let i = 0; i < sols; i++) { g.state.t += g.solSeconds; stepYard(g, 1); stepMining(g, 1); each?.() }
}
const calm = (g: Game) => { mining(g).troubleT = Infinity }

/** A seed whose first asteroid can be mined. */
const lucky = (planetId?: string) => { for (let i = 0; ; i++) { const g = colony(planetId, `m${i}`); if (hidden(g)[0]?.near) return g } }

function rock(g: Game, o: Partial<Asteroid> = {}): Asteroid {
  const a: Asteroid = { id: 90, name: '核桃', type: 'stone', size: 400, spinH: 5, rubble: false, off: 0.06, found: g.state.t, first: g.state.t + YEAR * 2, typed: g.state.t, ore: 0, ...o }
  mining(g).told = true
  mining(g).list.push(a)
  return a
}
function ship(g: Game, o: Partial<Miner> = {}): Miner {
  const v: Miner = { id: g.state.nextId++, name: '採礦船 1 號', at: 'yard', t: g.state.t, spares: 2, rate: 1, sent: 0, busy: 0, ...o }
  mining(g).ships.push(v)
  return v
}

describe('looking for asteroids', () => {
  it('about a quarter of games have none worth mining, and the player is told', () => {
    let none = 0
    const any = colony()
    for (let i = 0; i < 400; i++) { any.state.seed = `n${i}`; const list = hidden(any); expect(list.length).toBeLessThanOrEqual(4); if (!list.some(h => h.near)) none++ }
    expect(none / 400).toBeGreaterThan(0.18)
    expect(none / 400).toBeLessThan(0.32)
    const g = (() => { for (let i = 0; ; i++) { const x = colony(undefined, `n${i}`); if (!hidden(x).some(h => h.near)) return x } })()
    pass(g, 130)
    expect(mining(g).told).toBe(true)
    expect(miningPanel(g)).toContain('附近沒有適合開採的小行星')
    expect(bestTarget(g)).toBeUndefined()
  })

  it('needs the telescope, and the first good one has a window within three years', () => {
    const g = lucky()
    g.state.ship.facilities = ['shipyard']
    pass(g, 40)
    expect(mining(g).list).toHaveLength(0)
    g.state.ship.facilities.push('telescope')
    pass(g, 130)
    const a = mining(g).list[0]
    expect(outOfReach(a)).toBe(false)
    expect((a.first - a.found) / YEAR).toBeGreaterThanOrEqual(1)
    expect((a.first - a.found) / YEAR).toBeLessThanOrEqual(3)
  })

  it('windows come at their real rate: years apart, months long, rarer the closer the orbit', () => {
    const g = colony(), near = rock(g, { off: 0.05 }), wide = rock(g, { id: 91, off: 0.1 })
    const gap = (a: Asteroid) => { const w = windowAt(g, a)!; return (windowAt(g, a, w.end + 1)!.start - w.start) / YEAR }
    expect(gap(near)).toBeGreaterThan(5)
    expect(gap(wide)).toBeLessThan(15)
    expect(orbitFacts(g, near).flight / YEAR * 12).toBeCloseTo(15, 0)
    const w = windowAt(g, near)!
    expect((w.end - w.start) / YEAR * 12).toBeGreaterThan(5)
    expect(orbitFacts(g, near).fuel).toBeLessThan(60)
    expect(windowAt(g, rock(g, { id: 92, off: 0.2 }))).toBeUndefined()
    // Far from its star everything takes longer.
    const t = colony('ice-shell-ocean')
    expect(orbitFacts(t, near).flight).toBeGreaterThan(orbitFacts(g, near).flight * 1.4)
  })
})

describe('the mining ship', () => {
  it('is built in the yard before the next part of the ark, and the yard works again for it afterwards', () => {
    const g = colony()
    calm(g)
    const y = g.state.yard!
    y.stock.metals = 600; y.stock.parts = 40
    expect(orderMiner(g)).toBe('')
    expect(orderMiner(g)).not.toBe('')
    pass(g, 5)
    // Short of polymers: it waits, and the keel does not take its metal.
    expect(y.segments.keel).toBeUndefined()
    y.stock.metals = 740; y.stock.parts = 120
    pass(g, 5)
    // With enough for both the ark goes on meanwhile.
    expect(y.segments.keel).toBeGreaterThan(0)
    y.segments.keel = 1
    expect(yardNeed(g).stock.polymers).toBeGreaterThan(0)
    y.stock.polymers = 23; y.stock.parts = 66; y.items.electronics = 20
    const robots = g.state.ship.robots
    y.job = { what: 'miner' }
    pass(g, MINER.sols + 2)
    expect(mining(g).ships).toHaveLength(1)
    expect(g.state.ship.robots).toBe(robots)
    // The ark is complete: another one can still be built.
    for (const d of g.tier.arkSegments) y.segments[d.id] = 1
    y.complete = true
    y.stock.metals = 0
    expect(yardNeed(g).stock.metals ?? 0).toBe(0)
    orderMiner(g)
    expect(yardNeed(g).stock.metals).toBeGreaterThan(0)
    g.state.ship.stock.metals = 300
    expect(transferToYard(g).moved).toBeGreaterThan(0)
    expect(yardPanel(g)).toContain('建造採礦船')
  })

  it('digs, sends boxes in the window, and the refinery turns them into metal for the yard', () => {
    const g = colony()
    calm(g)
    g.state.ship.facilities.push('refinery')
    const a = rock(g, { known: true }), v = ship(g)
    const plan = outlook(g, a)
    expect(sendMiner(g, v.id, a.id)).toBe('')
    let sent = 0
    pass(g, Math.ceil((plan.first! - g.state.t) / g.solSeconds) + 250, () => { sent = Math.max(sent, v.sent) })
    expect(sent).toBeGreaterThanOrEqual(1)
    expect(sent).toBeLessThanOrEqual(MAX_BATCHES)
    const metal = mining(g).made.metals!
    expect(metal).toBeGreaterThan(plan.ore * ORES.stone.gives.metals! * 0.8)
    expect(g.state.yard!.stock.metals + Object.values(g.state.yard!.segments).length).toBeGreaterThan(100)
    expect(g.state.ship.stock.methalox).toBeLessThan(400)
  })

  it('gets its refinery from the yard, one job at a time', () => {
    const g = colony()
    calm(g)
    const y = g.state.yard!
    expect(g.queueFab('facility', 'refinery').ok).toBe(false)
    expect(orderJob(g, 'refinery')).toBe('')
    expect(orderMiner(g)).toContain('高軌加工站')
    expect(yardPanel(g)).toContain('建造高軌加工站')
    Object.assign(y.stock, { metals: 60, polymers: 15, parts: 25 })
    y.items.electronics = 6
    pass(g, 53)
    expect(g.state.ship.facilities).toContain('refinery')
    expect(mining(g).ships).toHaveLength(0)
    expect(y.job).toBeUndefined()
    expect(orderJob(g, 'refinery')).not.toBe('')
  })

  it('loses the boxes without a refinery or fuel, and never drains the landers', () => {
    const g = colony()
    calm(g)
    const a = rock(g)
    const send = () => mining(g).batches.push({ id: g.state.nextId++, ast: a.id, type: 'stone', ore: BATCH, left: g.state.t, at: g.state.t + 5 * g.solSeconds })
    send(); pass(g, 6)
    expect(mining(g).pile.stone).toBe(0)
    g.state.ship.facilities.push('refinery')
    g.state.ship.stock.methalox = 45
    send(); pass(g, 6)
    expect(mining(g).pile.stone + (mining(g).made.metals ?? 0) * 5).toBeLessThan(BATCH * 0.4)
    expect(g.state.ship.stock.methalox).toBeGreaterThanOrEqual(39.9)
    g.state.ship.stock.methalox = 300
    expect(fillTank(g)).toBe('')
    g.state.ship.landed = { baseId: g.state.bases[0].id, t: g.state.t, col: 5, row: 10 }
    const before = g.state.bases[0].stock.metals
    g.state.yard!.complete = true
    send(); pass(g, 80)
    expect(g.state.bases[0].stock.metals - before).toBeGreaterThan(150)
  })

  it('finds loose rubble on arrival unless a probe went first', () => {
    const g = colony(), a = rock(g, { rubble: true }), sure = outlook(g, a).ready
    g.state.ship.probes = 1
    expect(sendProbe(g, a.id)).toBe('')
    calm(g)
    pass(g, Math.ceil(orbitFacts(g, a).trip / g.solSeconds))
    expect(a.known).toBe(true)
    expect(outlook(g, a, 0).ready).toBeGreaterThan(sure - g.state.t)
    expect(sendProbe(g, a.id)).not.toBe('')
  })

  it('trouble waits for an answer, then takes the careful way by itself', () => {
    const g = colony(), a = rock(g), v = ship(g, { at: 'site', ast: a.id })
    const m = mining(g)
    m.troubleT = Infinity
    m.trouble = { kind: 'robots', ship: v.id, t: g.state.t }
    expect(troubleDialog(g)!.body).toContain('用備品修好')
    expect(answerTrouble(g, 0)).toBe('')
    expect(v.spares).toBe(1)
    m.trouble = { kind: 'anchor', ship: v.id, t: g.state.t }
    pass(g, 12)
    expect(m.trouble).toBeUndefined()
    expect(v.t).toBeGreaterThan(g.state.t)
    // Nothing to spend and no way to fix it: the other way.
    v.spares = 0
    m.trouble = { kind: 'robots', ship: v.id, t: g.state.t }
    pass(g, 12)
    expect(v.rate).toBeLessThan(1)
  })
})

describe('a rock a hundred metres across', () => {
  it('is seen months ahead and can be pushed aside by a mining ship', () => {
    const g = colony()
    calm(g)
    g.state.meteor = { n: 4, kind: 'giant', size: 120, t: g.state.t + METEORS.giant.lead[0] * 3600, baseId: g.state.bases[0].id, hit: true, luck: 0.1 }
    stepMeteors(g)
    expect(meteorView(g)!.hours).toBeGreaterThan(24 * 30)
    expect(canPush(g)).toContain('沒有採礦船')
    const v = ship(g)
    expect(meteorDialog(g, false)!.body).toContain('派採礦船推開它')
    expect(pushRock(g)).toBe('')
    pass(g, 60, () => stepMeteors(g))
    expect(g.state.meteorLast).toBeUndefined()
    expect(v.at).toBe('yard')
    expect(g.state.bases[0].adults).toBe(40)
  })
})

describe('where it is offered', () => {
  it('opens once the yard stands, and not on worlds that have no asteroids in reach', () => {
    for (const [id, yes] of [['cold-arid-rocky', true], ['ice-shell-ocean', true], ['global-ocean', true], ['methane-sea', false], ['tidally-locked', false]] as const) {
      const g = colony(id)
      g.state.features = ['requests', 'afloat', 'telescope', 'night', 'policy', 'sharing', 'network']
      stepUnlocks(g)
      expect(unlocked(g, 'mining'), id).toBe(yes)
      expect(orderJob(g, 'refinery') === '', id).toBe(yes)
      if (yes) expect(introView(g, 'mining').points.length).toBeGreaterThan(2)
    }
  })
})
