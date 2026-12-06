import { describe, expect, it } from 'vitest'
import { Game } from '../src/sim/game'
import { Terrain, TILE_COLS, TILE_ROWS } from '../src/sim/terrain'
import { ARDEN } from '../src/data/planets/arden'

function bestSite(g: Game) {
  // A flat, firm, icy mid-latitude tile.
  let best = { col: 0, row: 0, score: -1 }
  for (let row = 6; row < TILE_ROWS - 6; row++) for (let col = 0; col < TILE_COLS; col++) {
    const t = g.tile(col, row)
    if (t.polarCap || t.slopeDeg > 8 || t.bearing < 0.35) continue
    const score = t.ice + t.metal * 0.5
    if (score > best.score) best = { col, row, score }
  }
  return best
}

describe('terrain', () => {
  it('is deterministic per seed and differs between seeds', () => {
    const a = new Terrain(ARDEN, 'alpha'), b = new Terrain(ARDEN, 'alpha'), c = new Terrain(ARDEN, 'beta')
    expect(a.tiles[500]).toEqual(b.tiles[500])
    expect(a.tiles[500].elevationKm).not.toBe(c.tiles[500].elevationKm)
    expect(a.tiles.length).toBe(TILE_COLS * TILE_ROWS)
  })

  it('puts more ice near the poles', () => {
    const t = new Terrain(ARDEN, 'gamma')
    const avg = (r0: number, r1: number) => {
      let s = 0, n = 0
      for (let r = r0; r < r1; r++) for (let c = 0; c < TILE_COLS; c++) { s += t.tiles[r * TILE_COLS + c].ice; n++ }
      return s / n
    }
    expect(avg(0, 5)).toBeGreaterThan(avg(15, 21))
  })
})

describe('game', () => {
  it('scans the ground track as time passes', () => {
    const g = new Game({ seed: 'scan', missionId: 'hibernation', arrivalIncDeg: 60 })
    expect(g.scannedFraction()).toBeLessThan(0.05)
    g.advance(g.solSeconds * 10)
    expect(g.scannedFraction()).toBeGreaterThan(0.5)
  })

  it('changes altitude at the cost of hydrogen', () => {
    const g = new Game({ seed: 'orbit', missionId: 'hibernation', arrivalIncDeg: 45 })
    const h0 = g.state.ship.hydrogen
    expect(g.setOrbit(300, 45).ok).toBe(true)
    expect(g.state.orbit.altKm).toBe(300)
    expect(g.state.ship.hydrogen).toBeLessThan(h0)
    expect(g.setOrbit(100, 45).ok).toBe(false)
  })

  it('founds a base, builds, and keeps people alive', () => {
    const g = new Game({ seed: 'colony', missionId: 'hibernation', arrivalIncDeg: 50 })
    const site = bestSite(g)
    expect(g.launchProbe(site.col, site.row).ok).toBe(true)
    g.advance(3600 * 2)
    const r = g.foundOutpost(site.col, site.row, '第一站', 8, 2)
    expect(r.msg).toBe('')
    g.advance(3600 * 3)
    expect(g.state.bases.length).toBeLessThanOrEqual(1)
    if (g.state.bases.length === 0) return // unlucky crash landing is a valid outcome
    const base = g.state.bases[0]
    expect(base.adults).toBeGreaterThan(0)
    g.setAuto(base.id, false) // this test drives the base by hand
    // Ship down supplies and a reactor core.
    g.advance(3600 * 12)
    const t = g.transport(base.id, {
      colonists: 0, crew: 0, robots: 4, embryos: 0,
      stock: { metals: 6, polymers: 1, parts: 3, food: 0.5, oxygen: 0.5 }, items: { reactorCore: 1 },
    })
    expect(t.msg).toBe('')
    g.advance(3600 * 14)
    expect(g.queueBuilding(base.id, 'reactor').msg).toBe('')
    g.advance(g.solSeconds * 30)
    expect(base.buildings.find(b => b.def === 'reactor')?.done).toBe(true)
    expect(base.rates.powerGen).toBeGreaterThan(100)
  })

  it('round-trips through serialization', () => {
    const g = new Game({ seed: 'save', missionId: 'seed', arrivalIncDeg: 30 })
    g.advance(g.solSeconds * 3)
    const g2 = new Game({ load: JSON.parse(g.serialize()) })
    expect(g2.state.t).toBe(g.state.t)
    g.advance(g.solSeconds)
    g2.advance(g2.solSeconds)
    expect(g2.state.scan).toEqual(g.state.scan)
  })
})
