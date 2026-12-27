/**
 * Recon teams that leave from an outpost over the ground. Once the ark has
 * landed there are no landers to fly a team down, so it drives out in
 * pressurised rovers (work boats on an ocean world), surveys the area like any
 * other recon team (sim/recon.ts) and drives home again.
 *
 * Such a team is a 'recon' mission with `road` set, in phase 'drive', then
 * 'surface', then 'return'. Everything here is about the way there and back.
 */
import type { Game, Result } from './game'
import { WHO, STOCK_NAMES, emptyPayload } from './game'
import { crisisDef } from './crisis'
import { angularDistance, dirFromLatLon, latLonFromDir } from './geo'
import { seaPos } from './ocean'
import { SURVEY, dockTeam, missionTraits, reconPreview } from './recon'
import { standing } from './setup'
import type { BaseState, Mission, RoadTrip } from './state'
import { TILE_COLS, Terrain } from './terrain'
import { weatherAt } from './weather'

const ok = (msg = ''): Result => ({ ok: true, msg })
const fail = (msg: string): Result => ({ ok: false, msg })

export const ROAD_RECON = {
  /** How far from home a team may set up, km: as far as pioneers go. */
  maxKm: 1200,
  /** Across open ground, km/sol: the same crawl as a pioneer team's. */
  speedKm: 150,
  /** A driver aboard picks a better line. */
  driver: 1.25,
  /** Seats and robot racks in one team's rovers. */
  seats: 8,
  robots: 12,
  /** Rovers for this many teams at each outpost. */
  teams: 2,
  /** People who have to stay at the outpost. */
  stay: 2,
  /** Heading home through a storm, in their own wheel tracks. */
  stormSpeed: 0.5,
  /** Food and air for this many sols of delays on the road, besides a recon team's usual margin. */
  delays: 3,
  /** Out of supplies: chance per sol that someone dies. */
  starve: 0.4,
}

type LatLon = { lat: number; lon: number }
const kmBetween = (g: Game, a: LatLon, b: LatLon) => angularDistance(a.lat, a.lon, b.lat, b.lon) * g.planet.radiusKm

/** Where the rovers are now. */
export function roverPos(m: Mission): LatLon {
  const r = m.road!
  if (m.phase === 'surface') return Terrain.center(m.col, m.row)
  const k = r.km > 0 ? Math.min(1, r.done / r.km) : 1
  const p = dirFromLatLon(r.a.lat, r.a.lon), q = dirFromLatLon(r.b.lat, r.b.lon)
  const w = angularDistance(r.a.lat, r.a.lon, r.b.lat, r.b.lon)
  if (w < 1e-6) return r.b
  const s1 = Math.sin((1 - k) * w), s2 = Math.sin(k * w)
  return latLonFromDir(p[0] * s1 + q[0] * s2, p[1] * s1 + q[1] * s2, p[2] * s1 + q[2] * s2)
}

const teamsOut = (g: Game, b: BaseState) => g.state.missions.filter(m => m.road?.home === b.id).length

/** Outposts a team could drive out from to this region, nearest first. */
export function reconOrigins(g: Game, col: number, row: number): { base: BaseState; km: number }[] {
  const to = Terrain.center(col, row)
  return standing(g)
    .map(base => ({ base, km: kmBetween(g, seaPos(base), to) }))
    .filter(x => x.km <= ROAD_RECON.maxKm && !x.base.sea?.move && (x.base.robots > 0 || x.base.adults > ROAD_RECON.stay))
    .sort((a, b) => a.km - b.km)
}

export function roadReconPlan(g: Game, baseId: number, col: number, row: number, robots: number, roles: string[], staySols: number) {
  const b = g.state.bases.find(x => x.id === baseId)
  const km = b ? kmBetween(g, seaPos(b), Terrain.center(col, row)) : 0
  const speed = ROAD_RECON.speedKm * (reconPreview(g, col, row, robots, roles, staySols).traits.roles.includes('pilot') ? ROAD_RECON.driver : 1)
  /** One way, sols. */
  const sols = km / speed
  // Food and air for the way there and back too.
  const pv = reconPreview(g, col, row, robots, roles, staySols, sols * 2 + ROAD_RECON.delays)
  const crew = roles.length
  let why = ''
  if (!b || b.setup) why = '找不到出發的哨站。'
  else if (b.sea?.move) why = `「${b.name}」正在搬遷，到了再派人出去。`
  else if (robots < 0 || crew + robots < 1) why = '偵查隊至少要一個成員。'
  else if (g.liquid(col, row)) why = '這裡是甲烷海，探測車開不進去。'
  else if (km > ROAD_RECON.maxKm) why = `距離 ${Math.round(km)} km，超過探測車的行程上限 ${ROAD_RECON.maxKm} km。`
  else if (teamsOut(g, b) >= ROAD_RECON.teams) why = `「${b.name}」的探測車都派出去了，等一支偵查隊回來。`
  else if (crew > ROAD_RECON.seats) why = `探測車只有 ${ROAD_RECON.seats} 個座位。`
  else if (robots > ROAD_RECON.robots) why = `探測車最多載 ${ROAD_RECON.robots} 台機器人。`
  else if (robots > b.robots) why = `「${b.name}」沒有那麼多機器人。`
  else if (crew > 0 && b.adults - crew < ROAD_RECON.stay) why = `「${b.name}」至少要留 ${ROAD_RECON.stay} 人。`
  else for (const k of ['food', 'oxygen', 'water'] as const) if (b.stock[k] < pv.supplies[k]) { why = `「${b.name}」的${STOCK_NAMES[k]}不夠偵查隊帶出去。`; break }
  return { km, speed, sols, pv, why }
}

export function launchRoadRecon(g: Game, baseId: number, col: number, row: number, robots: number, crewIds: number[], staySols: number): Result {
  const s = g.state
  const team = g.peopleAt(baseId).filter(p => crewIds.includes(p.id))
  const plan = roadReconPlan(g, baseId, col, row, robots, team.map(p => p.role), staySols)
  if (plan.why) return fail(plan.why)
  const b = s.bases.find(x => x.id === baseId)!
  for (const k of ['food', 'oxygen', 'water'] as const) b.stock[k] -= plan.pv.supplies[k]
  b.adults -= team.length
  b.robots -= robots
  const m: Mission = {
    id: s.nextId++, kind: 'recon', col, row, phase: 'drive', launchT: s.t, phaseStart: s.t, phaseEnd: s.t + plan.sols * g.solSeconds,
    from: [0, 0, 0], payload: { ...emptyPayload(), crew: team.length, robots }, ascentProp: 0,
    staySols, carried: plan.pv.supplies, supplyUntil: s.t + plan.pv.supplySols * g.solSeconds,
    road: { home: b.id, a: { ...seaPos(b) }, b: Terrain.center(col, row), km: plan.km, done: 0, speedKm: plan.speed },
  }
  s.missions.push(m)
  for (const p of team) { p.loc = `m${m.id}`; p.since = s.t }
  const who = [team.length ? `${team.length} 人` : '', robots ? `${robots} 台機器人` : ''].filter(Boolean).join('、')
  g.log('info', `「${b.name}」派出偵查隊（${who}）開探測車前往 ${g.tileName(col, row)}，單程約 ${plan.sols.toFixed(1)} sol，停留 ${staySols} sol。`,
    { to: [`b:${b.id}`, `m:${m.id}`], who: WHO.pilot, say: `偵查隊出發：${who}，目標 ${g.tileName(col, row)}，約 ${plan.sols.toFixed(1)} sol 後抵達。` })
  return ok()
}

/** Sols the way home takes from where the team is, on an ordinary day. */
export function solsHome(g: Game, m: Mission): number {
  const b = g.state.bases.find(x => x.id === m.road!.home)
  return b ? kmBetween(g, roverPos(m), seaPos(b)) / m.road!.speedKm : 0
}

/** Turn for home from wherever the team is. */
export function headHome(g: Game, m: Mission, why: 'done' | 'recalled' | 'supplies'): void {
  const s = g.state, r = m.road!
  const at = roverPos(m)
  const b = s.bases.find(x => x.id === r.home)
  const surveyed = m.surveyedN ?? 0
  const reason = { done: '預定的停留時間到了', recalled: '收到，提前撤退', supplies: '補給只夠開回去，得提前走' }[why]
  const work = m.phase === 'surface' ? `這趟一共調查了 ${surveyed} 個區域。` : ''
  g.log(surveyed && why === 'done' ? 'good' : 'info', `偵查隊${why === 'done' ? '結束停留' : why === 'recalled' ? '提前撤離' : '因補給有限提前折返'}，${m.phase === 'surface' ? `在 ${g.tileName(m.col, m.row)} 一帶完成 ${surveyed} 個區域的地面調查，` : ''}開車返回「${b?.name ?? '哨站'}」。`,
    { to: [`m:${m.id}`, `b:${r.home}`], who: WHO.pilot, say: `${reason}。${work}全員上車，開回「${b?.name ?? '哨站'}」。` })
  const to = b ? seaPos(b) : r.a
  Object.assign(r, { a: at, b: { ...to }, km: kmBetween(g, at, to), done: 0 } satisfies Partial<RoadTrip>)
  m.phase = 'return'
  m.phaseStart = s.t
  m.phaseEnd = s.t + (r.km / r.speedKm) * g.solSeconds
  m.stormHold = false
}

/** Teams on the road: driving, waiting out storms, arriving, coming home. */
export function stepRoadRecon(g: Game, dtSols: number): void {
  const s = g.state
  if (dtSols <= 0) return
  const crisis = s.crisis?.phase === 'warn' && crisisDef(g)?.globalStorm ? s.crisis : undefined
  for (const m of s.missions.filter(x => x.road)) {
    const r = m.road!, p = m.payload
    const at = roverPos(m), tile = Terrain.tileAt(at.lat, at.lon)
    const storm = g.tileInStorm(tile.col, tile.row)
    const left = ((m.supplyUntil ?? Infinity) - s.t) / g.solSeconds
    // A planet-wide storm is known well ahead: ask while there is still time to get home.
    if (crisis && m.phase !== 'return' && !m.stormWarned && s.t >= crisis.start - (solsHome(g, m) + 2) * g.solSeconds) {
      m.stormWarned = true
      ;(s.stormAlerts ??= []).push(m.id)
      g.interrupted = true
    }
    if (left < 0 && p.crew > 0 && g.roll(Math.min(1, ROAD_RECON.starve * dtSols))) {
      p.crew--
      g.log('bad', `${g.tileName(tile.col, tile.row)} 的偵查隊補給耗盡，一名隊員罹難。`, { to: [`m:${m.id}`, `b:${r.home}`] })
    }
    if (p.crew + p.robots <= 0) {
      s.missions = s.missions.filter(x => x !== m)
      g.log('bad', `前往 ${g.tileName(m.col, m.row)} 的偵查隊全員罹難。`, { to: `b:${r.home}` })
      continue
    }
    const short = p.crew > 0 && left < solsHome(g, m) * (storm ? 1.8 : 1.25) + 1
    if (m.phase === 'surface') {
      if (short) headHome(g, m, 'supplies')
      else if (s.t < m.phaseEnd) m.stormHold = false
      else if (!storm) headHome(g, m, 'done')
      else m.stormHold = true
      continue
    }
    // The outpost may have been towed on since (ocean worlds): steer for where it is now.
    if (m.phase === 'return') {
      const b = s.bases.find(x => x.id === r.home)
      if (b && kmBetween(g, r.b, seaPos(b)) > 1) Object.assign(r, { a: at, b: { ...seaPos(b) }, km: kmBetween(g, at, seaPos(b)), done: 0 })
    }
    const wx = weatherAt(g, tile.col, tile.row)
    if (p.crew > 0) m.dose = (m.dose ?? 0) + g.terrain.tiles[tile.row * TILE_COLS + tile.col].radiation * SURVEY.doseFactor * wx.dose * dtSols
    const held = storm && m.phase === 'drive'
    if (held && !m.stormHold) g.log('warn', `前往 ${g.tileName(m.col, m.row)} 的偵查隊遇上沙塵暴，停在原地等待。補給還能撐 ${Math.max(0, left).toFixed(1)} sol。`, { to: `m:${m.id}`, say: '前面是沙塵暴，我們先停車等待。' })
    if (!held && m.stormHold) g.log('info', '偵查隊重新上路。', { to: `m:${m.id}`, say: '沙塵暴過去了，重新上路。' })
    m.stormHold = held
    if (m.phase === 'drive' && short) { headHome(g, m, 'supplies'); continue }
    const speed = r.speedKm * wx.travel * (storm ? (held ? 0 : ROAD_RECON.stormSpeed) : 1)
    r.done += speed * dtSols
    m.phaseEnd = s.t + (Math.max(0, r.km - r.done) / (speed || r.speedKm)) * g.solSeconds
    if (r.done < r.km) continue
    if (m.phase === 'drive') arrive(g, m)
    else {
      s.missions = s.missions.filter(x => x !== m)
      dockTeam(g, m)
    }
  }
}

function arrive(g: Game, m: Mission): void {
  const s = g.state
  m.phase = 'surface'
  m.phaseStart = s.t
  m.phaseEnd = s.t + (m.staySols ?? 5) * g.solSeconds
  m.landT = s.t
  m.stormHold = false
  const where = g.tileName(m.col, m.row)
  g.log('good', `偵查隊開抵 ${where}，開始環境研究。`, { to: [`m:${m.id}`, `b:${m.road!.home}`], who: WHO.pilot, say: `到 ${where} 了！先從停車的這個區域開始調查。${missionTraits(g, m).medic ? '醫療人員也準備好了。' : ''}` })
}
