/** Deterministic pseudo-random numbers and 3D noise, so a seed always makes the same planet. */

export function hashSeed(seed: string | number): number {
  const s = String(seed)
  let h = 1779033703 ^ s.length
  for (let i = 0; i < s.length; i++) {
    h = Math.imul(h ^ s.charCodeAt(i), 3432918353)
    h = (h << 13) | (h >>> 19)
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507)
  h = Math.imul(h ^ (h >>> 13), 3266489909)
  return (h ^= h >>> 16) >>> 0
}

/** mulberry32: small, fast, good enough for gameplay. */
export class Rng {
  private a: number
  constructor(seed: number) {
    this.a = seed >>> 0
  }
  next(): number {
    let t = (this.a += 0x6d2b79f5)
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  range(lo: number, hi: number): number {
    return lo + (hi - lo) * this.next()
  }
  int(lo: number, hi: number): number {
    return Math.floor(this.range(lo, hi + 1))
  }
  chance(p: number): boolean {
    return this.next() < p
  }
  /** Approximately normal, mean 0, sd 1. */
  gauss(): number {
    let u = 0
    for (let i = 0; i < 6; i++) u += this.next()
    return (u - 3) / Math.SQRT1_2
  }
  get state(): number {
    return this.a
  }
  set state(v: number) {
    this.a = v >>> 0
  }
}

/** Seeded 3D gradient noise (Perlin-style), range roughly [-1, 1]. */
export class Noise3 {
  private perm: Uint8Array
  constructor(seed: number) {
    const rng = new Rng(seed)
    const p = new Uint8Array(256)
    for (let i = 0; i < 256; i++) p[i] = i
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(rng.next() * (i + 1))
      const t = p[i]
      p[i] = p[j]
      p[j] = t
    }
    this.perm = new Uint8Array(512)
    for (let i = 0; i < 512; i++) this.perm[i] = p[i & 255]
  }

  private grad(h: number, x: number, y: number, z: number): number {
    const u = h < 8 ? x : y
    const v = h < 4 ? y : h === 12 || h === 14 ? x : z
    return ((h & 1) === 0 ? u : -u) + ((h & 2) === 0 ? v : -v)
  }

  noise(x: number, y: number, z: number): number {
    const P = this.perm
    const X = Math.floor(x) & 255
    const Y = Math.floor(y) & 255
    const Z = Math.floor(z) & 255
    x -= Math.floor(x)
    y -= Math.floor(y)
    z -= Math.floor(z)
    const u = x * x * x * (x * (x * 6 - 15) + 10)
    const v = y * y * y * (y * (y * 6 - 15) + 10)
    const w = z * z * z * (z * (z * 6 - 15) + 10)
    const A = P[X] + Y, AA = P[A] + Z, AB = P[A + 1] + Z
    const B = P[X + 1] + Y, BA = P[B] + Z, BB = P[B + 1] + Z
    const g = (i: number) => P[i] & 15
    const lerp = (t: number, a: number, b: number) => a + t * (b - a)
    return lerp(w,
      lerp(v,
        lerp(u, this.grad(g(AA), x, y, z), this.grad(g(BA), x - 1, y, z)),
        lerp(u, this.grad(g(AB), x, y - 1, z), this.grad(g(BB), x - 1, y - 1, z))),
      lerp(v,
        lerp(u, this.grad(g(AA + 1), x, y, z - 1), this.grad(g(BA + 1), x - 1, y, z - 1)),
        lerp(u, this.grad(g(AB + 1), x, y - 1, z - 1), this.grad(g(BB + 1), x - 1, y - 1, z - 1))))
  }

  fbm(x: number, y: number, z: number, octaves: number, lacunarity = 2, gain = 0.5): number {
    let sum = 0, amp = 0.5, freq = 1, norm = 0
    for (let i = 0; i < octaves; i++) {
      sum += amp * this.noise(x * freq, y * freq, z * freq)
      norm += amp
      amp *= gain
      freq *= lacunarity
    }
    return sum / norm
  }

  /** Ridged multifractal — sharp ridges for mountain chains. */
  ridged(x: number, y: number, z: number, octaves: number): number {
    let sum = 0, amp = 0.5, freq = 1, norm = 0
    for (let i = 0; i < octaves; i++) {
      const n = 1 - Math.abs(this.noise(x * freq, y * freq, z * freq))
      sum += amp * n * n
      norm += amp
      amp *= 0.5
      freq *= 2.1
    }
    return sum / norm
  }
}
