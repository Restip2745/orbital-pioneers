import { lockReason } from './hinterland'
import { MOOR_KM, deckOf, holdKw, seaScore } from './ocean'
import { climateAt } from './weather'
import type { Game, TileView } from './game'
import { FUEL_RUN_MIN_GAIN, ITEMS, STOCK_NAMES, scalesPower } from './game'
import { TILE_COLS, TILE_ROWS } from './terrain'
import { nightRoom, turnSols } from './longnight'
import { specialtyMul } from './network'
import type { BaseState, Stock } from './state'
import type { BuildingDef } from '../data/types'
import { readiness, underCrisis } from './crisis'
import { stormReserve, underStorm } from './stormreserve'
import { buyPower, goodsDemand, goodsMade, regimeOf } from './regime'

export interface SiteFactor {
  label: string
  /** 0–1, higher is better for this tier. */
  value: number
  text: string
}

export interface SiteAssessment {
  col: number
  row: number
  /** 0–1 overall suitability, from what the player currently knows. */
  score: number
  grade: 'A' | 'B' | 'C' | 'D' | '不可'
  factors: SiteFactor[]
  /** Hard reasons the site is ruled out. */
  blockers: string[]
  /** Things that are still unknown and should be checked on the ground. */
  unknowns: string[]
  summary: string
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)
const pct = (v: number) => `${Math.round(v * 100)}%`

/**
 * Rate a landing site for the current tech tier using only what the player
 * knows (orbital estimates or ground truth). Returns null if never scanned.
 */
export function assessSite(g: Game, col: number, row: number): SiteAssessment | null {
  const v: TileView = g.tileView(col, row)
  if (v.scan <= 0 && !v.surveyed) return null
  const c = g.tier.siting
  const w = c.weights
  const blockers: string[] = []
  const unknowns: string[] = []
  const factors: SiteFactor[] = []

  if (v.polarCap) blockers.push('極冠冰層太軟，無法承載基地')
  if (v.liquid) blockers.push('這裡是甲烷海，只能從岸邊的哨站把海面納入腹地')
  if (v.sun !== undefined && !v.habitable) blockers.push(v.sun > 0 ? '這裡是日面，只有晨昏帶住得了人，日面要從晨昏帶的哨站納入腹地' : '這裡是夜面，只有晨昏帶住得了人，夜面要從晨昏帶的哨站納入腹地')
  if ((v.slopeDeg ?? 0) > c.maxSlopeDeg) blockers.push(`坡度約 ${v.slopeDeg!.toFixed(0)}°，超過登陸艇上限 ${c.maxSlopeDeg}°`)
  if ((v.radiation ?? 0) > c.maxRadiation) blockers.push('地表輻射超過居住艙耐受上限')
  if (v.bearing !== undefined && v.bearing < c.minBearing) blockers.push(`地基承載力只有 ${pct(v.bearing)}，會下陷`)

  let score: number
  const solar = clamp01(Math.cos(v.lat))
  const metal = v.metal ?? 0
  const flat = clamp01(1 - (v.slopeDeg ?? c.maxSlopeDeg) / c.maxSlopeDeg)
  if (g.terrain.ocean) {
    // Ocean world: warmth for power, a floor in reach to moor to and mine, water that holds still.
    const heat = v.heat ?? 0, cur = v.curMs ?? 0.3, shallow = v.shallowKm ?? 5, moor = shallow <= MOOR_KM
    const about = v.surveyed ? '' : '約 '
    const kw = holdKw(cur)
    factors.push({ label: '海面溫度', value: heat, text: `海面約 ${Math.round((v.temperatureK ?? 290) - 273.15)} °C，${heat >= 0.5 ? '溫差電廠能穩定發電' : heat >= 0.05 ? '溫差電廠發電不多' : '太冷，溫差電廠沒有用，要靠風力或核能'}` })
    factors.push({ label: '水深', value: moor ? 1 : 0, text: `平均水深${about || ' '}${(v.depthKm ?? 5).toFixed(1)} km，最淺${about || ' '}${shallow.toFixed(1)} km，${moor ? '可以錨定，不會漂走' : '太深，要靠推進器定位'}` })
    factors.push({ label: '海流', value: moor ? 1 : clamp01(1 - (cur - 0.08) / 0.4), text: `海流${about || ' '}每秒 ${cur.toFixed(2)} 公尺${moor ? '' : `，蓋滿後定位約需 ${Math.round(kw)} kW`}` })
    factors.push({ label: '熱泉礦', value: moor ? clamp01(metal * 1.4) : 0, text: `熱泉礦 ${pct(metal)}${moor ? '' : '，太深，採不到'}` })
    factors.push({ label: '海浪', value: clamp01(1 - ((v.waveM ?? 2) - 1.5) / 4), text: `平常浪高約 ${(v.waveM ?? 2).toFixed(1)} 公尺` })
    if (v.whirl) factors.push({ label: '漩渦', value: 0.2, text: '強勁的潮流繞過淺海山，形成漩渦，小艇出入危險' })
    score = seaScore(v) + 0.12
  } else if (g.terrain.iceShell) {
    // Ice-shell world: water is the ground everywhere. What makes a site is warmth
    // under a thin shell (steady power, a way down to the ocean), carbon and metal.
    const shell = v.shellKm ?? 25
    const heat = clamp01((14 - shell) / 10)
    factors.push({ label: '冰殼', value: heat, text: v.shellKm === undefined ? '冰殼厚度未知' : `冰殼約 ${shell.toFixed(0)} km${shell <= 12 ? '，可以蓋溫差熱機' : '，太厚，底下的熱用不到'}` })
    const carbon = v.carbon ?? 0
    factors.push({ label: '碳', value: clamp01(carbon * 1.6), text: `鹽斑碳含量 ${pct(carbon)}` })
    factors.push({ label: '金屬礦', value: clamp01(metal * 1.8), text: `金屬礦豐度 ${pct(metal)}` })
    factors.push({ label: '日照', value: solar, text: `緯度 ${Math.abs(v.lat * 57.3).toFixed(0)}°，太陽能約為赤道的 ${pct(solar)}` })
    factors.push({ label: '平坦度', value: flat, text: `坡度約 ${(v.slopeDeg ?? 0).toFixed(1)}°` })
    score = 0.3 * heat + 0.2 * clamp01(carbon * 1.6) + 0.2 * clamp01(metal * 1.8) + 0.1 * solar + 0.2 * flat + 0.1
  } else if (v.sun !== undefined) {
    // Tidally locked world: inside the twilight band, the sunward edge has power and
    // the nightward edge has water. Either works; the network joins them.
    const sunF = clamp01(g.solarFactor({ col, row }).factor / 0.12)
    const wind = v.wind ?? 0
    const power = Math.max(sunF, clamp01((0.25 + 1.1 * wind) / 1.2))
    const elev = Math.asin(Math.max(-1, Math.min(1, v.sun))) * 57.3
    factors.push({ label: '恆星高度', value: sunF, text: elev >= 0 ? `恆星永遠停在地平線上 ${elev.toFixed(0)}°，太陽能約為日面中心的 ${pct(clamp01(v.sun))}` : `恆星永遠在地平線下 ${(-elev).toFixed(0)}°，沒有太陽能` })
    factors.push({ label: '風', value: clamp01(wind * 1.2), text: `常年風力 ${pct(wind)}${wind >= 0.6 ? '，風力機能穩定發電' : ''}` })
    const depthF = v.iceDepthM === undefined ? 0.8 : clamp01(8 / Math.max(1, v.iceDepthM))
    const water = clamp01((v.ice ?? 0) * (0.4 + 0.6 * depthF) * 1.25)
    factors.push({
      label: '水源', value: water,
      text: v.iceDepthM === undefined ? `水冰訊號 ${pct(v.ice ?? 0)}，冰層深度未知` : `水冰訊號 ${pct(v.ice ?? 0)}，冰層深 ${v.iceDepthM.toFixed(1)} m`,
    })
    factors.push({ label: '金屬礦', value: metal, text: `金屬礦豐度 ${pct(metal)}` })
    factors.push({ label: '平坦度', value: flat, text: `坡度約 ${(v.slopeDeg ?? 0).toFixed(1)}°` })
    score = 0.3 * power + 0.3 * water + 0.15 * metal + 0.2 * flat + 0.05 + 0.1 * Math.min(power, water)
  } else if (g.terrain.methaneSea) {
    // Methane-sea world: the sun is no help and fuel is everywhere. What makes a site is
    // power from the rivers, a coast for platforms and fuel, organics, scarce metal and bare ice.
    const flow = v.flow ?? 0
    factors.push({ label: '河流', value: clamp01(flow * 1.4), text: `逕流 ${pct(flow)}${flow >= 0.35 ? '，甲烷水力站能穩定發電' : '，水力發電不多'}` })
    factors.push({ label: '海岸', value: v.shore ? 1 : 0, text: v.shore ? '靠海，可把海面納入腹地蓋浮動平台' : '離海還遠' })
    const carbon = v.carbon ?? 0
    factors.push({ label: '有機物', value: clamp01(carbon * 1.5), text: `有機物 ${pct(carbon)}` })
    factors.push({ label: '金屬礦', value: clamp01(metal * 2.2), text: `金屬礦豐度 ${pct(metal)}` })
    const depthF = v.iceDepthM === undefined ? 0.7 : clamp01(3 / Math.max(0.5, v.iceDepthM))
    const water = clamp01((v.ice ?? 0) * (0.4 + 0.6 * depthF) * 1.8)
    factors.push({ label: '冰岩', value: water, text: v.iceDepthM === undefined ? `裸露冰岩 ${pct(v.ice ?? 0)}，砂層厚度未知` : `裸露冰岩 ${pct(v.ice ?? 0)}，砂層 ${v.iceDepthM.toFixed(1)} m` })
    factors.push({ label: '平坦度', value: flat, text: `坡度約 ${(v.slopeDeg ?? 0).toFixed(1)}°` })
    score = 0.25 * clamp01(flow * 1.4) + 0.12 * (v.shore ? 1 : 0) + 0.12 * clamp01(carbon * 1.5) + 0.2 * clamp01(metal * 2.2) + 0.16 * water + 0.15 * flat + 0.05
  } else if (v.lit !== undefined) {
    // Moon-like world: sunlight and metal are everywhere, water is not. The best sites are at
    // the poles, where ice in a dark hollow lies close to a ridge that hardly ever goes dark.
    const night = (1 - v.lit) * turnSols(g)
    const depthF = v.iceDepthM === undefined ? 0.8 : clamp01(8 / Math.max(1, v.iceDepthM))
    const water = clamp01((v.ice ?? 0) * (0.4 + 0.6 * depthF) * 1.5)
    const light = clamp01((v.lit - 0.45) / 0.4)
    factors.push({ label: '水源', value: water, text: (v.ice ?? 0) < 0.05 ? '整個區域都曬得到太陽，沒有冷阱，採不到水' : `冷阱水冰訊號 ${pct(v.ice ?? 0)}${v.iceDepthM === undefined ? '，冰層深度未知' : `，冰層深 ${v.iceDepthM.toFixed(1)} m`}` })
    factors.push({ label: '日照', value: light, text: `高處有 ${pct(v.lit)} 的時間曬得到太陽，一夜約 ${night.toFixed(0)} sol` })
    const carbon = v.carbon ?? 0
    factors.push({ label: '碳', value: clamp01(carbon * 1.6), text: `冷阱裡的碳、氮化合物 ${pct(carbon)}` })
    factors.push({ label: '金屬礦', value: clamp01(metal * 1.3), text: `金屬礦豐度 ${pct(metal)}${(v.mare ?? 0) > 0.5 ? '，暗色玄武岩富含鐵和鈦' : ''}` })
    factors.push({ label: '平坦度', value: flat, text: `坡度約 ${(v.slopeDeg ?? 0).toFixed(1)}°` })
    score = 0.3 * water + 0.16 * light + 0.1 * clamp01(carbon * 1.6) + 0.14 * clamp01(metal * 1.3) + 0.2 * flat + 0.14
  } else {
    // Water: ice signal, discounted by depth once known.
    const depthF = v.iceDepthM === undefined ? 0.8 : clamp01(8 / Math.max(1, v.iceDepthM))
    const water = clamp01((v.ice ?? 0) * (0.4 + 0.6 * depthF) * 1.25)
    factors.push({
      label: '水源', value: water,
      text: v.iceDepthM === undefined ? `水冰訊號 ${pct(v.ice ?? 0)}，冰層深度未知` : `水冰訊號 ${pct(v.ice ?? 0)}，冰層深 ${v.iceDepthM.toFixed(1)} m`,
    })
    // Solar: day/night-averaged sunlight falls with cos(latitude).
    factors.push({ label: '日照', value: solar, text: `緯度 ${Math.abs(v.lat * 57.3).toFixed(0)}°，太陽能約為赤道的 ${pct(solar)}` })
    factors.push({ label: '金屬礦', value: metal, text: `金屬礦豐度 ${pct(metal)}` })
    factors.push({ label: '平坦度', value: flat, text: `坡度約 ${(v.slopeDeg ?? 0).toFixed(1)}°` })
    const warm = clamp01(((v.temperatureK ?? 200) - 170) / 80)
    factors.push({ label: '溫度', value: warm, text: `地表約 ${Math.round((v.temperatureK ?? 200) - 273.15)} °C，越冷越耗電保溫` })

    score = water * w.water + solar * w.solar + metal * w.metal + flat * w.flat + warm * w.warmth
  }
  if (g.terrain.ocean) {
    if (!v.surveyed) unknowns.push('確切水深', '熱泉')
  } else if (v.toxicity !== undefined) {
    score -= 0.12 * v.toxicity
    factors.push({ label: '土壤毒性', value: 1 - v.toxicity, text: g.loc(`過氯酸鹽 ${pct(v.toxicity)}，影響溫室與健康`) })
  } else unknowns.push('土壤毒性')
  if (v.bearing === undefined && !g.terrain.ocean) unknowns.push('地基承載力')
  if (v.iceDepthM === undefined && !g.terrain.iceShell && !g.terrain.ocean) unknowns.push('冰層深度')
  // Orbital estimates are uncertain: shade the score toward the middle.
  if (!v.surveyed) score = score * (0.85 + 0.15 * v.scan)
  score = clamp01(score)

  const grade: SiteAssessment['grade'] = blockers.length ? '不可'
    : score >= 0.62 ? 'A' : score >= 0.55 ? 'B' : score >= 0.45 ? 'C' : 'D'
  const best = [...factors].sort((a, b) => b.value - a.value)[0]
  const worst = [...factors].sort((a, b) => a.value - b.value)[0]
  let summary: string
  if (blockers.length) summary = `不適合登陸：${blockers[0]}。`
  else if (grade === 'A' || grade === 'B') summary = `${grade === 'A' ? '很適合' : '適合'}建立基地。優點是${best.label}，要注意${worst.label}。`
  else summary = `條件普通。${worst.label}偏弱，可能讓基地難以自給。`
  if (!blockers.length && unknowns.length) summary += `登陸前建議先用探測器確認${unknowns.join('、')}。`
  return { col, row, score, grade, factors, blockers, unknowns, summary }
}

/** Best known sites, spaced at least `spacing` tiles apart. */
export function topSites(g: Game, n = 5, spacing = 4): SiteAssessment[] {
  const all: SiteAssessment[] = []
  for (let row = 0; row < TILE_ROWS; row++) {
    for (let col = 0; col < TILE_COLS; col++) {
      if (g.baseAt(col, row)) continue
      const a = assessSite(g, col, row)
      if (a && !a.blockers.length) all.push(a)
    }
  }
  all.sort((a, b) => b.score - a.score)
  const out: SiteAssessment[] = []
  for (const a of all) {
    if (out.every(o => Math.abs(o.row - a.row) >= spacing || Math.min(Math.abs(o.col - a.col), TILE_COLS - Math.abs(o.col - a.col)) >= spacing)) {
      out.push(a)
      if (out.length >= n) break
    }
  }
  return out
}

export interface Advice {
  text: string
  why: string
  /** Building to queue, if the advice is "build X". */
  build?: string
  /** Suggest a transport preset. */
  transport?: 'build' | 'reactor' | 'people' | 'life' | 'robots' | 'embryos' | 'fuel'
  urgent?: boolean
  /** A base's first producer of something it can't do without: built even on a tight power or hands budget (it browns out the rest rather than wait forever). */
  essential?: boolean
  /** Names of buildings waiting on this delivery. */
  waitingFor?: string[]
  /** Ids of buildings waiting on this delivery. */
  waitingIds?: string[]
}

/** Builders an outpost always keeps off facility duty: a quarter of its hands, at least three. */
export function builderReserve(b: BaseState): number {
  return Math.max(3, Math.ceil((b.adults + b.robots) * 0.25))
}

/**
 * Ordered suggestions for what a base should do next. The autonomous manager
 * (Game.stepGovernors) builds the first one it can, so the order is its build order.
 *
 * Two budgets keep it from building itself into a corner:
 * - hands: a facility that needs staff is only suggested while enough people and
 *   robots stay free to keep building (builderReserve); otherwise more beds and
 *   more colonists come first.
 * - power: a facility that draws power is only suggested when the clear-sky
 *   surplus (counting what is already being built) covers it; otherwise power comes first.
 * Urgent suggestions (life support, overcrowding, a power shortfall) skip both checks.
 */
export function baseAdvice(g: Game, b: BaseState): Advice[] {
  const out: Advice[] = []
  const r = b.rates
  const has = (id: string) => b.buildings.some(x => x.def === id) || !!b.plan?.includes(id)
  const count = (id: string) => b.buildings.filter(x => x.def === id).length
  // Count what is already under construction so the same need isn't answered twice.
  const queued = b.buildings.filter(x => !x.done).map(x => g.buildingDef(x.def))
  // Broken shelters come back once there are parts to fix them: build more only if those aren't enough.
  const brokenShield = b.buildings.filter(x => x.done && x.broken).reduce((a, x) => a + (g.buildingDef(x.def).shielding ?? 0), 0)
  const plannedShield = r.shielding + brokenShield + queued.reduce((a, d) => a + (d.shielding ?? 0), 0)
  const plannedHousing = r.housing + queued.reduce((a, d) => a + (d.housing ?? 0), 0)
  const powerQueued = queued.some(d => (d.power ?? 0) > 0 || (d.solarPeakKw ?? 0) > 0)
  const pop = g.basePopulation(b)
  const sh = g.state.ship
  // Hands: everyone a facility (built or queued) will tie up, against the reserve of builders.
  let freeHands = b.adults + b.robots - b.buildings.reduce((n, x) => n + g.buildingDef(x.def).staff, 0)
  const reserve = builderReserve(b)
  // Power: today's surplus, plus what is queued (solar at today's sunlight), minus queued loads.
  // By an average day, not by today's weather.
  const powerGen = r.inStorm ? r.powerGen : r.powerMean ?? r.powerGen
  const sunlight = g.solarFactor(b).factor * climateAt(g, b.col, b.row).solar
  let powerSpare = powerGen - r.powerUse
    + queued.reduce((a, d) => a + (d.solarPeakKw ?? 0) * sunlight + Math.max(0, d.power ?? 0) + Math.min(0, d.power ?? 0), 0)
  // Where nights last many sols: what plants and energy stores (built or queued) leave over for life support until sunrise.
  const night = r.night
  const overnight = (d: BuildingDef) => Math.max(0, d.power) + (d.storage && night ? Math.min(d.storage.kw, d.storage.mwh * 1000 / Math.max(1, night.nightSols * 24)) : 0)
  // Filling a store takes daytime power.
  const filling = (d: BuildingDef) => (d.storage && night ? overnight(d) * night.nightSols / night.daySols / d.storage.efficiency : 0)
  let nightLeft = night ? night.gen - (r.lifePower ?? 0) + queued.reduce((a, d) => a + overnight(d), 0) : Infinity
  powerSpare -= queued.reduce((a, d) => a + filling(d), 0)
  let shortHands = false
  const unlockedEarly = (id: string) => g.hasBuildingDef(id) && !lockReason(g, b, g.buildingDef(id))
  const add = (a: Advice) => {
    if (a.build) {
      // Facilities this world doesn't have (e.g. no greenhouse-gas factory on an airless ice world), or doesn't offer.
      if (!g.hasBuildingDef(a.build) || g.buildingDef(a.build).hidden) return
      const def = g.buildingDef(a.build)
      if (!a.urgent && !a.essential && def.staff > 0 && freeHands - def.staff < reserve) { shortHands = true; return }
      if (!a.urgent && !a.essential && (def.power ?? 0) < 0 && powerSpare + (def.power ?? 0) < 0) return
      // Works that live off the ice: pointless where there is none (moon-like worlds away from the poles).
      if ((def.scalesWith === 'ice' || def.scalesWith === 'carbon') && g.groundFactor(def, b) < 0.12) return
      const why = g.canBuild(b, a.build)
      if (why) {
        // Can't build yet for lack of materials: turn it into one shipping
        // suggestion that collects every building waiting on a delivery.
        const needsCore = !!def.requiresItem && (b.items[def.requiresItem] ?? 0) < 1
        if (!needsCore && !why.includes('不足')) return
        let prev = out.find(o => o.transport === 'build' && o.waitingFor)
        if (!prev) {
          prev = { text: '', why: '', transport: 'build', waitingFor: [], waitingIds: [], urgent: false }
          out.push(prev)
        }
        // Asked for twice, needed twice: the delivery carries the materials for both. Named once.
        if (!prev.waitingIds!.includes(a.build)) prev.waitingFor!.push(def.name)
        prev.waitingIds!.push(a.build)
        prev.urgent ||= a.urgent
        const core = prev.waitingIds!.some(id => {
          const d = g.buildingDef(id)
          return !!d.requiresItem && (b.items[d.requiresItem] ?? 0) < 1
        })
        const names = prev.waitingFor!
        const itemNames = [...new Set(prev.waitingIds!.map(id => g.buildingDef(id).requiresItem).filter((x): x is string => !!x && (b.items[x] ?? 0) < 1).map(x => ITEMS[x]?.name ?? x))]
        prev.text = core ? `從方舟運下建材與${itemNames.join('、')}` : '從飛船運下建材'
        prev.why = `基地缺材料，要蓋${names.slice(0, 3).join('、')}${names.length > 3 ? `等 ${names.length} 項設施` : ''}。`
        return
      }
      // Planned: later suggestions see the hands and power this one will take.
      freeHands -= def.staff
      powerSpare += (def.power ?? 0) + (def.solarPeakKw ?? 0) * sunlight - filling(def)
      nightLeft += overnight(def)
    }
    out.push(a)
  }
  /**
   * Power: whatever this world and this site do best. Every power plant the world offers
   * is rated by the kilowatts it would give here per tonne it costs: solar by today's
   * sunlight, heat engines and river dams by the ground, a reactor only if a core is
   * within reach. So an outpost on a sunless methane world never asks for solar panels,
   * and one on a thin ice shell reaches for a heat engine first.
   */
  const coreAvail = (sh.items.reactorCore ?? 0) + (b.items.reactorCore ?? 0) > 0
  const powerPick = (): { id: string; kw: number } | undefined => {
    let best: { id: string; kw: number; score: number } | undefined
    for (const d of g.tier.buildings) {
      if (d.hidden || d.onSea || !(d.power > 0 || d.solarPeakKw)) continue
      if (d.requiresItem && (b.items[d.requiresItem] ?? 0) + (sh.items[d.requiresItem] ?? 0) < 1) continue
      const why = g.canBuild(b, d.id)
      // Short of materials or of the item is fine (the ark can ship them); anything else rules it out here.
      if (why && !why.includes('不足') && !(d.requiresItem && why.includes(ITEMS[d.requiresItem]?.name ?? d.requiresItem))) continue
      const kw = d.solarPeakKw ? d.solarPeakKw * g.solarFactor(b).factor * specialtyMul(g, b, d.id)
        : scalesPower(d) ? d.power * g.groundFactor(d, b) * specialtyMul(g, b, d.id) : d.power
      if (kw < 5) continue
      const c = g.buildingCost(d)
      const score = kw / ((c.metals ?? 0) + (c.polymers ?? 0) + (c.parts ?? 0) + (d.requiresItem ? 2 : 0) + 1
        // Afloat, the deck it stands on has to be made too.
        + (g.terrain.ocean ? (d.deck ?? 1) * 1.6 : 0))
      if (!best || score > best.score) best = { id: d.id, kw, score }
    }
    return best
  }
  const power = (urgent: boolean, why: string) => {
    const p = powerPick()
    if (!p) return
    const d = g.buildingDef(p.id)
    const how = d.solarPeakKw ? `${d.name}在這裡平均約 ${Math.round(p.kw)} kW${g.planet.tidalLock ? '（恆星不落，日夜都一樣）' : '（只在白天發電）'}。`
      : d.requiresItem ? `${d.name}提供 ${d.power} kW 穩定電力，不受夜晚與${g.loc('沙塵暴')}影響。`
        : g.terrain.ocean && d.scalesWith === 'heat' ? `這裡海面夠暖，${d.name}日夜都能發電，約 ${Math.round(p.kw)} kW。`
        : d.scalesWith === 'heat' ? `這裡冰殼薄，${d.name}日夜都能穩定發電，約 ${Math.round(p.kw)} kW。`
          : d.scalesWith === 'flow' ? `這裡的河流逕流夠大，${d.name}日夜都能發電，約 ${Math.round(p.kw)} kW。`
            : d.scalesWith === 'wind' ? `這裡夜面的冷空氣不停吹向日面，${d.name}約 ${Math.round(p.kw)} kW，但${g.loc('沙塵暴')}來時大多要停機。`
            : `${d.name}約 ${Math.round(p.kw)} kW，在這裡是最划算的電源。`
    add({ text: `建造${d.name}`, why: `${why}${how}`, build: p.id, urgent })
  }

  /** Something to live on until sunrise: a reactor if there is a core for it, else a store filled by day. */
  const nightPower = (urgent: boolean, why: string) => {
    const n = `${why}這裡一夜約 ${night!.nightSols.toFixed(0)} sol。`
    if (coreAvail) add({ text: '建造小型核分裂堆', why: `${n}反應爐日夜都有 ${g.buildingDef('reactor').power} kW。`, build: 'reactor', urgent, essential: true })
    else if (g.hasBuildingDef('fuelcell')) {
      const d = g.buildingDef('fuelcell')
      add({ text: `${has('fuelcell') ? '加蓋' : '建造'}${d.name}`, why: `${n}白天存的電，夜裡平均放得出約 ${Math.round(overnight(d))} kW。`, build: 'fuelcell', urgent, essential: true })
    }
  }

  // 0. Afloat: deck space and holding power come before anything that needs either.
  const afloat = g.terrain.ocean
  const deck = afloat ? deckOf(g, b) : undefined
  if (deck && deck.slots + deck.coming - deck.used < 4) {
    add({ text: `${has('deck') ? '加蓋' : '建造'}甲板模組`, why: `甲板用了 ${deck.used} / ${deck.slots} 個位置，用完就不能再蓋別的設施。加蓋一座會多 ${g.buildingDef('deck').deckSlots} 個位置。`, build: 'deck', essential: true })
  }
  if (afloat && r.sea && r.sea.got < r.sea.want * 0.98 && !powerQueued) power(true, `推進器要 ${Math.round(r.sea.want)} kW 才頂得住海流，現在只有 ${Math.round(r.sea.got)} kW，哨站會漂走。`)
  // 1. Life support running out: ship it down now.
  for (const k of ['oxygen', 'water', 'food'] as (keyof Stock)[]) {
    if (r.net[k] < 0 && b.stock[k] / -r.net[k] < 40) {
      out.push({ text: `運送${STOCK_NAMES[k]}救急`, why: `${STOCK_NAMES[k]}只夠約 ${Math.floor(b.stock[k] / -r.net[k])} sol。`, transport: 'life', urgent: true })
    }
  }
  // 2. Overcrowding: morale and work suffer, so more housing comes right after life support.
  if (pop > plannedHousing) {
    add({ text: '加蓋居住艙', why: `${pop} 人擠在 ${r.housing} 人的空間裡，士氣和效率都在下降。`, build: 'habitat', urgent: true })
  }
  // 3. Power. Judge by clear-sky output: a dust storm passes, and arrays built for it sit idle afterwards.
  if (!r.inStorm && !powerQueued && powerGen < r.powerUse) power(true, '電力不足。')
  // 3a. Life support through the coming night.
  if (night && pop > 0 && nightLeft < 0) nightPower(true, `太陽下山後，維生用電還差 ${Math.round(-nightLeft)} kW。`)
  else if (night && pop >= 20 && nightLeft < 0.12 * (r.lifePower ?? 0) && !queued.some(d => overnight(d) > 0)) nightPower(false, '夜裡的電剛好夠用，壞一座就會有人受凍，該留點餘裕。')
  // 3b. The planet's crisis is coming (or here): life support has to stay powered through it.
  const ready = g.state.crisis ? readiness(g, b) : null
  if (ready && pop > 0 && !ready.power.ok && !powerQueued && !night) {
    underCrisis(g, () => power(true, `危機期間維生電力只有 ${Math.round(ready.power.have)} kW，需要 ${Math.round(ready.power.need)} kW。`))
  }
  // The ship is running low on lander fuel and a trip down would bring back more than it burns.
  const exportable = g.fuelExportable(b)
  const gain = g.fuelRunGain(b)
  if (sh.stock.methalox < 800 && gain >= FUEL_RUN_MIN_GAIN) {
    out.push({ text: '派空載登陸艇回收燃料', why: `方舟號只剩 ${Math.round(sh.stock.methalox)} t 甲烷液氧，基地可回送約 ${Math.floor(exportable)} t，扣掉下降耗用淨得約 ${Math.floor(gain)} t。`, transport: 'fuel', urgent: sh.stock.methalox < 150 })
  }
  // 4. A life-support producer exists but can't keep up: build another one.
  const more: [keyof Stock, string, string][] = [['water', 'icemine', '水'], ['oxygen', 'atmo', '氧氣'], ['food', 'greenhouse', '食物']]
  for (const [k, id, label] of more) {
    if (r.net[k] < 0 && b.buildings.some(x => x.def === id && x.done) && !queued.some(d => d.id === id)) {
      add({ text: `加蓋${g.buildingDef(id).name}`, why: `${label}每 sol 淨消耗 ${(-r.net[k]).toFixed(2)} t，現有設施跟不上。`, build: id, urgent: b.stock[k] / -r.net[k] < 60 })
    }
  }
  // 5. The basics of staying alive.
  if (!has('atmo')) add({ text: '建造大氣處理機', why: '前哨沒有製氧能力，氧氣庫存會先用完。', build: 'atmo', essential: true })
  if (!has('icemine')) add({ text: '建造冰層開採機', why: '水是生命維持、溫室與燃料廠的原料。', build: 'icemine', essential: true })
  // Every lander trip after this costs the ark a third as much fuel.
  // Pads serve landers from orbit: nothing to land once the ark is down.
  if (!has('pad') && !g.state.ship.landed) add({ text: '建造登陸墊', why: '消除登陸風險，並讓登陸艇能在地面加注回程燃料。', build: 'pad', essential: true })
  const dry = !!g.planet.dryFloor && g.groundFactor(g.buildingDef('icemine'), b) < 0.12
  if (!has('sabatier') && !g.state.ship.landed && !dry) add({ text: '建造 Sabatier 燃料廠', why: '地產甲烷液氧：登陸艇在地面加注回程燃料，每趟省下近 30 t 飛船燃料，盈餘還能送回飛船。', build: 'sabatier', essential: true })
  // 5b. A long storm would outlast the stores: more power that works in a storm, then more to put by.
  const res = stormReserve(g, b)
  if (res && !res.power.ok && !powerQueued) {
    underStorm(g, () => power(false, `長沙塵暴中，維生電力只有 ${Math.round(res.power.have)} kW，需要 ${Math.round(res.power.need)} kW。`))
  }
  const lack = res?.lack[0]
  if (res && lack) {
    const [, id, label] = more.find(([k]) => k === lack.k)!
    const d = g.buildingDef(id)
    const fill = r.net[lack.k] > 0 ? lack.short / r.net[lack.k] : Infinity
    const why = `這裡的沙塵暴最長約 ${res.sols} sol，${label}只撐得過 ${Math.round(lack.lasts)} sol，還要多存 ${lack.short.toFixed(1)} t。`
    const slow = fill > res.sols && !queued.some(q => q.id === id)
    const had = out.length
    if (slow) {
      if (powerSpare + d.power >= 0) add({ text: `加蓋${d.name}`, why, build: id })
      else if (!powerQueued) power(false, `${why}要加蓋${d.name}，得先有電。`)
    }
    if (out.length === had) out.push({ text: `多存一些${label}`, why: `${why}${fill < 400 ? `照現在的產量，約 ${Math.ceil(fill)} sol 存得夠。` : ''}存夠之前，先別接更多人下來。` })
  }
  // 6. Beds for the people still asleep on the ark: more people means more hands.
  const room = r.housing - pop - g.incomingPeople(b.id)
  if (sh.stasis > 0 && plannedHousing - pop - g.incomingPeople(b.id) < 6) {
    add({ text: '加蓋居住艙', why: `居住容量快滿了，船上還有 ${sh.stasis} 人在休眠。`, build: 'habitat' })
  }
  // Nobody new comes down to an outpost that can't see the crisis, or a long storm, through.
  if (sh.stasis > 0 && room >= 6 && !(ready && !ready.ok) && !(res && !res.ok)) {
    // Only as many as the base can feed and give air to: otherwise grow life support first.
    const n = Math.min(room, g.tier.lander.passengers)
    // Beds are no use to people who would freeze in them before sunrise.
    const dark = nightRoom(g, b) - g.incomingPeople(b.id) < 6
    if (dark && nightLeft < n * g.personKwAt(b)) nightPower(false, `再接 ${n} 個人下來，夜裡的電就不夠了。`)
    const lacking = more.filter(([k]) => r.net[k] - n * g.personUse(k as 'food' | 'oxygen' | 'water') < 0)
    if (!lacking.length && !dark) out.push({ text: '喚醒並運送殖民者', why: `還有 ${room} 個床位，人越多建造越快。`, transport: 'people' })
    for (const [, id, label] of lacking) {
      if (!queued.some(d => d.id === id)) add({ text: `加蓋${g.buildingDef(id).name}`, why: `再接 ${n} 個人下來，${label}就不夠了。`, build: id, essential: true })
    }
  }
  if (b.robots < 6 && sh.robots > 0) out.push({ text: '運送機器人', why: '機器人不需生命維持，是早期最划算的勞動力。', transport: 'robots' })
  // 7. Headroom before the next load: keep a margin so new facilities don't brown out the base.
  if (!r.inStorm && !powerQueued && powerSpare < 40) power(false, '電力餘裕不多了。')
  if (!has('reactor') && coreAvail && r.powerGen < r.powerUse + 80) {
    add({ text: '建造小型核分裂堆', why: '現有電源撐不起後續的溫室與工廠，需要穩定的基載電力。', build: 'reactor' })
  }
  // 8. Food, shielding, more fuel.
  if (!has('greenhouse')) add({ text: '建造加壓溫室', why: '自產食物，擺脫對飛船存糧的依賴。', build: 'greenhouse', essential: true })
  if (pop > plannedShield) add({ text: '建造覆土屏蔽', why: `${pop - Math.min(pop, r.shielding)} 人每 sol 承受未屏蔽的輻射，劑量會累積成致癌風險。`, build: 'berm' })
  // A second (third when the ark is nearly dry) fuel plant, if there is water to spare for it.
  const fuelPlants = count('sabatier')
  const sabatierWater = g.buildingDef('sabatier').consumes?.water ?? 0
  if (sh.stock.methalox < 1000 && fuelPlants >= 1 && fuelPlants < (sh.stock.methalox < 300 ? 3 : 2) && !queued.some(d => d.id === 'sabatier')
    && b.buildings.some(x => x.def === 'pad') && r.net.water > sabatierWater + 0.3) {
    add({ text: '加蓋 Sabatier 燃料廠', why: `方舟號甲烷液氧只剩 ${Math.round(sh.stock.methalox)} t，多一座燃料廠，就能把更多地產燃料送回飛船。`, build: 'sabatier' })
  }
  // 9. Industry: build materials locally, and more of it when it is what holds the base back.
  if (afloat && g.canBuild(b, 'mine').includes('海')) {
    // No sea floor in reach: iron out of the water first, magnesium once there is power for it.
    if (!has('ironworks')) add({ text: '建造沉鐵廠', why: '這裡的海太深，採不到熱泉礦。海水裡溶著鐵，溫差電廠抽上來的水就能沉澱出來。', build: 'ironworks', essential: true })
    if (has('ironworks') && b.stock.metals < 25 && count('ironworks') < 3 && !queued.some(d => d.id === 'ironworks')) add({ text: '加蓋沉鐵廠', why: `金屬只剩 ${b.stock.metals.toFixed(1)} t，擴建等的是金屬。`, build: 'ironworks' })
    if (!has('magworks') && b.rates.net.metals < 0.4) add({ text: '建造海水煉鎂廠', why: '從海水煉出鎂，不挑地點，是深海哨站最可靠的金屬來源。', build: 'magworks' })
  }
  if (!has('mine')) add({ text: '建造礦場與冶煉爐', why: '自產金屬，才能不靠飛船繼續擴建。', build: 'mine', essential: true })
  if (!has('chem')) add({ text: '建造化工廠', why: '自產聚合物，用於居住艙與溫室。', build: 'chem', essential: true })
  if (!has('fab')) add({ text: '建造製造廠', why: '自產零件，維修與擴建都需要零件。', build: 'fab', essential: true })
  const industry: [keyof Stock, string, string][] = [['metals', 'mine', '金屬'], ['polymers', 'chem', '聚合物'], ['parts', 'fab', '零件']]
  for (const [k, id, label] of industry) {
    // Decks, floats and beds all come out of the same polymers afloat: that plant is worth crowding the grid for.
    const vital = afloat && k === 'polymers'
    if (count(id) >= 1 && count(id) < (vital ? 8 : 3) && b.buildings.some(x => x.def === id && x.done) && !queued.some(d => d.id === id) && b.stock[k] < 10) {
      add({ text: `加蓋${g.buildingDef(id).name}`, why: `${label}只剩 ${b.stock[k].toFixed(1)} t，擴建等的是${label}。`, build: id, ...(vital ? { essential: true } : {}) })
    }
  }
  // Ice-shell worlds: melt a way down to the ocean, then work its brine.
  if (g.hasBuildingDef('borehole') && unlockedEarly('borehole') && !has('borehole') && !g.canBuild(b, 'borehole').includes('冰殼太厚')) {
    add({ text: `建造${g.buildingDef('borehole').name}`, why: '這裡的冰殼夠薄，可以一路熔穿到海洋。觸及海洋後就能從海水提取金屬和碳。', build: 'borehole' })
  }
  if (g.hasBuildingDef('seawater') && b.ocean && g.state.ocean?.choice !== 'protect' && count('seawater') < 2 && !queued.some(d => d.id === 'seawater')) {
    add({ text: `建造${g.buildingDef('seawater').name}`, why: '鑽孔已經通到海洋，海水裡溶著這顆星球最缺的金屬和碳。', build: 'seawater' })
  }
  // Credits need something to buy; an outpost with a road can count on its neighbours' workshops first.
  if (regimeOf(b).paid && goodsDemand(b) > goodsMade(b) && buyPower(b) < 0.9 && !queued.some(d => d.id === 'workshop')) {
    add({ text: `${has('workshop') ? '加蓋' : '建造'}生活工坊`, why: '大家領了點數，卻買不到東西，幹勁和信任都會下滑。', build: 'workshop', essential: true })
  }
  // 10. Growing out of the ark's supply.
  if ((sh.embryos > 0 || b.embryos > 0) && !has('gestation')) add({ text: '建造人工子宮實驗室', why: '把胚胎培育成新一代殖民者。', build: 'gestation' })
  if (sh.embryos > 0 && has('gestation') && b.embryos < 40) out.push({ text: '運送胚胎', why: '讓人工子宮保持滿載。', transport: 'embryos' })
  // Ground-built robots, then ground-made electronics.
  const unlocked = unlockedEarly
  if (unlocked('robotworks') && !has('robotworks')) add({ text: '建造機器人組裝廠', why: '在地面自己組裝機器人，不必等方舟的生產線。', build: 'robotworks' })
  if (unlocked('cleanroom') && !has('cleanroom')) add({ text: '建造無塵電子廠', why: '自產精密電子模組，製造廠與機器人組裝廠就不再依賴方舟。', build: 'cleanroom' })
  // Once the shipyard is up, the bigger outposts start flying cargo to it.
  if (g.state.yard && (!g.state.yard.complete || g.state.yard.miner)) {
    if (unlocked('launchpad') && !has('launchpad')) add({ text: '建造重型發射場', why: '把材料直接送上軌道船塢，不必等方舟的登陸艇。', build: 'launchpad' })
    if (unlocked('massdriver') && !has('massdriver')) add({ text: '建造質量投射器', why: '不燒燃料，把金屬和水大量射上船塢。需要很多電力。', build: 'massdriver' })
  }
  // Out of hands and nothing else to do: more people is the answer, so beds come next.
  if (shortHands && !out.some(a => a.build === 'habitat') && room < 6) {
    add({ text: '加蓋居住艙', why: '人手都在顧設施，沒有人能建造了。多一些床位，就能接更多人下來幫忙。', build: 'habitat' })
  }
  if (out.length === 0) add({ text: '建造溫室氣體工廠', why: '基礎已經穩固，可以開始長期的地球化工程。', build: 'pfc' })
  // The ark has landed: nothing comes down from orbit any more, so no shipping suggestions.
  if (g.state.ship.landed) return out.filter(a => !a.transport)
  return out
}
