/**
 * Plays the ambient beds (src/audio/ambientBeds.ts) on the effects' audio
 * context, gliding between them as the camera moves.
 */
import { BEDS, ambientMix, renderBed, type AmbientScene, type BedId, type BedLevels } from './ambientBeds'
import AmbientWorker from './ambient.worker?worker&inline'

export { ambientMix, type AmbientScene } from './ambientBeds'

// ── Player ─────────────────────────────────────────────────────────────────

/** Render beds in a worker when we can (no frame hitch); on the main thread if not. */
function bedRenderer(): (id: BedId, sr: number) => Promise<Float32Array<ArrayBuffer>> {
  let worker: Worker | null = null
  const waiting = new Map<BedId, (d: Float32Array<ArrayBuffer>) => void>()
  try {
    worker = new AmbientWorker()
    worker.onmessage = (e: MessageEvent<{ id: BedId; data: Float32Array<ArrayBuffer> }>) => {
      waiting.get(e.data.id)?.(e.data.data)
      waiting.delete(e.data.id)
    }
    // A page that may not start workers: render here instead, now and from then on.
    worker.onerror = () => {
      worker = null
      for (const [id, ok] of waiting) ok(renderBed(id, rate))
      waiting.clear()
    }
  } catch { worker = null }
  let rate = 48000
  return (id, sr) => {
    rate = sr
    if (!worker) return Promise.resolve(renderBed(id, sr))
    const w = worker
    return new Promise(ok => {
      waiting.set(id, ok)
      w.postMessage({ id, sr })
    })
  }
}

export class Ambience {
  private bus: GainNode | null = null
  private render: ReturnType<typeof bedRenderer> | null = null
  private loading = new Set<BedId>()
  private voices = new Map<BedId, { src: AudioBufferSourceNode; gain: GainNode }>()
  private vol: number
  private want: BedLevels = { ark: 0, wind: 0, storm: 0, base: 0, rain: 0 }

  /** `ctx` is the sound-effect context, once audio has been unlocked. */
  constructor(private ctx: () => AudioContext | null, volume: number) {
    this.vol = volume
  }

  get volume(): number { return this.vol }

  setVolume(v: number): void {
    this.vol = v
    const c = this.ctx()
    if (c && this.bus) this.bus.gain.setTargetAtTime(v, c.currentTime, 0.1)
  }

  /** Glide toward the levels for this scene (call a few times a second). */
  update(scene: AmbientScene): void {
    this.set(ambientMix(scene))
  }

  /** Fade everything out (leaving a game for the menu). */
  silence(): void {
    this.set({ ark: 0, wind: 0, storm: 0, base: 0, rain: 0 })
  }

  private set(levels: BedLevels): void {
    this.want = levels
    const c = this.ctx()
    if (!c || c.state !== 'running') return
    if (!this.bus) {
      this.bus = c.createGain()
      this.bus.gain.value = this.vol
      this.bus.connect(c.destination)
    }
    for (const id of Object.keys(BEDS) as BedId[]) {
      const target = this.vol > 0 ? levels[id] * BEDS[id].gain : 0
      const v = this.voices.get(id)
      // Places blend over a couple of seconds.
      if (v) v.gain.gain.setTargetAtTime(target, c.currentTime, 0.9)
      // Only make a bed once it is needed; it fades in when ready.
      else if (target >= 0.002) this.load(c, id)
    }
  }

  private load(c: AudioContext, id: BedId): void {
    if (this.loading.has(id)) return
    this.loading.add(id)
    this.render ??= bedRenderer()
    void this.render(id, c.sampleRate).then(data => {
      const buf = c.createBuffer(1, data.length, c.sampleRate)
      buf.copyToChannel(data, 0)
      const src = c.createBufferSource()
      src.buffer = buf
      src.loop = true
      const gain = c.createGain()
      gain.gain.value = 0
      src.connect(gain).connect(this.bus!)
      // Start each bed somewhere in its loop so layers don't line up the same way every time.
      src.start(c.currentTime + 0.02, Math.random() * buf.duration)
      this.voices.set(id, { src, gain })
      const target = this.vol > 0 ? this.want[id] * BEDS[id].gain : 0
      gain.gain.setTargetAtTime(target, c.currentTime, 0.9)
    })
  }

  /** The levels last asked for (for tests and the debug handle). */
  get levels(): BedLevels { return this.want }
}
