import { describe, expect, it } from 'vitest'
import { BEDS, ambientMix, renderBed, type AmbientScene, type BedId } from '../src/audio/ambientBeds'

const scene = (o: Partial<AmbientScene>): AmbientScene => ({ focus: 'ground', altKm: 1, pressureKPa: 1.2, storm: false, buildings: 0, ...o })

describe('ambient mix', () => {
  it('the ark hums when you look at it; the ground is quiet of it', () => {
    expect(ambientMix(scene({ focus: 'ship', altKm: 400 })).ark).toBe(1)
    expect(ambientMix(scene({ altKm: 1 })).ark).toBe(0)
    expect(ambientMix(scene({ focus: 'ship' })).wind).toBe(0)
  })
  it('wind rises as the camera comes down, and needs air', () => {
    const far = ambientMix(scene({ altKm: 200 })).wind
    const mid = ambientMix(scene({ altKm: 20 })).wind
    const near = ambientMix(scene({ altKm: 1 })).wind
    expect(far).toBe(0)
    expect(mid).toBeGreaterThan(0)
    expect(near).toBeGreaterThan(mid)
    expect(ambientMix(scene({ pressureKPa: 0 })).wind).toBe(0)
    expect(ambientMix(scene({ pressureKPa: 100 })).wind).toBeGreaterThan(near)
  })
  it('a storm takes over from the plain wind', () => {
    const calm = ambientMix(scene({}))
    const st = ambientMix(scene({ storm: true }))
    expect(st.storm).toBeGreaterThan(calm.wind)
    expect(st.wind).toBeLessThan(calm.wind)
  })
  it('an outpost is heard close up, more with more buildings', () => {
    expect(ambientMix(scene({ buildings: 0 })).base).toBe(0)
    const few = ambientMix(scene({ buildings: 3 })).base
    const many = ambientMix(scene({ buildings: 20 })).base
    expect(few).toBeGreaterThan(0)
    expect(many).toBeGreaterThan(few)
    expect(ambientMix(scene({ buildings: 20, altKm: 100 })).base).toBe(0)
  })
  it('has the sea only where there is one, and breakers only in high waves', () => {
    expect(ambientMix(scene({})).sea).toBe(0)
    const calm = ambientMix(scene({ waves: 2.5 })), rough = ambientMix(scene({ waves: 10 }))
    expect(calm.sea).toBeGreaterThan(0.5)
    expect(calm.surf).toBe(0)
    expect(rough.surf).toBeGreaterThan(rough.sea)
    expect(ambientMix(scene({ waves: 10, altKm: 100 })).surf).toBe(0)
  })
})

describe('ambient beds', () => {
  it('render as clean, seamless loops', () => {
    const sr = 22050
    for (const id of Object.keys(BEDS) as BedId[]) {
      const d = renderBed(id, sr)
      expect(d.length).toBe(Math.round(BEDS[id].len * sr))
      let bad = 0, peak = 0, step = 0
      for (let i = 0; i < d.length; i++) {
        if (!Number.isFinite(d[i])) bad++
        peak = Math.max(peak, Math.abs(d[i]))
        if (i) step = Math.max(step, Math.abs(d[i] - d[i - 1]))
      }
      expect(bad, id).toBe(0)
      expect(peak, id).toBeLessThanOrEqual(1)
      // The jump from the last sample back to the first is no bigger than any step inside the loop.
      expect(Math.abs(d[0] - d[d.length - 1]), id).toBeLessThanOrEqual(step)
    }
  })
})
