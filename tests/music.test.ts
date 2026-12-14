import { describe, expect, it } from 'vitest'
import { STAGES, stageFor } from '../src/audio/stages'
import { MILESTONES } from '../src/sim/saga'

describe('music stages', () => {
  it('starts with orbital survey before any milestone', () => {
    expect(stageFor({}).id).toBe(STAGES[0].id)
  })
  it('moves on with the milestones and never goes back', () => {
    const done: Record<string, number> = {}
    let last = 0
    for (const m of MILESTONES) {
      done[m.id] = 1
      const i = STAGES.indexOf(stageFor(done))
      expect(i).toBeGreaterThanOrEqual(last)
      last = i
    }
    expect(last).toBe(STAGES.length - 1)
  })
  it('only names real milestones and has sane loops', () => {
    const ids = new Set(MILESTONES.map(m => m.id))
    for (const s of STAGES) {
      for (const id of s.after) expect(ids.has(id)).toBe(true)
      expect(s.loopEnd - s.loopStart).toBeGreaterThan(30)
      expect(s.bpm).toBeGreaterThan(40)
    }
  })
})
