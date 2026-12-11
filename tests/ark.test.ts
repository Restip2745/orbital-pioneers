import { describe, expect, it } from 'vitest'
import { Game } from '../src/sim/game'
import { COMM_ELEV, LAND_ELEV, contactSet, landingWindowBlock, nextPass, shipSees } from '../src/sim/comms'
import { TILE_COLS } from '../src/sim/terrain'

function game(seed = 'ark1') {
  const g = new Game({ seed, missionId: 'hibernation', arrivalIncDeg: 50 })
  g.state.nextStormT = -1
  g.state.storms = []
  return g
}

describe('the ark as the hub', () => {
  it('landers wait aboard for a pass over the site', () => {
    const g = game()
    const col = 10, row = 16
    g.state.scan[row * TILE_COLS + col] = 1
    // Find a moment when the site is out of reach.
    while (shipSees(g, col, row, LAND_ELEV)) g.advance(600)
    const pass = nextPass(g, col, row, LAND_ELEV)!
    expect(pass).toBeGreaterThan(g.state.t)
    expect(g.launchProbe(col, row).ok).toBe(true)
    const m = g.state.missions[0]
    expect(m.phase).toBe('scheduled')
    g.advance(pass - g.state.t + 120)
    expect(['descent', 'surface']).toContain(m.phase)
  })

  it('a site beyond the orbit\'s reach cannot be landed on', () => {
    const g = new Game({ seed: 'ark2', missionId: 'hibernation', arrivalIncDeg: 10 })
    expect(landingWindowBlock(g, 10, 2)).not.toBe('')
    expect(landingWindowBlock(g, 10, 17)).toBe('')
  })

  it('outposts talk to the ship only on a pass, unless a relay sat or towers link them', () => {
    const g = game()
    const a = g.foundBase(10, 16, '甲', 6, 2, {})
    const b = g.foundBase(12, 16, '乙', 6, 2, {})
    let both = 0, any = 0
    for (let i = 0; i < 300; i++) {
      g.advance(300)
      const c = contactSet(g)
      if (c.size) any++
      if (c.has(a.id) && c.has(b.id)) both++
    }
    expect(any).toBeGreaterThan(0)
    expect(any).toBeLessThan(150)
    // Relay towers at both: whenever one is seen, both are.
    for (const x of [a, b]) x.buildings.push({ uid: g.state.nextId++, def: 'commtower', progress: 1, done: true, broken: false })
    let mismatch = 0
    for (let i = 0; i < 300; i++) {
      g.advance(300)
      const c = contactSet(g)
      if (c.has(a.id) !== c.has(b.id)) mismatch++
    }
    expect(mismatch).toBe(0)
    g.state.ship.facilities.push('relay')
    g.advance(60)
    expect(contactSet(g).size).toBe(2)
    void both
    void COMM_ELEV
  })

  it('factories need electronics only the ark can make', () => {
    const g = game()
    const b = g.foundBase(10, 16, '甲', 6, 2, { metals: 50, polymers: 20, parts: 20 })
    expect(g.canBuild(b, 'fab')).toContain('精密電子模組')
    b.items.electronics = 1
    expect(g.canBuild(b, 'fab')).toBe('')
    const e0 = g.state.ship.items.electronics ?? 0
    g.state.ship.stock.parts = 10
    expect(g.queueFab('product', 'electronics').ok).toBe(true)
    g.advance(g.solSeconds * 5)
    expect(g.state.ship.items.electronics).toBe(e0 + 2)
  })

  it('the player orders the request queue', () => {
    const g = game()
    g.state.requests = [
      { id: 1, baseId: 1, kind: 'build', title: 'a', why: '', forBuildings: [], t: 0, priority: 1 },
      { id: 2, baseId: 2, kind: 'build', title: 'b', why: '', forBuildings: [], t: 1, priority: 2 },
      { id: 3, baseId: 3, kind: 'robots', title: 'c', why: '', forBuildings: [], t: 2, priority: 3 },
    ]
    g.moveRequest(3, -1)
    expect(g.requestQueue().map(r => r.id)).toEqual([1, 3, 2])
    g.moveRequest(1, 1)
    expect(g.requestQueue().map(r => r.id)).toEqual([3, 1, 2])
  })
})
