/**
 * Letterbox, caption and readout over the ark landing scene (src/render/arkDescent.ts).
 * The HUD steps aside while it plays; Esc, Enter or the skip button end it early.
 */
import type { SceneView } from '../render/scene'

export function playArkCine(view: SceneView, shipName: string, onDone: () => void): void {
  const el = document.createElement('div')
  el.className = 'cine'
  el.innerHTML = `<div class="cine-bar top"></div><div class="cine-bar bot"></div><div class="cine-fade"></div>
    <div class="cine-cap"><div class="cine-ship"></div><div class="cine-phase"></div><div class="cine-tele num"></div></div>
    <button class="cine-skip" type="button">跳過 ›</button>`
  el.querySelector('.cine-ship')!.textContent = shipName
  const phase = el.querySelector<HTMLElement>('.cine-phase')!
  const tele = el.querySelector<HTMLElement>('.cine-tele')!
  const fade = el.querySelector<HTMLElement>('.cine-fade')!
  const skip = () => view.skipCine()
  el.querySelector<HTMLButtonElement>('.cine-skip')!.addEventListener('click', skip)
  // Keys stay with the scene while it plays (no time controls behind it).
  const keys = (e: KeyboardEvent) => {
    e.stopPropagation()
    e.preventDefault()
    if (e.type === 'keydown' && (e.key === 'Escape' || e.key === 'Enter')) skip()
  }
  window.addEventListener('keydown', keys, true)
  window.addEventListener('keyup', keys, true)
  document.body.appendChild(el)
  document.body.classList.add('cine-on')
  let raf = 0
  let last = ''
  const tick = () => {
    const i = view.cineInfo
    if (!i) return
    raf = requestAnimationFrame(tick)
    if (i.caption !== last) {
      last = i.caption
      phase.textContent = i.caption
      phase.classList.remove('in')
      void phase.offsetWidth
      phase.classList.add('in')
    }
    tele.textContent = Number.isNaN(i.altM)
      ? `軌道速度 ${i.speed.toLocaleString()} m/s`
      : `高度 ${i.altM >= 1000 ? `${(i.altM / 1000).toFixed(1)} km` : `${Math.round(i.altM)} m`}　速度 ${Math.round(i.speed).toLocaleString()} m/s`
    fade.style.opacity = String(i.fade)
  }
  const started = view.playArkLanding(() => {
    cancelAnimationFrame(raf)
    window.removeEventListener('keydown', keys, true)
    window.removeEventListener('keyup', keys, true)
    document.body.classList.remove('cine-on')
    el.classList.add('out')
    setTimeout(() => el.remove(), 500)
    onDone()
  })
  if (!started) {
    window.removeEventListener('keydown', keys, true)
    window.removeEventListener('keyup', keys, true)
    document.body.classList.remove('cine-on')
    el.remove()
    onDone()
    return
  }
  raf = requestAnimationFrame(tick)
}
