/**
 * The long game. There is no victory screen: the colony can be played for as
 * long as the player likes. What gives it a shape:
 *  - milestones along the way (first outpost, first child born here, …, the
 *    second ark), each marked once with the time it was reached;
 *  - the ark wears out: its condition drops year by year, routine maintenance
 *    eats spare parts, and overhauls need materials only the ground can supply,
 *    so the colony has to take over what the ark used to do;
 *  - every outpost has its own view of the command: trust rises and falls with
 *    the commander's answers, changes how hard people work, and in time a
 *    grown, self-supporting outpost asks to run its own affairs;
 *  - decisions are remembered: the people involved bring them up later, and
 *    some events come back as follow-ups.
 */
import { cityProgress } from './ocean'
import { studied } from './research'
import { standing } from './setup'
import type { Game } from './game'
import type { BaseState, GameState } from './state'
import { levelOf } from './hinterland'
import { nightOk } from './longnight'
import { policyFx } from './policy'

// ── Milestones ──────────────────────────────────────────────────────────────

export interface MilestoneDef {
  id: string
  name: string
  /** What it takes, shown before it is reached. */
  goal: string
  /** Said when it is reached. */
  text: (g: Game) => string
  check: (g: Game) => boolean
  /** Only on worlds where this is true (default: everywhere). */
  on?: (g: Game) => boolean
}

/** Sols in an Earth year on this planet. */
export function yearSols(g: Game): number {
  return 365.25 * 24 / g.planet.dayHours
}

export const STANDING_POPULATION = 500
/** What makes a cluster of floating outposts a city of its own (ocean worlds). */
export const CITY = { outposts: 4, people: 400, sols: 60 }

export const MILESTONES: MilestoneDef[] = [
  {
    id: 'outpost', name: '第一座前哨', goal: '在地面建立第一座前哨。',
    text: g => `「${standing(g)[0]?.name ?? '前哨'}」在 ${g.planet.name} 的地面落成。人類第一次在這顆星球上有了家。`,
    check: g => standing(g).length > 0,
  },
  {
    id: 'selfOutpost', name: '第一個自給哨站', goal: '一座哨站連續 30 sol 食物、水、氧氣、電力都不缺。',
    text: g => {
      const b = g.state.bases.find(x => (x.okSols ?? 0) >= 30)
      return `「${b?.name ?? '哨站'}」連續 30 sol 不靠方舟也能養活自己。`
    },
    check: g => g.state.bases.some(b => (b.okSols ?? 0) >= 30),
  },
  {
    id: 'born', name: '星球上的第一個孩子', goal: '第一個在這顆星球出生的孩子：穩定的聚落會自然有孩子出生，人工子宮也能培育胚胎。',
    text: g => `第一批在 ${g.planet.name} 出生的孩子來到世上。他們從沒見過地球，這裡就是他們的家鄉。`,
    check: g => (g.state.saga?.born ?? 0) > 0,
  },
  {
    id: 'town', name: '第一座殖民鎮', goal: '任一哨站成長到 Lv4 殖民鎮。',
    text: g => `「${g.state.bases.find(b => levelOf(b) >= 4)?.name ?? '哨站'}」已經是一座殖民鎮。`,
    check: g => g.state.bases.some(b => levelOf(b) >= 4),
  },
  {
    id: 'electronics', name: '地面電子自主', goal: '無塵電子廠開工：精密電子不再只能靠方舟。',
    text: () => '地面的無塵室做出第一批精密電子模組。殖民地最後一項非靠方舟不可的東西，現在自己也能做了。',
    check: g => g.state.bases.some(b => b.buildings.some(x => x.def === 'cleanroom' && x.done)),
  },
  {
    id: 'standing', name: '殖民地自立', goal: `地面 ${STANDING_POPULATION} 人，並連續一個地球年不靠方舟維生：方舟沒有運下食物、水或氧氣，每座有人的哨站存量都夠撐 60 sol，維生電力不斷。`,
    text: g => `殖民地已有 ${g.groundPopulation()} 人，並連續一年在食物、水、氧氣與電力上自給自足。人類在 ${g.planet.name} 站穩了腳步。`,
    check: g => g.groundPopulation() >= STANDING_POPULATION && g.state.selfSufficientSols >= yearSols(g),
  },
  {
    id: 'shipyard', name: '軌道船塢', goal: '在軌道上建好船塢，開始組裝第二艘方舟。',
    text: () => '軌道船塢完工。下一艘方舟的龍骨將在這裡鋪下。',
    check: g => !!g.state.yard,
    on: g => !g.planet.liftoff,
  },
  {
    id: 'ark2', name: '第二艘方舟', goal: '在船塢組裝完第二艘方舟的所有分段。',
    text: () => '第二艘方舟完工了。殖民地已經有能力把人類帶往下一顆星球。',
    check: g => !!g.state.yard?.complete,
    on: g => !g.planet.liftoff,
  },
  {
    id: 'liftoff', name: '突破重力井', goal: '在一座殖民鎮建好核熱發射場，囤夠液氫和太空艙零件，用殖民地自己造的火箭把人送上軌道。',
    text: g => `「${g.state.liftoff?.base ?? '殖民鎮'}」自己造的核熱火箭衝出了 ${g.planet.name} 的重力井。人類又回到了軌道上，這次是靠自己。`,
    check: g => !!g.state.liftoff,
    on: g => !!g.planet.liftoff,
  },
  {
    id: 'seaMine', name: '第一座海底礦場', goal: '讓一座哨站錨定在水深 3 km 以內的熱泉區，從海底開採金屬。',
    text: () => '採掘機從兩千多公尺深的海底送回第一批硫化礦。這顆沒有陸地的星球，第一次交出了金屬。',
    check: g => g.state.bases.some(b => b.buildings.some(x => x.def === 'mine' && x.done)),
    on: g => g.terrain.ocean,
  },
  {
    id: 'seaMove', name: '第一次遷移', goal: '讓一座漂浮的哨站搬到更好的海域。',
    text: () => '整座哨站收起冷水管，慢慢駛過一片又一片海，最後在新的水域停了下來。這裡的家可以跟著人走。',
    check: g => (g.state.seaMoves ?? 0) > 0,
    on: g => g.terrain.ocean,
  },
  {
    id: 'floatingCity', name: '自給的浮動城市群', goal: `用海上航線連起至少 ${CITY.outposts} 座漂浮的哨站，合計 ${CITY.people} 人，全部連續 ${CITY.sols} sol 自給自足。`,
    text: g => `航線把一座座浮台連成了一片城市。${cityProgress(g).people} 個人在 ${g.planet.name} 的海上生活，腳下沒有陸地，也不再需要方舟。`,
    check: g => (g.state.citySols ?? 0) >= CITY.sols,
    on: g => g.terrain.ocean,
  },
  {
    id: 'arkLanded', name: '方舟落地', goal: '（選擇性）讓方舟降落，成為地面基地。',
    text: g => `${g.tier.ship.name}降落在地面，從此成為殖民地的一部分。`,
    check: g => !!g.state.ship.landed,
  },
]

export interface SagaState {
  /** Milestone id → time reached. */
  done: Record<string, number>
  /** Children born on the planet so far. */
  born?: number
  /** Generation of this ark (1 = the first ark from home). */
  gen?: number
  /** Earlier rounds, oldest first. */
  history?: { planet: string; seed: string; sols: number; population: number; colonies: string[] }[]
}

export function saga(s: GameState): SagaState {
  s.saga ??= { done: {} }
  return s.saga
}

/**
 * The milestones of this world, in story order. On a gravity-well world the
 * ark landing is part of the plan (it comes right after the first outpost)
 * and the colony's own rocket to orbit takes the second ark's place.
 */
export function milestonesFor(g: Game): MilestoneDef[] {
  const ms = MILESTONES.filter(m => !m.on || m.on(g))
  if (g.terrain.ocean) {
    // The sea's own firsts come early in the story, not after the second ark.
    const early = ms.filter(m => m.id === 'seaMine' || m.id === 'seaMove')
    const rest = ms.filter(m => !early.includes(m))
    rest.splice(2, 0, ...early)
    return rest
  }
  if (!g.planet.liftoff) return ms
  const land = ms.find(m => m.id === 'arkLanded')!
  const rest = ms.filter(m => m !== land)
  rest.splice(1, 0, { ...land, goal: '讓方舟降落，成為地面基地。在這裡升空太貴，越早落地，越能保住燃料和物資。' })
  return rest
}

/** A milestone the player may skip (kept out of the count until reached). */
export function optionalMilestone(g: Game, id: string): boolean {
  // On an ocean world metal is too dear for a second ark to be the goal; it can still be built.
  if (g.terrain.ocean && (id === 'shipyard' || id === 'ark2')) return true
  return id === 'arkLanded' && !g.planet.liftoff
}

function stepMilestones(g: Game): void {
  const sg = saga(g.state)
  for (const m of milestonesFor(g)) {
    if (sg.done[m.id] !== undefined || !m.check(g)) continue
    sg.done[m.id] = g.state.t
    const text = m.text(g)
    g.log('good', `里程碑「${m.name}」：${text}`)
    g.onEvent('milestone', { id: m.id, name: m.name, text })
  }
}

// ── Ark condition ─────────────────────────────────────────────────────────────

/** Condition lost per Earth year at full reactor load without maintenance (~25 years to zero). */
export const WEAR_PER_YEAR = 0.04
/** Spare parts routine maintenance uses, t per sol. */
export const MAINT_PARTS = 0.02
export const OVERHAUL = { name: '方舟大修', cost: { metals: 20, parts: 15 }, electronics: 4, buildSols: 30, gain: 0.25 }

export function condition(g: Game): number {
  return g.state.ship.condition ?? 1
}

/** Fraction of the reactor's rated output the worn plant still delivers. */
export function reactorFactor(g: Game): number {
  return Math.min(1, 0.4 + 1.2 * condition(g))
}

/** Fab lines slow down as the ark's machinery wears. */
export function fabFactor(g: Game): number {
  return Math.min(1, 0.3 + 1.4 * condition(g))
}

/** Crew dose multiplier: shielding and seals degrade below half condition. */
export function doseFactor(g: Game): number {
  return 1 + Math.max(0, 0.5 - condition(g)) * 2
}

export function conditionWord(c: number): string {
  return c >= 0.75 ? '良好' : c >= 0.5 ? '老化' : c >= 0.3 ? '吃緊' : c >= 0.15 ? '危險' : '瀕臨失效'
}

const WEAR_STEPS: [number, string][] = [
  [0.75, '方舟的船況掉到 75%。管線和密封件開始出現老化，暫時還應付得來。'],
  [0.5, '船況只剩一半。反應爐熱交換器的效率在下降，製造線也慢了下來。我建議盡快安排一次大修。'],
  [0.3, '船況降到 30%。反應爐輸出受限、屏蔽有裂縫，船員的劑量在上升。沒有地面送上來的材料，這艘船撐不了太久。'],
  [0.15, '船況剩 15%。主結構出現疲勞裂紋，很多系統只能勉強運作。該認真考慮讓方舟降落，或把人轉到地面了。'],
]

function stepWear(g: Game, dtSols: number): void {
  const sh = g.state.ship
  if (sh.landed) return
  const years = dtSols / yearSols(g)
  const rated = g.tier.ship.reactorKw
  const load = Math.max(0.2, Math.min(1, sh.powerUse / Math.max(1, rated)))
  let wear = WEAR_PER_YEAR * (0.6 + 0.4 * load) * years * (studied(g, 'wear') ? 0.85 : 1)
  if (sh.maintain !== false && sh.crew >= 2) {
    const parts = MAINT_PARTS * dtSols
    if (sh.stock.parts >= parts) {
      sh.stock.parts -= parts
      wear *= 0.5
    } else if (!sh.maintWarned) {
      sh.maintWarned = true
      g.log('warn', '方舟號的備用零件用完了，日常維護停擺，船況會掉得更快。', { to: 'ship', who: '工程|技師', say: '零件用完了，日常維護做不下去。船況會掉得更快，得從地面送零件上來。' })
    }
    if (sh.stock.parts >= parts * 50) sh.maintWarned = false
  }
  const before = sh.condition ?? 1
  sh.condition = Math.max(0, before - wear)
  for (const [at, text] of WEAR_STEPS) {
    if (before >= at && sh.condition < at) g.log(at <= 0.3 ? 'bad' : 'warn', `方舟船況降到 ${Math.round(at * 100)}%。`, { to: 'ship', who: '工程|技師', say: text })
  }
}

// ── Trust between outposts and the command ────────────────────────────────────

export const TRUST_START = 60

export function trustOf(b: BaseState): number {
  return b.trust ?? TRUST_START
}

/** How the outpost feels about the command, in words (the number stays hidden). */
export function trustWord(b: BaseState): { word: string; cls: string } {
  const v = trustOf(b)
  return v >= 75 ? { word: '信賴', cls: 'good' } : v >= 50 ? { word: '穩定', cls: '' } : v >= 30 ? { word: '動搖', cls: 'warn' } : { word: '不滿', cls: 'bad' }
}

/** Work multiplier from trust and self-rule: about ±15 %, plus a little for running their own affairs. */
export function trustLaborMul(g: Game, b: BaseState): number {
  const base = 0.85 + 0.3 * trustOf(b) / 100
  return base * (b.charter ? 1.15 : g.isAuto(b) ? 1.05 : 1)
}

export function shiftTrust(g: Game, b: BaseState, delta: number, why: string): void {
  if (!delta) return
  const before = trustOf(b)
  b.trust = Math.max(0, Math.min(100, before + delta))
  // Repeats of the same cause (say, cargo flown off every sol) add up in one line.
  const last = b.trustLog?.[0]
  if (last && last.why === why && g.state.t - last.t < 10 * g.solSeconds) {
    last.d += delta
    last.t = g.state.t
  } else b.trustLog = [{ t: g.state.t, d: delta, why }, ...(b.trustLog ?? [])].slice(0, 6)
  const w0 = trustWord({ ...b, trust: before } as BaseState).word
  const w1 = trustWord(b).word
  if (w0 !== w1) {
    const up = b.trust > before
    g.log(up ? 'good' : 'warn', `「${b.name}」對指揮部的態度：${w0} → ${w1}。`, { to: `b:${b.id}`, say: up ? `大家對方舟的看法好轉了（${why}）。` : `說實話，這裡的人對方舟越來越有意見了（${why}）。` })
  }
}

function stepTrust(g: Game, b: BaseState, dtSols: number): void {
  // Old grudges and favours fade: trust drifts slowly toward a resting level.
  const rest = Math.max(0, Math.min(100, (b.charter ? 65 : g.isAuto(b) ? 58 : 52) + policyFx(g, b).trust))
  const v = trustOf(b)
  b.trust = v + (rest - v) * Math.min(1, 0.01 * dtSols)
}

// ── Memories ──────────────────────────────────────────────────────────────────

export interface Memory {
  t: number
  baseId: number
  /** +1 the command helped, −1 it let them down, 0 just something that happened. */
  tone: number
  /** "上次…" — what happened, in the base's words. */
  text: string
  people: number[]
}

export function remember(g: Game, b: BaseState, tone: number, text: string, people: number[] = []): void {
  const s = g.state
  s.memories ??= []
  s.memories.push({ t: s.t, baseId: b.id, tone: Math.sign(tone), text, people })
  if (s.memories.length > 80) s.memories.shift()
}

/** Something the base's people still bring up (the strongest memory older than a few sols), or ''. */
export function recall(g: Game, b: BaseState): string {
  const s = g.state
  const old = (s.memories ?? []).filter(m => m.baseId === b.id && m.tone !== 0 && s.t - m.t > 3 * g.solSeconds)
  if (!old.length) return ''
  // Recent ones weigh more; bad ones linger longer than good ones.
  const score = (m: Memory) => (m.tone < 0 ? 1.5 : 1) / (1 + (s.t - m.t) / (60 * g.solSeconds))
  const m = old.reduce((a, x) => (score(x) > score(a) ? x : a))
  if (score(m) < 0.25) return ''
  return m.tone > 0 ? `${m.text}，大家到現在都還記得。` : `${m.text}，有些人到現在還放在心上。`
}

// ── Follow-ups ────────────────────────────────────────────────────────────────

export interface FollowUp {
  t: number
  defId: string
  baseId: number
  people: number[]
  vars: Record<string, string | number>
}

/** An event that comes back later (a consequence of an earlier choice). */
export function scheduleFollowup(g: Game, b: BaseState, defId: string, sols: number, people: number[] = [], vars: Record<string, string | number> = {}): void {
  const s = g.state
  s.followups ??= []
  s.followups.push({ t: s.t + sols * g.solSeconds, defId, baseId: b.id, people, vars })
}

// ── Per-step bookkeeping ──────────────────────────────────────────────────────

export function stepSaga(g: Game, dtSols: number): void {
  const s = g.state
  stepWear(g, dtSols)
  for (const b of s.bases) {
    const r = b.rates
    const ok = !b.setup && r.net.food >= 0 && r.net.oxygen >= 0 && r.net.water >= 0 && (r.inStorm ? r.powerGen : Math.max(r.powerGen, r.powerMean ?? 0)) >= r.powerUse && nightOk(b)
    b.okSols = ok ? (b.okSols ?? 0) + dtSols : 0
    stepTrust(g, b, dtSols)
  }
  stepMilestones(g)
}
