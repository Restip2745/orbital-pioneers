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

describe('character profiles', () => {
  it('names agree with the drawn sex and departments agree with the uniform', async () => {
    const { generateCharacter } = await import('../src/portrait/index')
    const { NAME_POOLS } = await import('../src/portrait/names')
    const { CULTURES, DEPARTMENTS } = await import('../src/portrait/parts')
    for (let i = 0; i < 300; i++) {
      const c = generateCharacter(`n${i}`, 'any')
      expect(c.name.length).toBeGreaterThan(1)
      expect(c.dept).toBe(DEPARTMENTS[c.spec.parts.dept].name)
      if (c.kind === 'robot') { expect(c.sexLabel).toBe('機器人'); continue }
      expect(c.sexLabel).toBe(c.kind === 'female' ? '女' : '男')
      const pool = NAME_POOLS[c.spec.parts.culture]
      expect(c.culture).toBe(CULTURES[c.spec.parts.culture].name)
      const wrong = c.kind === 'female' ? pool.male : pool.female
      const okGiven = [...(c.kind === 'female' ? pool.female : pool.male), ...pool.neutral]
      expect(okGiven.some((g) => c.name.includes(g))).toBe(true)
      // no name from the other sex's pool unless it is also allowed for this one
      const bad = wrong.filter((g) => !okGiven.includes(g) && g.length > 1 && c.name.split(/[·]/).includes(g))
      expect(bad).toEqual([])
    }
  })

  it('every portrait has the layer groups and hidden fx', async () => {
    const { portraitSvg, FX } = await import('../src/portrait/index')
    for (const k of ['male', 'female', 'robot'] as const) {
      const svg = portraitSvg(`L-${k}`, k)
      for (const l of ['bg', 'hair-back', 'body', 'head', 'hair-front', 'gear', 'fx']) expect(svg).toContain(`class="layer-${l}"`)
      for (const [fx] of FX) expect(svg).toContain(`data-fx="${fx}" display="none"`)
    }
  })
})

describe('views', () => {
  it('renders front and three-quarter views with the same hooks', async () => {
    const { generatePortrait, renderPortrait } = await import('../src/portrait/index')
    for (const k of ['male', 'female', 'robot'] as const) for (const view of ['front', 'three-quarter'] as const) {
      const svg = renderPortrait(generatePortrait(`v-${k}`, k), { view })
      expect(svg).toContain(`data-view="${view}"`)
      expect(svg).toContain('class="op-mouth"')
      expect(svg).toContain('class="op-eyes"')
      expect(svg).not.toContain('NaN')
    }
  })
})

describe('builds', () => {
  it('women are narrower on average, and widths vary within each sex', async () => {
    const { generatePortrait } = await import('../src/portrait/index')
    const { shoulderScale } = await import('../src/portrait/human')
    const avg = (k: 'male' | 'female') => {
      const v: number[] = []
      for (let i = 0; i < 400; i++) v.push(shoulderScale(k === 'female', generatePortrait(`b${i}`, k).parts.build))
      return { mean: v.reduce((a, b) => a + b, 0) / v.length, spread: Math.max(...v) - Math.min(...v) }
    }
    const m = avg('male'), f = avg('female')
    expect(f.mean).toBeLessThan(m.mean - 0.08)
    expect(m.spread).toBeGreaterThan(0.15)
    expect(f.spread).toBeGreaterThan(0.1)
    expect(shoulderScale(true, 4)).toBeLessThan(shoulderScale(false, 2))
  })
})
