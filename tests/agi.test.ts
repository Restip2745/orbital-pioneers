import { describe, expect, it } from 'vitest'
import { Game } from '../src/sim/game'
import { AGI } from '../src/data/agi'
import { TILE_COLS } from '../src/sim/terrain'
import { PLANETS } from '../src/data/registry'
import { eventDef, eventReporter, startFuelWarning } from '../src/sim/events'
import { introducer } from '../src/sim/unlock'
import { arkLandingCheck } from '../src/sim/landing'
import { firstToRunOut, forecastArkLanding, forecastDelivery, forecastOutpost, forecastProbe, forecastRecon, forecastRescue, forecastStores, forecastStorm } from '../src/sim/forecast'
import { briefingPages } from '../src/ui/briefing'
import { face, talkingFace } from '../src/ui/faces'
import type { TransportPayload } from '../src/sim/state'

const world = (planetId?: string) => new Game({ seed: 'AGI', missionId: 'hibernation', arrivalIncDeg: 50, planetId })
const load = (o: Partial<TransportPayload> = {}): TransportPayload => ({ colonists: 0, crew: 0, robots: 0, embryos: 0, stock: {}, items: {}, ...o })

describe('the ark AGI', () => {
  it('is drawn as a light pattern, not a generated face', () => {
    expect(talkingFace(AGI)).toContain('agi-mark')
    expect(face(AGI)).toContain('agi')
  })

  it('gives the figures and warnings; people keep what happens where they are', () => {
    const g = world()
    const b = g.foundBase(20, 14, '甲', 6, 2, { food: 20, water: 20, oxygen: 20 })
    expect(introducer(g, 'requests').who).toBe(AGI)
    expect(introducer(g, 'lift').who).toBe(AGI)
    expect(introducer(g, 'policy').who).not.toBe(AGI)
    expect(introducer(g, 'network').who).not.toBe(AGI)
    startFuelWarning(g, b, 1, 20)
    const ev = g.state.events!.find(e => e.defId === 'ark_fuel')!
    expect(eventReporter(g, ev, b)).toBe(AGI)
    expect(eventDef('ark_fuel')!.text(g, ev, b)).not.toContain('回報')
    expect(briefingPages(g).map(p => !!p.agi)).toEqual([false, true, false])
  })
})

describe('forecasts', () => {
  it('names the store that runs out first, and counts who and what a delivery brings', () => {
    const g = world()
    const b = g.foundBase(20, 14, '甲', 4, 0, { food: 100, water: 100, oxygen: 1 })
    b.rates.net = { ...b.rates.net, food: -0.0024, water: -0.002, oxygen: -0.1 }
    expect(firstToRunOut(g, b)).toEqual({ k: 'oxygen', sols: 10 })
    expect(firstToRunOut(g, b, load({ stock: { oxygen: 1 } }))!.sols).toBeCloseTo(20)
    expect(firstToRunOut(g, b, load({ colonists: 8 }))!.sols).toBeLessThan(10)
    expect(forecastStores(g, b)?.text).toContain('氧氣')
    b.rates.net = { ...b.rates.net, food: 1, water: 1, oxygen: 1 }
    expect(firstToRunOut(g, b)).toBeNull()
    expect(forecastStores(g, b)).toBeNull()
  })

  it('is surer of ground that has been checked, and never gives hidden ground away', () => {
    const g = world()
    const i = 14 * TILE_COLS + 20
    g.state.surveyed[i] = 0
    expect(forecastOutpost(g, 20, 14, 8).sure).toBe('mid')
    const p = forecastProbe(g, 20, 14)!
    expect(p.text).toContain(`${Math.round(g.landingRisk(20, 14) * 100)}%`)
    g.state.surveyed[i] = 1
    expect(forecastOutpost(g, 20, 14, 8).sure).toBe('high')
    expect(forecastProbe(g, 20, 14)).toBeNull()
  })

  it('advises leaving when the stores cannot outlast a storm', () => {
    const g = world()
    const m = { payload: load({ crew: 2 }), supplyUntil: g.state.t + 5 * g.solSeconds } as never
    expect(forecastStorm(g, m)!.text).toContain('建議撤退')
  })

  it('reads well on every world', () => {
    for (const id of Object.keys(PLANETS)) {
      const g = world(id)
      const b = g.foundBase(20, 14, '甲', 6, 2, { food: 5, water: 5, oxygen: 5 })
      const all = [
        forecastProbe(g, 30, 14), forecastRecon(g, 30, 14, 2, ['地質官'], 5), forecastOutpost(g, 30, 14, 8), forecastOutpost(g, 30, 14, 0),
        forecastDelivery(g, b, load({ colonists: 4, stock: { food: 2 } })), forecastStores(g, b),
        forecastRescue(g, { id: 1, col: 30, row: 14, crew: 2, colonists: 0, robots: 0, t: 0, until: g.state.t + 8 * g.solSeconds }),
        forecastArkLanding(g, arkLandingCheck(g, 30, 14)),
      ]
      for (const f of all) if (f) expect(g.loc(f.text + f.why), id).not.toMatch(/undefined|NaN|Infinity|-\d/)
    }
  })
})
