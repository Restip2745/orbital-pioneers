import { describe, expect, it } from 'vitest'
import { Game } from '../src/sim/game'
import { LocalTerrain, SITE_RINGS, SITE_STEP_M, siteClass } from '../src/sim/localTerrain'
import { TILE_COLS, TILE_ROWS } from '../src/sim/terrain'
import { PLANETS } from '../src/data/registry'

function world(planetId: string, seed = 'LT1') {
  const g = new Game({ seed, missionId: 'hibernation', arrivalIncDeg: 30, planetId })
  g.state.storms = []
  g.state.nextStormT = -1
  return g
}

/** Land regions a base could stand on (not open sea, not a polar cap, inside the twilight band). */
function sites(g: Game, n: number): { col: number; row: number }[] {
  const out: { col: number; row: number }[] = []
  for (let r = 8; r < TILE_ROWS - 8 && out.length < n; r += 3) for (let c = 0; c < TILE_COLS && out.length < n; c += 7) {
    const t = g.tile(c, r)
    if (t.liquid || t.polarCap || t.habitable === false) continue
    out.push({ col: c, row: r })
  }
  return out
}

/** Share of lattice spots round a base in each slope class (flat, graded, piled, cliff). */
function classShares(g: Game): number[] {
  const n = [0, 0, 0, 0]
  let total = 0
  for (const s of sites(g, 10)) {
    const lt = g.localTerrain(s.col, s.row)
    for (let i = -7; i <= 7; i++) for (let j = -7; j <= 7; j++) {
      n[siteClass(lt.footprintSlope(i * SITE_STEP_M, j * SITE_STEP_M))]++
      total++
    }
  }
  return n.map(v => v / total)
}

describe('base-scale relief', () => {
  it('has real relief round every kind of world, and a flat landing spot in the middle', () => {
    for (const id of Object.keys(PLANETS)) {
      const g = world(id)
      for (const s of sites(g, 6)) {
        const lt = g.localTerrain(s.col, s.row)
        expect(lt.heightM(0, 0)).toBe(0)
        expect(lt.footprintSlope(0, 0)).toBeLessThan(1)
        let lo = Infinity, hi = -Infinity
        for (let x = -2500; x <= 2500; x += 100) for (let z = -2500; z <= 2500; z += 250) {
          const h = lt.heightM(x, z)
          lo = Math.min(lo, h)
          hi = Math.max(hi, h)
        }
        // The open sea is flat: outposts float on it.
        if (g.terrain.ocean) { expect(hi - lo, id).toBe(0); continue }
        // Tens to hundreds of metres within a few kilometres, never kilometres.
        expect(hi - lo, id).toBeGreaterThan(20)
        expect(hi - lo, id).toBeLessThan(1200)
      }
    }
  })

  it('is gentlest on the super-Earth and the dune world, roughest on the tidally locked one', () => {
    const flat = (id: string) => classShares(world(id))[0]
    const steep = (id: string) => { const c = classShares(world(id)); return c[2] + c[3] }
    expect(flat('super-earth')).toBeGreaterThan(0.5)
    expect(steep('super-earth')).toBeLessThan(0.15)
    expect(steep('methane-sea')).toBeLessThan(0.1)
    expect(steep('tidally-locked')).toBeGreaterThan(steep('super-earth'))
    expect(flat('cold-arid-rocky')).toBeGreaterThan(0.15)
  })

  it('is the same ground every time for the same game', () => {
    const a = world('cold-arid-rocky', 'SAME'), b = world('cold-arid-rocky', 'SAME')
    const s = sites(a, 1)[0]
    const la = a.localTerrain(s.col, s.row), lb = b.localTerrain(s.col, s.row)
    for (const [x, z] of [[300, -200], [-1200, 900], [2000, 2000]]) expect(la.heightM(x, z)).toBe(lb.heightM(x, z))
    expect(new LocalTerrain(a.planet, a.tile(s.col, s.row), 'other').heightM(800, 800)).not.toBe(la.heightM(800, 800))
  })
})

describe('building on slopes', () => {
  function outpost(id = 'cold-arid-rocky') {
    const g = world(id)
    const s = sites(g, 1)[0]
    const b = g.foundBase(s.col, s.row, '坡地', 10, 4, { metals: 500, polymers: 500, parts: 500, water: 50, food: 50, oxygen: 50 })
    g.layoutBase(b)
    return { g, b }
  }

  it('lays out the founding modules: the core in the graded middle, the rest beside it', () => {
    const { b } = outpost()
    const core = b.buildings.find(x => x.def === 'outpost')!
    expect([core.x, core.z]).toEqual([0, 0])
    for (const x of b.buildings) expect(x.x).toBeDefined()
  })

  it('each new building gets its own spot, and pays for the ground work there', () => {
    const { g, b } = outpost('tidally-locked')
    const spots = new Set<string>()
    let graded = 0
    for (let i = 0; i < 24; i++) {
      const plan = g.sitePlan(b, 'habitat')!
      expect(plan.cls).toBeLessThan(3)
      expect(g.queueBuilding(b.id, 'habitat', true).ok).toBe(true)
      const x = b.buildings[b.buildings.length - 1]
      expect([x.x, x.z, x.cls, x.laborMul]).toEqual([plan.x, plan.z, plan.cls, plan.laborMul])
      spots.add(`${x.x},${x.z}`)
      if ((x.cls ?? 0) >= 1) { graded++; expect(x.laborMul).toBeGreaterThan(1) }
    }
    expect(spots.size).toBe(24)
    expect(graded).toBeGreaterThan(0)
  })

  it('never puts a greenhouse or landing pad on piles', () => {
    const { g, b } = outpost('ice-shell-ocean')
    for (let i = 0; i < 60; i++) {
      const p = g.sitePlan(b, 'greenhouse')
      if (!p) break
      expect(p.cls).toBeLessThan(2)
      g.queueBuilding(b.id, 'greenhouse', true)
    }
  })

  it('piles on ice cost more metal than piles on rock', () => {
    const rock = outpost('cold-arid-rocky'), ice = outpost('ice-shell-ocean')
    const piled = (o: { g: Game; b: typeof rock.b }) => {
      for (let i = 0; i < 120; i++) {
        const p = o.g.sitePlan(o.b, 'habitat')
        if (!p) return undefined
        if (p.cls === 2) return p
        o.b.buildings.push({ uid: o.g.state.nextId++, def: 'habitat', progress: 1, done: true, broken: false, x: p.x, z: p.z, cls: p.cls })
      }
      return undefined
    }
    const r = piled(rock), i = piled(ice)
    if (r && i) expect(i.metalMul).toBeGreaterThan(r.metalMul)
  })

  it('takes longer to build on a graded slope', () => {
    const { g, b } = outpost()
    const flat = { uid: 9001, def: 'habitat', progress: 0, done: false, broken: false, x: 99, z: 99, cls: 0, laborMul: 1 }
    const slope = { uid: 9002, def: 'habitat', progress: 0, done: false, broken: false, x: 98, z: 98, cls: 1, laborMul: 1.5 }
    b.buildings.push(flat, slope)
    g.stopOnDecisions = false
    for (let i = 0; i < 400 && !flat.done; i++) { g.advance(1800); g.state.events = []; g.state.requests = [] }
    expect(flat.done).toBe(true)
    expect(slope.progress).toBeLessThan(1)
  })

  it('gives old saves a layout without charging them again', () => {
    const { g, b } = outpost()
    for (const x of b.buildings) { delete x.x; delete x.z; delete x.cls }
    b.buildings.push({ uid: g.state.nextId++, def: 'habitat', progress: 0.5, done: false, broken: false })
    g.layoutBase(b)
    for (const x of b.buildings) {
      expect(x.x).toBeDefined()
      expect(x.laborMul).toBeUndefined()
    }
  })
})

describe('scenery on the horizon', () => {
  it('never reaches the building ground, and stands on the horizon of every world that has land', () => {
    for (const p of Object.values(PLANETS)) {
      const g = world(p.id)
      let tallest = 0
      for (const s of sites(g, 6)) {
        const lt = g.localTerrain(s.col, s.row)
        const reach = SITE_RINGS * SITE_STEP_M * Math.SQRT2 + 50
        for (let a = 0; a < 24; a++) {
          const c = Math.cos(a / 24 * Math.PI * 2), z = Math.sin(a / 24 * Math.PI * 2)
          for (let r = 0; r <= reach; r += 90) expect(lt.farM(c * r, z * r)).toBe(0)
          for (let r = 9000; r <= 20000; r += 1000) tallest = Math.max(tallest, lt.farM(c * r, z * r))
        }
      }
      if (g.terrain.ocean) expect(tallest, p.name).toBe(0)
      else expect(tallest, p.name).toBeGreaterThan(100)
    }
  })
})
