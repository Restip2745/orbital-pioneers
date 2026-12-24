/**
 * Sound effects: short recordings made by scripts/sfx (docs/sfx.md) and played
 * from public/sfx/<id>-<take>.mp3. Their loudness is set when they are made, so
 * nothing here scales one sound against another.
 *
 * The palette is a spacecraft's, not an arcade's: real console keys and relays
 * for the interface, a suit radio before a crew member speaks, warm struck
 * tones (in D, like the soundtrack) for notices, and engines, metal and air for
 * the world.
 *
 * Sounds are throttled per id (and per group), so a burst of game events at
 * high time speed gives one sound, not a machine gun.
 */

interface Sound {
  /** How many takes there are; the same one never plays twice in a row. */
  takes: number
  /** Shortest gap between two plays of this sound, seconds. */
  gap: number
  /** Sounds in one group share a short gap (one alert at a time). */
  group?: 'alert' | 'ui' | 'world'
  /** Vary the pitch a little on each play (only for sounds without a note in them). */
  vary?: boolean
}

export const SOUNDS = {
  // interface
  hover: { takes: 3, gap: 0.06, vary: true },
  click: { takes: 4, gap: 0.03, vary: true },
  tab: { takes: 3, gap: 0.03, vary: true },
  toggle: { takes: 2, gap: 0.03, vary: true },
  select: { takes: 2, gap: 0.08 },
  confirm: { takes: 2, gap: 0.06, group: 'ui' },
  deny: { takes: 2, gap: 0.15, group: 'ui' },
  open: { takes: 2, gap: 0.08 },
  close: { takes: 2, gap: 0.08, group: 'ui' },
  pause: { takes: 1, gap: 0.08 },
  resume: { takes: 1, gap: 0.08 },
  // radio and notices
  radio: { takes: 3, gap: 1.2 },
  event: { takes: 1, gap: 1.5, group: 'alert' },
  request: { takes: 1, gap: 1.5, group: 'alert' },
  alarm: { takes: 1, gap: 2.5, group: 'alert' },
  storm: { takes: 1, gap: 2, group: 'alert' },
  warn: { takes: 1, gap: 3, group: 'alert' },
  good: { takes: 1, gap: 1.2 },
  milestone: { takes: 1, gap: 4 },
  // the world
  launch: { takes: 2, gap: 2, group: 'world' },
  landing: { takes: 2, gap: 2, group: 'world' },
  built: { takes: 3, gap: 1, group: 'world' },
  founded: { takes: 1, gap: 2 },
  survey: { takes: 2, gap: 2.5, group: 'world' },
  find: { takes: 1, gap: 1.5 },
  levelUp: { takes: 1, gap: 2 },
  module: { takes: 1, gap: 1.5, group: 'world' },
  unload: { takes: 2, gap: 1, group: 'world' },
  arkLanding: { takes: 1, gap: 6, group: 'world' },
  thunder: { takes: 3, gap: 4, group: 'world' },
} satisfies Record<string, Sound>

export type SfxId = keyof typeof SOUNDS

/** The files of one sound, under public/sfx/. */
export const filesOf = (id: SfxId): string[] => Array.from({ length: SOUNDS[id].takes }, (_, k) => `${id}-${k}.mp3`)

/** A decoded take, and where its sound starts (MP3 decoders may put silence in front). */
interface Take { buf: AudioBuffer; from: number }

/** Skip the decoder's padding, so a click answers the finger at once. */
function startOf(buf: AudioBuffer): number {
  const d = buf.getChannelData(0), e = buf.getChannelData(buf.numberOfChannels - 1)
  const most = Math.min(d.length, Math.round(buf.sampleRate * 0.06))
  for (let i = 0; i < most; i++) if (Math.abs(d[i]) > 5e-4 || Math.abs(e[i]) > 5e-4) return Math.max(0, i - 8) / buf.sampleRate
  return 0
}

/** Group gaps: one alert at a time, a little air between world sounds. */
const GROUP_GAP = { alert: 1.2, ui: 0.15, world: 0.4 }

// ── Player ─────────────────────────────────────────────────────────────────

const UI_FIRST: SfxId[] = ['click', 'tab', 'toggle', 'hover', 'select', 'confirm', 'deny', 'open', 'close', 'pause', 'resume']
/** A sound whose file arrives later than this after its cue is dropped, seconds. */
const TOO_LATE = 0.6

export class SfxPlayer {
  private ctx: AudioContext | null = null
  private out: GainNode | null = null
  private files = new Map<string, Promise<ArrayBuffer>>()
  private takes = new Map<string, Take | Promise<Take>>()
  private lastTake = new Map<SfxId, number>()
  private last = new Map<string, number>()
  private live = 0
  private vol: number
  /** How many sounds have played (for tests). */
  plays = 0

  /** `base` = the folder the files are served from. */
  constructor(private base: string, volume: number, private onError: (e: unknown) => void = () => {}) {
    this.vol = volume
    // The interface has to answer the first tap: fetch its sounds right away.
    for (const id of UI_FIRST) for (const f of filesOf(id)) void this.file(f).catch(() => {})
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return
      if (document.hidden) void this.ctx.suspend()
      else void this.ctx.resume()
    })
  }

  /** Call from a click / key handler: browsers only let audio start after a gesture. */
  unlock(): void {
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!AC) return
      this.ctx = new AC({ latencyHint: 'interactive' })
      // A gentle limiter so overlapping sounds never clip.
      const comp = this.ctx.createDynamicsCompressor()
      comp.threshold.value = -10
      comp.knee.value = 6
      comp.ratio.value = 8
      comp.attack.value = 0.003
      comp.release.value = 0.2
      this.out = this.ctx.createGain()
      this.out.gain.value = this.vol
      this.out.connect(comp).connect(this.ctx.destination)
      this.warmUp()
    }
    if (this.ctx.state !== 'running' && !document.hidden) void this.ctx.resume()
  }

  get volume(): number { return this.vol }

  setVolume(v: number): void {
    this.vol = v
    if (!this.ctx || !this.out) return
    this.out.gain.setTargetAtTime(v, this.ctx.currentTime, 0.03)
    // The context stays running at zero: the ambient beds share it.
  }

  /** The audio context, once a tap or key has unlocked audio. */
  get context(): AudioContext | null { return this.ctx }

  private file(name: string): Promise<ArrayBuffer> {
    let p = this.files.get(name)
    if (!p) {
      p = fetch(this.base + name).then(r => { if (!r.ok) throw new Error(`${name}: ${r.status}`); return r.arrayBuffer() })
      // Offline for a moment: ask again next time.
      p.catch(() => this.files.delete(name))
      this.files.set(name, p)
    }
    return p
  }

  /** A take, decoded: at once if it is ready, else a promise of it. */
  private take(name: string): Take | Promise<Take> {
    const have = this.takes.get(name)
    if (have) return have
    const ctx = this.ctx!
    const p = this.file(name)
      // decodeAudioData takes the bytes away, and they are not needed again.
      .then(data => new Promise<AudioBuffer>((ok, bad) => ctx.decodeAudioData(data, ok, bad)))
      .then(buf => {
        const t = { buf, from: startOf(buf) }
        this.takes.set(name, t)
        this.files.delete(name)
        return t
      })
    p.catch(() => { this.takes.delete(name); this.files.delete(name) })
    this.takes.set(name, p)
    return p
  }

  /** Decode the interface sounds, then fetch the rest one by one (decoded when first heard: long ones take memory). */
  private warmUp(): void {
    for (const id of UI_FIRST) for (const f of filesOf(id)) void Promise.resolve(this.take(f)).catch(this.onError)
    void (async () => {
      for (const id of Object.keys(SOUNDS) as SfxId[]) {
        for (const f of filesOf(id)) if (!this.takes.has(f)) await this.file(f).catch(this.onError)
      }
    })()
  }

  /** Play a sound now, unless it (or its group) just played. `level` scales this one play. */
  play(id: SfxId, level = 1): void {
    const ctx = this.ctx
    if (!ctx || !this.out || this.vol <= 0 || ctx.state !== 'running') return
    const r: Sound = SOUNDS[id]
    const now = ctx.currentTime
    if (now - (this.last.get(id) ?? -1e9) < r.gap) return
    if (r.group && now - (this.last.get(r.group) ?? -1e9) < GROUP_GAP[r.group]) return
    if (this.live >= 10) return
    this.last.set(id, now)
    if (r.group) this.last.set(r.group, now)
    const was = this.lastTake.get(id) ?? -1
    let k = Math.floor(Math.random() * r.takes)
    if (k === was) k = (k + 1) % r.takes
    this.lastTake.set(id, k)
    this.plays++
    const t = this.take(filesOf(id)[k])
    if (t instanceof Promise) t.then(x => { if (ctx.currentTime - now < TOO_LATE) this.start(x, level, r.vary) }).catch(this.onError)
    else this.start(t, level, r.vary)
  }

  private start(t: Take, level: number, vary = false): void {
    const ctx = this.ctx!
    const src = ctx.createBufferSource()
    src.buffer = t.buf
    if (vary) src.playbackRate.value = 1 + (Math.random() - 0.5) * 0.05
    const g = ctx.createGain()
    g.gain.value = level * (vary ? 0.88 + Math.random() * 0.24 : 1)
    src.connect(g).connect(this.out!)
    this.live++
    src.onended = () => { this.live--; g.disconnect() }
    src.start(0, t.from)
  }
}

/** Which interface sound a click on this element makes (null: none). */
export function clickSound(el: Element): SfxId | null {
  const h = el as HTMLElement
  const s = h.dataset?.sfx
  if (s === 'none') return null
  if (s && s in SOUNDS) return s as SfxId
  if ((h as HTMLButtonElement).disabled || h.getAttribute('aria-disabled') === 'true' || h.classList.contains('disabled')) return 'deny'
  if (h.dataset?.action === 'speed') return h.dataset.arg === '0' ? 'pause' : 'resume'
  if (h.classList.contains('primary')) return 'confirm'
  if ((h as HTMLInputElement).type === 'checkbox') return 'toggle'
  if (h.classList.contains('tab') || h.parentElement?.classList.contains('tabs')) return 'tab'
  return 'click'
}
