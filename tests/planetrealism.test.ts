import { describe, expect, it } from 'vitest'
import { Game } from '../src/sim/game'
import { eventDef } from '../src/sim/events'
import { FIND_INFO } from '../src/sim/recon'
import { PLANETS } from '../src/data/registry'
import { TILE_COLS } from '../src/sim/terrain'

const rich = { metals: 400, polymers: 200, parts: 200, water: 100, food: 80, oxygen: 80 }

function world(planetId: string) {
  const g = new Game({ seed: 'REAL1', missionId: 'hibernation', arrivalIncDeg: 60, planetId })
  g.state.storms = []
  g.state.nextStormT = -1
  return g
}

/** Any region an outpost can stand on. */
function anySite(g: Game) {
  for (const row of [18, 17, 19, 16, 20]) for (let col = 0; col < TILE_COLS; col++) {
    const t = g.tile(col, row)
    if (!t.polarCap && !t.liquid && t.slopeDeg < 12) return { col, row }
  }
  throw new Error('no site')
}

describe('field finds and hazards fit each world', () => {
  it('names the lava-tube find by what such a world can really hold', () => {
    const name = (id: string) => world(id).loc(FIND_INFO.lavaTube.name)
    expect(name('ice-shell-ocean')).toBe('冰穴')
    expect(name('methane-sea')).toBe('溶蝕洞穴')
    for (const id of Object.keys(PLANETS)) {
      const g = world(id)
      if (g.terrain.iceShell || g.terrain.methaneSea) {
        for (const f of Object.values(FIND_INFO)) expect(g.loc(f.name)).not.toMatch(/熔岩|冰脈|礦脈/)
      }
    }
  })

  it('a cave on a cold, windy world halves the extra heating', () => {
    const g = world('methane-sea')
    const s = anySite(g)
    const b = g.foundBase(s.col, s.row, '洞口', 6, 0, rich)
    const open = g.personKwAt(b)
    g.state.finds = [{ col: s.col, row: s.row, kind: 'lavaTube', t: 0 }]
    const mul = g.planet.lifePowerMul!
    expect(g.personKwAt(b)).toBeCloseTo(open * (1 + (mul - 1) / 2) / mul, 6)
    expect(g.personKwAt(b)).toBeLessThan(open)
  })

  it('no flare alerts under a thick, shielding sky; no meteorite strikes through real air', () => {
    for (const id of Object.keys(PLANETS)) {
      const g = world(id)
      const s = anySite(g)
      const b = g.foundBase(s.col, s.row, '站', 6, 0, rich)
      for (let i = 0; i < 4; i++) b.buildings.push({ uid: g.state.nextId++, def: 'solar', progress: 1, done: true, broken: false } as never)
      const flare = eventDef('flare')!.weight(g, b)
      const impact = eventDef('impact')!.weight(g, b)
      expect(flare > 0).toBe(g.planet.surfaceRadiation >= 0.05)
      expect(impact > 0).toBe(g.planet.pressureKPa < 5)
    }
  })
})
