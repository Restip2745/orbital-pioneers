import type { PlanetArchetype } from '../types'

/**
 * Nerin h — one ocean over the whole planet, modelled on the Earth of about
 * three billion years ago: 0.9 bar of nitrogen with 2 % carbon dioxide and a
 * trace of methane, no free oxygen and so no ozone (the ultraviolet is
 * fierce), a warm sea 4–5 km deep full of dissolved iron. A large moon raises
 * strong tides.
 *
 * Gameplay against the others: there is no ground. Outposts float; over a
 * ridge or a seamount no more than 3 km down they can moor and mine hot
 * vents, elsewhere they spend power to hold their place and drift off when it
 * runs out (sim/ocean.ts). Water, warmth and thick air cost nothing; metal,
 * deck space and power for everything at once are what is short.
 */
export const NERIN: PlanetArchetype = {
  id: 'global-ocean',
  name: '奈琳 h',
  tagline: '整顆星球都是海，沒有一塊陸地。哨站浮在海上，停電就會漂走，金屬要從海水和海底熱泉來。',
  description: '全球海洋行星，很像三十億年前的地球：濃厚的氮氣大氣、2% 二氧化碳，沒有氧氣，也沒有臭氧層擋紫外線。海深 4 到 5 公里，海水溫暖、溶滿了鐵，海底有火山脊、海山和熱泉。大衛星拉出強勁的潮汐。',
  difficulty: {
    level: 4, power: 3, supplies: 4, lift: 2, hazards: 4,
    note: '沒有陸地可以退：甲板、金屬和定位用電都要自己掙，缺一樣就停擺。第一座哨站選有熱泉的淺海山，站穩再往外擴。適合想挑戰的老手。',
  },
  style: 'ocean',
  radiusKm: 4800,
  gravity: 5.5,
  dayHours: 24.4,
  pressureKPa: 90,
  temperatureK: 291,
  // Methane (0.1 %) has no field here: it is counted with the nitrogen.
  atmosphere: { co2: 0.02, n2: 0.98, o2: 0, ar: 0 },
  // Thick air stops the particles. (The ultraviolet is another matter: nobody goes out without a suit.)
  surfaceRadiation: 0.01,
  insolation: 0.8,
  asteroids: true,
  minOrbitKm: 220,
  capReserveKPa: 0,
  sizeSpread: 0.1,
  surface: ['ocean'],
  terrain: { reliefKm: 1, frequency: 1.4, octaves: 4, craters: 0, polarCapLat: 78 },
  palette: {
    low: '#0a2a3f', mid: '#0f3a52', high: '#1c5a6b', ice: '#dfeaf0', sea: '#0b3048',
    storm: [[0.42, 0.47, 0.54], [0.93, 0.95, 0.98]],
    atmosphere: [0.62, 0.74, 0.92],
  },
  dustStormChance: 0.055,
  // Mild sea air: little heating; the pumps and scrubbers are most of it.
  lifePowerMul: 0.9,
  rename: [
    ['採冰採礦', '淡化與採礦'], ['自己的冰和礦', '自己的水溫和熱泉'], ['極區冰層', '高緯度海域'],
    ['全球性沙塵暴', '全球性風暴'], ['沙塵暴', '氣旋'], ['沙塵', '風雨'],
    ['甲烷液氧', '氫氧推進劑'], ['Sabatier 燃料廠', '電解燃料廠'], ['Sabatier', '電解燃料廠'],
    ['用水和二氧化碳製造燃料', '電解海水製造燃料'],
    ['大氣處理機', '海水電解廠'], ['冰層開採機', '海水淡化機'], ['礦場與冶煉爐', '熱泉採礦平台'],
    ['登陸墊', '降落甲板'], ['前哨核心艙', '前哨浮台'], ['地面中繼塔', '中繼浮標'], ['重型發射場', '海上發射平台'],
    ['極冠冰層太軟，無法承載基地', '這裡一年到頭結著海冰，浮冰會擠壞平台'], ['極冠上無法建站', '結冰的海面無法建站'], ['極冠的冰上', '結冰的海面'],
    ['運輸道路與集散站', '航道浮標與集散浮台'], ['運輸道路', '航道'], ['道路與集散站', '航道與集散浮台'], ['道路', '航道'],
    ['車隊路線', '海上航線'], ['車隊', '船隊'], ['通車', '通航'], ['修建路線', '開設航線'], ['修一條路', '開一條航線'], ['修路', '開航線'], ['一塊空地', '一片空的海域'], ['內的空地', '內的空海域'], ['陸路', '海路'], ['巡邏車', '工作艇'],
    ['開探測車過去', '開探測船過去'], ['探測車', '探測船'], ['開車', '開船'], ['停車', '停船'], ['車速', '船速'], ['全員上車', '全員上船'], ['風暴中車開得', '風暴中船開得'], ['待在車裡', '待在船上'], ['車上可載', '船上可載'],
    ['熔岩管', '緩流區'], ['天然輻射屏蔽：在這裡建的哨站，所有居民都算有屏蔽', '主要海流從旁邊繞過：在這裡的哨站，定位用電只要四成'],
    ['淺層冰脈', '淺層冷水'], ['冰脈', '淺層冷水'], ['冰礦產量 +50%', '溫差電廠發電 +30%'], ['高品位礦脈', '高品位熱泉礦'],
    ['過氯酸鹽', '硫化氫'], ['風化層燒結', '玄武岩纖維'], ['風化層', '海床沉積物'], ['覆土屏蔽', '水下居住艙'],
    ['地面中繼', '海上中繼'], ['地面研究站', '海洋研究站'], ['地表溫度', '海面溫度'], ['地面上', '海上'], ['地面', '海上'],
    ['降落在地表', '降落在海上'], ['地表', '海面'],
  ],
  // Carbon would have to be drawn from the sea: hydrogen and oxygen come straight from the water.
  // Thick air does the braking; the climb is long.
  lander: { name: '信天翁級登陸艇', isp: 450, descentDvFactor: 0.06, ascentDvFactor: 1.2 },
  // Most of the way down is flown behind the heat shield and under parachutes.
  arkEntryShare: 0.3,
  // Without coasts to break on, cyclones last for weeks (the longest on record, over open ocean, reached 36 days).
  storms: { globalChance: 0, radiusDeg: [4, 9], sols: [9, 32], driftDeg: [1.5, 4], solarMul: 0.3, cyclones: true },
  buildings: {
    remove: ['pfc', 'deepdrill', 'berm', 'massdriver'],
    patch: {
      outpost: {
        name: '前哨浮台', deck: 0, deckSlots: 8,
        description: '登陸套件在海面展開的浮台：充氣居住艙坐在細長的立柱浮筒上，長浪從底下通過，台面幾乎不動。附一具 45 kW 小型核分裂電源和定位推進器，有 8 個甲板位置可以放設施。',
        power: 45,
      },
      arkhull: { deck: 0, deckSlots: 24 },
      habitat: { deck: 2, description: '加壓居住艙，可住 12 人，裝在浮台上層甲板。外面氣壓和地球差不多，但空氣裡沒有氧氣，紫外線也很強。' },
      solar: { deck: 3, description: '鋪在甲板上緣的薄膜太陽能板，一座就佔 3 個甲板位置。陽光比地球弱兩成，多雲和氣旋來時會掉很多。' },
      reactor: { deck: 2, power: 100, description: '100 kW 穩定電力，用海水冷卻，效率很好。停電就會漂走的地方，這是最可靠的底。需要一個由飛船運下來的反應爐芯。' },
      rectenna: { name: '浮動整流天線', deck: 0, description: '漂在哨站旁的網狀天線，接收輸電衛星從軌道送來的微波。' },
      icemine: {
        name: '海水淡化機', description: '海水到處都是，用逆滲透膜濾掉鹽分就能喝。這是全球海洋世界最便宜的資源。',
        cost: { metals: 2, polymers: 1, parts: 1 }, labor: 10, power: -15, staff: 1, produces: { water: 3 }, scalesWith: undefined, annex: false,
      },
      atmo: {
        name: '海水電解廠', description: '空氣裡一點氧也沒有。把淡化後的水電解成氧氣，住在這裡的每一口氣都要靠它。',
        power: -45, produces: { oxygen: 0.05 }, consumes: { water: 0.06 },
      },
      greenhouse: { deck: 2, description: '濾掉紫外線的雙層玻璃溫室。海上氣溫溫和，不太需要加熱，但很佔甲板。可供約 65 人的食物。', power: -35 },
      sabatier: {
        name: '電解燃料廠', deck: 2,
        description: '把淡水電解成液氫和液氧，讓信天翁級登陸艇在海上加注回程燃料，盈餘可隨返航的登陸艇送回飛船。只需要水和電。',
        power: -200, consumes: { water: 2.8 },
      },
      mine: {
        name: '熱泉採礦平台', maxDepthKm: 3, deck: 0, wear: 1.8,
        description: '用遙控採掘機挖海底熱泉堆出來的硫化礦，富含銅、鋅和鐵。只能設在水深 3 km 以內、有熱泉的地方。產量取決於熱泉的礦質，深海高壓讓它常故障。',
        cost: { metals: 8, polymers: 3, parts: 5 }, labor: 35, power: -80, staff: 3, produces: { metals: 0.36 },
      },
      chem: {
        deck: 2, description: '從海水和空氣取出二氧化碳，和電解來的氫合成聚合物。甲板、浮筒和溫室都靠它，產量不受地點影響，但很耗電。',
        power: -110, produces: { polymers: 0.1 }, consumes: { water: 0.2 },
      },
      fab: { deck: 2 },
      pad: { name: '降落甲板', deck: 2, cost: { metals: 3, polymers: 3 }, description: '會主動補償搖晃的降落甲板。消除登陸風險，並可為登陸艇加注海上生產的燃料。' },
      commtower: { name: '中繼浮標', deck: 0, description: '高桅杆的浮標，把訊號傳得更遠，讓附近的哨站保持聯絡。' },
      lab: { name: '海洋研究站', description: '分析海水、熱泉和海底岩芯，產生研究點數。只有人能操作。' },
      launchpad: { name: '海上發射平台', deck: 6 },
      depot: { description: '起重機、快艇和倉庫，讓連到這座哨站的航線運量加倍，腹地運輸的損耗也變少。' },
    },
    add: [
      {
        id: 'deck', name: '甲板模組', category: 'logistics', deck: 0, deckSlots: 5, wear: 0.15,
        description: '一塊新的浮筒與甲板，接在哨站旁，多出 5 個甲板位置。海上沒有現成的地，設施都要站在甲板上，位置用完就不能再蓋。',
        cost: { metals: 3, polymers: 8 }, labor: 26, power: 0, staff: 0,
      },
      {
        id: 'subhab', name: '水下居住艙', category: 'living', minLevel: 2, deck: 0, wear: 0.7,
        description: '吊在浮台下方 30 公尺的居住艙，可住 10 人。那個深度沒有風浪和紫外線，也不佔甲板，但造價較高。',
        cost: { metals: 5, polymers: 7, parts: 1 }, labor: 26, power: 0, staff: 0, housing: 10, shielding: 10,
      },
      {
        id: 'otec', name: '溫差電廠', category: 'energy', deck: 2, scalesWith: 'heat', wear: 0.8,
        description: '用一千公尺長的管子抽上 4 °C 的深層冷水，靠它和溫暖海面的溫差發電，日夜不停。只在暖海有用：海面越暖發電越多，高緯度完全發不了電。抽上來的水帶著鐵，是沉鐵廠的原料。',
        cost: { metals: 9, polymers: 10, parts: 5 }, labor: 55, power: 100, staff: 1,
      },
      {
        id: 'wind', name: '浮式風力機', category: 'energy', deck: 0, wear: 1.3,
        description: '立在自己浮筒上的風力機。海上風穩定，哪裡都能設，但暴風和巨浪來時要停機。',
        cost: { metals: 3, polymers: 2, parts: 2 }, labor: 14, power: 24, staff: 0,
      },
      {
        id: 'ironworks', name: '沉鐵廠', category: 'extraction', requires: ['otec'], scalesWith: 'heat',
        description: '這片沒有氧氣的海溶滿了鐵。把溫差電廠抽上來的水通一點氧，鐵就變成鐵鏽沉下來，再還原成鋼。產量跟著溫差電廠的水量走，每噸鐵用掉 0.14 噸氧氣。',
        cost: { metals: 4, polymers: 3, parts: 3 }, labor: 28, power: -45, staff: 2,
        produces: { metals: 0.12 }, consumes: { oxygen: 0.017 },
      },
      {
        id: 'magworks', name: '海水煉鎂廠', category: 'extraction', deck: 2, minLevel: 2,
        description: '每噸海水有 1.3 公斤鎂。沉澱、烘乾，再用電解煉成輕而強的結構金屬。不挑地點，但非常耗電。',
        cost: { metals: 8, polymers: 4, parts: 5 }, labor: 40, power: -260, staff: 3, produces: { metals: 0.2 }, consumes: { water: 0.1 },
      },
      {
        id: 'algae', name: '封閉式藻類養殖艙', category: 'living', minLevel: 2,
        description: '在透明管子裡養藻類，和外面的海完全隔開。長得快，除了食物還會放出一點氧氣。可供約 50 人的食物。',
        cost: { metals: 3, polymers: 5, parts: 2 }, labor: 24, power: -40, staff: 1, produces: { food: 0.03, oxygen: 0.012 }, consumes: { water: 0.03 },
      },
    ],
    removeOrbital: ['mirror'],
    patchOrbital: {
      weathersat: { description: '在高軌道持續監看整片海洋：氣旋、大渦旋和海流的位置隨時更新，並提前 3 sol 預報路徑。' },
      telescope: { description: '背對行星巡天，尋找附近的小行星，也事先算出隕石的落點。這裡的大氣很厚，隕石大多在高空就燒光或炸開，很少傷到地面。萬一有大塊的朝哨站來，20 公尺的約兩天前就能預警，50 公尺的約一週。' },
      powersat: { description: '把飛船反應爐的電力以微波送到有浮動整流天線的哨站，合計 600 kW。哨站搬到哪裡都收得到。' },
    },
  },
}
