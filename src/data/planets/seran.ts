import type { PlanetArchetype } from '../types'

/**
 * Seran d — a methane-sea world, a large moon tidally locked to a gas giant.
 * Its nitrogen atmosphere is half again as dense as Earth's at the surface and
 * thick with orange photochemical haze; the surface sits at −179 °C. Methane
 * and ethane fall as rain, cut river valleys into the water-ice bedrock and
 * collect in seas around the poles (the north sinks deeper than the south, so
 * most of the sea is there). Around the equator the wind piles dark organic
 * sand into long dunes.
 *
 * Gameplay against Arden and Talis: no pressure suits and almost no radiation,
 * cheap landings under parachutes and plentiful fuel; but the sun is a smudge
 * at 1% of Earth's, the cold air drains heat from every habitat, and metal is
 * rare. Power comes from the fission kit, reactor cores sent down from the
 * ark, rivers of methane, slow wind turbines and beamed power from orbit.
 * Burning the methane is not a power source: there is no free oxygen, and
 * splitting water to get it costs more energy than the flame gives back.
 */
export const SERAN: PlanetArchetype = {
  id: 'methane-sea',
  name: '瑟蘭 d',
  tagline: '甲烷海洋與橘色濃霧。不用加壓衣，燃料遍地，但陽光幾乎沒有，保溫很耗電。',
  difficulty: {
    level: 2, power: 4, supplies: 3, lift: 1, hazards: 2,
    note: '起降最省，也不怕輻射，難在每個人都要靠電保暖，太陽能又派不上用場。先蓋好電廠，再叫醒更多人。',
  },
  description: '環繞氣態巨行星、潮汐鎖定的大型衛星。濃厚的氮氣大氣，地表 −179 °C，甲烷雨在水冰基岩上刻出河谷，匯成極區的甲烷海；赤道一帶是暗色有機沙丘。',
  style: 'methaneSea',
  hazy: true,
  radiusKm: 2600,
  gravity: 1.4,
  // Tidally locked: one orbit of the gas giant is one day.
  dayHours: 48,
  pressureKPa: 150,
  temperatureK: 94,
  // About 95% nitrogen and 5% methane (no field for methane: it is left out of the sum).
  atmosphere: { co2: 0, n2: 0.95, o2: 0, ar: 0 },
  // A thick atmosphere and the giant's magnetosphere: barely more than background.
  surfaceRadiation: 0.005,
  insolation: 0.011,
  // The haze reaches up hundreds of kilometres: low orbits drag.
  minOrbitKm: 700,
  capReserveKPa: 0,
  surface: ['solid', 'ice', 'ocean'],
  terrain: {
    reliefKm: 4,
    frequency: 1.5,
    octaves: 6,
    craters: 16,
    polarCapLat: 95,
    seaCover: 0.09,
  },
  palette: {
    low: '#4b3622',
    mid: '#7e5c38',
    high: '#cfb183',
    ice: '#ddcfb0',
    stain: '#2c2015',
    sea: '#100c09',
    atmosphere: [1.0, 0.68, 0.28],
  },
  dustStormChance: 0.03,
  // Habitats lose heat to −179 °C air by convection: about 60% more power per person to stay warm.
  lifePowerMul: 1.6,
  rename: [
    ['全球性沙塵暴', '全球性季風暴雨'], ['沙塵暴', '甲烷暴雨'], ['沙塵', '暴雨'],
    ['過氯酸鹽', '氰化物'], ['風化層燒結', '冰岩燒結'], ['風化層', '冰岩砂'],
    ['Sabatier 燃料廠', '甲烷燃料廠'], ['Sabatier', '甲烷燃料廠'],
    ['用水和二氧化碳製造燃料', '抽取甲烷、電解冰取得液氧製造燃料'],
    ['天然輻射屏蔽：在這裡建的哨站，所有居民都算有屏蔽', '避開寒風：在這裡建的哨站，保溫多耗的電減半'], ['熔岩管', '溶蝕洞穴'], ['淺層冰脈', '有機沉積層'], ['冰礦產量 +50%', '化工廠產量 +50%'], ['高品位礦脈', '隕鐵碎塊'], ['冰脈', '有機沉積層'],
    ['大氣處理機', '電解槽'], ['冰層開採機', '冰岩採掘機'],
    ['太陽能晚上和沙塵暴時都會掉', '這裡的陽光只有地球的 1%，太陽能幾乎派不上用場'], ['，記得同時加蓋覆土屏蔽', ''],
  ],
  // Parachutes and the thick air do nearly all the braking; the climb back out fights the drag.
  lander: { name: '霧原級登陸艇', descentDvFactor: 0.05, ascentDvFactor: 1.35 },
  storms: { globalChance: 0.02, radiusDeg: [5, 14], sols: [2, 8], driftDeg: [2, 6] },
  buildings: {
    remove: ['pfc', 'deepdrill', 'berm'],
    patch: {
      outpost: {
        description: '登陸套件展開的充氣式居住艙，加厚的隔熱層，附一具 45 kW 小型核分裂電源。這裡的太陽能指望不上。',
        power: 45,
      },
      solar: {
        hidden: true,
        description: '日照只有地球的 1%，還被橘色霧霾吃掉大半。登陸套件附的板子只夠點亮幾盞燈，不值得再蓋。',
      },
      reactor: {
        description: '130 kW 穩定電力。−179 °C 的空氣是極好的散熱器，熱機效率比在溫暖的星球高三成。需要一個由飛船運下來的反應爐芯。',
        power: 130,
      },
      habitat: { description: '加厚隔熱的居住艙，可住 12 人。外面的冷空氣會不斷帶走熱量，住的人越多，保溫越耗電。' },
      icemine: {
        name: '冰岩採掘機',
        description: '這裡的岩石就是 −179 °C 的水冰，硬得像花崗岩。高地的冰岩直接露在地表，沙丘區要先挖開幾公尺的有機砂。產量取決於這個區域裸露的冰岩。',
      },
      atmo: {
        name: '電解槽', description: '大氣是氮氣和甲烷，一點氧也沒有。把融冰水電解成氧氣。',
        power: -45, produces: { oxygen: 0.05 }, consumes: { water: 0.06 },
      },
      greenhouse: {
        description: '這裡的陽光等於沒有，作物全靠 LED 照明，加上保溫，比在阿登耗電一倍多。可供約 65 人的食物。',
        power: -110,
      },
      sabatier: {
        name: '甲烷燃料廠',
        description: '甲烷直接從空氣和湖裡抽，只要電解融冰取得液氧，就能讓登陸艇在地面加注回程燃料，盈餘可隨返航的登陸艇送回飛船。',
        power: -110, produces: { methalox: 3 }, consumes: { water: 1 },
      },
      chem: {
        name: '化工廠', annex: true, scalesWith: 'carbon',
        description: '沙丘的有機砂和霧霾落下的托林，本來就是現成的碳氫化合物。產量取決於這個區域的有機物含量，沙丘帶最高。',
        produces: { polymers: 0.22 }, consumes: { water: 0.03 },
      },
      mine: {
        description: '金屬埋在冰殼底下的岩核裡，地表只有撞擊坑留下的隕鐵和少量礦物沙。產量取決於這個區域的金屬豐度，這顆星球大多很低。',
      },
      pad: { description: '整平冰岩、鋪上燒結隔熱板的降落場。消除登陸風險，並可為登陸艇加注地面燃料。' },
    },
    add: [
      {
        id: 'hydro', name: '甲烷水力站', category: 'energy', annex: true, scalesWith: 'flow',
        description: '甲烷雨匯成的河流在低重力下流得慢，但水量大，攔一道低壩就能發電。發電量取決於這個區域的逕流，暴雨時更多，靠近海岸的河口最好。',
        cost: { metals: 5, polymers: 3, parts: 3 }, labor: 30, power: 70, staff: 1,
      },
      {
        id: 'wind', name: '風力機', category: 'energy', annex: true, wear: 0.6,
        description: '地面的風很弱，但空氣密度是地球的四倍多，慢慢轉的大葉片也能穩定發一點電。到哪裡都能蓋。',
        cost: { metals: 2, polymers: 2, parts: 1 }, labor: 10, power: 14, staff: 0,
      },
      {
        id: 'floater', name: '浮動採集平台', category: 'extraction', annex: true, onSea: true, minLevel: 2,
        description: '漂在甲烷海上的錨泊平台，從海裡分離溶解的乙烷、苯和腈類，是最濃的碳氫原料。只能蓋在已經納入腹地的海面區域。',
        cost: { metals: 4, polymers: 5, parts: 2 }, labor: 30, power: -30, staff: 2,
        produces: { polymers: 0.3 },
      },
      {
        id: 'seabuoy', name: '海洋觀測浮台', category: 'science', annex: true, onSea: true, minLevel: 2,
        description: '在甲烷海上量測潮汐、海流與溶解的有機物，順便找找海底有沒有比化學更有趣的東西。只能蓋在海面區域。',
        cost: { metals: 3, polymers: 3, parts: 2 }, labor: 20, power: -15, staff: 1, research: 0.35,
      },
    ],
    removeOrbital: ['mirror'],
    patchOrbital: {
      weathersat: { description: '在高軌道用紅外線穿透霧霾，持續監看整顆星球的甲烷暴雨，位置與範圍隨時更新，並提前 3 sol 預報路徑。' },
      telescope: { description: '背對行星巡天，找出正在靠近的隕石。這裡的大氣很厚，小隕石還沒落地就燒光了，要提防的是在空中炸開的大塊隕石：20 公尺的約兩天前預警，50 公尺的約一週，落點也會越算越準。' },
      powersat: { description: '把飛船反應爐的電力以微波送到有整流天線的基地，合計 600 kW。在缺陽光的瑟蘭 d，這是最大的一筆電力。' },
    },
  },
}
