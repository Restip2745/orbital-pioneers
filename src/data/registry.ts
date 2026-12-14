import type { PlanetArchetype, TechTier, MissionProfile } from './types'
import { ARDEN } from './planets/arden'
import { TIER1 } from './tech/tier1'
import { MISSIONS } from './missions'

/**
 * The single place content is registered. A new planet type or tech tier is
 * added by importing its definition and listing it here.
 */
export const PLANETS: Record<string, PlanetArchetype> = {
  [ARDEN.id]: ARDEN,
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
