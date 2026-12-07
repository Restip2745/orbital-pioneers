import type { MissionProfile } from './types'

export const MISSIONS: MissionProfile[] = [
  {
    id: 'hibernation',
    name: '休眠方舟',
    description: '一千名休眠中的成年人。喚醒就能工作，起步最快，但休眠艙持續消耗反應爐燃料。',
    tier: 'tier1',
    stock: { metals: 500, polymers: 200, parts: 150, water: 300, food: 40, oxygen: 20, methalox: 2400, hydrogen: 1600 },
    reactorYears: 30,
    crew: 12, stasis: 1000, embryos: 0, robots: 40,
    probes: 8, outpostKits: 3,
    items: { reactorCore: 4, electronics: 3 },
  },
  {
    id: 'seed',
    name: '種子方舟',
    description: '三萬個胚胎、少量船員與大量機器人。前期人手極少，要靠人工子宮長期培育人口。',
    tier: 'tier1',
    stock: { metals: 700, polymers: 260, parts: 220, water: 300, food: 30, oxygen: 15, methalox: 2400, hydrogen: 1600 },
    reactorYears: 40,
    crew: 16, stasis: 60, embryos: 30000, robots: 160,
    probes: 10, outpostKits: 3,
    items: { reactorCore: 4, electronics: 3 },
  },
  {
    id: 'vanguard',
    name: '機械先遣',
    description: '四百台機器人先下去建好基地，再喚醒三百名休眠者。材料最多，但人口起點小。',
    tier: 'tier1',
    stock: { metals: 900, polymers: 300, parts: 400, water: 200, food: 20, oxygen: 10, methalox: 2600, hydrogen: 1600 },
    reactorYears: 35,
    crew: 6, stasis: 300, embryos: 5000, robots: 400,
    probes: 16, outpostKits: 4,
    items: { reactorCore: 6, electronics: 4 },
  },
]
