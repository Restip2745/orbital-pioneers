import { describe, expect, it } from 'vitest'
import { Game } from '../src/sim/game'
import { assessSite, baseAdvice } from '../src/sim/advisor'
import { eventDef } from '../src/sim/events'
import { annexRange, canAnnex } from '../src/sim/hinterland'
import { lineEfficiency, specialtyFor } from '../src/sim/network'
import { Terrain, TILE_COLS, TILE_ROWS } from '../src/sim/terrain'
import { localize, PLANETS } from '../src/data/registry'

const TL = 'tidally-locked'

function world(seed = 'TL1') {
  const g = new Game({ seed, missionId: 'hibernation', arrivalIncDeg: 60, planetId: TL })
  g.state.storms = []
  g.state.nextStormT = -1
  return g
}

const rich = { metals: 400, polymers: 200, parts: 200, water: 100, food: 80, oxygen: 80 }

/** The flattest region on the equator row whose star elevation is nearest `sun`. */
function siteAt(g: Game, sun: number) {
  let best = { col: 0, row: 18, d: Infinity }
  for (const row of [17, 18]) for (let col = 0; col < TILE_COLS; col++) {
    const t = g.tile(col, row)
    const d = Math.abs(t.sun! - sun) + (t.slopeDeg > 12 ? 1 : 0)
    if (d < best.d) best = { col, row, d }
  }
  return best
}

const add = (g: Game, b: { buildings: unknown[] }, def: string, annex?: number) =>
  (b.buildings as object[]).push({ uid: g.state.nextId++, def, progress: 1, done: true, broken: false, ...(annex !== undefined ? { annex } : {}) })

describe('tidally locked world', () => {
  it('is registered; a baking day side, an iced-over night side and a twilight band between', () => {
    expect(PLANETS[TL]).toBeDefined()
    const g = world()
    expect(g.terrain.tidal).toBe(true)
    const t = g.terrain.tiles
    const zone = (x: typeof t[number]) => g.terrain.zoneOf(x.sun!)
    const day = t.filter(x => zone(x) === 'day'), night = t.filter(x => zone(x) === 'night'), band = t.filter(x => x.habitable)
    expect(day.length).toBeGreaterThan(t.length * 0.2)
    expect(night.length).toBeGreaterThan(t.length * 0.2)
    expect(band.length).toBeGreaterThan(t.length * 0.2)
    const avg = (xs: typeof t, f: (x: typeof t[number]) => number) => xs.reduce((a, x) => a + f(x), 0) / xs.length
    // Hot and dry under the star, frozen and icy away from it, in between in the band.
    expect(avg(day, x => x.temperatureK)).toBeGreaterThan(310)
    expect(avg(night, x => x.temperatureK)).toBeLessThan(180)
    expect(avg(band, x => x.temperatureK)).toBeGreaterThan(220)
    expect(avg(band, x => x.temperatureK)).toBeLessThan(290)
    expect(avg(day, x => x.ice)).toBeLessThan(0.1)
    expect(avg(night, x => x.ice)).toBeGreaterThan(0.8)
    // The wind blows across the terminator, not under the star or deep in the night.
    expect(avg(band, x => x.wind!)).toBeGreaterThan(avg(day, x => x.wind!) * 3)
    // The poles lie on the terminator.
    expect(g.tile(10, 0).habitable).toBe(true)
    expect(g.tile(40, TILE_ROWS - 1).habitable).toBe(true)
  })

  it('the star never moves: sunlight is the same at every hour, strongest under the star, none on the night side', () => {
    const g = world()
    const day = siteAt(g, 0.9), edge = siteAt(g, 0.2), dark = siteAt(g, -0.5)
    const f = (s: { col: number; row: number }) => g.solarFactor(s).factor
    expect(f(day)).toBeGreaterThan(f(edge) * 1.8)
    expect(f(edge)).toBeGreaterThan(0.1)
    expect(f(dark)).toBe(0)
    const before = f(edge)
    g.advance(g.solSeconds * 0.37)
    expect(f(edge)).toBeCloseTo(before, 9)
  })

  it('people live only in the twilight band; the day and night sides are worked from it', () => {
    const g = world()
    g.state.scan.fill(1)
    const day = siteAt(g, 0.7), dark = siteAt(g, -0.6), edge = siteAt(g, -0.15)
    expect(g.foundOutpost(day.col, day.row, '日面站', 4, 0).msg).toMatch(/日面.*晨昏帶/)
    expect(g.foundOutpost(dark.col, dark.row, '夜面站', 4, 0).msg).toMatch(/夜面.*晨昏帶/)
    expect(assessSite(g, day.col, day.row)!.blockers.join()).toMatch(/日面/)
    expect(assessSite(g, dark.col, dark.row)!.blockers.join()).toMatch(/夜面/)
    expect(assessSite(g, edge.col, edge.row)!.blockers.join()).not.toMatch(/日面|夜面/)
    // Recon teams may go anywhere.
    expect(g.launchRecon(day.col, day.row, 2, 0, 3).msg).not.toMatch(/晨昏帶/)
    // Haul roads reach a region further than on Arden, so the band can farm the sides.
    const b = g.foundBase(edge.col, edge.row, '晨昏站', 20, 6, rich)
    b.level = 2
    expect(annexRange(g, b)).toBe(2)
    const out = { col: (edge.col + (g.tile((edge.col + 2) % TILE_COLS, edge.row).sun! < g.tile(edge.col, edge.row).sun! ? 2 : TILE_COLS - 2)) % TILE_COLS, row: edge.row }
    expect(g.terrain.zoneOf(g.tile(out.col, out.row).sun!)).not.toBe('day')
    expect(canAnnex(g, b, out.col, out.row)).toBe('')
  })

  it('sites lean sunward for power or nightward for water; the advice picks solar or wind to match', () => {
    const g = world()
    const sunny = siteAt(g, 0.2), shady = siteAt(g, -0.2)
    const sp = (s: { col: number; row: number }) => specialtyFor(g.tile(s.col, s.row), Terrain.center(s.col, s.row).lat).id
    expect(['dawn', 'windgap', 'mining', 'highland']).toContain(sp(sunny))
    expect(['dusk', 'windgap', 'mining', 'highland']).toContain(sp(shady))
    expect(g.tile(shady.col, shady.row).ice).toBeGreaterThan(g.tile(sunny.col, sunny.row).ice)
    g.state.ship.items.reactorCore = 0
    const pick = (s: { col: number; row: number }) => {
      const b = g.foundBase(s.col, s.row, `站${s.col}`, 30, 4, rich)
      b.items = {}
      return baseAdvice(g, b).filter(a => a.build && (g.buildingDef(a.build).power > 0 || g.buildingDef(a.build).solarPeakKw)).map(a => a.build)
    }
    expect(pick(shady)).not.toContain('solar')
    expect(pick(shady)).toContain('wind')
  })

  it('the convoy route carries a power line: the sunny end feeds the dark end, until a gale trips it', () => {
    const g = world()
    const sunny = siteAt(g, 0.22), dark = siteAt(g, -0.2)
    const a = g.foundBase(sunny.col, sunny.row, '向陽站', 6, 2, rich)
    const b = g.foundBase(dark.col, dark.row, '背陽站', 6, 2, rich)
    a.auto = false; b.auto = false
    for (let i = 0; i < 4; i++) add(g, a, 'solar')
    for (const id of ['icemine', 'icemine', 'sabatier', 'greenhouse']) add(g, b, id)
    g.state.routes = [{ id: g.state.nextId++, a: a.id, b: b.id, km: 900, labor: 1, progress: 1, done: true }]
    g.computeRates(a, 0); g.computeRates(b, 0)
    const shortBefore = b.rates.powerUse - b.rates.powerGen
    expect(shortBefore).toBeGreaterThan(20)
    g.stopOnDecisions = false
    g.advance(g.solSeconds * 0.5)
    const r = g.state.routes![0]
    expect(r.kw).toBeGreaterThan(20)
    expect(b.rates.powerLink).toBeGreaterThan(20)
    expect(a.rates.powerLink).toBeLessThan(-20)
    expect(b.rates.powerLink!).toBeCloseTo(-a.rates.powerLink! * lineEfficiency(g, r), 3)
    expect(b.rates.powerUse - b.rates.powerGen).toBeLessThan(shortBefore - 20)
    // A gale over the line trips it.
    const mid = Terrain.center(a.col, a.row)
    g.state.storms.push({ id: 999, lat: mid.lat, lon: mid.lon, radius: 0.3, maxRadius: 0.3, startT: g.state.t, endT: g.state.t + 1e7, vLat: 0, vLon: 0 })
    g.advance(g.solSeconds * 0.2)
    expect(r.cut).toBe(true)
    expect(r.kw).toBeUndefined()
    expect(b.rates.powerLink ?? 0).toBe(0)
  })

  it('gales form on the terminator and blow sunward; they shut turbines down and throw events at exposed outposts', () => {
    const g = world('TL2')
    g.stopOnDecisions = false
    // Watch every gale as it forms: where it starts and where it heads.
    const seen = new Set<number>()
    for (let i = 0; i < 300 && seen.size < 10; i++) {
      g.advance(g.solSeconds * 0.25)
      g.state.events = []
      for (const st of g.state.storms) {
        if (seen.has(st.id!)) continue
        seen.add(st.id!)
        const sun = g.terrain.sunAtLatLon(st.lat, st.lon)
        expect(Math.abs(sun)).toBeLessThan(0.45)
        const ahead = g.terrain.sunAtLatLon(st.lat, st.lon + (st.vLon ?? 0) * 0.1)
        expect(ahead).toBeGreaterThan(sun)
      }
    }
    expect(seen.size).toBeGreaterThanOrEqual(5)
    // Wind turbines mostly stop in a gale.
    const s = siteAt(g, 0)
    const b = g.foundBase(s.col, s.row, '風口站', 6, 2, rich)
    b.auto = false
    g.state.storms = []
    add(g, b, 'wind')
    g.computeRates(b, 0)
    const calm = b.rates.powerGen
    const c = Terrain.center(s.col, s.row)
    g.state.storms.push({ id: 998, lat: c.lat, lon: c.lon, radius: 0.2, maxRadius: 0.2, startT: g.state.t, endT: g.state.t + 1e7, vLat: 0, vLon: 0 })
    g.computeRates(b, 0)
    expect(b.rates.powerGen).toBeLessThan(calm)
    expect(eventDef('gale')!.weight(g, b)).toBeGreaterThan(0)
    expect(eventDef('flood')!.weight(g, b)).toBe(0)
  }, 30_000)

  it('speaks of gales and power lines instead of dust storms', () => {
    const p = PLANETS[TL]
    expect(localize(p, '沙塵暴切斷了路線')).toBe('暴風切斷了路線')
    expect(localize(p, '修建車隊路線')).toBe('修建車隊路線與輸電線')
  })

  it('an autonomous outpost keeps itself powered for 75 sols', () => {
    const g = world('TL4')
    const s = siteAt(g, -0.1)
    const b = g.foundBase(s.col, s.row, '自治站', 20, 4, rich)
    g.stopOnDecisions = false
    for (let i = 0; i < 75; i++) { g.advance(g.solSeconds); g.state.events = []; g.state.requests = [] }
    expect(b.rates.powerGen).toBeGreaterThanOrEqual(b.rates.lifePower!)
  }, 60_000)

  it('survives a save and load', () => {
    const g = world('TL5')
    g.advance(g.solSeconds * 2)
    const g2 = new Game({ load: JSON.parse(g.serialize()) })
    expect(g2.planet.id).toBe(TL)
    expect(g2.terrain.tiles[300].sun).toBeCloseTo(g.terrain.tiles[300].sun!, 9)
    expect(g2.terrain.tiles[300].wind).toBeCloseTo(g.terrain.tiles[300].wind!, 9)
  })
})
