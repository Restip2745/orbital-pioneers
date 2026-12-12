import { describe, expect, it } from 'vitest'
import { partOptions, partsCharacter, renderPartsPortrait } from '../src/portrait-parts/index'

describe('part-layer portraits', () => {
  it('has the same kinds of layers for both sexes', () => {
    for (const s of ['f', 'm'] as const) {
      const o = partOptions(s)
      expect(o.hair.length).toBeGreaterThanOrEqual(4)
      expect(o.eyes.length).toBeGreaterThanOrEqual(2)
      expect(o.outfit).toEqual(expect.arrayContaining(['cmd', 'eng']))
      expect(o.lines).toBe(true)
    }
  })
  it('is deterministic per seed and keeps locks', () => {
    expect(partsCharacter('abc').look).toEqual(partsCharacter('abc').look)
    const w = partsCharacter('abc', { sex: 'f', hair: 'bun', dept: 0 })
    expect(w.look.hair).toBe('bun')
    expect(w.look.outfit).toBe('cmd')
    expect(w.kind).toBe('female')
  })
  it('drops a pinned part that the other sex does not have', () => {
    expect(partsCharacter('x', { sex: 'm', hair: 'bun' }).look.hair).not.toBe('bun')
  })
  it('renders animatable SVG', () => {
    const svg = renderPartsPortrait(partsCharacter('q', { sex: 'm', skin: 3 }))
    expect(svg).toContain('class="op-eyes"')
    expect(svg).toContain('class="op-mouth"')
    expect(svg).toContain('-skin')
  })
})
