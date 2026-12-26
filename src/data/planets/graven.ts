import type { PlanetArchetype } from '../types'

/**
 * Graven f — a temperate super-Earth: 1.4 times Earth's radius and about
 * three Earth masses, so it pulls 1.65 g at the surface. Its nitrogen air is
 * three times as dense as Earth's, with a few percent CO₂ and no free oxygen;
 * the strong magnetic field and the thick air keep radiation down to
 * background. It is a little colder than Earth, with ice at the poles and water
 * under the ground everywhere else, and the heavy wet air builds violent
 * thunderstorms. A hot, slowly cooling interior keeps the crust moving:
 * earthquakes are common and geothermal heat is close to the surface.
 *
 * The catch is the gravity well. Low orbit is at 11–12 km/s (Arden's is 3):
 * a methalox rocket would have to be 98% propellant to get there, which no
 * vehicle can be. Only nuclear-thermal engines (Isp ~880 s) make the climb, and
 * even they burn about four times their own dry mass in liquid hydrogen. The
 * lander's tanks hold hydrogen, a fraction of the mass of the methalox they
 * were built for, so the ark can afford only a handful of round trips; going
 * down is cheap (parachutes in the dense air do most of it), coming back up is
 * not. The way to live here is to bring the ark down early and grow over the
 * ground, by convoy and pioneer team.
 *
 * In place of the second ark, the long goal is to win back the way out: a
 * ground-built nuclear-thermal launch complex that puts the colony's own
 * rocket into orbit (milestone 突破重力井).
 */
export const GRAVEN: PlanetArchetype = {
  id: 'super-earth',
  name: '葛瑞文 f',
  tagline: '高重力超級地球。空氣濃、水不缺，但升空極貴：方舟最好早點降落，從地面慢慢擴張。',
  difficulty: {
    level: 2, power: 1, supplies: 1, lift: 4, hazards: 3,
    note: '關鍵只有一個：早早讓方舟降落。登陸艇的燃料只夠來回幾趟，留在軌道上會斷糧。降落後資源都在手邊，不太需要另建哨站就能喚醒所有人。',
  },
  description: '半徑是地球 1.4 倍、表面重力 1.65 g 的溫和超級地球。濃厚的氮氣大氣是地球的三倍氣壓，沒有氧氣；強磁場和厚大氣擋掉了輻射。地下處處有水，極區有冰冠，炎熱的地函讓地震頻繁、地熱很淺。',
  radiusKm: 8900,
  gravity: 16.2,
  dayHours: 30.5,
  pressureKPa: 320,
  temperatureK: 279,
  atmosphere: { co2: 0.04, n2: 0.95, o2: 0, ar: 0.01 },
  // A strong field and 30 t of air over every square metre: barely above background.
  surfaceRadiation: 0.008,
  insolation: 0.78,
  // Dense air reaches high: low orbits drag.
  minOrbitKm: 350,
  capReserveKPa: 0,
  surface: ['solid', 'ice'],
  terrain: {
    // Rock can't hold up tall mountains under 1.65 g, and weather wears craters down.
    reliefKm: 7,
    frequency: 1.8,
    octaves: 6,
    craters: 10,
    polarCapLat: 68,
  },
  palette: {
    low: '#36332c',
    mid: '#65604f',
    high: '#a39a80',
    ice: '#e8eef2',
    atmosphere: [0.5, 0.66, 1.0],
    // Thunderheads: grey bases, white tops.
    storm: [[0.5, 0.53, 0.58], [0.95, 0.96, 0.98]],
  },
  // Thunderstorms: heavy wet air, frequent and short.
  dustStormChance: 0.06,
  storms: { globalChance: 0.01, radiusDeg: [4, 10], sols: [1, 4], driftDeg: [3, 8], solarMul: 0.3 },
  // The lander's methalox tanks hold liquid hydrogen: about a sixth of the mass.
  landerFuelMul: 0.16,
  // Behind its heat shield the ark's hull is slowed to a few hundred m/s by the dense air; the engine
  // kills the rest and fights 1.65 g all the way down (gravity losses), about 14% of orbital speed in all.
  arkEntryShare: 0.14,
  // Seeds vary the size by ±8% (1.5–1.8 g), not ±20%: past 2 g even nuclear-thermal landers barely make orbit.
  sizeSpread: 0.08,
  // A two-stage nuclear-thermal rocket for a 15 t capsule: about 1,500 t at liftoff, most of it hydrogen.
  liftoff: { fuelT: 1200, adults: 4 },
  // Landing early is the plan here: the pods come down braced and running, and people are woken as the ground can take them.
  arkPodsLand: true,
  rename: [
    ['全球性沙塵暴', '全球性風暴季'],
    ['沙塵暴', '雷暴'], ['沙塵散了', '雷雨停了'], ['沙塵', '暴雨'],
    ['過氯酸鹽', '硫化物'], ['風化層燒結', '玄武岩燒結'], ['風化層', '土壤'],
    ['甲烷液氧', '艇用液氫'], ['Sabatier 燃料廠', '電解製氫廠'], ['Sabatier', '電解製氫廠'],
    ['用水和二氧化碳製造燃料', '電解水製造液氫'],
    ['鑽取地下水冰並融化', '鑽井抽取地下水'], ['地下水冰含量', '地下含水量'], ['水冰訊號', '含水訊號'],
    ['冰層開採機', '地下水井'], ['開採冰層', '抽取地下水'], ['冰層開採', '抽取地下水'],
    ['冰層深度', '地下水位'], ['冰層深', '水位深'], ['含冰量', '含水量'], ['越亮越多冰', '越亮水越多'],
    ['淺層冰脈', '淺層含水層'], ['冰礦產量 +50%', '水井產量 +50%'], ['冰脈', '含水層'], ['發現淺層冰透鏡', '發現淺層含水層'],
    ['覆土屏蔽', '防震基座'],
    // Lava tubes form here too (narrower under 1.65 g), but with background radiation their shielding changes nothing.
    ['天然輻射屏蔽：在這裡建的哨站，所有居民都算有屏蔽', '天然掩體：雷暴和地震時可以躲進去；這裡的輻射本來就接近背景值，屏蔽派不上用場'],
  ],
  // Nuclear-thermal: the only engine that climbs out of this well. Heavier, for the reactor and the 1.65 g legs.
  lander: { name: '重力井級核熱登陸艇', isp: 880, dryMassT: 18, descentDvFactor: 0.05, ascentDvFactor: 1.15 },
  buildings: {
    // No radiation to shield against; nothing to warm up; nothing a mass driver could throw through 3 bar of air at 12 km/s.
    remove: ['berm', 'pfc', 'massdriver'],
    patch: {
      outpost: {
        description: '登陸套件展開的居住艙，附放射性同位素電源。艙內和外面同樣是 3 大氣壓，不必承受壓差，但氮氣分壓太高會讓人醉氮，艙內換成氦氧混合氣。',
      },
      habitat: { description: '和外面同壓的居住艙，換成氦氧混合氣，含生命維持迴路。容納 12 人。1.65 g 下床鋪和座椅都加了支撐。' },
      solar: { description: '1,000 m² 薄膜太陽能板。厚大氣和雲層吃掉不少陽光，雷暴時幾乎發不了電。' },
      reactor: { description: '100 kW 穩定電力，不受雷暴與夜晚影響。需要一個由飛船運下來的反應爐芯。' },
      icemine: {
        name: '地下水井',
        description: '鑽井抽取地下水。地殼裡到處有水，低地與盆地水位最淺。產量取決於這個區域的地下含水量。',
      },
      atmo: { description: '大氣裡有 4% 的 CO₂，以固態氧化物電解從中製造氧氣。' },
      sabatier: {
        name: '電解製氫廠',
        description: '電解水再把氫冷到 −253 °C 液化，給核熱登陸艇和發射場用。非常耗電，產量也低：在這裡燃料是最貴的東西。',
        power: -300, produces: { methalox: 0.25 }, consumes: { water: 2.3 },
      },
      pad: { description: '整平並灌漿的厚混凝土降落場，撐得住 1.65 g 下的核熱登陸艇。消除登陸風險，並可為登陸艇加注地面液氫。' },
      launchpad: {
        name: '核熱發射場', minLevel: 4, requires: ['sabatier', 'pad', 'reactor', 'cleanroom'], requiresItem: 'reactorCore',
        description: '化學火箭爬不出這口重力井，只有核熱引擎做得到。在地面造的兩節式核熱火箭，用一個反應爐芯當第一節的熱源。囤夠 1,200 t 液氫、太空艙零件和航電，就能進行第一次載人升空（突破重力井）；之後若軌道上有船塢，每 sol 可送約 0.6 t 貨物上去，每 t 要燒約 6 t 液氫。',
        cost: { metals: 300, polymers: 80, parts: 120 }, labor: 1500, power: -200, staff: 8,
        launch: { tPerSol: 0.6, methaloxPerT: 6, items: true },
      },
    },
    add: [
      {
        id: 'geothermal', name: '地熱電廠', category: 'energy', minLevel: 2, wear: 0.8,
        description: '超級地球的地函比地球熱，地熱梯度很陡，鑽兩三公里就有 200 °C 的熱水。到處都能蓋，穩定不受天氣影響，只是鑽井很花工。',
        cost: { metals: 10, polymers: 2, parts: 6 }, labor: 70, power: 80, staff: 1,
      },
      {
        id: 'wind', name: '風力機', category: 'energy', annex: true, wear: 0.7,
        description: '空氣密度是地球的三倍多，同樣的風速吹出三倍的電。雷暴時要順槳停機。',
        cost: { metals: 3, polymers: 2, parts: 2 }, labor: 12, power: 35, staff: 0,
      },
    ],
    removeOrbital: ['mirror'],
    patchOrbital: {
      weathersat: { description: '在高軌道持續監看整顆星球的雷暴，位置與範圍隨時更新，並提前 3 sol 預報路徑。' },
      telescope: { description: '背對行星巡天，找出正在靠近的隕石。這裡的大氣很厚，小隕石還沒落地就燒光了，要提防的是在空中炸開的大塊隕石：20 公尺的約兩天前預警，50 公尺的約一週，落點也會越算越準。' },
      shipyard: { description: '和方舟同軌道的大型桁架與加壓工作艙，用來組裝下一艘方舟。在這顆星球，要從地面把材料送上來只能靠核熱火箭，非常昂貴；必須在方舟降落前蓋好。' },
    },
  },
}
