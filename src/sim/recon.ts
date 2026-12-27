import type { Game } from './game'
import { weatherAt } from './weather'
import { PERSON } from './game'
import { TILE_COLS, TILE_ROWS } from './terrain'
import type { FindKind, Mission } from './state'
import type { Person } from './roster'

/**
 * Recon teams in the field: the survey spreads out from the landing site as
 * the team works (centre, the ring of 8, then the ring of 16), each member's
 * trade shapes how fast and how safely, and the ground may hide something
 * worth settling on.
 */

export type ReconRole = 'geo' | 'chem' | 'med' | 'pilot' | 'eng' | 'supply' | 'lead'

export const ROLE_INFO: Record<ReconRole, { label: string; effect: string }> = {
  geo: { label: '地質', effect: '調查速度 +60%，找到冰脈與礦脈的機會大增' },
  chem: { label: '化學', effect: '調查速度 +30%，環境研究速度加倍' },
  med: { label: '醫療', effect: '受傷不致命，補給耗盡後多撐 2 sol' },
  pilot: { label: '駕駛', effect: '登陸風險減半；走陸路時車速 +25%' },
  eng: { label: '工程', effect: '機器人故障率 −70%，機器人效率 +25%' },
  supply: { label: '補給', effect: '補給消耗 −25%' },
  lead: { label: '指揮', effect: '全隊效率 +10%' },
}

export function reconRole(role: string): ReconRole | null {
  if (/地質/.test(role)) return 'geo'
  if (/化學/.test(role)) return 'chem'
  if (/醫/.test(role)) return 'med'
  if (/駕駛|領航/.test(role)) return 'pilot'
  if (/工程|技師|系統/.test(role)) return 'eng'
  if (/補給/.test(role)) return 'supply'
  if (/船長|大副/.test(role)) return 'lead'
  return null
}

export const FIND_INFO: Record<FindKind, { name: string; effect: string; icon: string; color: string }> = {
  lavaTube: { name: '熔岩管', effect: '天然輻射屏蔽：在這裡建的哨站，所有居民都算有屏蔽', icon: 'shield', color: '#ffb36b' },
  iceVein: { name: '淺層冰脈', effect: '冰礦產量 +50%', icon: 'water', color: '#8fe3ff' },
  oreVein: { name: '高品位礦脈', effect: '金屬產量 +50%', icon: 'metal', color: '#ffd36b' },
}

export const SURVEY = {
  humanWork: 1,
  robotWork: 0.5,
  /** Work per tile: the landing site, the ring of 8, the ring of 16. Already-mapped ground only needs a look around. */
  cost: [2, 1.5, 2.5],
  mappedCost: 0.3,
  findChance: 0.45,
  /** Per sol of work after the area is done, chance to turn up a missed find on each tile. */
  deepSearch: 0.04,
  injuryPerSol: 0.004,
  injuryFatal: 0.3,
  robotFailPerSol: 0.02,
  /** Fraction of the surface dose that gets through the lander cabin and suits. */
  doseFactor: 0.5,
  repairParts: 0.1,
}

export interface TeamTraits {
  roles: ReconRole[]
  humanWork: number
  robotWork: number
  lead: number
  findMul: number
  research: number
  supplyMul: number
  graceSols: number
  robotFail: number
  landingMul: number
  medic: boolean
}

export function teamTraits(roles: string[], humans: number): TeamTraits {
  const rs = roles.map(reconRole).filter((r): r is ReconRole => !!r)
  const has = (r: ReconRole) => rs.includes(r)
  let humanWork = 0, research = 0
  for (let i = 0; i < humans; i++) {
    const r = reconRole(roles[i] ?? '')
    humanWork += SURVEY.humanWork * (r === 'geo' ? 1.6 : r === 'chem' ? 1.3 : 1)
    research += r === 'chem' ? 1 : 0.5
  }
  return {
    roles: rs,
    humanWork,
    robotWork: SURVEY.robotWork * (has('eng') ? 1.25 : 1),
    lead: has('lead') ? 1.1 : 1,
    findMul: (has('geo') ? 1.8 : 1) * (humans === 0 ? 0.5 : 1),
    research,
    supplyMul: has('supply') ? 0.75 : 1,
    graceSols: has('med') ? 2 : 0,
    robotFail: SURVEY.robotFailPerSol * (has('eng') ? 0.3 : 1),
    landingMul: has('pilot') ? 0.5 : 1,
    medic: has('med'),
  }
}

/** The humans on a mission, from the roster. */
export function missionTeam(g: Game, m: Mission): Person[] {
  return (g.state.roster ?? []).filter(p => p.loc === `m${m.id}` && p.kind === 'human')
}

export function missionTraits(g: Game, m: Mission): TeamTraits {
  return teamTraits(missionTeam(g, m).map(p => p.role), m.payload.crew)
}

/** Survey order around a landing site: centre, ring of 8, ring of 16. */
export function surveyOrder(col: number, row: number): { col: number; row: number; ring: number }[] {
  const out: { col: number; row: number; ring: number }[] = []
  for (let ring = 0; ring <= 2; ring++) {
    for (let dr = -ring; dr <= ring; dr++) for (let dc = -ring; dc <= ring; dc++) {
      if (Math.max(Math.abs(dr), Math.abs(dc)) !== ring) continue
      const r = row + dr
      if (r < 0 || r >= TILE_ROWS) continue
      out.push({ col: (col + dc + TILE_COLS) % TILE_COLS, row: r, ring })
    }
  }
  return out
}

function tileCost(g: Game, t: { col: number; row: number; ring: number }): number {
  return g.state.surveyed[t.row * TILE_COLS + t.col] ? SURVEY.mappedCost : SURVEY.cost[t.ring]
}

function hash01(n: number): number {
  const x = Math.sin(n * 12.9898) * 43758.5453
  return x - Math.floor(x)
}

/** What the ground at a tile really holds (fixed by the seed; most tiles hold nothing). */
export function hiddenFind(g: Game, col: number, row: number): FindKind | null {
  const i = row * TILE_COLS + col
  const tr = g.terrain.tiles[i]
  if (tr.polarCap || tr.liquid) return null
  const h = (k: number) => hash01(g.terrain.seed * 0.001 + i * 131.7 + k * 17.3)
  if (tr.shallowKm !== undefined) {
    // Ocean worlds: a lee the current bends round, cold water closer to the surface, a rich vent field.
    if (tr.shallowKm > 3 && h(1) < 0.07) return 'lavaTube'
    if ((tr.heat ?? 0) > 0.4 && h(2) < 0.12) return 'iceVein'
    if ((tr.vent ?? 0) > 0.4 && tr.shallowKm <= 3 && h(3) < 0.2) return 'oreVein'
    return null
  }
  // On a moon-like world the tubes are where the lava ran: under the dark plains.
  if (h(1) < (tr.mare === undefined ? 0.04 : tr.mare > 0.5 ? 0.12 : 0.01)) return 'lavaTube'
  if ((tr.carbon ?? tr.ice) > 0.3 && h(2) < 0.15) return 'iceVein'
  if (tr.metal > 0.4 && h(3) < 0.15) return 'oreVein'
  return null
}

export function findAt(g: Game, col: number, row: number) {
  return (g.state.finds ?? []).find(f => f.col === col && f.row === row)
}

/** What a planned team would get done, for the launch dialog. */
export function reconPreview(g: Game, col: number, row: number, robots: number, roles: string[], staySols: number, travelSols = 0) {
  const tr = teamTraits(roles, roles.length)
  const rate = (tr.humanWork + robots * tr.robotWork) * tr.lead
  const order = surveyOrder(col, row)
  let work = rate * staySols, tiles = 0
  for (const t of order) {
    const c = tileCost(g, t)
    if (work < c) break
    work -= c
    tiles++
  }
  const supplySols = staySols + travelSols + 3 + tr.graceSols
  const k = roles.length * supplySols * tr.supplyMul
  const radiation = g.terrain.tiles[row * TILE_COLS + col].radiation
  return {
    traits: tr, rate, tiles, total: order.length,
    supplies: { food: PERSON.food * k, oxygen: PERSON.oxygen * k, water: PERSON.water * k },
    supplySols,
    dose: roles.length ? radiation * SURVEY.doseFactor * (staySols + travelSols) : 0,
  }
}

/** Mark a tile mapped and roll for what the team notices there. */
function completeTile(g: Game, m: Mission, t: { col: number; row: number; ring: number }, tr: TeamTraits, order: { ring: number }[]): void {
  const s = g.state
  const i = t.row * TILE_COLS + t.col
  s.surveyed[i] = 1
  s.scan[i] = 1
  m.surveyedN = (m.surveyedN ?? 0) + 1
  g.say(`m:${m.id}`, surveyStepText(g, m, t, order), { merge: `survey:${m.id}` })
  if (g.rng.chance(Math.min(0.95, SURVEY.findChance * tr.findMul))) discover(g, t.col, t.row, m)
}

/** What the team says as each region of the survey is done: one step at a time, rings called out. */
export function surveyStepText(g: Game, m: Mission, t: { col: number; row: number; ring: number }, order: { ring: number }[]): string {
  const n = m.surveyedN ?? 0
  const idx = m.surveyIdx ?? 0
  const ringTotal = order.filter(x => x.ring === t.ring).length
  const ringDone = order.slice(0, idx).filter(x => x.ring === t.ring).length
  const next = order.slice(idx).filter(x => x.ring === t.ring + 1).length
  if (idx >= order.length) return `${g.tileName(t.col, t.row)} 調查完成，整片 ${order.length} 個區域都調查完了！剩下的時間做細部搜查。`
  if (t.ring === 0) return `${m.road ? '停車的' : '著陸點'}這個區域調查完成。接下來往周圍 ${next} 個區域擴展。`
  if (ringDone === ringTotal) return `${g.tileName(t.col, t.row)} 調查完成，內圈 ${ringTotal} 個區域都做完了，目前共 ${n} 個區域。${next ? `開始往外圈 ${next} 個區域推進。` : ''}`
  return `${g.tileName(t.col, t.row)} 調查完成（${t.ring === 1 ? '周圍' : '外圈'}第 ${ringDone} / ${ringTotal} 個區域），目前共 ${n} 個區域。`
}

function discover(g: Game, col: number, row: number, m?: Mission): void {
  const s = g.state
  const kind = hiddenFind(g, col, row)
  if (!kind || findAt(g, col, row)) return
  s.finds ??= []
  s.finds.push({ col, row, kind, t: s.t })
  const f = FIND_INFO[kind]
  g.log('good', `偵查隊在 ${g.tileName(col, row)} 發現${f.name}：${f.effect}。`, m ? { to: [`m:${m.id}`], say: `有發現！${g.tileName(col, row)} 底下是${f.name}。${f.effect}。` } : undefined)
  g.onEvent('find', { col, row, kind })
}

/** Recon teams on the surface: survey, injuries, breakdowns, dose. */
export function stepRecon(g: Game, dtSols: number): void {
  const s = g.state
  if (dtSols <= 0) return
  for (const m of s.missions) {
    if (m.kind !== 'recon' || m.phase !== 'surface') continue
    const tr = missionTraits(g, m)
    const p = m.payload
    const where = g.tileName(m.col, m.row)
    const wx = weatherAt(g, m.col, m.row)
    // Radiation outside the lander.
    if (p.crew > 0) m.dose = (m.dose ?? 0) + g.terrain.tiles[m.row * TILE_COLS + m.col].radiation * SURVEY.doseFactor * wx.dose * dtSols
    // Nobody works outside in a storm or once the stay is over (waiting for lift-off).
    if (g.tileInStorm(m.col, m.row) || s.t >= m.phaseEnd) continue
    const healthy = Math.max(0, p.crew - (m.injured ?? 0))
    if (healthy > 0 && g.rng.chance(healthy * SURVEY.injuryPerSol * dtSols)) {
      if (!tr.medic && g.rng.chance(SURVEY.injuryFatal)) {
        p.crew--
        g.log('bad', `${where} 的偵查隊發生意外，一名隊員罹難。隊上沒有醫療人員。`, { to: [`m:${m.id}`, m.road ? `b:${m.road.home}` : 'ship'], say: `出事了……一名隊員在野外作業時發生意外，我們沒有醫療人員，沒能救回來。` })
      } else {
        m.injured = (m.injured ?? 0) + 1
        g.log('warn', `${where} 的偵查隊有一名隊員受傷，暫停野外工作。${tr.medic ? '隨隊醫療人員已處置。' : ''}`, { to: `m:${m.id}`, say: `一名隊員受傷，先停下野外工作。${tr.medic ? '隨隊醫療人員已經處置了。' : ''}` })
      }
    }
    const working = Math.max(0, p.robots - (m.robotsDown ?? 0))
    if (working > 0 && g.rng.chance(working * tr.robotFail * dtSols)) {
      m.robotsDown = (m.robotsDown ?? 0) + 1
      g.log('warn', `${where} 的偵查隊有一台機器人故障，回到${m.road ? '哨站' : '方舟'}後需要零件維修。`, { to: `m:${m.id}`, say: `一台機器人故障了，只能等回${m.road ? '哨站' : '方舟'}再用零件修。` })
    }
    const hw = p.crew > 0 ? tr.humanWork * Math.max(0, p.crew - (m.injured ?? 0)) / p.crew : 0
    const rate = (hw + Math.max(0, p.robots - (m.robotsDown ?? 0)) * tr.robotWork) * tr.lead * wx.work
    let work = rate * dtSols
    const order = surveyOrder(m.col, m.row)
    m.surveyIdx ??= 0
    m.surveyWork ??= 0
    while (work > 0 && m.surveyIdx < order.length) {
      const t = order[m.surveyIdx]
      const need = tileCost(g, t) - m.surveyWork
      if (work < need) { m.surveyWork += work; work = 0; break }
      work -= need
      m.surveyWork = 0
      m.surveyIdx++
      completeTile(g, m, t, tr, order)
    }
    // Area done: the rest of the stay goes into a closer look.
    if (work > 0) {
      for (const t of order) {
        if (findAt(g, t.col, t.row) || !hiddenFind(g, t.col, t.row)) continue
        if (g.rng.chance(Math.min(0.9, SURVEY.deepSearch * work * tr.findMul))) discover(g, t.col, t.row, m)
      }
    }
  }
}

/** Research the team adds per sol. */
export function reconResearch(g: Game, m: Mission): number {
  const tr = missionTraits(g, m)
  const p = m.payload
  const healthyShare = p.crew > 0 ? Math.max(0, p.crew - (m.injured ?? 0)) / p.crew : 0
  return tr.research * healthyShare + Math.max(0, p.robots - (m.robotsDown ?? 0)) * 0.15
}

/** Back aboard: leftover supplies, dose, repairs. */
export function reconDock(g: Game, m: Mission): void {
  const s = g.state
  const sh = s.ship
  if (m.carried && m.supplyUntil && m.landT !== undefined) {
    const span = Math.max(1, m.supplyUntil - m.landT)
    const left = Math.max(0, Math.min(1, (m.supplyUntil - m.phaseStart) / span))
    sh.stock.food += m.carried.food * left
    sh.stock.oxygen += m.carried.oxygen * left
    sh.stock.water += m.carried.water * left
  }
  const n = m.payload.crew
  if (n > 0 && m.dose) {
    const before = sh.crew
    sh.crewDose = (sh.crewDose * before + (sh.crewDose + m.dose) * n) / Math.max(1, before + n)
  }
  repairRobots(g, m, sh.stock, 'ship')
}

/** Broken-down robots are mended from the parts in store; what can't be is scrapped. */
function repairRobots(g: Game, m: Mission, stock: { parts: number }, to: string): void {
  const down = Math.min(m.robotsDown ?? 0, m.payload.robots)
  if (down <= 0) return
  const fix = Math.min(down, Math.floor(stock.parts / SURVEY.repairParts))
  stock.parts -= fix * SURVEY.repairParts
  m.payload.robots -= down - fix
  g.log(fix < down ? 'warn' : 'info', `故障的 ${down} 台偵查機器人${fix ? `已用 ${(fix * SURVEY.repairParts).toFixed(1)} t 零件修好 ${fix} 台` : ''}${fix < down ? `${fix ? '，' : ''}零件不足，${down - fix} 台報廢` : ''}。`, { to, who: '工程|技師|系統' })
}

/** A team that drove out is back at its outpost: people, robots, leftover supplies and dose. */
export function dockTeam(g: Game, m: Mission): void {
  const s = g.state
  const b = s.bases.find(x => x.id === m.road?.home) ?? s.bases[0]
  if (!b) return
  if (m.carried && m.supplyUntil) {
    const left = Math.max(0, Math.min(1, (m.supplyUntil - s.t) / Math.max(1, m.supplyUntil - m.launchT)))
    for (const k of ['food', 'oxygen', 'water'] as const) b.stock[k] += m.carried[k] * left
  }
  repairRobots(g, m, b.stock, `b:${b.id}`)
  const n = m.payload.crew
  if (n > 0 && m.dose) b.dose += (m.dose * n) / (b.adults + n)
  b.adults += n
  b.robots += m.payload.robots
  g.log('good', `偵查隊回到「${b.name}」：${[n ? `${n} 人` : '', m.payload.robots ? `${m.payload.robots} 台機器人` : ''].filter(Boolean).join('、') || '沒有人回來'}，一共調查了 ${m.surveyedN ?? 0} 個區域。`, { to: [`b:${b.id}`, `m:${m.id}`], say: `偵查隊回來了，這趟調查了 ${m.surveyedN ?? 0} 個區域。` })
}

/** Effects of a find under a base. */
export function findMul(g: Game, col: number, row: number, what: 'ice' | 'metal' | 'carbon'): number {
  const f = findAt(g, col, row)
  if (!f) return 1
  // On an ice-shell world the "vein" is a brine pocket: salts and organics, not more ice.
  // On a methane-sea world it is a bed of organics under the sand.
  if (g.terrain.ocean) return what === 'metal' && f.kind === 'oreVein' ? 1.5 : 1
  if (what === (g.terrain.iceShell || g.terrain.methaneSea ? 'carbon' : 'ice') && f.kind === 'iceVein') return 1.5
  if (what === 'metal' && f.kind === 'oreVein') return 1.5
  return 1
}
