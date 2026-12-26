import { describe, expect, it } from 'vitest'
import { Game } from '../src/sim/game'
import { topSites } from '../src/sim/advisor'
import { EVENTS, eventDef, eventReporter, resolveEvent } from '../src/sim/events'

function colony(seed: string) {
  const g = new Game({ seed, missionId: 'hibernation', arrivalIncDeg: 50 })
  g.advance(g.solSeconds * 10)
  const s = topSites(g, 1)[0]
  expect(g.foundOutpost(s.col, s.row, g.suggestBaseName(), 8, 2).ok).toBe(true)
  // A dust storm over the site can hold the lander in orbit for a while.
  // Then the team puts the outpost up.
  for (let i = 0; i < 60 && (!g.state.bases.length || g.state.bases[0].setup); i++) g.advance(g.solSeconds * 1)
  return g
}

describe('roster', () => {
  it('names the crew, the captain first', () => {
    const g = new Game({ seed: 'names1', missionId: 'hibernation', arrivalIncDeg: 50 })
    const crew = g.peopleAt('ship')
    expect(crew.length).toBe(g.state.ship.crew)
    expect(crew[0].role).toBe('船長')
    expect(new Set(crew.map(p => p.id)).size).toBe(crew.length)
    expect(g.peopleAt('ship', 'robot').length).toBe(g.state.ship.robots)
  })

  it('keeps the same people when they ride a lander down', () => {
    const g = colony('names2')
    const b = g.state.bases[0]
    expect(g.peopleAt(b.id).length).toBe(b.adults)
    expect(g.peopleAt(b.id, 'robot').length).toBe(b.robots)
    g.setAuto(b.id, false)
    const before = new Set(g.peopleAt('ship').map(p => p.id))
    const p = { colonists: 0, crew: 1, robots: 0, embryos: 0, stock: { parts: 1 }, items: {} }
    if (b.rates.housing > g.basePopulation(b)) {
      expect(g.transport(b.id, p).ok).toBe(true)
      g.advance(3600 * 3)
      const arrived = g.peopleAt(b.id).filter(x => before.has(x.id))
      expect(arrived.length).toBe(1)
    }
  })
})

describe('outpost events', () => {
  it('every event can be created and resolved, and head counts stay in step', () => {
    const g = colony('events1')
    const b = g.state.bases[0]
    b.stock.parts += 10; b.stock.food += 10
    for (const def of EVENTS) {
      if (!def.weight(g, b)) continue
      const made = def.create(g, b)
      if (!made) continue
      g.state.events = [{ id: 999, defId: def.id, baseId: b.id, t: g.state.t, ...made }]
      made.people.forEach((id, i) => { made.vars[`n${i}`] = g.person(id)!.name })
      const opts = def.options(g, g.state.events[0], b)
      const pick = opts.findIndex(o => !o.blocked)
      expect(pick).toBeGreaterThanOrEqual(0)
      const out = resolveEvent(g, 999, pick)
      expect(out.length).toBeGreaterThan(0)
      expect(out).not.toContain('那名隊員')
      expect(g.peopleAt(b.id).length).toBe(b.adults)
    }
    expect(eventDef('illness')).toBeTruthy()
  })

  it('events come up over time at a settled base', () => {
    const g = colony('events2')
    let seen = 0
    for (let sol = 0; sol < 120; sol++) {
      g.advance(g.solSeconds)
      for (const ev of [...(g.state.events ?? [])]) {
        seen++
        const b = g.state.bases.find(x => x.id === ev.baseId)!
        const opts = eventDef(ev.defId)!.options(g, ev, b)
        resolveEvent(g, ev.id, Math.max(0, opts.findIndex(o => !o.blocked)))
      }
      g.state.requests = []
    }
    expect(seen).toBeGreaterThan(2)
    const b = g.state.bases[0]
    if (b) expect(g.peopleAt(b.id).length).toBe(b.adults)
  })
})

describe('names', () => {
  it('are unique among the living', () => {
    const g = new Game({ seed: 'uniq', missionId: 'vanguard', arrivalIncDeg: 50 })
    const all = [...g.peopleAt('ship'), ...g.peopleAt('ship', 'robot')]
    expect(new Set(all.map(p => p.name)).size).toBe(all.length)
  })
})

describe('crowding and the manager', () => {
  it('cargo still lands when the base is over its housing', () => {
    const g = colony('crowd1')
    const b = g.state.bases[0]
    g.setAuto(b.id, false)
    b.adults = b.rates.housing + 1
    const cargo = { colonists: 0, crew: 0, robots: 0, embryos: 0, stock: { parts: 2 }, items: {} }
    expect(g.transport(b.id, cargo).ok).toBe(true)
    // a few more people can squeeze in, but not without limit
    const many = { colonists: 50, crew: 0, robots: 0, embryos: 0, stock: {}, items: {} }
    expect(g.transport(b.id, many).ok).toBe(false)
  })

  it('crowded bases quarrel more and the manager reports a building proposal', () => {
    const g = colony('crowd2')
    const b = g.state.bases[0]
    const m = g.manager(b)
    expect(m).toBeTruthy()
    const dispute = eventDef('dispute')!
    const calm = dispute.weight(g, b)
    b.adults = b.rates.housing + 4
    g.peopleAt(b.id)
    expect(dispute.weight(g, b)).toBeGreaterThan(calm)
    expect(eventDef('crowding')!.weight(g, b)).toBeGreaterThan(0)

    g.state.events = []
    g.stopOnDecisions = true
    b.auto = true
    b.askBuild = true
    b.stock.metals += 200; b.stock.polymers += 200; b.stock.parts += 200
    for (let i = 0; i < 40 && !g.state.events.some(e => e.defId === 'proposal'); i++) {
      g.state.events = g.state.events.filter(e => e.defId === 'proposal')
      g.advance(g.solSeconds / 2)
    }
    const ev = g.state.events.find(e => e.defId === 'proposal')
    expect(ev).toBeTruthy()
    expect(String(ev!.vars.n0)).toBe(g.manager(b)!.name)
    const opts = eventDef('proposal')!.options(g, ev!, b)
    const pick = opts.findIndex(o => !o.blocked)
    expect(resolveEvent(g, ev!.id, pick).length).toBeGreaterThan(0)
  })
})

describe('stranded survivors', () => {
  function crashRecon(seed: string) {
    const g = new Game({ seed, missionId: 'hibernation', arrivalIncDeg: 50 })
    g.advance(g.solSeconds * 2)
    const s = topSites(g, 1)[0]
    // Force a crash that destroys the lander.
    const risk = g.landingRisk.bind(g)
    g.landingRisk = (c: number, r: number, truth = false) => (truth ? 1 : risk(c, r, truth))
    const rnd = g.state.rng
    expect(g.launchRecon(s.col, s.row, 2, 2, 3).ok).toBe(true)
    void rnd
    for (let i = 0; i < 30 && !g.state.stranded?.length; i++) g.advance(1800)
    g.landingRisk = risk
    return g
  }

  it('survivors of a lost lander wait for a rescue, which brings them home', () => {
    let g = crashRecon('sos1')
    for (let k = 2; !g.state.stranded?.length && k < 30; k++) g = crashRecon('sos' + k)
    const st = g.state.stranded![0]
    expect(st.crew + st.robots).toBeGreaterThan(0)
    expect(g.peopleAt(`s${st.id}`).length).toBe(st.crew + st.colonists)
    const crewBefore = g.state.ship.crew
    const landers = g.state.ship.landers
    expect(g.launchRescue(st.id).ok).toBe(true)
    expect(g.launchRescue(st.id).ok).toBe(false)
    const n = st.crew
    for (let i = 0; i < 60 && g.state.missions.length; i++) g.advance(1800)
    // Either rescued, or the rescue lander itself crashed (then they are still waiting).
    if (g.state.ship.landers === landers) {
      expect(g.state.stranded?.length ?? 0).toBe(0)
      expect(g.state.ship.crew).toBe(crewBefore + n)
    } else {
      expect(g.state.stranded!.length).toBe(1)
    }
  })

  it('the shelter runs out if nobody comes', () => {
    let g = crashRecon('sos1')
    for (let k = 2; !g.state.stranded?.some(x => x.crew > 0) && k < 40; k++) g = crashRecon('sos' + k)
    g.advance(g.solSeconds * (Game.SHELTER_SOLS + 1))
    expect(g.state.stranded?.some(x => x.crew > 0) ?? false).toBe(false)
  })

  it('the ship can build more landers, up to its hangar', () => {
    const g = new Game({ seed: 'hangar', missionId: 'hibernation', arrivalIncDeg: 50 })
    const before = g.state.ship.landers
    expect(g.queueFab('product', 'lander').ok).toBe(true)
    g.advance(g.solSeconds * 40)
    expect(g.state.ship.landers).toBe(before + 1)
    for (let i = 0; i < 10; i++) g.queueFab('product', 'lander')
    expect(g.state.ship.landers + g.state.ship.fabQueue.filter(j => j.id === 'lander').length).toBeLessThanOrEqual(Game.HANGAR)
  })
})

describe('roster bookkeeping', () => {
  it('robots and colonists boarding an outpost lander are not reported lost while it waits for a pass', async () => {
    const { Game } = await import('../src/sim/game')
    const { topSites } = await import('../src/sim/advisor')
    for (const seed of ['rb1', 'rb2', 'rb3']) {
      const g = new Game({ seed, missionId: 'hibernation', arrivalIncDeg: 50 })
      g.advance(g.solSeconds * 2)
      g.state.storms = []; g.state.nextStormT = -1
      g.landingRisk = () => 0
      const robots = (g.state.roster ?? []).filter(p => p.kind === 'robot' && p.loc === 'ship').map(p => p.name)
      const s = topSites(g, 1)[0]
      expect(g.foundOutpost(s.col, s.row, '新站', 6, 2).ok).toBe(true)
      for (let i = 0; i < 60 && !g.state.bases.length; i++) g.advance(1800)
      expect(g.state.bases.length).toBe(1)
      expect(g.state.log.some(l => l.text.includes('失去了'))).toBe(false)
      const landed = g.peopleAt(g.state.bases[0].id, 'robot').map(p => p.name)
      expect(landed.length).toBe(2)
      for (const n of landed) expect(robots).toContain(n)
    }
  })
})

describe('event reporters', () => {
  it('the person whose job it is reports, not always the manager', () => {
    const g = colony('reporters1')
    const b = g.state.bases[0]
    const mgr = g.manager(b)!
    const mk = (defId: string, people: number[]) => ({ id: 998, defId, baseId: b.id, t: g.state.t, people, vars: {} })
    const ppl = g.peopleAt(b.id)
    const other = ppl.find(p => p.id !== mgr.id)!
    // A find is reported by whoever found it.
    expect(eventReporter(g, mk('discovery', [other.id]), b)?.id).toBe(other.id)
    // A sick person doesn't report their own illness.
    expect(eventReporter(g, mk('illness', [mgr.id]), b)?.id).not.toBe(mgr.id)
    expect(eventReporter(g, mk('illness', [other.id]), b)?.id).not.toBe(other.id)
    // Base-wide matters stay with the manager.
    expect(eventReporter(g, mk('dispute', [other.id, mgr.id]), b)?.id).toBe(mgr.id)
    // Someone who's gone falls back to the manager.
    expect(eventReporter(g, mk('discovery', [123456]), b)?.id).toBe(mgr.id)
  })
})

describe('roster on touchdown', () => {
  it('founders are the people who rode down, even if someone reports as the base is set up', () => {
    const g = new Game({ seed: 'reporters2', missionId: 'hibernation', arrivalIncDeg: 50 })
    g.peopleAt('ship')
    // The comm card asks who's talking the moment a report comes in (roster reconciles then).
    g.onEvent = kind => { if (kind === 'report') g.peopleAt('ship') }
    g.advance(g.solSeconds * 10)
    const s = topSites(g, 1)[0]
    expect(g.foundOutpost(s.col, s.row, g.suggestBaseName(), 8, 2).ok).toBe(true)
    for (let i = 0; i < 20000 && !g.state.bases.length; i++) { g.advance(120); g.peopleAt('ship') }
    const ppl = g.peopleAt(g.state.bases[0].id)
    expect(ppl.length).toBe(g.state.bases[0].adults)
    expect(ppl.every(p => p.origin === 'awoken')).toBe(true)
  })
})
