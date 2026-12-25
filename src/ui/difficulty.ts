import { FACTORS, GRADE_NAMES, LEVEL_NAMES, type Difficulty, type Grade } from '../data/difficulty'
import { icon } from './icons'

/** Four marks, as many filled as the grade. The words beside them carry the meaning for screen readers. */
const pips = (n: Grade | 0) => `<span class="pips" aria-hidden="true">${[1, 2, 3, 4].map(i => `<i${i <= n ? ' class="on"' : ''}></i>`).join('')}</span>`

/** "難度 ▮▮▯▯ 普通"; without a rating (a world nobody has seen) the marks stay empty. */
export const difficultyLine = (d: Difficulty | null): string =>
  `<div class="diff"><small>難度</small>${pips(d?.level ?? 0)}<em>${d ? LEVEL_NAMES[d.level] : '未知'}</em></div>`

/** Just the marks, for a row of small buttons. */
export const difficultyPips = (d: Difficulty | null): string => pips(d?.level ?? 0)

/** What makes it hard: the four grades side by side. */
export const difficultyFactors = (d: Difficulty): string =>
  `<div class="diff-factors">${FACTORS.map(f => `<div>${icon(f.icon)}<small>${f.name}</small>${pips(d[f.key])}<em>${GRADE_NAMES[d[f.key]]}</em></div>`).join('')}</div>`
