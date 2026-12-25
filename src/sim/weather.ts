/**
 * Everyday weather over any place at any time.
 *
 * It is a pure function of the seed, the place and the clock: slowly changing
 * noise that drifts round the planet, read by each world's own rule
 * (data/weather.ts). So nothing needs saving, old saves simply have weather,
 * the clouds seen from orbit are the ones that rain on an outpost, and a
 * forecast is a look at the same field a few sols on, blurred by how far
 * ahead it is and whether there is a weather satellite.
 */
import { studied } from './research'
import { WEATHER, type AirState, type PlanetWeather, type WeatherKind } from '../data/weather'
import { liveCrisis } from './crisis'
import type { Game } from './game'
import { hasLongNight, sunPhase } from './longnight'
import { DEG, angularDistance, dirFromLatLon } from './geo'
import { inertialToFixed, sunFixed } from './orbit'
import { Noise3, hashSeed } from './rng'
import type { BaseState } from './state'
import { TILE_COLS, TILE_ROWS, Terrain } from './terrain'

/** A landing pad's beacons and wind walls let landers fly in this much worse weather. */
export const PAD_MARGIN = 0.3
/** Panels never get dirtier than this. */
const MAX_SOIL = 0.35
/** An outpost that runs itself wipes its panels once this much light is lost. */
const AUTO_CLEAN = 0.1
export const CLEANING = { laborMul: 0.85, sols: 2 }
/** Orbital period of the moon that flexes an ice shell, sols. */
const TIDE_SOLS = 7.3
const HOUR = 3600

export interface Weather {
  kind: WeatherKind
  /** How strong it is, 0–1. */
  k: number
  /** A big storm overhead (game.ts stepStorms). */
  storm: boolean
  /** At the surface now: the region's climate, the season, the air mass, the hour and what the sky does to them. */
  tempK: number
  /** The part of it that comes from the hour of the day. */
  swingK: number
  windMs: number
  /** Direction the wind blows toward, degrees from north. */
  windDeg: number
  /** Multipliers on what an outpost gets and needs (1 = an average day). */
  solar: number
  turbine: number
  river: number
  heat: number
  work: number
  travel: number
  dose: number
  /** Moisture and wind of the air itself, 0–1 (for the picture). */
  w: number
  v: number
}

interface Field { n: Noise3; n2: Noise3; def: PlanetWeather; kinds: Map<string, WeatherKind>; cache: Map<number, Weather>; bucket: number; climate: Map<number, Climatology> }
const fields = new WeakMap<Game, Field>()

function field(g: Game): Field {
  let f = fields.get(g)
  if (!f) {
    const def = WEATHER[g.state.planetId]
    f = {
      n: new Noise3(hashSeed(g.state.seed + ':wx')), n2: new Noise3(hashSeed(g.state.seed + ':wx2')),
      def, kinds: new Map(def.kinds.map(x => [x.id, x])), cache: new Map(), bucket: -1, climate: new Map(),
    }
    fields.set(g, f)
  }
  return f
}

export const weatherDef = (g: Game): PlanetWeather => field(g).def

/** Noise is bell-shaped; this spreads it evenly over 0–1, so a threshold of 0.9 means one day in ten. */
const even = (x: number, sd: number) => 1 / (1 + Math.exp((-1.7 * x) / sd))
const mix = (to: number | undefined, k: number) => 1 + ((to ?? 1) - 1) * k

/** Moisture and wind anywhere on the globe (also painted as clouds by the scene). */
export function airAt(g: Game, lat: number, lon: number, t: number): { w: number; v: number } {
  const f = field(g)
  const sols = t / g.solSeconds
  const [x, y, z] = dirFromLatLon(lat, lon - f.def.driftDeg * DEG * sols)
  // Weather systems are flatter than they are wide; the pattern changes as the sample point moves through the noise.
  const e = sols * f.def.pace
  return {
    w: even(f.n.fbm(x * 2.3 + e, y * 3.1 + 40, z * 2.3 - 17, 3), 0.215),
    v: even(f.n2.fbm(x * 2.1 - 9, y * 2.7 + e * 1.15, z * 2.1 + 31, 3), 0.215),
  }
}

/** The star's activity, the same for the whole planet. */
function starAt(g: Game, t: number): number {
  return even(field(g).n2.fbm((t / g.solSeconds) * 0.42, 71.3, 12.7, 2), 0.2)
}

/** Phase of the year, −1..1: 1 at the closest approach and northern midsummer (0 where there are no seasons). */
export function seasonPhase(g: Game, t = g.state.t): number {
  const d = field(g).def
  return d.yearSols ? Math.cos((2 * Math.PI * (t / g.solSeconds - d.peakSol)) / d.yearSols) : 0
}

/** Name of the season at a latitude, or '' on a world without seasons. */
export function seasonName(g: Game, lat: number, t = g.state.t): string {
  const d = field(g).def
  if (!d.yearSols) return ''
  const turn = ((((t / g.solSeconds - d.peakSol) / d.yearSols + (lat < 0 ? 0.5 : 0)) % 1) + 1) % 1
  return ['夏', '秋', '冬', '春'][Math.floor(((turn + 0.125) % 1) * 4)] + '季'
}

/** Sine of the sun's height over a place. */
export function sunHeight(g: Game, lat: number, lon: number, t: number): number {
  if (g.planet.tidalLock) return g.terrain.sunAtLatLon(lat, lon)
  const sun = sunFixed(g.planet)
  const s = inertialToFixed(g.planet, sun, t)
  const d = dirFromLatLon(lat, lon)
  return (s[0] * d[0] + s[1] * d[1] + s[2] * d[2]) / Math.hypot(...sun)
}

/**
 * What the sky does to the surface temperature. Cloud and dust keep the sun off
 * by day and the warmth in by night; falling rain and snow cool the ground.
 * On an airless world the sky does nothing.
 */
function underSky(d: PlanetWeather, kind: WeatherKind, k: number, tempK: number, swingK: number): { tempK: number; swingK: number } {
  const lid = 1 - 0.6 * k * Math.max(kind.cloud ?? 0, d.airK ? Math.min(1, (kind.haze ?? 0) / 8) : 0)
  let out = tempK - swingK * (1 - lid)
  const wet = kind.precip === 'rain' || kind.precip === 'methane' || kind.precip === 'snow'
  let cool = wet ? 0.4 * d.airK * k * (kind.rate ?? 0) : 0
  // Water that still falls as rain has not frozen.
  if (kind.precip === 'rain') cool = Math.min(cool, Math.max(0, out - 273.5))
  out -= cool
  return { tempK: out, swingK: swingK * lid }
}

/** Weather from the field alone: no storms, no crisis. `blur` shifts the air for an uncertain forecast. */
function ordinary(g: Game, col: number, row: number, t: number, blur?: { w: number; v: number }): Weather {
  const f = field(g), d = f.def
  const { lat, lon } = Terrain.center(col, row)
  const tile = g.tile(col, row)
  const sols = t / g.solSeconds
  const clamp = (x: number) => Math.max(0, Math.min(1, x))
  const air = airAt(g, lat, lon, t)
  const w = clamp(air.w + (blur?.w ?? 0)), v = clamp(air.v + (blur?.v ?? 0))
  const dir = dirFromLatLon(lat, lon)
  const c = d.airK ? 2 * even(f.n.fbm(dir[0] * 1.6 + 90, dir[1] * 1.6 - sols * 0.17, dir[2] * 1.6 + 8, 2), 0.24) - 1 : 0
  const year = seasonPhase(g, t)
  const season = year * Math.sin(lat)
  const sun = sunHeight(g, lat, lon, t)
  const anomaly = d.airK * c + d.seasonK * season
  const mean = tile.temperatureK + g.state.climate.temperatureK - g.planet.temperatureK + anomaly
  const swing = Math.max(Math.min(0, (d.floorK ?? 0) - mean), d.dayK * Math.max(-1, Math.min(1, sun * 1.6)))
  const tempK = mean + swing
  const a: AirState = {
    w, v, c, season: year * Math.sign(lat) * Math.min(1, Math.abs(lat) / (40 * DEG)), peri: year, absLat: Math.abs(lat) / DEG, sun,
    up: hasLongNight(g) ? sunPhase(g, { col, row }, t).up : sun > 0,
    star: g.planet.airless || g.planet.tidalLock ? starAt(g, t) : 0,
    dawn: !g.planet.tidalLock && sun > -0.35 && sun < 0.22 && sunHeight(g, lat, lon, t + HOUR) > sun,
    tempK, tide: 0.5 + 0.5 * Math.cos((2 * Math.PI * sols) / TIDE_SOLS), tile, band: g.terrain.bandSin,
  }
  const [id, k] = d.pick(a)
  const kind = f.kinds.get(id)!
  // Rivers answer to the last few sols of rain, not to this hour's.
  const river = g.terrain.methaneSea ? 0.7 + 0.6 * (w + airAt(g, lat, lon, t - g.solSeconds).w + airAt(g, lat, lon, t - 2 * g.solSeconds).w) / 3 : 1
  const turn = f.n2.noise(dir[0] * 1.3 + sols * 0.12, dir[1] * 1.3, dir[2] * 1.3 + 55)
  return {
    kind, k, storm: false, ...underSky(d, kind, k, tempK, swing), w, v,
    windMs: d.windMs[0] + (d.windMs[1] - d.windMs[0]) * v ** 1.6,
    // Mostly along the drift; on a tidally locked world, from the night side to the day side.
    windDeg: (g.planet.tidalLock ? sunward(g, lat, lon) : d.driftDeg > 0 ? 90 : 0) + turn * 70,
    solar: mix(kind.solar, k), turbine: (0.75 + 0.5 * v) * mix(kind.wind, k), river,
    heat: Math.max(0.75, Math.min(1.4, 1 - d.heatPerK * anomaly)),
    work: mix(kind.work, k), travel: mix(kind.travel, k), dose: mix(kind.dose, k),
  }
}

/** Compass bearing toward the star's fixed point. */
function sunward(g: Game, lat: number, lon: number): number {
  const s = (g.planet.tidalLock?.substellarLonDeg ?? 0) * DEG
  const east = Math.sin(s - lon), north = -Math.cos(s - lon) * Math.sin(lat)
  return Math.atan2(east, north) / DEG
}

/** The storm over a place: its look from data/weather.ts, its effects already applied where storms always were. */
function stormy(g: Game, wx: Weather): Weather {
  const d = field(g).def
  const kind: WeatherKind = {
    id: 'storm', name: '沙塵暴', icon: 'risk', tone: 'bad',
    note: '沙塵暴籠罩。登陸艇無法起降，車隊停駛，太陽能大幅下降。', fly: 0, ...d.storm,
  }
  return { ...wx, kind, k: 1, storm: true, ...underSky(d, kind, 1, wx.tempK, wx.swingK), windMs: Math.max(wx.windMs, d.windMs[1] * 1.35), solar: 1, turbine: 1, river: 1, work: 0.85, travel: 1, dose: 1 }
}

/** The weather at a region now, storms and crisis included. */
export function weatherAt(g: Game, col: number, row: number): Weather {
  const f = field(g)
  const t = g.state.t
  // The sky changes over hours: work each region out once per half hour of game time.
  const bucket = Math.floor(t / (HOUR / 2))
  if (bucket !== f.bucket) { f.cache.clear(); f.bucket = bucket }
  const i = row * TILE_COLS + col
  let wx = f.cache.get(i)
  if (!wx) f.cache.set(i, (wx = ordinary(g, col, row, bucket * (HOUR / 2))))
  if (g.stormOver(col, row)) return stormy(g, wx)
  const ash = liveCrisis(g)?.def.planet === 'super-earth' ? f.kinds.get('ash') : undefined
  // The crisis brings its own numbers (sim/crisis.ts); only the sky changes here.
  return ash ? { ...wx, kind: ash, k: 1, ...underSky(f.def, ash, 1, wx.tempK, wx.swingK), solar: 1, work: 0.92, travel: 0.9, dose: 1 } : wx
}

/**
 * Surface temperature for the map, K. `hour` is how much of the day-and-night
 * swing to show (0 = the day's average). Land nobody has scanned is read as if
 * it lay at the reference level, so the map gives away no mountains.
 */
export function surfaceTemp(g: Game, col: number, row: number, hour = 1): number {
  const wx = weatherAt(g, col, row)
  const k = wx.tempK - (1 - hour) * wx.swingK
  if (g.state.scan[row * TILE_COLS + col] > 0) return k
  const { lat, lon } = Terrain.center(col, row)
  const T = g.state.climate.temperatureK
  return k + g.terrain.localTemperature(lat, 0, T, lon) - g.terrain.localTemperature(lat, g.tile(col, row).elevationKm, T, lon)
}

const spans = new WeakMap<Game, [number, number]>()

/** Coldest and warmest ordinary surface temperatures on this world through a year, K: the ends of the map's colour scale. */
export function tempSpan(g: Game): [number, number] {
  let out = spans.get(g)
  if (!out) {
    const year = (field(g).def.yearSols || 40) * g.solSeconds
    const drift = g.state.climate.temperatureK - g.planet.temperatureK
    const all: number[] = []
    for (let i = 0; i < 1500; i++) {
      // Evenly over the globe (not over the map grid), the year and the hours of the day.
      const row = Math.floor((Math.acos(1 - (2 * (i + 0.5)) / 1500) / Math.PI) * TILE_ROWS)
      const col = Math.floor(((i * 0.618034) % 1) * TILE_COLS)
      all.push(ordinary(g, col, row, ((i * 0.754878) % 1) * year + ((i * 0.569840) % 1) * g.solSeconds).tempK - drift)
    }
    all.sort((a, b) => a - b)
    const lo = all[15] - 273.15, hi = all[1484] - 273.15
    const step = hi - lo > 40 ? 10 : 1
    spans.set(g, (out = [Math.floor(lo / step) * step + 273.15, Math.ceil(hi / step) * step + 273.15]))
  }
  return out
}

/** Nothing out of the ordinary: for judging an outpost by an average day. */
export const AVERAGE = { solar: 1, turbine: 1, river: 1, heat: 1, work: 1, travel: 1, dose: 1 }

// ── Flying ────────────────────────────────────────────────────────────────

const hasPad = (g: Game, col: number, row: number) => {
  const b = g.state.bases.find(x => x.col === col && x.row === row)
  return !!b && b.buildings.some(x => x.done && !x.broken && g.buildingDef(x.def).landingPad)
}
const grounds = (wx: Weather, pad: boolean) => wx.storm || (wx.kind.fly !== undefined && wx.k > wx.kind.fly + (pad ? PAD_MARGIN : 0))

/** What keeps landers from flying at a region now (its name), or ''. */
export function flightHold(g: Game, col: number, row: number): string {
  const wx = weatherAt(g, col, row)
  return grounds(wx, hasPad(g, col, row)) ? wx.kind.name : ''
}

/** Sols until landers can fly there again, by the forecast (0 = now, undefined = not within its reach). */
export function clearsIn(g: Game, col: number, row: number): number | undefined {
  if (!flightHold(g, col, row)) return 0
  const pad = hasPad(g, col, row)
  for (let h = 0.125; h <= forecastReach(g); h += 0.125) if (!grounds(forecastAt(g, col, row, h), pad)) return h
  return undefined
}

// ── Forecast ──────────────────────────────────────────────────────────────

/** How many sols ahead the colony can see the weather coming. */
export const forecastReach = (g: Game): number => (g.hasWeatherSat ? 6 : 3) + (studied(g, 'weather') ? 3 : 0)

/** The expected weather some sols from now. Without a satellite, and further ahead, it can be wrong. */
export function forecastAt(g: Game, col: number, row: number, sols: number): Weather {
  const f = field(g)
  const t = g.state.t + sols * g.solSeconds
  // The error belongs to the day being forecast and shrinks as that day comes closer.
  const day = Math.floor(t / g.solSeconds)
  const err = (g.hasWeatherSat ? 0.025 : 0.09) * (studied(g, 'weather') ? 0.5 : 1) * sols
  const blur = { w: err * f.n.noise(day * 0.71 + 0.3, col * 0.13, row * 0.17 + 5.5), v: err * f.n2.noise(day * 0.67 + 0.4, col * 0.13, row * 0.17 + 9.5) }
  const wx = ordinary(g, col, row, t, blur)
  // Observed storms carried forward; a crisis already here lasts to its end.
  const c = g.state.crisis
  const { lat, lon } = Terrain.center(col, row)
  const hit = (g.state.stormObs ?? []).some(o => {
    if (o.global) { const st = g.state.storms.find(x => x.id === o.id); return !!st && (!st.crisis || t < (c?.end ?? 0)) }
    const p = g.predictStorm(o, t)
    return angularDistance(lat, lon, p.lat, p.lon) < p.radius
  })
  return hit ? stormy(g, wx) : wx
}

// ── Climate ───────────────────────────────────────────────────────────────

export interface Climatology {
  /** Average multipliers over a year. */
  solar: number
  work: number
  turbine: number
  /** Share of the time landers without a landing pad can fly. */
  fly: number
  /** The commonest conditions, most frequent first. */
  top: { kind: WeatherKind; share: number }[]
}

/** What the weather at a region is like over a year (storms aside). */
export function climateAt(g: Game, col: number, row: number): Climatology {
  const f = field(g)
  const i = row * TILE_COLS + col
  const had = f.climate.get(i)
  if (had) return had
  const N = 160
  const span = (f.def.yearSols || 120) * g.solSeconds
  const count = new Map<string, number>()
  const out: Climatology = { solar: 0, work: 0, turbine: 0, fly: 0, top: [] }
  let light = 0
  const { lat, lon } = Terrain.center(col, row)
  for (let n = 0; n < N; n++) {
    // Irrational steps, so every hour of the day and every part of the year is sampled.
    const t = ((n + 0.5) / N) * span + ((n * 0.618034) % 1) * g.solSeconds
    const wx = ordinary(g, col, row, t)
    // Sunlight counts while the sun is up.
    const s = g.planet.tidalLock ? 1 : Math.max(0, sunHeight(g, lat, lon, t))
    light += s
    out.solar += wx.solar * s
    out.work += wx.work / N
    out.turbine += wx.turbine / N
    if (!grounds(wx, false)) out.fly += 1 / N
    count.set(wx.kind.id, (count.get(wx.kind.id) ?? 0) + 1)
  }
  out.solar = light > 0 ? out.solar / light : 1
  out.top = [...count].sort((a, b) => b[1] - a[1]).map(([id, n]) => ({ kind: f.kinds.get(id)!, share: n / N }))
  f.climate.set(i, out)
  return out
}

// ── Panels ────────────────────────────────────────────────────────────────

const hasPanels = (g: Game, b: BaseState) => b.buildings.some(x => x.done && g.buildingDef(x.def).solarPeakKw)

/** Share of sunlight lost to dust or frost on an outpost's panels. */
export const soiling = (b: BaseState): number => b.soil ?? 0

/** Do panels gather dust or frost on this world? */
export const panelsSoil = (g: Game): boolean => !!field(g).def.soils

/** What covers the panels on this world. */
export const soilName = (g: Game): string => (g.terrain.lunar ? '岩塵' : g.planet.airless ? '冰晶' : '灰塵')

/** Send people and robots out to wipe the panels. Returns '' or why not. */
export function cleanPanels(g: Game, b: BaseState): string {
  if (soiling(b) < 0.02) return '面板是乾淨的。'
  if (b.adults + b.robots < 1) return '這裡沒有人手。'
  if (weatherAt(g, b.col, b.row).storm) return '沙塵暴中不能到戶外清理。'
  b.soil = 0
  g.addLaborMod(b, CLEANING.laborMul, CLEANING.sols, '清理太陽能板')
  g.log('info', `「${b.name}」派人清掉了太陽能板上的${soilName(g)}。`)
  return ''
}

/** Once a step: panels gather dust, notable weather goes into the log. */
export function stepWeather(g: Game, dtSols: number): void {
  const soils = panelsSoil(g)
  const shield = g.state.unlocked.includes('dustShield') ? 0.2 : 1
  for (const b of g.state.bases) {
    const wx = weatherAt(g, b.col, b.row)
    if (soils && hasPanels(g, b)) {
      const gain = wx.kind.soil ?? 0
      b.soil = Math.max(0, Math.min(MAX_SOIL, soiling(b) + gain * (gain > 0 ? shield : 1) * wx.k * dtSols))
      if (b.soil > AUTO_CLEAN && g.isAuto(b) && !wx.storm) cleanPanels(g, b)
    }
    // Storms announce themselves; bad days are worth a line, once each.
    const bad = !wx.storm && (wx.kind.tone === 'bad' || (wx.kind.tone === 'warn' && wx.k > 0.75)) ? wx.kind.id : undefined
    if (bad && bad !== b.wxSaid) g.log('info', `「${b.name}」天氣轉壞：${wx.kind.name}。`)
    if (bad || wx.kind.tone !== 'warn') b.wxSaid = bad
  }
}
