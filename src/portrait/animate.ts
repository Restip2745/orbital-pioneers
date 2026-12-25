/**
 * Drives the two animation hooks inside a rendered portrait:
 * blinking (always, at random intervals) and chatter (mouth frames cycling while talking).
 * Works on any element that contains a portrait <svg>.
 */

export interface PortraitAnimator {
  /** Start or stop talking. */
  talk(on: boolean): void
  /** Talk for a while, then stop on its own. */
  speakFor(ms: number): void
  readonly talking: boolean
  destroy(): void
}

export interface AnimateOptions {
  /** Average ms per mouth frame (default 85). */
  frameMs?: number
  /** Blink automatically (default true). */
  blink?: boolean
}

function showFrame(group: Element | null, frame: string): void {
  if (!group) return
  for (const child of Array.from(group.children)) {
    const f = child.getAttribute('data-f')
    if (f === null) continue // only frame groups switch; leave defs and anything else alone
    if (f === frame) child.removeAttribute('display')
    else child.setAttribute('display', 'none')
  }
}

export function animatePortrait(root: Element, opts: AnimateOptions = {}): PortraitAnimator {
  const mouth = root.querySelector('.op-mouth')
  const eyes = root.querySelector('.op-eyes')
  // The ark's AGI has no face: its light pattern ripples instead (CSS).
  const mark = root.querySelector('.agi-mark')
  const frameMs = opts.frameMs ?? 85
  let talking = false
  let talkTimer = 0
  let stopTimer = 0
  let blinkTimer = 0
  let dead = false
  let last = '0'

  // Chatter: mostly open shapes, a closed frame now and then reads as syllable breaks.
  const step = () => {
    if (!talking || dead || !mouth) return
    const r = Math.random()
    let next = r < 0.18 ? '0' : r < 0.5 ? '1' : r < 0.78 ? '2' : '3'
    if (next === last) next = next === '0' ? '1' : '0'
    last = next
    showFrame(mouth, next)
    const pause = Math.random() < 0.08 ? frameMs * 3 : 0
    talkTimer = window.setTimeout(step, frameMs * (0.7 + Math.random() * 0.6) + pause)
  }

  const blink = () => {
    if (dead) return
    showFrame(eyes, 'closed')
    window.setTimeout(() => {
      if (dead) return
      showFrame(eyes, 'open')
      // An occasional double blink.
      if (Math.random() < 0.15) window.setTimeout(() => { if (!dead) { showFrame(eyes, 'closed'); window.setTimeout(() => !dead && showFrame(eyes, 'open'), 110) } }, 160)
    }, 120)
    blinkTimer = window.setTimeout(blink, 1800 + Math.random() * 4200)
  }
  if (opts.blink !== false && eyes) blinkTimer = window.setTimeout(blink, 600 + Math.random() * 3000)

  const api: PortraitAnimator = {
    talk(on: boolean) {
      if (on === talking) return
      talking = on
      mark?.classList.toggle('talk', on)
      window.clearTimeout(talkTimer)
      window.clearTimeout(stopTimer)
      if (on) step()
      else { last = '0'; showFrame(mouth, '0') }
    },
    speakFor(ms: number) {
      api.talk(true)
      window.clearTimeout(stopTimer)
      stopTimer = window.setTimeout(() => api.talk(false), ms)
    },
    get talking() { return talking },
    destroy() {
      dead = true
      window.clearTimeout(talkTimer)
      window.clearTimeout(stopTimer)
      window.clearTimeout(blinkTimer)
    },
  }
  return api
}

/** Show or hide one status effect (see FX in fx.ts) on a rendered portrait. */
export function setPortraitFx(root: Element, name: string, on: boolean): void {
  const g = root.querySelector(`.layer-fx [data-fx="${name}"]`)
  if (!g) return
  if (on) g.removeAttribute('display')
  else g.setAttribute('display', 'none')
  // layers that the effect replaces (e.g. hair under a helmet)
  for (const h of Array.from(root.querySelectorAll(`[data-fx-hide~="${name}"]`))) {
    if (on) h.setAttribute('display', 'none')
    else h.removeAttribute('display')
  }
}
