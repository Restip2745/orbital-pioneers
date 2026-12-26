/**
 * Everything under construction, in one list: the ark's fabrication lines, the
 * second ark in the shipyard, and every outpost's sites (buildings, routes,
 * haul roads, and plans waiting for materials). Read-only: the mission list and
 * the panels' construction strips draw from it.
 */
import { LINE_NAMES, MODULE_MAP, fabLine } from '../data/modules'
import type { Game } from './game'
import { annexName, annexSites, findAnnex } from './hinterland'
import { routeSites } from './network'
import { OVERHAUL, fabFactor } from './saga'
import { yardJob } from './mining'
import { setupLeft, stageName } from './setup'
import { YARD_FULL_CREW, YARD_MIN_CREW, segments, yardBusy } from './shipyard'
import type { BaseState, FabJob } from './state'

/**
 * active: moving; stopped: its turn, but something is missing (why);
 * queued: behind other work; plan: not started, waiting for materials.
 */
export type WorkState = 'active' | 'stopped' | 'queued' | 'plan'

export interface Work {
  key: string
  name: string
  state: WorkState
  /** 0–1. */
  progress: number
  /** Sols left at the present pace (active work only). */
  sols?: number
  /** Why it stands still. */
  why?: string
  /** An unfinished building the player can call off. */
  uid?: number
  /** A planned building (its id) the player can call off. */
  plan?: string
}

export interface WorkPlace {
  /** Unit key: 'ship', 'yard' or 'b:<id>'. */
  key: string
  name: string
  works: Work[]
}

/** What a job on the ark's lines is called, and how long it takes one line, sols. */
export function fabJob(g: Game, j: Pick<FabJob, 'kind' | 'id'>): { name: string; sols: number } {
  if (j.kind === 'overhaul') return { name: OVERHAUL.name, sols: OVERHAUL.buildSols }
  if (j.kind === 'module') { const d = MODULE_MAP.get(j.id); return { name: `模組：${d?.name ?? j.id}`, sols: d?.buildSols ?? 10 } }
  const d = j.kind === 'product' ? g.tier.products.find(p => p.id === j.id) : g.tier.orbital.find(f => f.id === j.id)
  return { name: d?.name ?? j.id, sols: d?.buildSols ?? 10 }
}

export function arkWorks(g: Game): Work[] {
  const sh = g.state.ship
  if (sh.landed) return []
  const caps = g.caps()
  const powered = sh.powerGen >= sh.powerUse
  const busy = new Set<string>()
  return sh.fabQueue.map((j, i) => {
    const line = fabLine(j.kind, j.id)
    const { name, sols } = fabJob(g, j)
    const first = !busy.has(line)
    busy.add(line)
    const w: Work = { key: `ark:${i}`, name, progress: j.progress, state: first ? 'active' : 'queued' }
    if (!first) return w
    const why = caps[line] < 1 ? `缺${LINE_NAMES[line]}` : powered ? '' : '電力不足'
    if (why) return { ...w, state: 'stopped' as const, why }
    return { ...w, sols: (1 - j.progress) * sols / (caps[line] * fabFactor(g)) }
  })
}

export function yardWorks(g: Game): Work[] {
  const y = g.state.yard
  if (!y || !yardBusy(y)) return []
  const cur = segments(g).find(d => (y.segments[d.id] ?? -1) >= 0 && y.segments[d.id] < 1)
  const part = (d: NonNullable<typeof cur>): Work => {
    const w: Work = { key: 'yard', name: d.name, progress: y.segments[d.id], state: 'active' }
    if (y.crew < YARD_MIN_CREW) return { ...w, state: 'stopped', why: '人手不足' }
    return { ...w, sols: (1 - w.progress) * d.sols / Math.min(1, y.crew / YARD_FULL_CREW) }
  }
  // A job on order goes before the next part of the ark.
  if (y.job) {
    const pace = Math.min(1, y.crew / YARD_FULL_CREW), p = y.job.p ?? 0, d = yardJob(g, y.job.what)
    const ship: Work = { key: 'miner', name: d.name, progress: p, state: 'active' }
    if (cur) return [part(cur), { ...ship, state: 'queued' }]
    return [y.job.p === undefined ? { ...ship, state: 'stopped', why: '等材料' } : y.crew < YARD_MIN_CREW ? { ...ship, state: 'stopped', why: '人手不足' } : { ...ship, sols: (1 - p) * d.sols / pace }]
  }
  return [cur ? part(cur) : { key: 'yard', name: '下一個艙段', progress: 0, state: 'stopped', why: '等材料' }]
}

/** An outpost's sites in the order its crews take them (see the construction step in Game). */
export function baseWorks(g: Game, b: BaseState): Work[] {
  const labor = b.rates.labor
  const crews = g.buildCrews(b)
  const sites: { w: Omit<Work, 'state'>; left: number }[] = [
    ...routeSites(g, b).map(r => {
      const to = g.state.bases.find(x => x.id === (r.a === b.id ? r.b : r.a))
      return { w: { key: `r:${r.id}`, name: `車隊路線 → ${to?.name ?? ''}`, progress: r.progress }, left: (1 - r.progress) * r.labor }
    }),
    ...annexSites(b).map(a => ({ w: { key: `x:${a.id}`, name: `腹地道路 → ${annexName(b, a)}`, progress: a.progress }, left: (1 - a.progress) * a.labor })),
    ...b.buildings.filter(x => !x.done).map(x => {
      const d = g.buildingDef(x.def)
      const a = findAnnex(b, x.annex)
      const kit = b.setup?.kit.includes(x.uid)
      return { w: { key: `u:${x.uid}`, name: `${d.name}${a ? `（${annexName(b, a)}）` : kit && x.def === 'outpost' ? `：${stageName(g, x)}` : ''}`, progress: x.progress, ...(kit ? {} : { uid: x.uid }) }, left: (1 - x.progress) * d.labor * (x.laborMul ?? 1) }
    }),
  ]
  const share = labor / Math.max(1, Math.min(crews, sites.length))
  return [
    // The kit's two sites: whoever finishes first helps with the other.
    ...sites.map(({ w, left }, i): Work => i >= crews ? { ...w, state: 'queued' }
      : labor > 1e-6 ? { ...w, state: 'active', sols: Math.min(left / share, w.uid === undefined && b.setup ? setupLeft(g, b) : Infinity) } : { ...w, state: 'stopped', why: '沒有人手' }),
    ...(b.plan ?? []).map((id, i): Work => ({ key: `p:${id}:${i}`, name: g.buildingDef(id).name, progress: 0, state: 'plan', plan: id })),
  ]
}

/** Every place with something under way, the ark first, then the outposts in founding order. */
export function allWorks(g: Game): WorkPlace[] {
  return [
    { key: 'ship', name: g.tier.ship.name, works: arkWorks(g) },
    { key: 'yard', name: g.state.yard?.job ? '軌道船塢' : '第二艘方舟', works: yardWorks(g) },
    ...g.state.bases.map(b => ({ key: `b:${b.id}`, name: b.name, works: baseWorks(g, b) })),
  ].filter(p => p.works.length)
}
