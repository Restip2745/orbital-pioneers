import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { PLANETS } from '../src/data/registry'
import { VOYAGES, voyageOf } from '../src/data/prologue'
import { Game } from '../src/sim/game'
import { DEG } from '../src/sim/geo'
import { orbitPosition } from '../src/sim/orbit'
import { ARRIVAL, HOME_VIEW, arrivalLag, arrivalPose, arrivalSpot } from '../src/render/arrival'

const game = (planetId = 'cold-arid-rocky', seed = 'STORY') => new Game({ seed, missionId: 'hibernation', arrivalIncDeg: 55, planetId })
const shipAt = (g: Game, t = 0) => new THREE.Vector3(...orbitPosition(g.planet, g.state.orbit, t))
const attitude = (g: Game) => {
  const o = new THREE.Object3D()
  o.position.copy(shipAt(g))
  o.up.copy(o.position).normalize()
  o.lookAt(shipAt(g, 20))
  return o.quaternion
}

describe('opening story', () => {
  it('has words for every world, and the advice names the inclination it starts at', () => {
    for (const id of Object.keys(PLANETS)) {
      expect(VOYAGES[id], id).toBeDefined()
      expect(voyageOf(id).advice).toContain(`${voyageOf(id).inclination}°`)
    }
    expect(voyageOf('a-later-world').years).toBeGreaterThan(0)
  })

  it('sets the arrival inclination, and the log says the same', () => {
    const g = game()
    g.setArrivalInclination(32)
    expect(g.state.orbit.inc / DEG).toBeCloseTo(32)
    expect(g.state.log.some(e => e.text.includes('停泊軌道，傾角 32°'))).toBe(true)
    expect(g.state.log.some(e => e.text.includes('55°'))).toBe(false)
  })

  it('cannot be used as a free plane change once the clock runs', () => {
    const g = game()
    g.advance(60)
    g.setArrivalInclination(10)
    expect(g.state.orbit.inc / DEG).toBeCloseTo(55)
  })

  it('brings the ark in on the side the first view shows, in daylight where it can', () => {
    for (const id of Object.keys(PLANETS)) for (const inc of [20, 55, 90]) {
      const g = game(id)
      const spot = arrivalSpot(g)
      g.setArrivalInclination(inc, spot)
      const ship = shipAt(g).normalize()
      expect(ship.dot(new THREE.Vector3(...spot)), `${id} ${inc}`).toBeGreaterThan(0.97)
      expect(ship.dot(new THREE.Vector3(...HOME_VIEW).normalize()), `${id} ${inc}`).toBeGreaterThan(0.3)
    }
  }, 20_000)
})

describe('arrival shot', () => {
  it('ends exactly in the view the game starts in', () => {
    const g = game()
    g.setArrivalInclination(55, arrivalSpot(g))
    const p = arrivalPose(ARRIVAL.end, shipAt(g), attitude(g), 1e-4)
    expect(p.pos.distanceTo(new THREE.Vector3(...HOME_VIEW))).toBeLessThan(1e-6)
    expect(p.target.length()).toBeLessThan(1e-6)
    expect(p.up.y).toBeCloseTo(1)
    expect([p.aids, p.burn, p.turn, p.fade]).toEqual([1, 0, 0, 0])
    expect(arrivalLag(ARRIVAL.end)).toBe(0)
  })

  it('pulls straight out, never into the ground', () => {
    for (const id of Object.keys(PLANETS)) for (const inc of [0, 55, 90]) {
      const g = game(id)
      g.setArrivalInclination(inc, arrivalSpot(g))
      const ship = shipAt(g), q = attitude(g)
      let far = 0
      for (let t = 0; t <= ARRIVAL.end; t += 0.1) {
        const p = arrivalPose(t, ship, q, 1e-4)
        const d = p.pos.distanceTo(ship)
        expect(d).toBeGreaterThanOrEqual(far - 1e-9)
        expect(p.pos.length(), `${id} ${inc} at ${t.toFixed(1)} s`).toBeGreaterThan(1.03)
        far = d
      }
    }
  }, 20_000)
})
