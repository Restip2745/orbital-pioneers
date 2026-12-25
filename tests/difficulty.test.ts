import { describe, expect, it } from 'vitest'
import { FACTORS, GRADE_NAMES, LEVEL_NAMES } from '../src/data/difficulty'
import { DEFAULT_PLANET, PLANETS } from '../src/data/registry'
import { Game } from '../src/sim/game'
import { difficultyFactors, difficultyLine, difficultyPips } from '../src/ui/difficulty'

const filled = (html: string) => html.match(/class="on"/g)?.length ?? 0

describe('difficulty of the destinations', () => {
  it('shows every world its own grade, in marks and in words', () => {
    for (const p of Object.values(PLANETS)) {
      const d = p.difficulty
      expect(filled(difficultyLine(d)), p.id).toBe(d.level)
      expect(filled(difficultyPips(d)), p.id).toBe(d.level)
      expect(difficultyLine(d)).toContain(LEVEL_NAMES[d.level])
      expect(filled(difficultyFactors(d)), p.id).toBe(FACTORS.reduce((a, f) => a + d[f.key], 0))
      for (const f of FACTORS) expect(difficultyFactors(d)).toContain(`<small>${f.name}</small>`)
      for (const f of FACTORS) expect(difficultyFactors(d)).toContain(GRADE_NAMES[d[f.key]])
    }
  })

  it('gives nothing away about an unknown world', () => {
    expect(filled(difficultyLine(null))).toBe(0)
    expect(difficultyLine(null)).toContain('未知')
  })

  it('does not start a new player on a hard world by default', () => {
    expect(PLANETS[DEFAULT_PLANET].difficulty.level).toBeLessThanOrEqual(2)
  })

  // The one factor that can be worked out from the rules: how many empty round trips the full tanks give.
  it('grades the way to orbit in the order of the lander trips the tanks hold', () => {
    const trips = (id: string) => {
      const g = new Game({ seed: 'BAL001', missionId: 'hibernation', arrivalIncDeg: 55, planetId: id })
      return g.state.ship.stock.methalox / g.landerEstimate(20, 14, 0).total
    }
    const worlds = Object.values(PLANETS).map(p => ({ id: p.id, lift: p.difficulty.lift, trips: trips(p.id) }))
    for (const a of worlds) for (const b of worlds) if (a.lift < b.lift) expect(a.trips, `${a.id} > ${b.id}`).toBeGreaterThan(b.trips)
  })
})
