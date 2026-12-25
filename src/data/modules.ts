import type { ResourceBag } from './types'

/**
 * The ark is a fixed spine (reactor, bridge, crew quarters, main engine,
 * hangar and some tankage) with slots for modules. Which modules fly decides
 * what the colony starts with and what the ship can do in orbit.
 */

export type FabLine = 'print' | 'assembly'

export interface ModuleDef {
  id: string
  name: string
  short: string
  description: string
  icon: string
  slots: 1 | 2
  massT: number
  /** Standby power, kW. */
  kw: number
  /** Extra power while the fab line works, kW. */
  kwActive?: number
  stasisCap?: number
  embryoCap?: number
  cargoT?: number
  methaloxT?: number
  hydrogenT?: number
  /** Full-power years of reactor fuel the cartridge holds. */
  reactorYears?: number
  bays?: number
  /** Lets the ark come down on the sea and stay afloat; only offered on ocean worlds. */
  seaLanding?: boolean
  /** Landers that come with the module. */
  landers?: number
  /** Food grown per sol (t) and water it uses. */
  food?: number
  water?: number
  line?: FabLine
  medical?: boolean
  /** Research points per sol from orbit. */
  research?: number
  /** Orbital scan swath multiplier. */
  scanMul?: number
  /** Crew dose multiplier. */
  doseMul?: number
  /** Built in orbit by the assembly line. */
  cost?: ResourceBag
  electronics?: number
  buildSols?: number
}

export const SPINE = {
  massT: 2400,
  slots: 16,
  cargoT: 600,
  methaloxT: 1200,
  hydrogenT: 1600,
  bays: 4,
  landers: 3,
  reactorYears: 30,
  crewCap: 16,
  /** A satellite loaded in a hangar bay at departure, t. */
  satMassT: 30,
  /** Departure mass limit (the cruise engine and the capture burn were sized for it), t. */
  massCapT: 12000,
}

export const MODULES: ModuleDef[] = [
  {
    id: 'stasis', name: '休眠艙段', short: '250 名休眠者', icon: 'stasis', slots: 2, massT: 180, kw: 20,
    description: '250 具休眠艙。每具待機耗電 1.5 kW，人越多越吃反應爐。', stasisCap: 250,
    cost: { metals: 60, polymers: 25, parts: 20 }, electronics: 2, buildSols: 40,
  },
  {
    id: 'embryo', name: '冷凍胚胎庫', short: '10,000 個胚胎', icon: 'embryo', slots: 1, massT: 40, kw: 25,
    description: '液氮冷凍保存一萬個胚胎。沒有這個模組就不能帶胚胎。', embryoCap: 10000,
    cost: { metals: 12, polymers: 6, parts: 6 }, electronics: 1, buildSols: 20,
  },
  {
    id: 'farm', name: '農業模組', short: '每 sol 種出 30 kg 食物', icon: 'food', slots: 1, massT: 120, kw: 250,
    description: '水耕農場與人工光照，讓船員吃新鮮的食物，多的可以送下去。需要水和電。', food: 0.03, water: 0.01,
    cost: { metals: 30, polymers: 20, parts: 8 }, buildSols: 25,
  },
  {
    id: 'printer', name: '工業 3D 列印', short: '零件、電子模組、探測器', icon: 'parts', slots: 1, massT: 90, kw: 20, kwActive: 150,
    description: '把金屬與聚合物列印成零件，也做精密電子模組與探測器。多一個模組就快一倍。', line: 'print',
    cost: { metals: 25, polymers: 10, parts: 15 }, electronics: 2, buildSols: 25,
  },
  {
    id: 'assembly', name: '機械組裝', short: '機器人、登陸艇、套件、模組', icon: 'robot', slots: 2, massT: 220, kw: 30, kwActive: 200,
    description: '組裝機器人、前哨套件、登陸艇、衛星，以及新的方舟模組。多一個模組就快一倍。', line: 'assembly',
    cost: { metals: 70, polymers: 20, parts: 30 }, electronics: 3, buildSols: 45,
  },
  {
    id: 'methalox', name: '甲烷液氧槽', short: '+600 t 登陸艇燃料', icon: 'methalox', slots: 1, massT: 60, kw: 15,
    description: '低溫燃料槽，登陸艇的燃料都從這裡加。', methaloxT: 600,
    cost: { metals: 20, polymers: 4, parts: 3 }, buildSols: 12,
  },
  {
    id: 'hydrogen', name: '氫燃料槽', short: '+800 t 主引擎推進劑', icon: 'hydrogen', slots: 1, massT: 70, kw: 20,
    description: '核熱引擎的液氫。推進劑越多，變軌越有餘裕。', hydrogenT: 800,
    cost: { metals: 22, polymers: 4, parts: 3 }, buildSols: 12,
  },
  {
    id: 'reactorFuel', name: '反應爐燃料匣', short: '反應爐 +10 滿功率年', icon: 'reactor', slots: 1, massT: 40, kw: 0,
    description: '備用核燃料組件。裝上就延長反應爐壽命，燃料用掉後只剩空匣。', reactorYears: 10,
  },
  {
    id: 'cargo', name: '貨艙', short: '+400 t 散裝物資', icon: 'mass', slots: 1, massT: 50, kw: 5,
    description: '金屬、聚合物、零件、水、食物與氧氣都放在貨艙裡。', cargoT: 400,
    cost: { metals: 15, polymers: 3 }, buildSols: 8,
  },
  {
    id: 'hangar', name: '機庫擴充', short: '+2 艙位，附 1 艘登陸艇', icon: 'lander', slots: 2, massT: 150, kw: 30,
    description: '多兩個艙位，出發時附一艘登陸艇。艙位可以停登陸艇，也可以放出發時帶的衛星或在軌道上組裝衛星。', bays: 2, landers: 1,
    cost: { metals: 30, polymers: 8, parts: 10 }, buildSols: 30,
  },
  {
    id: 'medbay', name: '醫療艙', short: '喚醒成功率 99%', icon: 'dose', slots: 1, massT: 60, kw: 80,
    description: '手術室與加護病房。喚醒成功率由 97% 提高到 99%，船上的傷亡減半。', medical: true,
    cost: { metals: 15, polymers: 10, parts: 8 }, electronics: 1, buildSols: 20,
  },
  {
    id: 'lab', name: '科學實驗室', short: '軌道研究、掃描更廣', icon: 'research', slots: 1, massT: 70, kw: 120,
    description: '在軌道上分析掃描資料與樣本：每 sol 研究 +0.3，掃描帶寬 +25%。', research: 0.3, scanMul: 1.25,
    cost: { metals: 18, polymers: 10, parts: 10 }, electronics: 2, buildSols: 25,
  },
  {
    id: 'shield', name: '屏蔽艙', short: '船員劑量 −60%', icon: 'shield', slots: 1, massT: 200, kw: 5,
    description: '水牆與聚乙烯包覆的生活艙，船員在軌道上的輻射劑量減少六成。', doseMul: 0.4,
    cost: { metals: 20, polymers: 40 }, buildSols: 20,
  },
  {
    id: 'seafloat', name: '海上降落模組', short: '方舟可以降落在海上', icon: 'shield', slots: 2, massT: 160, kw: 5,
    description: '收在船身兩側的浮筒、穩定鰭和定位推進器。方舟落海後展開，把船身扶正，再排出壓艙水，連船帶甲板抬到浪頭之上，成為一座海上基地。只有全球海洋世界用得到，沒有它方舟只能留在軌道。',
    cost: { metals: 60, polymers: 60, parts: 20 }, buildSols: 40, seaLanding: true,
  },
]

export const MODULE_MAP = new Map(MODULES.map(m => [m.id, m]))

export function moduleDef(id: string): ModuleDef | undefined {
  return MODULE_MAP.get(id)
}

/** Which fab line makes a ship product or facility. */
export function fabLine(kind: 'product' | 'facility' | 'module' | 'overhaul', id: string): FabLine {
  if (kind !== 'product') return 'assembly'
  return id === 'probe' || id === 'electronics' || id === 'parts' ? 'print' : 'assembly'
}

export const LINE_NAMES: Record<FabLine, string> = { print: '工業 3D 列印', assembly: '機械組裝' }

export interface ShipCaps {
  slots: number
  slotsUsed: number
  cargoT: number
  methaloxT: number
  hydrogenT: number
  bays: number
  stasisCap: number
  embryoCap: number
  print: number
  assembly: number
  medical: boolean
  research: number
  scanMul: number
  doseMul: number
  food: number
  water: number
  massT: number
  kw: number
}

export function shipCaps(modules: string[]): ShipCaps {
  const c: ShipCaps = {
    slots: SPINE.slots, slotsUsed: 0, cargoT: SPINE.cargoT, methaloxT: SPINE.methaloxT, hydrogenT: SPINE.hydrogenT, bays: SPINE.bays,
    stasisCap: 0, embryoCap: 0, print: 0, assembly: 0, medical: false, research: 0, scanMul: 1, doseMul: 1, food: 0, water: 0,
    massT: SPINE.massT, kw: 0,
  }
  for (const id of modules) {
    const d = MODULE_MAP.get(id)
    if (!d) continue
    c.slotsUsed += d.slots
    c.massT += d.massT
    c.kw += d.kw
    c.cargoT += d.cargoT ?? 0
    c.methaloxT += d.methaloxT ?? 0
    c.hydrogenT += d.hydrogenT ?? 0
    c.bays += d.bays ?? 0
    c.stasisCap += d.stasisCap ?? 0
    c.embryoCap += d.embryoCap ?? 0
    if (d.line === 'print') c.print++
    if (d.line === 'assembly') c.assembly++
    if (d.medical) c.medical = true
    c.research += d.research ?? 0
    c.scanMul *= d.scanMul ?? 1
    c.doseMul *= d.doseMul ?? 1
    c.food += d.food ?? 0
    c.water += d.water ?? 0
  }
  return c
}
