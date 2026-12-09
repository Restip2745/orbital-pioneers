/** Small SVG and colour helpers shared by the human and robot portrait painters. */

export type Pt = [number, number]

/** Line-art colour and widths (clean anime-style line weights), shared by every layer. */
export const INK = '#1d1a24'
export const LINE = 1.7
export const LINE_THIN = 1.1

export function f(n: number): string {
  return (Math.round(n * 10) / 10).toString()
}

/** Catmull-Rom through points as cubic segments; the caller has already moved to pts[0]. */
export function curveThrough(pts: Pt[], closed = false, tension = 1): string {
  const n = pts.length
  let d = ''
  const last = closed ? n : n - 1
  for (let i = 0; i < last; i++) {
    const p0 = pts[closed ? (i - 1 + n) % n : Math.max(0, i - 1)]
    const p1 = pts[i]
    const p2 = pts[(i + 1) % n]
    const p3 = pts[closed ? (i + 2) % n : Math.min(n - 1, i + 2)]
    const t = tension / 6
    const c1: Pt = [p1[0] + (p2[0] - p0[0]) * t, p1[1] + (p2[1] - p0[1]) * t]
    const c2: Pt = [p2[0] - (p3[0] - p1[0]) * t, p2[1] - (p3[1] - p1[1]) * t]
    d += ` C${f(c1[0])} ${f(c1[1])} ${f(c2[0])} ${f(c2[1])} ${f(p2[0])} ${f(p2[1])}`
  }
  return d
}

export function smoothClosed(pts: Pt[], tension = 1): string {
  return `M${f(pts[0][0])} ${f(pts[0][1])}${curveThrough(pts, true, tension)}Z`
}

export function smoothOpen(pts: Pt[], tension = 1): string {
  return `M${f(pts[0][0])} ${f(pts[0][1])}${curveThrough(pts, false, tension)}`
}

export function poly(pts: Pt[]): string {
  return 'M' + pts.map((p) => `${f(p[0])} ${f(p[1])}`).join(' L') + 'Z'
}

/** Mirror x around the portrait's centre line (x = 100). */
export function mx(pts: Pt[]): Pt[] {
  return pts.map(([x, y]) => [200 - x, y])
}

/** Wrap markup so it is drawn mirrored onto the other side of the face. */
export function mirrored(inner: string): string {
  return `<g transform="matrix(-1 0 0 1 200 0)">${inner}</g>`
}

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '')
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]
}

function rgbToHex(r: number, g: number, b: number): string {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')
  return `#${c(r)}${c(g)}${c(b)}`
}

/** Mix two colours; t = 0 gives a, t = 1 gives b. */
export function mix(a: string, b: string, t: number): string {
  const [r1, g1, b1] = hexToRgb(a)
  const [r2, g2, b2] = hexToRgb(b)
  return rgbToHex(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t)
}

/** Positive amount lightens toward white, negative darkens toward a warm black. */
export function shade(c: string, amt: number): string {
  return amt >= 0 ? mix(c, '#ffffff', amt) : mix(c, '#1a1210', -amt)
}

export function attrs(a: Record<string, string | number | undefined>): string {
  return Object.entries(a)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${k}="${typeof v === 'number' ? f(v) : v}"`)
    .join(' ')
}

export function path(d: string, a: Record<string, string | number | undefined> = {}): string {
  return `<path d="${d}" ${attrs(a)}/>`
}

export function circle(cx: number, cy: number, r: number, a: Record<string, string | number | undefined> = {}): string {
  return `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r)}" ${attrs(a)}/>`
}

export function ellipse(cx: number, cy: number, rx: number, ry: number, a: Record<string, string | number | undefined> = {}): string {
  return `<ellipse cx="${f(cx)}" cy="${f(cy)}" rx="${f(rx)}" ry="${f(ry)}" ${attrs(a)}/>`
}

export function rect(x: number, y: number, w: number, h: number, a: Record<string, string | number | undefined> = {}): string {
  return `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" ${attrs(a)}/>`
}

/** Ink outline attributes for a filled comic shape. */
export function inked(fill: string, w = LINE): Record<string, string | number> {
  return { fill, stroke: INK, 'stroke-width': w, 'stroke-linejoin': 'round' }
}

export function stroke(color: string, w: number, extra: Record<string, string | number> = {}): Record<string, string | number> {
  return { fill: 'none', stroke: color, 'stroke-width': w, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', ...extra }
}
