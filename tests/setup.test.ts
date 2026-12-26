import { describe, expect, it } from 'vitest'
import { Game } from '../src/sim/game'
import { topSites } from '../src/sim/advisor'
import { setupLeft, setupSols, waitsFor } from '../src/sim/setup'
import { allWorks, baseWorks } from '../src/sim/works'

function landed(seed: string, people = 8, robots = 2, planetId?: string) {
  const g = new Game({ seed, missionId: 'hibernation', arrivalIncDeg: 50, planetId })
  g.landingRisk = () => 0
  g.advance(g.solSeconds * 10)
  // The ark's orbit doesn't pass near every site.
  expect(topSites(g, 8).some(s => g.foundOutpost(s.col, s.row, '新站', people, robots).ok)).toBe(true)
  for (let i = 0; i < 400 && !g.state.bases.length; i++) g.advance(g.solSeconds / 10)
  return { g, b: g.state.bases[0] }
}
const until = (g: Game, done: () => boolean, sols = 60) => { for (let i = 0; i < sols * 10 && !done(); i++) g.advance(g.solSeconds / 10) }

describe('putting an outpost up', () => {
  it('nothing stands at touchdown; the core and the array take a few sols, shown in the works list', () => {
    const { g, b } = landed('set1')
    expect(b.setup?.shelter).toBe('lander')
    expect(b.buildings.map(x => [x.def, x.done])).toEqual([['outpost', false], ['solar', false]])
    expect(g.state.saga?.done.outpost).toBeUndefined()
    const w = allWorks(g).find(p => p.key === `b:${b.id}`)!.works
    expect(w[0].name).toContain('前哨核心艙')
    // Part of the kit: nothing to call off.
    expect(w.every(x => x.uid === undefined)).toBe(true)
    expect(g.cancelBuilding(b.id, b.buildings[0].uid).ok).toBe(false)
    const t0 = g.state.t
    until(g, () => !b.setup)
    const took = (g.state.t - t0) / g.solSeconds
    expect(took).toBeGreaterThan(2.5)
    expect(took).toBeLessThan(12)
    expect(b.buildings.every(x => x.done)).toBe(true)
    g.advance(600)
    expect(g.state.saga?.done.outpost).toBeDefined()
  })

  it('the lander stays as their home until it stands, then leaves', () => {
    const { g, b } = landed('set2')
    const n = b.adults, m = g.state.missions.find(x => x.kind === 'outpost')!
    until(g, () => !b.setup || m.phase !== 'surface')
    expect(b.setup).toBeUndefined()
    expect(b.adults).toBe(n)
    until(g, () => m.phase !== 'surface', 10)
    expect(m.phase).toBe('ascent')
  })

  it('keeps everyone alive meanwhile on every world', () => {
    for (const id of ['ice-shell-ocean', 'methane-sea', 'tidally-locked', 'super-earth', 'moon-like', 'global-ocean', undefined]) {
      const { g, b } = landed(`set3${id}`, 8, 2, id), n = b.adults
      until(g, () => !b.setup)
      expect(b.setup, id).toBeUndefined()
      expect(b.adults, id).toBe(n)
    }
  }, 30_000)

  it('robots alone work slower and send the lander home at once', () => {
    const { g, b } = landed('set4', 0, 4)
    const m = g.state.missions.find(x => x.kind === 'outpost')!
    expect(waitsFor(g, m)).toBeUndefined()
    expect(setupLeft(g, b)).toBeGreaterThan(8)
    until(g, () => !b.setup, 80)
    expect(b.setup).toBeUndefined()
  })

  it('needs somebody to do the work, and says how long it takes', () => {
    const g = new Game({ seed: 'set5', missionId: 'hibernation', arrivalIncDeg: 50 })
    g.advance(g.solSeconds * 10)
    const s = topSites(g, 1)[0]
    expect(g.foundOutpost(s.col, s.row, 'x', 0, 0).ok).toBe(false)
    expect(setupSols(g, s, 0, 0)).toBe(Infinity)
    expect(setupSols(g, s, 8, 2)).toBeLessThan(setupSols(g, s, 4, 0))
  })

  it('goes on after saving and loading, and older saves have nothing to build', () => {
    const { g, b } = landed('set6')
    const h = new Game({ load: JSON.parse(g.serialize()) })
    const c = h.state.bases[0]
    expect(c.setup).toEqual(b.setup)
    until(h, () => !c.setup)
    expect(c.setup).toBeUndefined()
    expect(baseWorks(h, c).some(x => x.name.includes('核心艙'))).toBe(false)
  })
})
