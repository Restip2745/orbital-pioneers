/**
 * Orbital Dawn portrait generator: seeded, part-based, anime-style (cel-shaded) SVG faces
 * for human (male / female) and robot characters.
 *
 * Integration surface (pure, no DOM):
 *   generatePortrait(seed, kind, locks?) -> PortraitSpec
 *   renderPortrait(spec, opts?)          -> SVG markup string
 *   portraitSvg(seed, kind)              -> both in one call
 *   encodeSpec / decodeSpec              -> short text code for an exact look
 *   generateCharacter(seed, kind, locks?) -> CharacterProfile (name, department, role, spec)
 *
 * Layer groups (class="layer-*"): bg, hair-back, body, head, hair-front, gear, fx.
 * Status overlays in layer-fx are hidden until setPortraitFx(root, name, true).
 *
 * The SVG carries two animation hooks that animate.ts drives:
 *   <g class="op-mouth"> with frames data-f="0".."3" (0 = closed)
 *   <g class="op-eyes">  with frames data-f="open" / "closed"
 */
import { hashSeed, Rng } from '../sim/rng'
import { paintHuman } from './human'
import { optionWeight, partsFor, PortraitKind } from './parts'
import { paintRobot } from './robot'

export type { PortraitKind } from './parts'
export { partsFor, HUMAN_PARTS, ROBOT_PARTS, CULTURES, DEPARTMENTS, ROBOT_MODELS, BACKDROPS } from './parts'
export { generateCharacter, profileFromSpec } from './character'
export type { CharacterProfile } from './character'
export { FX } from './fx'
export { animatePortrait, setPortraitFx } from './animate'

/** 'human' picks male or female from the seed; 'any' also allows robots. */
export type KindRequest = PortraitKind | 'human' | 'any'

export interface PortraitSpec {
  kind: PortraitKind
  parts: Record<string, number>
}

export interface RenderOptions {
  /** Pixel width/height attribute; omit to let CSS size it. */
  size?: number
  /** Extra class on the <svg>. */
  className?: string
  /** Accessible title. */
  title?: string
  /** 'front' (default) or 'three-quarter' (head turned toward the viewer's right). */
  view?: PortraitView
}

export type PortraitView = 'front' | 'three-quarter'

function pickWeighted(rng: Rng, weights: number[]): number {
  const total = weights.reduce((a, b) => a + b, 0)
  if (total <= 0) return 0
  let r = rng.next() * total
  for (let i = 0; i < weights.length; i++) {
    r -= weights[i]
    if (r < 0) return i
  }
  return weights.length - 1
}

export function resolveKind(seed: string | number, kind: KindRequest = 'any'): PortraitKind {
  if (kind === 'male' || kind === 'female' || kind === 'robot') return kind
  const r = new Rng(hashSeed(`${seed}:kind`)).next()
  if (kind === 'human') return r < 0.5 ? 'male' : 'female'
  return r < 0.38 ? 'male' : r < 0.76 ? 'female' : 'robot'
}

/**
 * Roll every part from the seed. Each part has its own stream (seed + part key),
 * so locking or hand-picking one part never changes how the others roll.
 */
export function generatePortrait(seed: string | number, kind: KindRequest = 'any', locks: Record<string, number> = {}): PortraitSpec {
  const k = resolveKind(seed, kind)
  const parts: Record<string, number> = {}
  for (const def of partsFor(k)) {
    if (locks[def.key] !== undefined && locks[def.key] < def.options.length) {
      parts[def.key] = locks[def.key]
      continue
    }
    const rng = new Rng(hashSeed(`${seed}:${def.key}`))
    parts[def.key] = pickWeighted(rng, def.options.map((_, i) => optionWeight(def, i, k, parts)))
  }
  return { kind: k, parts }
}

let uidCounter = 0

export function renderPortrait(spec: PortraitSpec, opts: RenderOptions = {}): string {
  const uid = `op${(++uidCounter).toString(36)}`
  const tq = opts.view === 'three-quarter'
  const body = spec.kind === 'robot' ? paintRobot(spec.parts, uid, tq) : paintHuman(spec.parts, spec.kind === 'female', uid, tq)
  const size = opts.size ? ` width="${opts.size}" height="${opts.size}"` : ''
  const cls = `op-portrait${opts.className ? ' ' + opts.className : ''}`
  const title = opts.title ? `<title>${opts.title.replace(/[<&]/g, '')}</title>` : ''
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"${size} class="${cls}" data-kind="${spec.kind}" data-view="${tq ? 'three-quarter' : 'front'}">${title}${body}</svg>`
}

export function portraitSvg(seed: string | number, kind: KindRequest = 'any', opts: RenderOptions = {}): string {
  return renderPortrait(generatePortrait(seed, kind), opts)
}

const KIND_LETTER: Record<PortraitKind, string> = { male: 'M', female: 'F', robot: 'R' }

/** Compact, copyable code for an exact portrait, e.g. "F-2.3.0.1.a.…". */
export function encodeSpec(spec: PortraitSpec): string {
  return `${KIND_LETTER[spec.kind]}-${partsFor(spec.kind).map((d) => (spec.parts[d.key] ?? 0).toString(36)).join('.')}`
}

export function decodeSpec(code: string): PortraitSpec | null {
  const m = /^([MFR])-([0-9a-z.]+)$/i.exec(code.trim())
  if (!m) return null
  const kind = (Object.keys(KIND_LETTER) as PortraitKind[]).find((k) => KIND_LETTER[k] === m[1].toUpperCase())!
  const vals = m[2].split('.')
  const defs = partsFor(kind)
  if (vals.length !== defs.length) return null
  const parts: Record<string, number> = {}
  for (let i = 0; i < defs.length; i++) {
    const v = parseInt(vals[i], 36)
    if (!Number.isFinite(v) || v < 0 || v >= defs[i].options.length) return null
    parts[defs[i].key] = v
  }
  return { kind, parts }
}
