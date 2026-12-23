import { describe, expect, it } from 'vitest'
import { Game } from '../src/sim/game'
import { eventDef, resolveEvent } from '../src/sim/events'
import { CRISES, crisisFor } from '../src/data/crises'
import { PLANETS } from '../src/data/registry'
import { breakable, crisisCargo, crisisLead, harden, hardenCost, prepared, readiness, wearMul } from '../src/sim/crisis'
import { POLICY_COOLDOWN, policy, policyFx, setPolicy } from '../src/sim/policy'
import type { BaseState, GameEvent } from '../src/sim/state'

function colony(planetId = 'cold-arid-rocky') {
  const g = new Game({ seed: 'CRI', missionId: 'hibernation', arrivalIncDeg: 30, planetId })
  g.state.nextStormT = Infinity
  let at: { c: number; r: number } | undefined
  for (let r = 14; r < 22 && !at; r++) for (let c = 0; c < 72 && !at; c++) {
    const t = g.tile(c, r)
    if (t.slopeDeg < 5 && t.bearing > 0.5 && !t.polarCap && !g.foundOutpost(c, r, '測試', 8, 4).msg.includes('不')) at = { c, r }
  }
  g.stopOnDecisions = false
  for (let i = 0; i < 40 && !g.state.bases.length; i++) g.advance(g.solSeconds / 2)
  const b = g.state.bases[0]
  expect(b).toBeDefined()
  for (const def of ['habitat', 'solar', 'mine', 'fab']) {
    b.buildings.push({ ...b.buildings[0], uid: g.state.nextId++, def, done: true, progress: 1, broken: false } as BaseState['buildings'][number])
  }
  fill(b)
  return { g, b }
}
const fill = (b: BaseState) => Object.assign(b.stock, { metals: 100, parts: 100, polymers: 50, water: 50, food: 50, oxygen: 50 })
/** Step until `f`, keeping the stores full and answering nothing. */
function until(g: Game, f: () => boolean, sols = 200) {
  for (let i = 0; i < sols * 4 && !f(); i++) {
    g.advance(g.solSeconds / 4)
    for (const b of g.state.bases) fill(b)
    g.state.requests = []
    g.state.events = g.state.events?.filter(e => e.defId === 'crisis_mid')
  }
  expect(f()).toBe(true)
}
const ev = (g: Game, defId: string, b: BaseState, vars: GameEvent['vars'] = {}): GameEvent => {
  const e = { id: g.state.nextId++, defId, baseId: b.id, t: g.state.t, people: g.peopleAt(b.id).slice(0, 2).map(p => p.id), vars }
  ;(g.state.events ??= []).push(e)
  return e
}
const answer = (g: Game, e: GameEvent, b: BaseState, label: string) => {
  const i = eventDef(e.defId)!.options(g, e, b).findIndex(o => o.label.includes(label))
  expect(i).toBeGreaterThanOrEqual(0)
  return resolveEvent(g, e.id, i)
}

describe('planet crisis', () => {
  it('has one for every world', () => {
    for (const id of Object.keys(PLANETS)) expect(crisisFor(id), id).toBeDefined()
    expect(new Set(CRISES.map(c => c.name)).size).toBe(CRISES.length)
  })

  it('warns, begins, asks once, ends and comes back', () => {
    const { g, b } = colony()
    const at = g.state.t + 60 * g.solSeconds
    g.state.crisisNextT = at
    until(g, () => !!g.state.crisis)
    expect(g.state.crisisNews).toBe('warn')
    expect((at - g.state.t) / g.solSeconds).toBeLessThanOrEqual(crisisLead(g))
    expect(g.state.crisis!.phase).toBe('warn')
    expect(g.solarFactor(b).factor).toBeGreaterThan(0)
    until(g, () => g.state.crisis?.phase === 'on')
    expect(g.state.t).toBeGreaterThanOrEqual(at)
    expect(g.state.storms.some(s => s.crisis && s.global)).toBe(true)
    until(g, () => !!g.state.events?.some(e => e.defId === 'crisis_mid'))
    until(g, () => !g.state.crisis)
    expect(g.state.crisisLog).toHaveLength(1)
    expect(g.state.crisisNews).toBe('end')
    expect(g.state.storms.some(s => s.crisis)).toBe(false)
    expect(g.state.crisisNextT!).toBeGreaterThan(g.state.t + 200 * g.solSeconds)
  })

  it('gives an old save time before the first one', () => {
    const { g } = colony()
    g.state.t = 900 * g.solSeconds
    g.state.crisisNextT = undefined
    g.advance(3600)
    expect(g.state.crisisNextT! - g.state.t).toBeGreaterThan(70 * g.solSeconds)
  })

  it('checks readiness without touching the outpost', () => {
    const { g, b } = colony()
    g.state.crisisNextT = g.state.t + 30 * g.solSeconds
    until(g, () => !!g.state.crisis)
    const rates = b.rates
    b.stock.oxygen = 0
    b.stock.parts = 0
    const r = readiness(g, b)!
    expect(b.rates).toBe(rates)
    expect(g.crisisPreview).toBe(false)
    expect(r.short.oxygen).toBeGreaterThan(0)
    expect(r.ok).toBe(false)
    expect(crisisCargo(g, b)!.stock.oxygen).toBeGreaterThan(0)
  })

  it('reinforcing costs materials, lasts, and cuts breakdowns; short of materials it does what it can', () => {
    const { g, b } = colony()
    g.state.crisisNextT = g.state.t + 30 * g.solSeconds
    until(g, () => !!g.state.crisis)
    const x = breakable(b)[0]
    const before = wearMul(g, b, x)
    b.stock.parts = hardenCost(b).parts / hardenCost(b).n * 1.01
    expect(harden(g, b)).toBe('')
    expect(breakable(b).filter(y => y.hard)).toHaveLength(1)
    expect(harden(g, b)).toContain('材料不夠')
    fill(b)
    expect(harden(g, b)).toBe('')
    expect(b.stock.parts).toBeLessThan(100)
    expect(wearMul(g, b, x)).toBeLessThan(before)
    expect(prepared(readiness(g, b)!)).toBe(true)
  })

  it('an outpost taking shelter stops work and loses nobody to accidents', () => {
    const { g, b } = colony()
    g.state.crisisNextT = g.state.t + 30 * g.solSeconds
    until(g, () => !!g.state.crisis)
    b.shelter = true
    until(g, () => g.state.crisis?.phase === 'on')
    g.advance(3600)
    expect(b.rates.net.metals).toBeLessThanOrEqual(0)
    let asked = 0
    g.accident = () => { asked++ }
    g.advance(g.solSeconds)
    expect(asked).toBe(0)
    until(g, () => !g.state.crisis)
    expect(b.shelter).toBeUndefined()
  })
})

describe('standing policies', () => {
  it('change the colony until changed again, with a wait between', () => {
    const { g } = colony()
    expect(policyFx(g).labor).toBe(1)
    expect(setPolicy(g, 'hours', 'long')).toBe('')
    expect(policyFx(g).labor).toBeGreaterThan(1)
    expect(setPolicy(g, 'hours', 'rest')).toContain('sol 後才能再改')
    g.state.t += (POLICY_COOLDOWN + 1) * g.solSeconds
    expect(setPolicy(g, 'hours', 'rest')).toBe('')
    expect(policy(g, 'hours').id).toBe('rest')
  })

  it('tight rations really cut what people eat', () => {
    const { g, b } = colony()
    g.computeRates(b, 0)
    const food = b.rates.net.food
    setPolicy(g, 'rations', 'tight')
    g.computeRates(b, 0)
    expect(b.rates.net.food).toBeGreaterThan(food)
  })

  it('come out of events, and are not offered twice', () => {
    const { g, b } = colony()
    answer(g, ev(g, 'dispute', b, { n0: '甲', n1: '乙' }), b, '輪休制')
    expect(policy(g, 'hours').id).toBe('rest')
    const e = ev(g, 'dispute', b, { n0: '甲', n1: '乙' })
    expect(eventDef('dispute')!.options(g, e, b).some(o => o.label.includes('輪休制'))).toBe(false)
  })
})

describe('event answers with lasting effects', () => {
  it('raising, isolating and jointing a facility really protect it', () => {
    for (const [id, label] of [['flood', '架高基座'], ['quake', '改建隔震基座'], ['icequake', '改用可撓接頭'], ['impact', '加裝防撞外殼']]) {
      const { g, b } = colony()
      const x = breakable(b)[0]
      const w = wearMul(g, b, x)
      answer(g, ev(g, id, b, { uid: x.uid, def: x.def }), b, label)
      expect(x.hard, id).toBe(true)
      expect(wearMul(g, b, x), id).toBeLessThan(w)
    }
  })

  it('a permanent mining ground raises output for good, once', () => {
    const { g, b } = colony()
    const e = ev(g, 'discovery', b, {})
    answer(g, e, b, '固定採區')
    expect(b.lasting).toHaveLength(1)
    const again = ev(g, 'discovery', b, {})
    expect(eventDef('discovery')!.options(g, again, b).find(o => o.label.includes('固定採區'))!.blocked).toContain('已經有')
  })
})

describe('out of spare parts', () => {
  it('an outpost with metal repairs its workshop by hand instead of being stuck for good', () => {
    const { g, b } = colony()
    g.state.crisisNextT = Infinity
    for (const x of breakable(b)) x.broken = true
    const fab = b.buildings.find(x => x.def === 'fab')!
    let fixed = false
    for (let i = 0; i < 200 && !fixed; i++) {
      Object.assign(b.stock, { metals: 100, parts: 0, water: 50, food: 50, oxygen: 50 })
      g.state.requests = []
      g.state.events = []
      g.advance(g.solSeconds / 4)
      fixed = !fab.broken
    }
    expect(fixed).toBe(true)
  })
})

describe('landing windows', () => {
  it('are worked out afresh when time goes back', async () => {
    const { nextPass } = await import('../src/sim/comms')
    const { g, b } = colony()
    const t = g.state.t
    const first = nextPass(g, b.col, b.row, 20)
    g.state.t = t + 100 * g.solSeconds
    nextPass(g, b.col, b.row, 20)
    g.state.t = t
    expect(nextPass(g, b.col, b.row, 20)).toBe(first)
  })
})
