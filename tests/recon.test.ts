import { describe, expect, it } from 'vitest'
import { Game } from '../src/sim/game'
import { topSites } from '../src/sim/advisor'
import { hiddenFind, reconPreview, reconRole, surveyOrder, teamTraits } from '../src/sim/recon'
import { TILE_COLS } from '../src/sim/terrain'

function ready(seed: string) {
  const g = new Game({ seed, missionId: 'hibernation', arrivalIncDeg: 50 })
  g.advance(g.solSeconds * 2)
  g.state.storms = []
  g.state.nextStormT = -1
  g.landingRisk = () => 0
  return g
}

function onSurface(g: Game) {
  const m = g.state.missions[0]
  for (let i = 0; i < 200 && m.phase !== 'surface'; i++) g.advance(1800)
  expect(m.phase).toBe('surface')
  return m
}

describe('recon teams', () => {
  it('survey outward from the landing site, more with time and hands', () => {
    expect(surveyOrder(10, 10).length).toBe(25)
    const g = ready('rc1')
    const s = topSites(g, 1)[0]
    const small = reconPreview(g, s.col, s.row, 1, [], 3)
    const big = reconPreview(g, s.col, s.row, 4, ['地質官', '工程官'], 20)
    expect(small.tiles).toBeLessThan(big.tiles)
    expect(big.tiles).toBe(25)
  })

  it('crew trades change the numbers', () => {
    expect(reconRole('地質學家')).toBe('geo')
    expect(reconRole('船醫')).toBe('med')
    expect(reconRole('登陸艇駕駛')).toBe('pilot')
    const plain = teamTraits(['通訊官'], 1)
    const geo = teamTraits(['地質官'], 1)
    expect(geo.humanWork).toBeGreaterThan(plain.humanWork)
    expect(geo.findMul).toBeGreaterThan(plain.findMul)
    expect(teamTraits(['登陸艇駕駛'], 1).landingMul).toBe(0.5)
    expect(teamTraits(['補給官'], 1).supplyMul).toBeLessThan(1)
  })

  it('takes supplies from the ship, maps tiles while there, and brings people home with a dose', () => {
    const g = ready('rc2')
    const s = topSites(g, 1)[0]
    const aboard = g.state.roster!.filter(p => p.loc === 'ship' && p.kind === 'human')
    const ids = aboard.slice(0, 2).map(p => p.id)
    const food = g.state.ship.stock.food
    expect(g.launchRecon(s.col, s.row, 4, 2, 10, ids).ok).toBe(true)
    expect(g.state.ship.stock.food).toBeLessThan(food)
    const m = g.state.missions[0]
    expect(g.state.roster!.filter(p => p.loc === `m${m.id}`).map(p => p.id).sort()).toEqual([...ids].sort())
    onSurface(g)
    g.advance(g.solSeconds * 4)
    const mid = m.surveyedN ?? 0
    expect(mid).toBeGreaterThan(1)
    const doseBefore = g.state.ship.crewDose
    for (let i = 0; i < 400 && g.state.missions.length; i++) g.advance(1800)
    expect(g.state.missions.length).toBe(0)
    expect(m.surveyedN!).toBeGreaterThanOrEqual(mid)
    expect(g.state.surveyed[s.row * TILE_COLS + s.col]).toBe(1)
    expect(g.state.ship.crewDose).toBeGreaterThan(doseBefore)
  })

  it('finds are where the ground hides them, and help a base built there', () => {
    const g = ready('rc3')
    let spot: { col: number; row: number } | null = null
    for (let i = 0; i < g.terrain.tiles.length && !spot; i++) {
      const col = i % TILE_COLS, row = Math.floor(i / TILE_COLS)
      if (hiddenFind(g, col, row) === 'lavaTube' && !g.terrain.tiles[i].polarCap) spot = { col, row }
    }
    expect(spot).not.toBeNull()
    g.state.finds = [{ ...spot!, kind: 'lavaTube', t: 0 }]
    const b = g.foundBase(spot!.col, spot!.row, '洞穴', 10, 2, { metals: 10 })
    g.advance(600)
    expect(b.rates.shielding).toBeGreaterThanOrEqual(10)
  })
})
