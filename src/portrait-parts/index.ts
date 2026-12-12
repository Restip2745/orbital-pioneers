/**
 * Part-layer portraits: every part is a Gemini edit of one bald "master" per sex, cut into a
 * transparent layer by scripts/portrait-parts.py (only the pixels that changed). A face is
 * a stack of layers, so a handful of images gives hundreds of combinations:
 *   layer-bg, layer-body (master + age lines + .op-eyes + .op-mouth, re-tinted for skin tone),
 *   outfit, hair (grey art, coloured with a gradient map), accessory, layer-fx.
 * Same SVG shape as the other generators, so animatePortrait() and setPortraitFx() work as is.
 */
import { hashSeed } from '../sim/rng'
import { BACKDROPS, CharacterProfile, CULTURES, generateCharacter } from '../portrait/index'
import { fxLayer } from '../portrait/fx'
import { ZOOM } from '../portrait/human'
import meta from './art/parts.json'

const files = import.meta.glob('./art/*.webp', { eager: true, query: '?inline', import: 'default' }) as Record<string, string>
const url = (stem: string): string => files[`./art/${stem}.webp`]

interface PartMeta { sex: string; kind: string; region?: string; box: number[] }
const META = meta as Record<string, PartMeta>

export type Sex = 'f' | 'm'

/** One face: which layer of each kind, plus colours. '' means "none" (or the master's own). */
export interface PartsLook {
  sex: Sex
  /** Face shape: '' (the master's) or one of the shape bases. */
  shape: string
  /** Body build: '' (the master's) or broad (men). */
  build: string
  hair: string
  hairColor: number
  eyes: string
  lines: boolean
  /** Face mark: '' | scar | freckles. */
  mark: string
  /** Facial hair (men): '' | stubble | beard; coloured like the hair. */
  beard: string
  outfit: string
  acc: string
  skin: number
}

export const HAIR_COLORS: { name: string; lo: string; hi: string }[] = [
  { name: '烏黑', lo: '#07070b', hi: '#5a5f78' },
  { name: '深棕', lo: '#140b07', hi: '#8a5a3c' },
  { name: '栗棕', lo: '#1e0e07', hi: '#b97a4c' },
  { name: '亞麻', lo: '#3a2814', hi: '#f0d9a4' },
  { name: '赤銅', lo: '#2a0b05', hi: '#e8804a' },
  { name: '灰白', lo: '#2b2d33', hi: '#eceef2' },
  { name: '藍黑', lo: '#050914', hi: '#4f6fa8' },
]
/** Channel gains applied to the master's (light) skin. */
export const SKIN_TONES: { name: string; k: [number, number, number] }[] = [
  { name: '白皙', k: [1, 1, 1] },
  { name: '小麥', k: [0.95, 0.85, 0.74] },
  { name: '棕褐', k: [0.84, 0.68, 0.54] },
  { name: '深棕', k: [0.64, 0.47, 0.35] },
  { name: '黝黑', k: [0.46, 0.33, 0.25] },
]
// Weights per culture (same order as CULTURES): nudges, never rules.
const SKIN_BIAS = [
  [3, 3, 1, 0.2, 0.05], [3, 3, 1, 0.2, 0.05], [3, 3, 1, 0.2, 0.05], [4, 2, 0.5, 0.1, 0.05], [0.6, 2, 3, 1.5, 0.3],
  [0.1, 0.8, 2.5, 3, 1], [0.5, 2, 3, 1, 0.2], [0.02, 0.1, 0.6, 2.5, 3.5], [3.5, 2.5, 1, 0.4, 0.2],
]
const HAIR_BIAS = [
  [6, 2, 0.4, 0.05, 0.05, 0.3, 1], [6, 2, 0.4, 0.1, 0.05, 0.3, 1], [6, 2, 0.4, 0.1, 0.05, 0.3, 1], [0.8, 2, 2, 3, 1, 0.4, 0.2],
  [3, 4, 2, 0.3, 0.3, 0.3, 0.3], [5, 3, 0.6, 0.05, 0.1, 0.3, 0.5], [5, 3, 0.8, 0.1, 0.1, 0.3, 0.3], [7, 2, 0.3, 0.05, 0.05, 0.3, 0.5],
  [1, 2.5, 2.5, 2.5, 1.5, 0.4, 0.2],
]
/** Outfit per department (指揮, 工程, 生醫, 地質, 維安, 後勤); '' is the plain undersuit. */
const DEPT_OUTFIT = ['cmd', 'eng', 'med', 'geo', 'cmd', 'log']

/** The layers available for a sex, by kind (names without the p_{s}_{kind}_ prefix). */
export function partOptions(sex: Sex): { shape: string[]; build: string[]; hair: string[]; eyes: string[]; outfit: string[]; acc: string[]; marks: string[]; beard: string[]; lines: boolean } {
  const names = (kind: string) => Object.keys(META).filter((k) => k.startsWith(`p_${sex}_${kind}_`)).map((k) => k.slice(`p_${sex}_${kind}_`.length))
  return {
    shape: names('shape'),
    build: names('build'),
    hair: names('hair'),
    eyes: [...new Set(names('eyes').map((n) => n.replace(/_(open|blink)$/, '')))],
    outfit: names('outfit'),
    acc: names('acc'),
    marks: names('face').filter((n) => n !== 'lines'),
    beard: names('beard'),
    lines: !!META[`p_${sex}_face_lines`],
  }
}

function weighted(h: number, w: number[]): number {
  const total = w.reduce((a, b) => a + b, 0)
  let r = (h % 10007) / 10007 * total
  for (let i = 0; i < w.length; i++) if ((r -= w[i]) < 0) return i
  return w.length - 1
}

export type LookLocks = Partial<PartsLook> & { culture?: number; dept?: number }

/** Roll a face for a seed; anything in locks is kept. */
export function rollLook(seed: string, culture: number, dept: number, locks: Partial<PartsLook> = {}): PartsLook {
  const h = (k: string) => hashSeed(`${seed}:${k}`)
  const sex: Sex = locks.sex ?? (h('sex') % 2 ? 'm' : 'f')
  const o = partOptions(sex)
  const pick = (k: string, list: string[]) => list[h(k) % list.length]
  // a pinned part drawn for the other sex does not exist here: roll it instead
  const fit = (v: string | undefined, list: string[]) => (v === '' || (v !== undefined && list.includes(v)) ? v : undefined)
  locks = { ...locks, hair: fit(locks.hair, sex === 'm' ? [...o.hair, ''] : o.hair), eyes: fit(locks.eyes, o.eyes), outfit: fit(locks.outfit, o.outfit), acc: fit(locks.acc, o.acc), mark: fit(locks.mark, o.marks), beard: fit(locks.beard, o.beard), shape: fit(locks.shape, o.shape), build: fit(locks.build, o.build) }
  const lines = locks.lines ?? h('lines') % 100 < 22
  const grey = lines && h('grey') % 100 < 45
  const outfit = DEPT_OUTFIT[dept] ?? ''
  const hairList = sex === 'm' ? [...o.hair, ...(h('bald') % 100 < 6 ? [''] : [])] : o.hair
  return {
    sex,
    shape: locks.shape ?? pick('shape', ['', ...o.shape]),
    // most men get the broad build; the slim master stays for some
    build: locks.build ?? (o.build.length && h('build') % 100 < 70 ? o.build[0] : ''),
    hair: locks.hair ?? pick('hair', hairList),
    hairColor: locks.hairColor ?? (grey ? 5 : weighted(h('hc'), HAIR_BIAS[culture] ?? HAIR_BIAS[0])),
    eyes: locks.eyes ?? pick('eyes', ['', ...o.eyes]),
    lines,
    mark: locks.mark ?? (o.marks.length && h('mark') % 100 < 16 ? pick('markw', o.marks) : ''),
    beard: locks.beard ?? (o.beard.length && h('beard') % 100 < 30 ? pick('beardw', o.beard) : ''),
    outfit: locks.outfit ?? (o.outfit.includes(outfit) ? outfit : ''),
    acc: locks.acc ?? (h('acc') % 100 < 35 ? pick('accw', o.acc) : ''),
    skin: locks.skin ?? weighted(h('skin'), SKIN_BIAS[culture] ?? SKIN_BIAS[0]),
  }
}

export interface PartsCharacter extends CharacterProfile { look: PartsLook; cultureIndex: number; deptIndex: number }

/** Department picks skip 維安: the colony has no security roles. */
const DEPT_W = [1, 2.2, 1.3, 1.5, 0, 2]

/** A full character: name, role and department from the seed, face from the part layers. */
export function partsCharacter(seed: string, locks: LookLocks = {}): PartsCharacter {
  const sex: Sex = locks.sex ?? (hashSeed(`${seed}:sex`) % 2 ? 'm' : 'f')
  const dept = locks.dept ?? weighted(hashSeed(`${seed}:dept`), DEPT_W)
  const pl: Record<string, number> = { dept }
  if (locks.culture !== undefined) pl.culture = locks.culture
  const prof = generateCharacter(seed, sex === 'f' ? 'female' : 'male', pl)
  const culture = Math.max(0, CULTURES.findIndex((c) => c.name === prof.culture))
  const look = rollLook(seed, culture, dept, { ...locks, sex })
  return { ...prof, look, cultureIndex: culture, deptIndex: dept }
}

let uid = 0
const PX = 200 / 512

function layer(stem: string, attrs = ''): string {
  const m = META[stem]
  if (!m || !url(stem)) return ''
  const [x0, y0, x1, y1] = m.box
  return `<image href="${url(stem)}" x="${(x0 * PX).toFixed(2)}" y="${(y0 * PX).toFixed(2)}" width="${((x1 - x0) * PX).toFixed(2)}" height="${((y1 - y0) * PX).toFixed(2)}" preserveAspectRatio="none"${attrs}/>`
}

function backdrop(seed: string, deptColor: string): { s: string; accent: string } {
  const bg = BACKDROPS[hashSeed(`${seed}:bg`) % BACKDROPS.length]
  const a = bg.c2!
  let s = `<rect width="200" height="200" fill="${bg.c}"/><g opacity="0.07" stroke="${a}" stroke-width="0.6">`
  for (let i = 20; i < 200; i += 20) s += `<path d="M${i} 0V200M0 ${i}H200"/>`
  s += `</g><circle cx="100" cy="96" r="74" fill="none" stroke="${a}" stroke-width="1.2" opacity="0.16"/>`
  const k = 14
  for (const [x, y, sx, sy] of [[6, 6, 1, 1], [194, 6, -1, 1], [6, 194, 1, -1], [194, 194, -1, -1]]) {
    s += `<path d="M${x} ${y + sy * k}V${y}H${x + sx * k}" fill="none" stroke="${deptColor}" stroke-width="2" stroke-linecap="square" opacity="0.8"/>`
  }
  return { s, accent: a }
}

const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255)

export interface PartsRenderOptions { size?: number; title?: string; className?: string }

export function renderPartsPortrait(who: Pick<PartsCharacter, 'seed' | 'deptColor' | 'kind' | 'look'>, opts: PartsRenderOptions = {}): string {
  const id = `pp${(++uid).toString(36)}`
  const L = who.look
  const s0 = `p_${L.sex}`
  const g = (name: string, inner: string) => `<g class="layer-${name}" data-layer="${name}">${inner}</g>`
  const bd = backdrop(who.seed, who.deptColor)
  let defs = ''
  // hair: grey art -> luminance -> two-stop gradient map
  const hc = HAIR_COLORS[L.hairColor] ?? HAIR_COLORS[0]
  const [lo, hi] = [hex(hc.lo), hex(hc.hi)]
  defs += `<filter id="${id}-hair" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="0.3 0.59 0.11 0 0 0.3 0.59 0.11 0 0 0.3 0.59 0.11 0 0 0 0 0 1 0"/><feComponentTransfer>`
    + ['R', 'G', 'B'].map((c, i) => `<feFunc${c} type="table" tableValues="${lo[i].toFixed(3)} ${hi[i].toFixed(3)}"/>`).join('') + '</feComponentTransfer></filter>'
  // face: master, age lines, eyes (open / closed) and mouth frames
  const eyeOpen = L.eyes ? layer(`${s0}_eyes_${L.eyes}_open`) : ''
  const eyeShut = L.eyes ? layer(`${s0}_eyes_${L.eyes}_blink`) : layer(`${s0}_master_blink`)
  const baseStem = L.shape && url(`${s0}_shape_${L.shape}`) ? `${s0}_shape_${L.shape}` : `${s0}_master_base`
  let face = `<image href="${url(baseStem)}" x="0" y="0" width="200" height="200"/>`
  const build = L.build && META[`${s0}_build_${L.build}`] ? L.build : ''
  if (L.lines) face += layer(`${s0}_face_lines`)
  if (L.mark) face += layer(`${s0}_face_${L.mark}`)
  face += `<g class="op-eyes"><g data-f="open">${eyeOpen}</g><g data-f="closed" display="none">${eyeShut}</g></g>`
  face += `<g class="op-mouth"><g data-f="0"></g>`
  for (const i of [1, 2, 3]) face += `<g data-f="${i}" display="none">${layer(`${s0}_master_talk${i}`)}</g>`
  face += '</g>'
  if (build) face += `<g data-fx-hide="helmet">${layer(`${s0}_build_${build}`)}</g>`   // the EVA suit covers the broad build
  let body = `<g id="${id}-face">${face}</g>`
  const k = (SKIN_TONES[L.skin] ?? SKIN_TONES[0]).k
  if (L.skin > 0) {
    defs += `<filter id="${id}-skin" color-interpolation-filters="sRGB"><feComponentTransfer>`
      + ['R', 'G', 'B'].map((c, i) => `<feFunc${c} type="linear" slope="${k[i]}"/>`).join('') + '</feComponentTransfer></filter>'
      + `<mask id="${id}-sm" maskUnits="userSpaceOnUse" x="0" y="0" width="200" height="200"><image href="${url(baseStem === `${s0}_master_base` ? `${s0}_skin` : `${baseStem}_skin`)}" x="0" y="0" width="200" height="200"/>`
      + (build ? `<image href="${url(`${s0}_build_${build}_skin`)}" x="0" y="0" width="200" height="200"/>` : '') + '</mask>'
    body += `<g mask="url(#${id}-sm)"><use href="#${id}-face" filter="url(#${id}-skin)"/></g>`
  }
  if (L.beard) body += layer(`${s0}_beard_${L.beard}`, ` filter="url(#${id}-hair)"`)
  if (L.outfit) body += `<g data-fx-hide="helmet">${layer(build ? `${s0}_outfitb_${L.outfit}` : `${s0}_outfit_${L.outfit}`)}</g>`
  let s = `<defs>${defs}</defs>` + g('bg', bd.s) + g('body', body)
  const hide = (name: string, inner: string) => `<g class="layer-${name}" data-layer="${name}" data-fx-hide="helmet">${inner}</g>`
  if (L.hair) s += hide('hair', layer(`${s0}_hair_${L.hair}`, ` filter="url(#${id}-hair)"`))
  if (L.acc) s += hide('acc', layer(`${s0}_acc_${L.acc}`))
  // painted EVA helmet + suit (hides hair, accessories, outfit and build), then the shared overlays without their vector helmet
  s += `<g class="layer-fx" data-layer="fx-helmet"><g data-fx="helmet" display="none">${layer(build && META[`${s0}_helmetb_suit`] ? `${s0}_helmetb_suit` : `${s0}_helmet_suit`)}</g></g>`
  s += g('fx', ZOOM + fxLayer(id, bd.accent, 100, 96, who.deptColor, false) + '</g>')
  const size = opts.size ? ` width="${opts.size}" height="${opts.size}"` : ''
  const title = opts.title ? `<title>${opts.title.replace(/[<&]/g, '')}</title>` : ''
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"${size} class="op-portrait op-parts${opts.className ? ' ' + opts.className : ''}" data-kind="${who.kind}">${title}${s}</svg>`
}
