/**
 * Bringing the ark down. The ark was built for space, not for landing, but
 * on a small, low-gravity world its nuclear-thermal engine can just about
 * set it down, if it is light enough and has the hydrogen.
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
import { condition } from './saga'

/** Lowest ark condition that can survive the descent. */
export const LAND_MIN_CONDITION = 0.3
/** Steepest ground the ark can settle on, degrees. */
export const ARK_MAX_SLOPE = 6
/** Weakest ground that will carry it. */
export const ARK_MIN_BEARING = 0.45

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
  // Deorbit and touchdown: nearly the whole orbital speed, the thin air helps little; 5 % for the hover and margins.
  const dv = circularSpeed(g.planet, s.orbit.altKm) * 1.05
  const prop = massT * (1 - Math.exp(-dv / (g.tier.ship.isp * 9.81)))
  const i = row * TILE_COLS + col
  const tr = g.terrain.tiles[i]
  const known = s.surveyed[i] === 1
  const risk = known ? 0.02 + (tr.slopeDeg > 4 ? 0.05 : 0) : 0.25
  let why = ''
  if (sh.landed) why = '方舟已經降落了。'
  else if (g.baseAt(col, row)) why = '這個區域已經有哨站，方舟需要一片空地。'
  else if (!known) why = '這個區域還沒有實地勘查過，地面承載力不明。先派偵查隊。'
  else if (tr.slopeDeg > ARK_MAX_SLOPE) why = `坡度 ${tr.slopeDeg.toFixed(1)}° 太陡，方舟需要 ${ARK_MAX_SLOPE}° 以下的平地。`
  else if (tr.bearing < ARK_MIN_BEARING) why = '地面承載力不足，撐不住方舟的重量。'
  else if (tr.polarCap) why = '方舟不能降落在極冠的冰上。'
  else if (condition(g) < LAND_MIN_CONDITION) why = `船況只剩 ${Math.round(condition(g) * 100)}%，結構撐不過下降。先大修到 ${Math.round(LAND_MIN_CONDITION * 100)}% 以上。`
  else if (s.missions.length) why = '還有登陸艇在外面執行任務，等它們回來。'
  else if (sh.hydrogen < prop) why = `液氫不夠：需要 ${Math.ceil(prop)} t，只有 ${Math.floor(sh.hydrogen)} t。把貨物和人先送下去、減輕方舟重量，可以少用一些。`
  const warn: string[] = []
  const people = sh.crew + sh.stasis
  const foodSols = sh.stock.food / Math.max(1e-6, people * 0.0006)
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
  const woken = g.wakeAll()
  const hard = g.roll(c.risk)
  const name = g.uniqueBaseName(`${g.tier.ship.name}基地`)
  const b = g.foundBase(col, row, name, sh.crew + woken, sh.robots, { ...sh.stock })
  b.ark = true
  b.auto = false
  b.level = 2
  b.embryos = sh.embryos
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
    sh.condition = Math.max(0, condition(g) - 0.3)
    const lost = Math.max(1, Math.round(b.adults * 0.05))
    b.adults = Math.max(0, b.adults - lost)
    g.log('bad', `${g.tier.ship.name}重落地：一側著陸腿折斷，船體受損，${lost} 人罹難。`, { to: `b:${b.id}`, who: '船長|大副', say: `我們落地了……但落得很重。有 ${lost} 個人沒能撐過去。` })
  } else {
    g.log('good', `${g.tier.ship.name}在 ${g.tileName(col, row)} 平穩著陸，成為「${name}」。`, { to: `b:${b.id}`, who: '船長|大副', say: `著陸成功。從現在起，${g.tier.ship.name}就是地面上的一座城。` })
  }
  const c0 = Terrain.center(col, row)
  g.onEvent('arkLanded', { col, row, lat: c0.lat, lon: c0.lon })
  return ''
}
