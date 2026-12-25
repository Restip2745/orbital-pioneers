/**
 * Standing policies: how the whole colony works, eats, maintains its machines
 * and runs its robots. Each has a middle setting and two that trade one thing
 * for another. The player sets them in the 方針 tab, or as the answer to an
 * event ("from now on we do it this way"), and they stay until changed.
 */
import type { Game } from './game'
import type { BaseState } from './state'
import { regimeFx, regimeOf } from './regime'
import { shiftTrust } from './saga'
import { AGI_NAME } from '../data/agi'

export type PolicyAxis = 'hours' | 'rations' | 'safety' | 'robots'

export interface PolicyEffects {
  /** Construction work done by people and robots. */
  labor: number
  /** Output of staffed facilities. */
  output: number
  /** Food people eat. */
  food: number
  /** How often facilities break down. */
  wear: number
  /** Radiation dose people take. */
  dose: number
  /** Added to the level an outpost's trust settles at. */
  trust: number
  /** Robot work, in and out of contact with the ark. */
  robots: number
  /** Share of their work robots still do out of contact (undefined = the usual). */
  offline?: number
  /** Accidents when people work outside during a crisis. */
  accidents: number
  /** Likelihood of events, by event id. */
  events: Record<string, number>
}

export interface PolicyOption {
  id: string
  name: string
  pro: string
  con: string
  fx: Partial<PolicyEffects>
  /** One-off trust change at every outpost when it is brought in. */
  onSet?: number
}

export interface PolicyDef {
  id: PolicyAxis
  name: string
  icon: string
  options: PolicyOption[]
}

/** The first option of each is the default. */
export const POLICIES: PolicyDef[] = [
  {
    id: 'hours', name: '工時', icon: 'clock',
    options: [
      { id: 'normal', name: '標準工時', pro: '', con: '', fx: {} },
      {
        id: 'long', name: '加班輪值', pro: '建造 +20%、設施產量 +8%', con: '信任慢慢下滑，衝突變多，危機中意外也多', onSet: -4,
        fx: { labor: 1.2, output: 1.08, trust: -14, accidents: 1.5, events: { dispute: 2.2, illness: 1.3 } },
      },
      {
        id: 'rest', name: '輪休制', pro: '信任慢慢上升，衝突少一半以上', con: '建造 −12%、設施產量 −5%', onSet: 3,
        fx: { labor: 0.88, output: 0.95, trust: 10, accidents: 0.7, events: { dispute: 0.4, illness: 0.8 } },
      },
    ],
  },
  {
    id: 'rations', name: '配給', icon: 'food',
    options: [
      { id: 'normal', name: '標準配給', pro: '', con: '', fx: {} },
      {
        id: 'tight', name: '緊縮配給', pro: '食物消耗 −25%', con: '建造 −8%，生病變多，信任慢慢下滑', onSet: -4,
        fx: { food: 0.75, labor: 0.92, trust: -8, events: { illness: 1.7, dispute: 1.4 } },
      },
      {
        id: 'ample', name: '寬裕配給', pro: '生病少四成，信任慢慢上升', con: '食物消耗 +30%', onSet: 2,
        fx: { food: 1.3, trust: 7, events: { illness: 0.6, dispute: 0.8 } },
      },
    ],
  },
  {
    id: 'safety', name: '檢修與安全', icon: 'wrench',
    options: [
      { id: 'normal', name: '標準規範', pro: '', con: '', fx: {} },
      {
        id: 'strict', name: '嚴格停機檢修', pro: '設施故障 −40%、劑量 −30%，危機中意外減半', con: '設施產量 −8%',
        fx: { output: 0.92, wear: 0.6, dose: 0.7, accidents: 0.5, events: { equipment: 0.4 } },
      },
      {
        id: 'loose', name: '產量優先', pro: '設施產量 +10%', con: '設施故障 +60%、劑量 +40%，危機中意外加倍', onSet: -2,
        fx: { output: 1.1, wear: 1.6, dose: 1.4, accidents: 2, events: { equipment: 1.8 } },
      },
    ],
  },
  {
    id: 'robots', name: '機器人', icon: 'robot',
    options: [
      { id: 'normal', name: `${AGI_NAME}協助`, pro: '', con: '', fx: {} },
      {
        id: 'free', name: '放手自主', pro: '機器人工作 +8%，斷網時幾乎不受影響', con: '行為異常的事件多一倍半',
        fx: { robots: 1.08, offline: 0.95, events: { robot: 2.5 } },
      },
      {
        id: 'checked', name: '定期校正', pro: '幾乎不再行為異常，危機中意外較少', con: '機器人工作 −10%',
        fx: { robots: 0.9, accidents: 0.8, events: { robot: 0.15 } },
      },
    ],
  },
]

/** Sols before the same policy can be changed again from the panel. */
export const POLICY_COOLDOWN = 15

const DEF = new Map(POLICIES.map(p => [p.id, p]))

export function policy(g: Game, axis: PolicyAxis): PolicyOption {
  const d = DEF.get(axis)!
  return d.options.find(o => o.id === g.state.policies?.[axis]) ?? d.options[0]
}

export function policyOption(axis: PolicyAxis, id: string): PolicyOption | undefined {
  return DEF.get(axis)?.options.find(o => o.id === id)
}

/**
 * Everything the current policies add up to; with an outpost, its own way of
 * sharing things out counts too. Where people are paid, what they eat is their
 * own business: the colony's ration policy doesn't reach them.
 */
export function policyFx(g: Game, b?: BaseState): PolicyEffects {
  const out: PolicyEffects = { labor: 1, output: 1, food: 1, wear: 1, dose: 1, trust: 0, robots: 1, accidents: 1, events: {} }
  const own = b ? regimeFx(b) : {}
  for (const fx of [...POLICIES.filter(d => !(d.id === 'rations' && b && regimeOf(b).paid)).map(d => policy(g, d.id).fx), own]) {
    out.labor *= fx.labor ?? 1
    out.output *= fx.output ?? 1
    out.food *= fx.food ?? 1
    out.wear *= fx.wear ?? 1
    out.dose *= fx.dose ?? 1
    out.trust += fx.trust ?? 0
    out.robots *= fx.robots ?? 1
    out.accidents *= fx.accidents ?? 1
    if (fx.offline !== undefined) out.offline = fx.offline
    for (const [k, v] of Object.entries(fx.events ?? {})) out.events[k] = (out.events[k] ?? 1) * v
  }
  return out
}

/** Sols until the panel may change this policy again (0 = now). */
export function policyWait(g: Game, axis: PolicyAxis): number {
  const t = g.state.policyT?.[axis]
  return t === undefined ? 0 : Math.max(0, POLICY_COOLDOWN - (g.state.t - t) / g.solSeconds)
}

/** Bring in a policy. `decreed` = the answer to an event, which doesn't wait for the cooldown. Returns '' or why not. */
export function setPolicy(g: Game, axis: PolicyAxis, id: string, decreed = false): string {
  const o = policyOption(axis, id)
  const d = DEF.get(axis)
  if (!o || !d) return '沒有這項方針。'
  if (policy(g, axis).id === id) return `現在就是「${o.name}」。`
  const wait = policyWait(g, axis)
  if (!decreed && wait > 0) return `剛改過，${Math.ceil(wait)} sol 後才能再改。`
  const s = g.state
  s.policies = { ...s.policies, [axis]: id }
  s.policyT = { ...s.policyT, [axis]: s.t }
  if (o.onSet) for (const b of s.bases) if (!(axis === 'rations' && regimeOf(b).paid)) shiftTrust(g, b, o.onSet, `方針改為${o.name}`)
  g.log('info', `全殖民地${d.name}方針改為「${o.name}」${o.pro ? `：${o.pro}；${o.con}` : ''}。`, { to: 'ship', who: '船長|大副', say: `${d.name}方針改為「${o.name}」，已經通知所有哨站。` })
  return ''
}
