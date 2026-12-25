import { describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import type { FieldTeam as Team } from '../src/render/fieldTeam'

// The figures' models and lamp glow need a browser; stand-ins are enough to test the walking.
vi.mock('../src/render/assets', () => ({ cloneModel: () => new THREE.Group(), modelClip: () => null }))
const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) })
vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) })

const { FieldTeam } = await import('../src/render/fieldTeam')

function team(): Team {
  const t = new FieldTeam()
  t.sync({ people: 4, injured: 0, robots: 2, robotsDown: 0, gather: false }, new THREE.Vector2(150, 0), new THREE.Vector2(0, 0))
  return t
}
const spots = (t: Team) => t.group.children.filter((o: THREE.Object3D) => o.type !== 'Mesh' && o.type !== 'Sprite').map(o => o.position.clone())

describe('recon team on the game clock', () => {
  it('stands still while the game is paused', () => {
    const t = team()
    t.update(600)
    const before = spots(t)
    for (let i = 0; i < 60; i++) t.update(0)
    spots(t).forEach((p, i) => expect(p.distanceTo(before[i])).toBe(0))
  })

  it('never covers more ground than walking pace allows in the game time that passed', () => {
    const t = team()
    t.update(1)
    for (let frame = 0; frame < 600; frame++) {
      const before = spots(t)
      t.update(1) // 1 min/s at 60 frames a second
      // Robots are the faster ones, 1.5 m/s; the bob only lifts a figure, never moves it along the ground.
      spots(t).forEach((p, i) => expect(Math.hypot(p.x - before[i].x, p.z - before[i].z)).toBeLessThanOrEqual(1.5 + 1e-6))
    }
  })

  it('goes out and searches over a few game hours', () => {
    const t = team()
    const start = spots(t)
    for (let i = 0; i < 3 * 60; i++) t.update(60)
    const moved = spots(t).filter((p, i) => p.distanceTo(start[i]) > 50)
    expect(moved.length).toBeGreaterThan(3)
  })

  it('walks on the ground as it lies, not on a level plane', () => {
    const t = team()
    t.ground = (x, z) => -0.12 * x + 0.05 * z
    for (let i = 0; i < 60; i++) {
      t.update(60)
      for (const p of spots(t)) expect(Math.abs(p.y - t.ground(p.x, p.z))).toBeLessThan(0.01)
    }
  })
})
