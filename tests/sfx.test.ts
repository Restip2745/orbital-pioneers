import { describe, expect, it } from 'vitest'
import { SOUNDS, clickSound, filesOf, type SfxId } from '../src/audio/sfx'

const ids = Object.keys(SOUNDS) as SfxId[]

describe('sound effects', () => {
  it('every take has its file, and no file is left over', () => {
    const have = Object.keys(import.meta.glob('../public/sfx/*.mp3')).map(p => p.split('/').pop()!)
    expect(have.sort()).toEqual(ids.flatMap(filesOf).sort())
  })
})

describe('what a press sounds like', () => {
  const el = (o: { cls?: string[]; data?: Record<string, string>; disabled?: boolean; type?: string; parent?: string[] } = {}) => ({
    dataset: o.data ?? {}, disabled: o.disabled ?? false, type: o.type ?? 'button', getAttribute: () => null,
    classList: { contains: (c: string) => o.cls?.includes(c) ?? false },
    parentElement: { classList: { contains: (c: string) => o.parent?.includes(c) ?? false } },
  }) as unknown as Element
  it('follows the kind of control', () => {
    expect(clickSound(el())).toBe('click')
    expect(clickSound(el({ cls: ['primary'] }))).toBe('confirm')
    expect(clickSound(el({ disabled: true }))).toBe('deny')
    expect(clickSound(el({ type: 'checkbox' }))).toBe('toggle')
    expect(clickSound(el({ parent: ['tabs'] }))).toBe('tab')
    expect(clickSound(el({ data: { sfx: 'none' } }))).toBeNull()
    expect(clickSound(el({ data: { sfx: 'good' } }))).toBe('good')
  })
})
