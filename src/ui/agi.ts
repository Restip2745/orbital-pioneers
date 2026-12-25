/** How the ark's AGI looks on screen: its light pattern, and the note it adds before a decision. */
import { AGI_NAME, agiLineName } from '../data/agi'
import type { Forecast } from '../sim/forecast'

const BARS = 48
const P = (a: number, r: number) => `${(Math.cos(a) * r).toFixed(1)} ${(Math.sin(a) * r).toFixed(1)}`

/** Which generation is aboard: from the second on, the sun is up. Set when a game starts. */
export const agiLook = { gen: 1 }

/** The full pattern: a ring of light around a horizon with the sun just under it. The ring ripples while it speaks. */
export function agiEmblem(risen = agiLook.gen > 1, name = agiLineName(agiLook.gen)): string {
  const bars = Array.from({ length: BARS }, (_, i) => {
    const a = (i / BARS) * Math.PI * 2 - Math.PI / 2
    // Longer toward the top, where the light comes up.
    const len = 5 + 7 * Math.max(0, -Math.sin(a)) + 2.5 * Math.abs(Math.sin(i * 2.4))
    return `<path d="M${P(a, 62)}L${P(a, 62 + len)}" style="--d:${((i * 7) % 11) * -0.09}s"/>`
  }).join('')
  return `<svg class="agi-mark" viewBox="-100 -100 200 200" role="img" aria-label="${name}">
    <rect class="agi-bg" x="-100" y="-100" width="200" height="200"/>
    <circle class="agi-halo" r="80"/><circle class="agi-halo in" r="50"/>
    <g class="agi-bars">${bars}</g>
    <circle class="agi-ring" r="54"/>
    ${risen ? '<circle class="agi-sun" cy="-10" r="17"/>' : '<path class="agi-sun" d="M-22 12A22 22 0 0 1 22 12Z"/>'}
    <path class="agi-line" d="M-42 12H42M-28 22H28M-14 32H14"/>
  </svg>`
}

/** The small version, for headings and buttons. */
export function agiIcon(risen = agiLook.gen > 1): string {
  return `<svg class="agi-ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" stroke-width="1.6"/>${risen ? '<circle cx="12" cy="9" r="3.2" fill="currentColor"/>' : '<path d="M7.5 13.5a4.5 4.5 0 0 1 9 0Z" fill="currentColor"/>'}<path d="M5.5 13.5h13M8.5 17h7" stroke="currentColor" stroke-width="1.6"/></svg>`
}

const SURE = { high: '高', mid: '中', low: '低' }

/** What it expects of the choice at hand, how sure it is, and why. */
export function agiNote(f: Forecast | null): string {
  if (!f) return ''
  return `<div class="agi-note">${agiIcon()}<div><div class="agi-h"><b>${AGI_NAME}的推估</b><span class="sure ${f.sure}">把握度 ${SURE[f.sure]}</span></div><p>${f.text}</p><small>${f.why}</small>${f.other ? `<p class="agi-other"><b>${f.other.name}的看法：</b>${f.other.text}</p>` : ''}</div></div>`
}
