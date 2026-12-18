import { describe, expect, it } from 'vitest'
import { RECIPES, renderSfx, type SfxId } from '../src/audio/sfx'

describe('sound effects', () => {
  const ids = Object.keys(RECIPES) as SfxId[]
  it('every sound renders clean, audible samples at common rates', () => {
    for (const sr of [44100, 48000]) {
      for (const id of ids) {
        const d = renderSfx(id, sr)
        expect(d.length).toBe(Math.ceil(RECIPES[id].len * sr))
        let peak = 0, energy = 0, bad = 0
        for (const v of d) {
          if (!Number.isFinite(v)) bad++
          peak = Math.max(peak, Math.abs(v))
          energy += v * v
        }
        expect(bad, id).toBe(0)
        expect(peak, id).toBeLessThanOrEqual(1)
        expect(peak, id).toBeGreaterThan(0.5)
        expect(Math.sqrt(energy / d.length), id).toBeGreaterThan(0.01)
        // Ends are faded: no click when the buffer starts or stops.
        expect(Math.abs(d[0])).toBeLessThan(1e-3)
        expect(Math.abs(d[d.length - 1])).toBeLessThan(1e-3)
      }
    }
  })
  it('is the same every time (no randomness in the recipes)', () => {
    for (const id of ids) expect(renderSfx(id, 22050)).toEqual(renderSfx(id, 22050))
  })
})
