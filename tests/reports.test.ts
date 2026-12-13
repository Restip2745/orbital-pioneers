import { describe, expect, it } from 'vitest'
import { Game, type UnitReport } from '../src/sim/game'
import { topSites } from '../src/sim/advisor'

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

describe('crew reports', () => {
  it('a recon team reports launch, landing, each surveyed region and the trip home', () => {
    const g = ready('rp1')
    const said = listen(g)
    const s = topSites(g, 1)[0]
    expect(g.launchRecon(s.col, s.row, 3, 2, 4).ok).toBe(true)
    const m = g.state.missions[0]
    const key = `m:${m.id}`
    expect(said.some(r => r.units.includes('ship') && r.units.includes(key))).toBe(true)
    for (let i = 0; i < 400 && g.state.missions.includes(m); i++) g.advance(1800)
    const mine = said.filter(r => r.units.includes(key))
    const steps = mine.filter(r => r.merge === `survey:${m.id}`)
    // One report per region surveyed, the first one being the landing site.
    expect(steps.length).toBe(m.surveyedN)
    expect(steps[0].text).toContain('著陸點這個區域')
    expect(mine.some(r => r.text.includes('著陸成功'))).toBe(true)
    expect(mine.some(r => r.text.includes('對接'))).toBe(true)
    for (const r of said) expect(r.text).not.toMatch(/一格|\d 格/)
  })

  it('the ark reports fab jobs starting and finishing, outposts report their construction', () => {
    const g = ready('rp2')
    const said = listen(g)
    expect(g.queueFab('product', 'probe').ok).toBe(true)
    g.advance(g.solSeconds * 30)
    const ark = said.filter(r => r.units.includes('ship'))
    expect(ark.some(r => r.text.includes('開工'))).toBe(true)
    expect(ark.some(r => r.text.includes('完成'))).toBe(true)
    const b = g.foundBase(topSites(g, 1)[0].col, topSites(g, 1)[0].row, '測試站', 6, 4, { metals: 50, polymers: 50, parts: 20, water: 20, food: 20, oxygen: 20 })
    g.state.bases.forEach(x => { x.auto = false })
    const def = g.buildableDefs().find(d => !g.canBuild(b, d.id))
    expect(def).toBeTruthy()
    expect(g.queueBuilding(b.id, def!.id).ok).toBe(true)
    g.advance(g.solSeconds * 60)
    const base = said.filter(r => r.units.includes(`b:${b.id}`))
    expect(base.some(r => r.text.includes(`${def!.name}開工`))).toBe(true)
    expect(base.some(r => r.text.includes(`${def!.name}完工`))).toBe(true)
  })
})
