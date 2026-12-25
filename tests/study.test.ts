import { describe, expect, it } from 'vitest'
import { Game } from '../src/sim/game'
import { PLANETS } from '../src/data/registry'
import { LOCAL_STUDIES, STUDIES, type StudyId } from '../src/data/studies'
import { BANK_MAX, PICK_SOLS, choices, chooseStudy, ranked, researchRate, stepStudy, studyDef, studyList, studySols } from '../src/sim/research'
import { forecastReach } from '../src/sim/weather'
import { wearMul } from '../src/sim/crisis'
import { liftoffFuel } from '../src/sim/liftoff'
import { studyDialog, studyRow, studySection, studyWaits } from '../src/ui/study'
import { policyPanel } from '../src/ui/crisis'
import { icon } from '../src/ui/icons'

const stock = { metals: 50, water: 50, food: 20, oxygen: 20 }
function world(planetId = 'cold-arid-rocky') {
  const g = new Game({ seed: 'STUDY', missionId: 'hibernation', arrivalIncDeg: 30, planetId })
  g.stopOnDecisions = false
  g.state.storms = []
  g.state.nextStormT = -1
  return g
}
/** Directions just opened, with the AGI's first proposals standing. */
function open(planetId?: string, research = 100) {
  const g = world(planetId)
  const b = g.foundBase(20, 14, '甲', 6, 2, stock)
  g.state.research = research
  stepStudy(g, 0, true)
  return { g, b }
}
const learn = (g: Game, id: StudyId) => { g.state.study = { pts: {}, done: [id], bank: 0 } }

describe('research directions', () => {
  it('stay hidden until the basics are done, then the AGI proposes three', () => {
    const g = world()
    g.foundBase(20, 14, '甲', 6, 2, stock)
    stepStudy(g, 5, false)
    expect(g.state.study).toBeUndefined()
    expect(studySection(g)).toContain('環境研究')
    stepStudy(g, 5, true)
    expect(g.state.study!.news).toBe(true)
    expect(choices(g)).toHaveLength(3)
    expect(studyDialog(g).body.match(/data-action="studygo"/g)).toHaveLength(3)
  })

  it('wait their turn behind another introduction', () => {
    const g = world()
    g.foundBase(20, 14, '甲', 6, 2, stock)
    g.state.featureNews = 'policy'
    stepStudy(g, 0, true)
    expect(g.state.study).toBeUndefined()
  })

  it('new points go into the chosen one, and changing keeps the progress', () => {
    const { g } = open()
    const [a, b] = choices(g)
    expect(chooseStudy(g, a)).toBe(true)
    stepStudy(g, 40, true)
    expect(g.state.study!.pts[a]).toBe(40)
    expect(chooseStudy(g, b)).toBe(true)
    stepStudy(g, 10, true)
    expect(g.state.study!.pts).toMatchObject({ [a]: 40, [b]: 10 })
    expect(choices(g)).toContain(a)
    expect(chooseStudy(g, 'fab')).toBe(false)
  })

  it('finishes once, carries the rest over and brings new proposals', () => {
    const { g } = open()
    const [a] = choices(g)
    chooseStudy(g, a)
    stepStudy(g, studyDef(g, a).points + 7, true)
    const st = g.state.study!
    expect(st.done).toEqual([a])
    expect(st.bank).toBe(7)
    expect(st.offer).not.toContain(a)
    expect(st.news).toBe(true)
    chooseStudy(g, st.offer![0])
    expect(st.bank).toBe(0)
  })

  it('the AGI starts by itself when nobody answers', () => {
    const { g } = open()
    const first = choices(g)[0]
    g.state.t += (PICK_SOLS + 0.1) * g.solSeconds
    stepStudy(g, 1, true)
    expect(g.state.study!.cur).toBe(first)
    expect(g.state.study!.news).toBeUndefined()
  })

  it('an old save brings only part of its points, and survives saving', () => {
    const { g } = open(undefined, 3000)
    expect(g.state.study!.bank).toBe(BANK_MAX)
    chooseStudy(g, choices(g)[0])
    const back = JSON.parse(JSON.stringify(g.state.study))
    expect(back.done.length + Object.keys(back.pts).length).toBeGreaterThan(0)
  })

  it('all of them end, and points do not pile up without end', () => {
    const { g, b } = open()
    b.buildings.push({ uid: 900, def: 'cleanroom', done: true } as never, { uid: 901, def: 'icemine', done: true } as never)
    for (let i = 0; i < 40; i++) {
      const c = choices(g)
      if (c.length && !g.state.study!.cur) chooseStudy(g, c[0])
      stepStudy(g, 200, true)
    }
    expect(g.state.study!.done).toHaveLength(studyList(g).length)
    expect(ranked(g)).toEqual([])
    expect(g.state.study!.bank).toBeLessThanOrEqual(BANK_MAX)
    expect(studySection(g)).toContain('所有研究方向都完成了')
  })

  it('each does what it says', () => {
    const { g, b } = open()
    const x = { uid: 900, def: 'mine', done: true } as never
    const before = { water: g.personUse('water'), food: g.personUse('food'), reach: forecastReach(g), wear: wearMul(g, b, x) }
    g.state.study!.done = STUDIES.map(d => d.id)
    expect(g.personUse('water')).toBeCloseTo(before.water * 0.85)
    expect(g.personUse('food')).toBe(before.food)
    expect(forecastReach(g)).toBe(before.reach + 3)
    expect(wearMul(g, b, x)).toBeCloseTo(before.wear * 0.7)
  })

  it('every world has its own subject, and it works', () => {
    for (const id of Object.keys(PLANETS)) {
      const g = world(id)
      const l = LOCAL_STUDIES[id]
      expect(l, id).toBeDefined()
      for (const d of studyList(g)) expect(icon(d.icon), `${id} ${d.id}`).toMatch(/<(path|circle|rect)/)
    }
    const ice = world(), site = { col: 20, row: 14 }
    const was = ice.groundFactor(ice.buildingDef('icemine'), site)
    learn(ice, 'local')
    expect(ice.groundFactor(ice.buildingDef('icemine'), site)).toBeCloseTo(was * 1.2)
    const heavy = world('super-earth')
    const fuel = liftoffFuel(heavy)
    learn(heavy, 'local')
    expect(liftoffFuel(heavy)).toBeCloseTo(fuel * 0.9)
    const moon = world('moon-like'), hut = moon.foundBase(20, 14, '甲', 6, 2, stock)
    const kw = moon.personKwAt(hut)
    expect(choices(moon)).not.toContain('local')
    learn(moon, 'local')
    expect(moon.personKwAt(hut)).toBeCloseTo(kw * 0.85)
  })

  it('the ocean’s secret comes out, and a kept promise is remembered', () => {
    const { g, b } = open('ice-shell-ocean')
    g.state.ocean = { t: 0, baseId: b.id, choice: 'protect' }
    expect(ranked(g)).toContain('local')
    expect(studyDef(g, 'local').effect).toContain('不動用海水')
    const trust = b.trust ?? 60
    g.state.study!.cur = 'local'
    stepStudy(g, 260, true)
    expect(b.trust).toBeGreaterThan(trust)
    expect(g.state.log.some(l => l.text.includes('海洋裡有生命'))).toBe(true)
  })

  it('sits with the policies once there is something to decide, and 狀態 keeps one line', () => {
    const early = world()
    expect(policyPanel(early)).not.toContain('研究')
    expect(studyRow(early)).toContain('環境研究')
    const { g } = open()
    expect(policyPanel(g)).toContain('data-action="studypick"')
    expect(studyWaits(g)).toBe(true)
    expect(studyRow(g)).toContain('等你決定')
    const id = choices(g)[0]
    chooseStudy(g, id)
    expect(studyWaits(g)).toBe(false)
    expect(studyRow(g)).toContain(studyDef(g, id).name)
    expect(studyRow(g)).toContain('data-arg="policy"')
    expect(studyRow(g)).not.toContain('studypick')
    // Policies nobody has introduced yet stay out of the tab.
    expect(policyPanel(g)).not.toContain('長期方針')
    g.state.features = ['policy']
    expect(policyPanel(g)).toContain('長期方針')
  })

  it('tells how long it will take from what is coming in', () => {
    const { g } = open()
    const id = choices(g)[0]
    expect(studySols(g, id)).toBeCloseTo((studyDef(g, id).points - g.state.study!.bank) / researchRate(g))
  })
})
