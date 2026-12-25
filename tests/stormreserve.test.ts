import { describe, expect, it } from 'vitest'
import { Game } from '../src/sim/game'
import { baseAdvice } from '../src/sim/advisor'
import { forecastReserve, longStorm, stepReserve, stormReserve } from '../src/sim/stormreserve'
import { PLANETS } from '../src/data/registry'

function outpost(people: number, planetId = 'cold-arid-rocky') {
  const g = new Game({ seed: 'RESERVE', missionId: 'hibernation', arrivalIncDeg: 30, planetId })
  g.stopOnDecisions = false
  g.state.storms = []
  g.state.nextStormT = -1
  const b = g.foundBase(20, 14, '甲', people, 6, { metals: 60, polymers: 40, parts: 30, water: 50, food: 1, oxygen: 1 })
  g.computeRates(b, 0)
  return { g, b }
}
const said = (g: Game) => g.state.log.filter(l => l.text.includes('撐不過一場長沙塵暴')).length

describe('stores for a long storm', () => {
  it('says what runs out first, and changes nothing by asking', () => {
    const { g, b } = outpost(40)
    const before = JSON.stringify(g.state)
    const r = stormReserve(g, b)!
    expect(r.ok).toBe(false)
    expect(r.sols).toBe(60)
    expect(r.lack.map(x => x.lasts)).toEqual([...r.lack.map(x => x.lasts)].sort((x, y) => x - y))
    expect(forecastReserve(g, b)!.text).toContain('用完')
    expect(JSON.stringify(g.state)).toBe(before)
    expect(g.stormPreview).toBe(false)
  })

  it('is satisfied once enough is stored and life support has power', () => {
    const { g, b } = outpost(40)
    const r = stormReserve(g, b)!
    for (const x of r.lack) b.stock[x.k] += x.short + 0.01
    expect(stormReserve(g, b)!.lack).toEqual([])
    expect(forecastReserve(g, { ...b, stock: { ...b.stock, food: 0 } })).not.toBeNull()
  })

  it('keeps quiet about small outposts, during a storm, and where there are no storms', () => {
    expect(stormReserve(...pair(outpost(6)))).toBeNull()
    const o = outpost(40)
    o.b.rates.inStorm = true
    expect(stormReserve(...pair(o))).toBeNull()
    for (const p of Object.values(PLANETS)) if (!p.dustStormChance) expect(longStorm(outpost(6, p.id).g)).toBe(0)
  })

  it('the AGI says it once, and again only after the outpost had caught up', () => {
    const { g, b } = outpost(40)
    const later = () => { g.state.t += g.solSeconds * 2; stepReserve(g) }
    stepReserve(g)
    later()
    expect(said(g)).toBe(1)
    const keep = { ...b.stock }
    b.stock.food = b.stock.oxygen = b.stock.water = 500
    b.buildings.push(...Array.from({ length: 12 }, (_, i) => ({ uid: 9000 + i, def: 'solar', done: true } as never)))
    later()
    expect(stormReserve(g, b)!.ok).toBe(true)
    Object.assign(b.stock, keep)
    later()
    expect(said(g)).toBe(2)
  })

  it('the advice covers it, and asks for nobody new until it is settled', () => {
    const { g, b } = outpost(40)
    const list = baseAdvice(g, b)
    expect(list.some(a => a.why.includes('沙塵暴最長約 60 sol') || a.why.includes('長沙塵暴中'))).toBe(true)
    expect(list.some(a => a.transport === 'people')).toBe(false)
  })

  it('names a building once in a delivery, but ships materials for each one asked for', () => {
    const { g, b } = outpost(40)
    Object.assign(b.stock, { metals: 0, polymers: 0, parts: 0 })
    const a = baseAdvice(g, b).find(x => x.waitingIds)!
    expect(new Set(a.waitingFor).size).toBe(a.waitingFor!.length)
    expect(a.waitingIds!.length).toBeGreaterThan(a.waitingFor!.length)
  })
})

function pair(o: { g: Game; b: Game['state']['bases'][number] }): [Game, typeof o.b] { return [o.g, o.b] }
