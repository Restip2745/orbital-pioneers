/**
 * Bringing the ark down. The ark was built for space, not for landing. Its
 * heat shield and the thin CO₂ air take off most of the orbital speed; the
 * nuclear-thermal engine does the rest (ARK_ENTRY_ENGINE_SHARE) and the
 * touchdown, if the ark is light enough and has the hydrogen. Fully loaded on
 * arrival it isn't: the methalox, cargo and people have to go down first.
 *
 * It is a one-way trip: the ark becomes a large ground base under the
 * player's direct command (its reactor, habitats, shielding and fab lines
 * all keep working), but the colony loses everything the ark did from orbit:
 * mapping, comm passes, lander runs, building satellites. Satellites and the
 * shipyard already up there stay.
 */
import type { Game } from './game'
import { Terrain, TILE_COLS } from './terrain'
import { circularSpeed } from './orbit'
import { emptyStock } from './state'
import { MODULE_MAP } from '../data/modules'
import { condition } from './saga'

/** Lowest ark condition that can survive the descent. */
export const LAND_MIN_CONDITION = 0.3
/** Steepest ground the ark can settle on, degrees. */
export const ARK_MAX_SLOPE = 6
/** Weakest ground that will carry it. */
export const ARK_MIN_BEARING = 0.45
/** Share of the orbital speed the engine has to kill; the heat shield and the air take the rest. */
export const ARK_ENTRY_ENGINE_SHARE = 0.4

export interface ArkLandingCheck {
  ok: boolean
  /** Why not, or ''. */
  why: string
  dv: number
  /** Hydrogen needed, t. */
  prop: number
  massT: number
  risk: number
  /** Things to sort out first (not blocking). */
  warn: string[]
}

/** Can the ark land on this region now, and what would it cost? */
export function arkLandingCheck(g: Game, col: number, row: number): ArkLandingCheck {
  const s = g.state
  const sh = s.ship
  const massT = g.shipMass()
  // Deorbit, entry behind the heat shield, then the engine for the last of the speed and the hover.
  const dv = circularSpeed(g.planet, s.orbit.altKm) * (g.planet.arkEntryShare ?? ARK_ENTRY_ENGINE_SHARE)
  const prop = massT * (1 - Math.exp(-dv / (g.tier.ship.isp * 9.81)))
  const i = row * TILE_COLS + col
  const tr = g.terrain.tiles[i]
  const known = s.surveyed[i] === 1
  const sea = g.terrain.ocean
  // Entry adds its own risk: a 3,000-tonne hull behind a shield it was never tested with.
  const risk = known ? 0.04 + (tr.slopeDeg > 4 ? 0.05 : 0) + (sea ? 0.02 * Math.max(0, (tr.waveM ?? 0) - 2) : 0) : 0.25
  let why = ''
  if (sh.landed) why = '方舟已經降落了。'
  else if (g.baseAt(col, row)) why = '這個區域已經有哨站，方舟需要一片空地。'
  else if (sea && !sh.modules.some(id => MODULE_MAP.get(id)?.seaLanding)) why = '方舟沒有在海上降落的能力。先在軌道上造一套海上降落模組，落海後它會展開浮筒把船身扶正。'
  else if (sea && g.stormOver(col, row)) why = '那片海正在氣旋底下，浪太大，方舟會翻覆。'
  else if (!known) why = '這個區域還沒有實地勘查過，地面承載力不明。先派偵查隊。'
  else if (tr.slopeDeg > ARK_MAX_SLOPE) why = `坡度 ${tr.slopeDeg.toFixed(1)}° 太陡，方舟需要 ${ARK_MAX_SLOPE}° 以下的平地。`
  else if (tr.bearing < ARK_MIN_BEARING) why = '地面承載力不足，撐不住方舟的重量。'
  else if (tr.polarCap) why = '方舟不能降落在極冠的冰上。'
  else if (tr.liquid) why = '方舟不能降落在甲烷海上。'
  else if (g.uninhabitable(col, row)) why = `${g.uninhabitable(col, row)}，方舟也一樣。`
  else if (condition(g) < LAND_MIN_CONDITION) why = `船況只剩 ${Math.round(condition(g) * 100)}%，結構撐不過下降。先大修到 ${Math.round(LAND_MIN_CONDITION * 100)}% 以上。`
  else if (s.missions.length) why = '還有登陸艇在外面執行任務，等它們回來。'
  else if (sh.hydrogen < prop) why = `液氫不夠：需要 ${Math.ceil(prop)} t，只有 ${Math.floor(sh.hydrogen)} t。把貨物和人先送下去、減輕方舟重量，可以少用一些。`
  const warn: string[] = []
  // Sleepers who stay in their pods on the ground don't eat yet.
  const people = sh.crew + (g.planet.arkPodsLand ? 0 : sh.stasis)
  const foodSols = sh.stock.food / Math.max(1e-6, people * 0.0006)
  const waterSols = sh.stock.water / Math.max(1e-6, people * 0.0005)
  if (people > 0 && waterSols < 60) warn.push(`方舟的水只夠 ${people} 人用 ${Math.floor(waterSols)} sol，降落點附近要先有冰層開採或哨站供水。`)
  if (people > 0 && foodSols < 60) warn.push(`方舟的存糧只夠 ${people} 人吃 ${Math.floor(foodSols)} sol，休眠者降落後全部醒來，要先在附近備好溫室或糧食。`)
  if (!s.ship.facilities.some(id => g.tier.orbital.find(o => o.id === id)?.robotEfficiency) && s.bases.length) warn.push('沒有通訊中繼衛星：降落後各哨站只能靠地面中繼塔和方舟基地聯絡。')
  return { ok: !why, why, dv, prop, massT, risk, warn }
}

/** Land the ark here. Irreversible. Returns '' or why it can't. */
export function landArk(g: Game, col: number, row: number): string {
  const c = arkLandingCheck(g, col, row)
  if (!c.ok) return c.why
  const s = g.state
  const sh = s.ship
  sh.hydrogen -= c.prop
  // Everyone in the stasis pods is woken on the ground: the pods were never meant to land.
  // Unless the crew braced them for it (a world where landing early is the plan): then they keep running on the reactor.
  const asleep = g.planet.arkPodsLand ? sh.stasis : 0
  sh.stasis -= asleep
  const woken = g.wakeAll()
  const hard = g.roll(c.risk)
  const name = g.uniqueBaseName(`${g.tier.ship.name}基地`)
  const b = g.foundBase(col, row, name, sh.crew + woken, sh.robots, { ...sh.stock })
  b.ark = true
  b.auto = false
  b.level = 2
  b.embryos = sh.embryos
  if (asleep) b.stasis = asleep
  b.items = { ...sh.items }
  // The ark's hull replaces the kit's core and solar wing.
  b.buildings = [{ uid: s.nextId++, def: 'arkhull', progress: 1, done: true, broken: false }]
  sh.crew = 0
  sh.robots = 0
  sh.embryos = 0
  sh.stasis = 0
  sh.stock = emptyStock()
  sh.items = {}
  sh.fabQueue = []
  sh.probes = 0
  sh.outpostKits = 0
  sh.landed = { baseId: b.id, t: s.t, col, row }
  g.computeRates(b, 0)
  if (hard) {
    sh.landed.hard = true
    sh.condition = Math.max(0, condition(g) - 0.3)
    const lost = Math.max(1, Math.round(b.adults * 0.05))
    b.adults = Math.max(0, b.adults - lost)
    g.log('bad', `${g.tier.ship.name}重落地：${g.terrain.ocean ? '一側浮筒破裂' : '一側著陸腿折斷'}，船體受損，${lost} 人罹難。`, { to: `b:${b.id}`, who: '船長|大副', say: `我們落地了……但落得很重。有 ${lost} 個人沒能撐過去。` })
  } else {
    g.log('good', `${g.tier.ship.name}在 ${g.tileName(col, row)} 平穩著陸，成為「${name}」。`, { to: `b:${b.id}`, who: '船長|大副', say: `著陸成功。從現在起，${g.tier.ship.name}就是地面上的一座城。` })
  }
  const c0 = Terrain.center(col, row)
  g.onEvent('arkLanded', { col, row, lat: c0.lat, lon: c0.lon })
  return ''
}
