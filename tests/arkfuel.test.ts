import { describe, expect, it } from 'vitest'
import { Game } from '../src/sim/game'
import { resolveEvent } from '../src/sim/events'

function withOutpost() {
  const g = new Game({ seed: 'FUEL1', missionId: 'hibernation', arrivalIncDeg: 50 })
  g.state.storms = []
  g.state.nextStormT = -1
  const b = g.foundBase(20, 18, '測試站', 10, 0, { food: 200, water: 200, oxygen: 200 })
  return { g, b }
}

describe('ark low-fuel warning', () => {
  it('warns early, then once more at the last trips, and re-arms when the tanks recover', async () => {
    const { g } = withOutpost()
    const { early, last } = g.arkFuelLines()
    expect(early).toBeGreaterThanOrEqual(0.25 * g.caps().methaloxT)
    expect(last).toBeLessThan(early)
    g.advance(g.solSeconds)
    expect(g.state.events?.some(e => e.defId === 'ark_fuel')).toBeFalsy()

    g.state.ship.stock.methalox = early * 0.9
    g.advance(g.solSeconds)
    const first = g.state.events!.find(e => e.defId === 'ark_fuel')!
    expect(first.vars.level).toBe(1)
    resolveEvent(g, first.id, 1)
    g.advance(g.solSeconds)
    expect(g.state.events?.some(e => e.defId === 'ark_fuel')).toBe(false)

    g.state.ship.stock.methalox = last * 0.8
    g.advance(g.solSeconds)
    const ev = g.state.events!.find(e => e.defId === 'ark_fuel')!
    expect(ev.vars.level).toBe(2)
    // Without a pad there is nothing to send down for: only the acknowledgement is open.
    const b = g.state.bases[0]
    const opts = (await import('../src/sim/events')).eventDef('ark_fuel')!.options(g, ev, b)
    expect(opts[0].blocked).toBeTruthy()
    resolveEvent(g, ev.id, 1)
    expect(g.state.events?.some(e => e.defId === 'ark_fuel')).toBe(false)

    g.advance(g.solSeconds * 2)
    expect(g.state.events?.some(e => e.defId === 'ark_fuel')).toBe(false)
    g.state.ship.stock.methalox = early * 2
    g.advance(g.solSeconds)
    expect(g.state.fuelWarn).toBe(0)
  })
})
