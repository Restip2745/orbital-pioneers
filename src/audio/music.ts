/**
 * In-game soundtrack: one looping track per story stage, with sample-accurate
 * loops (Web Audio, not <audio loop>, which leaves a gap on every repeat) and
 * an equal-power crossfade that starts on the next bar line of the outgoing
 * track, so a stage change sounds like the music moving on rather than a cut.
 *
 * Mobile notes: the AudioContext only starts after a tap or key (unlock()),
 * it is suspended while the tab is hidden, and only the playing track and the
 * one fading in are kept decoded (a 2-minute stereo track is ~45 MB as PCM).
 */
import type { MusicStage } from './stages'

/** Crossfade length, seconds. */
const XFADE = 6
/** Prefer a 4-bar phrase boundary if one comes within this many seconds; else the next bar. */
const PHRASE_WAIT = 10

interface Voice {
  stage: MusicStage
  src: AudioBufferSourceNode
  gain: GainNode
  /** Context time at which the voice's loopStart was (or will be) played. */
  t0: number
}

type Ctx = AudioContext

export class MusicDirector {
  private ctx: Ctx | null = null
  private master: GainNode | null = null
  /** Ducks the soundtrack while the pause menu plays its own music. */
  private duckGain: GainNode | null = null
  private voice: Voice | null = null
  private outgoing: Voice[] = []
  private buffers = new Map<string, Promise<AudioBuffer>>()
  /** The stage asked for most recently (may still be loading). */
  private want: MusicStage | null = null
  private ducked = false
  private vol: number

  constructor(private base: string, volume: number, private onError: (e: unknown) => void = () => {}) {
    this.vol = volume
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return
      if (document.hidden) void this.ctx.suspend()
      else if (this.vol > 0) void this.ctx.resume()
    })
  }

  /** Call from a click / key handler: browsers only let audio start after a gesture. */
  unlock(): void {
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!AC) return
      // iOS: play through the silent switch like <audio> does (Safari 16.4+).
      const nav = navigator as unknown as { audioSession?: { type: string } }
      if (nav.audioSession) nav.audioSession.type = 'playback'
      this.ctx = new AC({ latencyHint: 'playback' })
      this.master = this.ctx.createGain()
      this.master.gain.value = this.vol
      this.duckGain = this.ctx.createGain()
      this.duckGain.gain.value = this.ducked ? 0 : 1
      this.duckGain.connect(this.master).connect(this.ctx.destination)
      if (this.want) this.play(this.want)
    }
    if (this.ctx.state !== 'running' && this.vol > 0 && !document.hidden) void this.ctx.resume()
  }

  get volume(): number { return this.vol }

  setVolume(v: number): void {
    this.vol = v
    if (!this.ctx || !this.master) return
    this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05)
    if (v <= 0) void this.ctx.suspend()
    else if (!document.hidden) {
      void this.ctx.resume()
      if (this.want && !this.voice) this.play(this.want)
    }
  }

  /** Fade the soundtrack down (pause menu has its own music) or back up. */
  duck(on: boolean): void {
    this.ducked = on
    if (!this.ctx || !this.duckGain) return
    const g = this.duckGain.gain, t = this.ctx.currentTime
    g.cancelScheduledValues(t)
    g.setValueAtTime(g.value, t)
    g.linearRampToValueAtTime(on ? 0 : 1, t + (on ? 1.2 : 2.5))
  }

  get current(): MusicStage | null { return this.want }

  /** Go to a stage's track. Same stage: nothing happens. First call: fades in. */
  play(stage: MusicStage): void {
    const same = this.want?.id === stage.id
    this.want = stage
    if (!this.ctx || this.vol <= 0) return
    if (same && this.voice?.stage.id === stage.id) return
    void this.load(stage).then(buf => {
      // Asked for something else while this was loading.
      if (this.want?.id !== stage.id || this.voice?.stage.id === stage.id) return
      this.start(stage, buf)
    }).catch(e => this.onError(e))
  }

  /** Stop everything (e.g. leaving a game for the main menu). */
  stop(fade = 1.5): void {
    this.want = null
    if (!this.ctx) return
    const t = this.ctx.currentTime
    for (const v of [this.voice, ...this.outgoing]) if (v) this.release(v, t, fade)
    this.voice = null
  }

  private load(stage: MusicStage): Promise<AudioBuffer> {
    let p = this.buffers.get(stage.id)
    if (!p) {
      const ctx = this.ctx!
      p = fetch(this.base + stage.file)
        .then(r => { if (!r.ok) throw new Error(`${stage.file}: ${r.status}`); return r.arrayBuffer() })
        .then(data => new Promise<AudioBuffer>((ok, bad) => ctx.decodeAudioData(data, ok, bad)))
      p.catch(() => this.buffers.delete(stage.id))
      this.buffers.set(stage.id, p)
    }
    return p
  }

  private start(stage: MusicStage, buf: AudioBuffer): void {
    const ctx = this.ctx!
    const now = ctx.currentTime
    const prev = this.voice
    const src = ctx.createBufferSource()
    src.buffer = buf
    src.loop = true
    src.loopStart = stage.loopStart
    src.loopEnd = Math.min(stage.loopEnd, buf.duration)
    const gain = ctx.createGain()
    gain.gain.value = 0
    src.connect(gain).connect(this.duckGain!)
    // Line the change up with the outgoing track's bar lines.
    const at = prev ? this.nextBoundary(prev, now + 0.1) : now + 0.05
    src.start(at, stage.loopStart)
    const fadeIn = prev ? XFADE : 3
    gain.gain.setValueCurveAtTime(curve(true), at, fadeIn)
    if (prev) this.release(prev, at, XFADE)
    this.voice = { stage, src, gain, t0: at }
  }

  /** Fade a voice out from time `at` and free it afterwards. */
  private release(v: Voice, at: number, len: number): void {
    const ctx = this.ctx!
    const g = v.gain.gain
    g.cancelScheduledValues(at)
    const from = at <= ctx.currentTime ? g.value : 1
    g.setValueAtTime(from, at)
    try {
      g.setValueCurveAtTime(curve(false).map(x => x * from), at, len)
    } catch {
      g.linearRampToValueAtTime(0, at + len)
    }
    v.src.stop(at + len + 0.05)
    this.outgoing.push(v)
    v.src.onended = () => {
      v.src.disconnect(); v.gain.disconnect()
      this.outgoing = this.outgoing.filter(x => x !== v)
      // Drop decoded audio nobody plays any more (phones are short on memory).
      const live = new Set([this.voice?.stage.id, this.want?.id, ...this.outgoing.map(x => x.stage.id)])
      for (const id of [...this.buffers.keys()]) if (!live.has(id)) this.buffers.delete(id)
    }
  }

  /** Next bar (or 4-bar phrase, if close) of a playing voice after context time `t`. */
  private nextBoundary(v: Voice, t: number): number {
    const bar = 60 / v.stage.bpm * v.stage.beatsPerBar
    const len = v.stage.loopEnd - v.stage.loopStart
    if (!(bar > 0) || !(len > 0)) return t
    const pos = ((t - v.t0) % len + len) % len
    const nextBar = Math.ceil(pos / bar - 1e-6) * bar
    const nextPhrase = Math.ceil(pos / (bar * 4) - 1e-6) * bar * 4
    let target = nextPhrase - pos <= PHRASE_WAIT ? nextPhrase : nextBar
    if (target > len) target = len
    return t + (target - pos)
  }
}

let curves: [Float32Array, Float32Array] | null = null
/** Equal-power fade curves (in / out), so the loudness doesn't dip mid-crossfade. */
function curve(fadeIn: boolean): Float32Array {
  if (!curves) {
    const n = 128
    const a = new Float32Array(n), b = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      const x = i / (n - 1)
      a[i] = Math.sin(x * Math.PI / 2)
      b[i] = Math.cos(x * Math.PI / 2)
    }
    curves = [a, b]
  }
  return fadeIn ? curves[0] : curves[1]
}
