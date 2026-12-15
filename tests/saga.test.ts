import { describe, expect, it } from 'vitest'
import { Game } from '../src/sim/game'
import { condition, recall, saga, shiftTrust, trustOf, trustWord, yearSols } from '../src/sim/saga'
import { resolveEvent, startFollowup } from '../src/sim/events'

function game(seed = 'saga1') {
  const g = new Game({ seed, missionId: 'hibernation', arrivalIncDeg: 50 })
  g.state.nextStormT = -1
  g.state.storms = []
  return g
}

describe('endless play and milestones', () => {
  it('an old save that had won keeps going, with the win kept as a milestone', () => {
    const g0 = game()
    g0.state.outcome = 'won'
    g0.state.version = 1 // only builds before save versions wrote a win
    g0.state.outcomeText = 'x'
    const g = new Game({ load: JSON.parse(g0.serialize()) })
    expect(g.state.outcome).toBeNull()
    expect(saga(g.state).done.standing).toBeDefined()
    g.advance(3600)
    expect(g.state.t).toBeGreaterThan(3600 - 1)
  })

  it('the first outpost is marked once, with the time', () => {
    const g = game()
    const seen: string[] = []
    g.onEvent = (k, d) => { if (k === 'milestone') seen.push((d as { id: string }).id) }
    g.foundBase(10, 16, '甲', 6, 2, { food: 20, water: 20, oxygen: 20 })
    g.advance(3600)
    g.advance(3600)
    expect(seen.filter(x => x === 'outpost')).toHaveLength(1)
    expect(saga(g.state).done.outpost).toBeGreaterThan(0)
  })
})

describe('the ark wears out', () => {
  it('loses condition over the years; maintenance uses parts and halves the wear', () => {
    const a = game('wear-a')
    const b = game('wear-b')
    b.state.ship.maintain = false
    const parts0 = a.state.ship.stock.parts
    const year = yearSols(a) * a.solSeconds
    a.advance(year)
    b.advance(year)
    expect(condition(a)).toBeLessThan(1)
    expect(condition(b)).toBeLessThan(condition(a))
    expect(a.state.ship.stock.parts).toBeLessThan(parts0)
  })

  it('a worn reactor delivers less power, and an overhaul brings it back', () => {
    const g = game('wear-c')
    g.advance(3600)
    const full = g.state.ship.powerGen
    g.state.ship.condition = 0.2
    g.advance(3600)
    expect(g.state.ship.powerGen).toBeLessThan(full)
    const sh = g.state.ship
    sh.stock.metals = 100; sh.stock.parts = 100; sh.items.electronics = 10
    sh.fabQueue = []
    expect(g.queueOverhaul().ok).toBe(true)
    g.advance(60 * g.solSeconds)
    expect(condition(g)).toBeGreaterThan(0.4)
  })
})

describe('outposts and the command', () => {
  it('refusing a request costs trust; the outpost remembers', () => {
    const g = game('trust-a')
    const b = g.foundBase(10, 16, '甲', 6, 2, {})
    g.state.requests = [{ id: 999, baseId: b.id, kind: 'life', title: '請求維生物資', why: '', forBuildings: [], t: 0 }]
    const before = trustOf(b)
    g.resolveRequest(999, 'no')
    expect(trustOf(b)).toBeLessThan(before - 10)
    g.state.t += 10 * g.solSeconds
    expect(recall(g, b)).toContain('方舟一口回絕')
  })

  it('trust shows in words and changes how hard people work', () => {
    const g = game('trust-b')
    const b = g.foundBase(10, 16, '甲', 12, 0, { food: 50, water: 50, oxygen: 50 })
    b.trust = 90
    g.computeRates(b, 0.01)
    const high = b.rates.labor
    expect(trustWord(b).word).toBe('信賴')
    b.trust = 10
    g.computeRates(b, 0.01)
    expect(b.rates.labor).toBeLessThan(high)
    expect(trustWord(b).word).toBe('不滿')
  })

  it('an event answer moves trust, and a follow-up comes back later', () => {
    const g = game('follow-a')
    const b = g.foundBase(10, 16, '甲', 8, 0, { metals: 5 })
    const p = g.peopleAt(b.id)[0]
    g.state.followups = [{ t: g.state.t, defId: 'memorial', baseId: b.id, people: [], vars: { n0: '某人' } }]
    expect(startFollowup(g, b)).toBe(true)
    const ev = g.state.events![0]
    expect(ev.defId).toBe('memorial')
    const before = trustOf(b)
    resolveEvent(g, ev.id, 0)
    expect(trustOf(b)).toBeGreaterThan(before)
    expect(b.stock.metals).toBe(4)
    void p
  })

  it('a low-trust outpost can file grievances; a chartered one stays autonomous', () => {
    const g = game('charter-a')
    const b = g.foundBase(10, 16, '甲', 8, 0, {})
    shiftTrust(g, b, -50, 'test')
    expect(trustOf(b)).toBe(10)
    b.charter = true
    g.setAuto(b.id, false)
    expect(g.isAuto(b)).toBe(true)
  })
})
