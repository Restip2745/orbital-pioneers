/** Anime-style (cel-shaded, clean line art) human portrait painter. Draws on a 200 x 200 canvas, face centred on x = 100. */
import { fxLayer } from './fx'
import { HUMAN_PARTS } from './parts'
import { INK, LINE, LINE_THIN, Pt, XMap, YMap, knotMap, slopeOf, circle, taper, ellipse, f, flipX, inked, mix, mx, path, poly, rect, shade, smoothClosed, smoothOpen, stroke, turnMap, warpPath, warpSvg } from './svg'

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
  /** Department colour (uniform stripes, badges). */
  dept: string
  /** Cool rim-light colour for edges facing away from the key light. */
  rim: string
  /** Vertical remap from the drawing grid to adult head proportions. */
  V: YMap
}

/**
 * Adult proportions. Features are drawn on a grid with the eyes low in a big cranium
 * (the classic anime-child layout); this remap shortens the cranium and lengthens the
 * mid-face and jaw so the eyes sit near the middle of the head, as on a grown-up.
 */
const ADULT: Pt[] = [[0, 4], [34, 36], [60, 58], [96, 86], [104, 92], [112, 101], [118, 109], [123, 115], [129, 121.5], [137, 132], [145, 141], [200, 198]]

function opt(key: string, i: number) {
  return HUMAN_PARTS.find((d) => d.key === key)!.options[i]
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
/** Half-width of the current hair cap, set by hairLayers, so fringe roots stay inside it. */
let CAP_RX = 40

/** y of the cap's outline above x (superellipse, as in cap()), pushed in a little. */
function capTop(xx: number): number {
  const u = Math.min(0.995, Math.abs(xx - C) / CAP_RX)
  return 86 - 52 * (1 - u ** 2.6) ** (1 / 2.6) + 4
}

/** Individual fringe locks of the current hairstyle, drawn one by one so they overlap in layers. */
let LOCKS: { d: string; hi: string }[] = []

/**
 * Fringe: each lock is a soft flame shape. Its root sits under the hair cap, its body
 * bows toward the sweep direction and it narrows to a slightly hooked point, so the
 * fringe reads as overlapping clumps with curved edges instead of a zigzag.
 */
function fringe(xL: number, xR: number, baseY: number, tips0: Tip[], overlap0 = 5): string {
  // Fewer, broader clumps read as drawn hair rather than a comb: merge neighbours in wide fringes.
  const tips: Tip[] = []
  if (tips0.length >= 5) {
    for (let i = 0; i < tips0.length; i += 2) {
      const a = tips0[i], b = tips0[i + 1] ?? a
      tips.push({ x: (a.x + b.x) / 2, y: Math.max(a.y, b.y) - (i % 4 ? 1.5 : 0), bend: a.bend })
    }
  } else tips.push(...tips0)
  const w = (xR - xL) / tips.length
  const overlap = Math.max(overlap0, w * 0.32)
  const mid = (xL + xR) / 2
  let d = ''
  tips.forEach((t, i) => {
    const x0 = xL + i * w - overlap
    const x1 = xL + (i + 1) * w + overlap
    const y0 = Math.max(baseY, capTop(x0))
    const y1 = Math.max(baseY, capTop(x1))
    const b = t.bend ?? 0
    const h = t.y - baseY
    // Locks fan out from the parting: the ones left of centre sweep left, the rest right.
    const sw = (t.x < mid - 2 ? -1 : t.x > mid + 2 ? 1 : 0.4) * Math.min(5, w * 0.3) + b * 0.6
    const tx = t.x + sw
    const ty = t.y
    const outer = sw >= 0 ? 1 : -1
    // Bulging outer edge, gently hollow inner edge, narrow rounded-hook tip.
    const lx = x0, rx = x1
    const lock = `M${f(lx)} ${f(y0)} `
      + `C${f(lx + (outer < 0 ? -3 : 0.5) + b * 0.3)} ${f(y0 + h * 0.55)} ${f(tx - (tx - lx) * (outer < 0 ? 0.7 : 0.45))} ${f(ty - h * 0.14)} ${f(tx - outer * 1.4)} ${f(ty - 1)} `
      + `Q${f(tx + outer * 0.2)} ${f(ty + 0.8)} ${f(tx + outer * 1.8)} ${f(ty - 2)} `
      + `C${f(tx + (rx - tx) * (outer > 0 ? 0.7 : 0.45))} ${f(ty - h * 0.18)} ${f(rx + (outer > 0 ? 3 : -0.5) + b * 0.3)} ${f(y1 + h * 0.55)} ${f(rx)} ${f(y1)} `
      + `L${f((lx + rx) / 2)} ${f(Math.min(y0, y1) - 6)} Z`
    d += lock + ' '
    // Strand along the lock's spine, and a highlight sliver on its lit (left) edge.
    const sx = lx + (rx - lx) * (0.45 + (i % 2) * 0.12)
    STRANDS.push(taper([[sx, baseY + h * 0.3], [(sx + tx) / 2 + sw * 0.3, baseY + h * 0.62], [tx + (sx - tx) * 0.15, ty - Math.min(5, h * 0.18)]], 0.05, 0.7, 0.05))
    const hy = baseY + h * 0.28
    const hi = taper([[lx + (tx - lx) * 0.18 + 2.2, hy - 2], [lx + (tx - lx) * 0.3 + 2.6, hy + h * 0.12], [lx + (tx - lx) * 0.46 + 2.4, hy + h * 0.28]], 0, 1.5, 0)
    LOCKS.push({ d: lock, hi })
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

/** Anime hair highlight: a band of pointed glints across the crown, following the skull. */
function ring(x: Ctx, y = 50, spread = 0.82): string {
  // Anime "angel ring": one smooth glossy band across the crown, thick on the lit (left)
  // side and thinning to the right, with a couple of notches where strands cross it.
  const light = x.p.hairColor === 5 || x.p.hairColor === 7
  const col = light ? '#ffffff' : mix(x.hair, '#ffffff', 0.4)
  const rx = x.hrx * spread
  const ry = 86 - y
  const pt = (t: number, r: number): Pt => {
    const a = Math.PI * (1.12 + 0.62 * t)
    return [C + rx * r * Math.cos(a), 86 + ry * r * Math.sin(a)]
  }
  const top: Pt[] = [], bot: Pt[] = []
  for (let i = 0; i <= 10; i++) {
    const t = i / 10
    const th = (1 - t) * 0.07 + 0.012
    top.push(pt(t, 1 + th * 0.5))
    bot.push(pt(t, 1 - th * 0.5))
  }
  let o = path(smoothClosed([...top, ...bot.reverse()], 0.7), { fill: col, opacity: light ? 0.75 : 0.6 })
  for (const t of [0.28, 0.52]) {
    const [px, py] = pt(t, 1)
    o += path(`M${f(px - 1.2)} ${f(py - 2.4)} L${f(px + 0.6)} ${f(py + 2.6)} L${f(px + 1.6)} ${f(py - 2.2)}Z`, { fill: x.hair })
  }
  return o
}

/** Strand lines collected while building the fringe locks, drawn as thin pressure strokes. */
let STRANDS: string[] = []

function hairLayers(x: Ctx): { back: string; front: string; shadow: string } {
  const g = x.g
  const H = x.hair
  const tw = g.tw
  const cw = g.cw
  const rx = x.hrx
  const ink = (w = LINE) => hairInk(x, w)
  const strand = stroke(x.hl, 0.9, { opacity: 0.7 })
  STRANDS = []
  LOCKS = []
  let back = ''
  CAP_RX = x.hrx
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
    // Darker back layer of locks peeking between the front ones for depth.
    front += path(fr, { fill: shade(H, -0.2), transform: 'translate(2.6 1.6)' })
    // Long flowing strands from the crown sweep down into the locks.
    let flow = ''
    for (let i = 0; i < 5; i++) {
      const sx = C - x.hrx * 0.55 + i * x.hrx * 0.28
      flow += taper([[sx - 2, 44 + Math.abs(i - 2) * 2], [sx + 2 + i, 56], [sx + 1 + i * 1.6, 70]], 0.1, 0.8, 0.05) + ' '
    }
    front += path(flow, { fill: x.hl, opacity: 0.4 })
    // Locks one at a time, outer ones first, so each overlaps its neighbour with a clean edge.
    // Ink only below the crown so the roots melt into the cap.
    const clip = `${x.uid}-fr`
    const order = LOCKS.map((l, i) => ({ l, k: -Math.abs(i - (LOCKS.length - 1) / 2) }))
    order.sort((a, b) => a.k - b.k)
    const light = x.p.hairColor === 5 || x.p.hairColor === 7
    const hiC = light ? '#ffffff' : mix(H, '#ffffff', 0.38)
    front += `<clipPath id="${clip}">${rect(0, 58, 200, 140)}</clipPath>`
    for (const { l } of order) {
      front += path(l.d, { fill: H })
      front += `<g clip-path="url(#${clip})">${path(l.d, { fill: 'none', stroke: x.hl, 'stroke-width': LINE_THIN, 'stroke-linejoin': 'round', opacity: 0.9 })}</g>`
      front += path(l.hi, { fill: hiC, opacity: light ? 0.8 : 0.55 })
    }
    front += `<g clip-path="url(#${clip})">${path(STRANDS.join(' '), { fill: x.hl, opacity: 0.55 })}</g>`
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

/**
 * Shoulder width factor for the torso. Female builds centre on about 0.82 of the male width;
 * the build part spreads each sex over a range (about 0.72 to 0.88 for women, 0.86 to 1.08 for men).
 */
export function shoulderScale(female: boolean, build: number): number {
  const s = (build - 2) / 2
  return female ? 0.8 + s * 0.08 : 0.97 + s * 0.11
}

function body(x: Ctx): string {
  const k = shoulderScale(x.female, x.p.build ?? 2)
  const X = (dx: number) => C + 2 + dx * k
  const suit = x.suit
  const dark = shade(suit, -0.32)
  const light = shade(suit, 0.22)
  const seamC = shade(suit, -0.5)
  const nw = x.female ? 9 : 11.5
  const nx = C + 2
  const dept = x.dept
  const liner = '#2b3038'
  const ink = (fill: string, w = LINE) => ({ fill, stroke: INK, 'stroke-width': w, 'stroke-linejoin': 'round' })
  const seam = (d: string, w = 0.8) => path(d, stroke(seamC, w, { opacity: 0.85 }))
  // Trapezius slopes from the neck out to the shoulder caps, then down the arms.
  const silPts: Pt[] = [[X(-98), 202], [X(-91), 182], [X(-75), 168], [X(-52), 160], [X(-30), 153], [nx - nw - 1, 146],
    [nx + nw + 1, 146], [X(32), 153], [X(54), 160], [X(77), 168], [X(93), 182], [X(100), 202]]
  const sil = smoothOpen(silPts, 0.8) + 'Z'
  const clip = `${x.uid}-body`
  let o = `<clipPath id="${clip}"><path d="${sil}"/></clipPath>`
  /** High pressure-suit liner collar hugging the neck. */
  const linerCollar = (top = 138) => path(`M${nx - nw - 2.5} ${top} L${nx - nw - 3} 156 Q${nx} 162 ${nx + nw + 3} 156 L${nx + nw + 2.5} ${top} Q${nx} ${top + 5} ${nx - nw - 2.5} ${top}Z`, ink(liner, LINE_THIN + 0.2))
    + path(`M${nx - nw - 2} ${top + 4} Q${nx} ${top + 9} ${nx + nw + 2} ${top + 4}`, stroke('#4a525e', 0.8))
    + path(`M${nx - nw - 2.5} ${top} Q${nx} ${top + 5} ${nx + nw + 2.5} ${top} Q${nx} ${top + 8} ${nx - nw - 2.5} ${top}Z`, { fill: '#000', opacity: 0.35 })
  const stripe = (sd: number) => path(`M${X(sd * 34)} 154 Q${X(sd * 56)} 158 ${X(sd * 78)} 168`, stroke(INK, 4.2)) + path(`M${X(sd * 34)} 154 Q${X(sd * 56)} 158 ${X(sd * 78)} 168`, stroke(dept, 2.6))
  const zipper = (y0: number, y1: number, xx = nx) => path(`M${xx} ${y0} V${y1}`, stroke(INK, 1.4)) + path(`M${xx} ${y0} V${y1}`, stroke('#c9d2dc', 2.6, { 'stroke-dasharray': '0.8 1.6', opacity: 0.8 }))
  const patch = (cx: number, cy: number) => circle(cx, cy, 6.5, ink(shade(suit, -0.45), LINE_THIN)) + circle(cx, cy, 4, stroke(dept, 1.6)) + path(`M${cx - 2.4} ${cy + 1.6} L${cx} ${cy - 2.6} L${cx + 2.4} ${cy + 1.6}`, stroke(dept, 1))
  const collarbones = () => path(taper([[nx - 2, 160], [nx - 10, 158], [nx - 20, 158.5]], 0.3, 1.2, 0.2), { fill: x.sl, opacity: 0.65 })
    + path(taper([[nx + 2, 160], [nx + 10, 158], [nx + 19, 158.5]], 0.3, 1.1, 0.2), { fill: x.sl, opacity: 0.65 })
    + path(`M${nx - 3} 163 Q${nx} 166 ${nx + 3} 163`, stroke(x.sl, 0.7, { opacity: 0.5 }))

  switch (x.p.suit) {
    case 0: { // flight suit, open collar
      o += path(sil, ink(suit))
      o += path(`M${nx - nw - 1} 146 L${nx} 178 L${nx + nw + 1} 146Z`, { fill: x.skin })
      o += path(`M${nx - nw - 1} 146 L${nx} 178 L${nx + nw + 1} 146 L${nx + nw - 2} 146 Q${nx + 2} 150 ${nx} 152 Q${nx - 2} 150 ${nx - nw + 2} 146Z`, { fill: x.skinShadow })
      o += collarbones()
      o += path(`M${nx - nw - 1} 146 L${nx} 178 L${nx + nw + 1} 146`, stroke(INK, LINE))
      for (const sd of [1, -1]) o += path(`M${nx + sd * (nw - 1)} 144 L${nx + sd * 31} 152 L${nx + sd * 17} 174 L${nx + sd * 2} 180Z`, ink(light))
      o += zipper(180, 202)
      o += stripe(1) + stripe(-1)
      o += patch(X(52), 184) + rect(X(-62), 182, 22, 6, { ...ink(shade(suit, 0.55), LINE_THIN), rx: 1 })
      o += seam(`M${X(-40)} 164 Q${X(-46)} 184 ${X(-44)} 202 M${X(40)} 164 Q${X(46)} 184 ${X(44)} 202`)
      break
    }
    case 1: { // EVA pressure suit with neck ring
      o += path(sil, ink(suit))
      o += linerCollar(136)
      for (const sd of [1, -1]) o += path(`M${nx + sd * 40} 166 Q${nx + sd * 64 * k} 160 ${nx + sd * 84 * k} 182`, stroke(dark, 3)) + seam(`M${nx + sd * 38} 170 Q${nx + sd * 62 * k} 164 ${nx + sd * 82 * k} 186`)
      o += ellipse(nx, 158, 36, 8.5, { fill: '#aab5c0', stroke: INK, 'stroke-width': LINE })
      o += ellipse(nx, 156.5, 29, 5.5, { fill: '#3a434d', stroke: INK, 'stroke-width': LINE_THIN })
      o += path(`M${nx - 34} 159 Q${nx} 168 ${nx + 34} 159`, stroke('#ffffff', 1, { opacity: 0.45 }))
      for (const dx of [-30, -15, 0, 15, 30]) o += circle(nx + dx, 162 - Math.abs(dx) * 0.08, 1.2, { fill: INK })
      o += rect(X(44), 174, 20, 12, { ...ink('#8e99a5', LINE_THIN), rx: 3 }) + circle(X(54), 180, 2.2, { fill: dept })
      o += rect(X(-30), 184, 22, 5, { fill: dept, stroke: INK, 'stroke-width': 0.8 })
      o += zipper(168, 202, nx - 2)
      break
    }
    case 2: { // mandarin-collar duty uniform
      o += path(sil, ink(suit))
      o += path(`M${nx - nw - 3} 136 L${nx - nw - 3} 156 Q${nx} 164 ${nx + nw + 3} 156 L${nx + nw + 3} 136 Q${nx} 142 ${nx - nw - 3} 136Z`, ink(dark))
      o += path(`M${nx - nw - 3} 136 Q${nx} 142 ${nx + nw + 3} 136 Q${nx} 146 ${nx - nw - 3} 136Z`, { fill: '#000', opacity: 0.35 })
      o += path(`M${nx + 6} 160 L${nx + 22} 202`, stroke(INK, 1.4)) + path(`M${nx + 7.5} 161 L${nx + 23.5} 202`, stroke(light, 0.7))
      for (const t of [0.15, 0.45, 0.75]) o += circle(nx + 6 + 16 * t + 3, 160 + 42 * t, 1.1, { fill: '#c9d2dc', stroke: INK, 'stroke-width': 0.5 })
      for (const sd of [1, -1]) {
        o += rect(nx + sd * (nw + 1) - 2, 142, 4, 4, { fill: dept, stroke: INK, 'stroke-width': 0.7 })
        o += path(`M${X(sd * 46)} 157 L${X(sd * 74)} 165 L${X(sd * 72)} 170 L${X(sd * 44)} 162Z`, ink(dept, LINE_THIN))
      }
      o += seam(`M${X(-36)} 166 Q${X(-42)} 186 ${X(-40)} 202`)
      break
    }
    case 3: { // lab coat over a liner
      const coat = '#eef1f4'
      o += path(sil, ink(coat))
      o += path(`M${nx - nw - 6} 150 L${nx} 196 L${nx + nw + 6} 150Z`, ink(liner, LINE_THIN))
      o += linerCollar(138)
      for (const sd of [1, -1]) o += path(`M${nx + sd * (nw + 2)} 148 L${nx + sd * 30} 156 L${nx + sd * 16} 202 L${nx + sd * 7} 202 L${nx + sd * 5} 188Z`, ink(shade(coat, -0.07)))
      o += rect(X(42), 184, 16, 16, ink(shade(coat, -0.04), LINE_THIN)) + rect(X(46), 178, 2.4, 10, { fill: dept, stroke: INK, 'stroke-width': 0.6 })
      o += rect(X(-58), 176, 14, 9, { ...ink(shade(dept, 0.5), 0.8), rx: 1.5 }) + rect(X(-56), 178, 10, 1.6, { fill: shade(dept, -0.4) })
      break
    }
    case 4: { // work vest over a liner
      o += path(sil, ink(suit))
      o += linerCollar(138)
      const vest = '#5c6470'
      for (const sd of [1, -1]) {
        o += path(`M${nx + sd * (nw + 4)} 152 L${nx + sd * 48 * k} 156 L${nx + sd * 62 * k} 202 L${nx + sd * 5} 202 L${nx + sd * 5} 172Z`, ink(vest))
        o += path(`M${nx + sd * 7} 186 L${nx + sd * 58 * k} 186`, stroke('#e9eef2', 3.6)) + path(`M${nx + sd * 7} 186 L${nx + sd * 58 * k} 186`, stroke(dept, 1.2))
        o += rect(nx + sd * 24 - 6, 192, 12, 9, ink(shade(vest, -0.2), 0.9))
      }
      o += rect(nx - 30, 164, 7, 13, { ...ink('#2b3038', 0.9), rx: 1.5 }) + circle(nx - 26.5, 167, 1, { fill: dept })
      o += zipper(160, 202, nx)
      break
    }
    default: { // pressure liner with harness
      o += path(sil, ink(shade(suit, -0.25)))
      o += path(`M${nx - nw - 2.5} 130 L${nx - nw - 3} 156 Q${nx} 163 ${nx + nw + 3} 156 L${nx + nw + 2.5} 130 Q${nx} 136 ${nx - nw - 2.5} 130Z`, ink(shade(suit, -0.1)))
      for (let i = -2; i <= 2; i++) o += path(`M${nx + i * 4.5} ${136} V${157 - Math.abs(i)}`, stroke(shade(suit, -0.35), 0.8))
      o += path(`M${nx - nw - 2.5} 130 Q${nx} 136 ${nx + nw + 2.5} 130 Q${nx} 140 ${nx - nw - 2.5} 130Z`, { fill: '#000', opacity: 0.35 })
      for (const sd of [1, -1]) o += path(`M${X(sd * 38)} 156 L${nx + sd * 8} 196`, stroke(INK, 6.4, { 'stroke-linecap': 'butt' })) + path(`M${X(sd * 38)} 156 L${nx + sd * 8} 196`, stroke('#3b4148', 4.4, { 'stroke-linecap': 'butt' }))
      o += rect(nx - 7, 188, 14, 12, { ...ink(dept, LINE_THIN), rx: 2 }) + rect(nx - 4, 192, 8, 4, { fill: '#2b3038' })
      o += stripe(1) + stripe(-1)
    }
  }
  // Hard-surface kit layered over every uniform except the lab coat.
  const sp = x.p.suit
  if (sp !== 3) {
    // Chamfered shoulder armour (EVA suits and security), or stiff shoulder boards (command, duty uniforms).
    const armour = sp === 1 || x.p.dept === 4
    for (const sd of [1, -1]) {
      if (armour) {
        const a: Pt[] = [[X(sd * 40), 158], [X(sd * 58), 156], [X(sd * 76), 163], [X(sd * 86), 176], [X(sd * 80), 184], [X(sd * 62), 172], [X(sd * 44), 168]]
        o += path(poly(a), ink(shade(suit, sd > 0 ? -0.2 : 0.05)))
        o += path(poly([[X(sd * 44), 163], [X(sd * 58), 160.5], [X(sd * 73), 166.5], [X(sd * 80), 176], [X(sd * 62), 167.5]]), { fill: shade(suit, sd > 0 ? -0.05 : 0.25) })
        o += path(`M${X(sd * 58)} 156 L${X(sd * 62)} 172`, stroke(seamC, 0.8))
        o += path(`M${X(sd * 66)} 165 l${sd * 8} 4`, stroke(dept, 2.2))
        if (sd < 0) o += path(`M${X(-41)} 158.5 L${X(-58)} 156.5 L${X(-75)} 163.5`, stroke('#ffffff', 1, { opacity: 0.45 }))
      } else if (sp === 2 || x.p.dept === 0) {
        const b: Pt[] = [[X(sd * 36), 155], [X(sd * 60), 158], [X(sd * 61), 163], [X(sd * 37), 160.5]]
        o += path(poly(b), ink(shade(suit, -0.35), LINE_THIN))
        for (let i = 0; i < (x.p.dept === 0 ? 3 : 1); i++) o += path(`M${X(sd * (52 - i * 4))} 158.4 L${X(sd * (52.5 - i * 4))} 162.4`, stroke('#e8c35a', 1.3))
      }
    }
    // Chest ID plate with department colour bar and a tiny barcode, catching the key light.
    const px = X(-30), py = 178
    if (sp !== 4) o += rect(px - 10, py - 4, 20, 9, { ...ink(shade(suit, -0.4), LINE_THIN), rx: 1.2 })
    if (sp !== 4) o += rect(px - 9, py - 3, 4, 7, { fill: dept })
    if (sp !== 4) for (let i = 0; i < 7; i++) o += path(`M${px - 3 + i * 1.6} ${py - 2.4} v${i % 3 === 0 ? 5.6 : 4.2}`, stroke('#c9d2dc', i % 2 ? 0.5 : 0.9, { opacity: 0.8 }))
    if (sp !== 4) o += path(`M${px - 9.6} ${py - 3.4} h18`, stroke('#ffffff', 0.6, { opacity: 0.4 }))
    // Panel seams and reinforced stitching on the sleeves.
    for (const sd of [1, -1]) o += path(`M${X(sd * 70)} 172 Q${X(sd * 80)} 186 ${X(sd * 84)} 202`, stroke(seamC, 0.7, { 'stroke-dasharray': '1.6 1.4', opacity: 0.8 }))
  }
  // Key light from the upper left: hard shadow down the right of the torso, cool rim on the right edge.
  o += `<g clip-path="url(#${clip})">`
  o += path(`M${X(-34)} 152 Q${X(-60)} 156 ${X(-82)} 172`, stroke(shade(suit, 0.45), 2.2, { opacity: 0.45 }))
  o += path(`M${X(30)} 140 L${X(58)} 158 Q${X(66)} 182 ${X(60)} 202 L${X(110)} 202 L${X(110)} 140Z`, { fill: '#0a0d18', opacity: 0.22 })
  o += path(`M${nx - nw - 4} 146 Q${nx} 158 ${nx + nw + 4} 146 L${nx + nw + 4} 150 Q${nx} 162 ${nx - nw - 4} 150Z`, { fill: '#000', opacity: 0.18 })
  o += path(smoothOpen(silPts.slice(7), 0.8), stroke(x.rim, 1.6, { opacity: 0.55, transform: 'translate(-1.2 1.2)' }))
  o += '</g>'
  return o
}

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
  // Realistic proportions: narrower, sharper eyes than the chibi default.
  // Anime-realist: tall enough to read the iris clearly, never round chibi eyes.
  return x.female ? { ...e, h: e.h * 1.02, w: e.w * 1.06 } : { ...e, h: e.h * 0.86, w: e.w * 1.03 }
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
  const irx = Math.min(w * 0.55, 6)
  const iry = Math.max(irx * 1.15, h * 0.9)
  const lash = '#231a1f'
  // Eye socket: a hard cel shadow under the brow ridge, deepest at the outer corner.
  let one = path(`M${f(-w - 1.5)} 0 C${f(-w * 0.5)} ${f(-h * up - 6)} ${f(w * 0.55)} ${f(-h * 1.3 + tilt - 6.5)} ${f(w + 3.5)} ${f(tilt - 0.5)} `
    + `C${f(w * 0.5)} ${f(-h * 1.28 + tilt - 0.5)} ${f(-w * 0.45)} ${f(-h * up - 0.5)} ${f(-w - 1.5)} 0Z`, { fill: x.skinShadow, opacity: 0.55 })
  one += `<clipPath id="${clip}"><path d="${shape}"/></clipPath>`
  one += path(shape, { fill: '#fbf8f4' })
  one += `<g clip-path="url(#${clip})">`
  one += ellipse(0.6, 0.4, irx, iry, { fill: `url(#${grad})`, stroke: shade(iris, -0.6), 'stroke-width': 0.8 })
  one += ellipse(0.6, 0.9, irx * 0.46, iry * 0.52, { fill: shade(iris, -0.78) })
  one += path(`M${-w - 2} ${-h * 1.4} H${w + 2} V${-h * 0.3 + tilt * 0.5} Q0 ${-h * 0.55} ${-w - 2} ${-h * 0.3}Z`, { fill: '#2a2030', opacity: e.heavy ? 0.4 : 0.22 })
  one += ellipse(0.6 - irx * 0.42, 0.4 - iry * 0.38, 1.7, 1.5, { fill: '#ffffff' })
  one += circle(0.6 + irx * 0.38, 0.4 + iry * 0.42, 0.85, { fill: '#ffffff', opacity: 0.85 })
  one += path(`M${-irx + 1} ${iry * 0.5} Q0.6 ${iry * 0.95} ${irx} ${iry * 0.4}`, stroke(shade(iris, 0.45), 1, { opacity: 0.7 }))
  one += '</g>'
  // Upper lash line as one pressure stroke: thin at the tear duct, heavy at the outer corner, lifting off in a flick.
  const lashPts: Pt[] = [[-w - 0.4, 0.8], [-w * 0.45, -h * (up - 0.25)], [w * 0.35, -h * 1.05 + tilt * 0.6], [w * 0.85, tilt - h * 0.35], [w + 2.4, tilt - 1.2]]
  one += path(taper(lashPts, 0.5, x.female ? 2.6 : 2.1, x.female ? 1.2 : 0.6), { fill: lash })
  if (x.female) one += path(taper([[w - 0.6, tilt - h * 0.5], [w + 1.4, tilt - h * 0.95], [w + 2.8, tilt - h * 1.2]], 1, 0.7, 0.1), { fill: lash })
  one += path(taper([[w * 0.05, h * 0.95], [w * 0.55, h * 0.88 + tilt * 0.5], [w * 0.98, tilt + h * 0.3]], 0.1, 0.9, 0.3), { fill: x.sl, opacity: 0.85 })
  if (e.heavy) one += path(topCurve, stroke(x.sl, 1, { transform: 'translate(0 1.6)', opacity: 0.6 }))
  // Double-eyelid crease (skipped for heavy monolids), plus the pink tear duct.
  if (!e.heavy && !e.crease) one += path(taper([[-w * 0.3, -h * 1.25 - 1.6], [w * 0.3, -h * 1.45 - 1.8 + tilt * 0.4], [w * 0.9, tilt - h * 0.85 - 1.3]], 0.1, 0.8, 0.2), { fill: x.sl, opacity: 0.55 })
  one += ellipse(-w + 0.9, 1, 1.1, 0.8, { fill: '#e0909a', opacity: 0.7 })
  if (e.crease) one += path(`M${f(-w * 0.5)} ${f(-h * 1.3 - 1.4)} Q${f(w * 0.2)} ${f(-h * 1.55 - 1.4)} ${f(w * 0.85)} ${f(tilt - h * 0.9 - 1.2)}`, stroke(x.sl, 0.9, { opacity: 0.6 }))

  let shut = path(taper([[-w, 0.6], [0, h * 0.4], [w + 1.5, tilt]], 0.4, 2, 0.8), { fill: lash })
  if (x.female) shut += path(`M${f(w + 0.6)} ${f(tilt)} l2.4 -1 M${f(w * 0.4)} ${f(h * 0.5)} l0.6 2 M${f(-w * 0.2)} ${f(h * 0.62)} l0.2 2`, stroke(lash, 1))

  const k = x.female ? 1.04 : 1
  // Each eye sits where the turn carries it and is squeezed by the local foreshortening.
  const place = (s: string, sd: number) => {
    const ex = C + sd * EYE_DX
    const kx = (x.W(ex + 1, EYE_Y) - x.W(ex - 1, EYE_Y)) / 2
    return `<g transform="translate(${f(x.W(ex, EYE_Y))} ${f(x.V(EYE_Y))}) scale(${f(sd * k * kx)} ${f(k * slopeOf(x.V, EYE_Y))})">${s}</g>`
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
  let one = path(smoothClosed([...top, ...bot.slice().reverse()], 0.6), { fill: col })
  // Hair flow: short strokes rise from the inner head, then lie flat toward the tail.
  for (let i = 0; i < 4; i++) {
    const [bx, by] = bot[i] ?? bot[0]
    const ang = i < 2 ? -1.15 : -0.55
    const len = 3.2 - i * 0.3
    one += path(taper([[bx - 0.4, by + 0.3], [bx + Math.cos(ang) * len * 0.5, by + Math.sin(ang) * len * 0.5], [bx + Math.cos(ang) * len, by + Math.sin(ang) * len]], 0.5, 0.45, 0), { fill: shade(col, -0.25), opacity: 0.85 })
  }
  one += path(taper(top.slice(3), 0.1, 0.5, 0), { fill: mix(col, x.skin, 0.4), opacity: 0.6 })
  return one + flipX(one)
}

/**
 * Noses are reduced to what a cel-shaded face shows: a hard-edged shadow down the side
 * of the bridge away from the key light (upper left), a nostril shadow and a tip mark.
 */
function nose(x: Ctx): string {
  const tipY = 116
  const sh = shade(x.skinShadow, -0.05)
  const NOSES = [
    { top: EYE_Y + 5, bulge: 2.6, wing: 2.2, tip: 0.8 },
    { top: EYE_Y - 1, bulge: 3.2, wing: 2.6, tip: 1 },
    { top: EYE_Y + 4, bulge: 3.6, wing: 4.2, tip: 1.2 },
    { top: EYE_Y - 3, bulge: 5.2, wing: 2.8, tip: 1.1 },
    { top: EYE_Y + 4, bulge: 3, wing: 3.2, tip: 1.4 },
    { top: EYE_Y + 6, bulge: 2.4, wing: 2, tip: 0.7 },
  ]
  const n = NOSES[x.p.nose]
  let o = path(`M${C + 1.2} ${n.top} Q${C + 1.2 + n.bulge} ${(n.top + tipY) / 2} ${C + 2.6} ${tipY - 0.6} L${C + 0.6} ${tipY + 0.2} Q${C + 1.6 + n.bulge * 0.4} ${(n.top + tipY) / 2 + 2} ${C + 1.2} ${n.top}Z`, { fill: sh })
  o += path(taper([[C - n.wing, tipY + 0.4], [C - n.wing * 0.3, tipY + 1.5], [C + n.wing * 0.6, tipY + 1]], 0.1, 1.1, 0.4), { fill: x.sl, opacity: 0.85 })
  o += path(taper([[C + 2.4, tipY - 2.6], [C + 2.2, tipY - 0.4], [C + 0.8, tipY + 0.6]], 0.1, n.tip, 0.2), { fill: x.sl })
  if (x.p.nose === 4 || x.p.nose === 5) o += ellipse(C - 0.6, tipY - 2.8, 1.4, 0.9, { fill: '#ffffff', opacity: 0.45 })
  return o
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
  const at = (s: string) => `<g transform="translate(${f(x.W(C, MOUTH_Y) + 1.5)} ${f(x.V(MOUTH_Y))}) scale(${f(kx)} ${f(slopeOf(x.V, MOUTH_Y))})">${s}</g>`
  const frames: string[] = []
  let rest = ''
  // Mouths are a broken pressure line plus the shadow under the lower lip.
  const CURVES: Pt[][] = [
    [[-mw, 0], [0, 0.7], [mw, 0]], [[-mw, -1], [0, 2], [mw, -1]], [[-mw, 0.2], [0, 0.3], [mw, 0.2]], [[-mw, 0], [0, 0.8], [mw, 0]],
    [[-mw, 0.6], [0, 1.2], [mw, -1.8]], [[-mw, 0.8], [0, -0.4], [mw, 0.8]],
  ]
  if (x.p.mouth === 6) {
    const d = `M${-mw} -1 Q0 0 ${mw} -1 Q${mw * 0.6} 5.5 0 6 Q${-mw * 0.6} 5.5 ${-mw} -1Z`
    const clip = `${x.uid}-grin`
    rest = `<clipPath id="${clip}"><path d="${d}"/></clipPath>` + path(d, { fill: inside })
      + `<g clip-path="url(#${clip})">${rect(-mw, -2, mw * 2, 3.2, { fill: '#fbf8f4' })}${ellipse(0, 6, mw * 0.6, 2.4, { fill: tongue })}</g>` + path(d, stroke(lineC, 1.1))
  } else {
    const c = CURVES[x.p.mouth]
    const at3 = (t: number): Pt => {
      const [p0, p1, p2] = c
      const u = 1 - t
      return [u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1]]
    }
    rest = path(taper([at3(0), at3(0.3), at3(0.62)], 0.2, x.p.mouth === 2 ? 1.1 : 1.5, 0.5), { fill: lineC })
    rest += path(taper([at3(0.72), at3(0.86), at3(1)], 0.5, 0.8, 0.1), { fill: lineC })
    rest += path(taper([[-mw * 0.45, 3.6], [0, 4.4], [mw * 0.45, 3.6]], 0.1, 1.3, 0.1), { fill: x.skinShadow })
    if (x.p.mouth === 3) rest += path(taper([[-mw * 0.6, 2.4], [0, 3.6], [mw * 0.6, 2.4]], 0.2, 2, 0.2), { fill: lip, opacity: 0.9 })
  }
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
    case 1: {
      let dots = ''
      for (let i = 0; i < 46; i++) dots += circle(C - 30 + ((i * 37) % 60), 112 + ((i * 23) % 26), 0.45, { fill: H, opacity: 0.35 })
      return `<g clip-path="url(#${x.uid}-head)"><clipPath id="${x.uid}-stb"><path d="${beard(0)}"/></clipPath>${path(beard(0), { fill: mix(H, x.skinShadow, 0.5), opacity: 0.22 })}<g clip-path="url(#${x.uid}-stb)">${dots}</g></g>`
    }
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

/** A headset ear cup in three-quarter view: shell, cushion ring, status light and seam. */
function earCup(cx: number, cy: number, sx: number, accent: string): string {
  let s = ellipse(cx, cy, 7.5 * sx, 11, inked('#2b3037'))
  s += ellipse(cx + 1.2 * sx, cy, 5 * sx, 8, { fill: '#39414a', stroke: '#14181d', 'stroke-width': 0.8 })
  s += path(`M${f(cx - 4 * sx)} ${cy - 7} Q${f(cx - 6.5 * sx)} ${cy} ${f(cx - 4 * sx)} ${cy + 7}`, stroke('#6d7884', 1, { opacity: 0.8 }))
  s += rect(cx - 1, cy - 3.5, 2, 7, { fill: accent, rx: 1, opacity: 0.9 })
  return s
}

/** Gear pieces on the near side of the head: drawn in screen space, not turned with the face. */
function gearNear(x: Ctx): string {
  const ex = C - x.g.cw + 1
  switch (x.p.gear) {
    case 1: return earCup(ex - 1, 104, 1, x.accent)
    case 7: {
      const ey = EYE_Y
      return rect(ex - 4, ey - 12, 8, 13, { ...inked('#3a414a', LINE_THIN), rx: 2 }) + circle(ex, ey - 8, 1.2, { fill: x.accent })
        + path(`M${ex + 3} ${ey - 6} L${ex + 10} ${ey - 5}`, stroke(INK, 2.6)) + path(`M${ex + 3} ${ey - 6} L${ex + 10} ${ey - 5}`, stroke('#7d8894', 1.2))
    }
    default: return ''
  }
}

function gear(x: Ctx): string {
  const rx = x.hrx + (x.p.hair === 7 ? 18 : x.p.hair >= 9 && x.p.hair <= 11 ? 2 : 0)
  const metal = '#3a4048'
  switch (x.p.gear) {
    case 1: {
      let s = path(`M${C - rx + 2} 96 C${C - rx - 4} 22 ${C + rx + 4} 22 ${C + rx + 1} 100`, stroke(INK, 6)) + path(`M${C - rx + 2} 96 C${C - rx - 4} 22 ${C + rx + 4} 22 ${C + rx + 1} 100`, stroke(metal, 3.6))
      s += earCup(C + rx + 1, 101, 0.8, x.accent)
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
    case 7: {
      // Single tactical HUD monocle over the near eye, on an arm from a temple module.
      const ex = C - EYE_DX
      const ey = EYE_Y
      let o = path(`M${C - x.g.cw + 4} ${ey - 5} L${ex - 11} ${ey - 4}`, stroke(INK, 2.6)) + path(`M${C - x.g.cw + 4} ${ey - 5} L${ex - 11} ${ey - 4}`, stroke('#7d8894', 1.2))
      const lens = `M${ex - 12} ${ey - 8} L${ex + 10} ${ey - 9} L${ex + 12} ${ey + 3} L${ex - 10} ${ey + 6} Z`
      o += path(lens, { fill: x.accent, 'fill-opacity': 0.22, stroke: INK, 'stroke-width': 1.5, 'stroke-linejoin': 'round' })
      o += path(`M${ex - 7} ${ey - 1} h5 M${ex - 4.5} ${ey - 3.5} v5 M${ex + 3} ${ey - 5} h6 M${ex + 3} ${ey - 3} h4`, stroke(x.accent, 0.7, { opacity: 0.95 }))
      o += path(`M${ex - 10} ${ey - 6.5} L${ex + 2} ${ey - 7.4}`, stroke('#ffffff', 1, { opacity: 0.6 }))
      return o
    }
    default: return ''
  }
}

// ------------------------------------------------------------ assemble


// ------------------------------------------------------------ assemble

export function paintHuman(p: Record<string, number>, female: boolean, uid: string, threeQuarter = false): string {
  const g0 = FACES[p.face]
  const g: FaceGeo = female
    ? { ...g0, jw: g0.jw + 0.5, chw: Math.max(9, g0.chw + 3.5), cy: g0.cy - 1 }
    : { ...g0, cw: g0.cw + 1, jw: g0.jw + 3.5, chw: g0.chw + 7 }
  const skin = opt('skin', p.skin).c!
  const hair = opt('hairColor', p.hairColor).c!
  const bg = opt('bg', p.bg)
  const W: XMap = threeQuarter ? turnMap(C, 92, g.cw + 9, 58, YAW) : (xx) => xx
  const x: Ctx = {
    p, female, uid, g, skin, hair, W,
    skinShadow: mix(shade(skin, -0.2), '#7a4a9a', 0.08),
    line: shade(skin, -0.4),
    accent: bg.c2!,
    bg: bg.c!,
    suit: opt('suitColor', p.suitColor).c!,
    hrx: g.tw + 8,
    hl: mix(shade(hair, -0.6), INK, 0.45),
    sl: shade(skin, -0.62),
    dept: opt('dept', p.dept ?? 0).c!,
    rim: mix(bg.c2!, '#e8f6ff', 0.45),
    V: knotMap(ADULT),
  }
  const iris = opt('eyeColor', p.eyeColor).c!
  const tw = g.tw
  // Three-quarter head = the frontal face carried round by the turn, plus the side of
  // the skull and the near jaw corner it uncovers on the viewer's left.
  // One clean three-quarter silhouette: the far side follows the turned frontal face
  // (brow, cheekbone, jaw), the near side shows the full width of the skull, the ear
  // line and a long jaw running from below the ear to a chin just right of centre.
  const Wp = (q: Pt): Pt => [W(q[0], q[1]), q[1]]
  const jawSoft = female ? 1.5 : 0
  const rightSide: Pt[] = [[C + tw * 0.74, 41], [C + tw + 3, 60], [C + g.cw, 90], [C + g.cw - 2, 106], [C + g.jw + jawSoft, 121], [C + g.chw + 2.5, g.cy - 4.5], [C + g.chw * 0.5, g.cy - 0.9]]
  // Front view: one symmetric face. Three-quarter view: see below.
  const outline: Pt[] = !threeQuarter ? [[C, 38], ...rightSide, [C, g.cy], ...mx(rightSide).reverse()] : [
    Wp([C, 38]), Wp([C + tw * 0.74, 41]), Wp([C + tw + 3, 60]), Wp([C + g.cw, 90]), Wp([C + g.cw - 2, 106]),
    Wp([C + g.jw + jawSoft, 121]), Wp([C + g.chw, g.cy - 3]), Wp([C, g.cy]), Wp([C - g.chw - 2, g.cy - 2.5]),
    [C - g.jw + 2 - jawSoft, 126], [C - g.cw + 5, 118], [C - g.cw, 104], [C - g.cw - 1, 88], [C - tw - 3, 60], [C - tw * 0.74, 41],
  ]
  const face = smoothClosed(outline, 0.85)
  const hairL = hairLayers(x)
  const eye = eyes(x)
  const mk = marks(x)
  const nw = female ? 9 : 11.5
  const nx = C + 2
  const skinInk = (fill: string, w = LINE) => ({ fill, stroke: x.sl, 'stroke-width': w, 'stroke-linejoin': 'round' })
  const warp = (str: string) => warpSvg(str, W)
  // Heads sit at realistic size on the neck: scale the head layers about the chin.
  const HEAD = (inner: string) => `<g transform="translate(${C + 4} 138) scale(0.9) translate(${-C - 4} -138)">${inner}</g>`
  const layer = (name: string, inner: string) => `<g class="layer-${name}" data-layer="${name}">${inner}</g>`

  // --- layer-hair-back
  const R = (str: string) => warpSvg(str, (xx) => xx, x.V)
  const hairBack = HEAD(R(hairL.back))

  // --- layer-body: neck (sternocleidomastoid hint, chin shadow), shoulders and uniform
  let bodyL = path(`M${nx - nw} 112 L${nx - nw - 1.5} 160 L${nx + nw + 1.5} 160 L${nx + nw} 112Z`, skinInk(skin))
  bodyL += path(`M${nx - nw} 112 L${nx - nw} 134 Q${nx} ${g.cy + 4} ${nx + nw} 128 L${nx + nw} 112Z`, { fill: x.skinShadow })
  bodyL += path(`M${nx + nw - 4} 128 L${nx + nw + 1.5} 160 L${nx + nw - 3} 160Z`, { fill: x.skinShadow })
  bodyL += path(taper([[nx - nw + 3, 132], [nx - 3, 146], [nx - 1, 156]], 0.1, 1, 0.2), { fill: x.sl, opacity: 0.55 })
  bodyL += path(`M${nx - nw - 1} 140 Q${nx - nw - 0.5} 150 ${nx - nw - 1.5} 158`, stroke(x.rim, 1.1, { opacity: 0.5 }))
  bodyL += body(x)

  // --- layer-head
  let head = ''
  head += `<defs><linearGradient id="${uid}-iris" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${shade(iris, -0.55)}"/><stop offset="0.5" stop-color="${iris}"/><stop offset="1" stop-color="${shade(iris, 0.4)}"/></linearGradient></defs>`
  head += `<clipPath id="${uid}-head"><path d="${face}"/></clipPath>`
  head += path(face, skinInk(skin, LINE))
  // near ear, with its inner shadow
  const ex = C - g.cw + 1
  let ear = ellipse(ex, 105, 5.2, 8.8, skinInk(skin))
  ear += path(`M${ex + 1} 99 Q${ex - 2.4} 104 ${ex + 0.6} 110 Q${ex + 2.4} 104 ${ex + 1} 99Z`, { fill: x.skinShadow })
  ear += path(taper([[ex - 2.6, 99], [ex - 3.4, 105], [ex - 1.8, 111]], 0.2, 0.9, 0.2), { fill: x.sl, opacity: 0.8 })
  // Ears sit behind the face outline; the front view shows both (the far one in shadow).
  if (!threeQuarter) head = head.replace(`<clipPath id="${uid}-head">`, `${ear}${flipX(ear.replace(`fill="${skin}"`, `fill="${mix(skin, x.skinShadow, 0.5)}"`))}<clipPath id="${uid}-head">`)
  else head += ear
  // Cel shading for a key light at the upper left: hard shadow down the far cheek and jaw,
  // cast shadow under the fringe, cool rim light on the far edge.
  head += `<g clip-path="url(#${uid}-head)">`
  let lowerShade = ''
  lowerShade += warp(path(`M${C + g.cw + 4} 66 L${C + g.cw - 2} 84 Q${C + g.cw - 6} 98 ${C + g.cw - 3} 108 Q${C + g.jw + 2} 120 ${C + g.chw + 6} ${g.cy - 1} L${C + g.chw + 8} ${g.cy + 8} L${C + 70} ${g.cy + 8} L${C + 70} 66Z`, { fill: x.skinShadow }))
  // Shadow under the jaw on the near side and in the cheek hollow below the cheekbone.
  const hollow = path(taper([[C - g.cw + 6, 108], [C - g.cw + 9, 115], [C - g.jw + 4, 121]], 0.1, 1.3, 0.1), { fill: x.skinShadow })
  if (threeQuarter) {
    lowerShade += path(`M${C - g.cw + 4} 119 Q${C - g.jw} 128 ${W(C - g.chw - 2, g.cy - 2.5)} ${g.cy} L${C - g.cw} ${g.cy + 6}Z`, { fill: x.skinShadow, opacity: 0.8 })
    if (!female) lowerShade += hollow
  } else if (!female) lowerShade += flipX(hollow)
  lowerShade += warp(path(`M${C - 3} ${g.cy - 6} Q${C + 6} ${g.cy - 2} ${C + g.chw + 2} ${g.cy - 6}`, stroke(shade(skin, 0.18), 1.4, { opacity: 0.6 })))
  head += lowerShade
  if (hairL.shadow) head += path(warpPath(hairL.shadow, W), { fill: x.skinShadow, transform: 'translate(2.2 4.8)' })
  head += warp(path(`M${C - EYE_DX - 10} ${EYE_Y - 9} Q${C - EYE_DX} ${EYE_Y - 13} ${C - EYE_DX + 10} ${EYE_Y - 9} L${C - EYE_DX + 10} ${EYE_Y - 6} Q${C - EYE_DX} ${EYE_Y - 9} ${C - EYE_DX - 10} ${EYE_Y - 6}Z`, { fill: x.skinShadow, opacity: 0.5 }))
  if (female) head += warp(ellipse(C - 20, 117, 6, 3, { fill: '#ff8090', opacity: 0.16 }) + ellipse(C + 20, 117, 5, 2.6, { fill: '#ff8090', opacity: 0.1 }))
  head += warp(mk.under + ageLines(x))
  head += `<clipPath id="${uid}-rim"><rect x="${C + 14}" y="60" width="80" height="100"/></clipPath><g clip-path="url(#${uid}-rim)">${path(face, stroke(x.rim, 2.2, { opacity: 0.55, transform: 'translate(-1.4 0)' }))}</g>`
  head += '</g>'
  // Jawline with pen pressure: swells under the far jaw and lifts off at the chin.
  const jawLine = warp(path(taper([[C + g.cw - 2, 108], [C + g.jw, 121], [C + g.chw, g.cy - 3], [C - 2, g.cy]], 0.3, 2.4, 0.6), { fill: x.sl }))
  head += jawLine
  head += `<g transform="translate(1.2 0)">${warp(nose(x))}</g>`
  let headB = ''
  const eyesG = `<g class="op-eyes"><g data-f="open">${eye.open}</g><g data-f="closed" display="none">${eye.closed}</g></g>`
  headB += warp(brows(x) + mk.over)
  const beard = warp(facialHair(x))
  headB += beard
  const mf = mouth(x)
  // Speaking moves the jaw: each open-mouth frame carries a copy of the lower face
  // (skin, cel shadows, jawline, beard) stretched down from just under the nose, so the
  // chin drops and the cheeks lengthen with the mouth instead of the mouth opening on a fixed face.
  const Y0 = x.V(119.5)
  const YC = x.V(g.cy)
  const lower = (i: number) => R(path(face, skinInk(skin, LINE)) + `<g clip-path="url(#${uid}-head)">${lowerShade}</g>` + jawLine + beard.replace(new RegExp(`${uid}-stb`, 'g'), `${uid}-stb${i}`))
  const DROP = [0, 1.3, 3, 2.1]
  const jaw = (i: number) => {
    if (!DROP[i]) return ''
    const k = 1 + DROP[i] / (YC - Y0)
    return `<g clip-path="url(#${uid}-jaw)"><g transform="translate(0 ${f(Y0)}) scale(1 ${f(k)}) translate(0 ${f(-Y0)})">${lower(i)}</g></g>`
  }
  // The jaw clip lives outside the animated group: frame switching must never touch it.
  const jawClip = `<defs><clipPath id="${uid}-jaw"><rect x="0" y="${f(Y0)}" width="200" height="${f(200 - Y0)}"/></clipPath></defs>`
  const mouthG = jawClip + `<g class="op-mouth">`
    + `${mf.map((m, i) => `<g data-f="${i}"${i ? ' display="none"' : ''}>${jaw(i)}${m}</g>`).join('')}</g>`

  // --- layer-hair-front: hair over the uncovered side of the skull, then the turned fringe
  let hf = ''
  if (threeQuarter && p.hair !== 0 && p.hair !== 16) {
    const rx = x.hrx
    const sideHair = p.hair === 1 ? mix(hair, skin, 0.35) : p.hair === 5 ? mix(hair, skin, 0.55) : hair
    hf += path(smoothOpen([[C - tw + 8, 50], [C - rx - 1, 70], [C - rx + 1, 94], [C - g.cw + 5, 97], [C - tw + 5, 82], [C - tw + 9, 60]], 0.7), { fill: sideHair, stroke: x.hl, 'stroke-width': LINE, 'stroke-linejoin': 'round' })
    hf += path(taper([[C - rx + 3, 72], [C - rx + 4, 84], [C - g.cw + 4, 94]], 0.1, 0.9, 0.1), { fill: x.hl, opacity: 0.7 })
  }
  hf += warp(hairL.front + braids(x))

  let s = layer('bg', backdrop(x)) + ZOOM
  s += layer('hair-back', hairBack)
  s += layer('body', bodyL)
  s += layer('head', HEAD(R(head) + eyesG + R(headB) + mouthG))
  s += layer('hair-front', HEAD(R(hf)))
  s += layer('gear', HEAD(R(warp(gear(x)) + gearNear(x))))
  s += layer('fx', fxLayer(uid, x.accent, C + 4, 92, x.dept))
  return s + '</g>'
}

/** Pull the figure a little closer than the 200 x 200 drawing grid. */
export const ZOOM = '<g transform="translate(100 106) scale(1.1) translate(-100 -100)">'
