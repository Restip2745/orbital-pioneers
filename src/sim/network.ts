/**
 * The outpost network: what each site is good at, ground routes between
 * outposts, overland convoys (migrants and pioneer teams) and lander airlifts.
 *
 * One outpost on its own leans on the ship; a network of specialised outposts
 * that trade over the ground can stand on its own.
 */
import { weatherAt } from './weather'
import { setupSols } from './setup'
import type { Game, Result } from './game'
import { PERSON, WHO } from './game'
import { Terrain, TILE_COLS, TILE_ROWS, type TileTruth } from './terrain'
import { DEG, angularDistance, dirFromLatLon, latLonFromDir } from './geo'
import { STOCK_KEYS, emptyStock, type BaseState, type Convoy, type Route, type Stock } from './state'
import { lifeKeepSols, roadWeight } from './budget'
import { MOOR_KM, floats, seaPos } from './ocean'
import { regimeOf, tradeTerms } from './regime'

const ok = (msg = ''): Result => ({ ok: true, msg })
const fail = (msg: string): Result => ({ ok: false, msg })

// ── Site specialities ─────────────────────────────────────────────────────

export type SpecialtyId = 'mining' | 'ice' | 'highland' | 'solar' | 'general' | 'vent' | 'stain' | 'coast' | 'river' | 'dunes' | 'dawn' | 'dusk' | 'windgap' | 'ridge' | 'coldtrap' | 'mare' | 'warmsea' | 'ventfield' | 'calm' | 'windsea'

export interface Specialty {
  id: SpecialtyId
  name: string
  icon: string
  desc: string
  /** Output multipliers by building id. */
  bonus: Record<string, number>
}

export const SPECIALTIES: Record<SpecialtyId, Specialty> = {
  mining: {
    id: 'mining', name: '礦區', icon: 'metal',
    desc: '金屬礦豐富：礦場產量 ×1.6、製造廠 ×1.25。缺水的礦區要靠鄰近水源地供水。',
    bonus: { mine: 1.6, fab: 1.25 },
  },
  ice: {
    id: 'ice', name: '水源地', icon: 'ice',
    desc: '地下冰淺而厚：冰層開採 ×1.6、Sabatier 燃料廠 ×1.25、化工廠 ×1.15。可以供水給整個網路。',
    bonus: { icemine: 1.6, sabatier: 1.25, chem: 1.15 },
  },
  highland: {
    id: 'highland', name: '通訊高地', icon: 'orbit',
    desc: '地勢高、視野遠：地面能提早看到 15° 外的沙塵暴，以路線相連的哨站協調更好（建造人力 +10%）。',
    bonus: {},
  },
  solar: {
    id: 'solar', name: '日照平原', icon: 'sun',
    desc: '低緯度平地，日照充足：太陽能 ×1.35、溫室 ×1.25。適合當網路的糧倉。',
    bonus: { solar: 1.35, greenhouse: 1.25 },
  },
  // Ice-shell worlds.
  vent: {
    id: 'vent', name: '暖區', icon: 'power',
    desc: '冰殼薄、底下的海洋近：溫差熱機 ×1.3、熔冰鑽探 ×1.5。冰震和冰羽也比較多。適合當網路的電廠。',
    bonus: { thermal: 1.3, borehole: 1.5 },
  },
  stain: {
    id: 'stain', name: '鹽斑帶', icon: 'polymers',
    desc: '裂紋兩側的紅褐色鹽斑富含有機物和 CO₂ 霜：化工廠 ×1.5。冰殼世界少數能自產聚合物的地方。',
    bonus: { chem: 1.5 },
  },
  // Methane-sea worlds.
  coast: {
    id: 'coast', name: '海岸', icon: 'fuel',
    desc: '甲烷海就在旁邊：甲烷燃料廠 ×1.25、甲烷水力站 ×1.2，海面可以納入腹地蓋浮動平台。適合當網路的燃料站。',
    bonus: { sabatier: 1.25, hydro: 1.2 },
  },
  river: {
    id: 'river', name: '河谷', icon: 'power',
    desc: '甲烷雨的逕流在這裡匯集：甲烷水力站 ×1.35。暴雨時發電更多，但洪水也常來。適合當網路的電廠。',
    bonus: { hydro: 1.35 },
  },
  dunes: {
    id: 'dunes', name: '沙丘帶', icon: 'polymers',
    desc: '暗色的有機砂堆成長條沙丘：化工廠 ×1.4。冰岩埋在砂下，採水比較吃力，地面也比較軟。',
    bonus: { chem: 1.4 },
  },
  // Tidally locked worlds.
  dawn: {
    id: 'dawn', name: '向陽緣', icon: 'sun',
    desc: '晨昏帶靠日面的一側，恆星低掛在地平線上不會落下：太陽能 ×1.3、溫室 ×1.2。地下冰少，水要靠夜側的哨站送來。適合當網路的電廠。',
    bonus: { solar: 1.3, greenhouse: 1.2 },
  },
  dusk: {
    id: 'dusk', name: '背陽緣', icon: 'ice',
    desc: '晨昏帶靠夜面的一側，夜面冰川的邊緣就在眼前：冰層開採 ×1.5、燃料廠 ×1.2。恆星在地平線下，電要靠風力、核能或輸電線。適合當網路的水源地。',
    bonus: { icemine: 1.5, sabatier: 1.2 },
  },
  windgap: {
    id: 'windgap', name: '風口', icon: 'power',
    desc: '夜面的冷空氣從這裡的山口灌向日面，風從不停：風力機 ×1.35。暴風來時也最猛。',
    bonus: { wind: 1.35 },
  },
  // Moon-like worlds.
  ridge: {
    id: 'ridge', name: '永晝脊', icon: 'sun',
    desc: '極區的高脊，太陽貼著地平線繞圈，大半時間都照得到：太陽能 ×1.15、溫室 ×1.1，夜也最短。適合當網路的電廠。',
    bonus: { solar: 1.15, greenhouse: 1.1 },
  },
  coldtrap: {
    id: 'coldtrap', name: '冷阱', icon: 'ice',
    desc: '終年不見陽光的坑底，幾十億年來凍住了水、碳和氮：採冰 ×1.4、化工廠 ×1.3、燃料廠 ×1.2。適合當網路的水源地。',
    bonus: { icemine: 1.4, chem: 1.3, sabatier: 1.2 },
  },
  mare: {
    id: 'mare', name: '玄武岩平原', icon: 'metals',
    desc: '遠古熔岩鋪成的暗色平原，平坦、堅硬，鐵和鈦都多：礦場 ×1.35、質量投射器 ×1.2。底下可能有熔岩管，但沒有水。',
    bonus: { mine: 1.35, massdriver: 1.2 },
  },
  // Ocean worlds.
  warmsea: {
    id: 'warmsea', name: '暖池', icon: 'power',
    desc: '海面最暖的水域，和深層冷水的溫差最大：溫差電廠 ×1.2、沉鐵廠 ×1.25、藻類養殖 ×1.2。氣旋也常從這裡生成。適合當網路的電廠。',
    bonus: { otec: 1.2, ironworks: 1.25, algae: 1.2 },
  },
  ventfield: {
    id: 'ventfield', name: '熱泉脊', icon: 'metal',
    desc: '火山脊或海山離海面不到 3 公里，熱泉堆出成片的硫化礦：熱泉採礦平台 ×1.35、製造廠 ×1.25。可以錨定，不會漂走。適合當網路的礦區。',
    bonus: { mine: 1.35, fab: 1.25 },
  },
  calm: {
    id: 'calm', name: '靜水區', icon: 'shield',
    desc: '海流很慢，定位幾乎不用電，平台也穩：溫室 ×1.2、化工廠 ×1.2、海水煉鎂廠 ×1.15。適合住人和蓋工廠。',
    bonus: { greenhouse: 1.2, chem: 1.2, magworks: 1.15 },
  },
  windsea: {
    id: 'windsea', name: '西風帶', icon: 'power',
    desc: '終年吹著強風的高緯海域，浪也大：浮式風力機 ×1.5。海水太冷，溫差電廠在這裡沒有用。',
    bonus: { wind: 1.5 },
  },
  general: {
    id: 'general', name: '綜合', icon: 'house',
    desc: '沒有特別突出的資源，各種設施都能蓋，但沒有加成。',
    bonus: {},
  },
}

/** What a site is good at, from its ground truth (or the orbital estimate). */
export function specialtyFor(t: Pick<TileTruth, 'metal' | 'ice' | 'iceDepthM' | 'elevationKm' | 'slopeDeg' | 'shellKm' | 'carbon' | 'shore' | 'flow' | 'dunes' | 'sun' | 'wind' | 'habitable' | 'lit' | 'trap' | 'mare' | 'heat' | 'shallowKm' | 'vent' | 'curMs' | 'waveM'>, lat: number): Specialty {
  if (t.shallowKm !== undefined) {
    // Ocean world: what lies in reach below, how warm the surface is and how still the water.
    const cands: [SpecialtyId, number][] = [
      ['ventfield', t.shallowKm <= MOOR_KM ? (t.vent ?? 0) / 0.5 : 0],
      ['warmsea', (t.heat ?? 0) / 0.62],
      ['calm', 0.1 / Math.max(0.02, t.curMs ?? 1)],
      ['windsea', (t.heat ?? 0) < 0.1 ? (t.waveM ?? 0) / 3 : 0],
    ]
    cands.sort((a, b) => b[1] - a[1])
    return cands[0][1] >= 1 ? SPECIALTIES[cands[0][0]] : SPECIALTIES.general
  }
  if (t.lit !== undefined) {
    // Moon-like world: light and ice at the poles, metal on the plains.
    const cands: [SpecialtyId, number][] = [
      ['ridge', t.lit / 0.78],
      ['coldtrap', t.ice * Math.min(1, 8 / Math.max(1, t.iceDepthM)) / 0.42],
      ['mare', (t.mare ?? 0) / 0.6],
      ['mining', t.metal / 0.6],
      ['highland', t.elevationKm / 2.2],
    ]
    cands.sort((a, b) => b[1] - a[1])
    return cands[0][1] >= 1 ? SPECIALTIES[cands[0][0]] : SPECIALTIES.general
  }
  if (t.sun !== undefined) {
    // Tidally locked world: which side of the terminator a site leans to matters most.
    const iceScore = t.ice * Math.min(1, 8 / Math.max(1, t.iceDepthM ?? 20))
    // Out on the day or night side nobody lives: only the ore sets a region apart.
    if (!t.habitable) return t.metal >= 0.6 ? SPECIALTIES.mining : SPECIALTIES.general
    const cands: [SpecialtyId, number][] = [
      ['mining', t.metal / 0.6],
      ['windgap', (t.wind ?? 0) / 0.85],
      ['dawn', t.sun / 0.13],
      ['dusk', -t.sun / 0.13 * Math.min(1, iceScore / 0.3)],
      ['highland', t.elevationKm / 2.4],
    ]
    cands.sort((a, b) => b[1] - a[1])
    if (cands[0][1] >= 1) return SPECIALTIES[cands[0][0]]
    return SPECIALTIES.general
  }
  if (t.flow !== undefined) {
    // Methane-sea world: no sun to farm, fuel everywhere; coasts, rivers, sand, ore and bare ice set sites apart.
    const cands: [SpecialtyId, number][] = [
      ['mining', t.metal / 0.35],
      ['river', t.flow / 0.6],
      ['coast', t.shore ? 1.05 : 0],
      ['dunes', (t.dunes ?? 0) / 0.45],
      ['ice', t.ice * Math.min(1, 3 / Math.max(0.5, t.iceDepthM)) / 0.5],
    ]
    cands.sort((a, b) => b[1] - a[1])
    if (cands[0][1] >= 1) return SPECIALTIES[cands[0][0]]
    return SPECIALTIES.general
  }
  if (t.shellKm !== undefined) {
    // Ice-shell world: water is everywhere, so what sets a site apart is metal, carbon and warmth.
    const cands: [SpecialtyId, number][] = [
      ['mining', t.metal / 0.4],
      ['vent', Math.max(0, 14 - t.shellKm) / 10 / 0.4],
      ['stain', (t.carbon ?? 0) / 0.45],
      ['highland', t.elevationKm / 0.8],
    ]
    cands.sort((a, b) => b[1] - a[1])
    if (cands[0][1] >= 1) return SPECIALTIES[cands[0][0]]
    if (Math.abs(lat) <= 25 * DEG && t.slopeDeg <= 5) return SPECIALTIES.solar
    return SPECIALTIES.general
  }
  const iceScore = t.ice * Math.min(1, 8 / Math.max(1, t.iceDepthM ?? 20))
  const cands: [SpecialtyId, number][] = [
    ['mining', t.metal / 0.55],
    ['ice', iceScore / 0.25],
    ['highland', t.elevationKm / 2.2],
  ]
  cands.sort((a, b) => b[1] - a[1])
  if (cands[0][1] >= 1) return SPECIALTIES[cands[0][0]]
  if (Math.abs(lat) <= 25 * DEG && t.slopeDeg <= 5) return SPECIALTIES.solar
  return SPECIALTIES.general
}

export function baseSpecialty(g: Game, b: BaseState): Specialty {
  return specialtyFor(g.tile(b.col, b.row), Terrain.center(b.col, b.row).lat)
}

/** The player's view of a tile's speciality: true if surveyed, a guess from orbit otherwise. */
export function tileSpecialty(g: Game, col: number, row: number): { sp: Specialty; sure: boolean } | undefined {
  const v = g.tileView(col, row)
  if (v.metal === undefined || v.ice === undefined || v.elevationKm === undefined || v.slopeDeg === undefined) return undefined
  return { sp: specialtyFor({ heat: v.heat, shallowKm: v.shallowKm, vent: v.vent, curMs: v.curMs, waveM: v.waveM, metal: v.metal, ice: v.ice, iceDepthM: v.iceDepthM ?? 12, elevationKm: v.elevationKm, slopeDeg: v.slopeDeg, shellKm: v.shellKm, carbon: v.carbon, shore: v.shore, flow: v.flow, dunes: v.dunes, sun: v.sun, wind: v.wind, habitable: v.habitable, lit: v.lit, trap: v.trap, mare: v.mare }, v.lat), sure: v.surveyed }
}

/** Output multiplier a base's speciality gives a building. */
export function specialtyMul(g: Game, b: BaseState, defId: string): number {
  return baseSpecialty(g, b).bonus[defId] ?? 1
}

// ── Geometry ──────────────────────────────────────────────────────────────

export function tileKm(g: Game, c1: number, r1: number, c2: number, r2: number): number {
  const a = Terrain.center(c1, r1), b = Terrain.center(c2, r2)
  return angularDistance(a.lat, a.lon, b.lat, b.lon) * g.planet.radiusKm
}

/** A point along the great circle between two tiles (k = 0…1), as lat/lon. */
export function along(c1: number, r1: number, c2: number, r2: number, k: number): { lat: number; lon: number } {
  const a = Terrain.center(c1, r1), b = Terrain.center(c2, r2)
  const p = dirFromLatLon(a.lat, a.lon), q = dirFromLatLon(b.lat, b.lon)
  const dot = Math.max(-1, Math.min(1, p[0] * q[0] + p[1] * q[1] + p[2] * q[2]))
  const w = Math.acos(dot)
  if (w < 1e-6) return a
  const s1 = Math.sin((1 - k) * w) / Math.sin(w), s2 = Math.sin(k * w) / Math.sin(w)
  return latLonFromDir(p[0] * s1 + q[0] * s2, p[1] * s1 + q[1] * s2, p[2] * s1 + q[2] * s2)
}

function stormAt(g: Game, lat: number, lon: number): boolean {
  return g.state.storms.some(st => angularDistance(lat, lon, st.lat, st.lon) < st.radius)
}

// ── Ground routes ─────────────────────────────────────────────────────────

export const ROUTE = {
  /** Longest route the tier-1 rovers can keep up, km. */
  maxKm: 1500,
  /** Cost per 100 km. */
  per100: { metals: 1.2, polymers: 0.2, parts: 0.3 } as Partial<Stock>,
  /** Worker-sols per 100 km. */
  laborPer100: 25,
  /** Cargo a route's rover convoys move each sol, tonnes (both directions together). */
  capacityT: 3,
  /** Convoy speed on a finished route, km/sol. */
  speedKm: 300,
}

/** Pioneer teams and migrants without a road crawl across open ground. */
export const OVERLAND = { maxKm: 1200, speedKm: 150, kit: { metals: 8, polymers: 6, parts: 4 } as Partial<Stock> }

export function routeCost(km: number, sea = false): { cost: Partial<Stock>; labor: number } {
  // The sea is a road already: a boat, a chart and a course.
  if (sea) return { cost: {}, labor: 0 }
  const f = km / 100
  const cost: Partial<Stock> = {}
  for (const [k, v] of Object.entries(ROUTE.per100)) cost[k as keyof Stock] = Math.round((v ?? 0) * f * 10) / 10
  return { cost, labor: Math.round(ROUTE.laborPer100 * f) }
}

export function routeBetween(g: Game, a: number, b: number): Route | undefined {
  return (g.state.routes ?? []).find(r => (r.a === a && r.b === b) || (r.a === b && r.b === a))
}

export function routesOf(g: Game, baseId: number): Route[] {
  return (g.state.routes ?? []).filter(r => r.a === baseId || r.b === baseId)
}

/** Why a route can't be built, or ''. */
export function canBuildRoute(g: Game, fromId: number, toId: number): string {
  const s = g.state
  const a = s.bases.find(b => b.id === fromId), b = s.bases.find(x => x.id === toId)
  if (!a || !b || a === b) return '找不到基地。'
  if (routeBetween(g, fromId, toId)) return '這兩座基地之間已經有路線了。'
  const km = tileKm(g, a.col, a.row, b.col, b.row)
  if (km > ROUTE.maxKm) return `距離 ${Math.round(km)} km，超過車隊路線上限 ${ROUTE.maxKm} km。`
  const { cost } = routeCost(km, floats(g))
  for (const k of Object.keys(cost) as (keyof Stock)[]) if (a.stock[k] < (cost[k] ?? 0)) return `「${a.name}」的建材不足（需要 ${fmtBag(cost)}）。`
  return ''
}

export function buildRoute(g: Game, fromId: number, toId: number): Result {
  const why = canBuildRoute(g, fromId, toId)
  if (why) return fail(why)
  const s = g.state
  const a = s.bases.find(b => b.id === fromId)!, b = s.bases.find(x => x.id === toId)!
  const km = tileKm(g, a.col, a.row, b.col, b.row)
  const { cost, labor } = routeCost(km, floats(g))
  for (const k of Object.keys(cost) as (keyof Stock)[]) a.stock[k] -= cost[k] ?? 0
  s.routes ??= []
  if (floats(g)) {
    s.routes.push({ id: s.nextId++, a: a.id, b: b.id, km, labor: 0, progress: 1, done: true, auto: true })
    g.log('good', `「${a.name}」與「${b.name}」開通海上航線（${Math.round(km)} km），船隊開始自動調度物資。`, { to: [`b:${a.id}`, `b:${b.id}`], who: WHO.cargo, say: `往「${b.name}」的航線開了，${Math.round(km)} km，工作艇隨時可以出發。` })
    return ok()
  }
  s.routes.push({ id: s.nextId++, a: a.id, b: b.id, km, labor, progress: 0, done: false, auto: true })
  g.log('info', `「${a.name}」開始修建通往「${b.name}」的車隊路線（${Math.round(km)} km，兩端同時施工）。`, { to: [`b:${a.id}`, `b:${b.id}`], who: WHO.build, say: `通往「${a.name}」與「${b.name}」之間的車隊路線開工了，全長 ${Math.round(km)} km，兩端同時施工。` })
  return ok()
}

/** Is a route blocked by a storm anywhere along it? */
export function routeCut(g: Game, r: Route): boolean {
  const s = g.state
  const a = s.bases.find(b => b.id === r.a), b = s.bases.find(x => x.id === r.b)
  if (!a || !b) return true
  if (r.far) return true
  for (let i = 0; i <= 6; i++) {
    const p = along(a.col, a.row, b.col, b.row, i / 6)
    if (stormAt(g, p.lat, p.lon)) return true
  }
  return false
}

/** Bases joined to this one by working routes (directly). */
export function linkedBases(g: Game, b: BaseState): BaseState[] {
  return routesOf(g, b.id).filter(r => r.done).map(r => g.state.bases.find(x => x.id === (r.a === b.id ? r.b : r.a))).filter((x): x is BaseState => !!x)
}

/** Labour multiplier from the network (a linked comms highland coordinates the work). */
export function networkLaborMul(g: Game, b: BaseState): number {
  if (baseSpecialty(g, b).id === 'highland') return 1.1
  return linkedBases(g, b).some(x => baseSpecialty(g, x).id === 'highland') ? 1.1 : 1
}

/** Stock a base wants to keep on hand before it gives any away, tonnes. */
export function keepTarget(g: Game, b: BaseState, k: keyof Stock): number {
  const use = Math.max(0, -b.rates.net[k])
  let plan = 0
  for (const id of b.plan ?? []) plan += g.buildingCost(g.buildingDef(id))[k] ?? 0
  const floor = { metals: 8, polymers: 4, parts: 3, water: 3, food: 1, oxygen: 1, methalox: 0 }[k]
  const life = k === 'food' || k === 'water' || k === 'oxygen'
  // Outposts that pay their people hold on to more, unless they agreed to go on supporting the others.
  const keep = b.levy ? 1 : regimeOf(b).keep
  return Math.max(floor, use * (life ? lifeKeepSols(g) : 20)) * keep + plan
}

/** Construction sites on routes for this base's crews (a route takes one crew at each end). */
export function routeSites(g: Game, b: BaseState): Route[] {
  return routesOf(g, b.id).filter(r => !r.done)
}

export function addRouteLabor(g: Game, r: Route, workerSols: number): void {
  if (r.done) return
  r.progress = Math.min(1, r.progress + workerSols / Math.max(1, r.labor))
  if (r.progress >= 0.9999) {
    r.progress = 1
    r.done = true
    const s = g.state
    const a = s.bases.find(b => b.id === r.a), b = s.bases.find(x => x.id === r.b)
    g.log('good', `「${a?.name}」與「${b?.name}」之間的車隊路線通車！物資會自動調度，人員可以經路線遷移。`, { to: [`b:${r.a}`, `b:${r.b}`], who: WHO.build, say: `「${a?.name}」—「${b?.name}」路線通車了！之後物資會自動調度，人員也能走這條路遷移。` })
  }
}

/** Logistics multiplier of a base (a depot doubles what its routes carry). */
export function logisticsMul(g: Game, b: BaseState): number {
  let m = 1
  for (const x of b.buildings) if (x.done && !x.broken) m = Math.max(m, g.buildingDef(x.def).logistics ?? 1)
  return m
}

/** Tonnes a finished route moves per sol. */
export function routeCapacity(g: Game, r: Route): number {
  const s = g.state
  const a = s.bases.find(b => b.id === r.a), b = s.bases.find(x => x.id === r.b)
  return ROUTE.capacityT * Math.max(a ? logisticsMul(g, a) : 1, b ? logisticsMul(g, b) : 1)
}

/** Move goods along working routes so each end keeps what it needs. */
function stepRoutes(g: Game, dt: number): void {
  const s = g.state
  stepPowerLines(g)
  for (const r of s.routes ?? []) {
    const wasCut = !!r.cut
    const a = s.bases.find(b => b.id === r.a), b = s.bases.find(x => x.id === r.b)
    if (a && b && floats(g)) {
      // The ends move: the route follows, and pauses while they are too far apart.
      r.km = tileKm(g, a.col, a.row, b.col, b.row)
      const far = r.km > ROUTE.maxKm
      if (far !== !!r.far) g.log(far ? 'warn' : 'info', far ? `「${a.name}」與「${b.name}」相距 ${Math.round(r.km)} km，超過船隊的航程 ${ROUTE.maxKm} km，航線暫停。靠近之後會自動恢復。` : `「${a.name}」與「${b.name}」又回到船隊的航程內，航線恢復。`, { to: [`b:${a.id}`, `b:${b.id}`], who: WHO.cargo })
      if (far || r.far) { r.far = far || undefined; r.cut = far || routeCut(g, r); if (far) { r.flow = {}; continue } }
    }
    r.cut = routeCut(g, r)
    if (!a || !b) continue
    const line = !!g.planet.powerLines
    if (r.done && r.cut !== wasCut) g.log(r.cut ? 'warn' : 'info', r.cut ? `沙塵暴切斷了「${a.name}」—「${b.name}」路線，車隊停駛${line ? '，輸電線跳脫' : ''}。` : `「${a.name}」—「${b.name}」路線恢復通行${line ? '，輸電線重新送電' : ''}。`, { to: [`b:${a.id}`, `b:${b.id}`] })
    const flow = emptyStock()
    if (r.done && !r.cut && r.auto !== false && dt > 0) {
      let cap = routeCapacity(g, r) * dt
      // Life support first, then building materials, then fuel.
      for (const k of ['oxygen', 'water', 'food', 'parts', 'metals', 'polymers'] as (keyof Stock)[]) {
        if (cap <= 1e-9) break
        // The budget decides who is topped up first (and further) with materials; life support follows need alone.
        const life = k === 'food' || k === 'water' || k === 'oxygen'
        const needA = keepTarget(g, a, k) * (life ? 1 : roadWeight(g, a)) - a.stock[k], needB = keepTarget(g, b, k) * (life ? 1 : roadWeight(g, b)) - b.stock[k]
        // Whoever is further below its target gets from whoever is above.
        let from: BaseState | undefined, to: BaseState | undefined, x = 0
        if (needB > 0 && needA < 0) { from = a; to = b; x = Math.min(needB, -needA) }
        else if (needA > 0 && needB < 0) { from = b; to = a; x = Math.min(needA, -needB) }
        if (!from || !to || x <= 1e-6) continue
        const deal = tradeTerms(from, to, k, Math.min(x, cap))
        x = deal.x
        if (deal.pay > 0) { to.goods = (to.goods ?? 0) - deal.pay; from.goods = (from.goods ?? 0) + deal.pay }
        from.stock[k] -= x
        to.stock[k] += x
        cap -= x
        flow[k] += (from === a ? x : -x) / dt
      }
    }
    // Smoothed flow for the panel, t/sol (positive = a → b).
    r.flow ??= {}
    const w = Math.min(1, dt * 2)
    for (const k of STOCK_KEYS) {
      const v = (r.flow[k] ?? 0) * (1 - w) + flow[k] * w
      if (Math.abs(v) > 1e-4) r.flow[k] = v
      else delete r.flow[k]
    }
  }
}

// ── Power lines (tidally locked worlds) ──────────────────────────────────

/** Share of the power sent down a line that arrives at the other end. */
export function lineEfficiency(g: Game, r: Route): number {
  const pl = g.planet.powerLines
  return pl ? Math.max(0, 1 - pl.lossPer1000Km * r.km / 1000) : 0
}

/** Net power a base gets over its power lines, kW (positive in, negative out). */
export function powerLinkKw(g: Game, b: BaseState): number {
  if (!g.planet.powerLines) return 0
  let kw = 0
  for (const r of g.state.routes ?? []) {
    if (!r.kw) continue
    if (r.a === b.id) kw += r.kw > 0 ? -r.kw : -r.kw * lineEfficiency(g, r)
    else if (r.b === b.id) kw += r.kw > 0 ? r.kw * lineEfficiency(g, r) : r.kw
  }
  return kw
}

/**
 * Set each power line's flow from the last rates: a base with power to spare
 * feeds one that is short, up to the line's rating and less the line loss.
 * The day side's sun ends up lighting the night edge's ice works; a gale that
 * cuts the route trips the line too.
 */
function stepPowerLines(g: Game): void {
  const pl = g.planet.powerLines
  const s = g.state
  if (!pl) return
  // What each base makes and needs on its own, without its lines.
  const spare = new Map<number, number>()
  for (const b of s.bases) spare.set(b.id, b.rates.powerGen - (b.rates.powerLink ?? 0) - b.rates.powerUse)
  const routes = (s.routes ?? []).filter(r => r.done && !r.cut)
  for (const r of s.routes ?? []) r.kw = undefined
  // Biggest shortfalls first, each fed from the line with the most to give.
  const short = s.bases.filter(b => (spare.get(b.id) ?? 0) < 0).sort((x, y) => (spare.get(x.id) ?? 0) - (spare.get(y.id) ?? 0))
  for (const b of short) {
    const lines = routes.filter(r => r.a === b.id || r.b === b.id)
      .map(r => ({ r, from: r.a === b.id ? r.b : r.a }))
      .sort((x, y) => (spare.get(y.from) ?? 0) - (spare.get(x.from) ?? 0))
    for (const { r, from } of lines) {
      const need = -(spare.get(b.id) ?? 0)
      const give = spare.get(from) ?? 0
      const eff = lineEfficiency(g, r)
      if (need <= 0.5 || give <= 0.5 || eff <= 0 || r.kw) continue
      const sent = Math.min(give, need / eff, pl.kw)
      r.kw = r.a === from ? sent : -sent
      spare.set(from, give - sent)
      spare.set(b.id, -need + sent * eff)
    }
  }
}

// ── Convoys: migrants and pioneer teams ──────────────────────────────────

function lifeFor(people: number, sols: number): Partial<Stock> {
  return { food: people * PERSON.food * sols, oxygen: people * PERSON.oxygen * sols, water: people * PERSON.water * sols }
}

/** Plan for a pioneer team from a base to an empty tile. */
export function pioneerPlan(g: Game, fromId: number, col: number, row: number, adults: number): { km: number; sols: number; kit: Partial<Stock>; life: Partial<Stock>; why: string } {
  const s = g.state
  const b = s.bases.find(x => x.id === fromId)
  const km = b ? tileKm(g, b.col, b.row, col, row) : 0
  const sols = km / OVERLAND.speedKm
  // Air and food for the road, a few days' margin, and the time it takes to put the outpost up.
  const life = lifeFor(adults, sols + 6 + (adults > 0 ? setupSols(g, { col, row }, adults, 0) : 0))
  let why = ''
  const tr = g.tile(col, row)
  const v = g.tileView(col, row)
  if (!b) why = '找不到出發基地。'
  else if (g.baseAt(col, row)) why = '那裡已經有基地了。'
  else if (g.state.bases.some(b => b.annexes?.some(a => a.col === col && a.row === row))) why = '那裡是別的哨站的腹地。'
  else if (s.convoys?.some(c => c.kind === 'pioneer' && c.col === col && c.row === row)) why = '已經有拓荒隊在前往那裡。'
  else if (v.polarCap) why = '極冠上無法建站。'
  else if (tr.liquid) why = '那裡是甲烷海，拓荒隊沒辦法在海上建站。'
  else if (g.uninhabitable(col, row)) why = `${g.uninhabitable(col, row)}。`
  else if (b.sea?.move) why = `「${b.name}」正在搬遷，到了再派人出去。`
  else if (km > OVERLAND.maxKm) why = `距離 ${Math.round(km)} km，超過拓荒隊的行程上限 ${OVERLAND.maxKm} km。`
  else if (v.scan <= 0 && !v.surveyed) why = '那個區域還沒有測繪，拓荒隊不知道路。'
  else if (tr.slopeDeg > 15 && v.surveyed) why = '坡度太大，無法建站。'
  else if (adults < 2) why = '拓荒隊至少要 2 人。'
  else if (b.adults - adults < 2) why = `「${b.name}」至少要留 2 人。`
  else {
    const need = { ...OVERLAND.kit }
    for (const [k, v2] of Object.entries(life)) need[k as keyof Stock] = (need[k as keyof Stock] ?? 0) + (v2 ?? 0)
    for (const k of Object.keys(need) as (keyof Stock)[]) if (b.stock[k] < (need[k] ?? 0)) { why = `「${b.name}」的${stockName(k)}不足（前哨核心艙需要 ${fmtBag(OVERLAND.kit)}，加上路上的補給）。`; break }
  }
  return { km, sols, kit: OVERLAND.kit, life, why }
}

export function launchPioneers(g: Game, fromId: number, col: number, row: number, name: string, adults: number, robots: number): Result {
  const plan = pioneerPlan(g, fromId, col, row, adults)
  if (plan.why) return fail(plan.why)
  const s = g.state
  const b = s.bases.find(x => x.id === fromId)!
  if (robots > b.robots) return fail(`「${b.name}」沒有那麼多機器人。`)
  const stock: Partial<Stock> = {}
  for (const src of [plan.kit, plan.life]) for (const [k, v] of Object.entries(src)) {
    const key = k as keyof Stock
    b.stock[key] -= v ?? 0
    stock[key] = (stock[key] ?? 0) + (v ?? 0)
  }
  b.adults -= adults
  b.robots -= robots
  const c: Convoy = {
    id: s.nextId++, kind: 'pioneer', from: b.id, fromCol: b.col, fromRow: b.row, col, row,
    km: plan.km, done: 0, speedKm: OVERLAND.speedKm, adults, robots, stock, name: g.uniqueBaseName(name || g.suggestBaseName()),
    t0: s.t, supplyUntil: s.t + (plan.sols + 6) * g.solSeconds,
  }
  s.convoys ??= []
  s.convoys.push(c)
  g.log('info', `「${b.name}」派出拓荒隊（${adults} 人${robots ? `、${robots} 台機器人` : ''}）前往 ${g.tileName(col, row)}，預計 ${plan.sols.toFixed(1)} sol 抵達，建立「${c.name}」。`, { to: [`b:${b.id}`, `c:${c.id}`], say: `拓荒隊出發了：${adults} 人${robots ? `、${robots} 台機器人` : ''}，往 ${g.tileName(col, row)} 去建立「${c.name}」，預計 ${plan.sols.toFixed(1)} sol 抵達。` })
  return ok()
}

/** Move people (and robots) to another base along a working route. */
export function migrate(g: Game, fromId: number, toId: number, adults: number, robots: number): Result {
  const s = g.state
  const a = s.bases.find(b => b.id === fromId), b = s.bases.find(x => x.id === toId)
  if (!a || !b) return fail('找不到基地。')
  const r = routeBetween(g, fromId, toId)
  if (!r?.done) return fail('兩座基地之間沒有通車的路線，改用登陸艇空運。')
  if (r.far) return fail('兩座哨站相距太遠，超過船隊的航程。')
  if (r.cut) return fail('路線被沙塵暴切斷，車隊無法出發。')
  if (adults + robots <= 0) return fail('沒有要遷移的人員。')
  if (adults > a.adults - 1) return fail(`「${a.name}」至少要留 1 人。`)
  if (robots > a.robots) return fail(`「${a.name}」沒有那麼多機器人。`)
  const sols = r.km / ROUTE.speedKm
  const life = lifeFor(adults, sols + 2)
  for (const k of Object.keys(life) as (keyof Stock)[]) if (a.stock[k] < (life[k] ?? 0)) return fail(`「${a.name}」的${stockName(k)}不夠路上用。`)
  for (const k of Object.keys(life) as (keyof Stock)[]) a.stock[k] -= life[k] ?? 0
  a.adults -= adults
  a.robots -= robots
  s.convoys ??= []
  const cid = s.nextId
  s.convoys.push({
    id: s.nextId++, kind: 'migrate', from: a.id, to: b.id, fromCol: a.col, fromRow: a.row, col: b.col, row: b.row,
    km: r.km, done: 0, speedKm: ROUTE.speedKm, adults, robots, stock: life, t0: s.t, supplyUntil: s.t + (sols + 2) * g.solSeconds + 6 * g.solSeconds,
  })
  g.log('info', `${adults ? `${adults} 人` : ''}${adults && robots ? '與' : ''}${robots ? `${robots} 台機器人` : ''}搭車隊從「${a.name}」遷往「${b.name}」，約 ${sols.toFixed(1)} sol。`, { to: [`b:${a.id}`, `c:${cid}`], say: `遷移車隊出發：${adults ? `${adults} 人` : ''}${adults && robots ? '與' : ''}${robots ? `${robots} 台機器人` : ''}前往「${b.name}」，約 ${sols.toFixed(1)} sol。` })
  return ok()
}

export function convoyPos(c: Convoy): { lat: number; lon: number } {
  return along(c.fromCol, c.fromRow, c.col, c.row, c.km > 0 ? Math.min(1, c.done / c.km) : 1)
}

function stepConvoys(g: Game, dt: number): void {
  const s = g.state
  if (!s.convoys?.length) return
  for (const c of [...s.convoys]) {
    // On the sea the port moves: the boats steer for where it is now.
    if (c.kind === 'migrate' && floats(g)) {
      const port = s.bases.find(x => x.id === c.to)
      if (port && (port.col !== c.col || port.row !== c.row)) {
        const left = convoyPos(c), q = seaPos(port), at = Terrain.tileAt(left.lat, left.lon)
        Object.assign(c, { fromCol: at.col, fromRow: at.row, col: port.col, row: port.row, km: Math.max(1, angularDistance(left.lat, left.lon, q.lat, q.lon) * g.planet.radiusKm), done: 0 })
      }
    }
    const p = convoyPos(c)
    const onRoute = c.kind === 'migrate' ? routeBetween(g, c.from, c.to ?? -1) : undefined
    const blocked = stormAt(g, p.lat, p.lon) || (!!onRoute && !!onRoute.cut)
    if (blocked) {
      if (!c.held) g.log('warn', `${c.kind === 'pioneer' ? `前往「${c.name}」的拓荒隊` : '遷移車隊'}遇上沙塵暴，停在原地等待。補給還能撐 ${Math.max(0, (c.supplyUntil - s.t) / g.solSeconds).toFixed(1)} sol。`, { to: `c:${c.id}`, say: `前面是沙塵暴，我們停車等待。補給還能撐 ${Math.max(0, (c.supplyUntil - s.t) / g.solSeconds).toFixed(1)} sol。` })
      c.held = true
    } else {
      if (c.held) g.log('info', `${c.kind === 'pioneer' ? '拓荒隊' : '遷移車隊'}重新上路。`, { to: `c:${c.id}`, say: '沙塵暴過去了，重新上路。' })
      c.held = false
      const half = c.done < c.km / 2
      // Bad weather on the road slows the convoy down.
      const here = Terrain.tileAt(p.lat, p.lon)
      c.done += c.speedKm * weatherAt(g, here.col, here.row).travel * dt
      if (half && c.done >= c.km / 2 && c.done < c.km) g.say(`c:${c.id}`, `已經走了一半，${Math.round(c.done)} / ${Math.round(c.km)} km。`)
    }
    // Out of supplies on the road: people start dying.
    if (s.t > c.supplyUntil && c.adults > 0) {
      const lost = Math.min(c.adults, g.roll(Math.min(1, 0.4 * dt)) ? 1 : 0)
      if (lost) {
        c.adults -= lost
        g.log('bad', `${c.kind === 'pioneer' ? '拓荒隊' : '遷移車隊'}補給耗盡，有隊員罹難。`, { to: `c:${c.id}` })
      }
    }
    if (c.adults + c.robots <= 0) {
      s.convoys = s.convoys.filter(x => x !== c)
      g.log('bad', `${c.kind === 'pioneer' ? `前往「${c.name}」的拓荒隊` : '遷移車隊'}全員罹難。`)
      continue
    }
    if (c.done < c.km) continue
    s.convoys = s.convoys.filter(x => x !== c)
    if (c.kind === 'migrate') {
      const b = s.bases.find(x => x.id === c.to)
      if (!b) continue
      b.adults += c.adults
      b.robots += c.robots
      for (const [k, v] of Object.entries(c.stock)) b.stock[k as keyof Stock] += v ?? 0
      g.log('good', `遷移車隊抵達「${b.name}」：${c.adults} 人${c.robots ? `、${c.robots} 台機器人` : ''}。`, { to: [`c:${c.id}`, `b:${b.id}`], say: `遷移車隊抵達「${b.name}」：${c.adults} 人${c.robots ? `、${c.robots} 台機器人` : ''}，歡迎新成員。` })
    } else {
      const b = g.foundBase(c.col, c.row, c.name ?? g.suggestBaseName(), c.adults, c.robots, c.stock, 'rover')
      // The team surveyed the ground on arrival.
      s.surveyed[c.row * TILE_COLS + c.col] = 1
      s.scan[c.row * TILE_COLS + c.col] = 1
      g.log('good', `拓荒隊抵達 ${g.tileName(c.col, c.row)}，開始搭建「${b.name}」${g.setupNote(b)}。`, { to: [`c:${c.id}`, ...(c.from !== undefined ? [`b:${c.from}`] : [])], say: `拓荒隊抵達 ${g.tileName(c.col, c.row)}，開始搭建「${b.name}」。完工前大家先住在車上。` })
    }
  }
}

export function stepNetwork(g: Game, dt: number): void {
  stepRoutes(g, dt)
  stepConvoys(g, dt)
}

/** Bases a pioneer team could leave from for this tile, nearest first. */
export function pioneerOrigins(g: Game, col: number, row: number): { base: BaseState; km: number }[] {
  return g.state.bases
    .map(base => ({ base, km: tileKm(g, base.col, base.row, col, row) }))
    .filter(x => x.km <= OVERLAND.maxKm && x.base.adults >= 4)
    .sort((a, b) => a.km - b.km)
}

// ── Lander airlift between bases ─────────────────────────────────────────

/** Fuel for a lander hop between two surface points (ballistic, up and down again). */
export function hopDv(g: Game, km: number): number {
  const dv = 2 * Math.sqrt(g.planet.gravity * km * 1000)
  return Math.min(dv, 2.2 * 1000 * Math.sqrt(g.planet.gravity * g.planet.radiusKm / 1000))
}

// ── Formatting helpers ───────────────────────────────────────────────────

const NAMES: Record<keyof Stock, string> = { metals: '金屬', polymers: '聚合物', parts: '零件', water: '水', food: '食物', oxygen: '氧氣', methalox: '甲烷液氧' }
function stockName(k: keyof Stock): string { return NAMES[k] }
export function fmtBag(c: Partial<Stock>): string {
  return Object.entries(c).filter(([, v]) => (v ?? 0) > 0).map(([k, v]) => `${NAMES[k as keyof Stock]} ${+v! < 1 ? (+v!).toFixed(2) : (+v!).toFixed(1).replace(/\.0$/, '')} t`).join('、')
}

void TILE_ROWS
