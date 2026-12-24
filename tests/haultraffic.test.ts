import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { DWELL, chance, driven, haulage, legTime, tripsAt } from '../src/render/haulTrips'
import { HaulRoad, type RoadPose, type RoadSite } from '../src/render/haulRoad'
import type { Game } from '../src/sim/game'
import type { Annex, BaseState } from '../src/sim/state'

const D = 160_000
const g = { buildingDef: (id: string) => ({ category: id === 'solar' ? 'energy' : 'extraction' }) } as unknown as Game
const annex = (x: Partial<Annex> = {}): Annex => ({ id: 7, col: 0, row: 0, km: 160, labor: 1, progress: 1, done: true, ...x })
const base = (defs: string[], x = {}): BaseState => ({ buildings: defs.map((def, uid) => ({ uid, def, done: true, broken: false, progress: 1, annex: 7, ...x })) }) as unknown as BaseState

describe('haul timetable', () => {
  it('covers the whole road, slower near both ends', () => {
    expect(driven(0, D)).toBe(0)
    expect(driven(legTime(D), D)).toBeCloseTo(D, 3)
    expect(driven(legTime(D) / 2, D)).toBeCloseTo(D / 2, 3)
    expect(driven(100, D)).toBeLessThan(driven(5000, D) - driven(4900, D))
  })

  it('moves every truck smoothly and never faster than its pace', () => {
    let before = new Map(tripsAt(7, 1e6, D, 0.85).map(t => [t.k, t]))
    expect(before.size).toBeGreaterThan(5)
    for (let t = 1e6 + 10; t < 1e6 + 40_000; t += 10) {
      const now = new Map(tripsAt(7, t, D, 0.85).map(x => [x.k, x]))
      for (const [k, x] of now) {
        const p = before.get(k)
        // New trucks only ever appear at the outpost.
        if (!p) expect(x.s).toBeLessThan(100)
        else expect(Math.abs(x.s - p.s)).toBeLessThanOrEqual(90 + 1e-6)
      }
      before = now
    }
  })

  it('keeps the trucks already out when more facilities open', () => {
    const few = tripsAt(7, 5e6, D, 0.3), many = tripsAt(7, 5e6, D, 0.8)
    expect(many.length).toBeGreaterThan(few.length)
    for (const t of few) expect(many).toContainEqual(t)
  })

  it('stays sparse: a minute or more of road between departures', () => {
    const at = tripsAt(7, 5e6, D, 0.85).filter(t => t.leg === 'out').map(t => t.s).sort((a, b) => a - b)
    for (let i = 1; i < at.length; i++) expect(at[i] - at[i - 1]).toBeGreaterThan(500)
    expect(DWELL).toBeGreaterThan(0)
    expect(chance(1, 2)).toBe(chance(1, 2))
  })
})

describe('what is on the road follows the game', () => {
  it('nothing hauls where nothing works', () => {
    expect(haulage(g, base([]), annex()).share).toBe(0)
    expect(haulage(g, base(['mine'], { broken: true }), annex()).share).toBe(0)
    expect(haulage(g, base(['mine'], { annex: 8 }), annex()).share).toBe(0)
  })
  it('mines send ore, wells send tanks, and power only needs the odd service run', () => {
    expect(haulage(g, base(['mine']), annex()).loads).toContain('ore')
    expect(haulage(g, base(['icemine']), annex()).loads).toContain('tank')
    expect(haulage(g, base(['solar']), annex()).share).toBeLessThan(haulage(g, base(['mine']), annex()).share / 2)
  })
  it('a road under construction is supplied as far as it reaches', () => {
    const h = haulage(g, base([]), annex({ done: false, progress: 0.25 }))
    expect(h.metres).toBe(40_000)
    expect(h.share).toBeGreaterThan(0)
    expect(haulage(g, base([]), annex({ done: false, progress: 0 })).share).toBe(0)
  })
})

describe('the road at a site', () => {
  // A steep hill right in the way.
  const hill = (x: number, z: number) => 6 * Math.exp(-((x - 20) ** 2 + z ** 2) / 40)
  const site = (x: Partial<RoadSite> = {}): RoadSite => ({
    ground: hill, away: m => new THREE.Vector3(m / 60, 0, 0), buildings: [{ x: 0, z: 0 }, { x: 1.25, z: 0 }], core: 0, air: false, sea: false, ...x,
  })
  const mat = new THREE.MeshBasicMaterial()
  const pose = (): RoadPose => ({ pos: new THREE.Vector3(), dir: new THREE.Vector3(), up: new THREE.Vector3() })

  it('goes round a hill, clear of the buildings, on gentle grades', () => {
    const r = new HaulRoad(site(), mat, mat)
    const p = pose()
    let prev: THREE.Vector3 | undefined
    for (let m = 60; m < 2800; m += 20) {
      r.drive(m, true, 0, p)
      for (const b of site().buildings) expect(Math.max(Math.abs(p.pos.x - b.x), Math.abs(p.pos.z - b.z))).toBeGreaterThan(0.5)
      if (prev) expect(Math.abs(p.pos.y - prev.y) / prev.distanceTo(p.pos)).toBeLessThan(0.3)
      prev = p.pos.clone()
    }
  })

  it('joins driving in, turning round and driving out without a jump', () => {
    const r = new HaulRoad(site(), mat, mat)
    for (const bay of [0, 1, 2]) {
      const a = pose(), b = pose()
      r.drive(0.5, false, bay, a); r.stop(0, DWELL, bay, b)
      expect(a.pos.distanceTo(b.pos)).toBeLessThan(0.12)
      expect(a.dir.dot(b.dir)).toBeGreaterThan(0.9)
      r.stop(1, DWELL, bay, a); r.drive(0.5, true, bay, b)
      expect(a.pos.distanceTo(b.pos)).toBeLessThan(0.12)
      expect(a.dir.dot(b.dir)).toBeGreaterThan(0.9)
    }
  })

  it('cargo flyers clear the hill and land on the ground', () => {
    const r = new HaulRoad(site({ air: true }), mat, mat)
    const p = pose()
    r.stop(0.5, DWELL, 0, p)
    expect(p.pos.y).toBeCloseTo(hill(p.pos.x, p.pos.z), 5)
    for (let m = 900; m < 2800; m += 20) {
      r.drive(m, true, 0, p)
      expect(p.pos.y).toBeGreaterThan(hill(p.pos.x, p.pos.z) + 0.3)
    }
  })
})
