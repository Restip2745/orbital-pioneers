import { describe, expect, it } from 'vitest'
import { decodeSpec, encodeSpec, generatePortrait, partsFor, portraitSvg, renderPortrait } from '../src/portrait'

describe('portrait generator', () => {
  it('is deterministic for a seed', () => {
    expect(generatePortrait('abc', 'female')).toEqual(generatePortrait('abc', 'female'))
    expect(generatePortrait('abc', 'any').kind).toBe(generatePortrait('abc', 'any').kind)
  })

  it('keeps locked parts and leaves the other parts as the seed rolls them', () => {
    const free = generatePortrait('lock-test', 'male')
    const locked = generatePortrait('lock-test', 'male', { hair: 0 })
    expect(locked.parts.hair).toBe(0)
    for (const d of partsFor('male')) if (d.key !== 'hair' && d.key !== 'hairColor') expect(locked.parts[d.key]).toBe(free.parts[d.key])
  })

  it('never gives women facial hair by chance', () => {
    for (let i = 0; i < 300; i++) expect(generatePortrait(`w${i}`, 'female').parts.facialHair).toBe(0)
  })

  it('round-trips the look code', () => {
    for (const kind of ['male', 'female', 'robot'] as const) {
      const spec = generatePortrait(`code-${kind}`, kind)
      expect(decodeSpec(encodeSpec(spec))).toEqual(spec)
    }
    expect(decodeSpec('nonsense')).toBeNull()
    expect(decodeSpec('R-1.2')).toBeNull()
  })

  it('renders every option of every part without throwing, with animation hooks', () => {
    for (const kind of ['male', 'female', 'robot'] as const) {
      const base = generatePortrait('opts', kind)
      for (const d of partsFor(kind)) {
        const n = d.key === 'serial' ? 3 : d.options.length
        for (let i = 0; i < n; i++) {
          const svg = renderPortrait({ kind, parts: { ...base.parts, [d.key]: i } })
          expect(svg).not.toMatch(/NaN|undefined/)
          expect(svg).toContain('class="op-mouth"')
          expect(svg).toContain('class="op-eyes"')
          expect(svg.match(/data-f="\d"/g)?.length).toBe(4)
        }
      }
    }
  })

  it('gives each render unique clip ids so many portraits can share a page', () => {
    const a = portraitSvg('same', 'male')
    const b = portraitSvg('same', 'male')
    const id = (s: string) => /clipPath id="([^"]+)"/.exec(s)![1]
    expect(id(a)).not.toBe(id(b))
  })
})
