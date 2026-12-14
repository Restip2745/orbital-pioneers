import { describe, expect, it } from 'vitest'
import { Game } from '../src/sim/game'
import { assessSite, baseAdvice, topSites } from '../src/sim/advisor'
import { TILE_COLS, TILE_ROWS } from '../src/sim/terrain'

describe('site advisor', () => {
  it('knows nothing before scanning and recommends spaced, landable sites after', () => {
    const g = new Game({ seed: 'advice', missionId: 'hibernation', arrivalIncDeg: 60 })
    expect(topSites(g).length).toBe(0)
    g.advance(g.solSeconds * 10)
    const top = topSites(g, 5)
    expect(top.length).toBe(5)
    for (const s of top) {
      expect(s.blockers).toEqual([])
      expect(g.tile(s.col, s.row).polarCap).toBe(false)
    }
    for (let i = 1; i < top.length; i++) expect(top[i].score).toBeLessThanOrEqual(top[i - 1].score)
  })

  it('rules out polar caps and steep ground', () => {
    const g = new Game({ seed: 'advice2', missionId: 'hibernation', arrivalIncDeg: 85 })
    g.advance(g.solSeconds * 20)
    let checked = 0
    for (let row = 0; row < TILE_ROWS; row++) for (let col = 0; col < TILE_COLS; col++) {
      const a = assessSite(g, col, row)
      if (!a) continue
      const v = g.tileView(col, row)
      if (v.polarCap || (v.slopeDeg ?? 0) > g.tier.siting.maxSlopeDeg) {
        expect(a.grade).toBe('不可')
        checked++
      }
    }
    expect(checked).toBeGreaterThan(0)
  })

  it('tells a fresh outpost to make oxygen and water first', () => {
    const g = new Game({ seed: 'advice3', missionId: 'hibernation', arrivalIncDeg: 50 })
    g.advance(g.solSeconds * 10)
    const site = topSites(g, 1)[0]
    expect(g.foundOutpost(site.col, site.row, '甲', 8, 2).ok).toBe(true)
    g.advance(g.solSeconds * 1)
    const b = g.state.bases[0]
    expect(b).toBeTruthy()
    const text = baseAdvice(g, b).map(a => a.text + (a.why ?? '')).join('\n')
    expect(text).toMatch(/大氣處理機/)
    expect(text).toMatch(/冰層開採機/)
  })
})

describe('base names', () => {
  it('suggests unused names and numbers duplicates', () => {
    const g = new Game({ seed: 'names', missionId: 'hibernation', arrivalIncDeg: 50 })
    g.advance(g.solSeconds * 10)
    const [a, b] = topSites(g, 2)
    const first = g.suggestBaseName()
    expect(g.foundOutpost(a.col, a.row, first, 4, 1).ok).toBe(true)
    expect(g.suggestBaseName()).not.toBe(first)
    expect(g.foundOutpost(b.col, b.row, first, 4, 1).ok).toBe(true)
    const names = g.state.missions.filter(m => m.kind === 'outpost').map(m => m.name)
    expect(names).toEqual([first, `${first}-2`])
  })
})

describe('base autonomy', () => {
  it('builds by itself and asks the ship for what it lacks', () => {
    const g = new Game({ seed: 'AUTO1', missionId: 'hibernation', arrivalIncDeg: 50 })
    g.advance(g.solSeconds * 10)
    const s = topSites(g, 1)[0]
    expect(g.foundOutpost(s.col, s.row, g.suggestBaseName(), 8, 2).ok).toBe(true)
    let sent = 0
    for (let sol = 0; sol < 40; sol++) {
      g.advance(g.solSeconds)
      for (const r of [...(g.state.requests ?? [])]) {
        const b = g.state.bases.find(x => x.id === r.baseId)!
        const p = g.suggestTransport(b, r.kind, r.forBuildings)
        expect(g.payloadMass(p)).toBeLessThanOrEqual(g.tier.lander.payloadT)
        if (g.transport(b.id, p).ok) { g.resolveRequest(r.id, 'sent'); sent++ } else g.resolveRequest(r.id, 'later')
      }
    }
    const b = g.state.bases[0]
    expect(sent).toBeGreaterThan(2)
    for (const id of ['atmo', 'icemine', 'reactor']) expect(b.buildings.some(x => x.def === id)).toBe(true)
    // No duplicate radiation shields queued for the same people.
    expect(b.buildings.filter(x => x.def === 'berm' && !x.done).length).toBeLessThanOrEqual(1)
  })
})

describe('parallel construction', () => {
  it('a well-staffed base builds several things at once', () => {
    const g = new Game({ seed: 'par1', missionId: 'hibernation', arrivalIncDeg: 50 })
    g.advance(g.solSeconds * 10)
    const s = topSites(g, 1)[0]
    expect(g.foundOutpost(s.col, s.row, g.suggestBaseName(), 8, 2).ok).toBe(true)
    g.advance(g.solSeconds)
    const b = g.state.bases[0]
    g.setAuto(b.id, false)
    b.buildings.forEach(x => { x.progress = 1; x.done = true })
    const small = g.buildCrews(b)
    b.adults += 20; b.robots += 10
    b.stock.metals += 200; b.stock.polymers += 200; b.stock.parts += 100
    g.advance(g.solSeconds * 0.1)
    expect(g.buildCrews(b)).toBeGreaterThan(small)
    for (const id of ['berm', 'berm', 'berm']) expect(g.queueBuilding(b.id, id).ok).toBe(true)
    g.advance(g.solSeconds * 0.5)
    const going = b.buildings.filter(x => !x.done && x.progress > 0).length
    expect(going).toBeGreaterThanOrEqual(2)
  })
})

describe('planet size', () => {
  it('comes from the seed, with gravity in step', () => {
    const sizes = ['a', 'b', 'c', 'd', 'e', 'f'].map(x => new Game({ seed: x, missionId: 'hibernation', arrivalIncDeg: 50 }).planet)
    expect(new Set(sizes.map(p => p.radiusKm)).size).toBeGreaterThan(1)
    for (const p of sizes) {
      expect(p.radiusKm).toBeGreaterThanOrEqual(3100)
      expect(p.radiusKm).toBeLessThanOrEqual(4700)
      expect(p.gravity / p.radiusKm).toBeCloseTo(4.2 / 3900, 4)
    }
    expect(Game.previewPlanet('a').radiusKm).toBe(sizes[0].radiusKm)
  })
})
