/**
 * Faces for named people in the HUD, from the part-layer portrait generator: a small static
 * avatar (each face drawn once into a bitmap and used as a CSS background, so panels can
 * re-render cheaply) and the full animated portrait for dialogs and the comm card.
 */
import { partsCharacter, renderPartsPortrait, type PartsCharacter, type Sex } from '../portrait-parts/index'
import { ART_BY_STEM, deptForRole } from '../portrait-bitmap/pool'
import { hashSeed } from '../sim/rng'
import type { Person } from '../sim/roster'
import { AGI_FACE, NEXT_FACE } from '../data/agi'
import { agiEmblem, agiIcon } from './agi'

type Who = Pick<Person, 'name' | 'role' | 'kind'> & Partial<Pick<Person, 'id' | 'art' | 'face'>>

const chars = new Map<string, PartsCharacter>()

/** Face key `sex|seed`; older saves (no key) keep the sex and background of their old picture. */
function keyOf(p: Who): string {
  if (p.face) return p.face
  const old = p.art ? ART_BY_STEM.get(p.art) : undefined
  const sex: Sex = p.kind === 'robot' ? 'r' : old ? (old.sex === 'f' ? 'f' : 'm') : hashSeed(`p${p.id ?? p.name}:sex`) % 2 ? 'm' : 'f'
  return `${sex}|p${p.id ?? p.name}${old ? `|${old.culture}` : ''}`
}

/** The generated character behind a person's face (department follows their role). */
export function characterOf(p: Who): PartsCharacter {
  const key = keyOf(p)
  let c = chars.get(`${key}#${p.role}`)
  if (!c) {
    const [sex, seed, culture] = key.split('|')
    c = partsCharacter(seed, { sex: sex as Sex, dept: deptForRole(p.role), ...(culture ? { culture: Number(culture) } : {}) })
    chars.set(`${key}#${p.role}`, c)
  }
  return c
}

let sheet: CSSStyleSheet | null = null
const drawn = new Set<string>()

/** Draw the portrait once into a small bitmap (face area only) and add it as a CSS class. */
function paint(cls: string, c: PartsCharacter): void {
  if (drawn.has(cls) || typeof document === 'undefined') return
  drawn.add(cls)
  if (!sheet) {
    const el = document.createElement('style')
    el.id = 'face-art'
    document.head.append(el)
    sheet = el.sheet
  }
  const svg = renderPartsPortrait(c, { size: 400 })
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
  const img = new Image()
  img.onload = () => {
    const cv = document.createElement('canvas')
    cv.width = cv.height = 96
    // face region of the 200-unit portrait: x 48..152, y 34..138
    cv.getContext('2d')!.drawImage(img, 96, 68, 208, 208, 0, 0, 96, 96)
    URL.revokeObjectURL(url)
    try { sheet?.insertRule(`.${cls}{background-image:url("${cv.toDataURL('image/png')}")}`, sheet.cssRules.length) } catch { /* ignore */ }
  }
  img.onerror = () => URL.revokeObjectURL(url)
  img.src = url
}

/** Small round avatar (empty until its bitmap is ready, a moment after first use). */
export function face(p: Who | undefined, cls = ''): string {
  if (!p) return ''
  if (p.face === AGI_FACE) return `<span class="pf agi${cls ? ' ' + cls : ''}" aria-hidden="true">${agiIcon()}</span>`
  if (p.face === NEXT_FACE) return `<span class="pf agi${cls ? ' ' + cls : ''}" aria-hidden="true">${agiIcon(true)}</span>`
  const c = characterOf(p)
  const k = `pf-${hashSeed(`${keyOf(p)}#${p.role}`).toString(36)}`
  paint(k, c)
  return `<span class="pf pp ${k}${c.look.sex === 'r' ? ' r' : ''}${cls ? ' ' + cls : ''}" aria-hidden="true"></span>`
}

/** Full animated portrait (blinks, talks) for a dialog. */
export function talkingFace(p: Who): string {
  if (p.face === NEXT_FACE) return agiEmblem(true, p.name)
  return p.face === AGI_FACE ? agiEmblem() : renderPartsPortrait(characterOf(p), { title: p.name })
}
