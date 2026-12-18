import { lockReason } from './hinterland'
import type { Game, TileView } from './game'
import { FUEL_RUN_MIN_GAIN, ITEMS, PERSON, STOCK_NAMES } from './game'
import { TILE_COLS, TILE_ROWS } from './terrain'
import type { BaseState, Stock } from './state'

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
  if ((v.slopeDeg ?? 0) > c.maxSlopeDeg) blockers.push(`坡度約 ${v.slopeDeg!.toFixed(0)}°，超過登陸艇上限 ${c.maxSlopeDeg}°`)
  if ((v.radiation ?? 0) > c.maxRadiation) blockers.push('地表輻射超過居住艙耐受上限')
  if (v.bearing !== undefined && v.bearing < c.minBearing) blockers.push(`地基承載力只有 ${pct(v.bearing)}，會下陷`)

  let score: number
  const solar = clamp01(Math.cos(v.lat))
  const metal = v.metal ?? 0
  const flat = clamp01(1 - (v.slopeDeg ?? c.maxSlopeDeg) / c.maxSlopeDeg)
  if (g.terrain.iceShell) {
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
  if (v.toxicity !== undefined) {
    score -= 0.12 * v.toxicity
    factors.push({ label: '土壤毒性', value: 1 - v.toxicity, text: `過氯酸鹽 ${pct(v.toxicity)}，影響溫室與健康` })
  } else unknowns.push('土壤毒性')
  if (v.bearing === undefined) unknowns.push('地基承載力')
  if (v.iceDepthM === undefined && !g.terrain.iceShell) unknowns.push('冰層深度')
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
  let powerSpare = r.powerGen - r.powerUse
    + queued.reduce((a, d) => a + (d.solarPeakKw ?? 0) * r.solarFactor + Math.max(0, d.power ?? 0) + Math.min(0, d.power ?? 0), 0)
  let shortHands = false
  const unlockedEarly = (id: string) => !lockReason(g, b, g.buildingDef(id))
  const add = (a: Advice) => {
    if (a.build) {
      // Facilities this world doesn't have (e.g. no greenhouse-gas factory on an airless ice world).
      if (!g.hasBuildingDef(a.build)) return
      const def = g.buildingDef(a.build)
      if (!a.urgent && !a.essential && def.staff > 0 && freeHands - def.staff < reserve) { shortHands = true; return }
      if (!a.urgent && !a.essential && (def.power ?? 0) < 0 && powerSpare + (def.power ?? 0) < 0) return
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
        prev.waitingFor!.push(def.name)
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
      powerSpare += (def.power ?? 0) + (def.solarPeakKw ?? 0) * r.solarFactor
    }
    out.push(a)
  }
  // Ice-shell worlds: under a thin shell the ocean's warmth is the cheapest steady power.
  const heatOk = g.hasBuildingDef('thermal') && !g.canBuild(b, 'thermal').includes('冰殼太厚')
  const power = (urgent: boolean, why: string) => {
    if (heatOk && (g.tile(b.col, b.row).heat ?? 0) >= 0.25) {
      add({ text: `建造${g.buildingDef('thermal').name}`, why: `${why}這裡冰殼薄，溫差熱機日夜都能穩定發電。`, build: 'thermal', urgent })
      return
    }
    // Methane-sea worlds: rivers where there are any, otherwise reactor cores, then slow wind turbines.
    if (g.hasBuildingDef('hydro') && (g.tile(b.col, b.row).flow ?? 0) >= 0.3 && !g.canBuild(b, 'hydro').includes('甲烷海')) {
      add({ text: `建造${g.buildingDef('hydro').name}`, why: `${why}這裡的河流逕流夠大，水力站日夜都能發電。`, build: 'hydro', urgent })
      return
    }
    const coreAvail = (sh.items.reactorCore ?? 0) + (b.items.reactorCore ?? 0) > 0
    if (!coreAvail && g.hasBuildingDef('wind') && g.buildingDef('solar').hidden) {
      add({ text: `建造${g.buildingDef('wind').name}`, why: `${why}這裡陽光太弱，風力機雖然小，到哪都能蓋。`, build: 'wind', urgent })
      return
    }
    add(coreAvail
      ? { text: '建造小型核分裂堆', why: `${why}核分裂堆提供 ${g.buildingDef('reactor').power} kW 穩定電力，不受夜晚與沙塵暴影響。`, build: 'reactor', urgent }
      : { text: '加蓋太陽能陣列', why: `${why}電力不足時工業設施會降載，生命維持也可能失效。`, build: 'solar', urgent })
  }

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
  if (!r.inStorm && !powerQueued && r.powerGen < r.powerUse) power(true, '電力不足。')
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
  if (!has('pad')) add({ text: '建造登陸墊', why: '消除登陸風險，並讓登陸艇能在地面加注回程燃料。', build: 'pad', essential: true })
  if (!has('sabatier')) add({ text: '建造 Sabatier 燃料廠', why: '地產甲烷液氧：登陸艇在地面加注回程燃料，每趟省下近 30 t 飛船燃料，盈餘還能送回飛船。', build: 'sabatier', essential: true })
  // 6. Beds for the people still asleep on the ark: more people means more hands.
  const room = r.housing - pop - g.incomingPeople(b.id)
  if (sh.stasis > 0 && plannedHousing - pop - g.incomingPeople(b.id) < 6) {
    add({ text: '加蓋居住艙', why: `居住容量快滿了，船上還有 ${sh.stasis} 人在休眠。`, build: 'habitat' })
  }
  if (sh.stasis > 0 && room >= 6) {
    // Only as many as the base can feed and give air to: otherwise grow life support first.
    const n = Math.min(room, g.tier.lander.passengers)
    const lacking = more.filter(([k]) => r.net[k] - n * PERSON[k as 'food' | 'oxygen' | 'water'] < 0)
    if (!lacking.length) out.push({ text: '喚醒並運送殖民者', why: `還有 ${room} 個床位，人越多建造越快。`, transport: 'people' })
    for (const [, id, label] of lacking) {
      if (!queued.some(d => d.id === id)) add({ text: `加蓋${g.buildingDef(id).name}`, why: `再接 ${n} 個人下來，${label}就不夠了。`, build: id, essential: true })
    }
  }
  if (b.robots < 6 && sh.robots > 0) out.push({ text: '運送機器人', why: '機器人不需生命維持，是早期最划算的勞動力。', transport: 'robots' })
  // 7. Headroom before the next load: keep a margin so new facilities don't brown out the base.
  if (!r.inStorm && !powerQueued && powerSpare < 40) power(false, '電力餘裕不多了。')
  if (!has('reactor') && r.powerGen < r.powerUse + 80) {
    add({ text: '建造小型核分裂堆', why: '太陽能撐不起後續的溫室與工廠，需要穩定的基載電力。', build: 'reactor' })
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
  if (!has('mine')) add({ text: '建造礦場與冶煉爐', why: '自產金屬，才能不靠飛船繼續擴建。', build: 'mine', essential: true })
  if (!has('chem')) add({ text: '建造化工廠', why: '自產聚合物，用於居住艙與溫室。', build: 'chem', essential: true })
  if (!has('fab')) add({ text: '建造製造廠', why: '自產零件，維修與擴建都需要零件。', build: 'fab', essential: true })
  const industry: [keyof Stock, string, string][] = [['metals', 'mine', '金屬'], ['polymers', 'chem', '聚合物'], ['parts', 'fab', '零件']]
  for (const [k, id, label] of industry) {
    if (count(id) >= 1 && count(id) < 3 && b.buildings.some(x => x.def === id && x.done) && !queued.some(d => d.id === id) && b.stock[k] < 10) {
      add({ text: `加蓋${g.buildingDef(id).name}`, why: `${label}只剩 ${b.stock[k].toFixed(1)} t，擴建等的是${label}。`, build: id })
    }
  }
  // Ice-shell worlds: melt a way down to the ocean, then work its brine.
  if (g.hasBuildingDef('borehole') && unlockedEarly('borehole') && !has('borehole') && !g.canBuild(b, 'borehole').includes('冰殼太厚')) {
    add({ text: `建造${g.buildingDef('borehole').name}`, why: '這裡的冰殼夠薄，可以一路熔穿到海洋。觸及海洋後就能從海水提取金屬和碳。', build: 'borehole' })
  }
  if (g.hasBuildingDef('seawater') && b.ocean && g.state.ocean?.choice !== 'protect' && count('seawater') < 2 && !queued.some(d => d.id === 'seawater')) {
    add({ text: `建造${g.buildingDef('seawater').name}`, why: '鑽孔已經通到海洋，海水裡溶著這顆星球最缺的金屬和碳。', build: 'seawater' })
  }
  // 10. Growing out of the ark's supply.
  if ((sh.embryos > 0 || b.embryos > 0) && !has('gestation')) add({ text: '建造人工子宮實驗室', why: '把胚胎培育成新一代殖民者。', build: 'gestation' })
  if (sh.embryos > 0 && has('gestation') && b.embryos < 40) out.push({ text: '運送胚胎', why: '讓人工子宮保持滿載。', transport: 'embryos' })
  // Ground-built robots, then ground-made electronics.
  const unlocked = unlockedEarly
  if (unlocked('robotworks') && !has('robotworks')) add({ text: '建造機器人組裝廠', why: '在地面自己組裝機器人，不必等方舟的生產線。', build: 'robotworks' })
  if (unlocked('cleanroom') && !has('cleanroom')) add({ text: '建造無塵電子廠', why: '自產精密電子模組，製造廠與機器人組裝廠就不再依賴方舟。', build: 'cleanroom' })
  // Once the shipyard is up, the bigger outposts start flying cargo to it.
  if (g.state.yard && !g.state.yard.complete) {
    if (unlocked('launchpad') && !has('launchpad')) add({ text: '建造重型發射場', why: '把材料直接送上軌道船塢，不必等方舟的登陸艇。', build: 'launchpad' })
    if (unlocked('massdriver') && !has('massdriver')) add({ text: '建造質量投射器', why: '不燒燃料，把金屬和水大量射上船塢。需要很多電力。', build: 'massdriver' })
  }
  // Out of hands and nothing else to do: more people is the answer, so beds come next.
  if (shortHands && !out.some(a => a.build === 'habitat') && room < 6) {
    add({ text: '加蓋居住艙', why: '人手都在顧設施，沒有人能建造了。多一些床位，就能接更多人下來幫忙。', build: 'habitat' })
  }
  if (out.length === 0) add({ text: '建造溫室氣體工廠', why: '基礎已經穩固，可以開始長期的地球化工程。', build: 'pfc' })
  return out
}
