import { describe, expect, it } from 'vitest'
import { Game, type UnitReport } from '../src/sim/game'
import { topSites } from '../src/sim/advisor'
import { annexCandidates, canAnnex, levelOf, lockReason, startAnnex } from '../src/sim/hinterland'
import { routeCapacity, buildRoute, ROUTE } from '../src/sim/network'

function ready(seed: string) {
  const g = new Game({ seed, missionId: 'hibernation', arrivalIncDeg: 50 })
  g.advance(g.solSeconds * 2)
  g.state.storms = []
  g.state.nextStormT = -1
  g.landingRisk = () => 0
  return g
}

function listen(g: Game): UnitReport[] {
  const out: UnitReport[] = []
  g.onEvent = (kind, data) => { if (kind === 'report') out.push(data as UnitReport) }
  return out
}

const rich = { metals: 200, polymers: 120, parts: 80, water: 60, food: 60, oxygen: 60 }

function base(g: Game, adults: number, robots: number) {
  const s = topSites(g, 1)[0]
  const b = g.foundBase(s.col, s.row, '測試站', adults, robots, rich)
  g.state.bases.forEach(x => { x.auto = false })
  return b
}

/** Finish buildings instantly (tests the unlock logic, not construction speed). */
function put(g: Game, b: ReturnType<typeof base>, ids: string[]) {
  for (const id of ids) b.buildings.push({ uid: g.state.nextId++, def: id, progress: 1, done: true, broken: false })
}

describe('outpost levels and unlocks', () => {
  it('a new outpost is level 1 and advanced facilities are locked', () => {
    const g = ready('hl1')
    const b = base(g, 6, 2)
    expect(levelOf(b)).toBe(1)
    expect(lockReason(g, b, g.buildingDef('robotworks'))).toContain('哨站等級 3')
    expect(g.canBuild(b, 'robotworks')).toContain('需先達到')
    expect(g.canBuild(b, 'habitat')).toBe('')
    expect(canAnnex(g, b, (b.col + 1) % 72, b.row)).toContain('升格')
  })

  it('grows a level when people and facilities are there, and reports it', () => {
    const g = ready('hl2')
    const said = listen(g)
    const b = base(g, 8, 2)
    put(g, b, ['habitat', 'atmo', 'icemine', 'berm'])
    g.advance(g.solSeconds * 0.2)
    expect(levelOf(b)).toBe(2)
    expect(said.some(r => r.units.includes(`b:${b.id}`) && r.text.includes('聚落'))).toBe(true)
    // Level 3 also needs a fab.
    b.adults = 30
    put(g, b, ['habitat', 'habitat', 'greenhouse', 'solar'])
    g.advance(g.solSeconds * 0.2)
    expect(levelOf(b)).toBe(2)
    put(g, b, ['fab'])
    g.advance(g.solSeconds * 0.2)
    expect(levelOf(b)).toBe(3)
    // Levels never drop.
    b.adults = 2
    g.advance(g.solSeconds * 0.2)
    expect(levelOf(b)).toBe(3)
  })

  it('a robot works assembles robots from local stock plus one electronics module each', () => {
    const g = ready('hl3')
    const said = listen(g)
    const b = base(g, 30, 4)
    b.level = 3
    put(g, b, ['habitat', 'habitat', 'solar', 'solar', 'solar', 'fab'])
    b.items.electronics = 3
    expect(g.queueBuilding(b.id, 'robotworks').ok).toBe(true)
    b.buildings.forEach(x => { x.progress = 1; x.done = true })
    g.state.ship.stock.parts = 0
    const r0 = b.robots
    g.advance(g.solSeconds * 30)
    expect(b.robots).toBeGreaterThan(r0)
    expect(b.robots - r0).toBeLessThanOrEqual(2)
    expect(said.some(r => r.text.includes('機器人下線'))).toBe(true)
    // Out of modules: it stops and says why.
    b.items.electronics = 0
    g.advance(g.solSeconds * 30)
    expect(said.some(r => r.text.includes('組裝線停了'))).toBe(true)
  })
})

describe('hinterland', () => {
  it('a level-2 outpost annexes a neighbouring region, builds a haul road, then mines it', () => {
    const g = ready('hl4')
    const said = listen(g)
    const b = base(g, 10, 4)
    b.level = 2
    put(g, b, ['solar', 'solar', 'solar', 'habitat'])
    const cands = annexCandidates(g, b)
    expect(cands.length).toBe(8)
    const pick = cands.find(c => !c.why)!
    expect(pick).toBeTruthy()
    // Two steps out is beyond a level-2 outpost's reach.
    expect(canAnnex(g, b, (b.col + 2) % 72, b.row)).toContain('超出')
    expect(startAnnex(g, b.id, pick.col, pick.row).ok).toBe(true)
    expect(canAnnex(g, b, cands[1].col, cands[1].row)).toContain('最多')
    const a = b.annexes![0]
    expect(g.canBuild(b, 'icemine', a.id)).toContain('施工')
    for (let i = 0; i < 200 && !a.done; i++) g.advance(g.solSeconds)
    expect(a.done).toBe(true)
    expect(said.some(r => r.text.includes('道路') && r.text.includes('完工'))).toBe(true)
    // Only extraction and power go out there.
    expect(g.canBuild(b, 'habitat', a.id)).toContain('只能蓋在哨站')
    expect(g.queueBuilding(b.id, 'mine', false, a.id).ok).toBe(true)
    const site = b.buildings.find(x => x.annex === a.id)!
    for (let i = 0; i < 120 && !site.done; i++) g.advance(g.solSeconds)
    expect(site.done).toBe(true)
    expect(said.some(r => r.text.includes('腹地）完工'))).toBe(true)
    g.advance(g.solSeconds * 0.1)
    expect(b.rates.net.metals).toBeGreaterThan(0)
  })

  it('hinterland output follows the region it stands in, and a storm there stops it', () => {
    const g = ready('hl5')
    const b = base(g, 10, 4)
    b.level = 2
    put(g, b, ['solar', 'solar', 'solar', 'solar'])
    const pick = annexCandidates(g, b).find(c => !c.why)!
    startAnnex(g, b.id, pick.col, pick.row)
    const a = b.annexes![0]
    a.progress = 1; a.done = true
    b.buildings.push({ uid: g.state.nextId++, def: 'mine', progress: 1, done: true, broken: false, annex: a.id })
    g.advance(g.solSeconds * 0.05)
    const metalHere = g.tile(a.col, a.row).metal
    const out = b.rates.net.metals
    expect(out).toBeGreaterThan(0)
    // Richer ground out there gives more.
    g.tile(a.col, a.row).metal = Math.min(1, metalHere + 0.4)
    g.advance(g.solSeconds * 0.05)
    expect(b.rates.net.metals).toBeGreaterThan(out)
    // A storm over the region: hauling stops.
    const { lat, lon } = g.tileView(a.col, a.row)
    g.state.storms = [{ lat, lon, radius: 0.05, endT: g.state.t + 1e7 }]
    g.advance(g.solSeconds * 0.05)
    expect(a.cut).toBe(true)
    expect(b.rates.net.metals).toBeLessThanOrEqual(0)
  })

  it('a depot doubles route capacity', () => {
    const g = ready('hl6')
    const a = base(g, 10, 2)
    const s2 = topSites(g, 6, 2).find(x => Math.abs(x.col - a.col) + Math.abs(x.row - a.row) > 1 && Math.abs(x.col - a.col) < 4)
    const other = s2 ? g.foundBase(s2.col, s2.row, '乙站', 6, 2, rich) : g.foundBase((a.col + 3) % 72, a.row, '乙站', 6, 2, rich)
    buildRoute(g, a.id, other.id)
    const r = g.state.routes![0]
    expect(routeCapacity(g, r)).toBe(ROUTE.capacityT)
    put(g, a, ['depot'])
    expect(routeCapacity(g, r)).toBe(ROUTE.capacityT * 2)
  })
})
