import './a-hardware.css'
import './b-starchart.css'
import './c-dawn.css'

/**
 * Style study: the same HUD under different visual languages, switched live.
 * `now` is the shipped look. Only the preview build shows the switcher.
 */
const SKINS = [['now', '現在'], ['a', 'A 飛行硬體'], ['b', 'B 星圖'], ['c', 'C 曙光']] as const
const KEY = 'orbital-dawn-skin'

const FONTS = 'https://fonts.googleapis.com/css2?family=B612:wght@400;700&family=B612+Mono:wght@400;700&family=Marcellus&family=Noto+Sans+TC:wght@300;400;500;700&family=Noto+Serif+TC:wght@600;700&family=Barlow+Semi+Condensed:wght@200;300;400;500;600&display=swap'

export function mountSkinPreview(): void {
  document.head.insertAdjacentHTML('beforeend', `<link rel="stylesheet" href="${FONTS}">`)
  const bar = document.createElement('div')
  bar.className = 'skin-switch'
  const set = (id: string) => {
    if (id === 'now') delete document.documentElement.dataset.skin
    else document.documentElement.dataset.skin = id
    bar.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.s === id))
    try { localStorage.setItem(KEY, id) } catch { /* private mode: not remembered */ }
  }
  bar.innerHTML = SKINS.map(([id, name]) => `<button data-s="${id}">${name}</button>`).join('')
  bar.addEventListener('click', e => {
    const id = (e.target as HTMLElement).dataset.s
    if (id) set(id)
  })
  document.body.append(bar)
  let first = 'a'
  try { first = localStorage.getItem(KEY) ?? 'a' } catch { /* same */ }
  set(first)
  ;(window as unknown as { __setSkin: typeof set }).__setSkin = set
}
