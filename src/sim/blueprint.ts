import type { MissionProfile, TechTier } from '../data/types'
import { MODULE_MAP, SPINE, shipCaps, type ShipCaps } from '../data/modules'
import { deltaV } from './orbit'

/** What the player loads into the ark before departure. */
export type Blueprint = Omit<MissionProfile, 'id' | 'name' | 'description' | 'tier'>

export const BULK_KEYS = ['metals', 'polymers', 'parts', 'water', 'food', 'oxygen'] as const

export const ITEM_MASS: Record<string, number> = { reactorCore: 2, electronics: 0.2 }
export const PROBE_MASS_T = 0.5

export function blueprintOf(p: MissionProfile): Blueprint {
  return {
    modules: [...p.modules], stock: { ...p.stock }, crew: p.crew, stasis: p.stasis, embryos: p.embryos, robots: p.robots,
    probes: p.probes, outpostKits: p.outpostKits, items: { ...p.items }, sats: [...(p.sats ?? [])],
  }
}

export interface BlueprintStats {
  caps: ShipCaps
  bulkT: number
  massT: number
  standbyKw: number
  reactorKw: number
  reactorYears: number
  landers: number
  deltaV: number
  errors: string[]
}

export function blueprintStats(bp: Blueprint, tier: TechTier): BlueprintStats {
  const caps = shipCaps(bp.modules)
  const cargo = (id: string) => tier.cargo.find(c => c.id === id)?.massT ?? 0
  const bulkT = BULK_KEYS.reduce((a, k) => a + (bp.stock[k] ?? 0), 0)
  let items = 0
  for (const [k, n] of Object.entries(bp.items)) items += n * (ITEM_MASS[k] ?? 1)
  const massT = caps.massT + bp.stock.hydrogen + bulkT + bp.stock.methalox + bp.stasis * cargo('stasis') + bp.embryos * cargo('embryo') +
    bp.robots * cargo('robot') + bp.outpostKits * tier.outpostKit.massT + bp.probes * PROBE_MASS_T + items + (bp.sats?.length ?? 0) * SPINE.satMassT
  const standbyKw = tier.ship.baseLoadKw + bp.stasis * (tier.cargo.find(c => c.id === 'stasis')?.standbyKw ?? 0) +
    bp.embryos * (tier.cargo.find(c => c.id === 'embryo')?.standbyKw ?? 0) + bp.crew * 3 + caps.kw
  const reactorYears = SPINE.reactorYears + bp.modules.reduce((a, id) => a + (MODULE_MAP.get(id)?.reactorYears ?? 0), 0)
  const landers = SPINE.landers + bp.modules.reduce((a, id) => a + (MODULE_MAP.get(id)?.landers ?? 0), 0)
  const errors: string[] = []
  const t = (n: number) => Math.round(n).toLocaleString()
  if (caps.slotsUsed > caps.slots) errors.push(`模組槽不夠：用了 ${caps.slotsUsed} / ${caps.slots} 格。`)
  if (massT > SPINE.massCapT) errors.push(`超重：出發質量 ${t(massT)} t，上限 ${t(SPINE.massCapT)} t。`)
  if (standbyKw > tier.ship.reactorKw) errors.push(`耗電 ${t(standbyKw)} kW 超過反應爐 ${t(tier.ship.reactorKw)} kW。`)
  if (bp.stasis > caps.stasisCap) errors.push(`休眠者 ${t(bp.stasis)} 人超過休眠艙容量 ${t(caps.stasisCap)}。`)
  if (bp.embryos > caps.embryoCap) errors.push(`胚胎 ${t(bp.embryos)} 個超過胚胎庫容量 ${t(caps.embryoCap)}。`)
  if (bulkT > caps.cargoT) errors.push(`散裝物資 ${t(bulkT)} t 超過貨艙 ${t(caps.cargoT)} t。`)
  if (bp.stock.methalox > caps.methaloxT) errors.push(`甲烷液氧 ${t(bp.stock.methalox)} t 超過燃料槽 ${t(caps.methaloxT)} t。`)
  if (bp.stock.hydrogen > caps.hydrogenT) errors.push(`液氫 ${t(bp.stock.hydrogen)} t 超過燃料槽 ${t(caps.hydrogenT)} t。`)
  if (landers + (bp.sats?.length ?? 0) > caps.bays) errors.push(`機庫艙位不夠：${landers} 艘登陸艇加 ${bp.sats?.length ?? 0} 顆衛星，只有 ${caps.bays} 個艙位。`)
  if (bp.crew > SPINE.crewCap) errors.push(`船員最多 ${SPINE.crewCap} 人。`)
  if (bp.crew < 2) errors.push('至少要 2 名船員。')
  if (bp.stasis + bp.embryos + bp.robots <= 0) errors.push('沒有任何殖民者、胚胎或機器人。')
  return {
    caps, bulkT, massT, standbyKw, reactorKw: tier.ship.reactorKw, reactorYears, landers,
    deltaV: deltaV(massT, bp.stock.hydrogen, tier.ship.isp), errors,
  }
}
