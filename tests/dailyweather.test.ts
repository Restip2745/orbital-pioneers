import { describe, expect, it } from 'vitest'
import { Game } from '../src/sim/game'
import { PLANETS } from '../src/data/registry'
import { WEATHER } from '../src/data/weather'
import { AVERAGE, cleanPanels, clearsIn, climateAt, flightHold, forecastAt, forecastReach, seasonName, sunHeight, surfaceTemp, tempSpan, weatherAt } from '../src/sim/weather'
import { Terrain } from '../src/sim/terrain'
import { EVENTS } from '../src/sim/events'
import { icon } from '../src/ui/icons'
import type { Stock } from '../src/sim/state'

const rich: Partial<Stock> = { metals: 100, polymers: 50, parts: 50, water: 200, food: 200, oxygen: 100, methalox: 300 }
const world = (planetId: string, seed = 'dw') => new Game({ seed, missionId: 'hibernation', arrivalIncDeg: 50, planetId })
/** Dry, gentle, livable ground. */
function sites(g: Game, step = 7): { col: number; row: number }[] {
  const out = []
  for (let row = 4; row < 32; row += 3) for (let col = 0; col < 72; col += step) {
    const t = g.tile(col, row)
    if (!t.liquid && !t.polarCap && (!g.planet.tidalLock || t.habitable)) out.push({ col, row })
  }
  return out
}
/** Move the clock (weather only reads the clock) until a condition holds somewhere. */
function seek(g: Game, want: (s: { col: number; row: number }) => boolean): { col: number; row: number } {
  const list = sites(g)
  for (let i = 0; i < 900; i++) {
    const hit = list.find(want)
    if (hit) return hit
    g.state.t += g.solSeconds * 0.31
  }
  throw new Error('never happened')
}

describe('everyday weather', () => {
  it('every planet has its own, with icons that exist', () => {
    for (const id of Object.keys(PLANETS)) {
      expect(WEATHER[id], id).toBeDefined()
      for (const k of WEATHER[id].kinds) expect(icon(k.icon), `${id} ${k.id} ${k.icon}`).toMatch(/<(path|circle)/)
    }
  })

  it('depends only on the seed, the place and the clock', () => {
    const a = world('super-earth'), b = world('super-earth')
    b.random()
    a.state.t = b.state.t = 41.3 * a.solSeconds
    for (const s of sites(a).slice(0, 20)) expect(weatherAt(a, s.col, s.row)).toEqual(weatherAt(b, s.col, s.row))
  })

  it.each(Object.keys(PLANETS))('is varied but neutral over a year on %s', id => {
    const g = world(id)
    const list = sites(g, 11)
    const seen = new Set<string>()
    let solar = 0, work = 0, turbine = 0, fly = 0
    for (const s of list) {
      const c = climateAt(g, s.col, s.row)
      solar += c.solar / list.length; work += c.work / list.length; turbine += c.turbine / list.length; fly += c.fly / list.length
      c.top.forEach(x => seen.add(x.kind.id))
    }
    expect(seen.size).toBeGreaterThanOrEqual(5)
    expect(Math.abs(solar - 1)).toBeLessThan(0.07)
    expect(Math.abs(work - 1)).toBeLessThan(0.05)
    expect(Math.abs(turbine - 1)).toBeLessThan(0.05)
    expect(fly).toBeGreaterThan(0.85)
  })

  it('an airless world has no wind, clouds or rain', () => {
    const def = WEATHER['ice-shell-ocean']
    expect(def.windMs).toEqual([0, 0])
    for (const k of def.kinds) { expect(k.cloud ?? 0).toBe(0); expect(k.haze ?? 0).toBe(0); expect([undefined, 'ice']).toContain(k.precip) }
  })

  it('seasons turn, and the two hemispheres are opposite', () => {
    const g = world('super-earth')
    g.state.t = 180 * g.solSeconds
    expect(seasonName(g, 0.7)).toBe('夏季')
    expect(seasonName(g, -0.7)).toBe('冬季')
    expect(seasonName(world('tidally-locked'), 0.7)).toBe('')
  })

  it('moves an outpost’s power and work, but not the figures the advisor plans by', () => {
    const g = world('super-earth')
    const s = seek(g, x => weatherAt(g, x.col, x.row).kind.id === 'downpour')
    const b = g.foundBase(s.col, s.row, '雨港', 8, 2, rich)
    b.buildings.push({ uid: 900, def: 'solar', progress: 1, done: true, broken: false })
    g.computeRates(b, 0)
    const wet = { ...b.rates }
    expect(wet.powerGen).toBeLessThan(wet.powerMean!)
    g.state.t = 0
    while (weatherAt(g, s.col, s.row).kind.id !== 'clear') g.state.t += g.solSeconds * 0.2
    g.computeRates(b, 0)
    expect(b.rates.powerGen).toBeGreaterThan(wet.powerGen)
    expect(b.rates.labor).toBeGreaterThan(wet.labor * 1.2)
    expect(b.rates.powerMean).toBeCloseTo(wet.powerMean!, 5)
  })

  it.each(Object.keys(PLANETS))('the temperature map moves with the hour and the weather, within its scale: %s', id => {
    const g = world(id)
    const [lo, hi] = tempSpan(g)
    expect(hi - lo).toBeGreaterThan(3)
    const now = () => sites(g).map(s => surfaceTemp(g, s.col, s.row))
    const before = now()
    g.state.t += 0.5 * g.solSeconds
    const after = now()
    expect(Math.max(...before.map((k, i) => Math.abs(k - after[i])))).toBeGreaterThan(0.5)
    // Extremes may run off the ends of the scale, ordinary ground does not.
    const off = [...before, ...after].filter(k => k < lo - 5 || k > hi + 5).length
    expect(off / (before.length * 2)).toBeLessThan(0.08)
  })

  it('it is warmer by day; dust overhead evens day and night out', () => {
    const g = world('cold-arid-rocky')
    const s = seek(g, x => { const c = Terrain.center(x.col, x.row); return sunHeight(g, c.lat, c.lon, g.state.t) > 0.6 && weatherAt(g, x.col, x.row).kind.id === 'clear' })
    const day = weatherAt(g, s.col, s.row).tempK
    expect(day).toBeGreaterThan(surfaceTemp(g, s.col, s.row, 0) + 15)
    const { lat, lon } = Terrain.center(s.col, s.row)
    g.state.storms = [{ id: 9, lat, lon, vLat: 0, vLon: 0, radius: 0.2, start: 0, end: 1e12, until: 1e12 } as never]
    expect(weatherAt(g, s.col, s.row).storm).toBe(true)
    expect(surfaceTemp(g, s.col, s.row)).toBeLessThan(day - 8)
  })

  it('holds landers until it clears; a landing pad lets them fly in worse', () => {
    const g = world('super-earth')
    const s = seek(g, x => { const wx = weatherAt(g, x.col, x.row); return !!flightHold(g, x.col, x.row) && wx.k < wx.kind.fly! + 0.2 && clearsIn(g, x.col, x.row) !== undefined })
    expect(clearsIn(g, s.col, s.row)).toBeGreaterThan(0)
    const b = g.foundBase(s.col, s.row, '霧灣', 8, 2, rich)
    expect(flightHold(g, s.col, s.row)).not.toBe('')
    b.buildings.push({ uid: 901, def: 'pad', progress: 1, done: true, broken: false })
    expect(flightHold(g, s.col, s.row)).toBe('')
  })

  it('a recon team waits out bad weather and then flies home', () => {
    const g = world('super-earth')
    const s = seek(g, x => !!flightHold(g, x.col, x.row))
    expect(g.launchRecon(s.col, s.row, 1, 1, 1).ok).toBe(true)
    const m = g.state.missions[0]
    m.phase = 'surface'; m.landT = g.state.t; m.supplyUntil = g.state.t + 9 * g.solSeconds; m.phaseEnd = g.state.t
    g.advance(600)
    expect(m.wxHold).toBeTruthy()
    for (let i = 0; i < 200 && g.state.missions.length; i++) g.advance(1800)
    expect(g.state.missions).toHaveLength(0)
  })

  it('forecasts are better with a weather satellite and get better as the day comes closer', () => {
    const wrong = (sat: boolean, ahead: number) => {
      const g = world('super-earth')
      if (sat) g.state.ship.facilities.push('weathersat')
      let bad = 0, n = 0
      for (let i = 0; i < 25; i++) {
        g.state.t = i * 7.3 * g.solSeconds
        const said = sites(g, 17).map(s => forecastAt(g, s.col, s.row, ahead).kind.id)
        g.state.t += ahead * g.solSeconds
        sites(g, 17).forEach((s, j) => { n++; if (weatherAt(g, s.col, s.row).kind.id !== said[j]) bad++ })
      }
      return bad / n
    }
    expect(forecastReach(world('super-earth'))).toBeLessThan(6)
    expect(wrong(true, 3)).toBeLessThan(wrong(false, 3))
    expect(wrong(false, 0.5)).toBeLessThan(wrong(false, 3))
    expect(wrong(false, 3)).toBeLessThan(0.45)
  })

  it('dust builds up on panels until someone wipes them', () => {
    const g = world('cold-arid-rocky')
    const s = sites(g)[40]
    const b = g.foundBase(s.col, s.row, '赤岩', 8, 2, rich)
    b.auto = false
    b.buildings.push({ uid: 902, def: 'solar', progress: 1, done: true, broken: false })
    b.soil = 0.3
    g.computeRates(b, 0)
    const dirty = b.rates.powerGen
    expect(cleanPanels(g, b)).toBe('')
    g.computeRates(b, 0)
    expect(b.rates.powerGen).toBeGreaterThan(dirty)
    expect(cleanPanels(g, b)).not.toBe('')
    g.advance(g.solSeconds * 12)
    expect(b.soil).toBeGreaterThan(0)
  })

  it('batteries carry an outpost through half of a dull day, not through dirty panels', () => {
    const g = world('super-earth')
    const s = seek(g, x => weatherAt(g, x.col, x.row).kind.id === 'rain')
    const b = g.foundBase(s.col, s.row, '雨港', 8, 2, rich)
    for (let i = 0; i < 6; i++) b.buildings.push({ uid: 910 + i, def: 'solar', progress: 1, done: true, broken: false })
    g.computeRates(b, 0)
    const { powerGen, powerMean } = b.rates
    expect(powerGen).toBeLessThan(powerMean!)
    const panels = powerMean! - 2 * (powerMean! - powerGen)
    expect(panels).toBeGreaterThan(0)
    b.soil = 0.3
    g.computeRates(b, 0)
    expect(b.rates.powerGen).toBeLessThan(powerGen)
  })

  it('a storm overhead takes over from the day’s weather without counting twice', () => {
    const g = world('cold-arid-rocky')
    const s = sites(g)[20]
    g.state.storms.push({ id: 5, lat: 0, lon: 0, radius: Math.PI, maxRadius: Math.PI, global: true, startT: 0, endT: 1e9 })
    const wx = weatherAt(g, s.col, s.row)
    expect(wx.storm).toBe(true)
    expect(wx.solar).toBe(AVERAGE.solar)
    expect(flightHold(g, s.col, s.row)).not.toBe('')
  })

  it('weather events only come with the weather they are about', () => {
    const g = world('super-earth')
    const s = seek(g, x => { const wx = weatherAt(g, x.col, x.row); return wx.kind.id === 'fog' && wx.k > 0.5 })
    const b = g.foundBase(s.col, s.row, '霧灣', 8, 2, rich)
    const lost = EVENTS.find(e => e.id === 'wx_lost')!
    expect(lost.weight(g, b)).toBeGreaterThan(0)
    const ev = { id: 1, defId: 'wx_lost', baseId: b.id, t: g.state.t, ...lost.create(g, b)! }
    expect(lost.text(g, ev, b)).toContain('濃霧')
    for (const o of lost.options(g, ev, b)) expect(o.label.length).toBeGreaterThan(0)
    while (weatherAt(g, s.col, s.row).kind.id !== 'clear') g.state.t += g.solSeconds * 0.2
    expect(lost.weight(g, b)).toBe(0)
  })
})
