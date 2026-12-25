import { describe, expect, it } from 'vitest'
import { Game } from '../src/sim/game'
import { assessSite } from '../src/sim/advisor'
import { agiCut } from '../src/sim/comms'
import { balancePower, nightOk, sunPhase, turnSols } from '../src/sim/longnight'
import { LocalTerrain } from '../src/sim/localTerrain'
import { specialtyFor } from '../src/sim/network'
import { FEATURES } from '../src/sim/unlock'
import { weatherAt } from '../src/sim/weather'
import { Terrain, TILE_COLS, TILE_ROWS } from '../src/sim/terrain'
import { localize, PLANETS } from '../src/data/registry'
import { briefingPages } from '../src/ui/briefing'

const MOON = 'moon-like'

function moon(seed = 'MOON1') {
  const g = new Game({ seed, missionId: 'hibernation', arrivalIncDeg: 85, planetId: MOON })
  g.state.storms = []
  g.state.nextStormT = -1
  return g
}

const rich = { metals: 400, polymers: 200, parts: 200, water: 100, food: 80, oxygen: 80 }

/** A flat region near the equator, where day and night are equally long. */
function plain(g: Game) {
  for (let row = 15; row < 21; row++) for (let col = 0; col < TILE_COLS; col++) if (g.tile(col, row).slopeDeg < 6) return { col, row }
  throw new Error('no flat ground')
}

function finish(g: Game, id: number, def: string, n = 1) {
  const b = g.state.bases.find(x => x.id === id)!
  for (let i = 0; i < n; i++) expect(g.queueBuilding(id, def)).toMatchObject({ ok: true })
  b.buildings.forEach(x => { x.progress = 1; x.done = true })
}

describe('airless moon', () => {
  it('has maria, polar cold traps and long-lit ridges, and no ice anywhere else', () => {
    expect(PLANETS[MOON]).toBeDefined()
    const g = moon()
    const t = g.terrain.tiles
    const low = t.filter((_, i) => Math.abs(Math.floor(i / TILE_COLS) - TILE_ROWS / 2) < 11)
    expect(Math.max(...low.map(x => x.ice))).toBeLessThan(0.05)
    expect(t.some(x => x.trap! > 0.3 && x.ice > 0.35)).toBe(true)
    expect(t.some(x => x.lit! > 0.75)).toBe(true)
    // Never more than the best-lit lunar ridges.
    expect(Math.max(...t.map(x => x.lit!))).toBeLessThanOrEqual(0.86)
    const maria = low.filter(x => x.mare! > 0.6), high = low.filter(x => x.mare! < 0.1)
    expect(maria.length).toBeGreaterThan(20)
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length
    expect(mean(maria.map(x => x.metal))).toBeGreaterThan(mean(high.map(x => x.metal)))
    expect(mean(maria.map(x => x.slopeDeg))).toBeLessThan(mean(high.map(x => x.slopeDeg)))
  })

  it('has its own facilities and words', () => {
    const g = moon()
    expect(g.hasBuildingDef('pfc') || g.hasBuildingDef('deepdrill')).toBe(false)
    expect(g.buildingDef('atmo').name).toBe('風化層煉氧爐')
    expect(g.buildingDef('fuelcell').storage!.mwh).toBeGreaterThan(5)
    expect(new Game({ seed: 'A', missionId: 'hibernation', arrivalIncDeg: 50 }).hasBuildingDef('fuelcell')).toBe(false)
    expect(localize(PLANETS[MOON], '甲烷液氧')).toBe('氫氧推進劑')
    const text = briefingPages(g).map(p => p.title + p.say + p.body).join('')
    expect(text).toContain('28 sol')
    expect(text).not.toMatch(/沙塵|冰冠/)
  })

  it('the sun goes round once in 28 sols; two weeks of light, two of dark', () => {
    const g = moon()
    expect(turnSols(g)).toBe(28)
    const s = plain(g)
    let up = 0
    const N = 560
    for (let i = 0; i < N; i++) if (sunPhase(g, s, (i / N) * 28 * g.solSeconds).up) up++
    expect(up / N).toBeCloseTo(g.tile(s.col, s.row).lit!, 1)
    expect(up / N).toBeGreaterThan(0.4)
    expect(up / N).toBeLessThan(0.6)
    // `left` really is the time to the next change.
    const p = sunPhase(g, s)
    const at = (d: number) => sunPhase(g, s, g.state.t + d * g.solSeconds).up
    expect(at(p.left - 0.05)).toBe(p.up)
    expect(at(p.left + 0.05)).toBe(!p.up)
  })

  it('swings by hundreds of degrees with day and night, and has no wind', () => {
    const g = moon()
    const s = plain(g)
    const temps = Array.from({ length: 56 }, (_, i) => { g.state.t = i * 0.5 * g.solSeconds; return weatherAt(g, s.col, s.row) })
    const k = temps.map(x => x.tempK)
    expect(Math.max(...k)).toBeGreaterThan(350)
    expect(Math.max(...k)).toBeLessThan(410)
    expect(Math.min(...k)).toBeLessThan(125)
    expect(Math.min(...k)).toBeGreaterThan(70)
    expect(temps.every(x => !x.windMs)).toBe(true)
  })

  it('panels alone go dark at night; fuel cells carry part of the day over', () => {
    const g = moon()
    const s = plain(g)
    const b = g.foundBase(s.col, s.row, '長夜', 8, 8, rich)
    b.auto = false
    finish(g, b.id, 'solar', 4)
    const night0 = (g.computeRates(b, 0), b.rates.night!)
    expect(night0.gen).toBeLessThan(45)
    expect(nightOk(b)).toBe(true)
    finish(g, b.id, 'fuelcell')
    g.computeRates(b, 0)
    const add = b.rates.night!.gen - night0.gen
    // 13.4 MWh over two weeks is about 40 kW.
    expect(add).toBeGreaterThan(30)
    expect(add).toBeLessThan(50)
  })

  it('stores never give back more than went in', () => {
    const st = { kw: 120, mwh: 13.4, efficiency: 0.4, charge: 0 }
    const use = { life: 60, industry: 200 }
    let charge = 0, into = 0, out = 0
    for (let i = 0; i < 28 * 24; i++) {
      const up = i < 14 * 24
      const left = up ? 14 - i / 24 : 28 - i / 24
      const r = balancePower({ up, light: up ? 1 : 0, left, daySols: 14, nightSols: 14 }, up ? 300 : 40, 40, 260, use, { ...st, charge }, 1)
      if (r.flow > 0) into += r.flow; else out -= r.flow
      expect(r.charge).toBeGreaterThanOrEqual(0)
      expect(r.charge).toBeLessThanOrEqual(13.4)
      if (!up) expect(r.gen).toBeGreaterThanOrEqual(use.life - 0.5)
      charge = r.charge
    }
    expect(out).toBeGreaterThan(5000)
    expect(out).toBeLessThanOrEqual(into * 0.4 + 1)
  })

  it('people without power for the night are not sent down, and are warned about first', () => {
    const g = moon()
    const s = plain(g)
    const b = g.foundBase(s.col, s.row, '夜港', 20, 4, rich)
    g.computeRates(b, 0)
    expect(nightOk(b)).toBe(false)
    expect(g.selfSupporting(b)).toBe(false)
  })

  it('explains the long night only once one is drawing in', () => {
    const g = moon()
    const s = plain(g)
    const night = FEATURES.find(f => f.id === 'night')!
    expect(night.due(g)).toBe(false)
    const b = g.foundBase(s.col, s.row, '夜港', 8, 4, rich)
    const at = (left: number) => {
      // Go to `left` sols before a sunset.
      const p = sunPhase(g, s)
      g.state.t += ((p.up ? p.left : p.left + p.daySols) - left) * g.solSeconds + 28 * g.solSeconds
      g.computeRates(b, 0)
      return night.due(g)
    }
    expect(at(12)).toBe(false)
    expect(at(3)).toBe(true)
  })

  it('rates polar ridges beside ice above the dry plains, and names what each is good for', () => {
    const g = moon()
    g.state.scan.fill(1)
    let best = { col: 0, row: 0, score: -1 }
    for (let row = 0; row < TILE_ROWS; row++) for (let col = 0; col < TILE_COLS; col++) {
      const a = assessSite(g, col, row)
      if (a && !a.blockers.length && a.score > best.score) best = { col, row, score: a.score }
    }
    expect(Math.abs(Terrain.center(best.col, best.row).lat) * 57.3).toBeGreaterThan(60)
    expect(assessSite(g, best.col, best.row)!.factors.map(f => f.label)).toContain('日照')
    const ids = new Set(g.terrain.tiles.map((t, i) => specialtyFor(t, Terrain.center(i % TILE_COLS, Math.floor(i / TILE_COLS)).lat).id))
    for (const id of ['ridge', 'coldtrap', 'mare']) expect(ids).toContain(id)
  })

  it('has level ground to build on among the craters', () => {
    const g = moon()
    const s = plain(g)
    let flat = 0, all = 0
    for (let i = 0; i < 6; i++) {
      const lt = new LocalTerrain(g.planet, g.tile(s.col, s.row), `m${i}`)
      for (let x = -450; x <= 450; x += 75) for (let z = -450; z <= 450; z += 75) { all++; if (lt.footprintSlope(x, z) < 15) flat++ }
    }
    expect(flat / all).toBeGreaterThan(0.6)
  })

  it('research says what it does here: no storms, sharp dust, bursts from the star', () => {
    const g = new Game({ seed: 'moon-research', missionId: 'hibernation', arrivalIncDeg: 85, planetId: 'moon-like' })
    const list = Object.fromEntries(g.researchList().map(r => [r.id, r]))
    expect(list.perchlorate.name).toBe('岩塵防護')
    expect(list.perchlorate.effect).toContain('尖銳岩塵')
    expect(list.stormWarning.name).toBe('太陽風暴預警')
    for (const r of Object.values(list)) expect(r.name + r.effect).not.toMatch(/沙塵|過氯酸|土壤毒性|衛星/)
  })

  it('a burst of particles cuts the AGI off, and early warning spares people most of the extra dose', () => {
    const run = (warned: boolean) => {
      const g = new Game({ seed: 'moon-burst', missionId: 'hibernation', arrivalIncDeg: 85, planetId: 'moon-like' })
      const b = g.foundBase(10, 18, '甲', 10, 10, { metals: 60, polymers: 20, parts: 15, water: 20, food: 5, oxygen: 5 })
      g.setAuto(b.id, false)
      g.state.ship.facilities.push('relay')
      if (warned) g.state.unlocked.push('stormWarning')
      for (let i = 0; i < 4000 && !(weatherAt(g, 10, 18).kind.id === 'particles' && weatherAt(g, 10, 18).k > 0.7); i++) g.state.t += g.solSeconds * 0.1
      expect(weatherAt(g, 10, 18).kind.id).toBe('particles')
      expect(agiCut(g, b)).toBe('太陽粒子事件')
      const from = b.dose
      g.advance(g.solSeconds * 0.05)
      return b.dose - from
    }
    const plain = run(false), warned = run(true)
    expect(warned).toBeGreaterThan(0)
    expect(warned).toBeLessThan(plain * 0.75)
  })
})
