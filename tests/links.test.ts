import { describe, expect, it } from 'vitest'
import { OFFLINE_ROBOT_EFF, agiCut, agiFraction, inContact } from '../src/sim/comms'
import { Game } from '../src/sim/game'
import { Terrain } from '../src/sim/terrain'
import type { BaseState } from '../src/sim/state'

/** Two outposts 1–2 regions apart under a relay satellite, in clear skies. */
function linked(seed = 'link1') {
  const g = new Game({ seed, missionId: 'hibernation', arrivalIncDeg: 50 })
  const stock = { metals: 60, polymers: 20, parts: 15, water: 20, food: 5, oxygen: 5 }
  const a = g.foundBase(10, 16, '甲', 10, 40, { ...stock })
  const b = g.foundBase(12, 16, '乙', 6, 4, { ...stock })
  g.setAuto(a.id, false)
  g.setAuto(b.id, false)
  g.state.ship.facilities.push('relay')
  g.state.storms = []
  g.state.nextStormT = -1
  return { g, a, b }
}

const stormAt = (g: Game, b: BaseState) => {
  const c = Terrain.center(b.col, b.row)
  // Small enough to miss the outpost next door.
  g.state.storms = [{ id: 1, lat: c.lat, lon: c.lon, radius: 0.03, maxRadius: 0.03, startT: g.state.t - 1e6, endT: g.state.t + 1e7, vLat: 0, vLon: 0 }]
}
const tower = (b: BaseState, uid: number) => b.buildings.push({ uid, def: 'commtower', progress: 1, done: true, broken: false })

describe("the AGI's link to the outposts", () => {
  it('a storm cuts it even under a relay satellite, and the robots slow down', () => {
    const { g, a, b } = linked()
    expect(agiFraction(g, a)).toBe(1)
    g.computeRates(a, 0)
    const before = a.rates.labor
    stormAt(g, a)
    expect(agiCut(g, a)).toBe('沙塵暴')
    expect(agiFraction(g, a)).toBe(0)
    expect(agiCut(g, b)).toBe('')
    g.computeRates(a, 0)
    expect(a.rates.labor).toBeLessThan(before * (OFFLINE_ROBOT_EFF + 0.1))
    // Text still gets through: reports and requests go on.
    expect(inContact(g, a)).toBe(true)
  })

  it('towers lead the link in from an outpost with clear skies', () => {
    const { g, a, b } = linked()
    stormAt(g, a)
    tower(a, 9001)
    expect(agiFraction(g, a)).toBe(0)
    tower(b, 9002)
    expect(agiFraction(g, a)).toBe(1)
    expect(agiCut(g, a)).toBe('')
  })

  it('is said once when it goes and once when it is back', () => {
    const { g, a } = linked()
    const said: string[] = []
    g.onEvent = (k, d) => { if (k === 'report') said.push((d as { text: string }).text) }
    stormAt(g, a)
    g.advance(g.solSeconds * 1)
    expect(a.localModels).toBe('沙塵暴')
    expect(said.filter(x => x.includes('本地模型'))).toHaveLength(1)
    g.state.storms = []
    g.advance(g.solSeconds * 1)
    expect(a.localModels).toBeUndefined()
    expect(said.filter(x => x.includes('重新連上'))).toHaveLength(1)
  })
})
