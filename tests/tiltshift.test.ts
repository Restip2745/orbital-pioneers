import { describe, expect, it } from 'vitest'
import { tiltBand } from '../src/render/tiltShift'

const DEG = Math.PI / 180

describe('tilt-shift focus band', () => {
  it('is fully in at the opening view and centred on the unit', () => {
    const b = tiltBand(0.5, 0.55, 35 * DEG, 1)
    expect(b.amount).toBe(1)
    expect(b.y).toBe(0.5)
    expect(b.half).toBeGreaterThan(0.2)
  })

  it('fades out when zoomed away or looking straight down', () => {
    expect(tiltBand(0.5, 0.1, 35 * DEG, 2.5).amount).toBeGreaterThan(0)
    expect(tiltBand(0.5, 0.1, 35 * DEG, 2.5).amount).toBeLessThan(1)
    expect(tiltBand(0.5, 0.1, 35 * DEG, 4).amount).toBe(0)
    expect(tiltBand(0.5, 0.5, 88 * DEG, 1).amount).toBe(0)
  })

  it('follows a unit off the middle but never leaves the view', () => {
    expect(tiltBand(0.7, 0.3, 35 * DEG, 1).y).toBe(0.7)
    expect(tiltBand(1.4, 0.3, 35 * DEG, 1).y).toBe(0.85)
    expect(tiltBand(0.5, 9, 35 * DEG, 1).half).toBeLessThanOrEqual(0.3)
  })
})
