import type { PlanetArchetype } from '../types'

/**
 * Talis c — an ice-shell ocean world. A rocky core about the size of the
 * Moon's, wrapped in a few hundred kilometres of water: a global salty ocean
 * under an ice crust 3–40 km thick. Radiogenic heat from the core keeps the
 * ocean liquid; a large moon on an eccentric orbit flexes the shell, cracking
 * it into long ridges (lineae) and, where it is thin, into chaos terrain where
 * brine has welled up and frozen. There is no air and no magnetic field, and
 * the star is far away: the surface sits near −130 °C under a quarter of
 * Earth's sunlight.
 *
 * Gameplay inverts Arden: water is everywhere (the ground is ice); metal only
 * comes from frozen brine salts in chaos terrain and meteoritic iron in
 * craters; carbon comes from the reddish salt stains; power is scarce, and the
 * ocean's warmth under a thin shell is the best source of it.
 */
export const TALIS: PlanetArchetype = {
  id: 'ice-shell-ocean',
  name: '塔利斯 c',
  tagline: '冰殼下的全球海洋。水到處都是，金屬、碳和電力稀缺。',
  difficulty: {
    level: 2, power: 3, supplies: 3, lift: 2, hazards: 2,
    note: '水和氧用不完，但陽光弱、金屬和碳都少。先把反應爐和溫差熱機安排好，之後就會很穩。',
  },
  description: '冰殼覆蓋全球鹹水海洋的冰質行星，幾乎沒有大氣，沒有全球磁場。大衛星的潮汐把冰殼撐出長條裂紋，冰殼薄的地方有海水湧上凍結的混沌地形。',
  style: 'iceShell',
  airless: true,
  radiusKm: 3300,
  gravity: 2.4,
  dayHours: 41,
  // A trace exosphere of radiolytic O₂: effectively vacuum.
  pressureKPa: 1e-7,
  temperatureK: 143,
  atmosphere: { co2: 0, n2: 0, o2: 1, ar: 0 },
  surfaceRadiation: 0.8,
  insolation: 0.25,
  asteroids: true,
  minOrbitKm: 40,
  capReserveKPa: 0,
  surface: ['ice'],
  terrain: {
    reliefKm: 4,
    frequency: 1.4,
    octaves: 6,
    craters: 14,
    polarCapLat: 95,
    shellKm: [3, 40],
  },
  palette: {
    low: '#8796a3',
    mid: '#c3d0d9',
    high: '#eef3f7',
    ice: '#ffffff',
    stain: '#9a5a3c',
    atmosphere: [0.6, 0.75, 0.95],
  },
  dustStormChance: 0.025,
  rename: [
    ['電動除塵面板', '面板除霜'], ['太陽能板積塵速度', '太陽能板積冰速度'],
    ['全球性沙塵暴', '全球性冰羽'], ['沙塵暴', '冰羽'], ['沙塵', '冰羽'],
    ['過氯酸鹽', '輻解氧化物'], ['風化層燒結', '冰材燒結'], ['風化層', '冰層'],
    ['甲烷液氧', '氫氧推進劑'], ['Sabatier 燃料廠', '電解燃料廠'], ['Sabatier', '電解燃料廠'],
    ['用水和二氧化碳製造燃料', '電解水製造燃料'],
    ['熔岩管', '冰穴'], ['淺層冰脈', '鹽滷囊'], ['冰礦產量 +50%', '化工廠產量 +50%'], ['高品位礦脈', '隕鐵碎塊'], ['冰脈', '鹽滷囊'], ['稀薄的大氣擋不住小隕石', '沒有大氣能擋住小隕石'],
    ['同一塊岩石', '同一座冰丘'], ['那塊岩石', '那座冰丘'],
    ['大氣處理機', '電解槽'], ['冰層開採機', '採冰機'], ['覆土屏蔽', '冰下掩埋'],
  ],
  // Carbon is scarce and water is the ground: a hydrolox lander, fuelled by electrolysing ice.
  lander: { name: '冰原級登陸艇', isp: 450 },
  storms: { globalChance: 0, radiusDeg: [6, 16], sols: [4, 25], driftDeg: [0, 0], atVents: true },
  buildings: {
    remove: ['pfc', 'deepdrill'],
    patch: {
      berm: {
        name: '冰下掩埋',
        description: '機器人在冰面熔出深坑，把居住艙沉進去再用冰回填。數公尺的冰擋掉 90% 地表輻射。保護 24 人。',
      },
      solar: { description: '1,000 m² 薄膜太陽能板。這裡日照只有地球的四分之一，冰羽落下的冰晶也會蓋住板面。' },
      reactor: { description: '100 kW 穩定電力，不受冰羽與夜晚影響。需要一個由飛船運下來的反應爐芯。' },
      icemine: {
        name: '採冰機', description: '地面就是水冰，切塊後融化即可。這是冰殼世界最便宜的資源。',
        cost: { metals: 3, polymers: 1, parts: 1 }, power: -30, produces: { water: 2.5 },
      },
      atmo: {
        name: '電解槽', description: '這裡沒有大氣可以處理。把融冰水電解成氧氣，氫氣留給燃料廠。',
        power: -45, produces: { oxygen: 0.05 }, consumes: { water: 0.06 },
      },
      sabatier: {
        name: '電解燃料廠',
        description: '把融冰水電解成液氫和液氧，讓冰原級登陸艇在地面加注回程燃料，盈餘可隨返航的登陸艇送回飛船。只需要水和電。',
        power: -200, consumes: { water: 2.8 },
      },
      chem: {
        name: '化工廠', annex: true,
        description: '從鹽斑的有機物和 CO₂ 霜取碳，合成聚合物。產量取決於這個區域的碳含量。',
        scalesWith: 'carbon',
      },
      mine: {
        description: '採集混沌地形裡凍結的鹽類礦物和撞擊坑的隕鐵並冶煉。冰殼世界金屬稀少，產量取決於這個區域的金屬豐度。',
      },
      pad: { description: '把冰面整平、鋪上燒結隔熱板的降落場。消除登陸風險，並可為登陸艇加注地面燃料。' },
    },
    add: [
      {
        id: 'thermal', name: '溫差熱機', category: 'energy', annex: true, maxShellKm: 12,
        description: '在冰殼薄的暖區打一口熱管井，用底下接近 0 °C 的鹽水和 −130 °C 地表之間的溫差推動史特林發電機。冰殼越薄，發電越多。',
        cost: { metals: 6, polymers: 2, parts: 4 }, labor: 35, power: 80, staff: 1, scalesWith: 'heat',
      },
      {
        id: 'borehole', name: '熔冰鑽探站', category: 'science', minLevel: 3, maxShellKm: 15, drillKmPerSol: 0.12,
        description: '核熱熔冰頭一路往下熔穿冰殼，沿途保溫套管讓孔不再凍上。冰殼越薄越快觸及海洋，之後可以蓋海水提取廠。',
        cost: { metals: 15, polymers: 6, parts: 8 }, labor: 60, power: -150, staff: 3,
      },
      {
        id: 'seawater', name: '海水提取廠', category: 'extraction', minLevel: 3, requires: ['borehole'], needsOcean: true,
        description: '從鑽孔抽上海水，蒸發分離溶解的鹽類，再提煉出金屬和碳。不受區域礦產限制。',
        cost: { metals: 10, polymers: 4, parts: 6 }, labor: 50, power: -120, staff: 3,
        produces: { metals: 0.35, polymers: 0.08 }, consumes: { water: 0.2 },
      },
    ],
    patchOrbital: {
      mirror: { description: '巨型薄膜反射鏡，把更多陽光導向地面，日照 +25%。這裡沒有大氣可以留住熱，不會改變氣候。', terraformKPerYear: 0 },
      weathersat: { description: '在高軌道持續監看所有噴口的冰羽，位置與範圍隨時更新，並提前 3 sol 預報。' },
    },
  },
}
