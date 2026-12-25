import type { PlanetArchetype, TechTier, MissionProfile } from './types'
import { ARDEN } from './planets/arden'
import { TALIS } from './planets/talis'
import { SERAN } from './planets/seran'
import { LOWEN } from './planets/lowen'
import { GRAVEN } from './planets/graven'
import { MIREN } from './planets/miren'
import { NERIN } from './planets/nerin'
import { TIER1 } from './tech/tier1'
import { MISSIONS } from './missions'

/**
 * The single place content is registered. A new planet type or tech tier is
 * added by importing its definition and listing it here.
 */
export const PLANETS: Record<string, PlanetArchetype> = {
  [ARDEN.id]: ARDEN,
  [TALIS.id]: TALIS,
  [SERAN.id]: SERAN,
  [LOWEN.id]: LOWEN,
  [GRAVEN.id]: GRAVEN,
  [MIREN.id]: MIREN,
  [NERIN.id]: NERIN,
}

/** The planet a new game starts on when none is chosen. */
export const DEFAULT_PLANET = ARDEN.id

const renameCache = new WeakMap<PlanetArchetype, [RegExp, Map<string, string>] | null>()

/** Text written for Arden, in this planet's words (see PlanetArchetype.rename). */
export function localize(p: PlanetArchetype, text: string): string {
  let r = renameCache.get(p)
  if (r === undefined) {
    const pairs = [...(p.rename ?? [])].sort((a, b) => b[0].length - a[0].length)
    r = pairs.length ? [new RegExp(pairs.map(([a]) => a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'g'), new Map(pairs)] : null
    renameCache.set(p, r)
  }
  if (!r) return text
  const [re, map] = r
  return text.replace(re, m => map.get(m) ?? m)
}

/** A tech tier as it works on one planet: facilities that make no sense there are gone, others adapted, local ones added. */
export function tierForPlanet(t: TechTier, p: PlanetArchetype): TechTier {
  const r = p.buildings
  let lander = t.lander
  // No air to brake in: the lander burns off nearly all its orbital speed, and climbs out with no drag.
  if (p.airless) lander = { ...lander, descentDvFactor: 1.05, ascentDvFactor: 1.05 }
  if (p.lander) lander = { ...lander, ...p.lander }
  if (!r) return lander === t.lander ? t : { ...t, lander }
  const patch = r.patch ?? {}
  const buildings = t.buildings
    .filter(b => !r.remove?.includes(b.id))
    .map(b => (patch[b.id] ? { ...b, ...patch[b.id] } : b))
    .concat(r.add ?? [])
  const po = r.patchOrbital ?? {}
  const orbital = t.orbital
    .filter(o => !r.removeOrbital?.includes(o.id))
    .map(o => (po[o.id] ? { ...o, ...po[o.id] } : o))
  return { ...t, lander, buildings, orbital }
}

export const TIERS: Record<string, TechTier> = {
  [TIER1.id]: TIER1,
}

export const MISSION_PROFILES: MissionProfile[] = MISSIONS

export function getPlanet(id: string): PlanetArchetype {
  const p = PLANETS[id]
  if (!p) throw new Error(`Unknown planet archetype: ${id}`)
  return p
}

export function getTier(id: string): TechTier {
  const t = TIERS[id]
  if (!t) throw new Error(`Unknown tech tier: ${id}`)
  return t
}
