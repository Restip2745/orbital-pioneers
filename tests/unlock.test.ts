import { describe, expect, it } from 'vitest'
import { Game } from '../src/sim/game'
import { FEATURES, introducer, stepUnlocks, unlocked } from '../src/sim/unlock'
import { introBody, introView } from '../src/ui/intro'
import { stepBudget } from '../src/sim/budget'
import { PLANETS } from '../src/data/registry'

const stock = { metals: 50, water: 50, food: 20, oxygen: 20 }
function world(planetId?: string) {
  const g = new Game({ seed: 'UNLOCK', missionId: 'hibernation', arrivalIncDeg: 30, planetId })
  g.stopOnDecisions = false
  return g
}
const wait = (g: Game, sols: number) => { g.state.t += sols * g.solSeconds }

describe('features that open as the colony grows', () => {
  it('starts with none of them, and opens each once there is a use for it', () => {
    const g = world()
    stepUnlocks(g)
    expect(g.state.features).toEqual([])
    const a = g.foundBase(20, 14, '甲', 6, 2, stock)
    stepUnlocks(g)
    expect(g.state.featureNews).toBe('requests')
    expect(unlocked(g, 'policy')).toBe(false)
    expect(unlocked(g, 'network')).toBe(false)
    g.state.featureNews = undefined
    a.adults = 12
    wait(g, 21)
    stepUnlocks(g)
    expect(g.state.featureNews).toBe('telescope')
    g.state.featureNews = undefined
    wait(g, 1.1)
    stepUnlocks(g)
    expect(g.state.featureNews).toBe('policy')
    // One introduction at a time, a sol apart.
    g.state.featureNews = undefined
    stepUnlocks(g)
    expect(g.state.featureNews).toBeUndefined()
    wait(g, 1.1)
    stepUnlocks(g)
    expect(g.state.featureNews).toBe('sharing')
  })

  it('lets the lift allocation introduce itself before the roads between outposts', () => {
    const g = world()
    g.foundBase(20, 14, '甲', 5, 2, stock)
    g.state.features = ['requests']
    g.foundBase(24, 14, '乙', 5, 2, stock)
    stepBudget(g)
    stepUnlocks(g)
    expect(unlocked(g, 'lift')).toBe(true)
    expect(g.state.featureNews).toBeUndefined()
    g.state.budget!.news = undefined
    stepUnlocks(g)
    expect(g.state.featureNews).toBe('network')
  })

  it('opens the policy tab with a crisis, which has a dialog of its own', () => {
    const g = world()
    g.foundBase(20, 14, '甲', 2, 2, stock)
    g.state.crisis = { phase: 'warn' } as never
    stepUnlocks(g)
    expect(unlocked(g, 'policy')).toBe(true)
    expect(g.state.featureNews).toBe('requests')
  })

  it('an older save keeps what it already uses, with no introductions', () => {
    const g = world()
    g.foundBase(20, 14, '甲', 14, 2, stock)
    g.foundBase(24, 14, '乙', 6, 2, stock)
    wait(g, 30)
    const old = structuredClone(g.state)
    delete old.features
    const back = new Game({ load: old })
    expect(back.state.features).toEqual(['requests', 'telescope', 'policy', 'sharing', 'network'])
    stepUnlocks(back)
    expect(back.state.featureNews).toBeUndefined()
  })

  it('always has someone to introduce it, in words that fit the planet', () => {
    for (const id of Object.keys(PLANETS)) {
      const g = world(id)
      g.foundBase(20, 14, '甲', 14, 2, stock)
      g.foundBase(24, 14, '乙', 6, 2, stock)
      wait(g, 30)
      expect(introducer(g, 'lift').who).toBeTruthy()
      for (const f of FEATURES) {
        const v = introView(g, f.id as never)
        expect(v.who, `${id} ${f.id}`).toBeTruthy()
        expect(g.loc(v.say + introBody(v))).not.toMatch(/undefined|NaN/)
      }
    }
  })
})
