import { describe, expect, it } from 'vitest'
import { Game } from '../src/sim/game'
import { baseSpecialty, buildRoute, launchPioneers, migrate, pioneerOrigins, routeBetween, tileKm, SPECIALTIES, specialtyFor } from '../src/sim/network'
import { Terrain, TILE_COLS } from '../src/sim/terrain'

/** A game with two bases a few tiles apart, set by hand. */
function twoBases(seed = 'net1') {
  const g = new Game({ seed, missionId: 'hibernation', arrivalIncDeg: 50 })
  const s = { col: 10, row: 16 }
  const a = g.foundBase(s.col, s.row, '甲', 10, 4, { metals: 60, polymers: 20, parts: 15, water: 20, food: 5, oxygen: 5 })
  const b = g.foundBase((s.col + 2) % TILE_COLS, s.row, '乙', 6, 2, { metals: 0, polymers: 0, parts: 0, water: 0.5, food: 0.5, oxygen: 0.5 })
  g.setAuto(a.id, false)
  g.setAuto(b.id, false)
  return { g, a, b }
}

describe('outpost network', () => {
  it('gives sites a speciality from the ground', () => {
    expect(specialtyFor({ metal: 0.8, ice: 0.05, iceDepthM: 30, elevationKm: 0, slopeDeg: 3 }, 0.5).id).toBe('mining')
    expect(specialtyFor({ metal: 0.3, ice: 0.6, iceDepthM: 2, elevationKm: 0, slopeDeg: 3 }, 0.9).id).toBe('ice')
    expect(specialtyFor({ metal: 0.3, ice: 0.05, iceDepthM: 30, elevationKm: 3, slopeDeg: 3 }, 0.5).id).toBe('highland')
    expect(specialtyFor({ metal: 0.3, ice: 0.05, iceDepthM: 30, elevationKm: 0, slopeDeg: 3 }, 0.1).id).toBe('solar')
    expect(specialtyFor({ metal: 0.3, ice: 0.05, iceDepthM: 30, elevationKm: 0, slopeDeg: 3 }, 0.9).id).toBe('general')
    expect(Object.keys(SPECIALTIES)).toHaveLength(10)
  })

  it('builds a route with both crews, then balances stock along it', () => {
    const { g, a, b } = twoBases()
    const km = tileKm(g, a.col, a.row, b.col, b.row)
    expect(km).toBeGreaterThan(100)
    const metals0 = a.stock.metals
    expect(buildRoute(g, a.id, b.id).ok).toBe(true)
    expect(a.stock.metals).toBeLessThan(metals0)
    const r = routeBetween(g, a.id, b.id)!
    for (let i = 0; i < 80 && !r.done; i++) g.advance(g.solSeconds)
    expect(r.done).toBe(true)
    // Clear skies for the test.
    g.state.storms = []
    const before = b.stock.metals
    g.advance(g.solSeconds * 5)
    expect(b.stock.metals).toBeGreaterThan(before + 3)
    expect(b.stock.water).toBeGreaterThan(0.5)
  })

  it('a storm over the route stops the convoys', () => {
    const { g, a, b } = twoBases()
    buildRoute(g, a.id, b.id)
    const r = routeBetween(g, a.id, b.id)!
    r.progress = 1; r.done = true
    const c = Terrain.center(b.col, b.row)
    g.state.storms = [{ id: 1, lat: c.lat, lon: c.lon, radius: 0.2, maxRadius: 0.2, startT: g.state.t - 1e6, endT: g.state.t + 1e7, vLat: 0, vLon: 0 }]
    const before = b.stock.metals
    g.advance(g.solSeconds * 3)
    expect(r.cut).toBe(true)
    expect(b.stock.metals).toBe(before)
    expect(migrate(g, a.id, b.id, 2, 0).ok).toBe(false)
  })

  it('migrates people along a route', () => {
    const { g, a, b } = twoBases()
    buildRoute(g, a.id, b.id)
    const r = routeBetween(g, a.id, b.id)!
    r.progress = 1; r.done = true
    g.state.storms = []
    g.state.nextStormT = -1
    const b0 = b.adults
    expect(migrate(g, a.id, b.id, 3, 1).ok).toBe(true)
    g.advance(g.solSeconds * 0.1)
    expect(g.peopleAt(`c${g.state.convoys![0].id}`).length).toBe(3)
    g.advance(g.solSeconds * 4)
    expect(g.state.convoys).toHaveLength(0)
    expect(b.adults).toBeGreaterThanOrEqual(b0 + 2)
  })

  it('a pioneer team founds a new outpost overland', () => {
    const { g, a } = twoBases()
    g.state.storms = []
    g.state.nextStormT = -1
    const col = a.col, row = a.row + 2
    g.state.scan[row * TILE_COLS + col] = 1
    expect(pioneerOrigins(g, col, row)[0].base).toBe(a)
    const n = g.state.bases.length
    const r = launchPioneers(g, a.id, col, row, '新芽', 3, 1)
    expect(r.msg).toBe('')
    expect(r.ok).toBe(true)
    g.advance(g.solSeconds * 8)
    expect(g.state.bases.length).toBe(n + 1)
    const nb = g.state.bases[n]
    expect(nb.name).toBe('新芽')
    expect(nb.adults).toBe(3)
    expect(baseSpecialty(g, nb)).toBeTruthy()
  })

  it('a lander airlifts people and cargo between bases', () => {
    const { g, a, b } = twoBases()
    g.state.storms = []
    g.state.nextStormT = -1
    const p = { colonists: 2, crew: 0, robots: 0, embryos: 0, stock: { metals: 5 }, items: {} }
    const e = g.airliftEstimate(a.id, b.id, p)
    expect(e.why).toBe('')
    const fuel = g.state.ship.stock.methalox
    expect(g.launchAirlift(a.id, b.id, p).ok).toBe(true)
    expect(g.state.ship.stock.methalox).toBeCloseTo(fuel - e.shipFuel)
    const b0 = b.adults, m0 = b.stock.metals
    g.advance(g.solSeconds * 1)
    expect(b.adults).toBe(b0 + 2)
    expect(b.stock.metals).toBeGreaterThan(m0 + 4.9)
    g.advance(g.solSeconds * 1)
    expect(g.state.missions).toHaveLength(0)
  })
})
