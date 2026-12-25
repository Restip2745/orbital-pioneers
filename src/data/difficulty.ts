/**
 * How hard each world is to settle, shown where the player picks a destination. The ratings
 * themselves live in the planet files (PlanetArchetype.difficulty) as plain numbers, so a balance
 * change only means editing them there. How they were judged: docs/balance/README.md.
 */
export type Grade = 1 | 2 | 3 | 4

export interface Difficulty {
  /**
   * Overall, for the default ark, played the way the world asks for (the note says how). Judged as a
   * whole, not the mean of the four below. 4 is kept for harsher worlds to come (Venus-like, global ocean).
   */
  level: Grade
  /** How hard it is to keep the lights on (sun, nights, heating). */
  power: Grade
  /** How hard water, metal, carbon and food are to come by. */
  supplies: Grade
  /** What it costs to go down and come back up. */
  lift: Grade
  /** Weather, radiation, quakes. */
  hazards: Grade
  /** One sentence for a player who is choosing: who this world suits, and what decides it. */
  note: string
}

export const LEVEL_NAMES: Record<Grade, string> = { 1: '入門', 2: '普通', 3: '困難', 4: '極難' }
export const GRADE_NAMES: Record<Grade, string> = { 1: '輕鬆', 2: '普通', 3: '吃力', 4: '嚴苛' }

export const FACTORS: { key: 'power' | 'supplies' | 'lift' | 'hazards'; name: string; icon: string }[] = [
  { key: 'power', name: '供電', icon: 'power' },
  { key: 'supplies', name: '取得資源', icon: 'metals' },
  { key: 'lift', name: '往返軌道', icon: 'dv' },
  { key: 'hazards', name: '環境災害', icon: 'risk' },
]
