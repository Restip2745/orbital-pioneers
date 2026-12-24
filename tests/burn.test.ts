import { describe, expect, it } from 'vitest'
import { engineBurning } from '../src/render/burn'

describe('lander engine burns', () => {
  it('fires to leave orbit and to land, and coasts between', () => {
    expect(engineBurning('descent', 0.05, false)).toBe(true)
    expect(engineBurning('descent', 0.4, false)).toBe(false)
    expect(engineBurning('descent', 1, false)).toBe(true)
  })
  it('brakes earlier where there is no air', () => {
    expect(engineBurning('descent', 0.55, false)).toBe(false)
    expect(engineBurning('descent', 0.55, true)).toBe(true)
  })
  it('lifts off under power, coasts to the ship, and is off on the ground', () => {
    expect(engineBurning('ascent', 0, false)).toBe(true)
    expect(engineBurning('ascent', 0.9, false)).toBe(false)
    expect(engineBurning('surface', 0.5, false)).toBe(false)
  })
})
