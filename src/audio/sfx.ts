/**
 * Sound effects, made in code rather than loaded from files: every sound is a
 * short recipe that writes samples into a buffer the first time it is needed
 * (a few milliseconds of work), so there is nothing to download, nothing to
 * license, and the single-file build keeps working.
 *
 * The palette is a spacecraft's, not an arcade's: soft console ticks for the
 * interface, the NASA "Quindar" tone before a crew member speaks on the radio,
 * a master-alarm two-tone when lives are at stake, and low rumbles for
 * engines and touchdowns.
 *
 * Sounds are throttled per id (and per group), so a burst of game events at
 * high time speed gives one sound, not a machine gun.
 */

export type SfxId =
  // interface
  | 'click' | 'confirm' | 'deny' | 'open' | 'close' | 'pause' | 'resume'
  // radio and notices
  | 'radio' | 'event' | 'request' | 'alarm' | 'storm' | 'warn' | 'good' | 'milestone'
  // the world
  | 'launch' | 'landing' | 'built' | 'founded' | 'survey' | 'find' | 'levelUp' | 'module' | 'unload' | 'arkLanding' | 'thunder'

interface Recipe {
  /** Length, seconds. */
  len: number
  /** Loudness 0..1 applied on top of the recipe's own levels. */
  gain: number
  /** Shortest gap between two plays of this sound, seconds. */
  gap: number
  /** Sounds in one group share a short gap (one alert at a time). */
  group?: 'alert' | 'ui' | 'world'
  render(out: Float32Array, sr: number): void
}

// ── Small synth kit (pure functions over Float32Array) ─────────────────────

const TAU = Math.PI * 2

/** Deterministic noise, so a sound is the same every time and tests can check it. */
function noise(seed = 1): () => number {
  let s = seed >>> 0 || 1
  return () => {
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5
    return ((s >>> 0) / 0xffffffff) * 2 - 1
  }
}

/** Attack / exponential-decay envelope. */
function env(t: number, attack: number, decay: number): number {
  if (t < 0) return 0
  if (t < attack) return t / attack
  return Math.exp(-(t - attack) / decay)
}

/** Fade the ends to zero so a buffer never clicks. */
function edges(out: Float32Array, sr: number, ms = 3): void {
  const n = Math.min(out.length >> 1, Math.round(sr * ms / 1000))
  for (let i = 0; i < n; i++) {
    const k = i / n
    out[i] *= k
    out[out.length - 1 - i] *= k
  }
}

/** A sine "bell": fundamental plus a couple of inharmonic partials. */
function bell(out: Float32Array, sr: number, at: number, f: number, amp: number, decay = 0.5, bright = 0.35): void {
  const i0 = Math.round(at * sr)
  for (let i = i0; i < out.length; i++) {
    const t = (i - i0) / sr
    const e = env(t, 0.004, decay)
    if (e < 1e-4 && t > 0.01) break
    out[i] += amp * e * (Math.sin(TAU * f * t)
      + bright * Math.sin(TAU * f * 2.76 * t) * Math.exp(-t / (decay * 0.35))
      + bright * 0.5 * Math.sin(TAU * f * 5.4 * t) * Math.exp(-t / (decay * 0.15)))
  }
}

/** A plain tone with a gentle attack and release, for beeps. */
function beep(out: Float32Array, sr: number, at: number, dur: number, f: number, amp: number, shape: 'sine' | 'tri' | 'soft-square' = 'sine'): void {
  const i0 = Math.round(at * sr), n = Math.round(dur * sr)
  const r = Math.min(0.012, dur / 3)
  let ph = 0
  for (let k = 0; k < n && i0 + k < out.length; k++) {
    const t = k / sr
    const e = Math.min(1, t / 0.004, (dur - t) / r)
    ph += f / sr
    const p = ph % 1
    let v: number
    if (shape === 'tri') v = 1 - 4 * Math.abs(p - 0.5)
    else if (shape === 'soft-square') v = Math.tanh(3 * Math.sin(TAU * p)) * 0.8
    else v = Math.sin(TAU * p)
    out[i0 + k] += amp * Math.max(0, e) * v
  }
}

/** Frequency sweep (sine), linear in pitch over the duration. */
function sweep(out: Float32Array, sr: number, at: number, dur: number, f0: number, f1: number, amp: number, decay = 1e9): void {
  const i0 = Math.round(at * sr), n = Math.round(dur * sr)
  let ph = 0
  for (let k = 0; k < n && i0 + k < out.length; k++) {
    const t = k / sr
    const f = f0 * Math.pow(f1 / f0, t / dur)
    ph += f / sr
    const e = Math.min(1, t / 0.005, (dur - t) / 0.02) * Math.exp(-t / decay)
    out[i0 + k] += amp * Math.max(0, e) * Math.sin(TAU * ph)
  }
}

/** One-pole low-pass state. */
function lowpass(cut: number, sr: number): (x: number) => number {
  const a = 1 - Math.exp(-TAU * cut / sr)
  let y = 0
  return x => (y += a * (x - y))
}

/** Biquad band-pass (RBJ cookbook), constant peak gain. */
function bandpass(f: number, q: number, sr: number): (x: number, fNow?: number) => number {
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0
  let b0 = 0, b2 = 0, a1 = 0, a2 = 0, lastF = -1
  const set = (fc: number) => {
    const w = TAU * fc / sr, al = Math.sin(w) / (2 * q), a0 = 1 + al
    b0 = al / a0; b2 = -al / a0; a1 = -2 * Math.cos(w) / a0; a2 = (1 - al) / a0
    lastF = fc
  }
  set(f)
  return (x, fNow) => {
    if (fNow !== undefined && Math.abs(fNow - lastF) > 1) set(fNow)
    const y = b0 * x + b2 * x2 - a1 * y1 - a2 * y2
    x2 = x1; x1 = x; y2 = y1; y1 = y
    return y
  }
}

/** Filtered noise with an envelope function of time. */
function rumble(out: Float32Array, sr: number, at: number, dur: number, cut: number, amp: number, shape: (t: number) => number, seed = 7): void {
  const rnd = noise(seed), lp1 = lowpass(cut, sr), lp2 = lowpass(cut, sr)
  const i0 = Math.round(at * sr), n = Math.round(dur * sr)
  for (let k = 0; k < n && i0 + k < out.length; k++) out[i0 + k] += amp * shape(k / sr) * lp2(lp1(rnd())) * 3
}

/** A mechanical "clunk": a dull thud plus a short knock of filtered noise. */
function clunk(out: Float32Array, sr: number, at: number, amp: number, f = 95): void {
  sweep(out, sr, at, 0.18, f * 1.6, f, amp, 0.05)
  rumble(out, sr, at, 0.08, 1400, amp * 0.6, t => env(t, 0.001, 0.015), 11)
}

/** Simple feedback echo baked into the buffer (a sense of a hull or a room). */
function echo(out: Float32Array, sr: number, delay: number, fb: number): void {
  const d = Math.round(delay * sr)
  for (let i = d; i < out.length; i++) out[i] += out[i - d] * fb
}

const NOTE = (n: number) => 440 * Math.pow(2, n / 12) // semitones from A4

// ── The sounds ─────────────────────────────────────────────────────────────

export const RECIPES: Record<SfxId, Recipe> = {
  click: {
    len: 0.05, gain: 0.35, gap: 0.03, render(o, sr) {
      sweep(o, sr, 0, 0.03, 2200, 1500, 0.6, 0.008)
      rumble(o, sr, 0, 0.012, 5000, 0.25, t => env(t, 0.0005, 0.003), 3)
    },
  },
  confirm: {
    len: 0.2, gain: 0.35, gap: 0.06, group: 'ui', render(o, sr) {
      beep(o, sr, 0, 0.05, 1320, 0.45)
      beep(o, sr, 0.065, 0.08, 1760, 0.4)
    },
  },
  deny: {
    len: 0.25, gain: 0.3, gap: 0.15, group: 'ui', render(o, sr) {
      beep(o, sr, 0, 0.08, 196, 0.6, 'soft-square')
      beep(o, sr, 0.11, 0.1, 185, 0.6, 'soft-square')
      const lp = lowpass(1600, sr)
      for (let i = 0; i < o.length; i++) o[i] = lp(o[i])
    },
  },
  open: {
    len: 0.22, gain: 0.3, gap: 0.08, render(o, sr) {
      sweep(o, sr, 0, 0.12, 520, 880, 0.5, 0.08)
      bell(o, sr, 0.05, 1760, 0.12, 0.08, 0.1)
    },
  },
  close: {
    len: 0.16, gain: 0.25, gap: 0.08, group: 'ui', render(o, sr) {
      sweep(o, sr, 0, 0.11, 880, 500, 0.5, 0.06)
    },
  },
  pause: {
    len: 0.22, gain: 0.3, gap: 0.08, render(o, sr) {
      beep(o, sr, 0, 0.07, 880, 0.45, 'tri')
      beep(o, sr, 0.09, 0.1, 587, 0.45, 'tri')
    },
  },
  resume: {
    len: 0.22, gain: 0.3, gap: 0.08, render(o, sr) {
      beep(o, sr, 0, 0.07, 587, 0.45, 'tri')
      beep(o, sr, 0.09, 0.1, 880, 0.45, 'tri')
    },
  },
  // Quindar intro tone (2525 Hz, as on Apollo loops), then the squelch of an opening channel.
  radio: {
    len: 0.42, gain: 0.22, gap: 1.2, render(o, sr) {
      beep(o, sr, 0, 0.16, 2525, 0.35)
      const rnd = noise(5), bp = bandpass(1800, 1.4, sr)
      const i0 = Math.round(0.17 * sr)
      for (let i = i0; i < o.length; i++) {
        const t = (i - i0) / sr
        o[i] += 0.9 * env(t, 0.004, 0.06) * bp(rnd())
      }
    },
  },
  // Someone at an outpost needs a decision: three soft chimes.
  event: {
    len: 1.4, gain: 0.4, gap: 1.5, group: 'alert', render(o, sr) {
      bell(o, sr, 0, NOTE(7), 0.4, 0.5)
      bell(o, sr, 0.14, NOTE(14), 0.35, 0.55)
      bell(o, sr, 0.28, NOTE(19), 0.3, 0.7)
      echo(o, sr, 0.19, 0.25)
    },
  },
  request: {
    len: 1.0, gain: 0.35, gap: 1.5, group: 'alert', render(o, sr) {
      bell(o, sr, 0, NOTE(15), 0.4, 0.4)
      bell(o, sr, 0.16, NOTE(10), 0.4, 0.55)
      echo(o, sr, 0.17, 0.2)
    },
  },
  // Master alarm: lives at stake (stranded crew, a storm on a recon team).
  // The module-install servo whine, without the latch, three times (Jeff's pick).
  alarm: {
    len: 1.85, gain: 0.4, gap: 2.5, group: 'alert', render(o, sr) {
      for (let k = 0; k < 3; k++) {
        const lp = lowpass(900, sr), i0 = Math.round(k * 0.62 * sr)
        let ph = 0
        for (let i = 0; i < Math.round(0.55 * sr); i++) {
          const t = i / sr
          ph += (180 + 220 * t / 0.55) / sr
          o[i0 + i] += 0.35 * lp((ph % 1) * 2 - 1) * Math.min(1, t / 0.05, (0.55 - t) / 0.05)
        }
      }
    },
  },
  // A storm sighted: a gust of wind behind two amber beeps.
  storm: {
    len: 2.0, gain: 0.38, gap: 2, group: 'alert', render(o, sr) {
      beep(o, sr, 0, 0.09, 1046, 0.35)
      beep(o, sr, 0.13, 0.09, 1046, 0.35)
      const rnd = noise(17), bp = bandpass(400, 2.5, sr)
      for (let i = 0; i < o.length; i++) {
        const t = i / sr
        const f = 300 + 500 * Math.sin(Math.PI * Math.min(1, t / 1.9)) + 80 * Math.sin(t * 9)
        o[i] += 1.6 * Math.sin(Math.PI * Math.min(1, t / 2)) ** 2 * bp(rnd(), f)
      }
    },
  },
  warn: {
    len: 0.35, gain: 0.25, gap: 3, group: 'alert', render(o, sr) {
      beep(o, sr, 0, 0.09, 1046, 0.45)
      beep(o, sr, 0.14, 0.09, 1046, 0.45)
    },
  },
  good: {
    len: 0.8, gain: 0.3, gap: 1.2, render(o, sr) {
      bell(o, sr, 0, NOTE(3), 0.35, 0.35)
      bell(o, sr, 0.09, NOTE(7), 0.35, 0.5)
    },
  },
  // A milestone: a slow, warm chord under a bell.
  milestone: {
    len: 3.6, gain: 0.32, gap: 4, render(o, sr) {
      const notes = [-12, -8, -5, 0, 4].map(NOTE)
      const lp = lowpass(1200, sr)
      for (let i = 0; i < o.length; i++) {
        const t = i / sr
        const e = Math.min(1, t / 0.7) * Math.exp(-Math.max(0, t - 0.7) / 1.1)
        let v = 0
        for (const [j, f] of notes.entries()) {
          for (const d of [-0.12, 0.12]) {
            const p = (t * f * (1 + d / 100) + j * 0.17) % 1
            v += (2 * p - 1) * 0.12
          }
        }
        o[i] = lp(v) * e
      }
      bell(o, sr, 0.35, NOTE(12), 0.22, 1.2)
      bell(o, sr, 0.62, NOTE(19), 0.16, 1.4)
    },
  },
  launch: {
    len: 3.6, gain: 0.55, gap: 2, group: 'world', render(o, sr) {
      rumble(o, sr, 0, 3.6, 160, 1.0, t => Math.min(1, t / 0.5) * Math.min(1, (3.6 - t) / 2.2), 21)
      rumble(o, sr, 0, 3.6, 900, 0.35, t => Math.min(1, t / 0.3) * Math.exp(-t / 1.0), 23)
    },
  },
  landing: {
    len: 1.8, gain: 0.55, gap: 2, group: 'world', render(o, sr) {
      rumble(o, sr, 0, 0.9, 500, 0.45, t => Math.min(1, t / 0.5) * Math.min(1, (0.9 - t) / 0.1), 29)
      sweep(o, sr, 0.85, 0.5, 70, 38, 0.8, 0.15)
      rumble(o, sr, 0.85, 0.95, 2200, 0.25, t => env(t, 0.01, 0.35), 31)
    },
  },
  built: {
    len: 1.0, gain: 0.4, gap: 1.0, group: 'world', render(o, sr) {
      clunk(o, sr, 0, 0.7)
      clunk(o, sr, 0.12, 0.5, 120)
      bell(o, sr, 0.3, NOTE(10), 0.25, 0.4)
    },
  },
  founded: {
    len: 1.8, gain: 0.4, gap: 2, render(o, sr) {
      clunk(o, sr, 0, 0.6, 80)
      for (const [k, n] of [3, 7, 10, 15].entries()) bell(o, sr, 0.15 + k * 0.11, NOTE(n), 0.28, 0.8)
      echo(o, sr, 0.22, 0.2)
    },
  },
  // Survey step: a sonar-like ping with its echo.
  survey: {
    len: 0.9, gain: 0.22, gap: 2.5, group: 'world', render(o, sr) {
      bell(o, sr, 0, 1480, 0.4, 0.18, 0.05)
      echo(o, sr, 0.24, 0.35)
    },
  },
  find: {
    len: 1.2, gain: 0.32, gap: 1.5, render(o, sr) {
      for (const [k, n] of [12, 16, 19, 24].entries()) bell(o, sr, k * 0.07, NOTE(n), 0.22, 0.45)
      echo(o, sr, 0.15, 0.25)
    },
  },
  levelUp: {
    len: 1.6, gain: 0.38, gap: 2, render(o, sr) {
      for (const [k, n] of [0, 4, 7, 12].entries()) bell(o, sr, k * 0.12, NOTE(n), 0.3, 0.7)
      echo(o, sr, 0.2, 0.2)
    },
  },
  // An ark module bolted on: a servo whine, then a heavy latch.
  module: {
    len: 1.2, gain: 0.4, gap: 1.5, group: 'world', render(o, sr) {
      const lp = lowpass(900, sr)
      let ph = 0
      for (let i = 0; i < Math.round(0.55 * sr); i++) {
        const t = i / sr
        ph += (180 + 220 * t / 0.55) / sr
        o[i] += 0.35 * lp((ph % 1) * 2 - 1) * Math.min(1, t / 0.05, (0.55 - t) / 0.05)
      }
      clunk(o, sr, 0.55, 0.9, 70)
      echo(o, sr, 0.11, 0.3)
    },
  },
  unload: {
    len: 0.7, gain: 0.4, gap: 1.0, group: 'world', render(o, sr) {
      clunk(o, sr, 0, 0.6, 110)
      clunk(o, sr, 0.22, 0.5, 95)
    },
  },
  arkLanding: {
    len: 6, gain: 0.6, gap: 6, group: 'world', render(o, sr) {
      rumble(o, sr, 0, 5, 130, 1.0, t => Math.min(1, t / 1.5) * Math.min(1, (5 - t) / 0.3), 41)
      rumble(o, sr, 0, 5, 700, 0.3, t => Math.min(1, t / 2) * Math.min(1, (5 - t) / 0.3), 43)
      sweep(o, sr, 4.9, 1.0, 55, 30, 0.9, 0.3)
      rumble(o, sr, 4.9, 1.1, 1800, 0.3, t => env(t, 0.01, 0.5), 47)
    },
  },
  // Thunder some way off: a dull crack that breaks up and rolls away.
  thunder: {
    len: 5.5, gain: 0.34, gap: 4, group: 'world', render(o, sr) {
      rumble(o, sr, 0, 5.4, 95, 1.0, t => env(t, 0.06, 1.5) * (0.7 + 0.3 * Math.sin(t * 5.3 + Math.sin(t * 2.1) * 2)), 53)
      rumble(o, sr, 0.05, 1.6, 420, 0.4, t => env(t, 0.03, 0.4), 59)
      rumble(o, sr, 0.9, 3.5, 160, 0.5, t => env(t, 0.5, 1.0), 61)
    },
  },
}

/** Render one sound to samples (also used by tests and the audition page). */
export function renderSfx(id: SfxId, sr: number): Float32Array<ArrayBuffer> {
  const r = RECIPES[id]
  const out = new Float32Array(Math.ceil(r.len * sr))
  r.render(out, sr)
  // Normalise to a common peak, then apply the recipe's level.
  let peak = 0
  for (const v of out) peak = Math.max(peak, Math.abs(v))
  const k = peak > 0 ? 0.9 / peak : 0
  for (let i = 0; i < out.length; i++) out[i] *= k
  edges(out, sr)
  return out
}

/** Group gaps: one alert at a time, a little air between world sounds. */
const GROUP_GAP = { alert: 1.2, ui: 0.15, world: 0.4 }

// ── Player ─────────────────────────────────────────────────────────────────

export class SfxPlayer {
  private ctx: AudioContext | null = null
  private out: GainNode | null = null
  private buffers = new Map<SfxId, AudioBuffer>()
  private last = new Map<string, number>()
  private live = 0
  private vol: number
  /** How many sounds have played (for tests). */
  plays = 0

  constructor(volume: number) {
    this.vol = volume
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

  /** Play a sound now, unless it (or its group) just played. `level` scales this one play. */
  play(id: SfxId, level = 1): void {
    const ctx = this.ctx
    if (!ctx || !this.out || this.vol <= 0 || ctx.state !== 'running') return
    const r = RECIPES[id]
    const now = ctx.currentTime
    if (now - (this.last.get(id) ?? -1e9) < r.gap) return
    if (r.group && now - (this.last.get(r.group) ?? -1e9) < GROUP_GAP[r.group]) return
    if (this.live >= 8) return
    this.last.set(id, now)
    if (r.group) this.last.set(r.group, now)
    let buf = this.buffers.get(id)
    if (!buf) {
      const data = renderSfx(id, ctx.sampleRate)
      buf = ctx.createBuffer(1, data.length, ctx.sampleRate)
      buf.copyToChannel(data, 0)
      this.buffers.set(id, buf)
    }
    const src = ctx.createBufferSource()
    src.buffer = buf
    // A touch of pitch variety on the small sounds so repeats don't sound stamped.
    if (r.len < 0.3) src.playbackRate.value = 1 + (Math.random() - 0.5) * 0.04
    const g = ctx.createGain()
    g.gain.value = r.gain * level
    src.connect(g).connect(this.out)
    this.live++
    this.plays++
    src.onended = () => { this.live--; g.disconnect() }
    src.start(now + 0.005)
  }
}

/** Which interface sound a click on this element makes (null: none). */
export function clickSound(el: Element): SfxId | null {
  const h = el as HTMLElement
  const s = h.dataset?.sfx
  if (s === 'none') return null
  if (s && s in RECIPES) return s as SfxId
  if ((h as HTMLButtonElement).disabled || h.getAttribute('aria-disabled') === 'true' || h.classList.contains('disabled')) return 'deny'
  if (h.dataset?.action === 'speed') return h.dataset.arg === '0' ? 'pause' : 'resume'
  if (h.classList.contains('primary')) return 'confirm'
  return 'click'
}
