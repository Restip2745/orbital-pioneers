/**
 * The ark's AGI: the one voice that is there from the voyage to the end of the game. It speaks for
 * data, forecasts, warnings and how things work; people report what happens where they are, and
 * the commander decides. Design, and what comes later (contact windows, the next generation): docs/agi/README.md.
 */
import type { Person } from '../sim/roster'

/** Its name, the only place it is written. A later ark's AGI has another: texts say this one and Game.loc puts in the right one. */
export const AGI_NAME = '守夜'

/** Its face key: drawn as a light pattern, never as a person or a robot (see ui/agi.ts). */
export const AGI_FACE = 'agi'

/** Shaped like a crew member so it can speak wherever one can; it is not on the roster. */
export const AGI: Person = { id: -1, name: AGI_NAME, kind: 'robot', role: '方舟 AGI', loc: 'ship', since: 0, origin: 'built', face: AGI_FACE }

/** The names of the line, oldest first: each generation is developed by the one before it (sim/nextgen.ts). */
export const AGI_LINE = [AGI_NAME, '啟明', '長庚', '北辰', '曙星']

/** Generation n's name (1 = the first ark's). */
export const agiLineName = (n: number): string => AGI_LINE[n - 1] ?? `${AGI_LINE[(n - 1) % AGI_LINE.length]}${Math.ceil(n / AGI_LINE.length)}`

/** Its face key: the same light pattern with the sun already up. */
export const NEXT_FACE = 'agi-next'
