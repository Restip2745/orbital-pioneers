/**
 * Status-effect layer shared by humans and robots. Every effect is in the SVG from the
 * start, hidden; the game (or the test page) switches them with setPortraitFx().
 */
import { INK, circle, f, path, rect, stroke } from './svg'

export const FX: [string, string][] = [
  ['warn', '警示框'], ['scan', '掃描線'], ['hypoxia', '缺氧'], ['injured', '受傷'], ['static', '訊號干擾'], ['helmet', '頭盔'],
]

/** Effects are drawn inside the zoomed figure group, so full-frame overlays reach past 0..200. */
export function fxLayer(uid: string, accent: string, headX = 103, headY = 92, stripe = '#c8483e', withHelmet = true): string {
  const g = (name: string, inner: string) => `<g data-fx="${name}" display="none">${inner}</g>`
  const full = (a: Record<string, string | number>) => rect(-20, -20, 240, 240, a)
  let s = ''
  // Red alert frame with corner ticks and a label.
  s += g('warn', rect(-2, -2, 204, 204, { fill: 'none', stroke: '#ff4d4d', 'stroke-width': 5, opacity: 0.85 })
    + path('M-2 22 L22 -2 M178 -2 L202 22', stroke('#ff4d4d', 3))
    + rect(4, 150, 46, 14, { fill: '#ff4d4d', rx: 2 })
    + `<text x="27" y="160.5" text-anchor="middle" font-size="9" font-weight="700" fill="#2a0000" font-family="'Noto Sans TC',sans-serif">⚠ 警告</text>`)
  // CRT scanlines with a bright sweep.
  let lines = ''
  for (let y = -16; y < 220; y += 3) lines += `M-20 ${y}H220`
  s += g('scan', path(lines, stroke('#000000', 1, { opacity: 0.22, 'stroke-linecap': 'butt' }))
    + `<defs><linearGradient id="${uid}-sweep" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${accent}" stop-opacity="0"/><stop offset="1" stop-color="${accent}" stop-opacity="0.35"/></linearGradient></defs>`
    + rect(-20, 40, 240, 30, { fill: `url(#${uid}-sweep)` }) + path('M-20 70H220', stroke(accent, 1, { opacity: 0.6 })))
  // Hypoxia: cold tint, dark vignette, O2 readout.
  s += g('hypoxia', full({ fill: '#3a6cff', opacity: 0.16 })
    + `<defs><radialGradient id="${uid}-vig"><stop offset="0.55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.7"/></radialGradient></defs>`
    + full({ fill: `url(#${uid}-vig)` })
    + `<text x="8" y="160" font-size="10" font-weight="700" fill="#8fb4ff" font-family="'JetBrains Mono',Consolas,monospace">O₂ 14%</text>`)
  // Injured: red vignette and an erratic vital-sign trace.
  s += g('injured', `<defs><radialGradient id="${uid}-red"><stop offset="0.5" stop-color="#ff0000" stop-opacity="0"/><stop offset="1" stop-color="#b00000" stop-opacity="0.55"/></radialGradient></defs>`
    + full({ fill: `url(#${uid}-red)` })
    + path('M4 170 H40 L44 160 L48 182 L52 166 L56 170 H76 L80 164 L83 176 L86 170 H120', stroke('#ff6b6b', 1.6))
    + `<text x="8" y="158" font-size="8" font-weight="700" fill="#ffb0b0" font-family="'Noto Sans TC',sans-serif">生命徵象異常</text>`)
  // Signal interference: offset colour bars and noise.
  let bars = ''
  for (const [y, h, dx, c] of [[34, 5, 8, '#5fe1ff'], [78, 3, -10, '#ff4fa0'], [112, 7, 12, '#ffffff'], [150, 4, -6, '#5fe1ff']] as [number, number, number, string][]) {
    bars += rect(-20 + dx, y, 240, h, { fill: c, opacity: 0.28 })
  }
  for (let i = 0; i < 40; i++) bars += rect((i * 53) % 200, (i * 97) % 200, 3 + (i % 4), 1, { fill: '#ffffff', opacity: 0.4 })
  s += g('static', bars + full({ fill: '#000', opacity: 0.12 }))
  // A robot whose head already is a helmet gets an empty helmet group.
  s += g('helmet', withHelmet ? helmet(uid, accent, stripe, headX, headY) : '')
  return s
}

/**
 * EVA space-suit helmet worn over a head: glossy dome with a department stripe, a metal
 * visor rim around clear glass (the face shows through), hinge pivots, a suit valve,
 * a comms port and a bolted neck ring.
 */
function helmet(uid: string, accent: string, stripe: string, hx: number, hy: number): string {
  const P = (pts: [number, number][]) => pts.map(([a, b]) => `${f(hx + a)} ${f(hy + b)}`)
  const [o1, o2, o3, o4, o5, o6, o7] = P([[-62, 44], [-70, -34], [-38, -70], [0, -70], [38, -70], [70, -34], [62, 44]])
  const dome = `M${o1} C${o2} ${o3} ${o4} C${o5} ${o6} ${o7} L${P([[52, 64]])} L${P([[-52, 64]])}Z`
  const visor = (k: number) => {
    const q = (a: number, b: number) => `${f(hx + a * k)} ${f(hy + 2 + (b - 2) * k)}`
    return `M${q(-45, -8)} Q${q(-43, -46)} ${q(0, -48)} Q${q(43, -46)} ${q(45, -8)} L${q(43, 32)} Q${q(37, 58)} ${q(0, 60)} Q${q(-37, 58)} ${q(-43, 32)}Z`
  }
  const metal = `url(#${uid}-hlm)`
  let s = `<defs><radialGradient id="${uid}-hld" cx="0.32" cy="0.22" r="0.9"><stop offset="0" stop-color="#ffffff"/><stop offset="0.45" stop-color="#d8dee5"/><stop offset="1" stop-color="#8d98a4"/></radialGradient>`
  s += `<linearGradient id="${uid}-hlm" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#eef2f6"/><stop offset="0.5" stop-color="#c3cad2"/><stop offset="1" stop-color="#6f7a86"/></linearGradient>`
  s += `<clipPath id="${uid}-hlc"><path d="${dome}"/></clipPath></defs>`
  // dome with the visor opening cut out
  s += path(dome + visor(1.12), { fill: `url(#${uid}-hld)`, 'fill-rule': 'evenodd' })
  s += `<g clip-path="url(#${uid}-hlc)">`
  s += path(`M${f(hx + 40)} ${f(hy - 72)} Q${f(hx + 60)} ${f(hy - 10)} ${f(hx + 38)} ${f(hy + 70)} L${f(hx + 80)} ${f(hy + 70)} L${f(hx + 80)} ${f(hy - 72)}Z`, { fill: '#7f8a96', opacity: 0.45 })
  s += path(`M${f(hx - 12)} ${f(hy - 74)} Q${hx} ${f(hy - 76)} ${f(hx + 12)} ${f(hy - 74)} L${f(hx + 9)} ${f(hy - 48)} L${f(hx - 9)} ${f(hy - 48)}Z`, { fill: stripe })
  s += path(`M${f(hx - 12)} ${f(hy - 74)} L${f(hx - 9)} ${f(hy - 48)} M${f(hx + 12)} ${f(hy - 74)} L${f(hx + 9)} ${f(hy - 48)}`, stroke('#4a535d', 0.9, { opacity: 0.7 }))
  s += path(`M${f(hx - 58)} ${f(hy + 10)} Q${f(hx - 62)} ${f(hy - 44)} ${f(hx - 14)} ${f(hy - 64)} Q${f(hx - 48)} ${f(hy - 40)} ${f(hx - 52)} ${f(hy + 10)}Z`, { fill: '#ffffff', opacity: 0.6 })
  s += '</g>'
  s += path(dome, stroke(INK, 2.2))
  // clear visor glass: faint tint and sky reflections, so the face stays readable
  s += path(visor(1), { fill: accent, 'fill-opacity': 0.06 })
  s += `<g clip-path="url(#${uid}-hlv)"><clipPath id="${uid}-hlv"><path d="${visor(1)}"/></clipPath>`
  s += path(`M${f(hx - 40)} ${f(hy - 2)} Q${f(hx - 38)} ${f(hy - 40)} ${f(hx + 4)} ${f(hy - 43)} Q${f(hx + 24)} ${f(hy - 42)} ${f(hx + 34)} ${f(hy - 34)} Q${f(hx + 6)} ${f(hy - 38)} ${f(hx - 34)} ${f(hy - 2)}Z`, { fill: '#ffffff', opacity: 0.28 })
  s += path(`M${f(hx + 30)} ${f(hy + 46)} Q${f(hx + 40)} ${f(hy + 34)} ${f(hx + 41)} ${f(hy + 16)}`, stroke('#ffffff', 1.8, { opacity: 0.3 }))
  s += '</g>'
  // metal rim around the opening
  s += path(visor(1.12) + visor(1), { fill: metal, 'fill-rule': 'evenodd', stroke: INK, 'stroke-width': 1.8, 'stroke-linejoin': 'round' })
  s += path(`M${f(hx - 48)} ${f(hy + 14)} L${f(hx - 49)} ${f(hy - 8)} Q${f(hx - 47)} ${f(hy - 50)} ${f(hx)} ${f(hy - 52)}`, stroke('#ffffff', 1.4, { opacity: 0.75 }))
  for (const [a, b] of [[-30, -46], [30, -46], [-38, 50], [38, 50]]) s += circle(hx + a, hy + b, 1.1, { fill: '#59636e' })
  for (const sd of [-1, 1]) s += circle(hx + sd * 50, hy + 4, 5.4, { fill: '#9aa5b0', stroke: INK, 'stroke-width': 1.2 }) + circle(hx + sd * 50, hy + 4, 2.4, { fill: '#5d6670', stroke: INK, 'stroke-width': 0.6 })
  // suit valve (viewer's right) and comms port (left)
  const vx = hx + 63, vy = hy + 10
  s += circle(vx, vy, 9, { fill: '#b7c0c9', stroke: INK, 'stroke-width': 1.6 }) + circle(vx, vy, 6, { fill: '#6c7783', stroke: INK, 'stroke-width': 0.8 })
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2
    s += path(`M${f(vx + Math.cos(a) * 6)} ${f(vy + Math.sin(a) * 6)} L${f(vx + Math.cos(a) * 8.6)} ${f(vy + Math.sin(a) * 8.6)}`, stroke('#59636e', 0.8))
  }
  s += circle(vx, vy, 2.6, { fill: accent, stroke: INK, 'stroke-width': 0.6 })
  s += rect(hx - 70, hy + 2, 9, 20, { fill: '#9aa5b0', stroke: INK, 'stroke-width': 1.2, rx: 1.5 })
  s += rect(hx - 67.5, hy + 5, 4, 2.4, { fill: accent }) + path(`M${f(hx - 68)} ${f(hy + 11)} h5 M${f(hx - 68)} ${f(hy + 14)} h5 M${f(hx - 68)} ${f(hy + 17)} h5`, stroke(INK, 0.8))
  // bolted neck ring over the collar
  const ny = hy + 62
  s += path(`M${f(hx - 56)} ${f(ny)} Q${hx} ${f(ny + 11)} ${f(hx + 56)} ${f(ny)} L${f(hx + 58)} ${f(ny + 14)} Q${hx} ${f(ny + 26)} ${f(hx - 58)} ${f(ny + 14)}Z`, { fill: metal, stroke: INK, 'stroke-width': 1.8, 'stroke-linejoin': 'round' })
  s += path(`M${f(hx - 54)} ${f(ny + 3)} Q${hx} ${f(ny + 14)} ${f(hx + 54)} ${f(ny + 3)}`, stroke('#ffffff', 1.2, { opacity: 0.65 }))
  s += path(`M${f(hx - 58)} ${f(ny + 14)} Q${hx} ${f(ny + 26)} ${f(hx + 58)} ${f(ny + 14)} L${f(hx + 56)} ${f(ny + 21)} Q${hx} ${f(ny + 33)} ${f(hx - 56)} ${f(ny + 21)}Z`, { fill: '#5d6670', stroke: INK, 'stroke-width': 1.2 })
  for (let i = -4; i <= 4; i++) if (i) s += circle(hx + i * 11.5, ny + 13 - (Math.abs(i) / 4) ** 2 * 5, 1.2, { fill: '#59636e' })
  s += rect(hx - 7, ny + 9, 14, 9, { fill: '#3a414a', stroke: INK, 'stroke-width': 1, rx: 1.5 }) + rect(hx - 4, ny + 12, 8, 2.6, { fill: accent })
  return s
}
