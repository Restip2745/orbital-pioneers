import { describe, expect, it } from 'vitest'
import { weatherAt } from '../src/sim/weather'
import { Game } from '../src/sim/game'
import { assessSite, baseAdvice } from '../src/sim/advisor'
import { eventDef } from '../src/sim/events'
import { canAnnex, startAnnex } from '../src/sim/hinterland'
import { specialtyFor } from '../src/sim/network'
import { Terrain, TILE_COLS, TILE_ROWS } from '../src/sim/terrain'
import { localize, PLANETS } from '../src/data/registry'

const SEA = 'methane-sea'

function world(seed = 'MS1') {
  const g = new Game({ seed, missionId: 'hibernation', arrivalIncDeg: 60, planetId: SEA })
  g.state.storms = []
  g.state.nextStormT = -1
  return g
}

const rich = { metals: 400, polymers: 200, parts: 200, water: 100, food: 80, oxygen: 80 }

/** A flat dry coastal region with open sea next door (east or west, same row). */
function coast(g: Game) {
  for (let row = 1; row < TILE_ROWS - 1; row++) for (let col = 0; col < TILE_COLS; col++) {
    const t = g.tile(col, row)
    if (t.liquid || !t.shore || t.slopeDeg > 8) continue
    for (const dc of [1, -1]) {
      const c = (col + dc + TILE_COLS) % TILE_COLS
      if (g.tile(c, row).liquid) return { col, row, sea: { col: c, row } }
    }
  }
  throw new Error('no coast')
}

describe('methane-sea world', () => {
  it('is registered and has seas, coasts, rivers and dunes', () => {
    expect(PLANETS[SEA]).toBeDefined()
    const g = world()
    expect(g.terrain.methaneSea).toBe(true)
    const t = g.terrain.tiles
    const liquid = t.filter(x => x.liquid).length
    expect(liquid).toBeGreaterThan(t.length * 0.05)
    expect(liquid).toBeLessThan(t.length * 0.4)
    expect(t.some(x => x.shore)).toBe(true)
    expect(t.some(x => (x.flow ?? 0) > 0.5)).toBe(true)
    expect(t.some(x => (x.dunes ?? 0) > 0.4)).toBe(true)
    // Metal is scarce; the climate is the same few kelvin everywhere.
    expect(t.filter(x => x.metal > 0.4).length).toBeLessThan(t.length * 0.15)
    const temps = t.map(x => x.temperatureK)
    expect(Math.max(...temps) - Math.min(...temps)).toBeLessThan(12)
    // Seas are flat: every liquid point sits at the same level.
    const sea = g.terrain.seaLevelKm
    const [x, y, z] = [0, 1, 0]
    if (g.terrain.seaDepth(x, y, z) > 0) expect(g.terrain.elevationKm(x, y, z)).toBeCloseTo(sea, 9)
    // The ark parks above the haze.
    expect(g.state.orbit.altKm).toBeGreaterThan(g.planet.minOrbitKm)
  })

  it('swaps sun-powered and air-processing facilities for river, wind and fission power', () => {
    const g = world()
    for (const id of ['pfc', 'deepdrill', 'berm']) expect(g.hasBuildingDef(id)).toBe(false)
    expect(g.buildingDef('solar').hidden).toBe(true)
    expect(g.buildingDef('atmo').name).toBe('電解槽')
    expect(g.buildingDef('sabatier').name).toBe('甲烷燃料廠')
    expect(g.buildingDef('chem').scalesWith).toBe('carbon')
    expect(g.buildingDef('reactor').power).toBeGreaterThan(100)
    for (const id of ['hydro', 'wind', 'floater', 'seabuoy']) expect(g.hasBuildingDef(id)).toBe(true)
    expect(g.tier.orbital.some(o => o.id === 'mirror')).toBe(false)
    // Parachutes: landing costs a fraction of what it costs on Arden.
    expect(g.tier.lander.descentDvFactor).toBeLessThan(0.1)
    expect(g.tier.lander.name).toBe('霧原級登陸艇')
  })

  it('speaks of methane rain instead of dust', () => {
    const p = PLANETS[SEA]
    expect(localize(p, '沙塵暴切斷了路線')).toBe('甲烷暴雨切斷了路線')
    expect(localize(p, '建造 Sabatier 燃料廠')).toBe('建造 甲烷燃料廠')
  })

  it('keeping people warm costs more power, and the kit brings its own fission unit', () => {
    const g = world()
    const { col, row } = coast(g)
    const b = g.foundBase(col, row, '霧港', 8, 0, rich)
    b.auto = false
    g.computeRates(b, 0)
    // An average day; cold and warm air move it a little.
    expect(b.rates.lifePower! / (8 * 2 * 1.6)).toBeCloseTo(weatherAt(g, col, row).heat, 5)
    expect(Math.abs(weatherAt(g, col, row).heat - 1)).toBeLessThan(0.16)
    // The kit's solar panels give next to nothing; the core's fission unit carries the outpost.
    expect(b.rates.powerGen).toBeGreaterThan(45)
    expect(b.rates.powerGen).toBeLessThan(50)
    expect(b.rates.powerGen).toBeGreaterThan(b.rates.lifePower!)
  })

  it('river power follows the runoff and rises in a storm', () => {
    const g = world()
    let wet = { col: 0, row: 0, flow: -1 }, dry = { col: 0, row: 0, flow: 2 }
    for (let row = 4; row < 32; row++) for (let col = 0; col < TILE_COLS; col++) {
      const t = g.tile(col, row)
      if (t.liquid || t.slopeDeg > 15) continue
      if (t.flow! > wet.flow) wet = { col, row, flow: t.flow! }
      if (t.flow! < dry.flow) dry = { col, row, flow: t.flow! }
    }
    const kw = (site: { col: number; row: number }) => {
      const b = g.foundBase(site.col, site.row, `站${site.col}`, 4, 0, rich)
      b.auto = false
      const before = b.rates.powerGen
      g.computeRates(b, 0)
      const base = b.rates.powerGen
      b.buildings.push({ uid: g.state.nextId++, def: 'hydro', progress: 1, done: true, broken: false })
      g.computeRates(b, 0)
      void before
      return { b, kw: b.rates.powerGen - base }
    }
    const w = kw(wet), d = kw(dry)
    expect(w.kw).toBeGreaterThan(d.kw * 2)
    const { lat, lon } = Terrain.center(wet.col, wet.row)
    g.state.storms.push({ lat, lon, radius: 0.2, vLat: 0, vLon: 0, until: g.state.t + 1e6 } as never)
    // Against an average day: rivers already run high after a few wet sols.
    const base0 = w.b.rates.powerGen - w.kw
    const calm = g.buildingDef('hydro').power * g.groundFactor(g.buildingDef('hydro'), { col: wet.col, row: wet.row }) / 1.5
    g.computeRates(w.b, 0)
    expect(w.b.rates.powerGen - base0).toBeGreaterThan(calm * 1.3)
  })

  it('nothing lands on the sea; a coastal outpost puts floating platforms on it', () => {
    const g = world()
    const c = coast(g)
    expect(g.liquid(c.sea.col, c.sea.row)).toBe(true)
    expect(g.foundOutpost(c.sea.col, c.sea.row, '海上', 4, 0).ok).toBe(false)
    expect(g.launchRecon(c.sea.col, c.sea.row, 2, 0, 5).msg).toMatch(/甲烷海/)
    g.state.scan.fill(1)
    expect(assessSite(g, c.sea.col, c.sea.row)!.blockers.join()).toMatch(/甲烷海/)
    const b = g.foundBase(c.col, c.row, '岸港', 20, 6, rich)
    b.auto = false
    b.level = 2
    expect(canAnnex(g, b, c.sea.col, c.sea.row)).toBe('')
    expect(startAnnex(g, b.id, c.sea.col, c.sea.row).ok).toBe(true)
    const a = b.annexes![0]
    a.progress = 1; a.done = true
    for (let i = 0; i < 2; i++) b.buildings.push({ uid: g.state.nextId++, def: 'reactor', progress: 1, done: true, broken: false })
    // Land facilities stay ashore, platforms stay at sea.
    expect(g.canBuild(b, 'mine', a.id)).toMatch(/浮動平台/)
    expect(g.canBuild(b, 'floater')).toMatch(/海面/)
    expect(g.canBuild(b, 'floater', a.id)).toBe('')
    const p0 = (() => { g.computeRates(b, 0); return b.rates.net.polymers })()
    b.buildings.push({ uid: g.state.nextId++, def: 'floater', progress: 1, done: true, broken: false, annex: a.id })
    g.computeRates(b, 0)
    expect(b.rates.net.polymers).toBeGreaterThan(p0 + 0.1)
  })

  it('rates sites by rivers, coasts, organics and metal, not sunlight', () => {
    const g = world()
    g.state.scan.fill(1)
    const c = coast(g)
    const labels = assessSite(g, c.col, c.row)!.factors.map(f => f.label)
    expect(labels).toEqual(expect.arrayContaining(['河流', '海岸', '有機物', '金屬礦']))
    expect(labels).not.toContain('日照')
    const sp = specialtyFor(g.tile(c.col, c.row), Terrain.center(c.col, c.row).lat)
    expect(sp.id).not.toBe('solar')
  })

  it('floods come down the rivers; thick air stops meteorites', () => {
    const g = world()
    let wet = { col: 0, row: 0, flow: -1 }
    for (let row = 4; row < 32; row++) for (let col = 0; col < TILE_COLS; col++) {
      const t = g.tile(col, row)
      if (!t.liquid && t.flow! > wet.flow) wet = { col, row, flow: t.flow! }
    }
    const b = g.foundBase(wet.col, wet.row, '河港', 6, 2, rich)
    for (const id of ['habitat', 'icemine', 'chem']) b.buildings.push({ uid: g.state.nextId++, def: id, progress: 1, done: true, broken: false })
    expect(eventDef('flood')!.weight(g, b)).toBeGreaterThan(0)
    expect(eventDef('impact')!.weight(g, b)).toBe(0)
  })

  it('a self-governing outpost picks power this world can use, never solar panels', () => {
    for (const seed of ['MS1', 'MS3']) {
      const g = world(seed)
      const { col, row } = coast(g)
      const b = g.foundBase(col, row, '自治港', 30, 4, rich)
      g.state.ship.items.reactorCore = 0
      b.items = {}
      const power = baseAdvice(g, b).filter(a => a.build && g.buildingDef(a.build).power > 0 || a.build === 'solar')
      expect(power.length).toBeGreaterThan(0)
      for (const a of power) expect(['hydro', 'wind']).toContain(a.build)
      // Left to run itself, it never queues a solar array.
      g.stopOnDecisions = false
      for (let i = 0; i < 60; i++) { g.advance(g.solSeconds); g.state.events = []; g.state.requests = [] }
      expect(b.buildings.filter(x => x.def === 'solar').length).toBe(1)
    }
  }, 30_000)

  it('survives a save and load', () => {
    const g = world('MS2')
    g.advance(g.solSeconds * 2)
    const g2 = new Game({ load: JSON.parse(g.serialize()) })
    expect(g2.planet.id).toBe(SEA)
    expect(g2.terrain.tiles[200].flow).toBeCloseTo(g.terrain.tiles[200].flow!, 9)
    expect(g2.terrain.seaLevelKm).toBeCloseTo(g.terrain.seaLevelKm, 9)
  })
})
