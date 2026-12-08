import { describe, expect, it } from 'vitest'
import { Game } from '../src/sim/game'
import { MISSION_PROFILES, getTier } from '../src/data/registry'
import { blueprintOf, blueprintStats } from '../src/sim/blueprint'
import { topSites } from '../src/sim/advisor'

describe('modular ark', () => {
  it('every preset blueprint fits its slots, mass, power and holds', () => {
    for (const p of MISSION_PROFILES) {
      const st = blueprintStats(blueprintOf(p), getTier(p.tier))
      expect(st.errors, p.id).toEqual([])
      console.log(p.id, Math.round(st.massT), 't', Math.round(st.standbyKw), 'kW', Math.round(st.deltaV), 'm/s', st.caps.slotsUsed)
    }
  })

  it('catches an overloaded blueprint', () => {
    const bp = blueprintOf(MISSION_PROFILES[0])
    bp.modules = bp.modules.filter(m => m !== 'cargo')
    bp.stasis = 2000
    const st = blueprintStats(bp, getTier('tier1'))
    expect(st.errors.length).toBeGreaterThanOrEqual(2)
  })

  it('satellite payloads deploy on arrival; a custom ark starts as loaded', () => {
    const g = new Game({ seed: 'm1', missionId: 'science', arrivalIncDeg: 50 })
    expect(g.state.ship.facilities).toContain('relay')
    expect(g.state.ship.facilities).toContain('weathersat')
    expect(g.state.ship.modules).not.toContain('satRelay')
    const bp = blueprintOf(MISSION_PROFILES[0])
    bp.modules = [...bp.modules.slice(0, -1), 'medbay']
    bp.robots = 10
    const c = new Game({ seed: 'm2', missionId: 'hibernation', arrivalIncDeg: 50, blueprint: bp })
    expect(c.state.ship.robots).toBe(10)
    expect(c.caps().medical).toBe(true)
  })

  it('fab lines need their modules; new modules are built in orbit and can be stripped', () => {
    const g = new Game({ seed: 'm3', missionId: 'rush', arrivalIncDeg: 50 })
    expect(g.queueFab('product', 'robot').ok).toBe(false)
    const f = new Game({ seed: 'm4', missionId: 'factory', arrivalIncDeg: 50 })
    expect(f.queueModule('cargo').ok).toBe(false) // slots full
    expect(f.removeModule('medbay').ok).toBe(true)
    expect(f.queueModule('lab').ok).toBe(true)
    f.advance(f.solSeconds * 14)
    expect(f.state.ship.modules).toContain('lab')
    expect(f.removeModule('stasis').ok).toBe(false) // sleepers aboard
  })

  it('a farm grows food on the ship', () => {
    const g = new Game({ seed: 'm5', missionId: 'hibernation', arrivalIncDeg: 50 })
    const h = new Game({ seed: 'm5', missionId: 'rush', arrivalIncDeg: 50 })
    const f0 = g.state.ship.stock.food, h0 = h.state.ship.stock.food
    g.advance(g.solSeconds * 5); h.advance(h.solSeconds * 5)
    expect(g.state.ship.stock.food - f0).toBeGreaterThan(h.state.ship.stock.food - h0)
  })

  it('a lander brings base materials up to the ark', () => {
    const g = new Game({ seed: 'm6', missionId: 'hibernation', arrivalIncDeg: 50 })
    g.advance(g.solSeconds * 2)
    g.state.storms = []; g.state.nextStormT = -1
    g.landingRisk = () => 0
    const s = topSites(g, 1)[0]
    const b = g.foundBase(s.col, s.row, '上行', 10, 2, { metals: 50, methalox: 200 })
    g.state.ship.stock.metals = 100
    expect(g.launchUplift(b.id, { metals: 15 })).toMatchObject({ ok: true })
    for (let i = 0; i < 400 && g.state.missions.length; i++) g.advance(1800)
    expect(g.state.ship.stock.metals).toBeGreaterThan(110)
  })
})
