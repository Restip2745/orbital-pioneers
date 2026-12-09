/**
 * Status-effect layer shared by humans and robots. Every effect is in the SVG from the
 * start, hidden; the game (or the test page) switches them with setPortraitFx().
 */
import { circle, ellipse, path, rect, stroke } from './svg'

export const FX: [string, string][] = [
  ['warn', '警示框'], ['scan', '掃描線'], ['hypoxia', '缺氧'], ['injured', '受傷'], ['static', '訊號干擾'], ['helmet', '頭盔'],
]

/** Effects are drawn inside the zoomed figure group, so full-frame overlays reach past 0..200. */
export function fxLayer(uid: string, accent: string, headX = 103, headY = 92): string {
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
  // EVA helmet: clear visor bubble with a reflection, seated on a neck ring.
  s += g('helmet', ellipse(headX, headY + 4, 60, 66, { fill: accent, 'fill-opacity': 0.07, stroke: '#cfd8e2', 'stroke-width': 3 })
    + ellipse(headX, headY + 4, 60, 66, { fill: 'none', stroke: '#1d1a24', 'stroke-width': 1, opacity: 0.6 })
    + path(`M${headX - 44} ${headY - 18} Q${headX - 36} ${headY - 52} ${headX - 4} ${headY - 58}`, stroke('#ffffff', 4, { opacity: 0.45 }))
    + path(`M${headX + 40} ${headY + 34} Q${headX + 50} ${headY + 10} ${headX + 48} ${headY - 8}`, stroke('#ffffff', 2, { opacity: 0.3 }))
    + ellipse(headX, headY + 66, 48, 10, { fill: '#9aa6b2', stroke: '#1d1a24', 'stroke-width': 1.6 })
    + circle(headX + 38, headY + 66, 2.2, { fill: accent }))
  return s
}
