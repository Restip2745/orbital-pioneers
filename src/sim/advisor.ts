import { lockReason } from './hinterland'
import type { Game, TileView } from './game'
import { FUEL_RUN_MIN_GAIN, ITEMS, STOCK_NAMES } from './game'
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
  if ((v.slopeDeg ?? 0) > c.maxSlopeDeg) blockers.push(`坡度約 ${v.slopeDeg!.toFixed(0)}°，超過登陸艇上限 ${c.maxSlopeDeg}°`)
  if ((v.radiation ?? 0) > c.maxRadiation) blockers.push('地表輻射超過居住艙耐受上限')
  if (v.bearing !== undefined && v.bearing < c.minBearing) blockers.push(`地基承載力只有 ${pct(v.bearing)}，會下陷`)

  // Water: ice signal, discounted by depth once known.
  const depthF = v.iceDepthM === undefined ? 0.8 : clamp01(8 / Math.max(1, v.iceDepthM))
  const water = clamp01((v.ice ?? 0) * (0.4 + 0.6 * depthF) * 1.25)
  factors.push({
    label: '水源', value: water,
    text: v.iceDepthM === undefined ? `水冰訊號 ${pct(v.ice ?? 0)}，冰層深度未知` : `水冰訊號 ${pct(v.ice ?? 0)}，冰層深 ${v.iceDepthM.toFixed(1)} m`,
  })
  // Solar: day/night-averaged sunlight falls with cos(latitude).
  const solar = clamp01(Math.cos(v.lat))
  factors.push({ label: '日照', value: solar, text: `緯度 ${Math.abs(v.lat * 57.3).toFixed(0)}°，太陽能約為赤道的 ${pct(solar)}` })
  const metal = v.metal ?? 0
  factors.push({ label: '金屬礦', value: metal, text: `金屬礦豐度 ${pct(metal)}` })
  const flat = clamp01(1 - (v.slopeDeg ?? c.maxSlopeDeg) / c.maxSlopeDeg)
  factors.push({ label: '平坦度', value: flat, text: `坡度約 ${(v.slopeDeg ?? 0).toFixed(1)}°` })
  const warm = clamp01(((v.temperatureK ?? 200) - 170) / 80)
  factors.push({ label: '溫度', value: warm, text: `地表約 ${Math.round((v.temperatureK ?? 200) - 273.15)} °C，越冷越耗電保溫` })

  let score = water * w.water + solar * w.solar + metal * w.metal + flat * w.flat + warm * w.warmth
  if (v.toxicity !== undefined) {
    score -= 0.12 * v.toxicity
    factors.push({ label: '土壤毒性', value: 1 - v.toxicity, text: `過氯酸鹽 ${pct(v.toxicity)}，影響溫室與健康` })
  } else unknowns.push('土壤毒性')
  if (v.bearing === undefined) unknowns.push('地基承載力')
  if (v.iceDepthM === undefined) unknowns.push('冰層深度')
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
  /** Names of buildings waiting on this delivery. */
  waitingFor?: string[]
  /** Ids of buildings waiting on this delivery. */
  waitingIds?: string[]
}

/** Ordered suggestions for what a base should do next. */
export function baseAdvice(g: Game, b: BaseState): Advice[] {
  const out: Advice[] = []
  const r = b.rates
  const has = (id: string) => b.buildings.some(x => x.def === id) || !!b.plan?.includes(id)
  // Count what is already under construction so the same need isn't answered twice.
  const queued = b.buildings.filter(x => !x.done).map(x => g.buildingDef(x.def))
  const plannedShield = r.shielding + queued.reduce((a, d) => a + (d.shielding ?? 0), 0)
  const plannedHousing = r.housing + queued.reduce((a, d) => a + (d.housing ?? 0), 0)
  const powerQueued = queued.some(d => (d.power ?? 0) > 0 || (d.solarPeakKw ?? 0) > 0)
  const pop = g.basePopulation(b)
  const sh = g.state.ship
  const add = (a: Advice) => {
    if (a.build) {
      const why = g.canBuild(b, a.build)
      if (why) {
        // Can't build yet for lack of materials: turn it into one shipping
        // suggestion that collects every building waiting on a delivery.
        const def = g.buildingDef(a.build)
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
    }
    out.push(a)
  }


  for (const k of ['oxygen', 'water', 'food'] as (keyof Stock)[]) {
    if (r.net[k] < 0 && b.stock[k] / -r.net[k] < 40) {
      out.push({ text: `運送${STOCK_NAMES[k]}救急`, why: `${STOCK_NAMES[k]}只夠約 ${Math.floor(b.stock[k] / -r.net[k])} sol。`, transport: 'life', urgent: true })
    }
  }
  // Overcrowding: morale and work suffer, so more housing comes right after life support.
  if (pop > plannedHousing) {
    add({ text: '加蓋居住艙', why: `${pop} 人擠在 ${r.housing} 人的空間裡，士氣和效率都在下降。`, build: 'habitat', urgent: true })
  }
  // The ship is running low on lander fuel and the base has some to spare.
  // Only when the trip pays: an empty lander burns about 10 t going down.
  const exportable = g.fuelExportable(b)
  const gain = g.fuelRunGain(b)
  if (sh.stock.methalox < 800 && gain >= FUEL_RUN_MIN_GAIN) {
    out.push({ text: '派空載登陸艇回收燃料', why: `方舟號只剩 ${Math.round(sh.stock.methalox)} t 甲烷液氧，基地可回送約 ${Math.floor(exportable)} t，扣掉下降耗用淨得約 ${Math.floor(gain)} t。`, transport: 'fuel', urgent: sh.stock.methalox < 150 })
  }
  // Ship fuel is the colony's lifeline: add fuel plants while it is low.
  const fuelPlants = b.buildings.filter(x => x.def === 'sabatier').length
  if (sh.stock.methalox < 1000 && fuelPlants >= 1 && fuelPlants < 4 && !queued.some(d => d.id === 'sabatier') && b.buildings.some(x => x.def === 'pad')) {
    add({ text: '加蓋 Sabatier 燃料廠', why: `方舟號甲烷液氧只剩 ${Math.round(sh.stock.methalox)} t，多一座燃料廠，就能把更多地產燃料送回飛船。`, build: 'sabatier' })
  }
  // A producer exists but can't keep up: build another one.
  const more: [keyof Stock, string, string][] = [['water', 'icemine', '水'], ['oxygen', 'atmo', '氧氣'], ['food', 'greenhouse', '食物']]
  for (const [k, id, label] of more) {
    if (r.net[k] < 0 && b.buildings.some(x => x.def === id && x.done) && !queued.some(d => d.id === id)) {
      add({ text: `加蓋${g.buildingDef(id).name}`, why: `${label}每 sol 淨消耗 ${(-r.net[k]).toFixed(2)} t，現有設施跟不上。`, build: id, urgent: b.stock[k] / -r.net[k] < 60 })
    }
  }
  // Judge power by clear-sky output: a dust storm passes, and arrays built for it sit idle afterwards.
  if (r.powerGen < r.powerUse && !powerQueued && !r.inStorm) {
    const coreAvail = (sh.items.reactorCore ?? 0) + (b.items.reactorCore ?? 0) > 0
    add(coreAvail
      ? { text: '建造小型核分裂堆', why: '電力不足。核分裂堆提供 100 kW 穩定電力，不受夜晚與沙塵暴影響。', build: 'reactor', urgent: true }
      : { text: '加蓋太陽能陣列', why: '電力不足時工業設施會降載，生命維持也可能失效。', build: 'solar', urgent: true })
  }
  if (!has('atmo')) add({ text: '建造大氣處理機', why: '前哨沒有製氧能力，氧氣庫存會先用完。', build: 'atmo' })
  if (!has('icemine')) add({ text: '建造冰層開採機', why: '水是生命維持、溫室與燃料廠的原料。', build: 'icemine' })
  if (!has('reactor') && r.powerGen < r.powerUse + 80) {
    add({ text: '建造小型核分裂堆', why: '太陽能撐不起後續的溫室與工廠，需要穩定的基載電力。', build: 'reactor' })
  }
  if (!has('pad')) add({ text: '建造登陸墊', why: '消除登陸風險，並讓登陸艇能在地面加注回程燃料。', build: 'pad' })
  if (!has('sabatier')) add({ text: '建造 Sabatier 燃料廠', why: '地產甲烷液氧：登陸艇在地面加注回程燃料，每趟省下近 30 t 飛船燃料，盈餘還能送回飛船。', build: 'sabatier' })
  if (!has('greenhouse')) add({ text: '建造加壓溫室', why: '自產食物，擺脫對飛船存糧的依賴。', build: 'greenhouse' })
  if (pop > plannedShield) add({ text: '建造覆土屏蔽', why: `${pop - Math.min(pop, r.shielding)} 人每 sol 承受未屏蔽的輻射，劑量會累積成致癌風險。`, build: 'berm' })
  const room = r.housing - pop - g.incomingPeople(b.id)
  if (pop <= plannedHousing && sh.stasis > 0 && plannedHousing - pop - g.incomingPeople(b.id) < 6) {
    add({ text: '加蓋居住艙', why: `居住容量快滿了，船上還有 ${sh.stasis} 人在休眠。`, build: 'habitat' })
  }
  if (sh.stasis > 0 && room >= 6) {
    out.push({ text: '喚醒並運送殖民者', why: `還有 ${room} 個床位，人越多建造越快。`, transport: 'people' })
  }
  if (b.robots < 6 && sh.robots > 0) out.push({ text: '運送機器人', why: '機器人不需生命維持，是早期最划算的勞動力。', transport: 'robots' })
  if (!has('mine')) add({ text: '建造礦場與冶煉爐', why: '自產金屬，才能不靠飛船繼續擴建。', build: 'mine' })
  if (!has('chem')) add({ text: '建造化工廠', why: '自產聚合物，用於居住艙與溫室。', build: 'chem' })
  if (!has('fab')) add({ text: '建造製造廠', why: '自產零件，維修與擴建都需要零件。', build: 'fab' })
  if ((sh.embryos > 0 || b.embryos > 0) && !has('gestation')) add({ text: '建造人工子宮實驗室', why: '把胚胎培育成新一代殖民者。', build: 'gestation' })
  if (sh.embryos > 0 && has('gestation') && b.embryos < 40) out.push({ text: '運送胚胎', why: '讓人工子宮保持滿載。', transport: 'embryos' })
  // Growing out of the ark's supply: ground-built robots, then ground-made electronics.
  const unlocked = (id: string) => !lockReason(g, b, g.buildingDef(id))
  if (unlocked('robotworks') && !has('robotworks')) add({ text: '建造機器人組裝廠', why: '在地面自己組裝機器人，不必等方舟的生產線。', build: 'robotworks' })
  if (unlocked('cleanroom') && !has('cleanroom')) add({ text: '建造無塵電子廠', why: '自產精密電子模組，製造廠與機器人組裝廠就不再依賴方舟。', build: 'cleanroom' })
  // Once the shipyard is up, the bigger outposts start flying cargo to it.
  if (g.state.yard && !g.state.yard.complete) {
    if (unlocked('launchpad') && !has('launchpad')) add({ text: '建造重型發射場', why: '把材料直接送上軌道船塢，不必等方舟的登陸艇。', build: 'launchpad' })
    if (unlocked('massdriver') && !has('massdriver')) add({ text: '建造質量投射器', why: '不燒燃料，把金屬和水大量射上船塢。需要很多電力。', build: 'massdriver' })
  }
  if (out.length === 0) add({ text: '建造溫室氣體工廠', why: '基礎已經穩固，可以開始長期的地球化工程。', build: 'pfc' })
  return out
}
