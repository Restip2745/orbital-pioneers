import { ROBOT_GLOWS, ROBOT_PAINTS, type PartsLook } from '../../../portrait-parts'

/** What tells one person in a pressure suit from another: the colour of the bands. */
export interface Suit { accent: string }
/** The robot as its portrait has it: paint, screen colour and the expression it wears. */
export interface Finish { paint: string; glow: string; emote: number }
/** Captain, three of the watch, then the commander. */
export interface Cast { crew: Suit[]; robot: Finish }

/**
 * Bands in the colour of each person's department, as behind their portrait ('' = nobody known);
 * the commander's are red.
 */
export function castOf(bands: string[], robot: Pick<PartsLook, 'paint' | 'glow' | 'emote'>): Cast {
  return {
    crew: [...bands.map((c, i) => ({ accent: c || ['#d98a2b', '#3f8fc9', '#59a56a', '#d98a2b'][i % 4] })), { accent: '#c22a1e' }],
    robot: { paint: ROBOT_PAINTS[robot.paint]?.c ?? '', glow: (ROBOT_GLOWS[robot.glow] ?? ROBOT_GLOWS[0]).c, emote: robot.emote },
  }
}
