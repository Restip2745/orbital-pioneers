import { describe, expect, it } from 'vitest'
import { autoplay } from '../src/sim/autoplayer'

describe('auto-player', () => {
  it('founds an outpost and keeps a report', () => {
    const r = autoplay('AUTO1', { sols: 40, sampleEvery: 10 })
    expect(r.milestones.outpost).toBeLessThan(20)
    expect(r.final.bases).toBeGreaterThanOrEqual(1)
    expect(r.timeline.length).toBeGreaterThanOrEqual(4)
    expect(r.final.ground).toBeGreaterThan(0)
  })
})
