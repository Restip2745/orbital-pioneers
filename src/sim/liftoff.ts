/**
 * Breaking out of the gravity well (worlds with PlanetArchetype.liftoff).
 *
 * On a super-Earth no chemical rocket reaches orbit, and the ark comes down
 * early because every lander climb costs tonnes of hydrogen it can't replace.
 * The second ark is out of reach: its 3,000 t would take some 18,000 t of
 * liquid hydrogen to fly up. What the colony can do, once it has a town with a
 * reactor, a clean room and an electrolysis plant, is build its own
 * nuclear-thermal rocket (the launch complex, around a reactor core brought on
 * the ark) and put people back in orbit. That first flight is the long goal
 * here (milestone 突破重力井). It also puts up a relay satellite if the colony
 * has none, so ground bases far apart can talk again.
 */
import { localGain } from './research'
import type { Game } from './game'
import type { BaseState } from './state'

/** What the first flight needs at an outpost besides the fuel: the capsule's parts and its avionics. */
export const LIFTOFF_PARTS = 40
export const LIFTOFF_ELECTRONICS = 12

export interface LiftoffState {
  t: number
  baseId: number
  base: string
  crew: number
  /** The relay satellite went up with it. */
  relay?: boolean
}

/** Hydrogen the first flight burns, t. */
export const liftoffFuel = (g: Game): number => Math.round((g.planet.liftoff?.fuelT ?? 0) * localGain(g, 'liftoff'))

/** The launch complex at this outpost, if it is finished and working. */
function complex(g: Game, b: BaseState) {
  return b.buildings.find(x => x.done && !x.broken && (x.downUntil ?? 0) <= g.state.t && x.annex === undefined && g.buildingDef(x.def).launch)
}

/** What the outpost still lacks for the first flight, as lines; [] = ready. */
export function liftoffNeeds(g: Game, b: BaseState): string[] {
  const lo = g.planet.liftoff
  if (!lo) return []
  const out: string[] = []
  const pad = g.tier.buildings.find(d => d.launch)
  if (!complex(g, b)) out.push(`${pad?.name ?? '發射場'}完工並運轉`)
  if (b.stock.methalox < liftoffFuel(g)) out.push(`艇用液氫 ${Math.floor(b.stock.methalox)} / ${liftoffFuel(g)} t`)
  if (b.stock.parts < LIFTOFF_PARTS) out.push(`零件 ${Math.floor(b.stock.parts)} / ${LIFTOFF_PARTS} t（太空艙）`)
  if ((b.items.electronics ?? 0) < LIFTOFF_ELECTRONICS) out.push(`精密電子 ${Math.floor(b.items.electronics ?? 0)} / ${LIFTOFF_ELECTRONICS}（航電）`)
  if (b.adults < lo.adults + 8) out.push(`至少 ${lo.adults + 8} 名成人（${lo.adults} 人升空）`)
  return out
}

/** The outpost closest to flying: a launch complex first, then the most fuel. */
export function liftoffSite(g: Game): BaseState | undefined {
  return [...g.state.bases].sort((a, b) => Number(!!complex(g, b)) - Number(!!complex(g, a)) || b.stock.methalox - a.stock.methalox)[0]
}

/** Fly the first rocket as soon as an outpost has everything it needs. */
export function stepLiftoff(g: Game): void {
  const s = g.state
  const lo = g.planet.liftoff
  if (!lo || s.liftoff) return
  // Not into a thunderstorm.
  const b = s.bases.find(x => !liftoffNeeds(g, x).length && !x.rates.inStorm)
  if (!b) return
  b.stock.methalox -= liftoffFuel(g)
  b.stock.parts -= LIFTOFF_PARTS
  b.items.electronics -= LIFTOFF_ELECTRONICS
  const relay = g.tier.orbital.find(o => o.robotEfficiency)
  const putRelay = !!relay && !s.ship.facilities.includes(relay.id)
  if (putRelay) s.ship.facilities.push(relay!.id)
  // With the ark still up there, the crew docks and stays; otherwise they fly a few orbits and come home.
  const docked = !s.ship.landed
  if (docked) {
    b.adults -= lo.adults
    s.ship.crew += lo.adults
  }
  s.liftoff = { t: s.t, baseId: b.id, base: b.name, crew: lo.adults, relay: putRelay }
  g.interrupted = true
  g.log('good', `「${b.name}」的核熱火箭升空，${lo.adults} 名殖民者${docked ? `進入軌道，與${g.tier.ship.name}對接` : '進入軌道'}。${putRelay ? `同一枚火箭把${relay!.name}送上了軌道。` : ''}`,
    { to: `b:${b.id}`, who: '工程|技師|駕駛', say: docked ? '我們上來了。從地面，靠自己造的火箭。' : `我們在軌道上了。從這裡看下去，整個殖民地都在。${putRelay ? `${relay!.name}已經釋放。` : ''}繞幾圈就回家。` })
  g.onEvent('liftoff', s.liftoff)
}
