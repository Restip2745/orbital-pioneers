import { describe, expect, it } from 'vitest'
import { Game } from '../src/sim/game'
import { landArk } from '../src/sim/landing'
import { ROAD_RECON, launchRoadRecon, reconOrigins, roadReconPlan, roverPos } from '../src/sim/roadRecon'
import { tileKm } from '../src/sim/network'
import { TILE_COLS, TILE_ROWS } from '../src/sim/terrain'
import { getPlanet, localize } from '../src/data/registry'

function landed(planetId = 'super-earth', seed = 'RR1') {
  const g = new Game({ seed, missionId: 'hibernation', arrivalIncDeg: 30, planetId })
  calm(g)
  for (let r = 8; r < TILE_ROWS - 8; r++) for (let c = 0; c < TILE_COLS; c++) {
    const t = g.tile(c, r)
    if (t.slopeDeg < 4 && t.bearing > 0.6 && !t.polarCap && !t.liquid) {
      g.state.surveyed[r * TILE_COLS + c] = 1
      expect(landArk(g, c, r)).toBe('')
      const b = g.state.bases.find(x => x.id === g.state.ship.landed!.baseId)!
      return { g, b }
    }
  }
  throw new Error('no site')
}

function calm(g: Game) {
  g.state.storms = []
  g.state.nextStormT = -1
}

/** Run until `done`, at most `sols`, with no storms unless asked. */
function run(g: Game, sols: number, done: () => boolean, storms = false) {
  for (let i = 0; i < sols * 10 && !done(); i++) {
    if (!storms) g.state.storms = []
    g.state.events = []
    g.advance(g.solSeconds / 10)
  }
  return done()
}

const near = (b: { col: number; row: number }, d = 1) => ({ col: (b.col + d) % TILE_COLS, row: b.row })
const team = (g: Game, id: number, n = 2) => g.peopleAt(id).slice(0, n).map(p => p.id)
const people = (g: Game) => g.state.bases.reduce((a, b) => a + b.adults, 0) + g.state.missions.reduce((a, m) => a + m.payload.crew, 0)

describe('recon teams after the ark has landed', () => {
  it('drives out from an outpost, surveys and comes home', () => {
    const { g, b } = landed()
    const to = near(b)
    expect(g.launchRecon(to.col, to.row, 2, 0, 3).ok).toBe(false)
    const adults = b.adults, robots = b.robots, all = people(g), food = b.stock.food
    const ids = team(g, b.id)
    expect(launchRoadRecon(g, b.id, to.col, to.row, 3, ids, 5)).toMatchObject({ ok: true })
    const m = g.state.missions[0]
    expect([m.phase, b.adults, b.robots]).toEqual(['drive', adults - 2, robots - 3])
    expect(b.stock.food).toBeLessThan(food)
    expect(g.landersFree()).toBe(g.state.ship.landers)
    g.advance(60)
    expect(g.peopleAt(`m${m.id}`).map(p => p.id).sort()).toEqual([...ids].sort())
    expect(run(g, 15, () => m.phase === 'surface')).toBe(true)
    expect((g.state.t - m.launchT) / g.solSeconds).toBeGreaterThan(tileKm(g, b.col, b.row, to.col, to.row) / (ROAD_RECON.speedKm * ROAD_RECON.driver) - 0.2)
    expect(run(g, 40, () => !g.state.missions.length)).toBe(true)
    expect(g.state.surveyed[to.row * TILE_COLS + to.col]).toBe(1)
    expect(m.surveyedN).toBeGreaterThan(1)
    expect(people(g)).toBeGreaterThanOrEqual(all - 1)
    expect(g.peopleAt(b.id).some(p => ids.includes(p.id))).toBe(true)
  })

  it('turns back at once when recalled on the way out', () => {
    const { g, b } = landed()
    const to = near(b)
    launchRoadRecon(g, b.id, to.col, to.row, 2, team(g, b.id), 5)
    const m = g.state.missions[0]
    for (let i = 0; i < 10; i++) { g.state.storms = []; g.advance(g.solSeconds / 10) }
    const at = roverPos(m)
    expect(g.recallRecon(m.id).ok).toBe(true)
    expect(m.phase).toBe('return')
    expect(roverPos(m).lon).toBeCloseTo(at.lon, 6)
    expect(roverPos(m).lat).toBeCloseTo(at.lat, 6)
    expect(g.recallRecon(m.id).ok).toBe(false)
    expect(run(g, 5, () => !g.state.missions.length)).toBe(true)
  })

  it('waits out a storm on the way, and goes home while the supplies still last', () => {
    const { g, b } = landed()
    const to = near(b)
    launchRoadRecon(g, b.id, to.col, to.row, 2, team(g, b.id), 3)
    const m = g.state.missions[0]
    g.state.storms = [{ id: 999, lat: 0, lon: 0, radius: Math.PI, maxRadius: Math.PI, global: true, startT: g.state.t, endT: g.state.t + 100 * g.solSeconds }]
    g.advance(g.solSeconds / 10)
    const done = m.road!.done
    g.advance(g.solSeconds / 10)
    expect(m.stormHold).toBe(true)
    expect(m.road!.done).toBe(done)
    expect(run(g, 60, () => !g.state.missions.length, true)).toBe(true)
    expect(m.payload.crew).toBe(2)
  })

  it('refuses what an outpost cannot send', () => {
    const { g, b } = landed()
    const to = near(b)
    const why = (over: { col?: number; row?: number; robots?: number; roles?: string[] }) => roadReconPlan(g, b.id, over.col ?? to.col, over.row ?? to.row, over.robots ?? 1, over.roles ?? [], 3).why
    expect(why({})).toBe('')
    expect(why({ col: (b.col + 30) % TILE_COLS })).toContain('行程上限')
    expect(why({ robots: 0 })).not.toBe('')
    expect(why({ robots: 99 })).toContain('機器人')
    expect(why({ roles: Array(9).fill('船員') })).toContain('座位')
    for (let i = 0; i < ROAD_RECON.teams; i++) expect(launchRoadRecon(g, b.id, to.col, to.row, 1, [], 3).ok).toBe(true)
    expect(why({})).toContain('派出去')
    expect(reconOrigins(g, (b.col + 30) % TILE_COLS, b.row)).toEqual([])
  })

  it('survives saving and loading on the road', () => {
    const { g, b } = landed()
    const to = near(b)
    launchRoadRecon(g, b.id, to.col, to.row, 2, team(g, b.id), 3)
    g.advance(g.solSeconds / 2)
    const h = new Game({ load: JSON.parse(g.serialize()) })
    expect(roverPos(h.state.missions[0])).toEqual(roverPos(g.state.missions[0]))
    expect(run(h, 40, () => !h.state.missions.length)).toBe(true)
  })

  it('goes by boat on the ocean world', () => {
    const p = getPlanet('global-ocean')
    expect(localize(p, '開探測車出發，停車等待')).toBe('開探測船出發，停船等待')
  })
})
