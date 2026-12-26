import type { TechTier } from '../types'
import { AGI_NAME } from '../agi'

/**
 * Tier 1 — the first generation of colony ship: fission reactor, nuclear
 * thermal main engine, methalox landers, inflatable surface habitats.
 * Rates are per sol (one planetary day).
 */
export const TIER1: TechTier = {
  id: 'tier1',
  name: '第一代：核分裂方舟',
  description: '核分裂反應爐供電、核熱火箭主引擎、甲烷液氧登陸艇、充氣式地表居住艙。',
  ship: {
    name: '方舟號',
    dryMassT: 4500,
    isp: 900,
    reactorKw: 6000,
    baseLoadKw: 800,
    crewDose: 0.3,
    scanSwathDeg: 9,
    landers: 3,
  },
  lander: {
    name: '信天翁級登陸艇',
    dryMassT: 12,
    payloadT: 20,
    passengers: 24,
    isp: 360,
    descentDvFactor: 0.25,
    ascentDvFactor: 1.15,
    descentHours: 1,
    surfaceHours: 6,
    ascentHours: 5,
  },
  cargo: [
    { id: 'stasis', name: '休眠人類', description: '喚醒即可工作，喚醒成功率約 97%，休眠艙長期耗電。', massT: 0.6, standbyKw: 1.5 },
    { id: 'embryo', name: '胚胎', description: '極輕、數量龐大；需在地面人工子宮培育，18 年後成年。', massT: 0.0002, standbyKw: 0.00002 },
    { id: 'robot', name: '機器人', description: '不需生命維持、抗輻射；需要電力與備用零件維護。', massT: 1.5, standbyKw: 0 },
  ],
  buildings: [
    {
      id: 'outpost', name: '前哨核心艙', category: 'living', hidden: true,
      description: '登陸套件展開的充氣式居住艙，附放射性同位素電源。',
      cost: {}, labor: 28, power: 10, staff: 0, housing: 8,
    },
    {
      id: 'arkhull', name: '方舟船體', category: 'living', hidden: true,
      description: '降落後的方舟。加壓艙段成了住所，屏蔽艙擋住輻射，列印線與組裝線在地面繼續運轉，做零件和精密電子。電力來自方舟的反應爐。',
      cost: {}, labor: 0, power: 0, staff: 6, housing: 300, shielding: 300,
      produces: { parts: 0.3 }, consumes: { metals: 0.3, polymers: 0.08 }, makesItems: { electronics: 0.4 },
    },
    {
      id: 'habitat', name: '居住艙', category: 'living',
      description: '充氣式加壓居住艙，含生命維持迴路。容納 12 人。',
      cost: { metals: 6, polymers: 6, parts: 2 }, labor: 30, power: -10, staff: 0, housing: 12, wear: 0.2,
    },
    {
      id: 'berm', name: '覆土屏蔽', category: 'living',
      description: '機器人把風化層堆在居住艙上，屏蔽 90% 地表輻射。保護 24 人。',
      cost: { metals: 1 }, labor: 20, power: 0, staff: 0, shielding: 24, wear: 0.2,
    },
    {
      id: 'solar', name: '太陽能陣列', category: 'energy', annex: true,
      description: '1,000 m² 薄膜太陽能板。輸出隨緯度、日照與沙塵變化。',
      cost: { metals: 3, polymers: 3, parts: 1 }, labor: 12, power: 0, staff: 0, solarPeakKw: 250,
    },
    {
      id: 'reactor', name: '小型核分裂堆', category: 'energy',
      description: '100 kW 穩定電力，不受沙塵與夜晚影響。需要一個由飛船運下來的反應爐芯。',
      cost: { metals: 4, parts: 3 }, labor: 20, power: 100, staff: 1, requiresItem: 'reactorCore',
    },
    {
      id: 'rectenna', name: '整流天線', category: 'energy',
      description: '接收軌道微波輸電衛星送下的電力。',
      cost: { metals: 2, polymers: 1 }, labor: 10, power: 0, staff: 0, rectenna: true,
    },
    {
      id: 'icemine', name: '冰層開採機', category: 'extraction', annex: true,
      description: '鑽取地下水冰並融化。產量取決於這個區域的地下冰。',
      cost: { metals: 5, polymers: 1, parts: 2 }, labor: 20, power: -40, staff: 2,
      produces: { water: 2 }, scalesWith: 'ice',
    },
    {
      id: 'atmo', name: '大氣處理機', category: 'living',
      description: '以固態氧化物電解從 CO₂ 製造氧氣。',
      cost: { metals: 3, parts: 2 }, labor: 15, power: -30, staff: 1,
      produces: { oxygen: 0.05 },
    },
    {
      id: 'greenhouse', name: '加壓溫室', category: 'living',
      description: 'LED 補光的水耕溫室，可供約 65 人的食物。',
      cost: { metals: 4, polymers: 6, parts: 1 }, labor: 25, power: -50, staff: 2,
      produces: { food: 0.04 }, consumes: { water: 0.05 },
    },
    {
      id: 'sabatier', name: 'Sabatier 燃料廠', category: 'production',
      description: 'CO₂ + H₂O → 甲烷與液氧。讓登陸艇在地面加注回程燃料，盈餘可隨返航的登陸艇送回飛船。',
      cost: { metals: 8, polymers: 2, parts: 4 }, labor: 30, power: -150, staff: 2,
      produces: { methalox: 2.5 }, consumes: { water: 1.4 },
    },
    {
      id: 'mine', name: '礦場與冶煉爐', category: 'extraction', annex: true,
      description: '開採並冶煉地表金屬礦。產量取決於這個區域的金屬豐度。',
      cost: { metals: 6, parts: 3 }, labor: 25, power: -60, staff: 3,
      produces: { metals: 0.4 }, scalesWith: 'metal',
    },
    {
      id: 'chem', name: '化工廠', category: 'production',
      description: '以 CO₂ 與水合成聚合物。',
      cost: { metals: 5, parts: 2 }, labor: 25, power: -50, staff: 2,
      produces: { polymers: 0.15 }, consumes: { water: 0.1 },
    },
    {
      id: 'fab', name: '製造廠', category: 'production',
      description: '把金屬與聚合物加工成備用零件，每 sol 約 0.25 t。',
      cost: { metals: 6, polymers: 2, parts: 3 }, labor: 30, power: -40, staff: 2, requiresItem: 'electronics',
      produces: { parts: 0.25 }, consumes: { metals: 0.2, polymers: 0.06 },
    },
    {
      id: 'pad', name: '登陸墊', category: 'logistics',
      description: '燒結風化層的降落場。消除登陸風險，並可為登陸艇加注地面燃料。',
      cost: { metals: 2 }, labor: 15, power: 0, staff: 0, landingPad: true, wear: 0.2,
    },
    {
      id: 'commtower', name: '地面中繼塔', category: 'logistics',
      description: '桅杆天線與中繼電台。有中繼塔的哨站彼此相距 800 km 內（通訊高地 1,500 km）或有路線相連，就能互相轉發，只要其中一座看得到方舟，整串都在線上。遇到天災斷網時，也能借鄰近哨站的線路。',
      cost: { metals: 3, polymers: 1, parts: 1 }, labor: 12, power: -10, staff: 0,
    },
    {
      id: 'gestation', name: '人工子宮實驗室', category: 'living', minLevel: 2,
      description: '同時培育 20 個胚胎，約 270 天出生。需要照護人員（機器人亦可）。',
      cost: { metals: 4, polymers: 4, parts: 4 }, labor: 30, power: -25, staff: 2, gestation: 20, requiresItem: 'electronics',
    },
    {
      id: 'pfc', name: '溫室氣體工廠', category: 'science', minLevel: 3, requires: ['chem'],
      description: '合成全氟碳化物排入大氣，緩慢提高全球溫度。',
      cost: { metals: 20, polymers: 10, parts: 4 }, labor: 60, power: -400, staff: 3, requiresItem: 'electronics',
      terraformKPerYear: 0.05,
    },
    {
      id: 'deepdrill', name: '深層鑽井', category: 'extraction', minLevel: 3, requires: ['icemine'], annex: true, deep: true,
      description: '鑽到數十公尺下的冰層並以熱水融冰抽取。不受冰層深度限制，產量只看這個區域的含冰量。',
      cost: { metals: 8, polymers: 2, parts: 4 }, labor: 35, power: -70, staff: 2,
      produces: { water: 3 }, scalesWith: 'ice',
    },
    {
      id: 'depot', name: '物流調度站', category: 'logistics', minLevel: 2,
      description: '車隊維修棚、倉儲與調度中心。這座哨站的路線運量 ×2，腹地運回的資源損耗由 15% 降到 5%。',
      cost: { metals: 4, polymers: 2, parts: 1 }, labor: 20, power: -10, staff: 1, logistics: 2,
    },
    {
      id: 'workshop', name: '生活工坊', category: 'living', minLevel: 2,
      description: '縫衣、做家具、把多的糧食做成點心。每 sol 約 0.06 t 生活物資，夠 150 人用。只有薪資制和自治交易的哨站會用到，多的會經路線送給需要的哨站。',
      cost: { metals: 4, polymers: 3, parts: 1 }, labor: 20, power: -25, staff: 2, makesGoods: 0.06,
      consumes: { metals: 0.04, polymers: 0.02, food: 0.01 },
    },
    {
      id: 'lab', name: '地面研究站', category: 'science', minLevel: 2,
      description: '地質、化學與生物實驗室。每 sol 產生 0.4 研究點，並是無塵電子廠的前置設施。',
      cost: { metals: 4, polymers: 3, parts: 2 }, labor: 25, power: -20, staff: 2, humanOnly: true, research: 0.4,
    },
    {
      id: 'robotworks', name: '機器人組裝廠', category: 'production', minLevel: 3, requires: ['fab'],
      description: '在地面組裝工作機器人，約每 8 sol 一台。每台用掉金屬 0.8、聚合物 0.2、零件 0.5 t 和一個精密電子模組（早期要靠方舟運下）。',
      cost: { metals: 10, polymers: 3, parts: 6 }, labor: 45, power: -60, staff: 3, requiresItem: 'electronics', robotSols: 8,
    },
    {
      id: 'cleanroom', name: '無塵電子廠', category: 'production', minLevel: 4, requires: ['fab', 'chem', 'lab'],
      description: '地面的無塵室產線，每 sol 約做出 0.25 個精密電子模組，從此製造廠、機器人組裝廠不必再等方舟。',
      cost: { metals: 12, polymers: 8, parts: 8 }, labor: 70, power: -120, staff: 3, humanOnly: true, requiresItem: 'electronics',
      makesItems: { electronics: 0.25 }, consumes: { parts: 0.12, polymers: 0.06 },
    },
    {
      id: 'launchpad', name: '重型發射場', category: 'logistics', minLevel: 3, requires: ['sabatier', 'pad'],
      description: '可重複使用的重型甲烷液氧火箭，把貨物送上軌道船塢。每 sol 約 1.5 t，每送 1 t 要燒約 4 t 甲烷液氧（低重力讓這個比例還算可行）。也能送精密電子；同一哨站有質量投射器時，火箭先送它送不了的聚合物、零件與精密電子。',
      cost: { metals: 30, polymers: 10, parts: 15 }, labor: 80, power: -80, staff: 4, requiresItem: 'electronics',
      launch: { tPerSol: 1.5, methaloxPerT: 4, items: true },
    },
    {
      id: 'massdriver', name: '質量投射器', category: 'logistics', minLevel: 4, requires: ['launchpad'],
      description: '數公里長的電磁加速軌道，把裝在耐熱容器裡的金屬與水直接射上軌道，由船塢的拖船回收。不燒燃料，但非常耗電：每 sol 約 3 t，需要 600 kW。',
      cost: { metals: 120, polymers: 10, parts: 30 }, labor: 160, power: -600, staff: 3, requiresItem: 'electronics',
      launch: { tPerSol: 3, only: ['metals', 'water'] },
    },
  ],
  orbital: [
    {
      id: 'relay', name: '通訊中繼衛星',
      description: `讓各哨站整天都連得上${AGI_NAME}，由它協助地面機器人判斷，工作效率 +30%。沙塵暴之類的天災會讓當地暫時斷網，機器人改用本地模型，效率較低。`,
      cost: { metals: 6, polymers: 2, parts: 4 }, buildSols: 15, shipPower: 20, robotEfficiency: 1.3,
    },
    {
      id: 'weathersat', name: '氣象衛星',
      description: '在高軌道持續監看整顆星球的沙塵暴，位置與範圍隨時更新，並提前至少 3 sol 預報路徑。',
      cost: { metals: 3, polymers: 1, parts: 2 }, buildSols: 8, shipPower: 10, weather: true,
    },
    {
      id: 'telescope', name: '太空望遠鏡',
      description: '背對行星巡天，尋找附近的小行星，也事先算出隕石的落點。新隕石坑能增加研究，大的坑還會露出地底的樣子。萬一朝哨站來，20 公尺的約兩天前就能預警，50 公尺的約一週。',
      cost: { metals: 8, polymers: 3, parts: 8 }, electronics: 4, buildSols: 20, shipPower: 25, telescope: true,
    },
    {
      id: 'powersat', name: '微波輸電衛星',
      description: '把飛船反應爐的電力以微波送到有整流天線的基地，合計 600 kW。',
      cost: { metals: 40, polymers: 10, parts: 12 }, buildSols: 60, shipPower: 1500, beamedPowerKw: 600,
    },
    {
      id: 'shipyard', name: '軌道船塢',
      description: '和方舟同軌道的大型桁架與加壓工作艙，用來組裝下一艘方舟。地面用登陸艇、重型發射場或質量投射器把材料送上來，需要船員進駐。',
      cost: { metals: 80, polymers: 25, parts: 30 }, buildSols: 90, shipPower: 200, shipyard: true,
    },
    {
      id: 'refinery', name: '高軌加工站',
      description: '在高軌道接收小行星來的礦箱。拖船循著信標找到每一箱，讓它減速入軌，再送進來煉成金屬、水和聚合物，供船塢和方舟使用。',
      cost: { metals: 60, polymers: 15, parts: 25 }, electronics: 6, buildSols: 50, shipPower: 60, refinery: true,
    },
    {
      id: 'mirror', name: '軌道反射鏡',
      description: '巨型薄膜反射鏡，地面日照 +25%，並加熱極冠釋放 CO₂。',
      cost: { metals: 120, polymers: 60, parts: 10 }, buildSols: 150, shipPower: 0, solarBoost: 0.25, terraformKPerYear: 0.4,
    },
  ],
  products: [
    { id: 'parts', name: '零件', cost: { metals: 0.8, polymers: 0.3 }, buildSols: 1, yields: { stock: { parts: 1 } } },
    { id: 'probe', name: '穿透式探測器', cost: { metals: 0.3, polymers: 0.1, parts: 0.05 }, buildSols: 2, yields: { probes: 1 } },
    { id: 'robot', name: '工作機器人', cost: { metals: 0.8, polymers: 0.2, parts: 0.5 }, buildSols: 6, yields: { robots: 1 } },
    // A whole methalox lander: engines and tanks from parts, the hull from metal stock.
    { id: 'lander', name: '登陸艇', cost: { metals: 6, polymers: 1.5, parts: 3 }, buildSols: 30, yields: { landers: 1 } },
    // Clean-room electronics: only the ship's fab can make them, so every outpost's factories depend on the ark.
    { id: 'electronics', name: '精密電子模組', cost: { parts: 1, polymers: 0.5 }, buildSols: 4, yields: { items: { electronics: 2 } } },
    { id: 'kit', name: '前哨登陸套件', cost: { metals: 8, polymers: 6, parts: 4 }, buildSols: 20, yields: { outpostKits: 1 } },
  ],
  // The next ark: about 3,000 t, nearly all of it from the ground.
  arkSegments: [
    { id: 'keel', name: '龍骨與主結構', description: '承載所有模組的主桁架與對接環。', cost: { metals: 600, parts: 40 }, sols: 60 },
    { id: 'shield', name: '輻射屏蔽與水箱', description: '包住居住區的水牆，航行時兼作飲用水與推進劑的儲備。', cost: { water: 600, polymers: 80 }, sols: 40, after: ['keel'] },
    { id: 'reactor', name: '反應爐', description: '兆瓦級核分裂反應爐與散熱板。', cost: { metals: 120, parts: 60 }, items: { electronics: 30 }, sols: 50, after: ['keel'] },
    { id: 'engine', name: '核熱主引擎', description: '以反應爐加熱液氫的主引擎，比衝約 900 秒。', cost: { metals: 150, parts: 80 }, items: { electronics: 20 }, sols: 60, after: ['keel', 'reactor'] },
    { id: 'habitat', name: '居住與休眠艙', description: '船員艙、休眠艙與胚胎庫。', cost: { metals: 150, polymers: 120, parts: 40 }, items: { electronics: 30 }, sols: 60, after: ['keel', 'shield'] },
    { id: 'propellant', name: '推進劑', description: '把送上來的水在船塢電解成液氫與液氧，加滿主槽。', cost: { water: 1200 }, sols: 30, after: ['engine'] },
  ],
  outpostKit: { massT: 14, housing: 8, solarPeakKw: 250, cost: { metals: 8, polymers: 6, parts: 4 } },
  // Tier 1 lives on ice mining and solar power, so water and low latitude matter most.
  siting: {
    maxSlopeDeg: 12,
    minBearing: 0.25,
    maxRadiation: 1.5,
    weights: { water: 0.35, solar: 0.22, metal: 0.18, flat: 0.15, warmth: 0.1 },
  },
}
