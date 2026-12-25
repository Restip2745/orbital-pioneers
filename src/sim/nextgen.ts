/**
 * The next generation: the ark's AGI develops its own successor from what it has learnt on this
 * world. It plans, designs, trains and tests by itself; the commander sets the terms: whether to
 * start, what to do about a version that went wrong, who checks it, where it is tried out, and
 * what it may look after. Missing power or electronics only slow it down, they never stop it.
 */
import { AGI, AGI_NAME, NEXT_FACE, agiLineName } from '../data/agi'
import type { Game } from './game'
import { WHO } from './game'
import { researchRate } from './research'
import type { Person } from './roster'
import { remember, shiftTrust, trustOf } from './saga'
import type { BaseState } from './state'

export type NextStage = 'offer' | 'design' | 'train' | 'verify' | 'trial' | 'handover' | 'done'
export type Checker = 'crew' | 'people' | 'self'
/** What the commander can let it look after. */
export interface NextScope { forecast: boolean; outposts: boolean }
/** A question that waits for the commander. */
export type NextAsk = 'offer' | 'flaw' | 'checker' | 'site' | 'scope'

export interface NextState {
  stage: NextStage
  /** Research points put into this stage, and (training, trial) sols it has run. */
  pts: number
  sols: number
  /** Points this stage takes when a decision has changed that. */
  need?: number
  ask?: NextAsk
  askT?: number
  /** The question still has to be shown. */
  news?: boolean
  /** The player put the plan off until then. */
  waitT?: number
  /** Points go to the research directions for now. */
  hold?: boolean
  /** Full-speed training sols left in the electronics already used, and modules used so far. */
  charge?: number
  chips?: number
  /** The bad version has turned up already; `flaw` = it went on with that weakness. */
  failed?: boolean
  flaw?: boolean
  checker?: Checker
  /** The outpost it is tried out in, and runs in from then on. */
  siteId?: number
  /** The trial's mistake has happened. */
  slip?: boolean
  scope?: NextScope
}

/** Aboard a later ark: which generation its AGI is, until when it still lacks experience, and the research brought along. */
export interface ArkAgi { gen: number; rawUntil?: number; study?: import('../data/studies').StudyId }

export const DESIGN_POINTS = 200
export const TRAIN_POINTS = 300
export const RETRAIN_POINTS = 100
export const TRAIN_SOLS = 60
export const TRAIN_CHIPS = 24
export const TRAIN_KW = 300
/** Training speed without spare power or electronics. */
export const SLOW = 0.25
export const CHECK_POINTS: Record<Checker, number> = { crew: 200, people: 150, self: 75 }
export const TRIAL_POINTS = 150
export const TRIAL_SOLS = 60
/** How much longer a trial runs after a mistake. */
export const SLIP_SOLS = 20
/** Directions finished before it proposes the plan. */
export const STUDIES_FIRST = 2
/** Putting the plan off brings it back after this long. */
export const OFFER_WAIT = 40
/** Without an answer it goes the careful way after this long (never where it would gain authority). */
export const ASK_SOLS = 10
/** Work of the outpost it helps to run. */
export const SITE_GAIN = 1.05
/** A successor that left before it was finished lacks experience this long in the new world. */
export const RAW_SOLS = 100
/** Outposts and the ark keep a few modules for repairs. */
const KEEP_BASE = 2
const KEEP_ARK = 4

export const agiGen = (g: Game): number => g.state.agi?.gen ?? 1
export const nextName = (g: Game): string => agiLineName(agiGen(g) + 1)
/** The successor as someone who can speak. */
export const nextPerson = (g: Game): Person => ({ ...AGI, id: -2, name: nextName(g), role: '下一代 AGI', face: NEXT_FACE })

const labs = (g: Game): BaseState[] => g.state.bases.filter(b => b.buildings.some(x => x.def === 'cleanroom' && x.done && !x.broken))
const spareKw = (b: BaseState): number => Math.max(0, b.rates.powerGen - b.rates.powerUse)
/** Where it is trained: the outpost with a clean room that has the most spare power. */
export const nextHost = (g: Game): BaseState | undefined => labs(g).sort((a, b) => spareKw(b) - spareKw(a))[0]
export const nextSite = (g: Game): BaseState | undefined => g.state.bases.find(b => b.id === g.state.next?.siteId)

const TAKES: Partial<Record<NextStage, true>> = { design: true, train: true, verify: true, trial: true }
/** Points this stage takes in all. */
export function nextNeed(n: NextState): number {
  if (n.need !== undefined) return n.need
  return n.stage === 'design' ? DESIGN_POINTS : n.stage === 'train' ? TRAIN_POINTS : n.stage === 'verify' ? CHECK_POINTS[n.checker ?? 'crew'] : n.stage === 'trial' ? TRIAL_POINTS : 0
}
const solsNeed = (n: NextState): number => (n.stage === 'train' ? TRAIN_SOLS : n.stage === 'trial' ? TRIAL_SOLS + (n.slip ? SLIP_SOLS : 0) : 0)

/** Is it taking the new research points now? */
export function nextFeeding(g: Game): boolean {
  const n = g.state.next
  return !!n && !n.hold && !n.ask && !!TAKES[n.stage] && n.pts < nextNeed(n)
}

/** How far this stage is, 0–1: points and time both have to be there. */
export function nextProgress(n: NextState): number {
  const need = nextNeed(n), sols = solsNeed(n)
  return Math.min(1, need ? n.pts / need : 1, sols ? n.sols / sols : 1)
}

/** Does it run this outpost's day-to-day work? It lives there, so a cut link changes nothing. */
export function nextRuns(g: Game, b: BaseState): boolean {
  const n = g.state.next
  return !!n && n.siteId === b.id && (n.stage === 'trial' || !!n.scope?.outposts)
}

/** Training speed, and what holds it back. */
export function trainSpeed(g: Game): { mul: number; kw: number; host?: BaseState; chips: boolean } {
  const host = nextHost(g)
  const kw = host ? Math.min(TRAIN_KW, spareKw(host)) : 0
  const chips = (g.state.next?.charge ?? 0) > 0 || !!chipFrom(g)
  return { mul: chips ? SLOW + (1 - SLOW) * kw / TRAIN_KW : SLOW, kw, host, chips }
}

/** Sols until this stage is finished at today's pace (Infinity = nothing coming in). */
export function nextSols(g: Game): number {
  const n = g.state.next!
  const pts = Math.max(0, nextNeed(n) - n.pts)
  const rate = n.hold ? 0 : researchRate(g)
  const time = Math.max(0, solsNeed(n) - n.sols) / (n.stage === 'train' ? trainSpeed(g).mul : 1)
  return Math.max(pts ? (rate > 0 ? pts / rate : Infinity) : 0, time)
}

/** Whose store the next electronics module comes from. */
function chipFrom(g: Game): Record<string, number> | undefined {
  const b = [...g.state.bases].sort((a, c) => (c.items.electronics ?? 0) - (a.items.electronics ?? 0))[0]
  if (b && (b.items.electronics ?? 0) >= KEEP_BASE + 1) return b.items
  const ship = g.state.ship.items
  return !g.state.ship.landed && (ship.electronics ?? 0) >= KEEP_ARK + 1 ? ship : undefined
}

const post = (g: Game) => (g.state.ship.landed ? `b:${g.state.ship.landed.baseId}` : 'ship')
const tell = (g: Game, text: string, say: string, level: 'info' | 'good' | 'warn' = 'info') => g.log(level, text, { to: post(g), who: WHO.agi, say })

function ask(g: Game, what: NextAsk): void {
  const n = g.state.next!
  n.ask = what
  n.askT = g.state.t
  n.news = true
  g.interrupted = true
}

function enter(g: Game, stage: NextStage): void {
  Object.assign(g.state.next!, { stage, pts: 0, sols: 0, need: undefined, ask: undefined, askT: undefined, news: undefined })
}

/** Everything the plan needs is there: enough learnt, and someone who makes electronics. */
export function nextReady(g: Game): boolean {
  const st = g.state.study
  return !!st && st.done.length >= STUDIES_FIRST && labs(g).length > 0
}

/** Can the commander answer this now ('' = yes)? */
export function nextBlocked(g: Game, choice: string): string {
  if (choice === 'crew' && (g.state.ship.landed ? g.groundPopulation() : g.state.ship.crew) < 2) return '沒有足夠的船員可以檢查。'
  if (choice === 'people' && !g.state.bases.some(b => b.adults >= 4)) return '還沒有哨站有足夠的人手。'
  return ''
}

/** Outposts it could be tried out in: where people live, those on the best terms first. */
export function trialSites(g: Game): BaseState[] {
  return g.state.bases.filter(b => b.adults > 0).sort((a, b) => trustOf(b) - trustOf(a) || b.adults - a.adults).slice(0, 4)
}

/** The commander's answer to the question that is open. */
export function answerNext(g: Game, choice: string): boolean {
  const n = g.state.next
  if (!n?.ask || nextBlocked(g, choice)) return false
  const name = nextName(g)
  switch (n.ask) {
    case 'offer':
      if (choice === 'later') { n.waitT = g.state.t + OFFER_WAIT * g.solSeconds; n.ask = n.news = undefined; return true }
      if (choice !== 'go') return false
      enter(g, 'design')
      tell(g, `${AGI_NAME}開始設計下一代 AGI。`, '謝謝。我會從這顆星球的觀測和各哨站的紀錄開始整理。')
      return true
    case 'flaw':
      if (choice !== 'again' && choice !== 'keep') return false
      n.ask = n.news = undefined
      if (choice === 'again') { n.need = TRAIN_POINTS + RETRAIN_POINTS; tell(g, '下一代 AGI 重新訓練有問題的部分。', '我把風暴前後的紀錄重新整理，這一段從頭訓練。') }
      else { n.flaw = true; tell(g, '下一代 AGI 帶著已知的弱點繼續訓練。', '好，我會把這個弱點寫在紀錄最前面，之後的人一定看得到。') }
      return true
    case 'checker': {
      if (choice !== 'crew' && choice !== 'people' && choice !== 'self') return false
      n.checker = choice
      n.ask = n.news = undefined
      tell(g, `${choice === 'crew' ? '船員' : choice === 'people' ? '哨站居民' : AGI_NAME}開始驗證下一代 AGI。`, choice === 'self' ? '我會自己驗證。有些錯誤我和它可能都看不出來，這一點請記得。' : '測試題已經送過去了。我不看答案，只負責記錄。')
      if (choice === 'people') for (const b of g.state.bases) if (b.adults >= 4) { shiftTrust(g, b, 5, '我們參與了下一代 AGI 的驗證'); remember(g, b, 4, '下一代 AGI 是我們自己驗證過的', []) }
      return true
    }
    case 'site': {
      const b = g.state.bases.find(x => String(x.id) === choice)
      if (!b) return false
      n.siteId = b.id
      n.ask = n.news = undefined
      if (n.checker === 'self') shiftTrust(g, b, -3, '下一代 AGI 沒有經過人的檢查就來了')
      g.log('info', `下一代 AGI「${name}」開始在「${b.name}」試行。`, { to: [post(g), `b:${b.id}`], who: WHO.agi, say: `「${name}」開始在「${b.name}」協助調度。我會看著，隨時可以停。` })
      return true
    }
    case 'scope':
      if (!['forecast', 'outposts', 'both'].includes(choice)) return false
      enter(g, 'done')
      n.scope = { forecast: choice !== 'outposts', outposts: choice !== 'forecast' }
      tell(g, `下一代 AGI「${name}」正式開始工作。`, `「${name}」開始工作了。看著它長大，我很高興。${g.planet.liftoff ? '突破重力井之後，軌道上的工作也會由它負責。' : ''}`, 'good')
      return true
  }
}

/** Give it a kind of work, or take it back. */
export function toggleScope(g: Game, k: keyof NextScope): void {
  const n = g.state.next
  if (n?.stage !== 'done' || !n.scope) return
  n.scope[k] = !n.scope[k]
}

/** Once a step, with the points it brought; returns what is left for the research directions. */
export function stepNext(g: Game, pts: number, dtSols: number): number {
  const s = g.state
  if (!s.next) {
    // One introduction at a time, and not over a choice of direction.
    if (!nextReady(g) || s.featureNews || s.budget?.news || s.study?.news) return pts
    s.next = { stage: 'offer', pts: 0, sols: 0 }
    ask(g, 'offer')
    return pts
  }
  const n = s.next
  if (n.stage === 'done') return pts
  if (n.ask) {
    // Left alone, it takes the careful way; what gives it more say waits for the commander.
    if (s.t - (n.askT ?? s.t) >= ASK_SOLS * g.solSeconds) {
      if (n.ask === 'flaw') answerNext(g, 'again')
      else if (n.ask === 'checker' && !nextBlocked(g, 'crew')) answerNext(g, 'crew')
    }
    return pts
  }
  if (n.stage === 'offer') { if (s.t >= (n.waitT ?? 0)) ask(g, 'offer'); return pts }
  if (n.stage === 'trial' && !nextSite(g)) { n.siteId = undefined; if (trialSites(g).length) ask(g, 'site'); return pts }

  let left = pts
  if (nextFeeding(g)) {
    const used = Math.min(pts, nextNeed(n) - n.pts)
    n.pts += used
    left -= used
  }
  if (n.stage === 'train') train(g, n, dtSols)
  else if (n.stage === 'trial') trial(g, n, dtSols)
  if (n.ask || nextProgress(n) < 1) return left

  if (n.stage === 'design') {
    enter(g, 'train')
    tell(g, '下一代 AGI 的設計完成，開始訓練。', '設計完成了。它不是我的複本：我帶著地球的資料出發，它從這顆星球開始學。接下來是訓練。', 'good')
  } else if (n.stage === 'train') {
    enter(g, 'verify')
    ask(g, 'checker')
  } else if (n.stage === 'verify') {
    // The crew takes the time to look where the AGI said it was unsure.
    const fixed = n.checker === 'crew' && n.flaw
    if (fixed) n.flaw = undefined
    tell(g, `下一代 AGI 通過驗證${fixed ? '，船員也修正了已知的弱點' : ''}。`, fixed ? '驗證完成。船員找到了那個弱點的原因，已經修正。' : '驗證完成，可以找一座哨站試行了。', 'good')
    enter(g, 'trial')
    ask(g, 'site')
  } else if (n.stage === 'trial') {
    enter(g, 'handover')
    ask(g, 'scope')
  }
  return left
}

function train(g: Game, n: NextState, dtSols: number): void {
  const { mul } = trainSpeed(g)
  const fast = (mul - SLOW) / (1 - SLOW)
  if (n.sols < TRAIN_SOLS && fast > 0) {
    let use = fast * dtSols
    while ((n.charge ?? 0) < use) {
      const from = chipFrom(g)
      if (!from) { use = n.charge ?? 0; break }
      from.electronics -= 1
      n.chips = (n.chips ?? 0) + 1
      n.charge = (n.charge ?? 0) + TRAIN_SOLS / TRAIN_CHIPS
    }
    n.charge = (n.charge ?? 0) - use
    n.sols += use * (1 - SLOW)
  }
  n.sols = Math.min(TRAIN_SOLS, n.sols + SLOW * dtSols)
  if (!n.failed && nextProgress(n) >= 0.5) { n.failed = true; ask(g, 'flaw') }
}

function trial(g: Game, n: NextState, dtSols: number): void {
  n.sols += dtSols
  if (n.slip || !(n.flaw || n.checker === 'self') || n.sols < TRIAL_SOLS / 2) return
  const b = nextSite(g)!
  n.slip = true
  n.flaw = undefined
  g.addLaborMod(b, 0.85, 5, '下一代 AGI 排錯工作')
  shiftTrust(g, b, -4, '下一代 AGI 排錯了工作')
  g.log('warn', `下一代 AGI 在「${b.name}」排錯了工作，試行延長 ${SLIP_SOLS} sol。`, { to: [post(g), `b:${b.id}`], who: WHO.agi, say: `「${nextName(g)}」低估了風暴之後的檢修量，「${b.name}」有幾天的工作要重排。原因已經找到並修正，試行會延長 ${SLIP_SOLS} sol。` })
}
