/**
 * The ark's AGI: the one voice that is there from the voyage to the end of the game. It speaks for
 * data, forecasts, warnings and how things work; people report what happens where they are, and
 * the commander decides. Design, and what comes later (contact windows, the next generation): docs/agi/README.md.
 */
import type { Person } from '../sim/roster'

/** Its name, the only place it is written. */
export const AGI_NAME = '守夜'

/** Its face key: drawn as a light pattern, never as a person or a robot (see ui/agi.ts). */
export const AGI_FACE = 'agi'

/** Shaped like a crew member so it can speak wherever one can; it is not on the roster. */
export const AGI: Person = { id: -1, name: AGI_NAME, kind: 'robot', role: '方舟 AGI', loc: 'ship', since: 0, origin: 'built', face: AGI_FACE }
