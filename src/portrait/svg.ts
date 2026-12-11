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

// ------------------------------------------------------------ 3/4 view warp

const ARGS: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 }

/**
 * Re-map every x coordinate of a path through W (y is kept), converting relative
 * commands to absolute on the way. Used to turn a frontal drawing into a 3/4 view.
 */
export type XMap = (x: number, y: number) => number

/** Optional vertical remap applied together with the x warp (used to set adult head proportions). */
export type YMap = (y: number) => number
const ID_Y: YMap = (y) => y

/** Piecewise-linear monotone map through knots [[in, out], ...] (sorted by in). */
export function knotMap(k: Pt[]): YMap {
  return (y) => {
    if (y <= k[0][0]) return k[0][1] + (y - k[0][0])
    for (let i = 1; i < k.length; i++) {
      if (y <= k[i][0]) {
        const [a0, b0] = k[i - 1], [a1, b1] = k[i]
        return b0 + ((y - a0) * (b1 - b0)) / (a1 - a0)
      }
    }
    const l = k[k.length - 1]
    return l[1] + (y - l[0])
  }
}

export function slopeOf(V: YMap, y: number): number {
  return (V(y + 1) - V(y - 1)) / 2
}

export function warpPath(d: string, W: XMap, V: YMap = ID_Y): string {
  const toks = d.match(/[MmLlHhVvCcSsQqTtAaZz]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/g) ?? []
  let i = 0
  let cx = 0, cy = 0, sx = 0, sy = 0
  let cmd = ''
  const out: string[] = []
  const num = () => Number(toks[i++])
  while (i < toks.length) {
    if (/[A-Za-z]/.test(toks[i])) cmd = toks[i++]
    else if (cmd === 'M') cmd = 'L'
    else if (cmd === 'm') cmd = 'l'
    const up = cmd.toUpperCase()
    const rel = cmd !== up
    if (up === 'Z') { out.push('Z'); cx = sx; cy = sy; continue }
    const n = ARGS[up]
    if (n === undefined || i + n > toks.length) break
    const a = Array.from({ length: n }, num)
    const ax = (v: number) => (rel ? cx + v : v)
    const ay = (v: number) => (rel ? cy + v : v)
    switch (up) {
      case 'M': case 'L': case 'T': {
        const x = ax(a[0]), y = ay(a[1])
        out.push(`${up}${f(W(x, y))} ${f(V(y))}`)
        cx = x; cy = y
        if (up === 'M') { sx = x; sy = y }
        break
      }
      case 'H': { const x = ax(a[0]); out.push(`L${f(W(x, cy))} ${f(V(cy))}`); cx = x; break }
      case 'V': { const y = rel ? cy + a[0] : a[0]; out.push(`L${f(W(cx, y))} ${f(V(y))}`); cy = y; break }
      case 'C': case 'S': case 'Q': {
        const pts: string[] = []
        for (let k = 0; k < n; k += 2) pts.push(`${f(W(ax(a[k]), ay(a[k + 1])))} ${f(V(ay(a[k + 1])))}`)
        const x = ax(a[n - 2]), y = ay(a[n - 1])
        out.push(up + pts.join(' '))
        cx = x; cy = y
        break
      }
      case 'A': {
        const x = ax(a[5]), y = ay(a[6])
        const mid = (cx + x) / 2
        const my = (cy + y) / 2
        const k = Math.abs(W(mid + a[0], my) - W(mid - a[0], my)) / Math.max(0.001, 2 * a[0])
        out.push(`A${f(a[0] * k)} ${f(a[1] * slopeOf(V, my))} ${a[2]} ${a[3]} ${a[4]} ${f(W(x, y))} ${f(V(y))}`)
        cx = x; cy = y
        break
      }
    }
  }
  return out.join(' ')
}

/** Apply warpPath and the same x mapping to circles, ellipses, rects and rotate() centres in a markup string. */
export function warpSvg(svg: string, W: XMap, V: YMap = ID_Y): string {
  return svg
    .replace(/ d="([^"]*)"/g, (_, d) => ` d="${warpPath(d, W, V)}"`)
    .replace(/<circle cx="([-\d.]+)" cy="([-\d.]+)"/g, (_, cx, cy) => `<circle cx="${f(W(+cx, +cy))}" cy="${f(V(+cy))}"`)
    .replace(/<ellipse cx="([-\d.]+)" cy="([-\d.]+)" rx="([-\d.]+)" ry="([-\d.]+)"/g, (_, cx, cy, rx, ry) => {
      const a = W(+cx - +rx, +cy), b = W(+cx + +rx, +cy)
      return `<ellipse cx="${f((a + b) / 2)}" cy="${f(V(+cy))}" rx="${f(Math.max(0.3, Math.abs(b - a) / 2))}" ry="${f(+ry * slopeOf(V, +cy))}"`
    })
    .replace(/<rect x="([-\d.]+)" y="([-\d.]+)" width="([-\d.]+)" height="([-\d.]+)"/g, (_, x, y, w, h) => {
      const my = +y + +h / 2
      const a = W(+x, my), b = W(+x + +w, my)
      const y0 = V(+y), y1 = V(+y + +h)
      return `<rect x="${f(Math.min(a, b))}" y="${f(y0)}" width="${f(Math.max(0.3, Math.abs(b - a)))}" height="${f(Math.max(0.3, y1 - y0))}"`
    })
    .replace(/rotate\(([-\d.]+) ([-\d.]+) ([-\d.]+)\)/g, (_, r, cx, cy) => `rotate(${r} ${f(W(+cx, +cy))} ${f(V(+cy))})`)
}

/** Mirror a markup string across x = 100 by rewriting its coordinates (no transform, so it can still be warped). */
export function flipX(svg: string): string {
  return warpSvg(svg, (x) => 200 - x)
}

/**
 * Frontal x -> x seen with the head turned by yaw radians. The head is an ellipsoid
 * (half-width a, half-height b, depth a) centred on (cx, cy): points on its front move
 * with the turn, points on its outline stay put, so the frontal silhouette still fits.
 */
export function turnMap(cx: number, cy: number, a: number, b: number, yaw: number): XMap {
  const co = Math.cos(yaw)
  const si = Math.sin(yaw)
  return (x: number, y: number) => {
    const dx = x - cx
    const dy = y - cy
    const s = Math.sqrt(Math.max(0, 1 - (dx / a) ** 2 - (dy / b) ** 2))
    return cx + dx * (co + (1 - co) * (1 - s)) + a * s * si
  }
}

// ------------------------------------------------------------ tapered strokes

/** Sample a Catmull-Rom curve through pts into n+1 points. */
export function sampleCurve(pts: Pt[], n = 16): Pt[] {
  const out: Pt[] = []
  const segs = pts.length - 1
  for (let i = 0; i <= n; i++) {
    const u = (i / n) * segs
    const k = Math.min(segs - 1, Math.floor(u))
    const t = u - k
    const p0 = pts[Math.max(0, k - 1)], p1 = pts[k], p2 = pts[k + 1], p3 = pts[Math.min(pts.length - 1, k + 2)]
    const t2 = t * t, t3 = t2 * t
    const c = (a: number, b: number, cc: number, d: number) => 0.5 * (2 * b + (-a + cc) * t + (2 * a - 5 * b + 4 * cc - d) * t2 + (-a + 3 * b - 3 * cc + d) * t3)
    out.push([c(p0[0], p1[0], p2[0], p3[0]), c(p0[1], p1[1], p2[1], p3[1])])
  }
  return out
}

/**
 * A brush stroke with pen pressure: a filled outline along the curve through pts whose
 * width goes w0 -> wm (middle) -> w1, so lines start thin, swell and lift off.
 */
export function taper(pts: Pt[], w0: number, wm: number, w1: number, n = 18): string {
  const c = sampleCurve(pts, n)
  const left: Pt[] = []
  const right: Pt[] = []
  for (let i = 0; i < c.length; i++) {
    const a = c[Math.max(0, i - 1)], b = c[Math.min(c.length - 1, i + 1)]
    let nx = -(b[1] - a[1]), ny = b[0] - a[0]
    const len = Math.hypot(nx, ny) || 1
    nx /= len; ny /= len
    const t = i / (c.length - 1)
    const w = t < 0.5 ? w0 + (wm - w0) * (t / 0.5) : wm + (w1 - wm) * ((t - 0.5) / 0.5)
    const h = w / 2
    left.push([c[i][0] + nx * h, c[i][1] + ny * h])
    right.push([c[i][0] - nx * h, c[i][1] - ny * h])
  }
  return poly([...left, ...right.reverse()])
}
