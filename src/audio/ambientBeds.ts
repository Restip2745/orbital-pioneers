/**
 * Ambient sound: quiet looping beds under the music that say where the camera
 * is. Aboard (or looking at) the ark you hear its hull: the reactor's mains
 * hum and the air handlers. Down near the ground you hear the planet's thin
 * wind, louder and harsher inside a dust storm, and no wind at all on an
 * airless world. Close to an outpost its machinery joins in: generators,
 * fans and the slow cycle of a pump. Over an open sea there is water: slow
 * wash round the columns, and in high waves the boom and hiss of breakers.
 *
 * Like the sound effects, the beds are made in code (src/audio/sfx.ts has the
 * synth kit's idea; this file has its own seamless-loop recipes). Each bed is
 * rendered once, the first time it is needed, and loops sample-accurately;
 * levels glide between places so nothing ever cuts.
 */

export type BedId = 'ark' | 'wind' | 'storm' | 'base' | 'rain' | 'sea' | 'surf'
export type BedLevels = Record<BedId, number>
export const SILENT: BedLevels = { ark: 0, wind: 0, storm: 0, base: 0, rain: 0, sea: 0, surf: 0 }

/** Where the camera is and what is around it: what the mix is decided from. */
export interface AmbientScene {
  /** 'ship' = looking at the ark; 'planet' = the whole world from space; 'ground' = a region or a unit. */
  focus: 'ship' | 'planet' | 'ground'
  /** Camera height above the surface, km. */
  altKm: number
  /** Surface pressure, kPa (0 = airless: no wind). */
  pressureKPa: number
  /** A dust storm over the place in view. */
  storm: boolean
  /** How windy it is there, 0–1 (0.5 = an ordinary day), and how hard it is raining. */
  gust?: number
  rain?: number
  /** Significant height of the waves there, m (0 = no open sea). */
  waves?: number
  /** Buildings at the outpost in view (0 = no outpost). */
  buildings: number
}

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v))
/** 1 below `near` km, 0 above `far` km, smooth (log-distance) in between. */
const closeness = (alt: number, near: number, far: number) =>
  clamp(Math.log(far / Math.max(alt, 1e-3)) / Math.log(far / near))

/** How loud each bed should be for a scene (0..1 each, before the master volume). */
export function ambientMix(s: AmbientScene): BedLevels {
  // Wind needs air: Mars-thin air (~1 kPa) is a soft wind, Earth-thick air a full one.
  const air = s.pressureKPa <= 0.05 ? 0 : clamp(0.55 + 0.25 * Math.log10(s.pressureKPa))
  const ground = s.focus === 'ground' ? closeness(s.altKm, 3, 80) : 0
  const wind = air * ground * (0.55 + 0.9 * clamp(s.gust ?? 0.5))
  const ark = s.focus === 'ship' ? 1 : s.focus === 'planet' ? 0.3 : 0.3 * (1 - ground)
  const base = s.buildings > 0 && s.focus === 'ground'
    ? closeness(s.altKm, 2, 25) * clamp(0.45 + 0.12 * Math.log2(s.buildings))
    : 0
  // Waves: heard from a little higher than rain. Under about 4 m they wash; from there on they break.
  const waves = s.waves ?? 0, water = waves > 0 && s.focus === 'ground' ? closeness(s.altKm, 1.5, 30) : 0
  const rough = clamp((waves - 3.5) / 6)
  return {
    ark,
    wind: s.storm ? wind * 0.35 : wind,
    storm: s.storm && air > 0 ? clamp(air * 1.4 + 0.1) * ground : 0,
    base,
    // Drops are only heard close to the ground they fall on.
    rain: air > 0 && s.focus === 'ground' ? clamp(s.rain ?? 0) * closeness(s.altKm, 1.5, 20) : 0,
    sea: water * clamp(0.45 + waves * 0.12) * (1 - 0.6 * rough),
    surf: water * rough,
  }
}

// ── Loop recipes ───────────────────────────────────────────────────────────

const TAU = Math.PI * 2

function noise(seed: number): () => number {
  let s = seed >>> 0 || 1
  return () => {
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5
    return ((s >>> 0) / 0xffffffff) * 2 - 1
  }
}
function lowpass(cut: number, sr: number): (x: number) => number {
  const a = 1 - Math.exp(-TAU * cut / sr)
  let y = 0
  return x => (y += a * (x - y))
}
/** State-variable band-pass whose centre can move every sample. */
function svf(q: number, sr: number): (x: number, f: number) => number {
  let lp = 0, bp = 0
  return (x, f) => {
    const k = 2 * Math.sin(Math.PI * Math.min(f, sr / 6) / sr)
    lp += k * bp
    const hp = x - lp - bp / q
    bp += k * hp
    return bp
  }
}
/**
 * A smooth random curve that repeats exactly every `len` seconds: a few sines
 * whose periods divide the loop, so slow gusts never jump at the seam.
 */
function gusts(len: number, seed: number, slow = 1): (t: number) => number {
  const r = noise(seed)
  const parts = [1, 2, 3, 5, 8].map(k => ({ k: Math.max(1, Math.round(k * slow)), a: 1 / k, p: r() * Math.PI }))
  const norm = parts.reduce((s, p) => s + p.a, 0)
  return t => 0.5 + 0.5 * parts.reduce((s, p) => s + p.a * Math.sin(TAU * p.k * t / len + p.p), 0) / norm
}

interface BedRecipe {
  /** Loop length, seconds. */
  len: number
  /** Level of this bed at full mix (beds are quiet; effects and music sit on top). */
  gain: number
  render(out: Float32Array, sr: number, len: number): void
}

export const BEDS: Record<BedId, BedRecipe> = {
  // The ark's hull: mains hum with a slow beat, the air handlers' rush.
  ark: {
    len: 12, gain: 0.16, render(o, sr, len) {
      const rnd = noise(101), lp1 = lowpass(320, sr), lp2 = lowpass(320, sr), hiss = lowpass(2600, sr)
      const breathe = gusts(len, 7, 0.5)
      for (let i = 0; i < o.length; i++) {
        const t = i / sr
        const n = rnd()
        // 1/12 Hz offsets keep the beating seamless over a 12 s loop.
        const hum = 0.5 * Math.sin(TAU * 50 * t) + 0.35 * Math.sin(TAU * (100 + 1 / len) * t)
          + 0.12 * Math.sin(TAU * 150 * t) + 0.05 * Math.sin(TAU * (400 + 2 / len) * t)
        o[i] = 0.55 * hum + (2.2 * lp2(lp1(n)) + 0.06 * hiss(n)) * (0.8 + 0.4 * breathe(t))
      }
    },
  },
  // Thin-air wind: a low rush that swells and fades, a faint whistle on the gusts.
  wind: {
    len: 16, gain: 0.3, render(o, sr, len) {
      const rnd = noise(202), lp1 = lowpass(260, sr), lp2 = lowpass(260, sr), bp = svf(6, sr)
      const g = gusts(len, 13), w = gusts(len, 17, 1.6)
      for (let i = 0; i < o.length; i++) {
        const t = i / sr
        const n = rnd(), gt = g(t)
        o[i] = 2.6 * lp2(lp1(n)) * (0.25 + 0.9 * gt * gt) + 0.25 * bp(n, 500 + 700 * w(t)) * gt * gt * gt
      }
    },
  },
  // Inside a dust storm: a louder, brighter, restless roar and the hiss of grit.
  storm: {
    len: 14, gain: 0.34, render(o, sr, len) {
      const rnd = noise(303), lp1 = lowpass(700, sr), lp2 = lowpass(700, sr), bp = svf(2, sr)
      const g = gusts(len, 23, 2), h = gusts(len, 29, 3)
      let hp = 0
      for (let i = 0; i < o.length; i++) {
        const t = i / sr
        const n = rnd(), gt = g(t)
        const grit = n - (hp += 0.15 * (n - hp))
        o[i] = 1.8 * lp2(lp1(n)) * (0.5 + 0.7 * gt) + 0.5 * bp(n, 250 + 600 * gt) * gt + 0.06 * grit * h(t)
      }
    },
  },
  // Rain on the ground and on roofs: a soft broadband hiss with drops standing out of it.
  rain: {
    len: 11, gain: 0.24, render(o, sr, len) {
      const rnd = noise(505), lp1 = lowpass(5200, sr), lp2 = lowpass(900, sr), drop = svf(5, sr)
      const g = gusts(len, 37, 1.5)
      let hit = 0, f = 1800
      for (let i = 0; i < o.length; i++) {
        const t = i / sr
        const n = rnd()
        // About 60 drops a second close by, each a short ring at its own pitch.
        if (rnd() > 1 - 120 / sr) { hit = 0.6 + 0.4 * rnd(); f = 1500 + 900 * (1 + rnd()) }
        hit *= 1 - 260 / sr
        o[i] = (0.3 * lp1(n) + 1.1 * lp2(n)) * (0.75 + 0.35 * g(t)) + 0.5 * drop(n * hit, f)
      }
    },
  },
  // A moderate sea round the columns: long swells of low rush, and the lighter wash that follows each.
  sea: {
    len: 18, gain: 0.26, render(o, sr, len) {
      const rnd = noise(606), lo1 = lowpass(330, sr), lo2 = lowpass(330, sr), hi = lowpass(2800, sr), lap = svf(3, sr)
      const g = gusts(len, 41), w = gusts(len, 43, 3)
      let hp = 0
      for (let i = 0; i < o.length; i++) {
        const t = i / sr, n = rnd()
        // One swell about every 6 s, its wash a second behind.
        const a = 0.5 + 0.5 * Math.sin(TAU * 3 * t / len), b = 0.5 + 0.5 * Math.sin(TAU * (3 * t / len - 0.17))
        const h = hi(n), wash = h - (hp += 0.06 * (h - hp))
        o[i] = 2.2 * lo2(lo1(n)) * (0.3 + 0.7 * a * a) + 0.5 * wash * b * b * b * (0.4 + 0.8 * g(t)) + 0.16 * lap(n, 420 + 500 * w(t)) * w(t) * w(t)
      }
    },
  },
  // High waves: the deep boom of each one going under the deck, its crest breaking, spray coming down.
  surf: {
    len: 16, gain: 0.36, render(o, sr, len) {
      const rnd = noise(707), deep1 = lowpass(95, sr), deep2 = lowpass(95, sr), mid = lowpass(1100, sr), hi = lowpass(5200, sr)
      const g = gusts(len, 47, 2)
      let hp = 0
      for (let i = 0; i < o.length; i++) {
        const t = i / sr, n = rnd()
        let boom = 0, crest = 0
        // Four breakers of different size in the loop, each up fast and away slowly.
        for (const [at, k] of [[0.5, 1], [4.7, 0.6], [8.2, 0.85], [12.4, 0.7]]) {
          const d = (t - at + len) % len
          boom += k * Math.min(1, d / 0.25) * Math.exp(-d / 0.9)
          crest += k * Math.min(1, d / 0.7) * Math.exp(-d / 1.7)
        }
        const h = hi(n), spray = h - (hp += 0.12 * (h - hp))
        o[i] = 9 * deep2(deep1(n)) * (0.2 + boom) + 0.9 * mid(n) * (0.18 + 0.8 * crest) + 0.45 * spray * crest * (0.5 + 0.7 * g(t))
      }
    },
  },
  // An outpost at work: generator hum, a fan's broadband whirr, a pump cycling every 4 s.
  base: {
    len: 12, gain: 0.2, render(o, sr) {
      const rnd = noise(404), fan = svf(0.8, sr), lp = lowpass(700, sr), thud = lowpass(140, sr)
      let ph = 0
      for (let i = 0; i < o.length; i++) {
        const t = i / sr
        ph += 120 / sr
        const saw = (ph % 1) * 2 - 1
        const n = rnd()
        const pumpT = t % 4
        const pump = (pumpT < 1.6 ? Math.sin(Math.PI * pumpT / 1.6) : 0) * thud(n) * 9
        o[i] = 0.35 * lp(saw) + 0.18 * fan(n, 900) * (0.85 + 0.15 * Math.sin(TAU * 3 * t)) + 0.3 * pump
      }
    },
  },
}

/** Render a bed as a seamless loop: the tail is cross-faded into the head. */
export function renderBed(id: BedId, sr: number): Float32Array<ArrayBuffer> {
  const r = BEDS[id]
  const n = Math.round(r.len * sr), fade = Math.round(1.5 * sr)
  const raw = new Float32Array(n + fade)
  r.render(raw, sr, r.len)
  const out = new Float32Array(n)
  out.set(raw.subarray(0, n))
  // Equal-power blend: the samples just past the loop end flow into its start.
  for (let i = 0; i < fade; i++) {
    const k = i / fade
    out[i] = raw[i] * Math.sin(k * Math.PI / 2) + raw[n + i] * Math.cos(k * Math.PI / 2)
  }
  let rms = 0
  for (const v of out) rms += v * v
  rms = Math.sqrt(rms / n)
  // Beds are matched by loudness (RMS), not peak.
  const k = rms > 0 ? 0.25 / rms : 0
  for (let i = 0; i < n; i++) out[i] = Math.max(-1, Math.min(1, out[i] * k))
  return out
}
