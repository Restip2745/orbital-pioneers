import { describe, expect, it } from 'vitest'
import { Game } from '../src/sim/game'
import { SAVE_VERSION, SaveError, migrateState, parseSave } from '../src/save/migrate'
import { AUTO_SLOTS, LEGACY_KEY, SaveStore, autoId, manualId, type SaveBackend } from '../src/save/slots'

function memBackend(limit = Infinity): SaveBackend & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return {
    data,
    get: k => data.get(k) ?? null,
    set(k, v) {
      let size = v.length
      for (const [key, val] of data) if (key !== k) size += val.length
      if (size > limit) return false
      data.set(k, v)
      return true
    },
    remove: k => { data.delete(k) },
  }
}

const newGame = (seed = 'SAVE1') => new Game({ seed, missionId: 'hibernation', arrivalIncDeg: 30 })
const info = (g: Game) => ({ planet: g.planet.name, sol: g.sol, population: g.groundPopulation() })
const describe_ = (s: Parameters<typeof migrateState>[0]) => { const g = new Game({ load: s as never }); return info(g) }

/** A save as the builds before save versions wrote it. */
function v1Save(g: Game): string {
  const s = JSON.parse(g.serialize())
  s.version = 1
  delete s.ship.modules
  s.outcome = 'won'
  return JSON.stringify(s)
}

describe('save migration', () => {
  it('writes the current version', () => {
    expect(JSON.parse(newGame().serialize()).version).toBe(SAVE_VERSION)
  })

  it('upgrades a version-1 save and the game starts from it', () => {
    const st = parseSave(v1Save(newGame()))
    expect(st.version).toBe(SAVE_VERSION)
    expect(st.ship.modules.length).toBeGreaterThan(0)
    expect(st.outcome).toBeNull()
    const g = new Game({ load: st })
    g.advance(3600)
    expect(g.state.t).toBeGreaterThan(0)
  })

  it('is a no-op on a current save', () => {
    const text = newGame().serialize()
    expect(JSON.stringify(parseSave(text))).toBe(text)
  })

  it('refuses saves from a newer build and garbage', () => {
    const s = JSON.parse(newGame().serialize())
    s.version = SAVE_VERSION + 1
    expect(() => migrateState(s)).toThrow(SaveError)
    expect(() => parseSave('{"seed":')).toThrow(SaveError)
    expect(() => parseSave('{"hello":1}')).toThrow(SaveError)
  })
})

describe('save slots', () => {
  it('saves to a manual slot and loads it back', () => {
    const store = new SaveStore(memBackend(), describe_)
    const g = newGame()
    g.advance(20000)
    expect(store.write(manualId(2), 'manual', g.state, g.serialize(), info(g))).toBe(true)
    const r = store.load(manualId(2))
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.state.t).toBe(g.state.t)
    expect(store.meta(manualId(2))!.planet).toBe(g.planet.name)
  })

  it('rotates autosaves through the oldest slot', () => {
    let clock = 1000
    const store = new SaveStore(memBackend(), describe_, () => clock++)
    const g = newGame()
    for (let i = 0; i < AUTO_SLOTS + 2; i++) {
      g.advance(5000)
      store.autosave(g.state, g.serialize(), info(g))
    }
    const autos = store.list('auto')
    expect(autos.length).toBe(AUTO_SLOTS)
    // The newest autosave is the game as it is now, and Continue picks it.
    expect(store.latest()!.kind).toBe('auto')
    const r = store.load(store.latest()!.id)
    expect(r.ok && r.state.t).toBe(g.state.t)
  })

  it('falls back to the newest readable save of the same game when one is broken', () => {
    let clock = 1000
    const be = memBackend()
    const store = new SaveStore(be, describe_, () => clock++)
    const g = newGame()
    g.advance(4000)
    store.write(autoId(1), 'auto', g.state, g.serialize(), info(g))
    const tAuto = g.state.t
    g.advance(4000)
    store.write(manualId(1), 'manual', g.state, g.serialize(), info(g))
    be.data.set('orbital-dawn-save:' + manualId(1), '{"broken')
    const r = store.load(manualId(1))
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.fellBackFrom?.id).toBe(manualId(1))
      expect(r.state.t).toBe(tAuto)
    }
  })

  it('reports a save from a newer build instead of swapping in another', () => {
    const be = memBackend()
    const store = new SaveStore(be, describe_)
    const g = newGame()
    store.autosave(g.state, g.serialize(), info(g))
    const s = JSON.parse(g.serialize()); s.version = SAVE_VERSION + 5
    store.write(manualId(1), 'manual', g.state, JSON.stringify(s), info(g))
    expect(store.load(manualId(1))).toEqual({ ok: false, reason: 'newer' })
  })

  it('imports the old single save and the colonies left behind', () => {
    const be = memBackend()
    const g = newGame('OLD1')
    be.set(LEGACY_KEY, v1Save(g))
    be.set(LEGACY_KEY + '-gen1', v1Save(newGame('OLD0')))
    const store = new SaveStore(be, describe_)
    expect(store.list('manual').map(m => m.id)).toEqual([manualId(1)])
    expect(store.list('archive').length).toBe(1)
    expect(store.latest()!.seed).toBe('OLD1')
    expect(store.load(manualId(1)).ok).toBe(true)
    // Only once: a second start doesn't bring it back after the player deletes it.
    store.remove(manualId(1))
    expect(new SaveStore(be, describe_).list('manual').length).toBe(0)
  })

  it('keeps the save when the thumbnail does not fit', () => {
    const g = newGame()
    const text = g.serialize()
    const be = memBackend(text.length * 1.2 + 2000)
    const store = new SaveStore(be, describe_)
    expect(store.write(manualId(1), 'manual', g.state, text, { ...info(g), thumb: 'x'.repeat(text.length) })).toBe(true)
    expect(store.meta(manualId(1))!.thumb).toBeUndefined()
  })
})
