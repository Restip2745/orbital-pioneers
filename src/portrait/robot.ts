/** Hard-surface robot portrait painter (gradient metal, panel seams, lens optics), same 200 x 200 canvas as the humans. */
import { ZOOM } from './human'
import { fxLayer } from './fx'
import { DEPARTMENTS, ROBOT_MODELS, ROBOT_PARTS } from './parts'
import { INK, LINE, LINE_THIN, Pt, circle, ellipse, f, inked, mirrored, path, poly, rect, shade, stroke } from './svg'

const C = 100
const EY = 88
const VY = 120

function opt(key: string, i: number) {
  return ROBOT_PARTS.find((d) => d.key === key)!.options[i]
}

interface Shell { d: string; top: number; side: number; bottom: number; pts?: Pt[] }

const shellPoly = (pts: Pt[], top: number, side: number, bottom: number): Shell => ({ d: poly(pts), top, side, bottom, pts })

/**
 * Head shells. Faceted ones keep their corner list so the painter can cut a chamfer
 * (an inset face plate joined to the outer edge by bevel lines) like machined armour.
 */
const SHELLS: Shell[] = [
  shellPoly([[66, 42], [134, 42], [144, 52], [146, 96], [140, 124], [128, 140], [72, 140], [60, 124], [54, 96], [56, 52]], 42, 44, 140),
  { d: 'M58 128 L56 92 A44 50 0 0 1 144 92 L142 128 L130 141 L70 141Z', top: 44, side: 43, bottom: 141 },
  { d: 'M62 74 A38 36 0 0 1 138 74 L138 106 A38 36 0 0 1 62 106Z', top: 38, side: 38, bottom: 142 },
  shellPoly([[100, 36], [130, 46], [144, 62], [144, 118], [128, 136], [100, 145], [72, 136], [56, 118], [56, 62], [70, 46]], 36, 44, 145),
  shellPoly([[74, 40], [126, 40], [138, 52], [148, 112], [134, 140], [66, 140], [52, 112], [62, 52]], 40, 44, 140),
  { d: 'M52 90 A48 48 0 1 1 148 90 A48 48 0 1 1 52 90Z', top: 42, side: 48, bottom: 138 },
  // Space-suit helmet: a wide round dome sitting on a neck ring (see helmet()).
  { d: 'M52 116 C46 58 70 34 100 34 C130 34 154 58 148 116 L140 134 L60 134Z', top: 34, side: 49, bottom: 134 },
]

interface Ctx { p: Record<string, number>; uid: string; shell: Shell; col: string; glow: string; accent: string; bg: string }


/** Panel seams with a bevel highlight, rivets and a small hazard label: hard-surface detail. */
function seams(x: Ctx): string {
  const sh = x.shell
  const dark = shade(x.col, -0.55)
  const lite = shade(x.col, 0.45)
  const seam = (d: string) => path(d, stroke(dark, 0.9, { opacity: 0.8 })) + path(d, stroke(lite, 0.6, { opacity: 0.45, transform: 'translate(0.7 0.9)' }))
  const L = C - sh.side
  const R = C + sh.side
  let s = seam(`M${L} 68 H${C - 26} L${C - 22} 64 H${C + 22} L${C + 26} 68 H${R}`)
  s += seam(`M${L} 108 H${C - 30} L${C - 26} 112 H${C + 26} L${C + 30} 108 H${R}`)
  s += seam(`M${R - 12} 68 V108 M${L + 12} 68 V108`)
  for (const [rx, ry] of [[L + 6, 72], [L + 6, 104], [R - 6, 72], [R - 6, 104]]) s += circle(rx, ry, 1, { fill: dark }) + circle(rx - 0.3, ry - 0.3, 0.4, { fill: lite })
  s += rect(R - 11, 114, 7, 3.4, { fill: '#d8b23e', stroke: INK, 'stroke-width': 0.5 }) + path(`M${R - 9.5} 117.4 l2 -3.4 M${R - 6.5} 117.4 l2 -3.4`, stroke(INK, 0.7))
  s += rect(L + 5, 114, 12, 1.2, { fill: dark, opacity: 0.7 }) + rect(L + 5, 116.4, 8, 1.2, { fill: dark, opacity: 0.7 })
  return s
}

const f2 = (q: Pt) => `${q[0].toFixed(1)} ${q[1].toFixed(1)}`

/** Model-specific hardware on the shell, inside its clip (department decides the model). */
function kitUnder(x: Ctx): string {
  const sh = x.shell
  const L = C - sh.side, R = C + sh.side
  const dark = shade(x.col, -0.55)
  switch (x.p.dept ?? 0) {
    case 1: { // construction: hazard chevrons along the jaw and a bolted brow bar
      let s = `<clipPath id="${x.uid}-hzj"><rect x="${L}" y="${sh.bottom - 13}" width="${sh.side * 2}" height="7"/></clipPath><g clip-path="url(#${x.uid}-hzj)">`
      s += rect(L, sh.bottom - 13, sh.side * 2, 7, { fill: '#e0b43a' })
      for (let i = -2; i < 20; i++) s += path(`M${L + i * 7} ${sh.bottom - 6} l7 -7 h3.5 l-7 7Z`, { fill: '#1d1a24' })
      s += '</g>' + path(`M${L} ${sh.bottom - 13} H${R} M${L} ${sh.bottom - 6} H${R}`, stroke(INK, 0.8))
      s += rect(L + 8, EY - 22, sh.side * 2 - 16, 5, { fill: dark, opacity: 0.8 })
      for (const bx of [L + 12, C, R - 12]) s += circle(bx, EY - 19.5, 1.2, { fill: shade(x.col, 0.4) })
      return s
    }
    case 2: { // medical: clean white panel with a cross, soft status ring
      return rect(R - 22, sh.top + 26, 14, 14, { fill: '#f2f5f8', stroke: dark, 'stroke-width': 0.7, rx: 2 })
        + path(`M${R - 15} ${sh.top + 28.5} v9 M${R - 19.5} ${sh.top + 33} h9`, stroke('#ff5f5f', 2.4))
    }
    case 3: { // mining: vertical intake slots on both cheeks
      let s = ''
      for (const sd of [-1, 1]) for (let i = 0; i < 4; i++) {
        const xx = C + sd * (sh.side - 9) - sd * i * 3.4
        s += path(`M${xx} ${sh.bottom - 30} V${sh.bottom - 16}`, stroke('#14181d', 1.8)) + path(`M${xx + 0.9} ${sh.bottom - 30} V${sh.bottom - 16}`, stroke(shade(x.col, 0.4), 0.5, { opacity: 0.6 }))
      }
      return s
    }
    case 5: { // hauler: impact bumpers on the jaw corners
      let s = ''
      for (const sd of [-1, 1]) s += path(poly([[C + sd * (sh.side + 2), sh.bottom - 24], [C + sd * (sh.side - 12), sh.bottom - 24], [C + sd * (sh.side - 22), sh.bottom + 2], [C + sd * (sh.side + 2), sh.bottom + 2]]), { fill: '#2a2f36', stroke: INK, 'stroke-width': 0.8 })
        + path(`M${C + sd * (sh.side - 4)} ${sh.bottom - 20} l${-sd * 6} 16`, stroke('#e0b43a', 2))
      return s
    }
    default: return ''
  }
}

/** Model hardware drawn over the sensors: visors, lamps, comm dishes. */
function kitOver(x: Ctx): string {
  const sh = x.shell
  const R = C + sh.side
  switch (x.p.dept ?? 0) {
    case 0: { // comms: dish module on the far side of the head
      const cx = R + 6, cy = sh.top + 22
      return rect(R - 2, cy - 2, 8, 12, { ...inked('#3a414a', LINE_THIN), rx: 1.5 })
        + path(`M${cx} ${cy - 12} Q${cx + 10} ${cy - 4} ${cx} ${cy + 6} Z`, inked('#c9d2dc', LINE_THIN)) + path(`M${cx + 1} ${cy - 3} L${cx + 7} ${cy - 3}`, stroke(INK, 1)) + circle(cx + 7, cy - 3, 1.2, { fill: x.glow })
    }
    case 3: { // mining: headlamp on the brow
      return rect(C - 9, sh.top - 6, 18, 9, { ...inked('#2b3037', LINE_THIN), rx: 2 }) + ellipse(C, sh.top - 1.5, 6, 3, { fill: '#fff4c2' }) + ellipse(C, sh.top - 1.5, 10, 5, { fill: '#fff4c2', opacity: 0.18 })
    }
    case 4: { // patrol: red / blue light bar on the crown
      return rect(C - 16, sh.top - 5, 32, 7, { ...inked('#2b3037', LINE_THIN), rx: 2 }) + rect(C - 14, sh.top - 3.5, 13, 4, { fill: '#ff4f4f', rx: 1 }) + rect(C + 1, sh.top - 3.5, 13, 4, { fill: '#4f9bff', rx: 1 })
    }
    case 5: { // hauler: three load-status lights on the crown
      let s = ''
      for (let i = -1; i <= 1; i++) s += rect(C + i * 9 - 3, sh.top + 4, 6, 3, { fill: i === 1 ? '#ffb347' : '#59ff9b', stroke: INK, 'stroke-width': 0.6, rx: 1 })
      return s
    }
    default: return ''
  }
}

function backdrop(x: Ctx): string {
  const a = x.accent
  let s = rect(0, 0, 200, 200, { fill: x.bg })
  s += `<g opacity="0.07" stroke="${a}" stroke-width="0.6">`
  for (let i = 20; i < 200; i += 20) s += `<path d="M${i} 0V200M0 ${i}H200"/>`
  s += '</g>'
  s += circle(C, 92, 74, stroke(a, 1.2, { opacity: 0.16 }))
  s += circle(C, 92, 86, stroke(a, 0.6, { opacity: 0.12, 'stroke-dasharray': '2 5' }))
  const k = 14
  const br = (x0: number, y0: number, sx: number, sy: number) => path(`M${x0} ${y0 + sy * k}V${y0}H${x0 + sx * k}`, stroke(a, 2, { opacity: 0.7, 'stroke-linecap': 'square' }))
  return s + br(6, 6, 1, 1) + br(194, 6, -1, 1) + br(6, 194, 1, -1) + br(194, 194, -1, -1)
}

function bodyAndNeck(x: Ctx): string {
  const col = x.col
  const dark = '#2a3038'
  let s = ''
  s += rect(C - 15, 128, 30, 40, inked(dark))
  for (let y = 134; y < 166; y += 5) s += path(`M${C - 15} ${y} H${C + 15}`, stroke('#4b545e', 1.4))
  s += rect(C - 24, 130, 6, 32, inked('#8e99a5', LINE_THIN)) + rect(C + 18, 130, 6, 32, inked('#8e99a5', LINE_THIN))
  const sh = 'M4 201 C8 180 30 166 66 161 L134 161 C170 166 192 180 196 201Z'
  switch (x.p.body) {
    case 0:
      s += path(sh, inked(shade(col, -0.1)))
      for (const sd of [1, -1]) {
        s += path(`M${C + sd * 36} 162 C${C + sd * 66} 160 ${C + sd * 88} 172 ${C + sd * 92} 194 L${C + sd * 60} 194 Q${C + sd * 52} 176 ${C + sd * 36} 170Z`, inked(col))
        s += circle(C + sd * 72, 184, 2, { fill: INK })
      }
      s += rect(C - 20, 170, 40, 30, { ...inked('#2f363e'), rx: 4 })
      s += rect(C - 14, 176, 10, 4, { fill: x.glow }) + rect(C - 14, 184, 18, 2.5, { fill: '#5a646f' }) + rect(C - 14, 190, 14, 2.5, { fill: '#5a646f' })
      break
    case 1:
      s += path(sh, inked('#262c33'))
      for (const sd of [1, -1]) {
        s += path(`M${C + sd * 20} 168 L${C + sd * 70} 172 L${C + sd * 84} 200`, stroke(INK, 7)) + path(`M${C + sd * 20} 168 L${C + sd * 70} 172 L${C + sd * 84} 200`, stroke(shade(col, -0.05), 4.5))
        s += circle(C + sd * 70, 172, 5, inked('#8e99a5', LINE_THIN))
        s += path(`M${C + sd * 10} 170 Q${C + sd * 30} 186 ${C + sd * 24} 200`, stroke('#c25a3a', 3)) + path(`M${C + sd * 4} 170 Q${C + sd * 18} 188 ${C + sd * 12} 200`, stroke('#3d7bb0', 3))
      }
      s += circle(C, 186, 8, inked('#3a414a')) + circle(C, 186, 4, { fill: x.glow })
      break
    default:
      s += path(sh, inked('#353c44'))
      for (const sd of [1, -1]) {
        s += path(`M${C + sd * 30} 162 L${C + sd * 72} 166 L${C + sd * 80} 184 L${C + sd * 34} 180Z`, inked(col))
        s += path(`M${C + sd * 40} 166 L${C + sd * 36} 200`, stroke(INK, 6)) + path(`M${C + sd * 40} 166 L${C + sd * 36} 200`, stroke('#d9a53a', 4))
      }
      s += rect(C - 26, 184, 52, 16, inked('#2b3138'))
      for (let i = 0; i < 6; i++) s += path(`M${C - 24 + i * 9} 200 l8 -16`, stroke('#dcb33b', 3.5))
      s += rect(C - 26, 184, 52, 16, stroke(INK, LINE))
  }
  return s
}

function antenna(x: Ctx): string {
  const t = x.shell.top
  switch (x.p.antenna) {
    case 1: return path(`M${C + 22} ${t + 6} L${C + 34} ${t - 26}`, stroke(INK, 4)) + path(`M${C + 22} ${t + 6} L${C + 34} ${t - 26}`, stroke('#9aa5b0', 2)) + circle(C + 34, t - 28, 4.5, inked(x.glow, LINE_THIN))
    case 2: {
      let s = ''
      for (const sd of [1, -1]) {
        s += path(`M${C + sd * 16} ${t + 6} L${C + sd * 24} ${t - 16}`, stroke(INK, 4)) + path(`M${C + sd * 16} ${t + 6} L${C + sd * 24} ${t - 16}`, stroke('#9aa5b0', 2))
        s += circle(C + sd * 24, t - 18, 3.6, inked(shade(x.col, 0.1), LINE_THIN))
      }
      return s
    }
    case 4: return rect(C - 3, t - 10, 6, 14, inked('#7d8894', LINE_THIN)) + path(`M${C - 8} ${t - 10} A8 8 0 0 1 ${C + 8} ${t - 10}Z`, inked(x.glow, LINE_THIN)) + circle(C, t - 13, 12, { fill: x.glow, opacity: 0.18 })
    default: return ''
  }
}

function antennaFront(x: Ctx): string {
  const t = x.shell.top
  const sd = x.shell.side
  if (x.p.antenna === 3) {
    return path(`M${C + sd - 12} ${t + 10} L${C + sd - 4} ${t - 4}`, stroke(INK, 4)) + path(`M${C + sd - 12} ${t + 10} L${C + sd - 4} ${t - 4}`, stroke('#9aa5b0', 2))
      + path(`M${C + sd - 18} ${t - 10} Q${C + sd - 2} ${t + 6} ${C + sd + 12} ${t - 8} Q${C + sd + 2} ${t - 22} ${C + sd - 18} ${t - 10}Z`, inked('#cfd6de'))
      + circle(C + sd - 3, t - 8, 2, { fill: INK })
  }
  if (x.p.antenna === 5) {
    let s = ''
    for (const k of [1, -1]) s += path(poly([[C + k * (sd - 2), 60], [C + k * (sd + 14), 44], [C + k * (sd + 12), 62], [C + k * (sd - 2), 80]]), inked(shade(x.col, -0.15)))
    return s
  }
  return ''
}

/** One side module, drawn on the right-hand side of a frontal head. */
function ears(x: Ctx): string {
  const sd = x.shell.side
  let one = ''
  switch (x.p.ears) {
    case 1: one = rect(C + sd - 4, 78, 14, 30, { ...inked('#7d8894'), rx: 4 }) + circle(C + sd + 3, 93, 4, inked('#4a525c', LINE_THIN)); break
    case 2: {
      one = circle(C + sd + 3, 94, 13, inked('#4a525c'))
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2
        one += path(`M${C + sd + 3} 94 L${f(C + sd + 3 + Math.cos(a) * 10)} ${f(94 + Math.sin(a) * 10)}`, stroke('#9aa5b0', 2.2))
      }
      one += circle(C + sd + 3, 94, 3, inked('#cfd6de', 1))
      break
    }
    case 3: one = rect(C + sd - 4, 82, 16, 22, inked(shade(x.col, -0.2))) + rect(C + sd + 2, 86, 5, 3, { fill: x.glow }) + path(`M${C + sd} 96 h10 M${C + sd} 100 h10`, stroke(INK, 1)); break
    default: return ''
  }
  return one
}

// ------------------------------------------------------------ face display

/** Centre of the face display. */
const SY = 103

interface Screen { outer: string; inner: string; w: number; h: number; font: number; brackets: boolean }

/** Display panel shapes: bezel outline, glass outline, usable size and glyph size. */
function screenShape(kind: number): Screen {
  const rectPath = (x: number, y: number, w: number, h: number, r: number) =>
    `M${x + r} ${y} H${x + w - r} Q${x + w} ${y} ${x + w} ${y + r} V${y + h - r} Q${x + w} ${y + h} ${x + w - r} ${y + h} H${x + r} Q${x} ${y + h} ${x} ${y + h - r} V${y + r} Q${x} ${y} ${x + r} ${y}Z`
  const R = (w: number, h: number, r: number, pad = 5) => ({
    outer: rectPath(C - w / 2 - pad, SY - h / 2 - pad, w + pad * 2, h + pad * 2, r + pad * 0.6),
    inner: rectPath(C - w / 2, SY - h / 2, w, h, r),
  })
  const oct = (w: number, h: number, c: number) => {
    const P = (ww: number, hh: number, cc: number) => poly([[C - ww / 2 + cc, SY - hh / 2], [C + ww / 2 - cc, SY - hh / 2], [C + ww / 2, SY - hh / 2 + cc], [C + ww / 2, SY + hh / 2 - cc], [C + ww / 2 - cc, SY + hh / 2], [C - ww / 2 + cc, SY + hh / 2], [C - ww / 2, SY + hh / 2 - cc], [C - ww / 2, SY - hh / 2 + cc]])
    return { outer: P(w + 10, h + 10, c + 3), inner: P(w, h, c) }
  }
  switch (kind) {
    case 1: return { ...R(72, 24, 4), w: 72, h: 24, font: 13, brackets: true }
    case 2: return { ...oct(62, 42, 10), w: 62, h: 42, font: 15, brackets: true }
    case 3: return { outer: 'M' + (C - 29) + ' ' + SY + ' A29 29 0 1 1 ' + (C + 29) + ' ' + SY + ' A29 29 0 1 1 ' + (C - 29) + ' ' + SY + 'Z', inner: 'M' + (C - 23) + ' ' + SY + ' A23 23 0 1 1 ' + (C + 23) + ' ' + SY + ' A23 23 0 1 1 ' + (C - 23) + ' ' + SY + 'Z', w: 44, h: 40, font: 14, brackets: false }
    case 4: return {
      outer: `M${C - 42} ${SY - 20} Q${C} ${SY - 32} ${C + 42} ${SY - 20} L${C + 36} ${SY + 18} Q${C} ${SY + 26} ${C - 36} ${SY + 18}Z`,
      inner: `M${C - 35} ${SY - 15} Q${C} ${SY - 25} ${C + 35} ${SY - 15} L${C + 30} ${SY + 13} Q${C} ${SY + 20} ${C - 30} ${SY + 13}Z`,
      w: 64, h: 32, font: 15, brackets: true,
    }
    case 5: return {
      outer: `M${C - 37} ${SY - 25} H${C + 37} V${SY + 4} Q${C + 34} ${SY + 22} ${C} ${SY + 32} Q${C - 34} ${SY + 22} ${C - 37} ${SY + 4}Z`,
      inner: `M${C - 31} ${SY - 19} H${C + 31} V${SY + 3} Q${C + 28} ${SY + 17} ${C} ${SY + 25} Q${C - 28} ${SY + 17} ${C - 31} ${SY + 3}Z`,
      w: 60, h: 36, font: 15, brackets: true,
    }
    case 6: return {
      outer: `M${C - 38} ${SY - 27} Q${C} ${SY - 31} ${C + 38} ${SY - 27} Q${C + 43} ${SY} ${C + 38} ${SY + 27} Q${C} ${SY + 31} ${C - 38} ${SY + 27} Q${C - 43} ${SY} ${C - 38} ${SY - 27}Z`,
      inner: `M${C - 31} ${SY - 21} Q${C} ${SY - 24} ${C + 31} ${SY - 21} Q${C + 35} ${SY} ${C + 31} ${SY + 21} Q${C} ${SY + 24} ${C - 31} ${SY + 21} Q${C - 35} ${SY} ${C - 31} ${SY - 21}Z`,
      w: 62, h: 42, font: 16, brackets: true,
    }
    default: return { ...R(62, 40, 6), w: 62, h: 40, font: 16, brackets: true }
  }
}

/**
 * Kaomoji faces for the display: brackets, open eyes, closed eyes and the mouth for
 * each talk frame (0 = rest). Glyphs are placed in fixed slots so any font lines up.
 */
export const EMOTES: { b: [string, string]; e: [string, string]; shut: [string, string]; m: string[] }[] = [
  { b: ['(', ')'], e: ['^', '^'], shut: ['－', '－'], m: ['‿', 'o', 'O', '▽'] },
  { b: ['(', ')'], e: ['•', '•'], shut: ['－', '－'], m: ['_', 'o', '○', 'o'] },
  { b: ['(', ')'], e: ['≧', '≦'], shut: ['＞', '＜'], m: ['▽', 'o', 'O', '▽'] },
  { b: ['(', ')'], e: ['￣', '￣'], shut: ['－', '－'], m: ['ー', 'o', 'O', 'ー'] },
  { b: ['(', ')'], e: ['⊙', '⊙'], shut: ['－', '－'], m: ['_', 'o', 'O', 'o'] },
  { b: ['(', ')'], e: ['>', '<'], shut: ['－', '－'], m: ['_', 'o', '□', 'o'] },
  { b: ['(', ')'], e: ['◕', '◕'], shut: ['◡', '◡'], m: ['‿', 'o', 'O', '‿'] },
  { b: ['[', ']'], e: ['o', 'o'], shut: ['－', '－'], m: ['_', 'o', 'O', 'o'] },
  { b: ['(', ')'], e: ['♥', '♥'], shut: ['－', '－'], m: ['‿', 'o', 'O', '▽'] },
  { b: ['(', ')'], e: ['・', '・'], shut: ['－', '－'], m: ['へ', 'o', 'O', 'へ'] },
]

export const GLYPH_FONT = `'Noto Sans TC','Noto Sans JP','Segoe UI Symbol','Apple Symbols',sans-serif`

/** Glowing glyph: a soft bloom copy under a crisp one. */
function glyph(x: Ctx, ch: string, cx: number, size: number, dy = 0): string {
  const esc = ch.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  const t = (extra: string) => `<text x="${f(cx)}" y="${f(SY + size * 0.36 + dy)}" text-anchor="middle" font-family="${GLYPH_FONT}" font-size="${size}" font-weight="700" ${extra}>${esc}</text>`
  return t(`fill="${x.glow}" stroke="${x.glow}" stroke-width="3" opacity="0.28"`) + t(`fill="${shade(x.glow, 0.35)}"`)
}

/** The display: bezel, dark glass, scanlines and reflection. The face glyphs go on top. */
function screen(x: Ctx): { under: string; over: string; scr: Screen } {
  const helm = x.p.shell === 6
  const scr = helm ? { outer: VISOR_OUT, inner: VISOR_IN, w: 60, h: 46, font: 16, brackets: true } : screenShape(x.p.sensor)
  const clip = `${x.uid}-scr`
  let u = helm ? '' : path(scr.outer, { fill: shade(x.col, -0.45), stroke: INK, 'stroke-width': LINE, 'stroke-linejoin': 'round' })
  if (!helm) u += path(scr.outer, stroke(shade(x.col, -0.1), 1, { opacity: 0.6, transform: 'translate(0.6 0.8)', 'stroke-dasharray': '40 300' }))
  u += `<defs><radialGradient id="${x.uid}-glass" cx="0.5" cy="0.5" r="0.7"><stop offset="0" stop-color="${mixHex(x.glow, '#05090d', 0.82)}"/><stop offset="1" stop-color="#04070a"/></radialGradient></defs>`
  u += `<clipPath id="${clip}"><path d="${scr.inner}"/></clipPath>`
  u += path(scr.inner, { fill: `url(#${x.uid}-glass)`, stroke: '#0b0f14', 'stroke-width': 1.2 })
  let o = `<g clip-path="url(#${clip})">`
  for (let y = SY - 34; y < SY + 34; y += 2.2) o += path(`M${C - 50} ${f(y)} H${C + 50}`, stroke('#000000', 0.7, { opacity: 0.35 }))
  o += path(`M${C - scr.w / 2 - 4} ${SY - scr.h / 2 + 6} L${C - scr.w / 2 + 18} ${SY - scr.h / 2 - 4} L${C - scr.w / 2 + 30} ${SY - scr.h / 2 - 4} L${C - scr.w / 2 + 2} ${SY - scr.h / 2 + 12}Z`, { fill: '#ffffff', opacity: 0.12 })
  if (helm) {
    // curved sky reflections across the smoked visor glass
    o += path(`M70 92 Q72 68 100 65 Q118 65 128 72 Q112 69 100 70 Q78 72 74 94Z`, { fill: '#ffffff', opacity: 0.22 })
    o += path(`M76 100 Q78 80 96 75`, stroke('#ffffff', 1.6, { opacity: 0.35 }))
    o += path(`M104 124 Q122 122 128 108`, stroke('#ffffff', 1.2, { opacity: 0.18 }))
  }
  o += '</g>'
  if (helm) o += path(scr.inner, stroke(INK, 1.4))
  // bezel screws for the boxy screens
  if (!helm && x.p.sensor !== 3 && x.p.sensor !== 6) for (const sd of [-1, 1]) o += circle(C + sd * (scr.w / 2 + 2.2), SY - scr.h / 2 - 1, 0.9, { fill: shade(x.col, 0.3) }) + circle(C + sd * (scr.w / 2 + 2.2), SY + scr.h / 2 + 1, 0.9, { fill: shade(x.col, 0.3) })
  return { under: u, over: o, scr }
}

function mixHex(a: string, b: string, t: number): string {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
  const A = p(a), B = p(b)
  return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('')
}

/** Kaomoji parts for the eye (blink) and mouth (talk) animation groups. */
function emoteFrames(x: Ctx, scr: Screen): { brackets: string; open: string; closed: string; mouth: string[] } {
  const em = EMOTES[x.p.voice % EMOTES.length]
  const k = scr.font
  const sx = Math.min(1, scr.w / 64)
  const slot = (n: number) => C + n * k * 0.82 * sx
  const br = scr.brackets ? glyph(x, em.b[0], slot(-2.15), k * 1.05) + glyph(x, em.b[1], slot(2.15), k * 1.05) : ''
  const eyes = (pair: [string, string]) => glyph(x, pair[0], slot(-1.1), k) + glyph(x, pair[1], slot(1.1), k)
  return { brackets: br, open: eyes(em.e), closed: eyes(em.shut), mouth: em.m.map((m, i) => glyph(x, m, slot(0), i === 2 ? k * 1.1 : k, i ? 0.5 : 0)) }
}

function panel(x: Ctx): string {
  const sh = x.shell
  const top = sh.top
  switch (x.p.panel) {
    case 1: {
      let s = ''
      for (const [dx, y] of [[sh.side - 8, top + 12], [sh.side - 8, sh.bottom - 12]] as Pt[]) {
        s += circle(C + dx, y, 2.4, inked('#9aa5b0', 1)) + circle(C - dx, y, 2.4, inked('#9aa5b0', 1))
      }
      return s
    }
    case 2: {
      const clip = `${x.uid}-hz`
      let s = `<clipPath id="${clip}">${rect(C - 26, top + 8, 52, 9)}</clipPath>` + rect(C - 26, top + 8, 52, 9, { fill: '#e0b43a' })
      s += `<g clip-path="url(#${clip})">`
      for (let i = -2; i < 10; i++) s += path(`M${C - 26 + i * 8} ${top + 17} l9 -9 h4 l-9 9z`, { fill: INK })
      return s + '</g>' + rect(C - 26, top + 8, 52, 9, stroke(INK, LINE_THIN))
    }
    case 3: {
      const label = `${ROBOT_MODELS[x.p.dept][0]}-${opt('serial', x.p.serial).name}`
      return rect(C - 20, top + 7, 40, 12, { fill: shade(x.col, -0.35), rx: 2 })
        + `<text x="${C}" y="${top + 16.5}" text-anchor="middle" font-family="'JetBrains Mono',Consolas,monospace" font-weight="700" font-size="10" fill="${shade(x.col, 0.6)}" letter-spacing="1">${label}</text>`
    }
    case 4: {
      let one = ''
      for (let i = 0; i < 4; i++) one += path(`M${C + 22} ${VY - 6 + i * 5} l12 -3`, stroke(INK, 2.2))
      return one + mirrored(one)
    }
    default: return ''
  }
}

function wear(x: Ctx): string {
  const r = (n: number) => ((x.p.serial * 9301 + n * 49297) % 233280) / 233280
  switch (x.p.wear) {
    case 1: {
      let s = ''
      for (let i = 0; i < 6; i++) {
        const sx = 64 + r(i) * 70
        const sy = 50 + r(i + 10) * 80
        s += path(`M${f(sx)} ${f(sy)} l${f(4 + r(i + 20) * 8)} ${f(-2 + r(i + 30) * 6)}`, stroke('#ffffff', 0.9, { opacity: 0.55 }))
      }
      return s
    }
    case 2: return ellipse(124, 128, 22, 10, { fill: '#1d1408', opacity: 0.3 }) + ellipse(76, 60, 10, 6, { fill: '#1d1408', opacity: 0.22 }) + ellipse(70, 134, 12, 6, { fill: '#1d1408', opacity: 0.25 })
    case 3: {
      let s = ''
      for (let i = 0; i < 5; i++) s += ellipse(64 + r(i) * 72, 52 + r(i + 7) * 84, 3 + r(i + 3) * 4, 2 + r(i + 4) * 3, { fill: '#8a3f1c', opacity: 0.55 })
      return s
    }
    case 4: return path('M118 56 q6 4 12 0', stroke(INK, 1.4, { opacity: 0.6 })) + path('M118 58 q6 4 12 0', stroke('#ffffff', 1, { opacity: 0.4 }))
      + rect(64, 108, 26, 8, { fill: '#c9c2a8', stroke: INK, 'stroke-width': 1, transform: 'rotate(-28 77 112)', opacity: 0.95 })
    default: return ''
  }
}

// ------------------------------------------------------------ space helmet

/** Visor of the space helmet: metal rim (outer) and smoked glass (inner). */
const VISOR_OUT = `M59 80 Q61 56 100 54 Q139 56 141 80 L139 114 Q135 132 100 133 Q65 132 61 114Z`
const VISOR_IN = `M66 82 Q68 62 100 61 Q132 62 134 82 L132 112 Q129 126 100 127 Q71 126 68 112Z`

/**
 * The helmet shell: glossy dome with a department stripe over the crown, a visor rim with
 * hinge pivots, a suit valve and a comms port on the sides, and a bolted neck ring.
 */
function helmetShell(x: Ctx): string {
  const sh = x.shell
  const uid = x.uid
  const dept = DEPARTMENTS[x.p.dept ?? 0]
  const dark = shade(x.col, -0.5)
  const metal = '#c3cad2'
  let s = `<clipPath id="${uid}-shell"><path d="${sh.d}"/></clipPath>`
  s += `<defs><radialGradient id="${uid}-hg" cx="0.34" cy="0.26" r="0.85"><stop offset="0" stop-color="${shade(x.col, 0.4)}"/><stop offset="0.45" stop-color="${x.col}"/><stop offset="1" stop-color="${shade(x.col, -0.35)}"/></radialGradient>`
  s += `<linearGradient id="${uid}-hm" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#eef2f6"/><stop offset="0.5" stop-color="${metal}"/><stop offset="1" stop-color="#6f7a86"/></linearGradient></defs>`
  s += path(sh.d, { fill: `url(#${uid}-hg)` })
  s += `<g clip-path="url(#${uid}-shell)">`
  // cel shadow on the far (lower-right) side of the dome
  s += path(`M${C + 38} 34 Q${C + 52} 78 ${C + 34} 136 L${C + 60} 136 L${C + 60} 34Z`, { fill: shade(x.col, -0.22), opacity: 0.8 })
  // department stripe over the crown, with recessed seams either side
  s += path(`M${C - 11} 30 Q${C} 28 ${C + 11} 30 L${C + 8} 56 L${C - 8} 56Z`, { fill: dept.c })
  s += path(`M${C - 11} 30 L${C - 8} 56 M${C + 11} 30 L${C + 8} 56`, stroke(dark, 0.9, { opacity: 0.7 }))
  s += path(`M${C - 8} 34 L${C - 6.5} 52`, stroke('#ffffff', 1.2, { opacity: 0.35 }))
  // groove around the visor opening
  s += path(VISOR_OUT, stroke(dark, 1.2, { opacity: 0.55, transform: `translate(${C} 94) scale(1.08 1.07) translate(${-C} -94)` }))
  // specular highlight on the lit upper-left of the dome
  s += path(`M60 98 Q56 56 92 40 Q68 58 66 98Z`, { fill: '#ffffff', opacity: 0.42 })
  s += ellipse(80, 44, 5, 2.4, { fill: '#ffffff', opacity: 0.55, transform: 'rotate(-28 80 44)' })
  s += wear(x)
  s += '</g>'
  s += path(sh.d, stroke(INK, LINE + 0.4))
  // visor rim and hinge pivots
  s += path(VISOR_OUT, { fill: `url(#${uid}-hm)`, stroke: INK, 'stroke-width': LINE, 'stroke-linejoin': 'round' })
  s += path(`M62 100 L62 80 Q64 58 100 56`, stroke('#ffffff', 1.4, { opacity: 0.7 }))
  for (const [bx, by] of [[C - 30, 59], [C + 30, 59], [C - 37, 122], [C + 37, 122]] as Pt[]) s += circle(bx, by, 1.1, { fill: '#59636e' })
  for (const sd of [-1, 1]) {
    s += circle(C + sd * 42, 92, 5.2, inked('#9aa5b0', LINE_THIN)) + circle(C + sd * 42, 92, 2.4, { fill: '#5d6670', stroke: INK, 'stroke-width': 0.6 })
  }
  // suit valve (viewer's right) and comms port (left)
  const vx = C + 50, vy = 96
  s += rect(vx - 5, vy - 6, 6, 12, inked('#8e99a5', LINE_THIN))
  s += circle(vx + 3, vy, 9, inked('#b7c0c9')) + circle(vx + 3, vy, 6, { fill: '#6c7783', stroke: INK, 'stroke-width': 0.8 })
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2
    s += path(`M${f(vx + 3 + Math.cos(a) * 6)} ${f(vy + Math.sin(a) * 6)} L${f(vx + 3 + Math.cos(a) * 8.6)} ${f(vy + Math.sin(a) * 8.6)}`, stroke('#59636e', 0.8))
  }
  s += circle(vx + 3, vy, 2.6, { fill: x.accent, stroke: INK, 'stroke-width': 0.6 }) + path(`M${vx - 3} ${vy - 5} q4 -3 9 -1`, stroke('#ffffff', 1, { opacity: 0.7 }))
  const px = C - 52
  s += rect(px - 2, 92, 9, 20, { ...inked('#9aa5b0', LINE_THIN), rx: 1.5 })
  s += rect(px + 0.5, 95, 4, 2.4, { fill: x.glow }) + path(`M${px} 101 h5 M${px} 104 h5 M${px} 107 h5`, stroke(INK, 0.8))
  return s
}

/** Bolted neck ring the helmet locks onto: two bands, a latch and the serial stencil. */
function neckRing(x: Ctx): string {
  const uid = x.uid
  const serial = `${ROBOT_MODELS[x.p.dept ?? 0][0]}-${opt('serial', x.p.serial ?? 0).name}`
  let s = path(`M54 130 Q100 140 146 130 L147 144 Q100 155 53 144Z`, { fill: `url(#${uid}-hm)`, stroke: INK, 'stroke-width': LINE, 'stroke-linejoin': 'round' })
  s += path(`M56 133 Q100 143 144 133`, stroke('#ffffff', 1.2, { opacity: 0.65 }))
  s += path(`M53 144 Q100 155 147 144 L145 151 Q100 162 55 151Z`, inked('#5d6670', LINE_THIN))
  for (let i = -4; i <= 4; i++) {
    const bx = C + i * 10.5
    const by = 141.5 - Math.cos((i / 4.6) * Math.PI / 2) * 4.5 + 4
    if (i !== 0) s += circle(bx, by, 1.2, { fill: '#59636e' }) + circle(bx - 0.3, by - 0.3, 0.45, { fill: '#ffffff', opacity: 0.8 })
  }
  s += rect(C - 7, 139, 14, 9, { ...inked('#3a414a', LINE_THIN), rx: 1.5 }) + rect(C - 4, 142, 8, 2.6, { fill: x.glow })
  s += `<text x="${C + 26}" y="${f(148.5)}" text-anchor="middle" font-family="'JetBrains Mono',Consolas,monospace" font-weight="700" font-size="5.5" fill="#3a414a" opacity="0.8">${serial}</text>`
  return s
}

/** How the three-quarter view squeezes and shifts the front of the head. */
const FRONT_K = 0.84
const FRONT_DX = 8
/** How far the side of the shell shows behind the front, in px. */
const SIDE_D = 13

export function paintRobot(p: Record<string, number>, uid: string, threeQuarter = false): string {
  const bg = opt('bg', p.bg)
  const x: Ctx = { p, uid, shell: SHELLS[p.shell], col: opt('shellColor', p.shellColor).c!, glow: opt('glow', p.glow).c!, accent: bg.c2!, bg: bg.c! }
  const sh = x.shell
  // Three-quarter view: the front of the head is squeezed and pushed toward the viewer's
  // right, and the left side of the shell shows as a darker plane.
  const FK = threeQuarter ? FRONT_K : 1
  const FD = threeQuarter ? FRONT_DX : 0
  const front = (inner: string) => threeQuarter ? `<g transform="translate(${C + FD} 0) scale(${FK} 1) translate(${-C} 0)">${inner}</g>` : inner
  const frontLeft = C + FD - FK * sh.side
  const layer = (name: string, inner: string) => `<g class="layer-${name}" data-layer="${name}">${inner}</g>`
  const dept = DEPARTMENTS[p.dept ?? 0]
  const serial = opt('serial', p.serial ?? 0).name
  let s = layer('bg', backdrop(x)) + ZOOM
  s += layer('hair-back', front(antenna(x)))
  s += layer('body', `<g transform="translate(3 0)">${bodyAndNeck(x)}</g>`)
  let hd = ''
  // The shell extruded toward the back-left: copies stepped left, the last one inked.
  if (threeQuarter && p.shell !== 5) {
    const sideC = shade(x.col, -0.4)
    hd += `<g transform="translate(${-SIDE_D} 0)">${front(path(sh.d, inked(sideC, LINE + 0.4)))}</g>`
    for (const k of [0.75, 0.5, 0.25]) hd += `<g transform="translate(${-SIDE_D * k} 0)">${front(path(sh.d, { fill: sideC }))}</g>`
    // cooling grille on the side plane
    for (let i = 0; i < 4; i++) hd += path(`M${(frontLeft - SIDE_D * 0.85).toFixed(1)} ${EY + 8 + i * 4} l${(SIDE_D * 0.6).toFixed(1)} -1`, stroke(shade(x.col, -0.7), 1.3, { opacity: 0.8 }))
    hd += front(path(sh.d, stroke(shade(x.col, -0.6), 3, { transform: `translate(${-SIDE_D * 0.5 / FRONT_K} 0)`, opacity: 0.35 })))
  }
  const helm0 = p.shell === 6
  const earAt = p.shell === 5 ? frontLeft + 3 : frontLeft - SIDE_D * 0.45
  if (helm0) { /* helmet has its own side fittings */ } else if (p.ears && threeQuarter) hd += `<g transform="translate(${earAt} 0) scale(-0.8 1) translate(${-(C + sh.side + 2)} 0)">${ears(x)}</g>`
  else if (p.ears) hd += ears(x) + `<g transform="translate(${2 * C} 0) scale(-1 1)">${ears(x)}</g>`
  const helm = p.shell === 6
  let f = helm ? helmetShell(x) : `<clipPath id="${uid}-shell"><path d="${sh.d}"/></clipPath>`
  if (!helm) {
    f += `<defs><linearGradient id="${uid}-sg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${shade(x.col, 0.22)}"/><stop offset="0.5" stop-color="${x.col}"/><stop offset="1" stop-color="${shade(x.col, -0.22)}"/></linearGradient></defs>`
    f += path(sh.d, { fill: `url(#${uid}-sg)` })
    f += `<g clip-path="url(#${uid}-shell)">`
    // Chamfer: an inset face plate, with bevel edges back to the outer corners. Upper-left
    // bevels catch the key light, lower-right ones fall into shadow.
    if (p.shell !== 5) {
      const cy = (sh.top + sh.bottom) / 2 + 2
      const kx = 0.84, ky = 0.86
      const inset = (q: Pt): Pt => [C + (q[0] - C) * kx, cy + (q[1] - cy) * ky]
      if (sh.pts) {
        const n = sh.pts.length
        for (let i = 0; i < n; i++) {
          const a = sh.pts[i], b = sh.pts[(i + 1) % n]
          const nx = (a[1] + b[1]) / 2 - cy, ny = C - (a[0] + b[0]) / 2
          const lightness = (-nx * 0.7 - ny * 0.7) / Math.hypot(nx, ny)
          f += path(poly([a, b, inset(b), inset(a)]), { fill: shade(x.col, lightness * 0.28) })
        }
        for (const q of sh.pts) f += path(`M${f2(q)} L${f2(inset(q))}`, stroke(shade(x.col, -0.5), 0.7, { opacity: 0.7 }))
        f += path(poly(sh.pts.map(inset)), { fill: `url(#${uid}-sg)`, stroke: shade(x.col, -0.55), 'stroke-width': 0.9 })
      } else {
        f += path(sh.d, { fill: `url(#${uid}-sg)`, stroke: shade(x.col, -0.55), 'stroke-width': 0.9 / kx, transform: `translate(${C} ${cy}) scale(${kx} ${ky}) translate(${-C} ${-cy})` })
        f += path(sh.d, stroke(shade(x.col, 0.35), 1.2 / kx, { opacity: 0.5, transform: `translate(${C - 0.8} ${cy - 0.8}) scale(${kx} ${ky}) translate(${-C} ${-cy})`, 'stroke-dasharray': '60 400' }))
      }
    }
    f += path(`M${C + sh.side - 14} ${sh.top - 10} Q${C + sh.side - 22} ${EY + 10} ${C + 16} ${sh.bottom + 4} L${C + 80} ${sh.bottom + 10} L${C + 80} ${sh.top - 10}Z`, { fill: shade(x.col, -0.2) })
    f += path(`M${C - sh.side + 8} ${sh.top + 30} Q${C - sh.side + 10} ${sh.top + 8} ${C - 12} ${sh.top + 6}`, stroke('#ffffff', 3, { opacity: 0.4 }))
    if (p.shell === 5) f += path(`M52 96 Q100 108 148 96`, stroke(INK, 1.4, { opacity: 0.7 })) + path(`M60 50 Q48 90 62 130 L40 130 L40 50Z`, { fill: shade(x.col, -0.3) })
    if (p.shell === 6) f += path(`M56 72 Q100 60 144 72 L144 80 Q100 68 56 80Z`, { fill: shade(x.col, -0.25) })
    f += seams(x)
    // department colour band across the brow and a stencilled tactical number on the cheek
    f += path(`M${C - sh.side - 4} ${sh.top + 15} L${C + sh.side + 4} ${sh.top + 11} L${C + sh.side + 4} ${sh.top + 17} L${C - sh.side - 4} ${sh.top + 21}Z`, { fill: dept.c, opacity: 0.85 })
    f += path(`M${C - sh.side - 4} ${sh.top + 21.6} L${C + sh.side + 4} ${sh.top + 17.6}`, stroke(INK, 0.8, { opacity: 0.5 }))
    f += `<text x="${C + sh.side - 15}" y="${VY + 2}" text-anchor="middle" font-family="Impact,'Arial Narrow',sans-serif" font-size="12" font-weight="700" letter-spacing="0.5" fill="${shade(x.col, -0.55)}" opacity="0.75" transform="rotate(-4 ${C + sh.side - 15} ${VY})">${serial}</text>`
    f += kitUnder(x)
    f += wear(x)
    f += '</g>'
    f += path(sh.d, stroke(INK, LINE + 0.4))
  }
  f += antennaFront(x)
  if (!helm || x.p.panel === 1) f += panel(x)
  // Face = a display panel showing a kaomoji; eyes blink and the mouth glyph changes as it talks.
  const sc = screen(x)
  const em = emoteFrames(x, sc.scr)
  f += sc.under + em.brackets
  f += `<g class="op-eyes"><g data-f="open">${em.open}</g><g data-f="closed" display="none">${em.closed}</g></g>`
  f += `<g class="op-mouth">${em.mouth.map((m, i) => `<g data-f="${i}"${i ? ' display="none"' : ''}>${m}</g>`).join('')}</g>`
  f += sc.over
  f += kitOver(x)
  if (helm) f += neckRing(x)
  hd += front(f)
  s += layer('head', hd)
  s += layer('hair-front', '')
  s += layer('gear', '')
  s += layer('fx', fxLayer(uid, x.accent, C + 4, EY + 4, DEPARTMENTS[p.dept ?? 0].c, !helm))
  return s + '</g>'
}
