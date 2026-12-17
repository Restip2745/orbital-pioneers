/**
 * The portrait template shared by the vector painter and pre-drawn layer art.
 *
 * Every layer image is a square, transparent canvas of TEMPLATE.size pixels showing the
 * same framing: head centred, eyes on one line, mouth and chin at fixed heights, shoulders
 * filling the bottom edge. Anchors here are measured from the vector painter, so vector
 * portraits and pre-drawn layers line up and can be mixed while art is being made.
 */
import { slopeOf } from './svg'

/** Vector grid -> canvas: the zoom wrapper, the head scale and the adult-proportion remap. */
const ZOOM = (x: number, y: number): [number, number] => [100 + 1.1 * (x - 100), 106 + 1.1 * (y - 100)]
const HEADS = (x: number, y: number): [number, number] => [104 + 0.9 * (x - 104), 138 + 0.9 * (y - 138)]
// Same knots as ADULT in human.ts.
const KN: [number, number][] = [[0, 4], [34, 36], [60, 58], [96, 86], [104, 92], [112, 101], [118, 109], [123, 115], [129, 121.5], [137, 132], [145, 141], [200, 198]]
function V(y: number): number {
  for (let i = 1; i < KN.length; i++) if (y <= KN[i][0]) return KN[i - 1][1] + ((y - KN[i - 1][0]) * (KN[i][1] - KN[i - 1][1])) / (KN[i][0] - KN[i - 1][0])
  return y
}
void slopeOf

/** Head-space point (vector drawing grid) to 0..200 portrait space. */
function head(x: number, y: number): [number, number] {
  const [hx, hy] = HEADS(x, V(y))
  return ZOOM(hx, hy)
}
/** Body-space point (not head-scaled) to portrait space. */
function bodyPt(x: number, y: number): [number, number] {
  return ZOOM(x, y)
}

const r1 = (v: number) => Math.round(v * 10) / 10

export interface Anchor { key: string; label: string; x: number; y: number }

/** Anchors in 0..200 portrait units; multiply by size / 200 for pixels. */
export const ANCHORS: Anchor[] = (() => {
  const a: [string, string, [number, number]][] = [
    ['crown', '頭頂（髮際上緣，不含頭髮）', head(100, 38)],
    ['brow', '眉線', head(100, 90)],
    ['eyeL', '左眼中心（畫面左）', head(85, 104)],
    ['eyeR', '右眼中心（畫面右）', head(115, 104)],
    ['nose', '鼻尖', head(100, 116)],
    ['mouth', '嘴中心', head(101.5, 126)],
    ['jaw', '下巴上方的張嘴切線（嘴部畫格從這裡往下畫）', head(100, 119.5)],
    ['chin', '下巴尖', head(100, 137)],
    ['earL', '左耳中心', head(67, 105)],
    ['earR', '右耳中心', head(133, 105)],
    ['neck', '頸根（領口中心）', bodyPt(102, 146)],
    ['shoulderL', '左肩峰', bodyPt(30, 168)],
    ['shoulderR', '右肩峰', bodyPt(174, 168)],
  ]
  return a.map(([key, label, [x, y]]) => ({ key, label, x: r1(x), y: r1(y) }))
})()

export const TEMPLATE = {
  /** Recommended pixel size of every layer image. */
  size: 1024,
  /** Layer stack, back to front. */
  layers: ['bg', 'hairBack', 'body', 'head', 'eyes', 'mouth', 'facialHair', 'hairFront', 'gear'] as const,
  anchors: ANCHORS,
}

export type LayerSlot = (typeof TEMPLATE.layers)[number]

/**
 * A guide sheet for artists: canvas border, safe area, anchor crosses and labels, and the
 * zones each layer covers. Drawn in portrait units (viewBox 0 0 200 200).
 */
export function templateGuideSvg(underlay = ''): string {
  const A = Object.fromEntries(ANCHORS.map((a) => [a.key, a]))
  const ln = (x1: number, y1: number, x2: number, y2: number, c: string, dash = '') => `<path d="M${x1} ${y1} L${x2} ${y2}" stroke="${c}" stroke-width="0.4"${dash ? ` stroke-dasharray="${dash}"` : ''} fill="none"/>`
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="1024" height="1024">`
  s += `<rect width="200" height="200" fill="#10151d"/>`
  if (underlay) s += `<g opacity="0.35">${underlay}</g>`
  // grid every 10 units (51.2 px)
  s += '<g stroke="#ffffff" stroke-opacity="0.06" stroke-width="0.3">'
  for (let i = 10; i < 200; i += 10) s += `<path d="M${i} 0V200M0 ${i}H200"/>`
  s += '</g>'
  s += `<rect x="6" y="6" width="188" height="188" fill="none" stroke="#5fe1ff" stroke-opacity="0.5" stroke-width="0.5" stroke-dasharray="2 2"/>`
  // centre line, eye line, mouth line, jaw cut, chin line
  s += ln(A.crown.x, 0, A.crown.x, 200, '#ffffff', '1 2')
  for (const [k, c] of [['eyeL', '#ffd166'], ['mouth', '#ff8fab'], ['jaw', '#ff5f5f'], ['chin', '#9b8cff'], ['neck', '#5ef0a8'], ['crown', '#5fe1ff']] as [string, string][]) s += ln(0, A[k].y, 200, A[k].y, c, k === 'jaw' ? '3 1.5' : '')
  for (const a of ANCHORS) {
    s += `<path d="M${a.x - 2.5} ${a.y}H${a.x + 2.5}M${a.x} ${a.y - 2.5}V${a.y + 2.5}" stroke="#ffffff" stroke-width="0.6"/>`
    s += `<text x="${a.x + 3}" y="${a.y - 1.5}" font-size="3.6" fill="#ffffff" font-family="sans-serif">${a.key}</text>`
  }
  s += `<text x="8" y="197" font-size="4" fill="#9fb3c8" font-family="sans-serif">Orbital Dawn portrait template · 1024 × 1024 · 1 unit = 5.12 px</text>`
  return s + '</svg>'
}
