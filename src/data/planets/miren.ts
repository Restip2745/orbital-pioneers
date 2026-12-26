import type { PlanetArchetype } from '../types'

/**
 * Miren g — an airless, Moon-like world: a small body of rock and basalt that
 * lost its water and nitrogen long ago. It turns once in 28 working days, so
 * the sun is up for two weeks and gone for two. Noon is hot enough to boil
 * water, midnight as cold as −180 °C.
 *
 * The numbers follow the Moon's: about 1.4 mSv a day on the surface
 * (Chang'e 4: 1,369 µSv/day), ~390 K at equatorial noon and under 100 K at
 * night (LRO Diviner), water ice only in polar hollows the sun never reaches
 * (LCROSS: 5.6 ± 2.9 % of the soil, with carbon and nitrogen compounds in it),
 * and polar ridges lit for 80–90 % of the time.
 *
 * Gameplay: getting down, up and into orbit is cheap, sunlight is full
 * strength and there is no weather to speak of; metal and oxygen are in every
 * shovel of soil. What is missing is life's own stuff (water, carbon,
 * nitrogen), all of it at the poles, and a way through the two-week night.
 */
export const MIREN: PlanetArchetype = {
  id: 'moon-like',
  name: '米倫 g',
  tagline: '沒有空氣的岩石小星球。金屬、氧和陽光充足，水和碳只在極區的冷阱裡，一夜長達兩週。',
  difficulty: {
    level: 1, power: 3, supplies: 2, lift: 1, hazards: 2,
    note: '起降省燃料，也沒有風暴，容錯最大，適合第一次玩。記得在極區有冰的地方落腳，並為兩週的長夜備好電。',
  },
  description: '沒有大氣、也沒有磁場的岩石星球，佈滿撞擊坑，暗色的玄武岩平原連成一片。自轉很慢，連續兩週白天、兩週黑夜。水冰只留在極區永遠曬不到太陽的坑底。',
  style: 'lunar',
  airless: true,
  radiusKm: 1850,
  gravity: 1.66,
  // People keep a 24-hour working day; the sun takes 28 of them to go round.
  dayHours: 24,
  rotationHours: 28 * 24,
  sunLatDeg: 0,
  // A few atoms of argon and helium: a better vacuum than most laboratories'.
  pressureKPa: 3e-13,
  // Mean at the equator; it swings some 150 K either way (data/weather.ts).
  temperatureK: 242,
  atmosphere: { co2: 0, n2: 0, o2: 0, ar: 1 },
  surfaceRadiation: 1.37,
  insolation: 1,
  asteroids: true,
  minOrbitKm: 40,
  capReserveKPa: 0,
  surface: ['solid'],
  sizeSpread: 0.1,
  dryFloor: 0.02,
  terrain: {
    reliefKm: 11,
    frequency: 1.7,
    octaves: 5,
    craters: 3600,
    // No ice caps: what ice there is lies out of sight in the shadows.
    polarCapLat: 95,
  },
  palette: {
    low: '#6d6d6d',
    mid: '#939393',
    high: '#b6b5b3',
    ice: '#dfe8ee',
    stain: '#4c4a4b',
    atmosphere: [0.7, 0.7, 0.72],
  },
  // No air, no storms.
  dustStormChance: 0,
  // All of the orbital speed has to go on the engine; there is little of it.
  arkEntryShare: 1.08,
  lander: { name: '銀兔級登陸艇', isp: 450 },
  rename: [
    ['全球性沙塵暴', '全球性太陽風暴'], ['沙塵暴', '太陽風暴'], ['沙塵', '浮塵'],
    ['過氯酸鹽處理', '岩塵防護'], ['過氯酸鹽毒性', '岩塵尖銳度'], ['土壤毒性', '尖銳岩塵'], ['土壤過氯酸鹽中毒', '長期吸入尖銳岩塵'], ['過氯酸鹽', '尖銳岩塵'],
    ['甲烷液氧', '氫氧推進劑'], ['Sabatier 燃料廠', '電解燃料廠'], ['Sabatier', '電解燃料廠'],
    ['用水和二氧化碳製造燃料', '電解水製造燃料'],
    ['淺層冰脈', '富冰冷阱'], ['冰脈', '富冰冷阱'], ['高品位礦脈', '鈦鐵礦富集帶'],
    ['稀薄的大氣擋不住小隕石', '沒有大氣能擋住小隕石'],
    ['大氣處理機', '風化層煉氧爐'], ['冰層開採機', '冷阱採冰機'], ['氣象衛星', '太陽觀測衛星'],
  ],
  buildings: {
    // Nothing to thicken a sky with, and the ice lies within metres of the surface or not at all.
    remove: ['pfc', 'deepdrill'],
    patch: {
      outpost: { power: 40, description: '登陸套件展開的充氣式居住艙，附一具 40 kW 的小型核分裂電源。長夜裡，前哨就靠它撐到日出。' },
      solar: { description: '1,000 m² 薄膜太陽能板，架在會追著太陽轉的桅杆上。沒有大氣擋光，白天出力很高，但長夜裡完全沒有電。' },
      reactor: { description: '100 kW 穩定電力，撐過兩週長夜最可靠的辦法。需要一個由飛船運下來的反應爐芯。' },
      berm: { description: '機器人把風化層堆在居住艙上，兩公尺厚就能擋掉 90% 的輻射，也把日夜將近 300 度的溫差隔在外面。保護 24 人。' },
      icemine: {
        name: '冷阱採冰機', description: '開進終年不見陽光的坑底，把摻著冰的凍土加熱，收集蒸出來的水氣。離開極區幾乎採不到水。',
        cost: { metals: 6, polymers: 1, parts: 3 }, power: -60, produces: { water: 2.4 },
      },
      atmo: {
        name: '風化層煉氧爐', description: '把風化層加熱到 1,600 °C 熔化再通電，分解出氧氣，爐底還會留下一些鐵和矽。土壤的重量有四成多是氧，哪裡都能煉。',
        cost: { metals: 4, parts: 2 }, power: -45, produces: { oxygen: 0.05, metals: 0.02 },
      },
      greenhouse: {
        description: 'LED 補光的水耕溫室，可供約 65 人的食物。這裡的土沒有碳和氮，養分流失的部分要用聚合物廠的原料補。',
        consumes: { water: 0.05, polymers: 0.002 },
      },
      sabatier: {
        name: '電解燃料廠',
        description: '把水電解成液氫和液氧，讓銀兔級登陸艇在地面加注回程燃料，盈餘可隨返航的登陸艇送回飛船。只需要水和電。',
        power: -200, consumes: { water: 2.8 },
      },
      chem: {
        annex: true, scalesWith: 'carbon',
        description: '從冷阱的冰裡分離出凍住的碳和氮化合物，合成聚合物。離開極區就沒有原料。',
      },
      mine: { description: '挖取風化層和玄武岩，分選鈦鐵礦並冶煉。暗色的月海平原鐵和鈦最多，產量取決於這個區域的金屬豐度。' },
      pad: { description: '把風化層燒結成硬地的降落場。沒有空氣減速，噴流捲起的砂粒會以子彈的速度飛出去；有了它就沒有登陸風險，還可為登陸艇加注地面燃料。' },
      launchpad: {
        description: '可重複使用的重型氫氧火箭，把貨物送上軌道船塢。軌道速度只有每秒 1.7 公里，每 sol 約 1.5 t，每送 1 t 只燒約 1.2 t 推進劑。也能送精密電子。',
        launch: { tPerSol: 1.5, methaloxPerT: 1.2, items: true },
      },
      massdriver: {
        description: '數公里長的電磁加速軌道，把金屬與水直接射上軌道，由船塢的拖船回收。沒有空氣阻力、重力又小，這裡是最適合它的地方：每 sol 約 5 t，只要 220 kW。',
        cost: { metals: 60, polymers: 5, parts: 18 }, labor: 110, power: -220, minLevel: 3, requires: ['pad'],
        launch: { tPerSol: 5, only: ['metals', 'water'] },
      },
    },
    add: [
      {
        id: 'fuelcell', name: '再生燃料電池站', category: 'energy',
        description: '白天用多餘的電把水分解成氫和氧存起來，夜裡再合成水、放出電力。存 13 MWh，撐得起 40 kW 用上兩週；充進去的電只拿得回四成，但同樣的電量用電池要重上好幾倍。',
        cost: { metals: 8, polymers: 2, parts: 3, water: 6 }, labor: 25, power: 0, staff: 0, wear: 0.6,
        storage: { kw: 120, mwh: 13.4, efficiency: 0.4 },
      },
    ],
    patchOrbital: {
      mirror: { description: '巨型薄膜反射鏡，把更多陽光導向地面，日照 +25%。這裡沒有大氣可以留住熱，不會改變氣候。', terraformKPerYear: 0 },
      weathersat: { name: '太陽觀測衛星', description: '盯著太陽表面和帶電粒子流，把太陽風暴的預報從 3 sol 延長到 6 sol，並提早發現彗星塵流。' },
      telescope: { description: '背對行星巡天，找出正在靠近的隕石。這裡沒有大氣，幾公尺的隕石也會直接砸到地面：小的提前幾小時預警，20 公尺的約兩天，50 公尺的約一週。彗星塵流也能提早 12 sol 看到。' },
    },
  },
}
