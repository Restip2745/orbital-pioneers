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
import { EMOTES, GLYPH_FONT } from '../portrait/robot'
import meta from './art/parts.json'

const files = import.meta.glob('./art/*.webp', { eager: true, query: '?inline', import: 'default' }) as Record<string, string>
const url = (stem: string): string => files[`./art/${stem}.webp`]

interface PartMeta { sex: string; kind: string; region?: string; box: number[]; screen?: number[]; face?: number[]; top?: number; head?: boolean }
const META = meta as Record<string, PartMeta>

/** f / m humans, r robots. */
export type Sex = 'f' | 'm' | 'r'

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
  /** Robots: head shell, chassis armour ('' = the bare master's), paint, screen glow and kaomoji set. */
  shell: string
  chassis: string
  paint: number
  glow: number
  emote: number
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
/** Robot paint: the grey metal's bright plates take this colour, dark mechanics stay neutral. '' hex = bare metal. */
export const ROBOT_PAINTS: { name: string; c: string }[] = [
  { name: '原色金屬', c: '' }, { name: '安全橙', c: '#e8792b' }, { name: '醫療白', c: '#eef2f4' }, { name: '工業黃', c: '#e0ae28' },
  { name: '橄欖綠', c: '#7a8a4e' }, { name: '槍灰', c: '#66707c' }, { name: '深海藍', c: '#3a6ca6' }, { name: '警戒紅', c: '#c0483a' },
]
export const ROBOT_GLOWS: { name: string; c: string }[] = [
  { name: '琥珀', c: '#ffb347' }, { name: '青', c: '#5ff3ff' }, { name: '綠', c: '#6dff8a' }, { name: '淡藍', c: '#9fd4ff' },
  { name: '暖白', c: '#fff2c8' }, { name: '紫', c: '#c68bff' },
]
/** Paint weights per department (指揮, 工程, 生醫, 地質, 維安, 後勤). */
const PAINT_BIAS = [
  [1, 0.3, 1.5, 0.3, 0.3, 1, 3, 0.3], [1, 3, 0.3, 1.5, 0.5, 1.5, 0.5, 0.5], [0.5, 0.2, 4, 0.2, 0.3, 0.5, 1, 0.2],
  [1, 1.5, 0.2, 3, 1, 1, 0.3, 0.5], [0.5, 0.3, 1, 0.3, 0.5, 1.5, 1, 3], [1, 1, 0.3, 1, 3, 1, 0.5, 0.5],
]
/** Outfit per department (指揮, 工程, 生醫, 地質, 維安, 後勤); '' is the plain undersuit. */
const DEPT_OUTFIT = ['cmd', 'eng', 'med', 'geo', 'cmd', 'log']

/** The layers available for a sex, by kind (names without the p_{s}_{kind}_ prefix). */
export function partOptions(sex: Sex): { shape: string[]; build: string[]; hair: string[]; eyes: string[]; outfit: string[]; acc: string[]; marks: string[]; beard: string[]; lines: boolean; shell: string[]; chassis: string[] } {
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
    shell: names('shell'),
    chassis: names('chassis'),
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
  if (sex === 'r') {
    const fitR = (v: string | undefined, list: string[]) => (v === '' || (v !== undefined && list.includes(v)) ? v : undefined)
    const shell = fitR(locks.shell, o.shell), chassis = fitR(locks.chassis, o.chassis), acc = fitR(locks.acc, o.acc)
    return {
      sex, shape: '', build: '', hair: '', hairColor: 0, eyes: '', lines: false, mark: '', beard: '', outfit: '', skin: 0,
      shell: shell ?? pick('shell', ['', ...o.shell]),
      chassis: chassis ?? pick('chassis', ['', ...o.chassis]),
      acc: acc ?? (h('acc') % 100 < 45 ? pick('accw', o.acc) : ''),
      paint: locks.paint ?? weighted(h('paint'), PAINT_BIAS[dept] ?? PAINT_BIAS[0]),
      glow: locks.glow ?? h('glow') % ROBOT_GLOWS.length,
      emote: locks.emote ?? h('emote') % EMOTES.length,
    }
  }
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
    shell: '', chassis: '', paint: 0, glow: 0, emote: 0,
  }
}

export interface PartsCharacter extends CharacterProfile { look: PartsLook; cultureIndex: number; deptIndex: number }

/** Department picks skip 維安: the colony has no security roles. */
const DEPT_W = [1, 2.2, 1.3, 1.5, 0, 2]

/** A full character: name, role and department from the seed, face from the part layers. */
export function partsCharacter(seed: string, locks: LookLocks = {}): PartsCharacter {
  // about one in six of the crew is a robot
  const sex: Sex = locks.sex ?? (hashSeed(`${seed}:robot`) % 100 < 16 ? 'r' : hashSeed(`${seed}:sex`) % 2 ? 'm' : 'f')
  const dept = locks.dept ?? weighted(hashSeed(`${seed}:dept`), DEPT_W)
  const pl: Record<string, number> = { dept }
  if (locks.culture !== undefined && sex !== 'r') pl.culture = locks.culture
  const prof = generateCharacter(seed, sex === 'r' ? 'robot' : sex === 'f' ? 'female' : 'male', pl)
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
  if (L.sex === 'r') return renderRobot(id, who, opts)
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

/** Gradient map for robot paint: dark mechanics stay neutral grey, bright plates take the paint colour. */
function paintFilter(id: string, c: string): string {
  const p = hex(c)
  const t = (i: number) => [0, 0.17, 0.36, p[i] * 0.5, p[i] * 0.82, Math.min(1, p[i] * 1.02 + 0.12)].map((v) => v.toFixed(3)).join(' ')
  return `<filter id="${id}-paint" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="0.3 0.59 0.11 0 0 0.3 0.59 0.11 0 0 0.3 0.59 0.11 0 0 0 0 0 1 0"/><feComponentTransfer>`
    + ['R', 'G', 'B'].map((ch, i) => `<feFunc${ch} type="table" tableValues="${t(i)}"/>`).join('') + '</feComponentTransfer></filter>'
}

function renderRobot(id: string, who: Pick<PartsCharacter, 'seed' | 'deptColor' | 'kind' | 'look'>, opts: PartsRenderOptions): string {
  const L = who.look
  const g = (name: string, inner: string) => `<g class="layer-${name}" data-layer="${name}">${inner}</g>`
  const bd = backdrop(who.seed, who.deptColor)
  const paint = ROBOT_PAINTS[L.paint] ?? ROBOT_PAINTS[0]
  const glow = (ROBOT_GLOWS[L.glow] ?? ROBOT_GLOWS[0]).c
  const shellStem = L.shell && META[`p_r_shell_${L.shell}`] ? `p_r_shell_${L.shell}` : ''
  const head = META[shellStem || 'p_r_master_base']
  const master = META['p_r_master_base']
  let defs = paint.c ? paintFilter(id, paint.c) : ''
  let metal = `<image href="${url('p_r_master_base')}" x="0" y="0" width="200" height="200"/>`
  if (L.chassis) metal += layer(`p_r_chassis_${L.chassis}`)
  if (shellStem) metal += layer(shellStem)
  let s = g('bg', bd.s) + g('body', `<g${paint.c ? ` filter="url(#${id}-paint)"` : ''}>${metal}</g>`)
  // face: a kaomoji on the head's black screen; eyes blink and the mouth glyph changes while talking
  // glyphs go in the widest band of the head's screen (each shell's screen has its own shape), with a margin
  const [x0, y0, x1, y1] = (head?.screen ?? master?.screen ?? [181, 113, 330, 307]).map((v) => v * PX)
  const [fx0, fy0, fx1, fy1] = (head?.face ?? master?.face ?? [x0 / PX, y0 / PX, x1 / PX, y1 / PX]).map((v) => v * PX)
  const cx = (fx0 + fx1) / 2, cy = (fy0 + fy1) / 2, w = fx1 - fx0
  const k = Math.min(w / 4.9, (fy1 - fy0) / 1.25)
  const slot = (n: number) => cx + n * k * 0.82
  const esc = (ch: string) => ch.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  const glyph = (ch: string, x: number, size: number, dy = 0) => {
    const t = (extra: string) => `<text x="${x.toFixed(2)}" y="${(cy + size * 0.36 + dy).toFixed(2)}" text-anchor="middle" font-family="${GLYPH_FONT}" font-size="${size.toFixed(2)}" font-weight="700" ${extra}>${esc(ch)}</text>`
    return t(`fill="${glow}" stroke="${glow}" stroke-width="3" opacity="0.28"`) + t(`fill="${glow}"`)
  }
  const em = EMOTES[L.emote % EMOTES.length]
  defs += `<radialGradient id="${id}-scr" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="${glow}" stop-opacity="0.16"/><stop offset="1" stop-color="${glow}" stop-opacity="0"/></radialGradient>`
  let face = `<ellipse cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" rx="${(w * 0.48).toFixed(2)}" ry="${((y1 - y0) * 0.45).toFixed(2)}" fill="url(#${id}-scr)"/>`
  face += glyph(em.b[0], slot(-2.15), k * 1.05) + glyph(em.b[1], slot(2.15), k * 1.05)
  const eyes = (pair: [string, string]) => glyph(pair[0], slot(-1.1), k) + glyph(pair[1], slot(1.1), k)
  face += `<g class="op-eyes"><g data-f="open">${eyes(em.e)}</g><g data-f="closed" display="none">${eyes(em.shut)}</g></g>`
  face += `<g class="op-mouth">${em.m.map((m, i) => `<g data-f="${i}"${i ? ' display="none"' : ''}>${glyph(m, slot(0), i === 2 ? k * 1.1 : k, i ? k * 0.5 : 0)}</g>`).join('')}</g>`
  s += g('head', face)
  if (L.acc) {
    // head-mounted gear follows the top of the chosen head shell
    const a = META[`p_r_acc_${L.acc}`]
    const dy = a?.head && head?.top !== undefined && master?.top !== undefined ? (head.top - master.top) * PX : 0
    s += g('acc', `<g transform="translate(0 ${dy.toFixed(2)})">${layer(`p_r_acc_${L.acc}`)}</g>`)
  }
  // robots wear no EVA suit: the helmet effect has nothing to draw
  s += g('fx', ZOOM + fxLayer(id, bd.accent, 100, 96, who.deptColor, false) + '</g>')
  const size = opts.size ? ` width="${opts.size}" height="${opts.size}"` : ''
  const title = opts.title ? `<title>${opts.title.replace(/[<&]/g, '')}</title>` : ''
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"${size} class="op-portrait op-parts${opts.className ? ' ' + opts.className : ''}" data-kind="${who.kind}">${title}<defs>${defs}</defs>${s}</svg>`
}
