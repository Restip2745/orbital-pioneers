/**
 * The HUD's look. Each one is a stylesheet scoped to html[data-theme]; what the 3D view draws
 * itself (map markers, orbit lines) reads its colours and title face from here.
 */
export type Theme = 'dawn' | 'star'

export const THEMES: { id: Theme; name: string }[] = [
  { id: 'dawn', name: '曙光' },
  { id: 'star', name: '星圖' },
]

interface MapLook {
  /** Canvas font for marker names. */
  font: string
  /** The ark's marker and ground track. */
  ship: string
  /** The ark's orbit and scan cone. */
  orbit: string
  /** Fill behind marker icons. */
  back: string
}

const MAP: Record<Theme, MapLook> = {
  dawn: { font: '700 26px "Dawn Display", "Dawn Serif TC", "Noto Serif TC", serif', ship: '#ffe3c0', orbit: '#ffb87a', back: 'rgba(23, 19, 31, 0.88)' },
  star: { font: '500 26px "Barlow Semi Condensed", "Noto Sans TC", "Microsoft JhengHei", "PingFang TC", sans-serif', ship: '#ffffff', orbit: '#ffffff', back: 'rgba(5, 7, 10, 0.7)' },
}

let current: Theme = 'dawn'
const listeners = new Set<() => void>()

export const parseTheme = (v: string | null): Theme => (v === 'star' ? 'star' : 'dawn')
export const theme = (): Theme => current
export const mapLook = (): MapLook => MAP[current]

export function setTheme(t: Theme): void {
  current = t
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = t
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'star' ? '#06080b' : '#17131f')
  }
  listeners.forEach(f => f())
}

/** Runs after every switch; returns the way to stop listening. */
export function onTheme(f: () => void): () => void {
  listeners.add(f)
  return () => { listeners.delete(f) }
}
