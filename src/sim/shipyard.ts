/**
 * The second ark. In hard sci-fi a ship this size is put together in orbit:
 * the ground makes the metal, water and parts, and flies them up to a
 * shipyard alongside the ark, where people assemble it section by section.
 *
 * Getting tonnes into orbit is the bottleneck. Three ways up:
 *  - the ark's landers on uplift runs (20 t a trip), unloaded at the ark and
 *    handed over to the yard next door;
 *  - a heavy launch pad at a grown outpost (reusable methalox rockets);
 *  - a mass driver at a colony town (no fuel, a lot of power, bulk only).
 *
 * Every tonne flown off the ground is a tonne the outpost does not get to
 * use, and the people there notice.
 */
import { crisisOvercast, sheltering } from './crisis'
import type { Game } from './game'
import type { ArkSegmentDef } from '../data/types'
import { emptyStock, type BaseState, type Stock, type YardState } from './state'
import { keepTarget } from './network'
import { projectRate } from './budget'
import { shiftTrust, trustOf } from './saga'
import { RAW_SOLS, agiGen, type ArkAgi } from './nextgen'
import type { StudyId } from '../data/studies'
import { finishJob, startJob, yardJob } from './mining'

export const YARD_MIN_CREW = 4
/** Crew for full assembly speed. */
export const YARD_FULL_CREW = 12
/** Trust lost per tonne an outpost flies away to the yard. */
export const LAUNCH_TRUST_PER_T = 0.015
/** The ark keeps this much for its own maintenance when handing materials over. */
const ARK_KEEP: Partial<Stock> = { metals: 20, parts: 20, polymers: 5, water: 20 }
const BULK: (keyof Stock)[] = ['metals', 'polymers', 'parts', 'water']

export function segments(g: Game): ArkSegmentDef[] {
  return g.tier.arkSegments
}

export function createYard(g: Game): YardState {
  const s = g.state
  s.yard ??= { t: s.t, stock: emptyStock(), items: {}, crew: 0, segments: {}, lifted: 0 }
  return s.yard
}

export function segmentDone(y: YardState, id: string): boolean {
  return (y.segments[id] ?? -1) >= 1
}

export function yardProgress(g: Game): number {
  const y = g.state.yard
  if (!y) return 0
  const segs = segments(g)
  const total = segs.reduce((a, d) => a + d.sols, 0)
  return segs.reduce((a, d) => a + Math.max(0, Math.min(1, y.segments[d.id] ?? 0)) * d.sols, 0) / total
}

/** There is something to build: the ark, or what was ordered besides (a mining ship, the refinery). */
export const yardBusy = (y: YardState): boolean => !y.complete || !!y.job

/** Materials still to be delivered for the ark's segments not yet started and the job on order (beyond what is already in the yard). */
export function yardNeed(g: Game): { stock: Partial<Stock>; items: Record<string, number> } {
  const y = g.state.yard
  const stock: Partial<Stock> = {}
  const items: Record<string, number> = {}
  if (!y || !yardBusy(y)) return { stock, items }
  const jobs: Pick<ArkSegmentDef, 'cost' | 'items'>[] = y.complete ? [] : segments(g).filter(d => y.segments[d.id] === undefined)
  if (y.job && y.job.p === undefined) jobs.push(yardJob(g, y.job.what))
  for (const d of jobs) {
    for (const [k, v] of Object.entries(d.cost) as [keyof Stock, number][]) stock[k] = (stock[k] ?? 0) + v
    for (const [k, v] of Object.entries(d.items ?? {})) items[k] = (items[k] ?? 0) + v
  }
  for (const k of Object.keys(stock) as (keyof Stock)[]) stock[k] = Math.max(0, (stock[k] ?? 0) - y.stock[k])
  for (const k of Object.keys(items)) items[k] = Math.max(0, items[k] - (y.items[k] ?? 0))
  return { stock, items }
}

/** Move people between the ark and the yard (both in the same orbit). */
export function moveYardCrew(g: Game, n: number): string {
  const s = g.state
  const y = s.yard
  if (!y) return '還沒有軌道船塢。'
  if (s.ship.landed && n > 0) return '方舟已經降落，船員要靠地面上送。'
  if (n > 0) {
    n = Math.min(n, s.ship.crew - 2)
    if (n <= 0) return '方舟上至少要留 2 名船員。'
    s.ship.crew -= n
    y.crew += n
    g.log('info', `${n} 名船員進駐軌道船塢。`, { to: 'ship', who: '大副|船長', say: `${n} 個人搭接駁艙過去船塢了。` })
  } else {
    const m = Math.min(-n, y.crew)
    if (m <= 0) return '船塢裡沒有人。'
    y.crew -= m
    s.ship.crew += m
    g.log('info', `${m} 名船員從船塢回到方舟。`)
  }
  return ''
}

/** Hand over what the yard still needs from the ark's own hold (the ark keeps a maintenance reserve). */
export function transferToYard(g: Game): { moved: number; msg: string } {
  const s = g.state
  const y = s.yard
  if (!y) return { moved: 0, msg: '還沒有軌道船塢。' }
  if (s.ship.landed) return { moved: 0, msg: '方舟已經降落。' }
  const need = yardNeed(g)
  let moved = 0
  for (const k of BULK) {
    const n = Math.min(need.stock[k] ?? 0, Math.max(0, s.ship.stock[k] - (ARK_KEEP[k] ?? 0)))
    if (n <= 0) continue
    s.ship.stock[k] -= n
    y.stock[k] += n
    moved += n
  }
  for (const [k, v] of Object.entries(need.items)) {
    const n = Math.min(v, Math.max(0, (s.ship.items[k] ?? 0) - (k === 'electronics' ? 4 : 0)))
    if (n <= 0) continue
    s.ship.items[k] -= n
    y.items[k] = (y.items[k] ?? 0) + n
    moved += n * 0.2
  }
  if (moved <= 0) return { moved: 0, msg: '方舟貨艙裡沒有船塢需要、又能撥出的材料。' }
  y.lifted += moved
  g.log('info', `方舟把 ${moved.toFixed(1)} t 材料移交給軌道船塢。`, { to: 'ship', who: '補給', say: `${moved.toFixed(1)} t 材料用拖船送到船塢了。` })
  return { moved, msg: '' }
}

/** Launch facilities at an outpost that are working. */
function launchers(g: Game, b: BaseState) {
  const out: { def: NonNullable<ReturnType<Game['buildingDef']>['launch']>; staff: number }[] = []
  for (const x of b.buildings) {
    if (!x.done || x.broken || (x.downUntil ?? 0) > g.state.t || x.annex !== undefined) continue
    const d = g.buildingDef(x.def)
    if (d.launch) out.push({ def: d.launch, staff: d.staff > 0 ? b.rates.staffRatio : 1 })
  }
  // Fuel-free bulk first, rockets for the rest.
  return out.sort((a, c) => (a.def.methaloxPerT ?? 0) - (c.def.methaloxPerT ?? 0))
}

export function launchCapacity(g: Game, b: BaseState): number {
  return launchers(g, b).reduce((a, l) => a + l.def.tPerSol * l.staff, 0)
}

/** Outposts with launch facilities fly what the yard still needs, out of their surplus. */
function stepLaunches(g: Game, dtSols: number): void {
  const s = g.state
  const y = s.yard
  if (!y || !yardBusy(y)) return
  const need = yardNeed(g)
  for (const b of s.bases) {
    if (b.launch === false) continue
    // Nothing flies through a planet-wide storm, or from an outpost that has taken shelter.
    if (crisisOvercast(g) || sheltering(g, b)) continue
    // A self-ruled outpost only sends cargo up while it is on good terms with the command.
    if (b.charter && trustOf(b) < 45) continue
    const ls = launchers(g, b)
    if (!ls.length) continue
    let flown = 0
    // What a fuel-free launcher here can carry; rockets load the rest first.
    const bulkOnly = new Set(ls.filter(l => !l.def.methaloxPerT).flatMap(l => (l.def.only ?? BULK) as (keyof Stock)[]))
    for (const l of ls) {
      let cap = l.def.tPerSol * l.staff * dtSols * projectRate(g)
      const keys = [...((l.def.only ?? BULK) as (keyof Stock)[])].sort((a, c) => Number(bulkOnly.has(a)) - Number(bulkOnly.has(c)))
      // Electronics ride along in the rockets (0.2 t each), whole units only, ahead of bulk cargo.
      if (l.def.items && cap > 0) {
        for (const [k, v] of Object.entries(need.items)) {
          const spare = Math.floor((b.items[k] ?? 0) - 2)
          b.launchCarry = (b.launchCarry ?? 0) + Math.min(cap / 0.2, v, Math.max(0, spare))
          const whole = Math.floor(b.launchCarry)
          if (whole <= 0) continue
          b.launchCarry -= whole
          b.items[k] -= whole
          y.items[k] = (y.items[k] ?? 0) + whole
          need.items[k] -= whole
          flown += whole * 0.2
          cap -= whole * 0.2
        }
      }
      for (const k of keys) {
        if (cap <= 0) break
        const spare = Math.max(0, b.stock[k] - keepTarget(g, b, k))
        let n = Math.min(cap, spare, need.stock[k] ?? 0)
        if (l.def.methaloxPerT) n = Math.min(n, Math.max(0, b.stock.methalox - keepTarget(g, b, 'methalox')) / l.def.methaloxPerT)
        if (n <= 0) continue
        b.stock[k] -= n
        if (l.def.methaloxPerT) b.stock.methalox -= n * l.def.methaloxPerT
        y.stock[k] += n
        need.stock[k] = (need.stock[k] ?? 0) - n
        cap -= n
        flown += n
      }
    }
    if (flown > 0) {
      y.lifted += flown
      shiftTrust(g, b, -flown * LAUNCH_TRUST_PER_T, y.complete ? '物資被送上軌道造船' : '物資被送上軌道造方舟')
    }
  }
}

function stepAssembly(g: Game, dtSols: number): void {
  const s = g.state
  const y = s.yard
  if (!y || !yardBusy(y)) return
  const segs = segments(g)
  // One thing at a time: a job on order waits for the part in hand, then goes before the next one
  // as soon as all it takes is there. Until then the ark goes on with what the job doesn't need.
  if (y.job && y.job.p === undefined && !segs.some(d => (y.segments[d.id] ?? -1) >= 0 && y.segments[d.id] < 1)) startJob(g)
  if (y.job?.p !== undefined) {
    if (y.crew < YARD_MIN_CREW) return
    const { what } = y.job
    y.job.p += dtSols * Math.min(1, y.crew / YARD_FULL_CREW) / yardJob(g, what).sols
    if (y.job.p < 1) return
    y.job = undefined
    finishJob(g, what)
    return
  }
  if (y.complete) return
  // Start the next segment whose prerequisites are finished and whose materials are all in the yard.
  if (!segs.some(d => (y.segments[d.id] ?? -1) >= 0 && y.segments[d.id] < 1)) {
    for (const d of segs) {
      if (y.segments[d.id] !== undefined) continue
      if (!(d.after ?? []).every(id => segmentDone(y, id))) continue
      const kept = y.job && yardJob(g, y.job.what)
      const have = (Object.entries(d.cost) as [keyof Stock, number][]).every(([k, v]) => y.stock[k] >= v + (kept?.cost[k] ?? 0) - 1e-6) &&
        Object.entries(d.items ?? {}).every(([k, v]) => (y.items[k] ?? 0) >= v + (kept?.items[k] ?? 0))
      if (!have) continue
      for (const [k, v] of Object.entries(d.cost) as [keyof Stock, number][]) y.stock[k] = Math.max(0, y.stock[k] - v)
      for (const [k, v] of Object.entries(d.items ?? {})) y.items[k] -= v
      y.segments[d.id] = 0
      g.log('info', `軌道船塢開始組裝「${d.name}」。`, { to: 'ship', who: '工程|技師', say: `船塢那邊開工了：${d.name}。` })
      break
    }
  }
  const cur = segs.find(d => (y.segments[d.id] ?? -1) >= 0 && y.segments[d.id] < 1)
  if (!cur || y.crew < YARD_MIN_CREW) return
  y.segments[cur.id] += dtSols * Math.min(1, y.crew / YARD_FULL_CREW) / cur.sols
  if (y.segments[cur.id] < 1) return
  y.segments[cur.id] = 1
  g.log('good', `第二艘方舟的「${cur.name}」組裝完成。`, { to: 'ship', who: '工程|技師', say: `「${cur.name}」完成了。第二艘方舟又多了一塊。` })
  if (segs.every(d => segmentDone(y, d.id))) {
    y.complete = true
    g.interrupted = true
    g.onEvent('ark2', y)
  }
}

export function stepYard(g: Game, dtSols: number): void {
  stepLaunches(g, dtSols)
  stepAssembly(g, dtSols)
}

// ── Departure: the next round ─────────────────────────────────────────────────

/** Who and what could board the second ark (everyone who could reach orbit). */
export function departPool(g: Game): { crew: number; colonists: number; embryos: number; robots: number } {
  const s = g.state
  const y = s.yard
  return {
    crew: (y?.crew ?? 0) + (s.ship.landed ? 0 : s.ship.crew),
    colonists: s.bases.reduce((a, b) => a + b.adults, 0),
    embryos: s.ship.embryos + s.bases.reduce((a, b) => a + b.embryos, 0),
    robots: s.ship.robots + s.bases.reduce((a, b) => a + b.robots, 0),
  }
}

export interface DepartChoice {
  crew: number; colonists: number; embryos: number; robots: number
  /** A finished research direction the next generation takes along. */
  study?: StudyId
}

/** Finished directions that hold on any world: only a next generation that was finished can carry one. */
export function studiesToTake(g: Game): StudyId[] {
  return g.state.next?.stage === 'done' ? (g.state.study?.done ?? []).filter(id => id !== 'local') : []
}

/** The AGI of the ark that leaves: the next generation, still short of experience if its trial was never finished. */
export function departAgi(g: Game, c: DepartChoice): ArkAgi {
  const study = studiesToTake(g).find(id => id === c.study)
  return { gen: agiGen(g) + 1, ...(g.state.next?.stage === 'done' ? {} : { rawUntil: RAW_SOLS }), ...(study ? { study } : {}) }
}

/**
 * The second ark leaves with the people chosen. They come from the yard, the
 * ark and the outposts (largest first); the colony goes on without them, but
 * this game ends here and the next one starts around a new star.
 */
export function boardArk(g: Game, c: DepartChoice): void {
  const s = g.state
  const y = s.yard!
  let crew = c.crew
  const fromYard = Math.min(crew, y.crew)
  y.crew -= fromYard
  crew -= fromYard
  if (!s.ship.landed) s.ship.crew -= Math.min(crew, s.ship.crew)
  const take = (n: number, get: (b: BaseState) => number, set: (b: BaseState, v: number) => void) => {
    for (const b of [...s.bases].sort((a, x) => get(x) - get(a))) {
      if (n <= 0) break
      const k = Math.min(n, get(b))
      set(b, get(b) - k)
      n -= k
    }
    return n
  }
  take(c.colonists, b => b.adults, (b, v) => { b.adults = v })
  let emb = c.embryos
  const shipEmb = Math.min(emb, s.ship.embryos)
  s.ship.embryos -= shipEmb
  emb -= shipEmb
  take(emb, b => b.embryos, (b, v) => { b.embryos = v })
  let rob = c.robots
  const shipRob = Math.min(rob, s.ship.robots)
  s.ship.robots -= shipRob
  rob -= shipRob
  take(rob, b => b.robots, (b, v) => { b.robots = v })
  g.log('good', `第二艘方舟帶著 ${c.crew + c.colonists} 人、${c.embryos} 個胚胎和 ${c.robots} 台機器人啟程。`)
}

/** The second ark's fit-out (16 slots): sleepers, an embryo bank, fab lines, cargo and lander fuel. */
export const ARK2_MODULES = ['stasis', 'stasis', 'stasis', 'embryo', 'embryo', 'printer', 'assembly', 'cargo', 'cargo', 'methalox', 'methalox', 'farm']
/** What fits aboard. */
export const ARK2_CAPS = { crew: 16, colonists: 750, embryos: 20000, robots: 150 }
/** Standard stores loaded at departure (made on the ground over the years of assembly). */
export const ARK2_STOCK = { metals: 500, polymers: 200, parts: 150, water: 300, food: 40, oxygen: 20, methalox: 2400, hydrogen: 1600 }
