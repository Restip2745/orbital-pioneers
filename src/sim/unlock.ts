/**
 * Features that open as the colony grows. A new game shows only what can be
 * used; once there is something to use a feature on, someone from the crew or
 * an outpost introduces it to the player and it appears.
 *
 * Sharing out the ark's lift is one of them, but it keeps its own state:
 * it is open as soon as there is a budget (see sim/budget.ts).
 */
import { standing } from './setup'
import { thickAir } from './meteor'
import type { Game } from './game'
import type { BaseState } from './state'
import type { Person } from './roster'
import { REFORM } from './regime'
import { AGI } from '../data/agi'

export type FeatureId = 'requests' | 'lift' | 'policy' | 'sharing' | 'network' | 'night' | 'afloat' | 'telescope' | 'mining'
type Stored = Exclude<FeatureId, 'lift'>

/** People on the ground before standing policies are worth setting. */
const POLICY_PEOPLE = 12
/** Sols before the first sunset that someone explains the long night. */
const NIGHT_NOTICE = 7
/** Sols after the first outpost before someone thinks of watching the sky. */
const SKY_AFTER = 12
/** One introduction at a time: the next waits this long. */
const GAP_SOLS = 1

const biggest = (g: Game) => [...g.state.bases].sort((a, b) => b.adults - a.adults)[0] as BaseState | undefined
const newest = (g: Game) => [...g.state.bases].sort((a, b) => b.founded - a.founded)[0] as BaseState | undefined

interface Feature {
  id: Stored
  due(g: Game): boolean
  /** The outpost it is about; its manager speaks when nobody aboard fits. */
  base(g: Game): BaseState | undefined
  /** Who aboard the ark introduces it (a role pattern, or the AGI for lists and figures). Missing = the outpost's manager. */
  crew?: string
}

/** In the order they are introduced when several are due. */
export const FEATURES: Feature[] = [
  { id: 'requests', due: g => standing(g).length > 0 && !g.state.ship.landed, base: newest, crew: AGI.role },
  // Ocean worlds: staying in place, drifting, moving house.
  { id: 'afloat', due: g => g.terrain.ocean && standing(g).some(b => g.state.t - b.founded > g.solSeconds), base: newest, crew: '領航|船長|大副' },
  // Something to protect on the ground now, and a yard in orbit to build with: watch what comes in from outside.
  { id: 'telescope', due: g => !g.state.ship.landed && (!thickAir(g) || !!g.planet.asteroids) && standing(g).some(b => g.state.t - b.founded > SKY_AFTER * g.solSeconds), base: biggest, crew: AGI.role },
  // The yard stands: it can build more than the next ark.
  { id: 'mining', due: g => !!g.planet.asteroids && !!g.state.yard && !g.state.ship.landed, base: biggest, crew: AGI.role },
  // The first long night is drawing in on an outpost (worlds that turn slowly).
  { id: 'night', due: g => !!benighted(g), base: benighted, crew: AGI.role },
  {
    id: 'policy', base: biggest, crew: '大副|船長',
    due: g => g.state.bases.length > 0 && (g.groundPopulation() >= POLICY_PEOPLE || !!g.state.crisis || !!g.state.crisisLog?.length || Object.keys(g.state.policies ?? {}).length > 0),
  },
  { id: 'sharing', due: g => !!sharer(g), base: sharer },
  { id: 'network', due: g => standing(g).length > 1, base: newest },
]

/** An outpost with a long night close ahead, or already in it. */
function benighted(g: Game): BaseState | undefined {
  return g.state.bases.find(b => b.rates.night && (!b.rates.night.up || b.rates.night.left < NIGHT_NOTICE))
}

/** An outpost whose people have begun to think about how things are shared out. */
function sharer(g: Game): BaseState | undefined {
  return g.state.bases.find(b => !!b.regime || (b.adults >= REFORM.communeAdults && g.state.t - b.founded >= REFORM.sols / 2 * g.solSeconds))
}

export function unlocked(g: Game, id: FeatureId): boolean {
  return id === 'lift' ? !!g.state.budget : !!g.state.features?.includes(id)
}

/** A save from before features were hidden keeps everything it already has a use for. */
export function adoptFeatures(g: Game): void {
  g.state.features ??= FEATURES.filter(f => f.due(g)).map(f => f.id)
}

export function stepUnlocks(g: Game): void {
  const s = g.state
  const open = (s.features ??= [])
  // The crisis dialog explains itself and points to the policy tab, so that tab opens without a second dialog.
  if (s.crisis && !open.includes('policy')) open.push('policy')
  if (s.featureNews || s.budget?.news === 'first' || s.t < (s.featureT ?? 0)) return
  const next = FEATURES.find(f => !open.includes(f.id) && f.due(g))
  if (!next) return
  open.push(next.id)
  s.featureNews = next.id
  s.featureT = s.t + GAP_SOLS * g.solSeconds
  g.interrupted = true
}

/** Who introduces a feature, and the outpost it is about. */
export function introducer(g: Game, id: FeatureId): { who?: Person; base?: BaseState } {
  const f = FEATURES.find(x => x.id === id)
  const base = f ? f.base(g) : biggest(g)
  const role = f ? f.crew : AGI.role
  if (role === AGI.role) return { who: AGI, base }
  const crew = g.state.ship.landed ? [] : g.peopleAt('ship')
  // The first role in the pattern that is aboard.
  const who = role?.split('|').map(r => crew.find(p => p.role.includes(r))).find(Boolean)
    ?? (role ? crew[0] : undefined)
    ?? (base && (g.manager(base) ?? g.peopleAt(base.id, 'robot')[0]))
  return { who, base }
}
