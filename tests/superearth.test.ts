import { describe, expect, it } from 'vitest'
import { Game } from '../src/sim/game'
import { eventDef } from '../src/sim/events'
import { arkLandingCheck, landArk } from '../src/sim/landing'
import { LIFTOFF_ELECTRONICS, LIFTOFF_PARTS, liftoffNeeds } from '../src/sim/liftoff'
import { milestonesFor, optionalMilestone } from '../src/sim/saga'
import { circularSpeed } from '../src/sim/orbit'
import { TILE_COLS, TILE_ROWS } from '../src/sim/terrain'
import { localize, PLANETS } from '../src/data/registry'

const SE = 'super-earth'

function world(seed = 'SE1') {
  const g = new Game({ seed, missionId: 'hibernation', arrivalIncDeg: 30, planetId: SE })
  g.state.storms = []
  g.state.nextStormT = -1
  return g
}

/** A flat, firm region the ark can land on, surveyed. */
function landingSite(g: Game) {
  for (let r = 8; r < TILE_ROWS - 8; r++) for (let c = 0; c < TILE_COLS; c++) {
    const t = g.tile(c, r)
    if (t.slopeDeg < 4 && t.bearing > 0.6 && !t.polarCap) {
      g.state.surveyed[r * TILE_COLS + c] = 1
      return { col: c, row: r }
    }
  }
  throw new Error('no site')
}

const add = (g: Game, b: { buildings: unknown[] }, def: string) =>
  (b.buildings as object[]).push({ uid: g.state.nextId++, def, progress: 1, done: true, broken: false })

describe('high-gravity super-Earth', () => {
  it('is registered: heavy, dense air, background radiation, no mass driver', () => {
    expect(PLANETS[SE]).toBeDefined()
    for (const seed of ['A', 'B', 'C', 'D', 'E']) {
      const g = world(seed)
      const gE = g.planet.gravity / 9.81
      // ±8% from seed to seed, not ±20%.
      expect(gE).toBeGreaterThan(1.5)
      expect(gE).toBeLessThan(1.8)
      // Low orbit at 11–13 km/s.
      const v = circularSpeed(g.planet, g.state.orbit.altKm)
      expect(v).toBeGreaterThan(10500)
      expect(v).toBeLessThan(13500)
    }
    const g = world()
    expect(g.planet.pressureKPa).toBeGreaterThan(250)
    expect(g.planet.surfaceRadiation).toBeLessThan(0.02)
    expect(g.hasBuildingDef('massdriver')).toBe(false)
    expect(g.hasBuildingDef('berm')).toBe(false)
    expect(g.hasBuildingDef('geothermal')).toBe(true)
    expect(g.buildingDef('launchpad').name).toBe('核熱發射場')
    expect(g.buildingDef('launchpad').requiresItem).toBe('reactorCore')
  })

  it('only a nuclear-thermal lander climbs out, and its hydrogen tanks hold a handful of round trips', () => {
    const g = world()
    expect(g.tier.lander.isp).toBeGreaterThan(800)
    // The tanks built for methalox hold a sixth of the mass in hydrogen.
    expect(g.state.ship.stock.methalox).toBeLessThan(450)
    expect(g.caps().methaloxT).toBeLessThan(450)
    const e = g.landerEstimate(10, 18, 14)
    // Descent is cheap (parachutes in thick air); the climb back costs several times the lander's dry mass.
    expect(e.descentProp).toBeLessThan(12)
    expect(e.ascentProp).toBeGreaterThan(3 * g.tier.lander.dryMassT)
    const trips = g.state.ship.stock.methalox / (e.descentProp + e.ascentProp)
    expect(trips).toBeGreaterThan(3)
    expect(trips).toBeLessThan(7)
    // With methalox it would be hopeless: a chemical lander would need ~50× its mass in fuel.
    const chem = Math.exp(circularSpeed(g.planet, g.state.orbit.altKm) * 1.15 / (360 * 9.81)) - 1
    expect(chem).toBeGreaterThan(30)
    // The words follow: lander fuel is hydrogen here.
    expect(localize(g.planet, '甲烷液氧不足。')).toBe('艇用液氫不足。')
  })

  it('people work slower in 1.65 g; robots do not', () => {
    const g = world()
    expect(g.humanLaborMul()).toBeLessThan(0.85)
    expect(g.humanLaborMul()).toBeGreaterThan(0.6)
    // Arden is lighter than Earth: no change there.
    expect(new Game({ seed: 'SE1', missionId: 'hibernation', arrivalIncDeg: 30 }).humanLaborMul()).toBe(1)
  })

  it('the ark can land straight from arrival; its sleepers come down asleep and wake as the base can take them', () => {
    const g = world()
    const site = landingSite(g)
    const c = arkLandingCheck(g, site.col, site.row)
    expect(c.ok).toBe(true)
    expect(c.prop).toBeLessThan(g.state.ship.hydrogen)
    const sleepers = g.state.ship.stasis
    const crew = g.state.ship.crew
    expect(landArk(g, site.col, site.row)).toBe('')
    const b = g.state.bases[0]
    expect(b.ark).toBe(true)
    // Nobody woken at the touchdown: they stay in their pods on the reactor.
    expect(b.stasis).toBe(sleepers)
    expect(b.adults).toBeLessThanOrEqual(crew)
    expect(g.totalHumans()).toBeGreaterThanOrEqual(sleepers + crew - 3)
    // The pods draw power as life support.
    g.computeRates(b, 0)
    const lifeNoPods = b.adults * g.personKw + b.robots * 0.5
    expect(b.rates.lifePower).toBeGreaterThan(lifeNoPods + sleepers * 1)
    // Over time the base wakes people, never into a deficit of beds.
    for (let i = 0; i < 40; i++) g.advance(g.solSeconds / 2)
    expect(b.stasis!).toBeLessThan(sleepers)
    expect(b.adults).toBeGreaterThan(crew - 3)
    expect(b.adults).toBeLessThanOrEqual(Math.ceil(b.rates.housing))
  })

  it('the player can pause and resume waking the sleepers on the ground', () => {
    const g = world()
    const site = landingSite(g)
    expect(landArk(g, site.col, site.row)).toBe('')
    const b = g.state.bases[0]
    b.wakePaused = true
    const asleep = b.stasis!
    for (let i = 0; i < 40; i++) g.advance(g.solSeconds / 2)
    expect(b.stasis).toBe(asleep)
    b.wakePaused = false
    for (let i = 0; i < 40; i++) g.advance(g.solSeconds / 2)
    expect(b.stasis!).toBeLessThan(asleep)
  })

  it('the second ark gives way to breaking out of the gravity well', () => {
    const g = world()
    const ids = milestonesFor(g).map(m => m.id)
    expect(ids).toContain('liftoff')
    expect(ids).not.toContain('ark2')
    expect(ids).not.toContain('shipyard')
    // Landing the ark is part of the plan, right after the first outpost.
    expect(ids.indexOf('arkLanded')).toBe(1)
    expect(optionalMilestone(g, 'arkLanded')).toBe(false)
    const arden = new Game({ seed: 'SE1', missionId: 'hibernation', arrivalIncDeg: 30 })
    expect(milestonesFor(arden).map(m => m.id)).not.toContain('liftoff')
    expect(optionalMilestone(arden, 'arkLanded')).toBe(true)
  })

  it('a town with a launch complex, the hydrogen, the capsule and its avionics flies the first rocket', () => {
    const g = world()
    const site = landingSite(g)
    landArk(g, site.col, site.row)
    const b = g.state.bases[0]
    const lo = g.planet.liftoff!
    expect(liftoffNeeds(g, b).length).toBeGreaterThan(0)
    add(g, b, 'launchpad')
    b.adults = 40
    b.stasis = 0
    b.stock.methalox = lo.fuelT + 5
    b.stock.parts = LIFTOFF_PARTS + 5
    b.items.electronics = LIFTOFF_ELECTRONICS
    expect(liftoffNeeds(g, b)).toEqual([])
    const facilities = g.state.ship.facilities.length
    g.advance(3600)
    expect(g.state.liftoff).toBeDefined()
    expect(b.stock.methalox).toBeLessThan(10)
    // It takes a relay satellite up with it.
    expect(g.state.ship.facilities.length).toBe(facilities + 1)
    g.advance(3600)
    expect(g.state.saga?.done.liftoff).toBeDefined()
  })

  it('quakes and gravity strain happen here, not on Arden', () => {
    const g = world()
    const site = landingSite(g)
    landArk(g, site.col, site.row)
    const b = g.state.bases[0]
    add(g, b, 'icemine')
    add(g, b, 'greenhouse')
    b.adults = 40
    expect(eventDef('quake')!.weight(g, b)).toBeGreaterThan(0)
    expect(eventDef('gravity_strain')!.weight(g, b)).toBeGreaterThan(0)
    const arden = new Game({ seed: 'SE1', missionId: 'hibernation', arrivalIncDeg: 30 })
    expect(eventDef('quake')!.weight(arden, b)).toBe(0)
    expect(eventDef('gravity_strain')!.weight(arden, b)).toBe(0)
  })
})
