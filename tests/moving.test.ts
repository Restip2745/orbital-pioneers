import { describe, expect, it } from 'vitest'
import { Game } from '../src/sim/game'
import { eventDef, resolveEvent, startMoveout } from '../src/sim/events'
import { moveDue, movePull, stepMoving } from '../src/sim/moving'
import type { BaseState } from '../src/sim/state'

const stock = { metals: 50, water: 200, food: 200, oxygen: 50, polymers: 20 }
/** A crowded outpost on rations next to one that pays well and has beds. */
function pair() {
  const g = new Game({ seed: 'MOVE', missionId: 'hibernation', arrivalIncDeg: 30 })
  g.stopOnDecisions = false
  const a = g.foundBase(20, 14, '甲', 30, 2, stock), b = g.foundBase(22, 14, '乙', 40, 2, stock)
  b.regime = 'wage'; b.buyPower = 1.1; b.goods = 5
  a.rates.housing = 30; b.rates.housing = 60
  g.state.routes = [{ id: 1, a: a.id, b: b.id, km: 500, labor: 1, progress: 1, done: true } as never]
  return { g, a, b }
}
const ask = (g: Game, a: BaseState) => { a.pull = 1; expect(startMoveout(g, a)).toBe(true); return g.state.events!.find(e => e.defId === 'moveout')! }

describe('people moving between outposts', () => {
  it('a better life next door grows into a request over some weeks', () => {
    const { g, a, b } = pair()
    expect(movePull(g, a)?.to).toBe(b)
    expect(movePull(g, b)).toBeNull()
    stepMoving(g, 5)
    expect(moveDue(g, a)).toBe(false)
    for (let i = 0; i < 10; i++) stepMoving(g, 5)
    expect(moveDue(g, a)).toBe(true)
  })

  it('needs an open road, a free bed, enough people and someone being paid', () => {
    for (const spoil of [
      (g: Game) => { g.state.routes = [] },
      (_g: Game, _a: BaseState, b: BaseState) => { b.rates.housing = 41 },
      (_g: Game, a: BaseState) => { a.adults = 8 },
      (_g: Game, _a: BaseState, b: BaseState) => { b.regime = undefined },
      (g: Game) => { g.state.crisis = { phase: 'on' } as never },
    ]) {
      const { g, a, b } = pair()
      spoil(g, a, b)
      expect(movePull(g, a)).toBeNull()
    }
  })

  it('letting them go sends a convoy; refusing keeps them and costs trust; both quieten it for a while', () => {
    const go = pair()
    const e1 = ask(go.g, go.a)
    const n = Number(e1.vars.n)
    expect(n).toBe(3)
    resolveEvent(go.g, e1.id, 0)
    expect(go.a.adults).toBe(30 - n)
    expect(go.g.state.convoys?.[0].adults).toBe(n)
    expect(moveDue(go.g, go.a)).toBe(false)

    const no = pair()
    const e2 = ask(no.g, no.a)
    const before = no.a.trust ?? 60
    resolveEvent(no.g, e2.id, 2)
    expect(no.a.adults).toBe(30)
    expect(no.a.trust ?? 60).toBeLessThan(before)
    expect(no.a.pull).toBeLessThan(0)
  })

  it('does not break if the other outpost or the road is gone by the time of the answer', () => {
    const { g, a, b } = pair()
    const ev = ask(g, a)
    g.state.bases = g.state.bases.filter(x => x !== b)
    const opts = eventDef('moveout')!.options(g, ev, a)
    expect(opts[0].blocked).toBeTruthy()
    expect(resolveEvent(g, ev.id, 2)).toBeTruthy()
  })
})
