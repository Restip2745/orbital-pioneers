import type { PlanetArchetype } from '../types'

/**
 * Lowen e — a rocky world tidally locked to a cool red dwarf. It is close
 * enough to its dim star to be warm, and so close that one orbit takes 38
 * hours; the star's tides stopped its spin long ago, so it keeps one face to
 * the star. One sol here is one orbit: the star never moves in the sky.
 *
 * The day side bakes under a star that never sets (around 80 °C under it,
 * with the flares of an active red dwarf hitting the ground), dry, scoured
 * rock with its ore showing. The night side has never seen the star: the air's
 * water froze out there long ago into ice sheets, and it sits near −110 °C.
 * People can live only in the twilight band around the terminator, where the
 * star hangs on the horizon. The sunward edge of the band has power and
 * little water, the nightward edge water and no sun: power lines and convoys
 * have to join the two, and haul roads reach out to solar fields on the day
 * side and ice works on the night side.
 *
 * The hazard is wind. Cold, dense air from the night side pours across the
 * terminator toward the day side without pause, and when it surges it comes
 * as gales that blow sunward across the band: they stop landings and convoys,
 * trip the power lines and tear at solar arrays and turbines.
 */
export const LOWEN: PlanetArchetype = {
  id: 'tidally-locked',
  name: '洛溫 e',
  tagline: '潮汐鎖定在紅矮星旁。一面永晝、一面永夜，只有晨昏帶住得了人，暴風從夜面不停吹來。',
  difficulty: {
    level: 3, power: 3, supplies: 3, lift: 2, hazards: 4,
    note: '站穩不難，壯大很難：陽光和水分在晨昏帶兩側，得用車隊路線和輸電線把哨站連起來。適合已經會經營多座哨站的玩家。',
  },
  description: '潮汐鎖定在一顆冷紅矮星旁的岩質行星，一面永遠向著恆星，一面永遠背著。日面乾熱、受閃焰直射，夜面封在冰川底下，只有兩者之間的晨昏帶溫度適中。夜面的冷空氣不斷越過晨昏線吹向日面。',
  style: 'tidalLock',
  radiusKm: 4400,
  gravity: 3.9,
  // One orbit of the star (and one turn of the planet).
  dayHours: 38.4,
  pressureKPa: 45,
  temperatureK: 240,
  atmosphere: { co2: 0.12, n2: 0.86, o2: 0, ar: 0.02 },
  // Mean over the band; the day side takes the star's flares head-on, the night side is shielded by the planet.
  surfaceRadiation: 0.5,
  // At the planet, mostly red and near-infrared light.
  insolation: 0.9,
  minOrbitKm: 200,
  capReserveKPa: 0,
  surface: ['solid', 'ice'],
  terrain: {
    reliefKm: 12,
    frequency: 1.6,
    octaves: 6,
    craters: 40,
    polarCapLat: 95,
  },
  palette: {
    low: '#3b2620',
    mid: '#7b4c38',
    high: '#b8876a',
    ice: '#dde7f0',
    atmosphere: [0.92, 0.6, 0.48],
    sunColor: [1, 0.6, 0.4],
  },
  tidalLock: { substellarLonDeg: 0, bandDeg: 15, nightK: 160, terminatorK: 262, substellarK: 355 },
  powerLines: { kw: 150, lossPer1000Km: 0.08 },
  annexRangeBonus: 1,
  // The cold edge of the band: habitats lose a little more heat to the wind.
  lifePowerMul: 1.1,
  dustStormChance: 0.12,
  storms: { globalChance: 0, radiusDeg: [5, 11], sols: [1.5, 5], driftDeg: [3, 8], atTerminator: true, solarMul: 0.4 },
  rename: [
    ['全球性沙塵暴', '全球性暴風'],
    ['沙塵暴', '暴風'], ['沙塵散了', '風停了'], ['沙塵', '強風'],
    ['太陽能晚上和沙塵暴時都會掉', '太陽能在晨昏帶很弱，暴風時也會掉'],
    ['隨緯度、晝夜與沙塵暴變化', '隨恆星高度與暴風變化'], ['輸出隨緯度、日照與沙塵變化', '輸出隨恆星高度與暴風變化'],
    ['車隊路線', '車隊路線與輸電線'],
    ['太陽閃焰', '紅矮星閃焰'], ['太陽監測器', '恆星監測器'],
    ['所有居民都算有屏蔽', '所有居民都算有屏蔽，也避開夜面寒風（保溫多耗的電減半）'],
  ],
  // The thicker air does a fair share of the braking.
  lander: { name: '晨昏級登陸艇', descentDvFactor: 0.15, ascentDvFactor: 1.2 },
  buildings: {
    patch: {
      outpost: {
        description: '登陸套件展開的充氣式居住艙，附放射性同位素電池和一具折疊風力機，約 30 kW，在晨昏帶哪一側都有電。',
        power: 30,
      },
      solar: {
        description: '1,000 m² 薄膜太陽能板，對準永遠不動的恆星。晨昏帶裡恆星貼著地平線，輸出很弱；納入腹地的日面區域恆星越高，發電越多。暴風來時要收板。',
      },
      reactor: { description: '100 kW 穩定電力，不受暴風影響。需要一個由飛船運下來的反應爐芯。' },
      icemine: {
        description: '鑽取地下水冰並融化。夜面整片是冰川，晨昏帶越靠夜側冰越淺越厚；日面幾乎沒有水。產量取決於這個區域的地下冰。',
      },
      greenhouse: {
        description: 'LED 補光的水耕溫室，可供約 65 人的食物。紅矮星的光偏紅，又低掛在地平線上，作物全靠燈。',
        power: -60,
      },
      berm: { description: '機器人把碎石堆在居住艙上，擋住紅矮星閃焰的質子，屏蔽 90% 地表輻射。保護 24 人。' },
      pad: { description: '整平並鋪上燒結板的降落場，四周立了擋風牆。消除登陸風險，並可為登陸艇加注地面燃料。' },
    },
    add: [
      {
        id: 'wind', name: '風力機', category: 'energy', annex: true, scalesWith: 'wind', wear: 0.6,
        description: '夜面的冷空氣不停越過晨昏線吹向日面，風從不停。發電量取決於這個區域的常年風力，山口最好；暴風超過切出風速時大多要停機。',
        cost: { metals: 3, polymers: 2, parts: 2 }, labor: 12, power: 30, staff: 0,
      },
    ],
    patchOrbital: {
      weathersat: { description: '在高軌道持續監看整條晨昏帶的暴風，位置與範圍隨時更新，並提前 3 sol 預報路徑。' },
      telescope: { description: '背對行星巡天，找出正在靠近的隕石。這裡的大氣很厚，小隕石還沒落地就燒光了，要提防的是在空中炸開的大塊隕石：20 公尺的約兩天前預警，50 公尺的約一週，落點也會越算越準。' },
      mirror: { description: '巨型薄膜反射鏡，把恆星光反射到晨昏帶，地面日照 +25%。' },
    },
  },
}
