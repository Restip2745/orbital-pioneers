/**
 * Pre-drawn (bitmap) portraits: Gemini art processed by scripts/portrait-bitmap.py into a
 * 512 px base image plus small blink / talk patches per character. Renders to the same SVG
 * shape as the procedural generator, so animatePortrait() and setPortraitFx() work as is:
 *   layer-bg (department backdrop), layer-body (base image),
 *   .op-eyes (open / closed patch), .op-mouth (frames 0-3), layer-fx (status overlays).
 */
import { hashSeed } from '../sim/rng'
import { BACKDROPS, CharacterProfile, generateCharacter, PortraitKind } from '../portrait/index'
import { fxLayer } from '../portrait/fx'
import { ZOOM } from '../portrait/human'
import { ArtEntry, ART_POOL as POOL_META, ART_CODES } from './pool'

export type { ArtEntry } from './pool'

const files = import.meta.glob('./art/*.webp', { eager: true, query: '?inline', import: 'default' }) as Record<string, string>
/** Data URL of one frame ('base', 'blink', 'talk1'...). */
export const artUrl = (stem: string, frame: string): string => files[`./art/${stem}_${frame}.webp`]

/** Every processed character, in id order. */
export const ART_POOL: ArtEntry[] = POOL_META.filter((e) => artUrl(e.stem, 'base'))

const KIND: Record<ArtEntry['sex'], PortraitKind> = { m: 'male', f: 'female', r: 'robot' }
export const kindOf = (e: ArtEntry): PortraitKind => KIND[e.sex]

export interface ArtFilter { kind?: PortraitKind; culture?: number; dept?: number }

export function poolFor(filter: ArtFilter = {}): ArtEntry[] {
  return ART_POOL.filter((e) => (!filter.kind || kindOf(e) === filter.kind)
    && (filter.culture === undefined || e.culture === filter.culture)
    && (filter.dept === undefined || e.dept === filter.dept))
}

/** Pick a picture for a seed from the pool (null if nothing matches the filter). */
export function pickArt(seed: string, filter: ArtFilter = {}): ArtEntry | null {
  const list = poolFor(filter)
  return list.length ? list[hashSeed(`${seed}:art`) % list.length] : null
}

export interface BitmapCharacter extends CharacterProfile { art: string }

/** Profile for a picture: name, role and the rest come from the seed; sex, culture and department from the picture. */
export function characterFor(seed: string, art: ArtEntry): BitmapCharacter {
  const locks: Record<string, number> = { dept: art.dept }
  if (art.sex !== 'r') locks.culture = art.culture
  const who: BitmapCharacter = { ...generateCharacter(seed, kindOf(art), locks), art: art.stem }
  const code = ART_CODES[art.id]
  if (art.sex === 'r' && code) {
    who.name = code + who.name.slice(who.shortName.length)
    who.shortName = code
  }
  return who
}

let uid = 0
const PX = 200 / 512

function patch(stem: string, frame: string, box: number[]): string {
  const [x0, y0, x1, y1] = box
  return `<image href="${artUrl(stem, frame)}" x="${(x0 * PX).toFixed(2)}" y="${(y0 * PX).toFixed(2)}" width="${((x1 - x0) * PX).toFixed(2)}" height="${((y1 - y0) * PX).toFixed(2)}" preserveAspectRatio="none"/>`
}

function backdrop(seed: string, deptColor: string): { s: string; accent: string } {
  const bg = BACKDROPS[hashSeed(`${seed}:bg`) % BACKDROPS.length]
  const a = bg.c2!
  let s = `<rect width="200" height="200" fill="${bg.c}"/><g opacity="0.07" stroke="${a}" stroke-width="0.6">`
  for (let i = 20; i < 200; i += 20) s += `<path d="M${i} 0V200M0 ${i}H200"/>`
  s += `</g><circle cx="100" cy="96" r="74" fill="none" stroke="${a}" stroke-width="1.2" opacity="0.16"/>`
  s += `<circle cx="100" cy="96" r="86" fill="none" stroke="${a}" stroke-width="0.6" opacity="0.12" stroke-dasharray="2 5"/>`
  const k = 14
  for (const [x, y, sx, sy] of [[6, 6, 1, 1], [194, 6, -1, 1], [6, 194, 1, -1], [194, 194, -1, -1]]) {
    s += `<path d="M${x} ${y + sy * k}V${y}H${x + sx * k}" fill="none" stroke="${deptColor}" stroke-width="2" stroke-linecap="square" opacity="0.8"/>`
  }
  return { s, accent: a }
}

export interface BitmapRenderOptions { size?: number; title?: string; className?: string }

export function renderBitmapPortrait(who: Pick<BitmapCharacter, 'seed' | 'deptColor' | 'kind'>, art: ArtEntry, opts: BitmapRenderOptions = {}): string {
  const id = `ob${(++uid).toString(36)}`
  const layer = (name: string, inner: string) => `<g class="layer-${name}" data-layer="${name}">${inner}</g>`
  const bd = backdrop(who.seed, who.deptColor)
  const p = art.patches
  let s = layer('bg', bd.s)
  s += layer('body', `<image href="${artUrl(art.stem, 'base')}" x="0" y="0" width="200" height="200"/>`)
  s += `<g class="op-eyes"><g data-f="open"></g><g data-f="closed" display="none">${p.blink ? patch(art.stem, 'blink', p.blink) : ''}</g></g>`
  s += `<g class="op-mouth"><g data-f="0"></g>`
  for (const i of [1, 2, 3] as const) {
    const box = p[`talk${i}`]
    s += `<g data-f="${i}" display="none">${box ? patch(art.stem, `talk${i}`, box) : ''}</g>`
  }
  s += '</g>'
  // Status overlays from the procedural generator, sized for a head centred on the template.
  s += layer('fx', ZOOM + fxLayer(id, bd.accent, 100, 96, who.deptColor, who.kind !== 'robot') + '</g>')
  const size = opts.size ? ` width="${opts.size}" height="${opts.size}"` : ''
  const title = opts.title ? `<title>${opts.title.replace(/[<&]/g, '')}</title>` : ''
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"${size} class="op-portrait op-bitmap${opts.className ? ' ' + opts.className : ''}" data-kind="${who.kind}" data-art="${art.stem}">${title}${s}</svg>`
}
