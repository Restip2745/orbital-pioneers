import { describe, expect, it } from 'vitest'
import { autoplay } from '../src/sim/autoplayer'
import { crisisLead, sheltering } from '../src/sim/crisis'
import { Game } from '../src/sim/game'
import { FIRST_ODDS, IMPACTS, METEORS, autoMeteor, canEvacuate, evacHours, impactsPerYear, meteorView, orderMeteor, smallest, spreadStores, stepMeteors, type MeteorEvent, type MeteorKind, type MeteorState } from '../src/sim/meteor'
import { stepUnlocks, unlocked } from '../src/sim/unlock'
import { meteorCard, meteorDialog } from '../src/ui/meteor'
import { introView } from '../src/ui/intro'

const HOUR = 3600

/** An outpost of 40 with a dozen facilities, on any world. */
function colony(planetId = 'cold-arid-rocky', seed = 'meteor'): Game {
  const g = new Game({ seed, planetId, missionId: 'hibernation', arrivalIncDeg: 30 })
  let at = { col: 0, row: 0 }
  for (let i = 0; i < 400; i++) { at = { col: i % 40, row: 8 + (i % 12) }; if (!g.baseAt(at.col, at.row)) break }
  const uid = () => g.state.nextId++
  g.state.bases.push({
    id: uid(), name: '測試站', col: at.col, row: at.row, founded: g.state.t, adults: 40, children: [], robots: 4, embryos: 0,
    buildings: ['outpost', 'habitat', 'habitat', 'greenhouse', 'icemine', 'reactor', 'mine', 'chem', 'fab', 'pad'].map(def => ({ uid: uid(), def, progress: 1, done: true, broken: false })),
    stock: { metals: 20, polymers: 10, parts: 10, water: 40, food: 30, oxygen: 20, methalox: 10 }, items: {},
  } as never)
  g.computeRates(g.state.bases[0], 0)
  return g
}

const withTelescope = (g: Game) => { g.state.ship.facilities.push('telescope'); return g }

function send(g: Game, kind: MeteorKind, o: Partial<MeteorState> = {}): MeteorState {
  const lead = METEORS[kind].lead[1]
  g.state.meteor = { n: 3, kind, size: METEORS[kind].size[0], t: g.state.t + lead * HOUR, baseId: g.state.bases[0].id, hit: true, luck: 0.1, ...o }
  return g.state.meteor
}

/** Move the clock on without the rest of the simulation. */
function run(g: Game, hours: number, step = 0.5): void {
  for (let h = 0; h < hours; h += step) { g.state.t += step * HOUR; stepMeteors(g) }
}

/** Until somebody sees it. */
function sight(g: Game): void {
  while (g.state.meteor && g.state.meteor.seen === undefined) run(g, 0.5)
}

describe('seeing meteorites coming', () => {
  it('a telescope sees them days ahead, the ark only hours ahead and never the small ones', () => {
    const seenAt = (g: Game, kind: MeteorKind) => {
      const m = send(g, kind)
      while (g.state.meteor === m && m.seen === undefined) run(g, 0.5)
      return m.seen === undefined ? 0 : (m.t - m.seen) / HOUR
    }
    expect(seenAt(withTelescope(colony()), 'house')).toBeGreaterThan(40)
    expect(seenAt(withTelescope(colony()), 'hill')).toBeGreaterThan(148)
    expect(seenAt(withTelescope(colony()), 'rock')).toBeGreaterThan(4)
    expect(seenAt(colony(), 'house')).toBeLessThanOrEqual(3)
    expect(seenAt(colony(), 'hill')).toBeLessThanOrEqual(10)
    expect(seenAt(colony(), 'rock')).toBe(0)
  })

  it('the odds shown are honest: of the ones still possible late on, about that share strike', () => {
    let shown = 0, struck = 0, n = 0
    const g = withTelescope(colony())
    for (let i = 0; i < 6000; i++) {
      const hit = (i * 0.6180339) % 1 < FIRST_ODDS, luck = (i * 0.7548777) % 1
      const m = send(g, 'house', { hit, luck, seen: g.state.t })
      g.state.t = m.t - 8 * HOUR
      stepMeteors(g)
      const v = meteorView(g)
      if (v) { shown += v.odds; struck += hit ? 1 : 0; n++ }
      g.state.meteor = undefined
    }
    expect(n).toBeGreaterThan(200)
    expect(Math.abs(shown / n - struck / n)).toBeLessThan(0.05)
  })

  it('the landing area shrinks while the outpost is still in it, and the alert is lifted when it drops out', () => {
    const g = withTelescope(colony())
    const m = send(g, 'house', { hit: false, luck: 0.2 })
    sight(g)
    const first = meteorView(g)!
    orderMeteor(g, 'cover')
    expect(sheltering(g, g.state.bases[0])).toBe(true)
    run(g, 12)
    const later = meteorView(g)!
    expect(later.zoneKm).toBeLessThan(first.zoneKm)
    expect(later.odds).toBeGreaterThan(first.odds)
    run(g, 24)
    expect(m.clear).toBe(true)
    expect(meteorView(g)).toBeUndefined()
    expect(sheltering(g, g.state.bases[0])).toBe(false)
    expect(meteorCard(g)).toBe('')
  })

  it('the same seed brings the same meteorites, and asking changes nothing else', () => {
    const run1 = () => { const g = withTelescope(colony()); const r = g.state.rng; g.state.meteorNextT = 0; stepMeteors(g); return [g.state.meteor, g.state.rng === r] }
    expect(run1()).toEqual(run1())
    expect(run1()[1]).toBe(true)
  })
})

describe('how often they fall', () => {
  /** Every fall over some Earth years, with nothing else running. */
  const falls = (planet: string, years: number, scope = true) => {
    const g = colony(planet, 'rate'), out: MeteorEvent[] = []
    if (scope) withTelescope(g)
    g.onEvent = (k, d) => { if (k === 'meteor') out.push(d as MeteorEvent) }
    const end = g.state.t + years * 365.25 * 86400
    while (true) {
      stepMeteors(g)
      if (g.state.meteor) { g.state.t = g.state.meteor.t; continue }
      if (g.state.meteorNextT! > end) break
      g.state.t = Math.max(g.state.t, g.state.meteorNextT!)
    }
    return { g, out }
  }

  it('matches what is measured on Mars, Earth and the outer worlds', () => {
    // Mars: about one crater of 100 m (a body of 6 m) every year or two, over its whole surface.
    expect(IMPACTS.mars.perKm2 * 1.45e8).toBeCloseTo(0.6)
    const earth = (d: number) => IMPACTS.inner.perKm2 * 5.1e8 * d ** -IMPACTS.inner.slope
    expect(1 / earth(10)).toBeGreaterThan(10)
    expect(1 / earth(10)).toBeLessThan(20)
    expect(1 / earth(20)).toBeGreaterThan(50)
    expect(1 / earth(20)).toBeLessThan(100)
    for (const [id, years] of [['cold-arid-rocky', 300], ['moon-like', 300], ['ice-shell-ocean', 1000]] as const) {
      const { g, out } = falls(id, years), want = impactsPerYear(g, smallest(g)) * years
      expect(Math.abs(out.length - want), id).toBeLessThan(5 * Math.sqrt(want))
    }
  })

  it('no fall is steered toward an outpost: they come down all over the planet', () => {
    const { out } = falls('cold-arid-rocky', 2000)
    expect(out.filter(e => e.hit).length).toBe(0)
    expect(out.filter(e => e.base).length).toBeLessThan(out.length * 0.001)
    expect(Math.abs(out.reduce((a, e) => a + Math.sin(e.lat), 0) / out.length)).toBeLessThan(0.03)
  })

  it('fresh craters are found and studied, large ones lay the ground open and raise dust', () => {
    const { g } = falls('cold-arid-rocky', 60), blind = falls('cold-arid-rocky', 60, false).g
    expect(g.state.craters!.length).toBeGreaterThan(20)
    expect(g.state.research).toBeGreaterThan(blind.state.research * 1.5)
    expect(g.state.surveyed.filter(x => x).length).toBeGreaterThan(10)
    expect(g.state.storms.some(s => !s.global)).toBe(true)
    // Thick air: a light in the sky and nothing on the ground.
    expect(falls('super-earth', 20).g.state.craters).toBeUndefined()
  })
})

describe('getting ready', () => {
  /** Mean deaths over many strikes with a given order, the outpost whole again before each. */
  const toll = (order: 'cover' | 'evac' | undefined, planet?: string) => {
    let dead = 0
    const g = withTelescope(colony(planet, 'toll')), b = g.state.bases[0]
    for (let i = 0; i < 40; i++) {
      b.adults = 40
      for (const x of b.buildings) Object.assign(x, { done: true, broken: false, progress: 1 })
      const m = send(g, 'house', { luck: (i + 0.5) / 40 })
      sight(g)
      if (order) expect(orderMeteor(g, order)).toBe('')
      while (g.state.meteor === m) run(g, 0.5)
      dead += 40 - b.adults
      expect(g.state.meteorLast!.deaths).toBe(40 - b.adults)
    }
    return dead / 40
  }

  it('cover saves most, leaving in time saves nearly all, thick air softens the blow', () => {
    const none = toll(undefined), cover = toll('cover'), evac = toll('evac')
    expect(none).toBeGreaterThan(cover * 1.5)
    expect(cover).toBeGreaterThan(evac)
    expect(evac).toBeLessThan(0.5)
    expect(toll('cover', 'global-ocean')).toBeLessThan(cover)
  })

  it('leaving takes time: too late to start is refused, and small ones are not worth it', () => {
    const g = withTelescope(colony()), b = g.state.bases[0]
    const m = send(g, 'house')
    sight(g)
    expect(canEvacuate(g)).toBe('')
    g.state.t = m.t - evacHours(b, 'house') * 0.3 * HOUR
    expect(orderMeteor(g, 'evac')).toContain('時間不夠')
    g.state.meteor = undefined
    send(g, 'rock')
    sight(g)
    expect(canEvacuate(g)).not.toBe('')
  })

  it('stores moved apart survive better', () => {
    const left = (spread: boolean) => {
      const g = withTelescope(colony()), b = g.state.bases[0]
      const m = send(g, 'house')
      sight(g)
      if (spread) expect(spreadStores(g)).toBe('')
      while (g.state.meteor === m) run(g, 0.5)
      return b.stock.water
    }
    expect(left(true)).toBeGreaterThan(left(false) + 2)
  })

  it('a wrecked facility is rebuilt from what is left, the outpost core stands', () => {
    const g = colony(), b = g.state.bases[0]
    const m = send(g, 'hill', { luck: 0 })
    while (g.state.meteor === m) run(g, 1)
    const r = g.state.meteorLast!
    expect(r.wrecked.length + r.broken.length).toBeGreaterThan(4)
    expect(b.buildings.filter(x => !x.done).length).toBe(r.wrecked.length)
    expect(b.buildings.find(x => x.def === 'outpost')!.done).toBe(true)
    expect(b.adults).toBeGreaterThan(0)
    expect(meteorDialog(g, true)!.body).toContain('全毀')
  })
})

describe('the telescope', () => {
  it('is introduced once people live on the ground, and takes electronics to build', () => {
    const g = colony()
    expect(g.queueFab('facility', 'telescope').ok).toBe(false)
    g.state.t += 20 * g.solSeconds
    g.state.features = ['requests']
    stepUnlocks(g)
    expect(unlocked(g, 'telescope')).toBe(true)
    expect(introView(g, 'telescope').points.length).toBe(3)
    g.state.ship.landers = 0
    g.state.ship.items.electronics = 3
    Object.assign(g.state.ship.stock, { metals: 50, polymers: 50, parts: 50 })
    expect(g.queueFab('facility', 'telescope').ok).toBe(false)
    g.state.ship.items.electronics = 5
    expect(g.queueFab('facility', 'telescope').ok).toBe(true)
    expect(g.state.ship.items.electronics).toBe(1)
  })

  it('sees the comet dust sooner, but not a dust season', () => {
    for (const [id, more] of [['moon-like', 12], ['cold-arid-rocky', 0]] as const) {
      const g = colony(id), before = crisisLead(g)
      withTelescope(g)
      expect(crisisLead(g) - before).toBe(more)
    }
  })
})

it('the warning explains itself on every world', () => {
  for (const id of ['cold-arid-rocky', 'ice-shell-ocean', 'methane-sea', 'tidally-locked', 'super-earth', 'moon-like', 'global-ocean']) {
    for (const kind of ['rock', 'house', 'hill'] as const) {
      const g = withTelescope(colony(id))
      send(g, kind)
      sight(g)
      const v = meteorDialog(g, false)!
      const text = g.loc(v.title + v.desc + v.body + meteorCard(g))
      expect(text).not.toMatch(/undefined|NaN|捕獲|燒機|預算/)
      autoMeteor(g)
    }
  }
}, 30_000)

it('a game plays on through meteorites', () => {
  const r = autoplay('m1', { sols: 420 })
  expect(r.meteors.seen).toBeGreaterThan(0)
  expect(r.final.ground).toBeGreaterThan(0)
}, 120000)
