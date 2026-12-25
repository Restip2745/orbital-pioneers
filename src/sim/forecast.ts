/**
 * What the ark's AGI expects of a decision, from what the colony knows (never from hidden truth),
 * with how sure it is and why. It informs and suggests; the commander decides.
 */
import type { Game } from './game'
import { OUTPOST_STORES, PERSON, STOCK_NAMES } from './game'
import type { ArkLandingCheck } from './landing'
import { LAND_ELEV, nextPass } from './comms'
import { reconPreview } from './recon'
import type { BaseState, Mission, Stranded, TransportPayload } from './state'

export interface Forecast {
  text: string
  sure: 'high' | 'mid' | 'low'
  why: string
}

const LIFE = ['oxygen', 'water', 'food'] as const
/** Beyond this many sols a number says nothing. */
const FAR = 400
const sols = (v: number) => (v < 10 ? v.toFixed(1) : String(Math.round(v)))
const pct = (v: number) => `${Math.round(v * 100)}%`
/** Chance of a safe landing; the complement of the rounded risk shown beside it. */
const safe = (risk: number) => `${100 - Math.round(risk * 100)}%`
const known = (g: Game, col: number, row: number) => g.tileView(col, row).surveyed

/** The life-support stock that runs out first at the present rates, with what a delivery adds. Null = none is falling. */
export function firstToRunOut(b: BaseState, p?: TransportPayload): { k: typeof LIFE[number]; sols: number } | null {
  const people = p ? p.colonists + p.crew : 0
  let first: { k: typeof LIFE[number]; sols: number } | null = null
  for (const k of LIFE) {
    const use = people * PERSON[k] - b.rates.net[k]
    if (use <= 1e-6) continue
    const left = (b.stock[k] + (p?.stock[k] ?? 0)) / use
    if (!first || left < first.sols) first = { k, sols: left }
  }
  return first
}

/** How long an outpost's stores last. */
function supplies(g: Game, b: BaseState, lead: string, p?: TransportPayload): Forecast {
  const f = firstToRunOut(b, p)
  const rough = g.state.crisis || b.rates.inStorm
  const n = f?.sols ?? FAR
  return {
    text: !f ? `${lead}氧氣、水和食物都沒有在減少。`
      : n >= FAR ? `${lead}維生物資至少能撐 ${FAR} sol。`
        : `${lead}${STOCK_NAMES[f.k]}會最先用完，大約撐 ${sols(n)} sol。`,
    sure: rough ? 'low' : n < 40 ? 'high' : n < 150 || n >= FAR ? 'mid' : 'low',
    why: rough ? '風暴或危機期間，產量隨時會變。' : n < 40 ? '依據是現在的存量和收支。' : '時間越長，故障和天氣越難算準。',
  }
}

/** A delivery (requests, building material, ordinary transport): the outpost afterwards, and the ark's fuel. */
export function forecastDelivery(g: Game, b: BaseState, p: TransportPayload): Forecast {
  const f = supplies(g, b, `送到之後，「${b.name}」的`, p)
  const e = g.landerEstimate(b.col, b.row, g.payloadMass(p))
  const left = g.state.ship.stock.methalox - e.total
  const trip = g.landerEstimate(b.col, b.row, 0).total
  const fuel = left < 0 ? '方舟的燃料不夠飛這一趟。' : `方舟的燃料還夠空艇再往返 ${Math.floor(left / Math.max(0.1, trip))} 趟。`
  if (g.basePopulation(b) + p.colonists + p.crew < 1) return { text: `那裡沒有人要維生。${fuel}`, sure: 'high', why: '依據是登陸艇的燃料計算。' }
  return { ...f, text: `${f.text}${fuel}` }
}

/** An outpost asks for a decision: only worth a word when its stores are short. */
export function forecastStores(g: Game, b: BaseState): Forecast | null {
  const f = g.basePopulation(b) > 0 ? firstToRunOut(b) : null
  return f && f.sols < 40 ? supplies(g, b, `做決定時請一併考慮：「${b.name}」的`) : null
}

export function forecastProbe(g: Game, col: number, row: number): Forecast | null {
  if (known(g, col, row)) return null
  return {
    text: `探測器有九成機會傳回資料。現在估計的登陸風險是 ${pct(g.landingRisk(col, row))}，有了地面資料才能確定。`,
    sure: 'high', why: '同型探測器的故障率很清楚，地面本身還是未知。',
  }
}

export function forecastRecon(g: Game, col: number, row: number, robots: number, roles: string[], stay: number): Forecast | null {
  if (robots + roles.length < 1) return null
  const pv = reconPreview(g, col, row, robots, roles, stay)
  const risk = g.landingRisk(col, row) * pv.traits.landingMul
  const storm = g.knownStormAt(col, row, g.hasWeatherSat ? 3 : 1)
  return {
    text: `平安著陸的機會約 ${safe(risk)}，${stay} sol 內大概能查完 ${pv.tiles} 個區域。${storm ? '但風暴正在接近，我建議等它過去。' : ''}`,
    sure: storm ? 'low' : known(g, col, row) ? 'high' : 'mid',
    why: storm ? '風暴的路徑會變。' : known(g, col, row) ? '這裡的地面已經確認過。' : '地面還沒確認，坡度和承載力是從軌道估的。',
  }
}

export function forecastOutpost(g: Game, col: number, row: number, people: number): Forecast {
  const air = people > 0 ? OUTPOST_STORES.oxygen / (people * PERSON.oxygen) : 0
  const sure = known(g, col, row)
  return {
    text: `平安著陸的機會約 ${safe(g.landingRisk(col, row))}。${people > 0
      ? `套件裡的氧氣夠 ${people} 人用 ${air >= FAR ? `${FAR} sol 以上` : `約 ${sols(air)} sol`}，要在那之前開始自己製氧。`
      : '只有機器人的話，不必擔心氧氣。'}`,
    sure: sure ? 'high' : 'mid',
    why: sure ? '這裡的地面已經確認過。' : '地面還沒確認。先派探測器，我會更有把握。',
  }
}

export function forecastRescue(g: Game, st: Stranded): Forecast {
  const e = g.rescueEstimate(st)
  const pass = nextPass(g, e.site.col, e.site.row, LAND_ELEV)
  const arrive = pass === null ? null : ((pass - g.state.t) / 3600 + g.tier.lander.descentHours) * 3600 / g.solSeconds
  const left = (st.until - g.state.t) / g.solSeconds
  const people = st.crew + st.colonists > 0
  if (arrive === null) return { text: '照現在的軌道，登陸艇到不了那裡。要先調整軌道傾角。', sure: 'high', why: '軌道算得很準。' }
  return {
    text: `現在出發，約 ${arrive.toFixed(1)} sol 後抵達，平安著陸的機會約 ${safe(e.site.risk)}。${!people ? '' : left > arrive ? `那時避難艙還有 ${sols(left - arrive)} sol 的餘裕。` : '恐怕趕不上避難艙的極限。'}`,
    sure: g.knownStormAt(e.site.col, e.site.row, 1) ? 'low' : known(g, e.site.col, e.site.row) ? 'high' : 'mid',
    why: g.knownStormAt(e.site.col, e.site.row, 1) ? '那一帶有風暴，登陸艇可能要等。' : known(g, e.site.col, e.site.row) ? '軌道和地面都清楚。' : '會合地點的地面還沒確認。',
  }
}

/** A storm is coming at a recon team: can they sit it out? */
export function forecastStorm(g: Game, m: Mission): Forecast | null {
  if (!m.supplyUntil) return null
  const have = (m.supplyUntil - g.state.t) / g.solSeconds
  const [lo, hi] = g.planet.storms?.sols ?? [15, 60]
  const people = m.payload.crew + m.payload.colonists > 0
  return {
    text: !people ? '隊上只有機器人，留下來不會有人員傷亡，但登陸艇會被困到風暴離開。'
      : have >= hi ? `這裡的風暴通常持續 ${lo}–${hi} sol，補給還有 ${sols(Math.max(0, have))} sol，撐得過去。`
        : `這裡的風暴通常持續 ${lo}–${hi} sol，補給只剩 ${sols(Math.max(0, have))} sol。我建議撤退。`,
    sure: have < lo || !people ? 'high' : g.hasWeatherSat ? 'mid' : 'low',
    why: have < lo || !people ? '就算是最短的風暴也一樣。' : g.hasWeatherSat ? '氣象衛星一直看著它，但它何時離開仍不確定。' : '沒有氣象衛星，我只有經過上空時看得到它。',
  }
}

export function forecastArkLanding(g: Game, c: ArkLandingCheck): Forecast {
  const spare = g.state.ship.hydrogen - c.prop
  return {
    text: `平安著陸的機會約 ${safe(c.risk)}，落地時液氫剩 ${Math.max(0, Math.round(spare)).toLocaleString()} t。降落之後我會繼續在基地運作，但看不到整顆星球了。`,
    sure: 'mid', why: '軌道和地面都算得準，但方舟從來沒有穿過大氣降落。',
  }
}
