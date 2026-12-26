/**
 * Outpost growth: levels, facility unlocks and the hinterland.
 *
 * An outpost grows by building and taking people in. Each level unlocks more
 * advanced facilities (with some facilities also needing others to stand
 * first) and lets the outpost work more of the land around it: neighbouring
 * regions joined by a haul road, where ice drills, mines and solar fields use
 * that region's own resources and send the output back to the outpost.
 *
 * There is no separate research tree: what an outpost can build follows from
 * how big it has grown and what it already has, so the path away from the
 * ark's supply runs through the outposts themselves.
 */
import { studied } from './research'
import type { BuildingDef, BuildCategory } from '../data/types'
import type { Game, Result } from './game'
import { WHO } from './game'
import { TILE_COLS, TILE_ROWS } from './terrain'
import { routeCost, tileKm } from './network'
import { MOOR_KM, floats } from './ocean'
import type { Annex, BaseState, BuildingState, Stock } from './state'

const ok = (msg = ''): Result => ({ ok: true, msg })
const fail = (msg: string): Result => ({ ok: false, msg })

// ── Levels ────────────────────────────────────────────────────────────────

export interface LevelDef {
  level: number
  name: string
  /** People and robots living there. */
  people: number
  /** Finished facilities (the landed core does not count). */
  buildings: number
  /** Facilities that must stand. */
  needs: string[]
  /** Hinterland regions it can work, and how far out (in regions). */
  annexes: number
  range: number
}

export const LEVELS: LevelDef[] = [
  { level: 1, name: '前哨', people: 0, buildings: 0, needs: [], annexes: 0, range: 0 },
  { level: 2, name: '聚落', people: 10, buildings: 5, needs: [], annexes: 1, range: 1 },
  { level: 3, name: '基地', people: 24, buildings: 9, needs: ['fab'], annexes: 2, range: 1 },
  { level: 4, name: '殖民鎮', people: 50, buildings: 14, needs: ['lab'], annexes: 4, range: 2 },
]

export const CATEGORIES: { id: BuildCategory; name: string; icon: string }[] = [
  { id: 'living', name: '生活', icon: 'house' },
  { id: 'energy', name: '能源', icon: 'power' },
  { id: 'extraction', name: '採集', icon: 'metal' },
  { id: 'production', name: '生產', icon: 'kit' },
  { id: 'logistics', name: '物流', icon: 'target' },
  { id: 'science', name: '科研', icon: 'research' },
]

/** Most facilities one hinterland region holds. */
export const ANNEX_SLOTS = 4
/** The road and depot at the far end, on top of the road itself. */
export const ANNEX_DEPOT: Partial<Stock> = { metals: 3, polymers: 1, parts: 1 }
const ANNEX_DEPOT_LABOR = 15

export function levelOf(b: BaseState): number {
  return b.level ?? 1
}

export function levelDef(b: BaseState): LevelDef {
  return LEVELS[Math.min(LEVELS.length, levelOf(b)) - 1]
}

export function levelPeople(g: Game, b: BaseState): number {
  return g.basePopulation(b) + b.robots
}

/** Finished facilities, the landed core excepted. */
export function levelBuildings(b: BaseState): number {
  return b.buildings.filter(x => x.done && x.def !== 'outpost').length
}

/** What the next level still needs, one line per missing requirement (empty = met; null = top level). */
export function nextLevelNeeds(g: Game, b: BaseState): { def: LevelDef; missing: string[]; progress: { label: string; have: number; need: number }[] } | null {
  const next = LEVELS[levelOf(b)]
  if (!next) return null
  const people = levelPeople(g, b), built = levelBuildings(b)
  const progress = [
    { label: '人員與機器人', have: people, need: next.people },
    { label: '完工設施', have: built, need: next.buildings },
  ]
  const missing: string[] = []
  if (people < next.people) missing.push(`人員與機器人 ${people} / ${next.people}`)
  if (built < next.buildings) missing.push(`完工設施 ${built} / ${next.buildings}`)
  for (const id of next.needs) if (!g.hasBuilding(b, id)) missing.push(`需要${g.buildingDef(id).name}`)
  return { def: next, missing, progress }
}

/** Facilities this level is the first to allow. */
export function unlockedAt(g: Game, level: number): BuildingDef[] {
  return g.buildableDefs().filter(d => (d.minLevel ?? 1) === level)
}

/** Raise outposts that have grown into the next level (levels never drop). */
export function stepLevels(g: Game): void {
  for (const b of g.state.bases) {
    for (;;) {
      const n = nextLevelNeeds(g, b)
      if (!n || n.missing.length) break
      b.level = n.def.level
      const opens = unlockedAt(g, n.def.level).map(d => d.name)
      const land = n.def.annexes > levelDef({ ...b, level: n.def.level - 1 }).annexes ? `腹地可以擴展到 ${n.def.annexes} 個鄰近區域` : ''
      const what = [opens.length ? `可以建造${opens.join('、')}` : '', land].filter(Boolean).join('，')
      g.log('good', `「${b.name}」升格為${n.def.name}（等級 ${n.def.level}）${what ? `：${what}` : ''}。`, {
        to: `b:${b.id}`,
        say: `我們升格成${n.def.name}了！${what ? `${what}。` : ''}`,
      })
      g.onEvent('levelUp', { base: b, level: n.def.level })
    }
  }
}

/** Why a facility is still locked at this outpost ('' = unlocked). */
export function lockReason(g: Game, b: BaseState, def: BuildingDef): string {
  const need = def.minLevel ?? 1
  const parts: string[] = []
  if (levelOf(b) < need) parts.push(`哨站等級 ${need}「${LEVELS[need - 1].name}」`)
  const missing = (def.requires ?? []).filter(id => !g.hasBuilding(b, id)).map(id => g.buildingDef(id).name)
  if (missing.length) parts.push(missing.join('、'))
  return parts.length ? `需先達到：${parts.join('，並建好')}` : ''
}

// ── Hinterland ────────────────────────────────────────────────────────────

const DIRS = ['北', '東北', '東', '東南', '南', '西南', '西', '西北']

/** Column offset with the longitude wrap, −36…35. */
function dCol(a: number, b: number): number {
  let d = (b - a) % TILE_COLS
  if (d < -TILE_COLS / 2) d += TILE_COLS
  if (d >= TILE_COLS / 2) d -= TILE_COLS
  return d
}

/** Regions away, counting diagonal steps as one. */
export function regionSteps(c1: number, r1: number, c2: number, r2: number): number {
  return Math.max(Math.abs(dCol(c1, c2)), Math.abs(r2 - r1))
}

/** Where a hinterland region lies from its outpost, e.g. 「東北腹地」. */
export function annexName(b: BaseState, a: Pick<Annex, 'col' | 'row'>): string {
  const dc = dCol(b.col, a.col), dr = a.row - b.row
  const ang = Math.atan2(dc, -dr)
  const i = ((Math.round(ang / (Math.PI / 4)) % 8) + 8) % 8
  return `${regionSteps(b.col, b.row, a.col, a.row) > 1 ? '遠' : ''}${DIRS[i]}腹地`
}

export function annexTitle(b: BaseState, a: Pick<Annex, 'col' | 'row'>): string {
  return `「${b.name}」${annexName(b, a)}`
}

/** The outpost and hinterland region working this region, if any. */
export function annexAt(g: Game, col: number, row: number): { base: BaseState; annex: Annex } | undefined {
  for (const base of g.state.bases) {
    const annex = base.annexes?.find(a => a.col === col && a.row === row)
    if (annex) return { base, annex }
  }
  return undefined
}

export function findAnnex(b: BaseState, id: number | undefined): Annex | undefined {
  return id === undefined ? undefined : b.annexes?.find(a => a.id === id)
}

/** Where a facility stands: the outpost's own region, or its hinterland region. */
export function buildingSite(b: BaseState, x: BuildingState): { col: number; row: number; annex?: Annex } {
  const a = findAnnex(b, x.annex)
  return a ? { col: a.col, row: a.row, annex: a } : { col: b.col, row: b.row }
}

export function annexBuildings(b: BaseState, a: Annex): BuildingState[] {
  return b.buildings.filter(x => x.annex === a.id)
}

export function annexPlan(g: Game, b: BaseState, col: number, row: number): { km: number; cost: Partial<Stock>; labor: number } {
  const km = tileKm(g, b.col, b.row, col, row)
  const road = routeCost(km, floats(g))
  const cost: Partial<Stock> = { ...road.cost }
  for (const k of Object.keys(ANNEX_DEPOT) as (keyof Stock)[]) cost[k] = Math.round(((cost[k] ?? 0) + (ANNEX_DEPOT[k] ?? 0)) * 10) / 10
  return { km, cost, labor: Math.round(road.labor + ANNEX_DEPOT_LABOR) }
}

/** How many regions out this outpost's haul roads reach (some worlds reach further: long roads across open ground). */
export function annexRange(g: Game, b: BaseState): number {
  const r = levelDef(b).range
  return r > 0 ? r + (g.planet.annexRangeBonus ?? 0) : 0
}

/** Why this outpost can't take a region into its hinterland ('' = it can). */
export function canAnnex(g: Game, b: BaseState, col: number, row: number): string {
  const lv = levelDef(b)
  if (lv.annexes < 1) return `升格為${LEVELS[1].name}後才能擴展腹地`
  const steps = regionSteps(b.col, b.row, col, row)
  if (steps === 0) return '這是哨站本身所在的區域'
  const range = annexRange(g, b)
  if (steps > range) return `超出腹地範圍（目前 ${range} 個區域內）`
  if ((b.annexes?.length ?? 0) >= lv.annexes) return `${lv.name}最多經營 ${lv.annexes} 個腹地區域`
  if (g.baseAt(col, row)) return '那裡已經有哨站'
  const taken = annexAt(g, col, row)
  if (taken) return `已經是${annexTitle(taken.base, taken.annex)}`
  if (floats(g)) {
    if (b.sea?.move || b.sea?.adrift) return '哨站還沒有定位，先停穩再擴展腹地'
    const deep = g.tileView(col, row).shallowKm
    if (deep === undefined) return '那片海還沒有測過深度'
    if (deep > MOOR_KM) return `海太深（最淺約 ${deep.toFixed(1)} km），沒有地方繫泊`
  }
  const { cost } = annexPlan(g, b, col, row)
  for (const k of Object.keys(cost) as (keyof Stock)[]) if (b.stock[k] < (cost[k] ?? 0) - 1e-9) return `基地${g.stockName(k)}不足`
  return ''
}

/** Regions within reach that could join the hinterland, nearest first. */
export function annexCandidates(g: Game, b: BaseState): { col: number; row: number; km: number; why: string }[] {
  const range = Math.max(1, annexRange(g, b))
  const out: { col: number; row: number; km: number; why: string }[] = []
  for (let dr = -range; dr <= range; dr++) {
    const row = b.row + dr
    if (row < 0 || row >= TILE_ROWS) continue
    for (let dc = -range; dc <= range; dc++) {
      if (!dc && !dr) continue
      const col = (b.col + dc + TILE_COLS) % TILE_COLS
      if (g.baseAt(col, row) || annexAt(g, col, row)) continue
      out.push({ col, row, km: tileKm(g, b.col, b.row, col, row), why: canAnnex(g, b, col, row) })
    }
  }
  return out.sort((p, q) => p.km - q.km)
}

/** Start the haul road and depot that bring a neighbouring region into the hinterland. */
export function startAnnex(g: Game, baseId: number, col: number, row: number): Result {
  const b = g.state.bases.find(x => x.id === baseId)
  if (!b) return fail('找不到基地。')
  const why = canAnnex(g, b, col, row)
  if (why) return fail(why)
  const { km, cost, labor } = annexPlan(g, b, col, row)
  for (const k of Object.keys(cost) as (keyof Stock)[]) b.stock[k] -= cost[k] ?? 0
  const a: Annex = { id: g.state.nextId++, col, row, km: Math.round(km), labor, progress: 0, done: false }
  ;(b.annexes ??= []).push(a)
  g.log('info', `「${b.name}」開始修築通往${annexName(b, a)}的運輸道路與集散站（${Math.round(km)} km）。`, {
    to: `b:${b.id}`, who: WHO.build, say: `往${annexName(b, a)}的運輸道路開工了，${Math.round(km)} km，修好後就能在那裡蓋採集設施。`,
  })
  return ok()
}

/** Give up a hinterland region: its facilities are dismantled, half the unspent road materials come back. */
export function abandonAnnex(g: Game, baseId: number, annexId: number): Result {
  const b = g.state.bases.find(x => x.id === baseId)
  const a = findAnnex(b ?? ({} as BaseState), annexId)
  if (!b || !a) return fail('找不到這個腹地。')
  if (!a.done) {
    const { cost } = annexPlan(g, b, a.col, a.row)
    for (const k of Object.keys(cost) as (keyof Stock)[]) b.stock[k] += (cost[k] ?? 0) * (1 - a.progress) * 0.5
  }
  b.buildings = b.buildings.filter(x => x.annex !== a.id)
  b.annexes = b.annexes!.filter(x => x !== a)
  g.log('info', `「${b.name}」放棄了${annexName(b, a)}。`, { to: `b:${b.id}`, say: `${annexName(b, a)}撤收了，設備拆回來。` })
  return ok()
}

export function annexSites(b: BaseState): Annex[] {
  return (b.annexes ?? []).filter(a => !a.done)
}

export function addAnnexLabor(g: Game, b: BaseState, a: Annex, workerSols: number): void {
  if (a.done) return
  if (a.progress === 0 && workerSols > 0) g.say(`b:${b.id}`, `施工隊出發去修往${annexName(b, a)}的道路了。`, { who: WHO.build })
  a.progress = Math.min(1, a.progress + workerSols / Math.max(1, a.labor))
  if (a.progress >= 0.9999) {
    a.progress = 1
    a.done = true
    g.log('good', `${annexTitle(b, a)}的運輸道路與集散站完工，可以在那裡建造採集設施了。`, {
      to: `b:${b.id}`, who: WHO.build, say: `${annexName(b, a)}的道路和集散站完工！冰層開採機、礦場、太陽能陣列都能蓋過去了。`,
    })
    g.onEvent('annexDone', { base: b, annex: a })
  }
}

/** Share of hinterland output lost on the way back (rover time, spills, the pipeline's own use). */
export function haulLoss(g: Game, b: BaseState): number {
  return b.buildings.some(x => x.done && g.buildingDef(x.def).logistics) ? 0.05 : 0.15
}

/** Storms over a hinterland region (or the road to it) stop the hauling. */
export function stepAnnexes(g: Game): void {
  for (const b of g.state.bases) {
    for (const a of b.annexes ?? []) {
      const was = !!a.cut
      if (floats(g)) {
        // Rigs out there are moored; their outpost may not be.
        a.km = Math.round(tileKm(g, b.col, b.row, a.col, a.row))
        const far = regionSteps(b.col, b.row, a.col, a.row) > annexRange(g, b)
        if (far !== !!a.far && a.done) g.log(far ? 'warn' : 'info', far ? `「${b.name}」離${g.tileName(a.col, a.row)}的腹地太遠，那裡的設備停機等候。` : `「${b.name}」回到${g.tileName(a.col, a.row)}的腹地附近，設備重新開機。`, { to: `b:${b.id}`, who: WHO.cargo })
        a.far = far || undefined
        if (far) { a.cut = true; continue }
      }
      a.cut = a.done && (g.tileInStorm(a.col, a.row) || g.tileInStorm(Math.round(b.col + dCol(b.col, a.col) / 2 + TILE_COLS) % TILE_COLS, Math.round((b.row + a.row) / 2)))
      if (a.cut !== was) {
        g.log(a.cut ? 'warn' : 'info', a.cut ? `沙塵暴籠罩${annexTitle(b, a)}，車隊停駛，那裡的採集暫停。` : `${annexTitle(b, a)}恢復運作。`, {
          to: `b:${b.id}`, say: a.cut ? `沙塵暴蓋住了${annexName(b, a)}，車隊停駛，那邊的設備先停機。` : `${annexName(b, a)}的沙塵散了，車隊恢復運輸。`, merge: `annexcut:${a.id}`,
        })
      }
    }
  }
}

// ── Ground workshops: robots and electronics without the ark ───────────────

export const ROBOT_COST: Partial<Stock> = { metals: 0.8, polymers: 0.2, parts: 0.5 }

/**
 * Advance the outpost's workshops by one step. `output` is each workshop's
 * running fraction (staffing × power) summed over its copies.
 */
export function stepWorkshops(g: Game, b: BaseState, output: Map<string, number>, dtSols: number): void {
  if (dtSols <= 0) return
  b.works ??= {}
  b.worksWarned ??= {}
  for (const [id, f] of output) {
    const d = g.buildingDef(id)
    if (d.makesItems) {
      for (const [item, perSol] of Object.entries(d.makesItems)) {
        const key = `item:${item}`
        b.works[key] = (b.works[key] ?? 0) + perSol * f * (id === 'cleanroom' && studied(g, 'fab') ? 1.4 : 1) * dtSols
        if (b.works[key] >= 1) {
          const n = Math.floor(b.works[key])
          b.works[key] -= n
          b.items[item] = (b.items[item] ?? 0) + n
          g.say(`b:${b.id}`, `${d.name}產出 ${n} 個${g.itemName(item)}。`, { who: WHO.build, merge: `works:${b.id}:${item}` })
        }
      }
    }
    if (d.robotSols) {
      const key = 'robot'
      const prog = (b.works[key] ?? 0) + f * dtSols / d.robotSols
      if (prog < 1) { b.works[key] = prog; continue }
      const shortStock = (Object.keys(ROBOT_COST) as (keyof Stock)[]).find(k => b.stock[k] < (ROBOT_COST[k] ?? 0))
      const shortChip = (b.items.electronics ?? 0) < 1
      if (shortStock || shortChip) {
        b.works[key] = 1
        if (!b.worksWarned[key]) {
          b.worksWarned[key] = true
          const what = shortChip ? g.itemName('electronics') : g.stockName(shortStock!)
          g.log('warn', `「${b.name}」的${d.name}缺${what}，組裝暫停。`, { to: `b:${b.id}`, who: WHO.build, say: `機器人組裝線停了，缺${what}${shortChip ? '，要請方舟運下來，或者等我們自己的無塵電子廠' : ''}。` })
        }
        continue
      }
      b.works[key] = prog - 1
      b.worksWarned[key] = false
      for (const k of Object.keys(ROBOT_COST) as (keyof Stock)[]) b.stock[k] -= ROBOT_COST[k] ?? 0
      b.items.electronics -= 1
      b.robots += 1
      g.log('good', `「${b.name}」的${d.name}組裝出一台工作機器人（現有 ${b.robots} 台）。`, { to: `b:${b.id}`, who: WHO.build, say: `新的機器人下線了，現在有 ${b.robots} 台。`, merge: `robot:${b.id}` })
    }
  }
}

/** The outpost's research output per sol from its labs. */
export function baseResearch(g: Game, b: BaseState): number {
  let r = 0
  for (const x of b.buildings) {
    if (!x.done || x.broken) continue
    const d = g.buildingDef(x.def)
    if (d.research) r += d.research * b.rates.staffRatio
  }
  return r
}

