/**
 * Faces for named people in the HUD: small static avatars (CSS backgrounds, so the images
 * load once however often the panels re-render) and the animated portrait for dialogs.
 */
import { ART_BY_STEM, artForPerson, type ArtEntry } from '../portrait-bitmap/pool'
import { artUrl, renderBitmapPortrait } from '../portrait-bitmap/index'
import { DEPARTMENTS } from '../portrait/parts'
import type { Person } from '../sim/roster'

type Who = Pick<Person, 'name' | 'role' | 'kind'> & Partial<Pick<Person, 'id' | 'art'>>

/** The picture for a person: the one they were given, or (older saves) one picked from their id. */
export function artOf(p: Who): ArtEntry | undefined {
  return (p.art && ART_BY_STEM.get(p.art)) || artForPerson(`p${p.id ?? p.name}`, p.kind, p.role, p.name)
}

let installed = false
/** One stylesheet with every face as a class, added the first time a face is drawn. */
function install(): void {
  if (installed) return
  installed = true
  let css = ''
  for (const e of ART_BY_STEM.values()) {
    const u = artUrl(e.stem, 'base')
    if (u) css += `.pf-${e.stem}{background-image:url("${u}")}`
  }
  const el = document.createElement('style')
  el.id = 'face-art'
  el.textContent = css
  document.head.append(el)
}

/** Small round avatar, or '' when there is no picture. */
export function face(p: Who | undefined, cls = ''): string {
  if (!p) return ''
  const a = artOf(p)
  if (!a || !artUrl(a.stem, 'base')) return ''
  install()
  return `<span class="pf pf-${a.stem}${a.sex === 'r' ? ' r' : ''}${cls ? ' ' + cls : ''}" aria-hidden="true"></span>`
}

/** Full animated portrait (blinks, talks) for a dialog. */
export function talkingFace(p: Who): string {
  const a = artOf(p)
  if (!a) return ''
  const dept = DEPARTMENTS[a.dept]
  return renderBitmapPortrait({ seed: `p${p.id ?? p.name}`, deptColor: dept.c!, kind: a.sex === 'r' ? 'robot' : a.sex === 'f' ? 'female' : 'male' }, a, { title: p.name })
}
