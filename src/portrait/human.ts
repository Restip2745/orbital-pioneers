/** Anime-style (cel-shaded, clean line art) human portrait painter. Draws on a 200 x 200 canvas, face centred on x = 100. */
import { HUMAN_PARTS } from './parts'
import { INK, LINE, LINE_THIN, Pt, XMap, circle, ellipse, f, flipX, inked, mix, mx, path, poly, rect, shade, smoothClosed, smoothOpen, stroke, turnMap, warpPath, warpSvg } from './svg'

/** How far heads are turned toward the viewer's right (radians): a three-quarter view. */
export const YAW = 0.42

const C = 100
const EYE_Y = 104
const EYE_DX = 15
const MOUTH_Y = 126

interface FaceGeo { tw: number; cw: number; jw: number; chw: number; cy: number }

const FACES: FaceGeo[] = [
  { tw: 32, cw: 34, jw: 23, chw: 6, cy: 137 },
  { tw: 34, cw: 36, jw: 27, chw: 9, cy: 135 },
  { tw: 33, cw: 35, jw: 28, chw: 11, cy: 137 },
  { tw: 30, cw: 32, jw: 22, chw: 6, cy: 142 },
  { tw: 35, cw: 34, jw: 19, chw: 4, cy: 136 },
  { tw: 30, cw: 36, jw: 25, chw: 5, cy: 139 },
]

interface Ctx {
  p: Record<string, number>
  female: boolean
  uid: string
  g: FaceGeo
  skin: string
  skinShadow: string
  line: string
  hair: string
  accent: string
  bg: string
  suit: string
  /** Outer half-width / half-height of the hair cap around the skull. */
  hrx: number
  /** Line colour for hair outlines and strands. */
  hl: string
  /** Line colour for skin outlines. */
  sl: string
  /** Frontal x -> three-quarter-view x for points on the face. */
  W: XMap
}

function opt(key: string, i: number) {
  return HUMAN_PARTS.find((d) => d.key === key)!.options[i]
}

function headPoints(g: FaceGeo): Pt[] {
  const right: Pt[] = [
    [C + g.tw * 0.74, 41], [C + g.tw + 3, 60], [C + g.cw, 92], [C + g.cw - 2, 107],
    [C + g.jw, 121], [C + g.chw, g.cy - 3],
  ]
  return [[C, 38], ...right, [C, g.cy], ...mx(right).reverse()]
}

// ------------------------------------------------------------ background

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
  s += br(6, 6, 1, 1) + br(194, 6, -1, 1) + br(6, 194, 1, -1) + br(194, 194, -1, -1)
  return s
}

// ------------------------------------------------------------ hair

interface CapOpts { rxA?: number; ryA?: number; cy?: number; side?: Pt[]; leftSide?: Pt[]; hairline: Pt[] }

/** A hair cap: arc over the skull, sides down, then the hairline back across (right to left). */
function cap(x: Ctx, o: CapOpts): string {
  const rx = x.hrx + (o.rxA ?? 0)
  const ry = 52 + (o.ryA ?? 0)
  const cy = o.cy ?? 86
  const arc: Pt[] = []
  for (let i = 0; i <= 12; i++) {
    const a = Math.PI + (Math.PI * i) / 12
    // Superellipse: squarer shoulders than an ellipse, so the cap covers the skull's corners.
    const sp = (v: number) => Math.sign(v) * Math.abs(v) ** (2 / 2.6)
    arc.push([C + rx * sp(Math.cos(a)), cy + ry * sp(Math.sin(a))])
  }
  const side = o.side ?? []
  const left = o.leftSide ?? mx(side).reverse()
  return smoothClosed([...arc, ...side, ...o.hairline, ...left])
}

function sym(right: Pt[], mid: Pt[] = []): Pt[] {
  return [...right, ...mid, ...mx(right).reverse()]
}

function hairInk(x: Ctx, w = LINE): Record<string, string | number> {
  return { fill: x.hair, stroke: x.hl, 'stroke-width': w, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }
}

interface Tip { x: number; y: number; bend?: number }

/**
 * A fringe of pointed locks hanging from baseY. Each lock is an open sub-path, so the
 * fill closes it but the ink only runs down the two sides: the overlaps read as strands.
 */
function fringe(xL: number, xR: number, baseY: number, tips: Tip[], overlap = 3.5): string {
  const w = (xR - xL) / tips.length
  let d = ''
  tips.forEach((t, i) => {
    const x0 = xL + i * w - overlap
    const x1 = xL + (i + 1) * w + overlap
    const b = t.bend ?? 0
    // Sides run straight down, then sweep in to a sharp point: a clump of hair.
    const h = t.y - baseY
    d += `M${f(x0)} ${f(baseY)} C${f(x0 + b)} ${f(baseY + h * 0.55)} ${f(t.x - (t.x - x0) * 0.4)} ${f(t.y - h * 0.28)} ${f(t.x)} ${f(t.y)} `
      + `C${f(t.x + (x1 - t.x) * 0.4)} ${f(t.y - h * 0.28)} ${f(x1 + b)} ${f(baseY + h * 0.55)} ${f(x1)} ${f(baseY)} `
  })
  return d
}

/** Evenly spaced tips; ys gives each tip's height, lean pushes tips sideways. */
function tips(xL: number, xR: number, ys: number[], lean = 0, bend = 0): Tip[] {
  const w = (xR - xL) / ys.length
  return ys.map((y, i) => ({ x: xL + (i + 0.5) * w + lean, y, bend }))
}

/** A lock hanging down the side of the face (sd = 1 right, -1 left). */
function sideLock(sd: number, top: number, tipY: number, inner: number, outer: number, bend = 0): string {
  const xi = C + sd * inner
  const xo = C + sd * outer
  const tx = C + sd * (inner + (outer - inner) * 0.35 + bend)
  return `M${f(xi)} ${f(top)} Q${f(xi - sd * 1.5)} ${f((top + tipY) / 2)} ${f(tx)} ${f(tipY)} Q${f(xo + sd * 2)} ${f((top + tipY) / 2)} ${f(xo)} ${f(top - 6)} `
}

/** The glossy "angel ring" highlight across the crown. */
function ring(x: Ctx, y = 50, spread = 0.7): string {
  const r = x.hrx * spread
  return path(`M${f(C - r)} ${y + 7} Q${C} ${y - 9} ${f(C + r)} ${y + 7}`, stroke(shade(x.hair, 0.42), 2.6, { 'stroke-dasharray': '9 3 5 3', opacity: 0.75 }))
}

function hairLayers(x: Ctx): { back: string; front: string; shadow: string } {
  const g = x.g
  const H = x.hair
  const tw = g.tw
  const cw = g.cw
  const rx = x.hrx
  const ink = (w = LINE) => hairInk(x, w)
  const strand = stroke(x.hl, 0.9, { opacity: 0.7 })
  let back = ''
  let front = ''
  let fr = ''
  const L = C - tw - 3
  const R = C + tw + 3
  const baseLine = sym([[C + tw + 2, 94], [C + tw, 80], [C + tw - 6, 64]], [[C, 58]])
  const baseCap = (o: Partial<CapOpts> = {}) => path(cap(x, { side: [[C + rx, 94]], hairline: baseLine, ...o }), ink())
  const sides = (top: number, tipY: number, bend = 0, inner = cw - 3, outer = rx + 1) =>
    path(sideLock(1, top, tipY, inner, outer, bend) + sideLock(-1, top, tipY, inner, outer, bend), ink())

  switch (x.p.hair) {
    case 0: // bald
      front += ellipse(C - 12, 50, 9, 4, { fill: '#ffffff', opacity: 0.22, transform: `rotate(-22 ${C - 12} 50)` })
      break
    case 1: { // buzz
      const hl = sym([[C + tw + 1, 96], [C + tw - 2, 86], [C + tw - 3, 70], [C + tw - 12, 61]], [[C, 59]])
      front += path(cap(x, { rxA: -3, ryA: -2, side: [[C + rx - 3, 96]], hairline: hl }), { fill: mix(H, x.skin, 0.35), stroke: x.hl, 'stroke-width': LINE_THIN })
      for (let i = 0; i < 18; i++) front += circle(C - 26 + (i * 37) % 52, 46 + ((i * 13) % 18), 0.6, { fill: shade(H, -0.2), opacity: 0.6 })
      break
    }
    case 2: { // short
      front += baseCap({ ryA: -1 })
      fr = fringe(L, R, 50, tips(L, R, [73, 79, 74, 80, 72], 2, 2))
      front += sides(84, 100, 0, cw - 1, rx)
      break
    }
    case 3: { // side part
      front += baseCap()
      fr = fringe(C - 12, R + 3, 46, tips(C - 12, R + 3, [70, 80, 88, 86], 6, 4))
        + fringe(L, C - 12, 50, tips(L, C - 12, [72], -1))
      front += sides(86, 104, 1, cw - 1, rx)
      front += path(`M${C - 12} 40 Q${C - 13} 46 ${C - 12} 54`, strand)
      break
    }
    case 4: { // slicked back
      const line = sym([[C + tw + 2, 94], [C + tw - 1, 84], [C + tw - 4, 66], [C + tw - 12, 56], [C + 5, 53]], [[C, 56]])
      front += path(cap(x, { ryA: 3, side: [[C + rx, 94]], hairline: line }), ink())
      for (const dx of [-17, -7, 5, 15]) front += path(`M${C + dx} 56 Q${C + dx * 1.3} 44 ${C + dx * 1.6} 37`, strand)
      fr = fringe(C + 2, C + 10, 52, [{ x: C + 10, y: 80, bend: 3 }], 0.5)
      break
    }
    case 5: { // undercut
      const hl = sym([[C + tw + 1, 96], [C + tw - 2, 86], [C + tw - 3, 70], [C + tw - 10, 63]], [[C, 62]])
      front += path(cap(x, { rxA: -3, ryA: -2, side: [[C + rx - 3, 96]], hairline: hl }), { fill: mix(H, x.skin, 0.55), stroke: x.hl, 'stroke-width': LINE_THIN })
      front += path(`M${C - tw} 66 Q${C - tw - 4} 30 ${C + 4} 26 Q${C + tw + 12} 26 ${C + tw + 8} 58 Q${C + 8} 52 ${C - tw} 66Z`, ink())
      fr = fringe(C - tw + 2, C + tw + 8, 40, tips(C - tw + 2, C + tw + 8, [66, 72, 78, 74], 8, 5))
      break
    }
    case 6: case 7: { // fluffy curls / afro
      const big = x.p.hair === 7
      if (big) {
        const Rr = 56
        let cloud = ''
        for (let i = 0; i < 26; i++) {
          const a = (i / 26) * Math.PI * 2
          cloud += circle(C + Math.cos(a) * Rr, 84 + Math.sin(a) * Rr * 0.92, 9 + (i % 3), ink(LINE_THIN))
        }
        back += cloud + ellipse(C, 84, Rr, Rr * 0.92, { fill: H })
        for (let i = 0; i < 12; i++) back += path(`M${C - 40 + (i * 29) % 80} ${44 + (i * 17) % 70} q3 -3 6 0`, strand)
      }
      let bumps = ''
      if (!big) for (let i = 0; i <= 12; i++) {
        const a = Math.PI + (Math.PI * i) / 12
        bumps += circle(C + (rx + 1) * Math.cos(a), 86 + 50 * Math.sin(a), 6, ink(LINE_THIN))
      }
      front += bumps + path(cap(x, { side: [[C + rx, 94]], hairline: baseLine }), { fill: H })
      fr = fringe(L, R, 52, tips(L, R, [73, 78, 72, 79, 74, 76]).map((t, i) => ({ ...t, bend: i % 2 ? 4 : -4 })))
      front += sides(84, 98, 0, cw - 1, rx)
      break
    }
    case 8: { // shaggy medium
      back += path(poly([[C - rx - 2, 80], [C - rx - 6, 126], [C - rx + 2, 120], [C - rx + 4, 134], [C + rx - 4, 134], [C + rx - 2, 120], [C + rx + 6, 126], [C + rx + 2, 80]]), ink())
      front += baseCap({ rxA: 2, ryA: 2 })
      fr = fringe(L, R, 50, tips(L, R, [84, 76, 90, 80, 88, 82], 1, 2))
      front += sides(82, 124, 2, cw - 3, rx + 2)
      break
    }
    case 9: { // bob
      back += path(`M${C - rx - 2} 84 C${C - rx - 5} 110 ${C - rx - 3} 132 ${C - rx + 6} 138 L${C + rx - 6} 138 C${C + rx + 3} 132 ${C + rx + 5} 110 ${C + rx + 2} 84 Z`, ink())
      front += baseCap({ rxA: 2 })
      fr = fringe(L + 1, R - 1, 50, tips(L + 1, R - 1, [83, 84, 83, 84, 83, 84]), 2)
      front += sides(80, 136, 2, cw - 3, rx + 3)
      break
    }
    case 10: case 11: { // long straight / long wavy
      const wavy = x.p.hair === 11
      const wv = wavy ? 4 : 0
      back += path(smoothClosed([[C - rx, 84], [C - rx - 5 - wv, 120], [C - rx - 9 + wv, 150], [C - rx - 6 - wv, 186], [C, 190], [C + rx + 6 + wv, 186], [C + rx + 9 - wv, 150], [C + rx + 5 + wv, 120], [C + rx, 84]]), ink())
      front += baseCap({ rxA: 2, ryA: 1 })
      const ys = [88, 80, 71, 71, 80, 88]
      fr = fringe(L, C, 48, tips(L, C, ys.slice(0, 3), -2, -2)) + fringe(C, R, 48, tips(C, R, ys.slice(3), 2, 2))
      front += sides(82, 172, wavy ? 5 : 1, cw - 3, rx + 4)
      if (wavy) for (const s of [1, -1]) front += path(`M${C + s * (rx - 2)} 120 q${s * 4} 10 0 20 q${-s * 4} 10 0 20`, strand)
      front += path(`M${C + cw} 100 L${C + cw + 2} 160 M${C - cw} 100 L${C - cw - 2} 160`, strand)
      break
    }
    case 12: { // ponytail
      back += path(`M${C + rx - 10} 56 Q${C + rx + 22} 76 ${C + rx + 14} 120 Q${C + rx + 10} 150 ${C + rx + 2} 166 Q${C + rx - 2} 140 ${C + rx + 2} 112 Q${C + rx + 2} 86 ${C + rx - 16} 70 Z`, ink())
      back += path(`M${C + rx + 4} 90 Q${C + rx + 10} 124 ${C + rx + 4} 150`, strand)
      front += baseCap({ ryA: -1 })
      fr = fringe(L, R, 50, tips(L, R, [78, 72, 80, 74, 78], 1))
      front += sides(84, 112, 1, cw - 2, rx - 1)
      front += rect(C + rx - 9, 60, 6, 8, { ...inked(x.accent, LINE_THIN), rx: 2, transform: `rotate(35 ${C + rx - 6} 64)` })
      break
    }
    case 13: { // bun
      front += circle(C, 30, 14, ink())
      front += path(`M${C - 8} 28 q8 -8 14 2 M${C - 6} 36 q6 -4 12 0`, strand)
      front += baseCap({ ryA: -2 })
      front += rect(C - 10, 40, 20, 4, { ...inked(x.accent, LINE_THIN), rx: 2 })
      fr = fringe(L, R, 50, tips(L, R, [78, 72, 78, 72, 78], 0))
      front += sides(84, 114, 1, cw - 2, rx - 1)
      break
    }
    case 14: { // pixie, long asymmetric fringe
      front += baseCap()
      fr = fringe(L, R + 2, 46, tips(L, R + 2, [72, 80, 88, 92, 86], 5, 3))
      front += sides(84, 102, 0, cw - 1, rx)
      break
    }
    case 15: { // braids
      front += baseCap({ rxA: -1, ryA: -2 })
      fr = fringe(L, C, 48, tips(L, C, [77, 70], -2, -2)) + fringe(C, R, 48, tips(C, R, [70, 77], 2, 2))
      front += path(`M${C} 38 L${C} 52`, strand)
      break
    }
    case 16: { // headscarf
      const cloth = mix(x.suit, '#ffffff', 0.25)
      back += path(`M${C - rx - 6} 84 Q${C - rx - 16} 150 ${C - rx - 18} 196 L${C + rx + 18} 196 Q${C + rx + 16} 150 ${C + rx + 6} 84 Z`, inked(shade(cloth, -0.15)))
      const outer = `M${C - rx - 5} 86 A${rx + 5} 54 0 0 1 ${C + rx + 5} 86 L${C + rx + 8} 150 Q${C} 174 ${C - rx - 8} 150 Z`
      const hole = smoothClosed([[C, 60], [C + cw - 2, 78], [C + cw - 1, 104], [C + g.jw - 1, 126], [C, g.cy + 1], [C - g.jw + 1, 126], [C - cw + 1, 104], [C - cw + 2, 78]])
      front += path(`${outer} ${hole}`, { ...inked(cloth), 'fill-rule': 'evenodd' })
      front += path(`M${C - rx + 2} 120 Q${C - 20} 150 ${C + 10} 160 M${C + rx - 4} 112 Q${C + rx - 10} 140 ${C + 24} 156`, stroke(shade(cloth, -0.3), 1.1))
      front += path(`M${C - 20} 44 Q${C} 38 ${C + 22} 44`, stroke(shade(cloth, 0.4), 2.4, { opacity: 0.6 }))
      break
    }
  }
  if (fr) {
    // Fill the locks whole, but ink only their lower half so strand lines fade into the crown.
    const clip = `${x.uid}-fr`
    front += path(fr, { fill: H })
    front += `<clipPath id="${clip}">${rect(0, 60, 200, 140)}</clipPath><g clip-path="url(#${clip})">${path(fr, { fill: 'none', stroke: x.hl, 'stroke-width': LINE_THIN + 0.2, 'stroke-linejoin': 'round' })}</g>`
  }
  if (x.p.hair >= 2 && x.p.hair !== 16 && x.p.hair !== 7) front += ring(x, x.p.hair === 4 ? 48 : 50)
  return { back, front, shadow: fr }
}

function braids(x: Ctx): string {
  if (x.p.hair !== 15) return ''
  let s = ''
  for (const side of [1, -1]) {
    const bx = C + side * (x.g.cw + 4)
    for (let i = 0; i < 9; i++) {
      const y = 106 + i * 9
      s += ellipse(bx + side * i * 0.6, y, 5.8 - i * 0.2, 5.5, hairInk(x, LINE_THIN))
      s += path(`M${bx + side * i * 0.6 - 3} ${y - 2} q3 3 6 0`, stroke(x.hl, 0.8, { opacity: 0.6 }))
    }
    const ty = 106 + 9 * 9 - 2
    s += rect(bx + side * 5 - 4, ty - 2, 8, 4, { ...inked(x.accent, LINE_THIN), rx: 1.5 })
    s += path(`M${bx + side * 5 - 4} ${ty + 2} l-2 8 l6 -3 l6 3 l-2 -8 Z`, hairInk(x, LINE_THIN))
  }
  return s
}

// ------------------------------------------------------------ body

function body(x: Ctx): string {
  const s = x.female ? 0.88 : 1
  const suit = x.suit
  const dark = shade(suit, -0.3)
  const light = shade(suit, 0.25)
  const nw = x.female ? 11 : 13.5
  const shSmooth = smoothOpen([[C - 94 * s, 201], [C - 88 * s, 180], [C - 68 * s, 165], [C - 26, 158], [C + 26, 158], [C + 68 * s, 165], [C + 88 * s, 180], [C + 94 * s, 201]], 0.8) + 'Z'
  let o = ''
  switch (x.p.suit) {
    case 0: { // flight suit
      o += path(shSmooth, inked(suit))
      o += path(poly([[C - nw - 2, 156], [C, 184], [C + nw + 2, 156]]), inked(shade(suit, -0.45)))
      o += path(poly([[C + nw - 2, 154], [C + 30, 160], [C + 18, 184], [C + 2, 186]]), inked(light))
      o += path(poly([[C - nw + 2, 154], [C - 30, 160], [C - 18, 184], [C - 2, 186]]), inked(light))
      o += path(`M${C} 186 V200`, stroke(INK, 1.6))
      o += circle(C + 56 * s, 184, 8, inked(x.bg, LINE_THIN))
      o += circle(C + 56 * s, 184, 4.5, stroke(x.accent, 1.6))
      o += rect(C - 60 * s, 182, 22, 7, { ...inked(shade(suit, 0.55), LINE_THIN), rx: 1 })
      break
    }
    case 1: { // EVA neck ring
      o += path(shSmooth, inked(suit))
      for (const sd of [1, -1]) o += path(`M${C + sd * 40} 166 Q${C + sd * 66 * s} 162 ${C + sd * 84 * s} 184`, stroke(dark, 1.6))
      o += ellipse(C, 162, 36, 9, { ...inked('#aab5c0', LINE), 'stroke-width': LINE })
      o += ellipse(C, 160, 28, 6, inked('#3a434d', LINE_THIN))
      for (const dx of [-30, -15, 15, 30]) o += circle(C + dx, 164 + Math.abs(dx) * -0.06, 1.6, { fill: INK })
      o += rect(C + 44 * s, 176, 20, 12, { ...inked('#8e99a5', LINE_THIN), rx: 3 })
      o += circle(C + 54 * s, 182, 2.4, { fill: x.accent })
      break
    }
    case 2: { // mandarin collar uniform
      o += path(shSmooth, inked(suit))
      o += path(`M${C - nw - 3} 146 L${C - nw - 3} 162 Q${C} 170 ${C + nw + 3} 162 L${C + nw + 3} 146 Q${C} 152 ${C - nw - 3} 146 Z`, inked(dark))
      o += path(`M${C + 10} 166 L${C + 24} 200`, stroke(INK, 1.6))
      for (const sd of [1, -1]) {
        o += rect(C + sd * (nw + 1) - 2, 150, 4, 4, { fill: x.accent, stroke: INK, 'stroke-width': 0.8 })
        o += path(`M${C + sd * 52 * s} 166 L${C + sd * 74 * s} 172`, stroke(x.accent, 3))
      }
      break
    }
    case 3: { // lab coat
      const coat = '#eef1f4'
      o += path(shSmooth, inked(coat))
      o += path(poly([[C - nw - 1, 158], [C, 188], [C + nw + 1, 158]]), inked(suit))
      o += path(poly([[C + nw, 156], [C + 26, 162], [C + 14, 200], [C + 6, 200], [C + 4, 184]]), inked(shade(coat, -0.08)))
      o += path(poly([[C - nw, 156], [C - 26, 162], [C - 14, 200], [C - 6, 200], [C - 4, 184]]), inked(shade(coat, -0.08)))
      o += rect(C + 44 * s, 184, 16, 16, { ...inked(shade(coat, -0.05), LINE_THIN) })
      o += rect(C + 48 * s, 178, 2.5, 10, { fill: x.accent, stroke: INK, 'stroke-width': 0.8 })
      break
    }
    case 4: { // work vest
      o += path(shSmooth, inked(suit))
      const vest = '#d9a53a'
      for (const sd of [1, -1]) {
        o += path(poly([[C + sd * (nw + 4), 160], [C + sd * 50 * s, 164], [C + sd * 62 * s, 200], [C + sd * 6, 200], [C + sd * 6, 176]]), inked(vest))
        o += path(`M${C + sd * 8} 188 L${C + sd * 58 * s} 188`, stroke('#e9eef2', 4))
        o += path(`M${C + sd * 8} 188 L${C + sd * 58 * s} 188`, stroke(INK, 0.8, { opacity: 0.5, 'stroke-dasharray': '1 3' }))
      }
      break
    }
    default: { // turtleneck + harness
      o += path(shSmooth, inked(shade(suit, -0.25)))
      for (const sd of [1, -1]) o += path(`M${C + sd * 40 * s} 162 L${C + sd * 8} 196`, stroke(INK, 7.5, { 'stroke-linecap': 'butt' })) + path(`M${C + sd * 40 * s} 162 L${C + sd * 8} 196`, stroke('#3b4148', 5, { 'stroke-linecap': 'butt' }))
      o += rect(C - 8, 188, 16, 12, { ...inked(x.accent, LINE_THIN), rx: 2 })
      o += path(`M${C - nw - 2} 138 L${C - nw - 2} 162 Q${C} 170 ${C + nw + 2} 162 L${C + nw + 2} 138 Q${C} 144 ${C - nw - 2} 138 Z`, inked(shade(suit, -0.1)))
      for (let i = -2; i <= 2; i++) o += path(`M${C + i * 5} ${144 + Math.abs(i) * -0.3} V${165 - Math.abs(i)}`, stroke(shade(suit, -0.35), 1))
    }
  }
  return o
}

// ------------------------------------------------------------ face features


// ------------------------------------------------------------ face features (anime style)

const EYE_GEO = [
  { w: 10, h: 6.6, tilt: -0.6, crease: true },
  { w: 9.2, h: 7.8, tilt: 0, crease: true },
  { w: 11, h: 4.8, tilt: -1.6, crease: false },
  { w: 10, h: 6.2, tilt: 1.8, crease: true },
  { w: 10.4, h: 5.2, tilt: -1.4, crease: false },
  { w: 10, h: 5.6, tilt: 0.6, crease: true, heavy: true },
  { w: 10.6, h: 5, tilt: -2.6, crease: true, sharp: true },
]

function eyeGeo(x: Ctx) {
  const e = EYE_GEO[x.p.eyes]
  return x.female ? e : { ...e, h: e.h * 0.84, w: e.w * 0.97 }
}

function eyes(x: Ctx): { open: string; closed: string } {
  const e = eyeGeo(x)
  const { w, h, tilt } = e
  const up = e.sharp ? 1.0 : 1.32
  const topCurve = `M${f(-w)} 0.6 C${f(-w * 0.45)} ${f(-h * up)} ${f(w * 0.5)} ${f(-h * 1.28 + tilt)} ${f(w)} ${f(tilt)}`
  const shape = `${topCurve} C${f(w * 0.55)} ${f(h * 0.85 + tilt)} ${f(-w * 0.5)} ${f(h * 0.9)} ${f(-w)} 0.6Z`
  const iris = opt('eyeColor', x.p.eyeColor).c!
  const clip = `${x.uid}-eye`
  const grad = `${x.uid}-iris`
  const irx = Math.min(w * 0.5, 5.2)
  const iry = Math.max(irx * 1.15, h * 0.9)
  const lash = '#231a1f'
  let one = `<clipPath id="${clip}"><path d="${shape}"/></clipPath>`
  one += path(shape, { fill: '#fbf8f4' })
  one += `<g clip-path="url(#${clip})">`
  one += ellipse(0.6, 0.4, irx, iry, { fill: `url(#${grad})`, stroke: shade(iris, -0.6), 'stroke-width': 0.8 })
  one += ellipse(0.6, 0.9, irx * 0.46, iry * 0.52, { fill: shade(iris, -0.78) })
  one += path(`M${-w - 2} ${-h * 1.4} H${w + 2} V${-h * 0.3 + tilt * 0.5} Q0 ${-h * 0.55} ${-w - 2} ${-h * 0.3}Z`, { fill: '#2a2030', opacity: e.heavy ? 0.4 : 0.22 })
  one += ellipse(0.6 - irx * 0.42, 0.4 - iry * 0.38, 1.7, 1.5, { fill: '#ffffff' })
  one += circle(0.6 + irx * 0.38, 0.4 + iry * 0.42, 0.85, { fill: '#ffffff', opacity: 0.85 })
  one += path(`M${-irx + 1} ${iry * 0.5} Q0.6 ${iry * 0.95} ${irx} ${iry * 0.4}`, stroke(shade(iris, 0.45), 1, { opacity: 0.7 }))
  one += '</g>'
  // Upper lash line: heavier toward the outer corner, with a small flick.
  one += path(topCurve, stroke(lash, x.female ? 2.4 : 2))
  one += path(`M${f(w * 0.1)} ${f(-h * 1.05 + tilt * 0.4)} C${f(w * 0.5)} ${f(-h * 1.05 + tilt * 0.8)} ${f(w * 0.9)} ${f(tilt - h * 0.4)} ${f(w + 1.8)} ${f(tilt - 0.4)}`, stroke(lash, x.female ? 2.8 : 2.2))
  if (x.female) one += path(`M${f(w + 0.8)} ${f(tilt - 0.4)} l2.6 -2.2 M${f(w - 1.4)} ${f(tilt - h * 0.55)} l2.4 -2.4`, stroke(lash, 1.1))
  if (e.heavy) one += path(topCurve, stroke(x.sl, 1, { transform: 'translate(0 1.6)', opacity: 0.6 }))
  if (e.crease) one += path(`M${f(-w * 0.5)} ${f(-h * 1.3 - 1.4)} Q${f(w * 0.2)} ${f(-h * 1.55 - 1.4)} ${f(w * 0.85)} ${f(tilt - h * 0.9 - 1.2)}`, stroke(x.sl, 0.9, { opacity: 0.6 }))
  one += path(`M${f(-w * 0.1)} ${f(h * 0.92)} Q${f(w * 0.5)} ${f(h * 0.9 + tilt * 0.5)} ${f(w * 0.9)} ${f(tilt + h * 0.35)}`, stroke(x.sl, 0.9, { opacity: 0.7 }))

  let shut = path(`M${f(-w)} 0.6 Q0 ${f(h * 0.75)} ${f(w + 1)} ${f(tilt)}`, stroke(lash, 2.1))
  if (x.female) shut += path(`M${f(w + 0.6)} ${f(tilt)} l2.4 -1 M${f(w * 0.4)} ${f(h * 0.5)} l0.6 2 M${f(-w * 0.2)} ${f(h * 0.62)} l0.2 2`, stroke(lash, 1))

  const k = x.female ? 1.12 : 1.04
  // Each eye sits where the turn carries it and is squeezed by the local foreshortening.
  const place = (s: string, sd: number) => {
    const ex = C + sd * EYE_DX
    const kx = (x.W(ex + 1, EYE_Y) - x.W(ex - 1, EYE_Y)) / 2
    return `<g transform="translate(${f(x.W(ex, EYE_Y))} ${EYE_Y}) scale(${f(sd * k * kx)} ${k})">${s}</g>`
  }
  const both = (s: string) => place(s, 1) + place(s, -1)
  return { open: both(one), closed: both(shut) }
}

const BROW_GEO = [
  { arch: 1, tilt: 0, t0: 2.4, t1: 1.2, peak: 0.5, iy: 0 },
  { arch: 3.4, tilt: 1.5, t0: 1.6, t1: 0.7, peak: 0.55, iy: 0 },
  { arch: 1.5, tilt: 0, t0: 3.4, t1: 2, peak: 0.5, iy: 0 },
  { arch: 1.6, tilt: -4.5, t0: 2.6, t1: 1, peak: 0.6, iy: 1.5 },
  { arch: 1.5, tilt: 3.5, t0: 2.2, t1: 1, peak: 0.3, iy: -2.5 },
  { arch: 2, tilt: 0.5, t0: 3.8, t1: 2.8, peak: 0.5, iy: 0 },
  { arch: 4.5, tilt: 1, t0: 1.8, t1: 0.8, peak: 0.7, iy: 0.5 },
]

function brows(x: Ctx): string {
  const b = BROW_GEO[x.p.brows]
  let col = shade(x.hair, -0.3)
  if (x.p.hair === 16 || x.p.hairColor === 5 || x.p.hairColor === 7) col = shade(x.hair, -0.45)
  const x0 = C + 6
  const x1 = C + 25
  const y0 = EYE_Y - 15 + b.iy
  const y1 = EYE_Y - 14 + b.tilt
  const top: Pt[] = []
  const bot: Pt[] = []
  for (let i = 0; i <= 6; i++) {
    const s = i / 6
    const peakS = s <= b.peak ? s / b.peak : (1 - s) / (1 - b.peak)
    const yy = y0 + (y1 - y0) * s - b.arch * Math.sin((peakS * Math.PI) / 2)
    const th = b.t0 + (b.t1 - b.t0) * s
    top.push([x0 + (x1 - x0) * s, yy - th / 2])
    bot.push([x0 + (x1 - x0) * s, yy + th / 2])
  }
  const one = path(smoothClosed([...top, ...bot.reverse()], 0.6), { fill: col })
  return one + flipX(one)
}

function nose(x: Ctx): string {
  const nc = x.sl
  const tipY = 116
  const st = stroke(nc, 1.2)
  const shadow = (d: string) => path(d, { fill: x.skinShadow, opacity: 0.9 })
  switch (x.p.nose) {
    case 0: return path(`M${C + 1.6} ${tipY - 1.6} L${C + 0.4} ${tipY + 0.6}`, st)
    case 1: return shadow(`M${C + 1.5} ${EYE_Y + 2} Q${C + 4} ${EYE_Y + 9} ${C + 3.4} ${tipY - 1} L${C + 1.2} ${tipY} Q${C + 2.5} ${EYE_Y + 8} ${C + 1.5} ${EYE_Y + 2}Z`) + path(`M${C - 1.6} ${tipY + 0.4} Q${C} ${tipY + 1.4} ${C + 2.4} ${tipY - 0.4}`, st)
    case 2: return path(`M${C - 4} ${tipY - 0.4} q1 1.2 2.2 0.6 M${C + 4} ${tipY - 0.4} q-1 1.2 -2.2 0.6`, st) + shadow(`M${C + 3.5} ${tipY - 6} Q${C + 5} ${tipY - 2} ${C + 4} ${tipY - 0.8} L${C + 2.6} ${tipY - 1}Z`)
    case 3: return path(`M${C + 2} ${EYE_Y + 2} Q${C + 5.5} ${EYE_Y + 8} ${C + 3.6} ${tipY - 1.5} L${C + 1} ${tipY + 0.4}`, st)
    case 4: return path(`M${C - 2.4} ${tipY + 0.2} Q${C} ${tipY + 2} ${C + 2.4} ${tipY + 0.2}`, st) + ellipse(C, tipY - 2.6, 1.6, 1, { fill: '#ffffff', opacity: 0.4 })
    default: return path(`M${C + 2.2} ${tipY - 3.4} Q${C + 3} ${tipY - 0.6} ${C + 0.6} ${tipY}`, st) + circle(C - 0.4, tipY - 2.4, 0.8, { fill: '#ffffff', opacity: 0.5 })
  }
}

const MOUTH_GEO = [
  { mw: 5.5, curve: 0 }, { mw: 6.4, curve: -1 }, { mw: 5, curve: 0 }, { mw: 5.8, curve: 0 },
  { mw: 5.6, curve: -0.6 }, { mw: 5.4, curve: 0.6 }, { mw: 7, curve: -1 },
]

function mouth(x: Ctx): string[] {
  const m = MOUTH_GEO[x.p.mouth]
  const mw = m.mw * (x.female ? 0.92 : 1.05)
  const lineC = shade(x.skin, -0.72)
  const lip = mix(x.skin, '#d0606a', x.female ? 0.35 : 0.15)
  const inside = '#5a1d25'
  const tongue = '#d4707a'
  const kx = (x.W(C + 1, MOUTH_Y) - x.W(C - 1, MOUTH_Y)) / 2
  const at = (s: string) => `<g transform="translate(${f(x.W(C, MOUTH_Y) + 1.5)} ${MOUTH_Y}) scale(${f(kx)} 1)">${s}</g>`
  const frames: string[] = []
  let rest = ''
  switch (x.p.mouth) {
    case 0: rest = path(`M${-mw} 0 Q0 0.9 ${mw} 0`, stroke(lineC, 1.3)); break
    case 1: rest = path(`M${-mw} -1 Q0 2.8 ${mw} -1`, stroke(lineC, 1.3)); break
    case 2: rest = path(`M${-mw} 0.2 L${mw} 0.2`, stroke(lineC, 1.1)); break
    case 3: rest = path(`M${-mw} 0 Q0 1 ${mw} 0`, stroke(lineC, 1.2)) + path(`M${-mw * 0.6} 3 Q0 4.6 ${mw * 0.6} 3`, stroke(lip, 1.6, { opacity: 0.9 })); break
    case 4: rest = path(`M${-mw} 0.6 Q1 1.6 ${mw} -1.8`, stroke(lineC, 1.3)); break
    case 5: rest = path(`M${-mw} 0.8 Q0 -0.6 ${mw} 0.8`, stroke(lineC, 1.3)); break
    default: {
      const d = `M${-mw} -1 Q0 0 ${mw} -1 Q${mw * 0.6} 5.5 0 6 Q${-mw * 0.6} 5.5 ${-mw} -1Z`
      const clip = `${x.uid}-grin`
      rest = `<clipPath id="${clip}"><path d="${d}"/></clipPath>` + path(d, { fill: inside })
        + `<g clip-path="url(#${clip})">${rect(-mw, -2, mw * 2, 3.2, { fill: '#fbf8f4' })}${ellipse(0, 6, mw * 0.6, 2.4, { fill: tongue })}</g>` + path(d, stroke(lineC, 1.1))
    }
  }
  if (x.female && x.p.mouth !== 3 && x.p.mouth !== 6) rest += path(`M${-mw * 0.45} 2.8 Q0 3.8 ${mw * 0.45} 2.8`, stroke(lip, 1.2, { opacity: 0.7 }))
  frames.push(at(rest))
  const shapes = [{ a: 0.85, o: 3.4 }, { a: 1.05, o: 6 }, { a: 0.6, o: 5 }]
  shapes.forEach(({ a: af, o }, k) => {
    const a = mw * af
    const c = m.curve * (k === 2 ? 0.2 : 1)
    const d = k === 2
      ? `M${f(-a)} ${f(c + 0.5)} Q0 ${f(-o * 0.25)} ${f(a)} ${f(c + 0.5)} Q${f(a)} ${f(o)} 0 ${f(o)} Q${f(-a)} ${f(o)} ${f(-a)} ${f(c + 0.5)}Z`
      : `M${f(-a)} ${f(c)} Q0 ${f(-o * 0.12)} ${f(a)} ${f(c)} Q${f(a * 0.55)} ${f(o)} 0 ${f(o)} Q${f(-a * 0.55)} ${f(o)} ${f(-a)} ${f(c)}Z`
    const clip = `${x.uid}-m${k}`
    let s = `<clipPath id="${clip}"><path d="${d}"/></clipPath>` + path(d, { fill: inside })
    s += `<g clip-path="url(#${clip})">`
    if (k === 1) s += rect(-a, -2, a * 2, 3, { fill: '#fbf8f4' })
    s += ellipse(0, o, a * 0.6, o * 0.45, { fill: tongue })
    s += '</g>' + path(d, stroke(lineC, 1.1))
    frames.push(at(s))
  })
  return frames
}

function facialHair(x: Ctx): string {
  const g = x.g
  const H = x.hair
  const v = x.p.facialHair
  if (v === 0) return ''
  const right: Pt[] = [[C + g.cw + 1, 94], [C + g.jw + 3, 128], [C + g.chw + 3, g.cy + 2]]
  const innerR: Pt[] = [[C + 15, 117], [C + g.cw - 5, 106]]
  const beard = (drop: number): string => {
    const r: Pt[] = right.map(([a, b], i) => [a, b + (i === 2 ? drop : 0)])
    return smoothClosed([...r, [C, g.cy + 3 + drop * 1.5], ...mx(r).reverse(), ...mx(innerR).reverse(), [C, 118], ...innerR])
  }
  const mustache = path(`M${C - 10} 124.5 Q${C - 6} 119 ${C} 121 Q${C + 6} 119 ${C + 10} 124.5 Q${C + 5} 122.6 ${C} 123.4 Q${C - 5} 122.6 ${C - 10} 124.5Z`, { fill: H, stroke: x.hl, 'stroke-width': 0.8 })
  switch (v) {
    case 1: return `<g clip-path="url(#${x.uid}-head)">${path(beard(0), { fill: H, opacity: 0.3 })}</g>`
    case 2: return mustache
    case 3: return mustache + path(`M${C - 4.5} 132.5 Q${C} 131.5 ${C + 4.5} 132.5 L${C + 3} ${g.cy + 3} Q${C} ${g.cy + 5} ${C - 3} ${g.cy + 3}Z`, hairInk(x, LINE_THIN))
    case 4: return path(beard(6), hairInk(x)) + mustache + path(`M${C - 10} ${g.cy - 2} q4 4 8 1 M${C + 4} ${g.cy} q4 3 8 -1`, stroke(shade(H, 0.3), 1.2, { opacity: 0.6 }))
    default: return path(beard(1), hairInk(x, LINE_THIN)) + mustache
  }
}

function ageLines(x: Ctx): string {
  if (x.p.age === 0) return ''
  const st = stroke(x.line, 0.9, { opacity: x.p.age === 2 ? 0.45 : 0.32 })
  let one = path(`M${C + 8} 118 Q${C + 11} 122 ${C + 10} 127`, st)
  if (x.p.age === 2) {
    one += path(`M${C + EYE_DX + 11} ${EYE_Y - 2} l4 -2 M${C + EYE_DX + 11} ${EYE_Y + 1} l4.5 0.5 M${C + EYE_DX + 10} ${EYE_Y + 4} l4 2.5`, st)
  }
  return one + flipX(one)
}

function marks(x: Ctx): { under: string; over: string } {
  const scarC = shade(mix(x.skin, '#d86a6a', 0.45), 0.1)
  switch (x.p.mark) {
    case 1: return { under: path(`M${C + 17} 109 L${C + 25} 121`, stroke(scarC, 2.4)) + path(`M${C + 19} 112 l3 -2 M${C + 21} 115.5 l3 -2 M${C + 23} 119 l3 -2`, stroke(INK, 1, { opacity: 0.55 })), over: '' }
    case 2: return { under: '', over: path(`M${C + 15} ${EYE_Y - 20} L${C + 19} ${EYE_Y - 4}`, stroke(x.skin, 3)) + path(`M${C + 15} ${EYE_Y - 20} L${C + 19.5} ${EYE_Y - 2}`, stroke(scarC, 1.4)) }
    case 3: {
      let s = ''
      const pts: Pt[] = [[-21, 115], [-16, 118], [-12, 114], [-18, 112], [-8, 116], [12, 114], [17, 118], [22, 113], [15, 112], [8, 116], [-4, 111], [4, 111]]
      for (const [dx, y] of pts) s += circle(C + dx, y, 0.9, { fill: shade(x.skin, -0.32) })
      return { under: s, over: '' }
    }
    case 4: return { under: circle(C + 14, 122, 1.3, { fill: INK, opacity: 0.85 }), over: '' }
    case 5: {
      let s = ''
      for (let i = 0; i < 7; i++) s += rect(C - 26 + i * 1.8, 113, i % 3 === 0 ? 1.1 : 0.6, 5, { fill: '#27456a', opacity: 0.8 })
      return { under: s, over: '' }
    }
    case 6: {
      const blush = (sx: number) => ellipse(C + sx * 20, 116, 7, 3.6, { fill: '#ff6f7d', opacity: 0.3 }) + path(`M${C + sx * 20 - 4} 117 l2 -3 M${C + sx * 20} 117 l2 -3 M${C + sx * 20 + 4} 117 l2 -3`, stroke('#d4505e', 0.9, { opacity: 0.6 }))
      return { under: blush(1) + blush(-1), over: '' }
    }
    default: return { under: '', over: '' }
  }
}

function gear(x: Ctx): string {
  const rx = x.hrx + (x.p.hair === 7 ? 18 : x.p.hair >= 9 && x.p.hair <= 11 ? 2 : 0)
  const metal = '#3a4048'
  switch (x.p.gear) {
    case 1: {
      let s = path(`M${C - rx - 1} 100 C${C - rx - 4} 22 ${C + rx + 4} 22 ${C + rx + 1} 100`, stroke(INK, 7)) + path(`M${C - rx - 1} 100 C${C - rx - 4} 22 ${C + rx + 4} 22 ${C + rx + 1} 100`, stroke(metal, 4.4))
      for (const sd of [1, -1]) s += rect(C + sd * (rx + 1) - 6, 90, 12, 22, { ...inked('#2b3037'), rx: 4 })
      s += path(`M${C + rx} 108 Q${C + rx - 4} 132 ${C + 16} 132`, stroke(INK, 4)) + path(`M${C + rx} 108 Q${C + rx - 4} 132 ${C + 16} 132`, stroke('#4b545e', 2.2))
      s += ellipse(C + 14, 132, 4, 3, inked('#2b3037', LINE_THIN)) + circle(C + rx + 1, 96, 1.8, { fill: x.accent })
      return s
    }
    case 2: {
      const ex = C + x.g.cw + 1
      return rect(ex - 3, 92, 9, 17, { ...inked('#d4dbe2', LINE_THIN + 0.3), rx: 3.5 }) + circle(ex + 1.5, 96.5, 1.5, { fill: x.accent })
        + path(`M${ex} 107 Q${ex - 3} 120 ${C + 22} 122`, stroke(INK, 1.4)) + circle(C + 21, 122, 1.8, { fill: '#d4dbe2', stroke: INK, 'stroke-width': 1 })
    }
    case 3: {
      const lens = (sx: number) => rect(C + sx * EYE_DX - 12, EYE_Y - 7, 24, 14, { rx: 4, fill: x.accent, 'fill-opacity': 0.22, stroke: INK, 'stroke-width': 1.8 })
        + path(`M${C + sx * EYE_DX - 8} ${EYE_Y - 3} L${C + sx * EYE_DX + 2} ${EYE_Y - 3}`, stroke(x.accent, 0.9, { opacity: 0.9 }))
      return lens(1) + lens(-1) + path(`M${C - 4} ${EYE_Y - 2} Q${C} ${EYE_Y - 5} ${C + 4} ${EYE_Y - 2}`, stroke(INK, 1.6))
        + path(`M${C + EYE_DX + 12} ${EYE_Y - 3} L${C + x.g.cw + 1} ${EYE_Y - 1} M${C - EYE_DX - 12} ${EYE_Y - 3} L${C - x.g.cw - 1} ${EYE_Y - 1}`, stroke(INK, 1.6))
    }
    case 4: {
      const cx = C + EYE_DX
      return path(poly([[cx - 12, EYE_Y - 9], [cx + 8, EYE_Y - 13], [cx + 14, EYE_Y - 2], [cx + 10, EYE_Y + 10], [cx - 8, EYE_Y + 9]]), inked('#a3aeb9'))
        + circle(cx, EYE_Y, 6.5, inked('#160c0c', LINE_THIN)) + circle(cx, EYE_Y, 3.4, { fill: '#ff4a4a' }) + circle(cx - 1.4, EYE_Y - 1.6, 1.2, { fill: '#ffffff' })
        + circle(cx + 9, EYE_Y - 8, 1.1, { fill: INK }) + circle(cx + 8, EYE_Y + 7, 1.1, { fill: INK }) + circle(cx - 9, EYE_Y + 6, 1.1, { fill: INK })
        + path(`M${cx + 14} ${EYE_Y - 2} L${C + x.g.cw} ${EYE_Y - 4}`, stroke(INK, 1.2))
    }
    case 5: {
      let s = path(`M${C - rx - 1} 72 Q${C} 60 ${C + rx + 1} 72`, stroke(INK, 8)) + path(`M${C - rx - 1} 72 Q${C} 60 ${C + rx + 1} 72`, stroke('#3b3f45', 5.5))
      for (const sd of [1, -1]) {
        s += circle(C + sd * 12, 60, 9.5, inked('#5d6670', LINE))
        s += circle(C + sd * 12, 60, 6.5, { fill: mix(x.accent, '#0a1220', 0.45), stroke: INK, 'stroke-width': 1.2 })
        s += path(`M${C + sd * 12 - 4} 58 q2 -3 5 -3`, stroke('#ffffff', 1.4, { opacity: 0.75 }))
      }
      return s + rect(C - 3, 58, 6, 4, { fill: '#5d6670', stroke: INK, 'stroke-width': 1 })
    }
    case 6: {
      const tube = `M${C - x.g.cw - 1} 104 Q${C - 14} 121 ${C - 3} 118 M${C + x.g.cw + 1} 104 Q${C + 14} 121 ${C + 3} 118`
      return path(tube, stroke(INK, 3.6)) + path(tube, stroke('#d6eef6', 2)) + path(`M${C - 3} 118 L${C + 3} 118`, stroke('#d6eef6', 2.2))
    }
    default: return ''
  }
}

// ------------------------------------------------------------ assemble


// ------------------------------------------------------------ assemble

export function paintHuman(p: Record<string, number>, female: boolean, uid: string): string {
  const g0 = FACES[p.face]
  const g: FaceGeo = female
    ? { ...g0, jw: g0.jw - 1.5, chw: Math.max(4, g0.chw - 1), cy: g0.cy - 1 }
    : { ...g0, cw: g0.cw + 1, jw: g0.jw + 2.5, chw: g0.chw + 2.5 }
  const skin = opt('skin', p.skin).c!
  const hair = opt('hairColor', p.hairColor).c!
  const bg = opt('bg', p.bg)
  const W = turnMap(C, 92, g.cw + 9, 58, YAW)
  const x: Ctx = {
    p, female, uid, g, skin, hair, W,
    skinShadow: mix(shade(skin, -0.17), '#b0507a', 0.07),
    line: shade(skin, -0.4),
    accent: bg.c2!,
    bg: bg.c!,
    suit: opt('suitColor', p.suitColor).c!,
    hrx: g.tw + 8,
    hl: mix(shade(hair, -0.6), INK, 0.45),
    sl: shade(skin, -0.62),
  }
  const iris = opt('eyeColor', p.eyeColor).c!
  const tw = g.tw
  // Three-quarter head = the frontal face carried round by the turn, plus the side of
  // the skull and the near jaw corner it uncovers on the viewer's left.
  const face = warpPath(smoothClosed(headPoints(g)), W)
  const sideHead = smoothClosed([[C, 38], [C + tw * 0.74, 41], [C + tw + 3, 60], [C + g.cw, 90], [C + 12, 118], [C - 8, 129],
    [C - g.cw + 6, 123], [C - g.cw - 1, 105], [C - g.cw, 90], [C - tw - 3, 60], [C - tw * 0.74, 41]])
  const hairL = hairLayers(x)
  const eye = eyes(x)
  const mk = marks(x)
  const nw = female ? 9 : 11.5
  const nx = C + 2
  const skinInk = (fill: string, w = LINE) => ({ fill, stroke: x.sl, 'stroke-width': w, 'stroke-linejoin': 'round' })
  const sideTone = mix(skin, x.skinShadow, 0.6)
  const warp = (str: string) => warpSvg(str, W)

  let s = backdrop(x) + ZOOM
  s += `<defs><linearGradient id="${uid}-iris" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${shade(iris, -0.5)}"/><stop offset="0.55" stop-color="${iris}"/><stop offset="1" stop-color="${shade(iris, 0.35)}"/></linearGradient></defs>`
  s += `<clipPath id="${uid}-head"><path d="${face}"/><path d="${sideHead}"/></clipPath>`
  s += hairL.back
  // neck, turned a little with the head, with the jaw's cast shadow
  s += path(`M${nx - nw} 118 L${nx - nw - 1} 168 L${nx + nw + 1} 168 L${nx + nw} 118Z`, skinInk(skin))
  s += path(`M${nx - nw} 122 L${nx - nw} 140 Q${nx} ${g.cy + 8} ${nx + nw} 134 L${nx + nw} 122Z`, { fill: x.skinShadow })
  s += path(`M${nx - nw} 122 L${nx - nw - 1} 168 L${nx - nw + 5} 168 L${nx - nw + 4} 122Z`, { fill: x.skinShadow, opacity: 0.7 })
  s += body(x)
  // Outline both shapes thick first, then fill both: only the outer edge of the union stays inked.
  s += path(sideHead, stroke(x.sl, LINE * 2 + 0.2)) + path(face, stroke(x.sl, LINE * 2 + 0.2))
  s += path(sideHead, { fill: sideTone }) + path(face, { fill: skin })
  // the near ear, on the side of the head
  const ex = C - g.cw + 1
  s += ellipse(ex, 105, 5.2, 8.8, skinInk(skin))
  s += path(`M${ex - 2} 99.5 Q${ex + 1.2} 105 ${ex - 1.2} 110`, stroke(x.sl, 0.9, { opacity: 0.8 })) + path(`M${ex + 1} 101 Q${ex + 2.6} 105 ${ex + 1} 108`, stroke(x.skinShadow, 1.6))
  // cel shading inside the head: fringe shadow, shade where the cheek turns away, faint blush
  s += `<g clip-path="url(#${uid}-head)">`
  if (hairL.shadow) s += path(warpPath(hairL.shadow, W), { fill: x.skinShadow, transform: 'translate(-1.5 4.5)' })
  s += warp(path(`M${C - g.cw - 2} 84 Q${C - g.cw + 3} 104 ${C - g.jw + 1} 122 Q${C - g.chw - 2} ${g.cy - 4} ${C - 4} ${g.cy + 2} L${C - 60} ${g.cy + 4} L${C - 60} 84Z`, { fill: x.skinShadow, opacity: 0.55 }))
  if (female) s += warp(ellipse(C + 20, 117, 6, 3, { fill: '#ff8090', opacity: 0.14 }) + ellipse(C - 20, 117, 6, 3, { fill: '#ff8090', opacity: 0.14 }))
  s += warp(mk.under + ageLines(x))
  s += '</g>'
  s += `<g transform="translate(1.2 0)">${warp(nose(x))}</g>`
  s += `<g class="op-eyes"><g data-f="open">${eye.open}</g><g data-f="closed" display="none">${eye.closed}</g></g>`
  s += warp(brows(x) + mk.over)
  s += warp(facialHair(x))
  const mf = mouth(x)
  s += `<g class="op-mouth">${mf.map((m, i) => `<g data-f="${i}"${i ? ' display="none"' : ''}>${m}</g>`).join('')}</g>`
  // Hair over the uncovered side of the skull, down to the near ear (it does not turn with the face).
  if (p.hair !== 0 && p.hair !== 16) {
    const rx = x.hrx
    const sideHair = p.hair === 1 ? mix(hair, skin, 0.35) : p.hair === 5 ? mix(hair, skin, 0.55) : hair
    s += path(smoothOpen([[C - tw + 8, 50], [C - rx - 1, 70], [C - rx + 1, 94], [C - g.cw + 5, 97], [C - tw + 5, 82], [C - tw + 9, 60]], 0.7), { fill: sideHair, stroke: x.hl, 'stroke-width': LINE, 'stroke-linejoin': 'round' })
  }
  s += warp(hairL.front + braids(x))
  s += warp(gear(x))
  return s + '</g>'
}

/** Pull the figure a little closer than the 200 x 200 drawing grid. */
export const ZOOM = '<g transform="translate(100 106) scale(1.1) translate(-100 -100)">'
