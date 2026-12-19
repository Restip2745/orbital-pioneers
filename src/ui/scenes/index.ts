/**
 * Painted event scenes: background plates in the portraits' cel-shaded style, with separately
 * painted parts (lander, outpost, rover, robot, crew) layered on top and moved by CSS. Every layer is
 * placed in percent of a 3:1 stage that covers the dialog's art strip, so the scene crops like
 * the plate. Art comes from scripts/event-scenes.py. Kinds without a painting return null and
 * keep the vector vignette.
 */
import type { PlanetPalette } from '../../data/types'

const files = import.meta.glob('./art/*.webp', { eager: true, query: '?inline', import: 'default' }) as Record<string, string>
const art = (name: string): string => files[`./art/${name}.webp`] ?? ''

/** Where a part sits on the plate it was painted into (percent of the 3:1 stage). */
interface Spot { left: number; top: number; width: number; height: number }
const LANDER: Spot = { left: 22.5, top: 14.1, width: 22.2, height: 78.2 }
const OUTPOST: Spot = { left: 55.1, top: 43.8, width: 26.3, height: 39.1 }
const ROBOT: Spot = { left: 26.2, top: 47.0, width: 19.9, height: 45.4 }
/** The recon team beside the lander, scaled to the game's survey rover and suited crew (rover a little shorter than a person). */
const SURVEY: Spot = { left: 47.5, top: 63.9, width: 12.3, height: 28.1 }
const CREW: Spot = { left: 62.5, top: 58.6, width: 5.9, height: 32.6 }

const at = (s: Spot) => `left:${s.left}%;top:${s.top}%;width:${s.width}%;height:${s.height}%`
const xy = (x: number, y: number, extra = '') => `left:${x}%;top:${y}%;${extra}`
const img = (name: string) => `<img class="sc-img" src="${art(name)}" alt="" draggable="false">`
const plate = (name: string) => `<div class="sc-plate" style="background-image:url('${art(name)}')"></div>`
const part = (name: string, s: Spot, cls = '', inner = '') => `<div class="sc-part ${cls}" style="${at(s)}">${inner}${img(name)}</div>`

/** The lander; with `burn` its engine fires on the nozzle (50% across, 86% down the sprite). */
const lander = (cls: string, burn = '') => part('lander', LANDER, cls, burn ? `<i class="sc-flame ${burn}"></i>` : '')
/** Dust kicked up where the lander's feet touch down. */
const touchdown = (cls = 'sc-puff') => `<i class="${cls}" style="${xy(33.6, 88)}"></i>`
const glow = (x: number, y: number, rgb: string, size = 4.2, delay = 0) =>
  `<i class="sc-glow" style="${xy(x, y, `--c:${rgb};width:${size}%;margin:-${size / 2}% 0 0 -${size / 2}%;animation-delay:${delay}s`)}"></i>`
const spark = (x: number, y: number) => `<i class="sc-spark" style="${xy(x, y)}"></i>`
const beacon = (x: number, y: number) => `<i class="sc-beacon" style="${xy(x, y)}"></i>`
const smoke = (x: number, y: number) => [0, 1.3, 2.6].map(d => `<i class="sc-smoke" style="${xy(x, y, `animation-delay:${d}s`)}"></i>`).join('')
const dust = (near = true) => `<div class="sc-dust sc-dust-far" style="background-image:url('${art('dust')}')"></div>` +
  (near ? `<div class="sc-dust sc-dust-near" style="background-image:url('${art('dust')}')"></div>` : '')

const SCENES: Record<string, () => string> = {
  // A crew lander brings medicine down beside the medical dome; the dome's windows breathe.
  medical: () => plate('plate_medbay') +
    [52.9, 62.1, 72.0].map((x, i) => glow(x, 65.5, '255,206,128', 4.2, i * 0.4)).join('') +
    touchdown() + lander('sc-land', 'sc-burn-land'),
  // A dust wall swallows the outpost: dimmed parts, a blinking mast beacon, two dust layers blowing past.
  storm: () => plate('plate_storm') + part('lander', LANDER, 'sc-dim') + part('outpost', OUTPOST, 'sc-dim') +
    beacon(68.7, 44.6) + dust(),
  // The recon team lands: its survey rover rolls out from behind the lander, then a crew member walks out and points the way.
  recon: () => plate('plate_dusk') + part('robot', SURVEY, 'sc-rollout') + part('crew', CREW, 'sc-walkout') +
    touchdown() + lander('sc-land', 'sc-burn-land'),
  // The first lander touches down and the outpost's domes rise behind it.
  outpost: () => plate('plate_dusk') + part('outpost', OUTPOST, 'sc-raise') + `<i class="sc-beacon sc-late" style="${xy(68.7, 44.6)}"></i>` +
    touchdown() + lander('sc-land', 'sc-burn-land'),
  // A lander shuttles down and back up (transport, uplift and anything else that flies).
  shuttle: () => plate('plate_dusk') + touchdown('sc-puff sc-puff-shuttle') + lander('sc-shuttle', 'sc-burn-shuttle'),
  // An orbital probe streaks in and hits the surface.
  probe: () => plate('plate_dusk') + `<i class="sc-streak sc-probe"></i><i class="sc-flash" style="${xy(58, 80)}"></i>`,
  // The construction site: the crane's beacon, welding sparks on the frame.
  build: () => plate('plate_build') + beacon(68.7, 44.2) + spark(54.4, 77) + spark(58.5, 71),
  // Colonists talking outside; dust drifts by.
  people: () => plate('plate_people') + dust(false),
  // A glowing ice vein in split rock; it pulses and the scanner blinks.
  discovery: () => plate('plate_discovery') + glow(63.5, 77, '150,245,255', 9) + glow(63.5, 77, '220,255,255', 4, 0.8) + spark(57.8, 71.5),
  // An EVA welder at a broken generator: torch sparks and smoke.
  repair: () => plate('plate_repair') + glow(64.2, 71.5, '190,225,255', 6) + spark(64.2, 71.5) + smoke(66, 52),
  // A survey robot patrols, its sensor eye glowing.
  robot: () => plate('plate_dusk') + part('robot', ROBOT, 'sc-patrol', '<i class="sc-eye"></i>'),
  // The dish calls the ark: signal pulses travel up to the ship, the beacon blinks.
  request: () => plate('plate_request') + beacon(37, 22.3) +
    `<div class="sc-beam">${[0, 0.6, 1.2].map(d => `<i style="animation-delay:${d}s"></i>`).join('')}</div>` + glow(68.5, 17.3, '255,240,200', 2.4),
  // A solar flare: the sun pulses and its light floods the strip.
  flare: () => plate('plate_flare') + glow(76, 25, '255,226,150', 26) + glow(76, 25, '255,255,235', 9, 0.5) + '<i class="sc-flood"></i>',
  // A meteorite falls; the fresh crater glows and smokes.
  impact: () => plate('plate_impact') + glow(60.5, 85, '255,140,60', 10) + smoke(61.5, 60) +
    `<i class="sc-streak sc-meteor"></i><i class="sc-flash" style="${xy(60.5, 84)}"></i>`,
}

export function paintedScene(kind: string): string | null {
  const s = SCENES[kind]
  return s ? `<div class="sc-stage sc-k-${kind}"><div class="sc-cam">${s()}</div></div>` : null
}

function hsl(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => v / 255)
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn
  if (!d) return [0, 0, l]
  const s = d / (1 - Math.abs(2 * l - 1))
  const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [(h * 60 + 360) % 360, s, l]
}

/** The plates are painted on a rust world (Arden b's mid tone): a CSS filter that moves them to another planet's ground colour. */
export function plateFilter(p: Pick<PlanetPalette, 'mid'> | undefined): string {
  if (!p) return 'none'
  const [h0, s0, l0] = hsl('#a0674a')
  const [h1, s1, l1] = hsl(p.mid)
  const dh = Math.round(((h1 - h0 + 540) % 360) - 180)
  const sat = +(s1 / s0).toFixed(2), lum = +(l1 / l0).toFixed(2)
  if (Math.abs(dh) < 4 && Math.abs(sat - 1) < 0.08 && Math.abs(lum - 1) < 0.08) return 'none'
  return `hue-rotate(${dh}deg) saturate(${sat}) brightness(${lum})`
}
