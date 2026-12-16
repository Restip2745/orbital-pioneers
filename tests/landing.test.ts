import { describe, expect, it } from 'vitest'
import { Game } from '../src/sim/game'
import { arkLandingCheck, landArk, ARK_MAX_SLOPE } from '../src/sim/landing'
import { contactSet } from '../src/sim/comms'
import { saga } from '../src/sim/saga'
import { TILE_COLS, TILE_ROWS } from '../src/sim/terrain'

function game(seed = 'land1') {
  const g = new Game({ seed, missionId: 'hibernation', arrivalIncDeg: 50 })
  g.state.nextStormT = -1
  g.state.storms = []
  return g
}

/** A flat, firm, surveyed region with no base on it. */
function flatSite(g: Game): { col: number; row: number } {
  for (let row = 4; row < TILE_ROWS - 4; row++) for (let col = 0; col < TILE_COLS; col++) {
    const tr = g.terrain.tiles[row * TILE_COLS + col]
    if (tr.slopeDeg <= ARK_MAX_SLOPE && tr.bearing >= 0.5 && !tr.polarCap) {
      g.state.surveyed[row * TILE_COLS + col] = 1
      return { col, row }
    }
  }
  throw new Error('no site')
}

describe('landing the ark', () => {
  it('needs a surveyed flat site and enough hydrogen for the rocket equation', () => {
    const g = game()
    const { col, row } = flatSite(g)
    const c = arkLandingCheck(g, col, row)
    expect(c.prop).toBeGreaterThan(1000)
    // Fully loaded on arrival it is too heavy for the hydrogen aboard.
    expect(c.ok).toBe(false)
    expect(c.why).toContain('液氫')
    g.state.surveyed[row * TILE_COLS + col] = 0
    expect(arkLandingCheck(g, col, row).why).toContain('勘查')
  })

  it('can land on the hydrogen it carries once the methalox and cargo are gone', () => {
    const g = game('land3')
    const { col, row } = flatSite(g)
    const sh = g.state.ship
    for (const k of Object.keys(sh.stock) as (keyof typeof sh.stock)[]) sh.stock[k] = 0
    const c = arkLandingCheck(g, col, row)
    expect(c.prop).toBeLessThan(sh.hydrogen)
    expect(c.ok).toBe(true)
  })

  it('becomes a ground base under direct command and gives up the orbit', () => {
    const g = game('land2')
    const { col, row } = flatSite(g)
    g.state.ship.hydrogen = 20000
    const stasis = g.state.ship.stasis
    const crew = g.state.ship.crew
    expect(landArk(g, col, row)).toBe('')
    const b = g.baseAt(col, row)!
    expect(b.ark).toBe(true)
    expect(g.isAuto(b)).toBe(false)
    expect(b.adults).toBeGreaterThan(crew + stasis * 0.8)
    expect(g.state.ship.crew).toBe(0)
    g.advance(3600)
    expect(saga(g.state).done.arkLanded).toBeDefined()
    // Its reactor powers the base.
    expect(b.rates.powerGen).toBeGreaterThan(3000)
    // Nothing more from orbit.
    expect(g.launchProbe(col, row).ok).toBe(false)
    expect(g.setOrbit(600, 50).ok).toBe(false)
    expect(g.queueFab('product', 'parts').ok).toBe(false)
    // The landed ark is the comms hub.
    expect(contactSet(g).has(b.id)).toBe(true)
    expect(landArk(g, col, row)).not.toBe('')
  })
})
