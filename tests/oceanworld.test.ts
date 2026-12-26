import { describe, expect, it } from 'vitest'
import { Game } from '../src/sim/game'
import { assessSite, baseAdvice } from '../src/sim/advisor'
import { eventDef } from '../src/sim/events'
import { canAnnex } from '../src/sim/hinterland'
import { arkLandingCheck } from '../src/sim/landing'
import { buildRoute, routeBetween, tileKm } from '../src/sim/network'
import { milestonesFor, optionalMilestone } from '../src/sim/saga'
import { sheltering } from '../src/sim/crisis'
import { AIR_GAP_M, bigWave, crestT, crisisPeakHs, drawWave, inWaveWindow, seaHs, waveHits, waveWindow } from '../src/sim/waves'
import { MOOR_KM, currentAt, deckOf, driftPath, holdKw, moored, movePlan, startMove, stopMove } from '../src/sim/ocean'
import { Terrain, TILE_COLS, TILE_ROWS } from '../src/sim/terrain'
import { PLANETS } from '../src/data/registry'
import * as THREE from 'three'
import { SeaWaves, waveUniforms } from '../src/render/sea'
import type { BaseState } from '../src/sim/state'

const OCEAN = 'global-ocean'
const rich = { metals: 400, polymers: 400, parts: 200, water: 300, food: 200, oxygen: 200 }

/** An ocean world without weather or eddies, everything mapped. */
function world(seed = 'OC1') {
  const g = new Game({ seed, missionId: 'hibernation', arrivalIncDeg: 30, planetId: OCEAN })
  calm(g)
  g.state.surveyed.fill(1)
  g.state.scan.fill(1)
  return g
}
function calm(g: Game) {
  g.state.storms = []
  g.state.nextStormT = -1
  g.state.crisisNextT = Infinity
  g.state.eddies = []
}

/** The first region that fits, away from the poles. */
function find(g: Game, ok: (t: ReturnType<Game['tile']>, col: number, row: number) => boolean) {
  for (let row = 4; row < TILE_ROWS - 4; row++) for (let col = 0; col < TILE_COLS; col++) {
    if (!g.baseAt(col, row) && ok(g.tile(col, row), col, row)) return { col, row }
  }
  throw new Error('no such region')
}
const deepWarm = (g: Game, minMs = 0, maxMs = 9) => find(g, t => t.shallowKm! > MOOR_KM + 0.5 && t.heat! > 0.6 && t.curMs! >= minMs && t.curMs! <= maxMs)
const vents = (g: Game) => find(g, t => t.shallowKm! <= MOOR_KM && t.vent! > 0.35 && t.heat! > 0.3)
const found = (g: Game, at: { col: number; row: number }, name = 'A') => {
  const b = g.foundBase(at.col, at.row, name, 8, 4, rich)
  b.auto = false
  return b
}
const add = (g: Game, b: BaseState, ...defs: string[]) => {
  for (const def of defs) b.buildings.push({ uid: g.state.nextId++, def, progress: 1, done: true, broken: false })
}
function run(g: Game, sols: number, each?: () => void) {
  for (let i = 0; i < sols * 4; i++) { calm(g); g.state.events = []; each?.(); g.advance(g.solSeconds / 4) }
}
const cutPower = (b: BaseState) => { for (const x of b.buildings) { x.broken = true; x.downUntil = Infinity } }

describe('ocean world', () => {
  it('is all sea, with ridges, vents, deep plains and a warm belt', () => {
    expect(PLANETS[OCEAN]).toBeDefined()
    for (const seed of ['OC1', 'OC2']) {
      const g = world(seed), t = g.terrain.tiles
      expect(g.terrain.ocean).toBe(true)
      expect(t.every(x => !x.liquid && x.elevationKm === 0 && x.depthKm! > 0.1 && x.shallowKm! <= x.depthKm! + 1e-6)).toBe(true)
      const moor = t.filter(x => x.shallowKm! <= MOOR_KM).length / t.length
      expect(moor).toBeGreaterThan(0.03)
      expect(moor).toBeLessThan(0.12)
      expect(t.some(x => x.vent! > 0.5)).toBe(true)
      expect(t.filter(x => x.bed === 'plain').every(x => x.vent === 0)).toBe(true)
      const mean = t.reduce((a, x) => a + x.curMs!, 0) / t.length
      expect(mean).toBeGreaterThan(0.1)
      expect(mean).toBeLessThan(0.4)
      expect(t.some(x => x.polarCap)).toBe(true)
    }
  })

  it('lets landers set outposts down on the sea, but not on sea ice', () => {
    const g = world()
    const at = deepWarm(g)
    expect(assessSite(g, at.col, at.row)!.blockers).toEqual([])
    expect(g.foundOutpost(at.col, at.row, 'A', 8, 1).msg).toBe('')
    const i = g.terrain.tiles.findIndex(t => t.polarCap)
    expect(g.foundOutpost(i % TILE_COLS, Math.floor(i / TILE_COLS), 'B', 8, 1).ok).toBe(false)
  })

  it('holds its place with power that grows with the cube of the current, and moors for nothing', () => {
    expect(holdKw(0.4) / holdKw(0.2)).toBeCloseTo(8, 5)
    const g = world()
    const b = found(g, deepWarm(g, 0.2)), m = found(g, vents(g), 'B')
    run(g, 2)
    expect(moored(g, b)).toBe(false)
    expect(moored(g, m)).toBe(true)
    expect(b.rates.sea!.want).toBeGreaterThan(1)
    expect(b.rates.sea!.got).toBeCloseTo(b.rates.sea!.want, 5)
    expect(m.rates.sea!.want).toBe(0)
    expect(b.sea?.adrift).toBeUndefined()
  })

  it('drifts with the current when the power fails, region by region, and stops when it is back', () => {
    const g = world()
    const at = find(g, (t, col, row) => t.shallowKm! > MOOR_KM + 0.5 && t.curMs! > 0.25 && [-1, 0, 1].every(d => [-1, 0, 1].every(e => g.tile((col + d + TILE_COLS) % TILE_COLS, row + e).shallowKm! > MOOR_KM + 0.3)))
    const b = found(g, at)
    run(g, 1)
    const path = driftPath(g, b)
    const heading = currentAt(g, ...(Object.values(Terrain.center(at.col, at.row)) as [number, number])).deg
    cutPower(b)
    // The batteries bridge the first hours.
    g.advance(g.solSeconds / 24)
    expect(b.sea?.adrift).toBeUndefined()
    const saves = () => { cutPower(b); for (const k of ['oxygen', 'water', 'food'] as const) b.stock[k] = 200; b.adults = 8; b.stock.parts = 0; b.stock.metals = 0 }
    run(g, 9, saves)
    expect(b.sea!.adrift!.km).toBeGreaterThan(100)
    expect([b.col, b.row]).not.toEqual([at.col, at.row])
    expect(path.length).toBeGreaterThan(0)
    expect(path.slice(0, 4).some(p => p.col === b.col && p.row === b.row)).toBe(true)
    expect(heading).toBeGreaterThanOrEqual(0)
    // Power back: it stays where it is.
    for (const x of b.buildings) { x.broken = false; x.downUntil = undefined }
    run(g, 2)
    expect(b.sea!.adrift).toBeUndefined()
    const p = { ...b.sea! }
    run(g, 5)
    expect(b.sea!.lat).toBeCloseTo(p.lat, 9)
  })

  it('never drifts when moored', () => {
    const g = world(), at = vents(g), b = found(g, at)
    run(g, 20, () => { cutPower(b); b.stock.oxygen = b.stock.water = b.stock.food = 200; b.stock.parts = b.stock.metals = 0 })
    expect([b.col, b.row]).toEqual([at.col, at.row])
  })

  it('moves a floating outpost to another region, work slowed on the way, and refuses moored or taken ones', () => {
    const g = world(), at = deepWarm(g, 0, 0.2), b = found(g, at)
    add(g, b, 'reactor', 'deck', 'chem')
    run(g, 1)
    const to = { col: (at.col + 2) % TILE_COLS, row: at.row }
    const p = movePlan(g, b, to.col, to.row)
    expect(p.why).toBe('')
    expect(p.km).toBeCloseTo(tileKm(g, at.col, at.row, to.col, to.row), -1)
    expect(p.sols).toBeGreaterThan(10)
    expect(startMove(g, b.id, to.col, to.row).ok).toBe(true)
    run(g, 2)
    expect(b.rates.net.polymers).toBeLessThanOrEqual(0)
    expect(g.canBuild(b, 'solar')).toContain('搬遷')
    expect(g.transportCheck(b.id, { colonists: 0, crew: 0, robots: 0, embryos: 0, stock: { parts: 1 }, items: {} })).toContain('搬遷')
    run(g, p.sols * 1.6)
    expect([b.col, b.row]).toEqual([to.col, to.row])
    expect(b.sea!.move).toBeUndefined()
    expect(g.state.saga?.done.seaMove).toBeDefined()
    const m = found(g, find(g, (t, col, row) => t.shallowKm! <= MOOR_KM && !(col === b.col && row === b.row)), 'M')
    expect(movePlan(g, m, at.col, at.row).why).toContain('錨定')
    expect(movePlan(g, b, m.col, m.row).why).toContain('M')
  })

  it('can stop half-way and stay there', () => {
    const g = world(), at = deepWarm(g, 0, 0.2), b = found(g, at)
    add(g, b, 'reactor', 'deck')
    run(g, 1)
    expect(startMove(g, b.id, (at.col + 3) % TILE_COLS, at.row).ok).toBe(true)
    run(g, 6)
    expect(stopMove(g, b.id).ok).toBe(true)
    expect(b.sea!.move).toBeUndefined()
    expect(Terrain.tileAt(b.sea!.lat, b.sea!.lon)).toMatchObject({ col: b.col, row: b.row })
  })

  it('needs deck space, and mines only where the floor is in reach', () => {
    const g = world(), b = found(g, vents(g)), d = found(g, deepWarm(g), 'D')
    expect(g.canBuild(b, 'mine')).toBe('')
    expect(g.canBuild(d, 'mine')).toContain('海太深')
    while (deckOf(g, b).used < deckOf(g, b).slots) add(g, b, 'atmo')
    expect(g.canBuild(b, 'atmo')).toContain('甲板滿了')
    expect(g.canBuild(b, 'atmo')).not.toContain('不足')
    expect(g.canBuild(b, 'deck')).toBe('')
    expect(baseAdvice(g, b).some(a => a.build === 'deck')).toBe(true)
    add(g, b, 'deck')
    expect(g.canBuild(b, 'atmo')).toBe('')
    // No sea floor to mine: iron comes out of the water.
    expect(baseAdvice(g, d).some(a => a.build === 'mine' || a.waitingIds?.includes('mine'))).toBe(false)
  })

  it('opens sea routes at once, pauses them out of range and takes hinterland only over shallow floor', () => {
    const g = world(), at = deepWarm(g, 0, 0.3)
    const a = found(g, at), b = found(g, { col: (at.col + 2) % TILE_COLS, row: at.row }, 'B')
    const metals = a.stock.metals
    expect(buildRoute(g, a.id, b.id).ok).toBe(true)
    const r = routeBetween(g, a.id, b.id)!
    expect(r.done).toBe(true)
    expect(a.stock.metals).toBe(metals)
    b.col = (at.col + 20) % TILE_COLS
    run(g, 0.5)
    expect(r.far && r.cut).toBe(true)
    b.col = (at.col + 1) % TILE_COLS
    run(g, 0.5)
    expect(r.far).toBeFalsy()
    expect(r.cut).toBe(false)
    a.level = 4
    const near = [-2, -1, 0, 1, 2].flatMap(dc => [-2, -1, 0, 1, 2].map(dr => ({ col: (at.col + dc + TILE_COLS) % TILE_COLS, row: at.row + dr }))).filter(q => !g.baseAt(q.col, q.row))
    for (const q of near) if (g.tile(q.col, q.row).shallowKm! > MOOR_KM) expect(canAnnex(g, a, q.col, q.row)).toContain('海太深')
  })

  it('lets the ark down on the sea only with its floats', () => {
    const g = world(), at = deepWarm(g)
    expect(arkLandingCheck(g, at.col, at.row).why).toContain('海上降落模組')
    g.state.ship.modules.push('seafloat')
    expect(arkLandingCheck(g, at.col, at.row).why).not.toContain('海上降落模組')
  })

  it('aims for a floating city; the second ark is optional here', () => {
    const g = world()
    const ids = milestonesFor(g).map(m => m.id)
    expect(ids).toEqual(expect.arrayContaining(['seaMine', 'seaMove', 'floatingCity']))
    expect(optionalMilestone(g, 'ark2')).toBe(true)
    const arden = new Game({ seed: 'X', missionId: 'hibernation', arrivalIncDeg: 30, planetId: 'cold-arid-rocky' })
    expect(milestonesFor(arden).map(m => m.id)).not.toContain('floatingCity')
    expect(optionalMilestone(arden, 'ark2')).toBe(false)
  })

  it('has events of its own, none of them on dry worlds', () => {
    const g = world(), b = found(g, deepWarm(g))
    add(g, b, 'solar', 'icemine', 'atmo')
    const dry = new Game({ seed: 'X', missionId: 'hibernation', arrivalIncDeg: 30, planetId: 'cold-arid-rocky' })
    const d = dry.foundBase(10, 18, 'D', 8, 4, rich)
    const c0 = Terrain.center(b.col, b.row)
    expect(eventDef('rogue_wave')!.weight(g, b)).toBe(0)
    g.state.storms.push({ lat: c0.lat, lon: c0.lon, radius: 0.12, startT: 0, endT: 1e12 })
    for (const id of ['rogue_wave', 'whirlpool', 'pumice', 'flooding', 'sea_move']) {
      const def = eventDef(id)!
      expect(def.weight(dry, d), id).toBe(0)
      if (id === 'whirlpool' || id === 'sea_move') continue
      expect(def.weight(g, b), id).toBeGreaterThan(0)
      const made = def.create(g, b)
      if (!made) continue
      const ev = { id: 1, defId: id, baseId: b.id, t: 0, ...made }
      expect(def.text(g, ev, b)).not.toContain('undefined')
      expect(def.options(g, ev, b).length).toBeGreaterThanOrEqual(3)
      for (const o of def.options(g, ev, b)) if (!o.blocked) expect(o.resolve()).not.toContain('undefined')
    }
    expect(eventDef('discovery')!.weight(g, b)).toBe(0)
  })
})

describe('the sea in view', () => {
  it('stays under the decks in a cyclone, and rises with a storm', () => {
    const g = world()
    const b = find(g, t => t.waveM! < 3)
    const calm = seaHs(g, b.col, b.row)
    const c = Terrain.center(b.col, b.row)
    g.state.storms.push({ lat: c.lat, lon: c.lon, radius: 0.12, startT: 0, endT: 1e12 })
    expect(seaHs(g, b.col, b.row)).toBeGreaterThan(calm * 1.8)
    const u = waveUniforms(), w = new SeaWaves(u, new THREE.Vector3(1, 0, 0), 6e6, 5.5)
    w.aim(70, new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 1, 0))
    w.update(0, 12, true)
    let top = 0, sq = 0, n = 0
    for (let t = 0; t < 40; t++) {
      w.update(7.3, 12, true)
      for (let i = 0; i < 900; i++) {
        const y = w.at(new THREE.Vector3(1, (i % 30) * 23 / 6e6, Math.floor(i / 30) * 29 / 6e6))
        top = Math.max(top, y); sq += y * y; n++
      }
    }
    expect(4 * Math.sqrt(sq / n)).toBeGreaterThan(10)
    expect(4 * Math.sqrt(sq / n)).toBeLessThan(14)
    expect(top).toBeLessThan(AIR_GAP_M)
  })
})

describe('waves over the deck', () => {
  const season = (g: Game, severity = 1) => {
    const t = g.state.t
    g.state.crisis = { n: 0, phase: 'on', start: t, end: t + 24 * g.solSeconds, severity, deaths: {}, broken: {} }
  }
  const crowd = (g: Game) => {
    const b = found(g, find(g, t => t.waveM! > 2.8 && t.waveM! < 3.4))
    add(g, b, 'solar', 'icemine', 'atmo')
    b.adults = 60
    return b
  }

  it('pass under in a cyclone and come over in the great wave season', () => {
    const g = world(), b = crowd(g)
    season(g)
    expect(bigWave(crisisPeakHs(g, b)!).over).toBeGreaterThan(0)
    expect(bigWave(crisisPeakHs(g, b)!).m).toBeGreaterThan(30)
    // Between two crests of the swell even the biggest passes under.
    g.state.t = (crestT(g, 0) + crestT(g, 1)) / 2
    expect(bigWave(seaHs(g, b.col, b.row)).over).toBeLessThan(0)
    g.state.t = crestT(g, 1)
    expect(seaHs(g, b.col, b.row)).toBeCloseTo(crisisPeakHs(g, b)!, 1)
    for (let i = 0; i < 200; i++) expect(drawWave(g, 20)).toBeLessThanOrEqual(47)
  })

  it('kill and break things, far fewer people when the outpost shelters', () => {
    const toll = (shelter: boolean, hard: boolean) => {
      const g = world(), b = crowd(g)
      season(g)
      b.shelter = shelter
      let dead = 0, broken = 0
      for (let i = 0; i < 80; i++) {
        b.adults = 60
        for (const x of b.buildings) { x.broken = false; x.hard = hard }
        waveHits(g, b, 34)
        dead += 60 - b.adults
        broken += b.buildings.filter(x => x.broken).length
      }
      return { dead: dead / 80, broken: broken / 80 }
    }
    const open = toll(false, false), ready = toll(false, true), safe = toll(true, false)
    expect(open.dead).toBeGreaterThan(0.8)
    expect(open.broken).toBeGreaterThan(0)
    expect(ready.dead).toBeLessThan(open.dead * 0.7)
    expect(ready.broken).toBeLessThan(open.broken)
    expect(safe.dead).toBeLessThan(open.dead * 0.3)
  })

  it('leave an outpost alone when they pass under the deck', () => {
    const g = world(), b = crowd(g)
    waveHits(g, b, 29)
    expect(b.adults).toBe(60)
    expect(b.buildings.some(x => x.broken)).toBe(false)
  })

  it('are foreseen as a span of days once researched, and an outpost can shelter just then', () => {
    const g = world(), b = crowd(g)
    season(g)
    const c = g.state.crisis!
    const scan = () => {
      let shut = 0, n = 0
      for (g.state.t = c.start; g.state.t < c.end; g.state.t += 0.1 * g.solSeconds) { n++; if (sheltering(g, b)) shut++ }
      return shut / n
    }
    b.shelter = true
    b.shelterWarned = true
    g.state.t = crestT(g, 1)
    expect(waveWindow(g)).toBeUndefined()
    expect(scan()).toBe(1)
    g.state.unlocked.push('waveForecast')
    for (let k = 0; crestT(g, k) < c.end; k++) {
      g.state.t = crestT(g, k)
      expect(inWaveWindow(g), `crest ${k}`).toBe(true)
      expect(waveWindow(g)!.k).toBe(k)
    }
    const share = scan()
    expect(share).toBeGreaterThan(0.25)
    expect(share).toBeLessThan(0.7)
    const wide = share
    g.state.study = { pts: {}, done: ['weather'], bank: 0 }
    expect(scan()).toBeLessThan(wide * 0.7)
    expect(world().researchList().some(r => r.id === 'waveForecast')).toBe(true)
  })

  it('come with a warning from the AGI, once for each crest', () => {
    const g = world(), b = crowd(g)
    season(g)
    g.state.unlocked.push('waveForecast')
    const said = () => g.state.log.filter(l => l.text.includes('可能出現極端巨浪')).length
    const until = crestT(g, 1)
    for (let i = 0; i < 400 && g.state.t < until; i++) g.advance(0.05 * g.solSeconds)
    expect(b.sea?.crest).toBe('0:1')
    expect(said()).toBe(2)
  })
})
