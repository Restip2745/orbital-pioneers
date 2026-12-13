import { describe, it, expect } from 'vitest'
import { Game } from '../src/sim/game'
import { briefingPages, captainOf } from '../src/ui/briefing'

describe('captain briefing', () => {
  const g = new Game({ seed: 'brief', missionId: 'hibernation', arrivalIncDeg: 40 })

  it('is given by the ark captain', () => {
    expect(captainOf(g)?.role).toMatch(/船長/)
  })

  it('covers arrival status, planet knowledge and first steps', () => {
    const pages = briefingPages(g)
    expect(pages.length).toBe(3)
    expect(pages[0].say).toContain('40°')
    expect(pages[1].title).toContain(g.planet.name)
    expect(pages[1].body).toContain('軌道測繪')
    expect(pages[2].body).toContain('登陸適性')
    // Map areas are 區域, never 格.
    for (const p of pages) expect(p.say + p.body).not.toMatch(/格/)
  })
})
