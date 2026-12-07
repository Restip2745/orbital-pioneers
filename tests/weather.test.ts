import { describe, expect, it } from 'vitest'
import { Game } from '../src/sim/game'
import { Terrain } from '../src/sim/terrain'
import { DEG } from '../src/sim/geo'
import { topSites } from '../src/sim/advisor'

function stormOver(g: Game, col: number, row: number, sols = 30, radiusDeg = 25) {
  const c = Terrain.center(col, row)
  g.state.storms.push({ id: 9000 + g.state.storms.length, lat: c.lat, lon: c.lon, radius: radiusDeg * DEG, maxRadius: radiusDeg * DEG, startT: g.state.t - g.solSeconds, endT: g.state.t + sols * g.solSeconds, vLat: 0, vLon: 0 })
}

describe('dust storms', () => {
  it('drift with the wind and are seen from orbit', () => {
    const g = new Game({ seed: 'wx1', missionId: 'hibernation', arrivalIncDeg: 50 })
    g.state.storms.push({ id: 77, lat: 0, lon: 1, radius: 0.3, maxRadius: 0.4, startT: 0, endT: 40 * g.solSeconds, vLat: 0, vLon: 2 * DEG })
    g.advance(g.solSeconds * 3)
    const st = g.state.storms.find(x => x.id === 77)!
    expect(st.lon).toBeGreaterThan(1 + 5 * DEG)
    expect(g.state.stormObs?.some(o => o.id === 77)).toBe(true)
  })

  it('a weather satellite keeps every storm fresh', () => {
    const g = new Game({ seed: 'wx2', missionId: 'hibernation', arrivalIncDeg: 50 })
    g.state.ship.facilities.push('weathersat')
    expect(g.hasWeatherSat).toBe(true)
    g.state.storms.push({ id: 78, lat: -0.5, lon: 4, radius: 0.3, maxRadius: 0.3, startT: 0, endT: 40 * g.solSeconds, vLat: 0, vLon: DEG })
    g.advance(600)
    const o = g.state.stormObs!.find(x => x.id === 78)!
    expect(g.state.t - o.t).toBeLessThan(3601)
  })

  it('landers wait in orbit for a storm to clear, and cannot lift off in one', () => {
    const g = new Game({ seed: 'wx3', missionId: 'hibernation', arrivalIncDeg: 50 })
    g.advance(g.solSeconds * 3)
    const s = topSites(g, 1)[0]
    stormOver(g, s.col, s.row, 2)
    expect(g.launchRecon(s.col, s.row, 1, 1, 1).ok).toBe(true)
    const m = g.state.missions[0]
    g.advance(g.solSeconds * 0.5)
    expect(m.phase).toBe('descent')
    expect(m.stormHold).toBe(true)
    g.advance(g.solSeconds * 2.5)
    expect(['surface', 'ascent']).toContain(m.phase)
  })

  it('a recon team can be recalled, but not out of a storm, and runs out of supplies if pinned down', () => {
    const g = new Game({ seed: 'wx4', missionId: 'hibernation', arrivalIncDeg: 50 })
    g.advance(g.solSeconds * 3)
    const s = topSites(g, 1)[0]
    expect(g.launchRecon(s.col, s.row, 1, 2, 3).ok).toBe(true)
    const m = g.state.missions[0]
    for (let i = 0; i < 120 && m.phase !== 'surface'; i++) g.advance(1800)
    expect(m.phase).toBe('surface')
    stormOver(g, s.col, s.row, 40)
    expect(g.recallRecon(m.id).ok).toBe(false)
    g.advance(g.solSeconds * 8)
    expect(m.phase).toBe('surface')
    expect(m.payload.crew).toBe(0)
  })

  it('warns a team in a storm path and the recall brings them home early', () => {
    const g = new Game({ seed: 'wx5', missionId: 'hibernation', arrivalIncDeg: 50 })
    g.advance(g.solSeconds * 3)
    const s = topSites(g, 1)[0]
    expect(g.launchRecon(s.col, s.row, 1, 1, 5).ok).toBe(true)
    const m = g.state.missions[0]
    for (let i = 0; i < 120 && m.phase !== 'surface'; i++) g.advance(1800)
    const c = Terrain.center(s.col, s.row)
    // A storm just west of the team, blowing east.
    g.state.ship.facilities.push('weathersat')
    g.state.storms.push({ id: 99, lat: c.lat, lon: c.lon - 30 * DEG, radius: 20 * DEG, maxRadius: 20 * DEG, startT: g.state.t - 10 * g.solSeconds, endT: g.state.t + 30 * g.solSeconds, vLat: 0, vLon: 5 * DEG })
    g.advance(3600)
    expect(g.state.stormAlerts).toContain(m.id)
    expect(g.recallRecon(m.id).ok).toBe(true)
    const crew = g.state.ship.crew
    for (let i = 0; i < 20 && g.state.missions.length; i++) g.advance(1800)
    expect(g.state.missions.length).toBe(0)
    expect(g.state.ship.crew).toBe(crew + 1)
  })

  it('the first storm forms early under the ship and is announced', () => {
    const g = new Game({ seed: 'wx-first', missionId: 'hibernation', arrivalIncDeg: 50 })
    g.stopOnDecisions = true
    for (let i = 0; i < 40 && !(g.state.stormNews ?? []).length; i++) { g.interrupted = false; g.advance(g.solSeconds * 0.25) }
    expect(g.state.t / g.solSeconds).toBeLessThan(8)
    expect(g.state.stormNews!.length).toBe(1)
    expect(g.state.stormObs!.length).toBeGreaterThan(0)
    expect(g.state.nextStormT).toBe(-1)
    // Turning announcements off keeps them in the log only.
    const h = new Game({ seed: 'wx-first', missionId: 'hibernation', arrivalIncDeg: 50 })
    h.state.stormNotify = 'off'
    h.advance(h.solSeconds * 8)
    expect(h.state.stormNews ?? []).toHaveLength(0)
    expect(h.state.stormObs!.length).toBeGreaterThan(0)
  })
})
