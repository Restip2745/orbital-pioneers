import { describe, expect, it } from 'vitest'
import { Game } from '../src/sim/game'
import { topSites } from '../src/sim/advisor'

/** Fly 10 t of metal to an outpost on a landing that is certain to go wrong. */
function crash(seed: string, planetId?: string) {
  const g = new Game({ seed, missionId: 'hibernation', arrivalIncDeg: 50, planetId })
  g.advance(3600)
  const s = topSites(g, 1)[0]
  const b = g.foundBase(s.col, s.row, '新曙光', 4, 2, { food: 5, water: 5, oxygen: 5 })
  const landers = g.state.ship.landers
  const r = g.transport(b.id, { colonists: 0, crew: 0, robots: 0, embryos: 0, stock: { metals: 10 }, items: {} })
  expect(r.ok).toBe(true)
  g.landingRisk = () => 1
  const m = g.state.missions[0]
  const log: string[] = []
  let gained = 0
  g.onEvent = (kind, data) => {
    if (kind === 'log') log.push((data as { text: string }).text)
    if (kind === 'unloaded') gained = m.payload.stock.metals ?? 0
  }
  for (let i = 0; i < 200 && !m.delivered; i++) g.advance(1800)
  return { g, landers, log, gained }
}

describe('a supply lander that crashes at an outpost', () => {
  for (const planetId of [undefined, 'global-ocean']) {
    it(`reports what was saved and lost, never a normal delivery (${planetId ?? 'default'})`, () => {
      const seen = new Set<boolean>()
      for (let k = 0; k < 12 && seen.size < 2; k++) {
        const { g, landers, log, gained } = crash(`crash${k}`, planetId)
        const wrecked = g.state.ship.landers < landers
        seen.add(wrecked)
        const text = log.join('\n')
        expect(gained).toBeCloseTo(5)
        expect(text).toContain('登陸失敗')
        expect(text).toContain(wrecked ? '登陸艇全毀' : '登陸艇受損但仍可升空')
        expect(text).toContain('救回 5.0 t 物資，另外 5.0 t 物資損失')
        expect(text).not.toContain('貨物已在')
        // Nobody was aboard, so no casualties are listed.
        expect(text).not.toContain('罹難')
      }
      expect(seen.size).toBe(2)
    })
  }
})
