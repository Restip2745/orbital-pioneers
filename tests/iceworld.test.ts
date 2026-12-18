import { describe, expect, it } from 'vitest'
import { Game } from '../src/sim/game'
import { assessSite } from '../src/sim/advisor'
import { resolveEvent } from '../src/sim/events'
import { specialtyFor } from '../src/sim/network'
import { Terrain, TILE_COLS } from '../src/sim/terrain'
import { localize, PLANETS } from '../src/data/registry'

const ICE = 'ice-shell-ocean'

function ice(seed = 'ICE1') {
  const g = new Game({ seed, missionId: 'hibernation', arrivalIncDeg: 50, planetId: ICE })
  g.state.storms = []
  g.state.nextStormT = -1
  return g
}

/** The thinnest-shell flat tile, for warm-ground tests. */
function warmSite(g: Game) {
  let best = { col: 0, row: 0, shell: Infinity }
  for (let row = 6; row < 30; row++) for (let col = 0; col < TILE_COLS; col++) {
    const t = g.tile(col, row)
    if (t.slopeDeg < 10 && t.shellKm! < best.shell) best = { col, row, shell: t.shellKm! }
  }
  return best
}

const rich = { metals: 400, polymers: 200, parts: 200, water: 100, food: 80, oxygen: 80 }

describe('ice-shell ocean world', () => {
  it('is registered and starts a game on its own terrain', () => {
    expect(PLANETS[ICE]).toBeDefined()
    const g = ice()
    expect(g.state.planetId).toBe(ICE)
    expect(g.terrain.iceShell).toBe(true)
    // Water is the ground everywhere; metal and carbon vary, and some shell is thin enough to reach the ocean.
    const t = g.terrain.tiles
    expect(Math.min(...t.map(x => x.ice))).toBeGreaterThan(0.8)
    expect(t.some(x => x.shellKm! <= 12)).toBe(true)
    expect(t.some(x => x.shellKm! >= 25)).toBe(true)
    expect(t.filter(x => x.metal > 0.4).length).toBeLessThan(t.length * 0.2)
    expect(t.every(x => !x.polarCap)).toBe(true)
  })

  it('swaps facilities that need air for ice-world ones', () => {
    const g = ice()
    expect(g.hasBuildingDef('pfc')).toBe(false)
    expect(g.hasBuildingDef('deepdrill')).toBe(false)
    expect(g.buildingDef('atmo').name).toBe('電解槽')
    expect(g.buildingDef('sabatier').name).toBe('電解燃料廠')
    expect(g.buildingDef('chem').scalesWith).toBe('carbon')
    expect(g.hasBuildingDef('thermal') && g.hasBuildingDef('borehole') && g.hasBuildingDef('seawater')).toBe(true)
    // A hydrolox lander that has to burn all the way down.
    expect(g.tier.lander.name).toBe('冰原級登陸艇')
    expect(g.tier.lander.isp).toBe(450)
    expect(g.tier.lander.descentDvFactor).toBeGreaterThan(1)
    // Arden keeps its own list.
    const a = new Game({ seed: 'ICE1', missionId: 'hibernation', arrivalIncDeg: 50 })
    expect(a.hasBuildingDef('pfc')).toBe(true)
    expect(a.hasBuildingDef('thermal')).toBe(false)
    expect(a.buildingDef('atmo').name).toBe('大氣處理機')
  })

  it('speaks of plumes and hydrolox instead of dust and methalox', () => {
    const p = PLANETS[ICE]
    expect(localize(p, '沙塵暴切斷了路線')).toBe('冰羽切斷了路線')
    expect(localize(p, '方舟號甲烷液氧只剩 10 t')).toBe('方舟號氫氧推進劑只剩 10 t')
    expect(localize(PLANETS['cold-arid-rocky'], '沙塵暴')).toBe('沙塵暴')
    const g = ice()
    g.log('warn', '沙塵暴正朝偵查隊移動。')
    expect(g.state.log.at(-1)!.text).toBe('冰羽正朝偵查隊移動。')
    expect(g.researchList().find(r => r.id === 'stormWarning')!.name).toBe('冰羽預警')
  })

  it('plumes rise over thin shell and stay put', () => {
    const g = ice()
    g.state.nextStormT = g.state.t
    for (let i = 0; i < 400 && g.state.storms.length < 6; i++) {
      ;(g.planet as { dustStormChance: number }).dustStormChance = 2
      g.advance(3600 * 6)
    }
    const st = g.state.storms.filter(x => !x.global)
    expect(st.length).toBeGreaterThan(1)
    // All but the first (scheduled under the ship) start where the shell is thin.
    for (const x of st.slice(1)) {
      const { col, row } = Terrain.tileAt(x.lat, x.lon)
      expect(g.tile(col, row).shellKm!).toBeLessThan(16)
      expect(x.vLon).toBe(0)
    }
    expect(g.state.storms.some(x => x.global)).toBe(false)
  })

  it('rates sites by warmth, carbon and metal, not water', () => {
    const g = ice()
    g.state.scan.fill(1)
    const w = warmSite(g)
    const a = assessSite(g, w.col, w.row)!
    expect(a.factors.map(f => f.label)).toContain('冰殼')
    expect(a.factors.map(f => f.label)).not.toContain('水源')
    const t = g.tile(w.col, w.row)
    const sp = specialtyFor(t, Terrain.center(w.col, w.row).lat)
    expect(sp.id).not.toBe('ice')
  })

  it('heat engines only work on thin shell, and give more power the thinner it is', () => {
    const g = ice()
    const w = warmSite(g)
    const b = g.foundBase(w.col, w.row, '暖港', 10, 6, rich)
    b.auto = false
    expect(g.canBuild(b, 'thermal')).toBe('')
    expect(g.queueBuilding(b.id, 'thermal').ok).toBe(true)
    b.buildings.forEach(x => { x.progress = 1; x.done = true })
    g.computeRates(b, 0)
    const gen = b.rates.powerGen
    expect(gen).toBeGreaterThan(80)
    // A thick-shell site can't have one.
    let cold = { col: 0, row: 0 }
    for (let row = 6; row < 30; row++) for (let col = 0; col < TILE_COLS; col++) if (g.tile(col, row).shellKm! > 20) cold = { col, row }
    const c = g.foundBase(cold.col, cold.row, '寒港', 4, 2, rich)
    expect(g.canBuild(c, 'thermal')).toMatch(/冰殼太厚/)
  })

  it('a borehole reaches the ocean and the command decides what to do with it', () => {
    const g = ice()
    const w = warmSite(g)
    const b = g.foundBase(w.col, w.row, '鑽港', 20, 10, rich)
    b.auto = false
    b.level = 3
    g.state.bases.forEach(x => { x.items.reactorCore = 2 })
    expect(g.canBuild(b, 'seawater')).not.toBe('')
    expect(g.queueBuilding(b.id, 'borehole').ok).toBe(true)
    for (const id of ['thermal', 'thermal', 'thermal', 'reactor']) g.queueBuilding(b.id, id)
    b.buildings.forEach(x => { x.progress = 1; x.done = true })
    const shell = g.tile(b.col, b.row).shellKm!
    for (let i = 0; i < 400 && !b.ocean; i++) {
      b.stock.food = b.stock.oxygen = b.stock.water = 100
      g.advance(g.solSeconds)
      g.state.events = (g.state.events ?? []).filter(e => e.defId === 'ocean_life')
    }
    expect(b.ocean).toBe(true)
    expect(b.boreKm).toBeCloseTo(shell, 5)
    const ev = g.state.events!.find(e => e.defId === 'ocean_life')!
    expect(ev).toBeDefined()
    // Careful study: the brine plant is allowed but filtered.
    const r0 = g.state.research
    resolveEvent(g, ev.id, 1)
    expect(g.state.ocean!.choice).toBe('study')
    expect(g.state.research).toBeGreaterThan(r0)
    expect(g.canBuild(b, 'seawater')).toBe('')
    // Had the command protected the ocean, no outpost could have one.
    g.state.ocean!.choice = 'protect'
    expect(g.canBuild(b, 'seawater')).toMatch(/保護海洋/)
  })

  it('survives a save and load', () => {
    const g = ice('ICE2')
    g.advance(g.solSeconds * 3)
    const g2 = new Game({ load: JSON.parse(g.serialize()) })
    expect(g2.planet.id).toBe(ICE)
    expect(g2.terrain.tiles[100].shellKm).toBeCloseTo(g.terrain.tiles[100].shellKm!, 9)
    expect(g2.buildingDef('atmo').name).toBe('電解槽')
  })
})
