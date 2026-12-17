import type { GameState } from '../sim/state'
import { MISSION_PROFILES } from '../data/registry'
import { MODULE_MAP } from '../data/modules'
import { saga } from '../sim/saga'

/**
 * The save format this build writes. Bump it whenever GameState changes shape in a
 * way old saves don't already satisfy, and add a step to MIGRATIONS that upgrades
 * the previous version. Never edit a step that has shipped.
 */
export const SAVE_VERSION = 2

export class SaveError extends Error {
  constructor(readonly kind: 'corrupt' | 'newer', message: string) {
    super(message)
  }
}

type Raw = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

/** MIGRATIONS[n] turns a version-n save into version n + 1. */
const MIGRATIONS: Record<number, (s: Raw) => void> = {
  // v1 → v2: the fixes Game's constructor used to apply to every load.
  1: s => {
    // Saves from before modular arks: fit the preset's modules.
    if (!s.ship.modules) s.ship.modules = (MISSION_PROFILES.find(m => m.id === s.missionId) ?? MISSION_PROFILES[0]).modules
    s.ship.modules = (s.ship.modules as string[]).filter(id => MODULE_MAP.has(id))
    // Saves from before endless play: the old victory is now a milestone, and the game goes on.
    if (s.outcome === 'won') {
      saga(s as GameState).done.standing ??= s.t
      s.outcome = null
      s.outcomeText = ''
    }
  },
}

/** The minimum a parsed save must have before any step can run on it. */
function looksLikeState(s: unknown): s is Raw {
  if (!s || typeof s !== 'object') return false
  const r = s as Raw
  return typeof r.seed === 'string' && typeof r.t === 'number' && !!r.ship && typeof r.ship === 'object' && Array.isArray(r.bases)
}

/** Upgrade a parsed save (in place) to SAVE_VERSION. Throws SaveError if it can't be used. */
export function migrateState(raw: unknown): GameState {
  if (!looksLikeState(raw)) throw new SaveError('corrupt', 'not a saved game')
  let v = typeof raw.version === 'number' && Number.isInteger(raw.version) ? raw.version : 1
  if (v > SAVE_VERSION) throw new SaveError('newer', `save version ${v} is newer than ${SAVE_VERSION}`)
  while (v < SAVE_VERSION) {
    const step = MIGRATIONS[v]
    if (!step) throw new SaveError('corrupt', `no migration from version ${v}`)
    try { step(raw) } catch (e) { throw new SaveError('corrupt', `migration from ${v} failed: ${(e as Error).message}`) }
    v++
    raw.version = v
  }
  return raw as GameState
}

/** Parse and upgrade a save string. Throws SaveError. */
export function parseSave(text: string): GameState {
  let raw: unknown
  try { raw = JSON.parse(text) } catch { throw new SaveError('corrupt', 'not JSON') }
  return migrateState(raw)
}
