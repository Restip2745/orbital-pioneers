import { describe, expect, it } from 'vitest'
import { Game } from '../src/sim/game'
import { eventDef } from '../src/sim/events'
import { landArk } from '../src/sim/landing'
import { TILE_COLS, TILE_ROWS } from '../src/sim/terrain'
import type { GameEvent } from '../src/sim/state'

function landed() {
  const g = new Game({ seed: 'LE1', missionId: 'hibernation', arrivalIncDeg: 30, planetId: 'super-earth' })
  g.state.storms = []
  g.state.nextStormT = -1
  for (let r = 8; r < TILE_ROWS - 8; r++) for (let c = 0; c < TILE_COLS; c++) {
    const t = g.tile(c, r)
    if (t.slopeDeg < 4 && t.bearing > 0.6 && !t.polarCap) {
      g.state.surveyed[r * TILE_COLS + c] = 1
      expect(landArk(g, c, r)).toBe('')
      const b = g.state.bases.find(x => x.id === g.state.ship.landed!.baseId)!
      return { g, b }
    }
  }
  throw new Error('no site')
}

const ev = (g: Game, defId: string, baseId: number, people: number[]): GameEvent =>
  ({ id: g.state.nextId++, defId, baseId, t: g.state.t, people, vars: { uid: -1, def: 'habitat' } })

describe('events after the ark has landed', () => {
  it('treats illness at the ark base with the ark\'s own medicine, not a lander from orbit', () => {
    const { g, b } = landed()
    const sick = g.peopleAt(b.id).find(p => p.role !== '船醫')!
    const e = ev(g, 'illness', b.id, [sick.id])
    const def = eventDef('illness')!
    expect(def.text(g, e, b)).not.toContain('沒有對應的抗生素')
    const opts = def.options(g, e, b)
    const labels = opts.map(o => o.label)
    expect(labels.some(l => l.includes('隨艇'))).toBe(false)
    expect(labels.some(l => l.includes('從方舟送藥品下去'))).toBe(false)
    const med = opts.find(o => o.label.includes('方舟醫療艙'))!
    b.stock.parts = 5
    b.stock.food = 5
    expect(def.options(g, e, b)[0].blocked).toBe('')
    const before = b.stock.parts
    med.resolve()
    expect(b.stock.parts).toBeCloseTo(before - 0.5)
    for (const o of def.options(g, e, b)) expect(o.blocked ?? '').not.toContain('軌道')
  })

  it('sends help to another base by road from the ark base, or explains there is no road', () => {
    const { g, b } = landed()
    const other = { ...structuredClone(b), id: g.state.nextId++, name: '測試站', ark: false, col: (b.col + 2) % TILE_COLS }
    g.state.bases.push(other)
    const opts = eventDef('equipment')!.options(g, ev(g, 'equipment', other.id, []), other)
    const ark = opts.find(o => o.label.includes('方舟基地'))!
    expect(ark.blocked).toContain('路線')
    g.state.routes = [{ id: g.state.nextId++, a: b.id, b: other.id, km: 100, labor: 0, progress: 1, done: true }]
    b.stock.parts = 10
    const o2 = eventDef('equipment')!.options(g, ev(g, 'equipment', other.id, []), other).find(o => o.label.includes('方舟基地'))!
    expect(o2.blocked).toBe('')
    const was = other.stock.parts
    o2.resolve()
    expect(b.stock.parts).toBeCloseTo(8)
    expect(other.stock.parts).toBeCloseTo(was + 2)
  })

  it('never offers sending people back to sleep in orbit', () => {
    const { g, b } = landed()
    const opts = eventDef('crowding')!.options(g, ev(g, 'crowding', b.id, []), b)
    expect(opts.some(o => o.label.includes('休眠'))).toBe(false)
    expect(eventDef('equipment')!.options(g, ev(g, 'equipment', b.id, []), b).some(o => o.label.includes('空投'))).toBe(false)
  })
})
