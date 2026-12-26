/**
 * Everyday weather, world by world. Each planet lists the conditions its own
 * physics can make and a rule that picks one from the state of the air over a
 * place (sim/weather.ts works that state out from the seed, the place and the
 * time). Big storms (sim/game.ts stepStorms) and the planet's crisis
 * (data/crises.ts) stay what they were: this is what the sky does the rest of
 * the time.
 *
 * Effects are multipliers at full strength (1 = none) and are kept near 1 on
 * average over a year, so weather moves an outpost's numbers up and down
 * without making a world richer or poorer (tests/dailyweather.test.ts checks).
 */

/** What falls or blows, for the picture and the sound. */
export type Precip = 'rain' | 'methane' | 'snow' | 'drift' | 'dust' | 'ice' | 'ash'

export interface WeatherKind {
  id: string
  name: string
  icon: string
  tone?: 'good' | 'warn' | 'bad'
  /** What it is and why this world has it, one sentence. */
  note: string
  /** Sunlight on the panels. */
  solar?: number
  /** Wind turbines, on top of the wind speed itself (below 1: past the cut-out speed). */
  wind?: number
  /** Work outside: building and surveying. */
  work?: number
  /** Convoy speed. */
  travel?: number
  /** Dose for people without shielding. */
  dose?: number
  /** Landers stay put once it is this strong (0–1); a landing pad with beacons takes PAD_MARGIN more. */
  fly?: number
  /** Drowns the broadband link to orbit: robots there lose the ark's AGI (sim/comms.ts). */
  jams?: true
  /** How fast the panels get covered, share per sol (negative: it cleans them). */
  soil?: number
  // ── Look ──
  /** Sky covered, 0–1. */
  cloud?: number
  /** Haze near the ground relative to a clear day. */
  haze?: number
  /** Colour the air takes on, 0–1 RGB (default: the planet's own). */
  tint?: [number, number, number]
  precip?: Precip
  /** How much of it, 0–1. */
  rate?: number
  /** Whitens (frost, snow) or darkens (rain) the ground, 0–1. */
  frost?: number
  wet?: number
}

/** Air and light over one place at one time: what a planet's rule chooses from. */
export interface AirState {
  /** Moisture (or dust) in the air, evenly spread over 0–1. */
  w: number
  /** Wind, evenly spread over 0–1. */
  v: number
  /** Warm or cold air mass, −1 to 1. */
  c: number
  /** The star's particle output, 0–1, the same everywhere. */
  star: number
  /** Local season: −1 midwinter, 1 midsummer (0 at the equator and on worlds without seasons). */
  season: number
  /** 1 at the closest point to the star, −1 at the farthest. */
  peri: number
  /** Degrees from the equator. */
  absLat: number
  /** Sine of the sun's height now. */
  sun: number
  /** The sun is on the region's high ground (long before and after that near the poles of a moon-like world). */
  up: boolean
  /** Around sunrise. */
  dawn: boolean
  /** Air temperature, K. */
  tempK: number
  /** The moon's pull on an ice shell, 0–1 through its orbit. */
  tide: number
  tile: { ice: number; heat?: number; dunes?: number; shore?: boolean; liquid?: boolean; sun?: number }
  /** Half-width of the twilight band (sine), tidally locked worlds. */
  band: number
}

export interface PlanetWeather {
  /** Length of the year, sols (0 = no seasons). It lines up with the crises that come with a season. */
  yearSols: number
  /** Sol of the first closest approach / northern midsummer. */
  peakSol: number
  /** How far the seasons swing the temperature at the poles, K. */
  seasonK: number
  /** Day-to-night swing either way, K. */
  dayK: number
  /** Nights never get colder than this, K: heat seeping out of the ground. */
  floorK?: number
  /** Warm and cold air masses, K either way. */
  airK: number
  /** Extra heating per kelvin colder than usual. */
  heatPerK: number
  /** Wind speeds from the calmest to the strongest ordinary day, m/s (0,0 = no air). */
  windMs: [number, number]
  /** Eastward drift of the weather, degrees per sol. */
  driftDeg: number
  /** How quickly the pattern changes (larger = faster). */
  pace: number
  /** Dust or frost builds up on solar panels here. */
  soils?: boolean
  kinds: WeatherKind[]
  /** What a storm overhead looks like. */
  storm: Partial<WeatherKind>
  /**
   * The same air seen from orbit: how much of the ground white cloud and a
   * coloured veil (dust) hide, 0–1, matched to where `pick` puts them.
   */
  globe?: {
    cloud: [number, number, number]
    veil?: [number, number, number]
    heightKm: number
    cover(w: number, v: number, absLat: number, peri: number, sun: number): [cloud: number, veil: number]
  }
  pick(a: AirState): [id: string, strength: number]
}

/** 0.3 at `from`, 1 at `to`. */
const grade = (x: number, from: number, to: number) => 0.3 + 0.7 * Math.max(0, Math.min(1, (x - from) / (to - from)))

const smooth = (from: number, to: number, x: number) => { const q = Math.max(0, Math.min(1, (x - from) / (to - from))); return q * q * (3 - 2 * q) }

const ARDEN: PlanetWeather = {
  // The dust season (crises.ts) comes at the closest approach, once a year.
  yearSols: 380, peakSol: 250, seasonK: 22, dayK: 32, airK: 11, heatPerK: 0.005, windMs: [2, 30], driftDeg: 9, pace: 0.24, soils: true,
  kinds: [
    { id: 'clear', name: '晴朗', icon: 'sun', tone: 'good', note: '含塵量低，天空是淡淡的奶油色。', solar: 1.1, work: 1.02, soil: 0.003 },
    { id: 'haze', name: '塵霾', icon: 'wxhaze', tone: 'warn', note: '細塵懸浮在高空不落，太陽只剩一圈暈光。越接近近日點越常見。', solar: 0.72, work: 0.95, soil: 0.009, haze: 3.2, cloud: 0.25, tint: [0.86, 0.6, 0.4], precip: 'dust', rate: 0.12 },
    { id: 'gust', name: '揚沙', icon: 'wind', tone: 'warn', note: '空氣稀薄，風推不倒人，但夠快就能把沙粒貼著地面吹起來，也順便吹掉面板上的灰。', solar: 0.94, work: 0.86, travel: 0.8, soil: -0.12, haze: 2.2, precip: 'dust', rate: 0.7, tint: [0.84, 0.58, 0.4] },
    { id: 'devils', name: '塵捲風', icon: 'wxdevil', note: '午後地面被曬熱，熱空氣旋轉上升，拖著塵柱在平原上遊走。掃過面板時會把灰塵帶走。', solar: 1.06, soil: -0.05, haze: 1.3, precip: 'dust', rate: 0.1 },
    { id: 'icecloud', name: '高空冰雲', icon: 'cloud', note: '遠日點時高空冷到水氣結成冰晶，赤道一帶拉出一層薄雲。', solar: 1, cloud: 0.4, tint: [0.86, 0.84, 0.86], soil: 0.003 },
    { id: 'fog', name: '晨間冰霧', icon: 'fog', note: '夜裡從土壤蒸出的水氣在低處凍成薄霧，太陽升高就散。', solar: 0.96, work: 0.95, travel: 0.9, haze: 6, tint: [0.82, 0.78, 0.78], frost: 0.4 },
    { id: 'cold', name: '寒潮', icon: 'temp', tone: 'warn', note: '極區的冷空氣南下，保溫更耗電，戶外工作每次出艙的時間都得縮短。', solar: 1.1, work: 0.88, frost: 0.35 },
    { id: 'co2frost', name: '乾冰霜', icon: 'snow', tone: 'warn', note: '極區冬季冷到大氣裡的二氧化碳直接凍在地上，像鋪了一層粉雪。', solar: 0.95, work: 0.85, travel: 0.85, precip: 'snow', rate: 0.25, frost: 0.85, haze: 2 },
  ],
  storm: { cloud: 0.9, haze: 16, tint: [0.62, 0.38, 0.22], precip: 'dust', rate: 1, soil: 0.02 },
  globe: {
    cloud: [0.95, 0.93, 0.92], veil: [0.85, 0.6, 0.4], heightKm: 26,
    cover: (w, v, lat, peri) => {
      const hazeAt = 0.8 - 0.13 * peri
      return [peri < 0.1 ? 0.5 * smooth(0.32, 0.08, w) * smooth(46, 30, lat) : 0, 0.75 * smooth(hazeAt - 0.12, 1, w) + 0.3 * smooth(0.86, 1, v)]
    },
  },
  pick: a => {
    if (a.season < -0.25 && a.tempK < 172) return ['co2frost', grade(172 - a.tempK, 0, 18)]
    const hazeAt = 0.8 - 0.13 * a.peri
    if (a.w > hazeAt) return ['haze', grade(a.w, hazeAt, 1)]
    if (a.v > 0.88) return ['gust', grade(a.v, 0.88, 0.99)]
    if (a.c < -0.7) return ['cold', grade(-a.c, 0.7, 1)]
    if (a.sun > 0.35 && a.v > 0.5 && a.season > -0.3 && a.absLat < 55) return ['devils', grade(a.v, 0.5, 0.88)]
    if (a.dawn && a.tile.ice > 0.35 && a.w > 0.35) return ['fog', grade(a.w, 0.35, 0.75)]
    if (a.w < 0.3 && a.peri < 0.1 && a.absLat < 40) return ['icecloud', grade(0.3 - a.w, 0, 0.25)]
    return ['clear', 1]
  },
}

const TALIS: PlanetWeather = {
  // No air: the weather here is what comes from the star, the moon and the vents.
  yearSols: 0, peakSol: 0, seasonK: 0, dayK: 22, airK: 0, heatPerK: 0, windMs: [0, 0], driftDeg: 0, pace: 0.3, soils: true,
  kinds: [
    { id: 'calm', name: '平靜', icon: 'star', tone: 'good', note: '沒有大氣，天空永遠是黑的。太空輻射在平均值附近，冰面安靜。', solar: 1.06, work: 1.03, dose: 0.85, soil: 0.001 },
    { id: 'particles', jams: true, name: '粒子風暴', icon: 'radiation', tone: 'bad', note: '恆星噴出的帶電粒子直接打在沒有磁場的地表。沒有屏蔽的人劑量大增，電子設備要切到安全模式。', work: 0.72, travel: 0.75, dose: 3, fly: 0.75 },
    { id: 'icefall', name: '冰晶落塵', icon: 'snow', tone: 'warn', note: '遠處噴口拋出的冰晶沿拋物線落回來。沒有空氣托著，落得又直又快，慢慢蓋住面板。', solar: 0.9, work: 0.94, soil: 0.03, precip: 'ice', rate: 0.45, frost: 0.4 },
    { id: 'tide', name: '潮汐震顫', icon: 'wxquake', tone: 'warn', note: '大衛星正在近點，冰殼被抬起又放下，地面不停微震，精細的施工得停下來。', work: 0.86, travel: 0.85 },
    { id: 'charge', name: '晨昏浮塵', icon: 'fog', note: '日夜交界的地表帶上靜電，細冰粒被斥離地面幾公分高，貼著冰面發出微光。', solar: 0.97, soil: 0.004, precip: 'ice', rate: 0.12 },
  ],
  storm: { precip: 'ice', rate: 1, haze: 0, frost: 0.7, soil: 0.03, cloud: 0 },
  pick: a => {
    if (a.star > 0.88) return ['particles', grade(a.star, 0.88, 0.98)]
    if ((a.tile.heat ?? 0) > 0.12 && a.w > 0.78) return ['icefall', grade(a.w, 0.78, 0.97)]
    if (a.tide > 0.94) return ['tide', grade(a.tide, 0.94, 1)]
    if (Math.abs(a.sun) < 0.1) return ['charge', 1]
    return ['calm', 1]
  },
}

const SERAN: PlanetWeather = {
  // The monsoon crisis comes at the northern summer solstice.
  yearSols: 340, peakSol: 250, seasonK: 1.6, dayK: 0.6, airK: 1.8, heatPerK: 0.045, windMs: [0.2, 4], driftDeg: 6, pace: 0.2,
  kinds: [
    { id: 'haze', name: '橘色霾', icon: 'wxhaze', note: '甲烷被陽光分解成有機微粒，整年懸在空中。這裡最普通的一天。', work: 1.03 },
    { id: 'thin', name: '薄霾', icon: 'sun', tone: 'good', note: '霾難得變薄，看得出太陽在哪個方向，遠處的地平線也清楚了。', solar: 1.3, work: 1.07, haze: 0.5 },
    { id: 'cloud', name: '甲烷雲', icon: 'cloud', note: '濕空氣上升，在十幾公里高的地方凝成甲烷雲。', solar: 0.85, cloud: 0.6 },
    { id: 'drizzle', name: '甲烷毛毛雨', icon: 'rain', note: '重力小、空氣濃，將近一公分的甲烷雨滴像雪花一樣慢慢飄下來。', solar: 0.75, work: 0.95, travel: 0.92, cloud: 0.8, haze: 1.5, precip: 'methane', rate: 0.35, wet: 0.5 },
    { id: 'shower', name: '甲烷陣雨', icon: 'rain', tone: 'warn', note: '對流雲一次倒下幾公分的甲烷，河床很快就有水流。降落傘會被下沉氣流帶偏。', solar: 0.6, work: 0.82, travel: 0.72, fly: 0.6, cloud: 1, haze: 2.4, precip: 'methane', rate: 0.8, wet: 1 },
    { id: 'fog', name: '甲烷霧', icon: 'fog', tone: 'warn', note: '海面蒸發的甲烷碰上冷空氣凝成霧，沿著海岸漫上陸地。', solar: 0.8, work: 0.93, travel: 0.8, haze: 7, fly: 0.85, tint: [0.72, 0.56, 0.36], wet: 0.3 },
    { id: 'dune', name: '沙丘風', icon: 'wind', tone: 'warn', note: '赤道的陣風揚起比雪還輕的有機砂，貼著沙丘流動。', solar: 0.7, work: 0.85, travel: 0.75, fly: 0.8, haze: 4, tint: [0.42, 0.28, 0.15], precip: 'dust', rate: 0.7 },
  ],
  storm: { cloud: 1, haze: 5, tint: [0.5, 0.36, 0.2], precip: 'methane', rate: 1, wet: 1 },
  globe: { cloud: [0.93, 0.8, 0.6], heightKm: 26, cover: (w, _v, lat) => [0.8 * smooth(0.6, 1, w + 0.1 * (lat / 90 - 0.4)), 0] },
  pick: a => {
    const p = a.w + 0.1 * (a.absLat / 90 - 0.4) + 0.08 * a.season
    if (p > 0.93) return ['shower', grade(p, 0.93, 1.05)]
    if (p > 0.78) return ['drizzle', grade(p, 0.78, 0.93)]
    if ((a.tile.dunes ?? 0) > 0.25 && a.v > 0.86) return ['dune', grade(a.v, 0.86, 0.99)]
    if ((a.tile.shore || a.tile.liquid) && a.v < 0.3 && p > 0.35) return ['fog', grade(0.3 - a.v, 0, 0.25)]
    if (p > 0.63) return ['cloud', grade(p, 0.63, 0.78)]
    if (p < 0.17) return ['thin', grade(0.17 - p, 0, 0.15)]
    return ['haze', 1]
  },
}

const LOWEN: PlanetWeather = {
  // One sol is one orbit and the star never moves: no seasons, no day and night, only air moving between the two sides.
  yearSols: 0, peakSol: 0, seasonK: 0, dayK: 0, airK: 9, heatPerK: 0.009, windMs: [5, 26], driftDeg: 0, pace: 0.3,
  kinds: [
    { id: 'breeze', name: '常風', icon: 'wind', note: '夜面的冷空氣穩定地吹向日面。晨昏帶最普通的一天。', work: 1.03 },
    { id: 'lull', name: '風歇', icon: 'sun', tone: 'good', note: '兩側的氣壓暫時持平，風幾乎停了。適合戶外施工，風力機則沒什麼電。', work: 1.12, travel: 1.1, wind: 0.8, haze: 0.7 },
    { id: 'gust', name: '強陣風', icon: 'wind', tone: 'warn', note: '冷空氣一股一股越過晨昏線。登陸艇抓不準側風，風力機開始順槳。', work: 0.8, travel: 0.8, wind: 0.85, fly: 0.55, haze: 2, precip: 'dust', rate: 0.55 },
    { id: 'drift', name: '吹雪', icon: 'snow', tone: 'warn', note: '夜面冰川上的雪粒被風捲起，貼著地面吹過晨昏線，幾十公尺外就看不清。', solar: 0.8, work: 0.8, travel: 0.7, fly: 0.7, haze: 6, tint: [0.7, 0.66, 0.68], precip: 'drift', rate: 0.9, frost: 0.6 },
    { id: 'snow', name: '降雪', icon: 'snow', note: '日面來的濕空氣在晨昏線上空遇冷，雪落在靠夜的一側。', solar: 0.75, work: 0.92, travel: 0.88, cloud: 0.85, haze: 2.5, precip: 'snow', rate: 0.6, frost: 0.8, tint: [0.66, 0.56, 0.54] },
    { id: 'fog', name: '冰霧', icon: 'fog', note: '暖濕空氣滑過冰冷的地面，凝成飄著冰晶的霧。', solar: 0.8, work: 0.94, travel: 0.82, fly: 0.85, haze: 7, tint: [0.72, 0.56, 0.52], frost: 0.3 },
    { id: 'foehn', name: '日面暖風', icon: 'temp', tone: 'good', note: '高空的暖空氣從日面回流、下沉，又乾又暖。', solar: 1.1, work: 1.05, haze: 0.8 },
    { id: 'flare', jams: true, name: '閃焰活躍', icon: 'radiation', tone: 'warn', note: '紅矮星表面連續爆發，照得到恆星的地方紫外線和質子都跟著升高。', solar: 1.12, work: 0.88, dose: 2 },
    { id: 'bake', name: '永晝晴空', icon: 'sun', note: '恆星釘在天上不動，地面燙得能煎蛋，天空沒有一片雲。', solar: 1.03, work: 0.92 },
    { id: 'hotwind', name: '熱沙風', icon: 'wind', tone: 'warn', note: '日面的上升氣流把四周的空氣抽進來，捲起燙人的沙。', solar: 0.85, work: 0.78, travel: 0.8, fly: 0.7, haze: 4, tint: [0.75, 0.42, 0.26], precip: 'dust', rate: 0.8 },
    { id: 'still', name: '永夜嚴寒', icon: 'star', note: '星光下的冰原，−110 °C，空氣幾乎不動。', work: 0.92 },
  ],
  storm: { cloud: 0.6, haze: 9, tint: [0.5, 0.36, 0.32], precip: 'drift', rate: 1 },
  globe: { cloud: [0.95, 0.88, 0.86], veil: [0.75, 0.44, 0.28], heightKm: 26, cover: (w, v, _l, _p, sun) => [0.85 * smooth(0.64, 0.97, w) * smooth(0.75, 0.25, sun), 0.55 * smooth(0.7, 1, v) * smooth(0.2, 0.4, sun)] },
  pick: a => {
    const sun = a.tile.sun ?? 0
    if (sun > a.band) {
      if (a.star > 0.9) return ['flare', grade(a.star, 0.9, 0.99)]
      return a.v > 0.72 ? ['hotwind', grade(a.v, 0.72, 0.97)] : ['bake', 1]
    }
    if (sun < -a.band) {
      if (a.v > 0.74) return ['drift', grade(a.v, 0.74, 0.97)]
      return a.w > 0.8 ? ['snow', grade(a.w, 0.8, 1)] : ['still', 1]
    }
    if (a.star > 0.92 && sun > 0) return ['flare', grade(a.star, 0.92, 0.99)]
    if (a.v > 0.8 && a.w > 0.45 && sun < 0.06) return ['drift', grade(a.v, 0.8, 0.98)]
    if (a.v > 0.85) return ['gust', grade(a.v, 0.85, 0.99)]
    if (a.w > 0.86) return ['snow', grade(a.w, 0.86, 1)]
    if (a.v < 0.13) return ['lull', grade(0.13 - a.v, 0, 0.12)]
    if (a.w > 0.68 && a.v < 0.45) return ['fog', grade(a.w, 0.68, 0.86)]
    if (a.c > 0.66) return ['foehn', grade(a.c, 0.66, 1)]
    return ['breeze', 1]
  },
}

const GRAVEN: PlanetWeather = {
  yearSols: 460, peakSol: 180, seasonK: 16, dayK: 5, airK: 7, heatPerK: 0.012, windMs: [1, 17], driftDeg: 14, pace: 0.34,
  kinds: [
    { id: 'clear', name: '晴朗', icon: 'sun', tone: 'good', note: '高壓籠罩，天空藍得很深。', solar: 1.45, work: 1.07 },
    { id: 'cloudy', name: '多雲', icon: 'cloud', note: '厚重的空氣裡，雲又低又大朵。', solar: 1.05, work: 1.03, cloud: 0.45 },
    { id: 'overcast', name: '陰天', icon: 'cloud', note: '整片層雲壓在頭頂。', solar: 0.65, cloud: 0.9, haze: 1.4, tint: [0.6, 0.64, 0.7] },
    { id: 'rain', name: '下雨', icon: 'rain', note: '真正的水從天上掉下來。1.65 g 讓雨滴落得又急又重。', solar: 0.45, work: 0.9, travel: 0.88, cloud: 1, haze: 2.6, tint: [0.52, 0.57, 0.64], precip: 'rain', rate: 0.55, wet: 0.8 },
    { id: 'downpour', name: '豪雨', icon: 'rain', tone: 'warn', note: '濃密的大氣裝得下很多水氣，一次全倒下來。能見度差，地面泥濘。', solar: 0.25, work: 0.68, travel: 0.6, fly: 0.4, cloud: 1, haze: 5, tint: [0.42, 0.47, 0.54], precip: 'rain', rate: 1, wet: 1 },
    { id: 'fog', name: '濃霧', icon: 'fog', tone: 'warn', note: '無風的清晨，地面的濕氣凝在原地，伸手不見五指。', solar: 0.8, work: 0.93, travel: 0.75, fly: 0.6, haze: 12, tint: [0.7, 0.74, 0.78], wet: 0.3 },
    { id: 'windy', name: '強風', icon: 'wind', tone: 'warn', note: '空氣密度是地球的三倍，每秒十五公尺的風就像地球上的暴風。', solar: 1.1, work: 0.8, travel: 0.88, wind: 0.8, fly: 0.5, cloud: 0.35 },
    { id: 'snow', name: '下雪', icon: 'snow', note: '氣溫降到冰點以下，雨變成又小又密的雪粒。', solar: 0.5, work: 0.84, travel: 0.75, fly: 0.8, cloud: 1, haze: 4, tint: [0.7, 0.74, 0.8], precip: 'snow', rate: 0.75, frost: 0.95 },
    { id: 'ash', jams: true, name: '火山灰', icon: 'wxhaze', tone: 'bad', note: '火山灰從灰暗的天空不停落下，像下著一場黑色的雪。', cloud: 1, haze: 6, tint: [0.3, 0.28, 0.27], precip: 'ash', rate: 0.8 },
  ],
  storm: { cloud: 1, haze: 5, tint: [0.34, 0.38, 0.45], precip: 'rain', rate: 1, wet: 1 },
  globe: { cloud: [1, 1, 1], heightKm: 26, cover: w => [smooth(0.3, 0.88, w), 0] },
  pick: a => {
    if (a.w > 0.76) {
      if (a.tempK < 271) return ['snow', grade(a.w, 0.76, 0.96)]
      return a.w > 0.92 ? ['downpour', grade(a.w, 0.92, 1)] : ['rain', grade(a.w, 0.76, 0.92)]
    }
    if (a.v > 0.88) return ['windy', grade(a.v, 0.88, 0.99)]
    if ((a.dawn || (a.sun < 0 && a.w > 0.55)) && a.v < 0.35 && a.w > 0.3) return ['fog', grade(0.35 - a.v, 0, 0.3)]
    if (a.w > 0.6) return ['overcast', grade(a.w, 0.6, 0.76)]
    if (a.w > 0.36) return ['cloudy', grade(a.w, 0.36, 0.6)]
    return ['clear', 1]
  },
}

const MIREN: PlanetWeather = {
  // No air, no seasons: the weather is the sun's height, the sun's temper and what falls from space.
  yearSols: 0, peakSol: 0, seasonK: 0, dayK: 148, floorK: 94, airK: 0, heatPerK: 0, windMs: [0, 0], driftDeg: 0, pace: 0.3, soils: true,
  kinds: [
    { id: 'day', name: '烈日', icon: 'sun', tone: 'good', note: '天空是黑的，太陽白得刺眼。沒有空氣擋光，面板全力發電，影子裡和陽光下差了兩百多度。', work: 1.08, dose: 0.9 },
    { id: 'noon', name: '正午酷熱', icon: 'temp', tone: 'warn', note: '太陽連曬了好幾天，地面超過 90 °C。太空衣的散熱撐不久，戶外工作要分成短班。', solar: 0.97, work: 0.9 },
    { id: 'night', name: '長夜', icon: 'star', note: '太陽落到地平線下，要兩週後才回來。地面冷到 −170 °C 以下，照明圈外什麼都看不見。', work: 0.99 },
    { id: 'loft', name: '晨昏浮塵', icon: 'wxhaze', note: '日夜交界的地面帶上靜電，最細的岩塵被彈離地面，再慢慢落在面板和鏡頭上。', solar: 0.97, work: 0.98, soil: 0.02 },
    { id: 'particles', jams: true, name: '太陽粒子事件', icon: 'radiation', tone: 'bad', note: '太陽噴出的高能質子直接打在地表，這裡沒有大氣也沒有磁場能擋。沒有屏蔽的人劑量大增，登陸艇的電子設備要切到安全模式，寬頻通訊也會中斷。', work: 0.74, travel: 0.75, dose: 3, fly: 0.75 },
    { id: 'meteors', name: '微流星雨', icon: 'wxdevil', tone: 'warn', note: '穿過一片塵埃帶，砂粒大小的碎屑以每秒幾十公里撞上地面。沒有空氣能把它們燒掉，戶外的人得待在遮蔽旁邊。', work: 0.88, travel: 0.9, soil: 0.006 },
  ],
  storm: { cloud: 0, haze: 0 },
  pick: a => {
    if (a.star > 0.89) return ['particles', grade(a.star, 0.89, 0.98)]
    if (a.v > 0.92) return ['meteors', grade(a.v, 0.92, 1)]
    if (Math.abs(a.sun) < 0.06 * Math.cos(a.absLat / 57.3)) return ['loft', 1]
    if (!a.up) return ['night', 1]
    return a.tempK > 363 ? ['noon', grade(a.tempK, 363, 390)] : ['day', 1]
  },
}

const NERIN: PlanetWeather = {
  // The sea keeps its temperature day and night; the sky over it changes by the hour.
  yearSols: 360, peakSol: 120, seasonK: 3, dayK: 1.5, airK: 2.5, heatPerK: 0.01, windMs: [1, 22], driftDeg: 11, pace: 0.36,
  kinds: [
    { id: 'clear', name: '晴朗', icon: 'sun', tone: 'good', note: '天上只有幾朵信風雲，海面平靜。沒有臭氧層，紫外線很強，出艙要穿全罩的防護衣。', solar: 1.3, work: 1.07 },
    { id: 'cloudy', name: '多雲', icon: 'cloud', note: '暖濕的空氣從海面升起，堆成一片片積雲。', solar: 0.95, work: 1.02, cloud: 0.5 },
    { id: 'shower', name: '陣雨', icon: 'rain', note: '一團積雲飄過來，下一陣又急又短的雨。', solar: 0.6, work: 0.95, cloud: 0.85, haze: 2, tint: [0.56, 0.62, 0.68], precip: 'rain', rate: 0.5, wet: 0.8 },
    { id: 'thunder', name: '雷雨', icon: 'rain', tone: 'warn', note: '高聳的雷雨雲壓在頭頂，閃電打在海面最高的東西上，也就是哨站的桅杆。', solar: 0.3, work: 0.75, travel: 0.7, fly: 0.35, cloud: 1, haze: 4, tint: [0.4, 0.45, 0.52], precip: 'rain', rate: 1, wet: 1 },
    { id: 'fog', name: '海霧', icon: 'fog', tone: 'warn', note: '暖空氣流過較冷的海水，水氣凝成貼著海面的濃霧。', solar: 0.75, work: 0.94, travel: 0.7, fly: 0.6, haze: 11, tint: [0.72, 0.77, 0.8] },
    { id: 'windy', name: '強風', icon: 'wind', tone: 'warn', note: '沒有陸地擋風，浪頭被吹出一條條白沫，甲板上要綁安全繩。', solar: 1.05, work: 0.8, travel: 0.8, wind: 1.1, fly: 0.55, cloud: 0.4 },
    { id: 'swell', name: '長浪', icon: 'wind', note: '遠方暴風掀起的湧浪繞著星球跑，沒有海岸讓它停下來。天氣很好，平台卻一直緩緩起伏。', solar: 1.1, work: 0.9, travel: 0.88, fly: 0.8, cloud: 0.2 },
    { id: 'spout', name: '水龍捲', icon: 'wxdevil', tone: 'bad', note: '一條水柱從雲底垂到海面，在附近游走。直徑只有幾十公尺，但掃過哪裡，哪裡就會壞。', solar: 0.6, work: 0.7, travel: 0.6, wind: 0.6, fly: 0.1, cloud: 0.95, haze: 3, tint: [0.45, 0.5, 0.56], precip: 'rain', rate: 0.4 },
    { id: 'seaice', name: '海冰', icon: 'snow', tone: 'warn', note: '海面結起一層薄冰，跟著浪互相推擠，船走得慢，浮筒也被磨得吱嘎作響。', solar: 0.7, work: 0.82, travel: 0.55, cloud: 0.7, tint: [0.7, 0.76, 0.82], precip: 'snow', rate: 0.3, frost: 0.7 },
  ],
  storm: { cloud: 1, haze: 6, tint: [0.36, 0.41, 0.47], precip: 'rain', rate: 1, wet: 1 },
  globe: { cloud: [1, 1, 1], heightKm: 13, cover: w => [smooth(0.34, 0.9, w), 0] },
  pick: a => {
    if (a.tempK < 272.5) return ['seaice', grade(272.5 - a.tempK, 0, 3)]
    if (a.w > 0.965 && a.v > 0.4 && a.tempK > 294) return ['spout', 1]
    if (a.w > 0.88) return ['thunder', grade(a.w, 0.88, 0.99)]
    if (a.w > 0.72) return ['shower', grade(a.w, 0.72, 0.88)]
    if (a.v > 0.88) return ['windy', grade(a.v, 0.88, 0.99)]
    if (a.v < 0.22 && a.w > 0.42 && a.tempK < 293) return ['fog', grade(0.22 - a.v, 0, 0.2)]
    if (a.v > 0.74) return ['swell', grade(a.v, 0.74, 0.88)]
    if (a.w > 0.42) return ['cloudy', grade(a.w, 0.42, 0.72)]
    return ['clear', 1]
  },
}

/** By planet archetype. A new planet needs an entry. */
export const WEATHER: Record<string, PlanetWeather> = {
  'cold-arid-rocky': ARDEN,
  'ice-shell-ocean': TALIS,
  'methane-sea': SERAN,
  'tidally-locked': LOWEN,
  'super-earth': GRAVEN,
  'moon-like': MIREN,
  'global-ocean': NERIN,
}
