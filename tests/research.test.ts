import { describe, expect, it } from 'vitest'
import { Game } from '../src/sim/game'
import { PLANETS } from '../src/data/registry'
import { Terrain } from '../src/sim/terrain'
import { soiling, stepWeather, weatherAt } from '../src/sim/weather'
import { angularDistance } from '../src/sim/geo'

const world = (planetId = 'cold-arid-rocky') => {
  const g = new Game({ seed: 'research', missionId: 'hibernation', arrivalIncDeg: 50, planetId })
  g.state.storms = []
  g.state.nextStormT = -1
  return g
}
const DEG = Math.PI / 180
/** An observed storm `sols` away from a region, drifting east onto it. */
function approaching(g: Game, col: number, row: number, sols: number) {
  const c = Terrain.center(col, row)
  const v = 6 * DEG
  // Its edge arrives after `sols`.
  let off = 0
  while (angularDistance(c.lat, c.lon, c.lat, c.lon - off) < 0.1 + v * Math.cos(c.lat) * sols) off += 0.002
  g.state.stormObs = [{ id: 7, lat: c.lat, lon: c.lon - off, radius: 0.1, vLat: 0, vLon: v, t: g.state.t }]
}

describe('environmental research', () => {
  it('early warning buys time, not sunlight', () => {
    const g = world()
    const site = { col: 10, row: 18 }
    g.state.storms = [{ id: 1, ...Terrain.center(site.col, site.row), radius: 0.3, endT: 1e12 }]
    const before = g.solarFactor(site).factor
    g.state.unlocked.push('stormWarning', 'dustShield')
    expect(g.solarFactor(site)).toEqual({ factor: before, inStorm: true })
  })

  it('warns 1 → 2 sols ahead, 3 → 5 with a weather satellite', () => {
    const g = world()
    const sat = g.tier.orbital.find(o => o.weather)!.id
    expect(g.stormLead).toBe(1)
    g.state.unlocked.push('stormWarning')
    expect(g.stormLead).toBe(2)
    g.state.ship.facilities.push(sat)
    expect(g.stormLead).toBe(5)
    g.state.unlocked = []
    expect(g.stormLead).toBe(3)
    approaching(g, 10, 18, 4)
    expect(g.stormComing(10, 18)).toBeUndefined()
    g.state.unlocked.push('stormWarning')
    expect(Math.ceil(g.stormComing(10, 18)!.sols)).toBeGreaterThanOrEqual(4)
  })

  it('a growing plume on the ice world is foreseen by how fast it spreads', () => {
    const g = world('ice-shell-ocean')
    g.state.unlocked.push('stormWarning')
    const c = Terrain.center(10, 18)
    const o = { id: 7, lat: c.lat, lon: c.lon - 0.12 / Math.cos(c.lat), radius: 0.1, vLat: 0, vLon: 0, t: g.state.t }
    g.state.stormObs = [o]
    expect(g.stormComing(10, 18)).toBeUndefined()
    g.state.stormObs = [{ ...o, grow: 0.03 / g.solSeconds }]
    expect(g.stormComing(10, 18)?.storm.id).toBe(7)
  })

  it('saves metal only on what sintered ground can replace', () => {
    const g = world()
    const metal = (id: string) => g.buildingCost(g.buildingDef(id)).metals!
    const [pad, hab, reactor, clean] = ['pad', 'habitat', 'reactor', 'cleanroom'].map(metal)
    g.state.unlocked.push('sintering')
    expect(metal('pad')).toBeCloseTo(pad * 0.6)
    expect(metal('habitat')).toBeCloseTo(hab * 0.6)
    expect(metal('reactor')).toBe(reactor)
    expect(metal('cleanroom')).toBe(clean)
  })

  it('the dust shield slows dust by four fifths and is listed only where panels get dirty', () => {
    const gain = (shield: boolean) => {
      const g = world()
      const b = { id: 1, name: 'x', col: 10, row: 18, adults: 0, robots: 0, buildings: [{ def: 'solar', done: true }] }
      g.state.bases = [b as never]
      if (shield) g.state.unlocked.push('dustShield')
      // A day that lays dust down.
      while (!((weatherAt(g, 10, 18).kind.soil ?? 0) > 0)) g.state.t += g.solSeconds * 0.31
      stepWeather(g, 0.5)
      return soiling(b as never)
    }
    expect(gain(true)).toBeCloseTo(gain(false) * 0.2)
    const lists = (id: string) => world(id).researchList().some(r => r.id === 'dustShield')
    expect(lists('cold-arid-rocky')).toBe(true)
    expect(lists('ice-shell-ocean')).toBe(true)
    expect(lists('methane-sea')).toBe(false)
    expect(world('ice-shell-ocean').researchList().find(r => r.id === 'dustShield')!.name).toBe('面板除霜')
  })

  it('no world promises more light in a storm', () => {
    for (const id of Object.keys(PLANETS)) for (const r of world(id).researchList()) expect(r.effect, `${id} ${r.id}`).not.toMatch(/輸出由/)
  })
})
