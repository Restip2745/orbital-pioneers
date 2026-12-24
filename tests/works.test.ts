import { describe, expect, it } from 'vitest'
import { Game } from '../src/sim/game'
import { topSites } from '../src/sim/advisor'
import { createYard, segments } from '../src/sim/shipyard'
import { allWorks, arkWorks, baseWorks, yardWorks } from '../src/sim/works'

const rich = { metals: 300, polymers: 200, parts: 120, water: 60, food: 60, oxygen: 60 }

function ready(seed: string) {
  const g = new Game({ seed, missionId: 'hibernation', arrivalIncDeg: 50 })
  g.advance(g.solSeconds * 2)
  g.state.storms = []
  g.state.nextStormT = -1
  g.landingRisk = () => 0
  return g
}

function base(g: Game, adults: number, robots: number, i = 0) {
  const s = topSites(g, 3)[i]
  const b = g.foundBase(s.col, s.row, `測試站${i}`, adults, robots, rich)
  b.auto = false
  g.advance(3600)
  return b
}

describe('construction list', () => {
  it('shows as many outpost sites at work as there are crews, the rest queued, plans last', () => {
    const g = ready('wk1')
    const b = base(g, 6, 2)
    for (let i = 0; i < 4; i++) expect(g.queueBuilding(b.id, 'berm').ok).toBe(true)
    g.planBuilding(b.id, 'habitat')
    const w = baseWorks(g, b)
    const crews = g.buildCrews(b)
    expect(crews).toBeLessThan(4)
    expect(w.map(x => x.state)).toEqual([...Array(4).keys()].map(i => (i < crews ? 'active' : 'queued')).concat('plan' as never))
    expect(w[0].uid).toBe(b.buildings.find(x => !x.done)!.uid)
  })

  it('tells about how long a site still takes', () => {
    const g = ready('wk2')
    const b = base(g, 6, 2)
    g.queueBuilding(b.id, 'berm')
    const sols = baseWorks(g, b)[0].sols!
    expect(sols).toBeGreaterThan(0)
    const uid = baseWorks(g, b)[0].uid
    const t0 = g.state.t
    g.stopOnDecisions = false
    while (!b.buildings.find(x => x.uid === uid)!.done && g.state.t - t0 < sols * 5 * g.solSeconds) g.advance(1800)
    const took = (g.state.t - t0) / g.solSeconds
    expect(took).toBeGreaterThan(sols * 0.6)
    expect(took).toBeLessThan(sols * 1.7)
  })

  it('lists a route at both of its ends', () => {
    const g = ready('wk3')
    const a = base(g, 6, 4), b = base(g, 6, 4, 1)
    g.state.routes = [{ id: 99, a: a.id, b: b.id, km: 300, labor: 100, progress: 0.25, done: false } as never]
    expect(baseWorks(g, a)[0]).toMatchObject({ name: '車隊路線 → 測試站1', progress: 0.25 })
    expect(baseWorks(g, b)[0]).toMatchObject({ name: '車隊路線 → 測試站0', progress: 0.25 })
  })

  it('runs one ark job per line and names what stops it', () => {
    const g = ready('wk4')
    const sh = g.state.ship
    sh.fabQueue = [{ id: 'parts', kind: 'product', progress: 0.5 }, { id: 'probe', kind: 'product', progress: 0 }, { id: 'robot', kind: 'product', progress: 0 }]
    sh.modules = ['printer', 'assembly', ...sh.modules]
    const w = arkWorks(g)
    expect(w[0].name).toBe('零件')
    expect(w[1].state).toBe('queued')
    expect(w[2].state).not.toBe('queued')
    sh.powerUse = sh.powerGen + 1
    expect(arkWorks(g)[0].state).toBe('stopped')
  })

  it('shows the second ark, waiting for materials or people', () => {
    const g = ready('wk5')
    const y = createYard(g)
    expect(yardWorks(g)[0]).toMatchObject({ state: 'stopped', why: '等材料' })
    y.segments[segments(g)[0].id] = 0.4
    expect(yardWorks(g)[0]).toMatchObject({ state: 'stopped', why: '人手不足', progress: 0.4 })
    y.crew = 12
    expect(yardWorks(g)[0].sols).toBeCloseTo(0.6 * segments(g)[0].sols)
    expect(allWorks(g).map(p => p.key)).toEqual(['yard'])
  })
})
