import { describe, expect, it } from 'vitest'
import { mapLook, onTheme, parseTheme, setTheme, theme } from '../src/ui/theme'

describe('HUD looks', () => {
  it('falls back to dawn for a missing or unknown stored choice', () => {
    expect(parseTheme(null)).toBe('dawn')
    expect(parseTheme('hardware')).toBe('dawn')
    expect(parseTheme('star')).toBe('star')
  })

  it('switches the map colours and tells listeners', () => {
    const dawn = mapLook()
    let calls = 0
    const stop = onTheme(() => calls++)
    setTheme('star')
    expect(theme()).toBe('star')
    expect(mapLook()).not.toEqual(dawn)
    stop()
    setTheme('dawn')
    expect(calls).toBe(1)
  })
})
