import { describe, expect, it } from 'vitest'
import { Game } from '../src/sim/game'
import { AGI_NAME } from '../src/data/agi'
import {
  ASK_SOLS, DESIGN_POINTS, RAW_SOLS, RETRAIN_POINTS, SLIP_SOLS, SLOW, TRAIN_CHIPS, TRAIN_POINTS, TRAIN_SOLS, TRIAL_SOLS,
  answerNext, nextBlocked, nextFeeding, nextName, nextNeed, nextRuns, stepNext, toggleScope, trainSpeed, trialSites,
} from '../src/sim/nextgen'
import { stepStudy, studied, studyDef } from '../src/sim/research'
import { agiFraction } from '../src/sim/comms'
import { forecastDelivery, forecastProbe } from '../src/sim/forecast'
import { departAgi } from '../src/sim/shipyard'
import { nextCard, nextDialog } from '../src/ui/nextgen'
import { agiNote } from '../src/ui/agi'

/** A colony with two directions finished and a clean room with power and electronics to spare. */
function ready(chips = 60, kw = 1000) {
  const g = new Game({ seed: 'NEXT', missionId: 'hibernation', arrivalIncDeg: 30, planetId: 'cold-arid-rocky' })
  g.stopOnDecisions = false
  g.state.storms = []
  g.state.nextStormT = -1
  const b = g.foundBase(20, 14, '甲', 12, 2, { metals: 50, water: 50, food: 20, oxygen: 20 })
  b.buildings.push({ uid: 900, def: 'cleanroom', done: true } as never)
  b.items.electronics = chips
  b.rates.powerGen = b.rates.powerUse + kw
  g.state.study = { pts: {}, done: ['loop', 'health'], bank: 0, cur: 'wear' }
  return { g, b }
}
/** Steps of one sol until something is asked or the stage changes. */
function run(g: Game, pts = 5, max = 400): number {
  const n = g.state.next!
  const from = n.stage
  let i = 0
  while (i < max && !n.ask && n.stage === from) { g.state.t += g.solSeconds; stepNext(g, pts, 1); i++ }
  return i
}
function until(g: Game, stage: string, answers: Record<string, string> = {}) {
  stepNext(g, 0, 1)
  const n = g.state.next!
  const say: Record<string, string> = { offer: 'go', flaw: 'again', checker: 'crew', site: String(g.state.bases[0].id), scope: 'both', ...answers }
  for (let i = 0; i < 30 && n.stage !== stage; i++) { if (n.ask) expect(answerNext(g, say[n.ask])).toBe(true); else run(g) }
  expect(n.stage).toBe(stage)
  return n
}

describe('the next generation', () => {
  it('is only spoken of once enough is learnt and electronics are made here', () => {
    const { g, b } = ready()
    g.state.study!.done = ['loop']
    expect(stepNext(g, 3, 1)).toBe(3)
    expect(g.state.next).toBeUndefined()
    expect(nextCard(g)).toBe('')
    g.state.study!.done = ['loop', 'health']
    b.buildings = b.buildings.filter(x => x.def !== 'cleanroom')
    stepNext(g, 3, 1)
    expect(g.state.next).toBeUndefined()
    b.buildings.push({ uid: 901, def: 'cleanroom', done: true } as never)
    stepNext(g, 3, 1)
    expect(g.state.next).toMatchObject({ stage: 'offer', ask: 'offer', news: true })
    expect(nextDialog(g).body).toContain('data-arg="later"')
  })

  it('never starts without a yes, and comes back later after a no', () => {
    const { g } = ready()
    stepNext(g, 0, 1)
    g.state.t += 50 * g.solSeconds
    stepNext(g, 5, 1)
    expect(g.state.next!.stage).toBe('offer')
    expect(answerNext(g, 'later')).toBe(true)
    expect(stepNext(g, 5, 1)).toBe(5)
    expect(g.state.next!.ask).toBeUndefined()
    // The panel still opens the plan, and yes works from there.
    expect(nextDialog(g).body).toContain('data-arg="go"')
    g.state.t += 41 * g.solSeconds
    stepNext(g, 5, 1)
    expect(g.state.next!.ask).toBe('offer')
  })

  it('takes the points while it runs, unless they are held for the directions', () => {
    const { g } = ready()
    const n = until(g, 'design')
    expect(stepNext(g, 5, 1)).toBe(0)
    expect(nextFeeding(g)).toBe(true)
    n.hold = true
    expect(stepNext(g, 5, 1)).toBe(5)
    expect(n.pts).toBe(5)
    stepStudy(g, 5, true)
    expect(g.state.study!.pts.wear).toBe(5)
    n.hold = false
    n.pts = DESIGN_POINTS - 2
    expect(stepNext(g, 5, 1)).toBe(3)
    expect(n.stage).toBe('train')
  })

  it('trains at full speed on spare power and modules, and only slower without', () => {
    const { g, b } = ready()
    const n = until(g, 'train')
    n.failed = true
    n.pts = TRAIN_POINTS
    expect(trainSpeed(g).mul).toBe(1)
    expect(run(g, 0)).toBeGreaterThanOrEqual(TRAIN_SOLS)
    expect(n.ask).toBe('checker')
    expect(n.chips).toBe(TRAIN_CHIPS)
    expect(b.items.electronics).toBe(60 - TRAIN_CHIPS)

    const poor = ready(0, 0)
    poor.g.state.ship.items.electronics = 0
    const m = until(poor.g, 'train')
    m.failed = true
    m.pts = TRAIN_POINTS
    expect(trainSpeed(poor.g).mul).toBe(SLOW)
    poor.b.buildings = []
    expect(run(poor.g, 0)).toBe(TRAIN_SOLS / SLOW)
    expect(m.ask).toBe('checker')
    expect(m.chips ?? 0).toBe(0)
  })

  it('leaves outposts and the ark a few modules', () => {
    const { g, b } = ready(5)
    g.state.ship.items.electronics = 6
    const n = until(g, 'train')
    n.failed = true
    run(g, 5)
    expect(b.items.electronics).toBe(2)
    expect(g.state.ship.items.electronics).toBe(4)
  })

  it('has one version go wrong; without an answer it is trained again', () => {
    const { g } = ready()
    const n = until(g, 'train')
    run(g)
    expect(n.ask).toBe('flaw')
    g.state.t += (ASK_SOLS + 1) * g.solSeconds
    stepNext(g, 5, 1)
    expect(n.ask).toBeUndefined()
    expect(nextNeed(n)).toBe(TRAIN_POINTS + RETRAIN_POINTS)
    expect(n.flaw).toBeUndefined()
  })

  it('the crew finds the weakness; otherwise it shows in the trial', () => {
    const a = ready()
    expect(until(a.g, 'trial', { flaw: 'keep', checker: 'crew' }).flaw).toBeUndefined()
    const { g, b } = ready()
    const n = until(g, 'trial', { flaw: 'keep', checker: 'people' })
    expect(n.flaw).toBe(true)
    expect(nextDialog(g).body).toContain('可能排錯工作')
    answerNext(g, String(b.id))
    const trust = b.trust ?? 60
    expect(run(g)).toBeGreaterThanOrEqual(TRIAL_SOLS + SLIP_SOLS)
    expect(n.slip).toBe(true)
    expect(b.trust).toBeLessThan(trust)
    expect(b.mods?.some(m => m.why.includes('下一代'))).toBe(true)
  })

  it('asking the people earns trust; skipping people costs some', () => {
    const { g, b } = ready()
    const t0 = b.trust ?? 60
    until(g, 'trial', { checker: 'people' })
    expect(b.trust).toBeGreaterThan(t0)
    const o = ready()
    const n = until(o.g, 'trial', { checker: 'self' })
    const t1 = o.b.trust ?? 60
    answerNext(o.g, String(o.b.id))
    expect(o.b.trust).toBeLessThan(t1)
    expect(n.siteId).toBe(o.b.id)
  })

  it('gains no say without an answer, and what it is given can be taken back', () => {
    const { g, b } = ready()
    const n = until(g, 'handover')
    expect(nextRuns(g, b)).toBe(false)
    g.state.t += 100 * g.solSeconds
    stepNext(g, 5, 1)
    expect(n.stage).toBe('handover')
    expect(nextDialog(g).speaker.name).toBe('啟明')
    answerNext(g, 'both')
    expect(n).toMatchObject({ stage: 'done', scope: { forecast: true, outposts: true } })
    expect(nextRuns(g, b)).toBe(true)
    expect(agiFraction(g, b)).toBe(1)
    toggleScope(g, 'outposts')
    expect(nextRuns(g, b)).toBe(false)
    expect(stepNext(g, 5, 1)).toBe(5)
  })

  it('an outpost it runs gets a little more done', () => {
    const { g, b } = ready()
    g.state.ship.facilities.push(g.tier.orbital.find(o => o.robotEfficiency)!.id)
    g.computeRates(b, 0)
    const was = b.rates.labor
    g.state.next = { stage: 'done', pts: 0, sols: 0, siteId: b.id, scope: { forecast: false, outposts: true } }
    g.computeRates(b, 0)
    expect(b.rates.labor / was).toBeCloseTo(1.05, 1)
    expect(b.rates.labor).toBeGreaterThan(was)
  })

  it('makes estimates surer, with a view of its own', () => {
    const { g, b } = ready()
    const p = { colonists: 0, crew: 0, robots: 0, embryos: 0, stock: {}, items: {} }
    b.rates.net.water = -0.5
    b.stock.water = 50
    const was = forecastDelivery(g, b, p)
    expect(was.sure).toBe('mid')
    expect(was.other).toBeUndefined()
    g.state.next = { stage: 'done', pts: 0, sols: 0, scope: { forecast: true, outposts: false } }
    const now = forecastDelivery(g, b, p)
    expect(now.sure).toBe('high')
    expect(agiNote(now)).toContain('啟明的看法')
  })

  it('moves the trial when its outpost is gone', () => {
    const { g, b } = ready()
    const n = until(g, 'trial')
    answerNext(g, String(b.id))
    const c = g.foundBase(40, 14, '乙', 6, 2, { metals: 10, water: 10, food: 10, oxygen: 10 })
    g.state.bases = [c]
    stepNext(g, 0, 1)
    expect(n.ask).toBe('site')
    expect(trialSites(g)).toEqual([c])
  })

  it('leaves with the second ark, raw if it was never finished', () => {
    const { g } = ready()
    const c = { crew: 2, colonists: 0, embryos: 0, robots: 0, study: 'health' as const }
    expect(departAgi(g, c)).toEqual({ gen: 2, rawUntil: RAW_SOLS })
    until(g, 'done')
    expect(departAgi(g, c)).toEqual({ gen: 2, study: 'health' })
    expect(departAgi(g, { ...c, study: 'fab' })).toEqual({ gen: 2 })
  })

  it('is the voice of the next ark, under its own name', () => {
    const { g, b } = ready()
    g.state.agi = { gen: 2, rawUntil: g.state.t + 10 * g.solSeconds, study: 'fab' }
    expect(g.loc(`${AGI_NAME}的推估`)).toBe('啟明的推估')
    expect(nextName(g)).toBe('長庚')
    expect(studied(g, 'fab')).toBe(true)
    const f = forecastProbe(g, 5, 5)!
    expect(f.sure).toBe('mid')
    g.state.t += 11 * g.solSeconds
    expect(forecastProbe(g, 5, 5)!.sure).toBe('high')
    g.state.study = undefined
    g.state.featureT = 0
    stepStudy(g, 0, true)
    expect(g.state.study!.done).toEqual(['fab'])
    expect(studyDef(g, 'fab').name).toBe('電子製程')
    expect(nextBlocked(g, 'people')).toBe('')
    expect(b.adults).toBe(12)
  })
})
