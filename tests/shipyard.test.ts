import { describe, expect, it } from 'vitest'
import { Game } from '../src/sim/game'
import { boardArk, createYard, departPool, moveYardCrew, segmentDone, transferToYard, yardNeed, yardProgress } from '../src/sim/shipyard'
import { saga, trustOf } from '../src/sim/saga'

function game(seed = 'yard1') {
  const g = new Game({ seed, missionId: 'factory', arrivalIncDeg: 50 })
  g.state.nextStormT = -1
  g.state.storms = []
  return g
}

describe('the orbital shipyard', () => {
  it('is built by the ark beside the hangar and opens the second-ark line', () => {
    const g = game()
    const sh = g.state.ship
    sh.stock.metals = 500; sh.stock.polymers = 200; sh.stock.parts = 200
    sh.fabQueue = []
    sh.landers = 99 // a full hangar does not stop it: it is built outside
    expect(g.queueFab('facility', 'shipyard').ok).toBe(true)
    g.advance(120 * g.solSeconds)
    expect(g.state.yard).toBeDefined()
    expect(saga(g.state).done.shipyard).toBeDefined()
  })

  it('takes crew and materials from the ark, then assembles the keel', () => {
    const g = game('yard2')
    const y = createYard(g)
    expect(moveYardCrew(g, 10)).toBe('')
    expect(y.crew).toBe(10)
    g.state.ship.stock.metals = 1000
    g.state.ship.stock.parts = 300
    expect(transferToYard(g).moved).toBeGreaterThan(600)
    expect(g.state.ship.stock.metals).toBeGreaterThanOrEqual(20)
    g.advance(90 * g.solSeconds)
    expect(segmentDone(y, 'keel')).toBe(true)
    expect(yardProgress(g)).toBeGreaterThan(0.1)
    // The yard's crew are named people too.
    expect(g.peopleAt('yard').length).toBe(y.crew)
  })

  it('an outpost with a launch pad flies its surplus up, and minds it', () => {
    const g = game('yard3')
    const y = createYard(g)
    const b = g.foundBase(10, 16, '甲', 20, 4, { metals: 400, polymers: 100, parts: 100, water: 300, food: 200, oxygen: 100, methalox: 400 })
    b.level = 3
    for (const def of ['sabatier', 'pad', 'launchpad']) b.buildings.push({ uid: g.state.nextId++, def, progress: 1, done: true, broken: false })
    const before = trustOf(b)
    g.advance(10 * g.solSeconds)
    expect(y.lifted).toBeGreaterThan(5)
    expect(y.stock.metals + y.stock.parts + y.stock.water + y.stock.polymers).toBeGreaterThan(5)
    expect(trustOf(b)).toBeLessThan(before + 1)
    // Paused: nothing more goes up.
    b.launch = false
    const lifted = y.lifted
    g.advance(3 * g.solSeconds)
    expect(y.lifted).toBe(lifted)
  })

  it('completes when every segment is done, and the ark can leave with the people chosen', () => {
    const g = game('yard4')
    const y = createYard(g)
    moveYardCrew(g, 10)
    const need = yardNeed(g)
    for (const [k, v] of Object.entries(need.stock)) y.stock[k as keyof typeof y.stock] += v ?? 0
    for (const [k, v] of Object.entries(need.items)) y.items[k] = v
    g.advance(400 * g.solSeconds)
    expect(y.complete).toBe(true)
    expect(saga(g.state).done.ark2).toBeDefined()
    const b = g.foundBase(10, 16, '甲', 30, 10, {})
    const pool = departPool(g)
    expect(pool.colonists).toBe(30)
    boardArk(g, { crew: 4, colonists: 12, embryos: 0, robots: 5 })
    expect(b.adults).toBe(18)
    expect(b.robots + g.state.ship.robots).toBe(pool.robots - 5)
  })
})
