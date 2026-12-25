import * as THREE from 'three'
import type { MeshGround } from './planetMesh'

/**
 * The moving sea of an ocean world. One set of waves, each a plain sine of fixed
 * length travelling at the speed gravity gives it, is shared by the CPU (what
 * floats rides on it), the planet's surface shader (slopes only) and a disc of
 * finely divided water round the site in view (real height). The weather changes
 * how high each wave is, never how long: a wind sea is mostly the short ones, a
 * storm brings in the long ones.
 */

/** Wavelengths, metres. The last ones are ripples: too short for the mesh, shading only. */
export const WAVE_M = [560, 410, 300, 222, 163, 118, 84, 59, 40, 27, 13.3, 7.1, 3.7]
/** The first ones move the water; the rest only shade it. */
export const TALL_WAVES = 10
/** How far each runs off the wind, degrees: swell from far storms comes in from its own side. */
const OFF_DEG = [44, -12, 27, -38, 8, -57, 36, -20, 66, -44, 14, -72, 40]
/** Which other wave's direction each one's crests are bent along, so that no crest runs on for ever. */
export const bentBy = (i: number): number => (i + 4) % WAVE_M.length
/** Radius of the disc of moving water, metres. */
const DISC_M = 4500

export interface WaveUniforms {
  /** Direction of travel (planet axes) and wave number, 1/m. */
  uWaveA: { value: THREE.Vector4[] }
  /** Height above the mean, m, and phase at the anchor. */
  uWaveB: { value: THREE.Vector2[] }
  /** Significant wave height, m, and how much of the water breaks into foam, 0–1. */
  uSeaState: { value: THREE.Vector2 }
}

export function waveUniforms(): WaveUniforms {
  return {
    uWaveA: { value: WAVE_M.map(L => new THREE.Vector4(1, 0, 0, 2 * Math.PI / L)) },
    uWaveB: { value: WAVE_M.map(() => new THREE.Vector2()) },
    uSeaState: { value: new THREE.Vector2(2, 0) },
  }
}

/** Heights of the waves for a sea of significant height `hs` (m) under gravity `grav`: a fully grown sea's spectrum. */
export function waveHeights(hs: number, grav: number): number[] {
  // Longest waves carry the energy once the sea is grown: peak period from height, for this gravity.
  const peak = Math.sqrt(0.162 * grav / Math.max(0.2, hs))
  const om = WAVE_M.map(L => Math.sqrt(grav * 2 * Math.PI / L))
  const e = om.map((w, i) => {
    if (i >= TALL_WAVES) return 0
    const band = ((om[i + 1] ?? w * 1.2) - (om[i - 1] ?? w * 0.85)) / 2
    return band * w ** -5 * Math.exp(-1.25 * (peak / w) ** 4)
  })
  const sum = e.reduce((a, b) => a + b, 0)
  // hs is four times the standard deviation; a sine of height a has the variance a²/2.
  return e.map((v, i) => i < TALL_WAVES ? Math.sqrt(2 * (hs / 4) ** 2 * v / sum) : WAVE_M[i] * 0.009 * Math.min(1.4, 0.5 + hs * 0.12))
}

/** How far a crest is bent at a place, radians of the wave (`bendOf` in the shader is the same). */
const bend = (q: number, i: number) => 1.5 * Math.sin(q * 0.21 + i * 1.7) + 1.1 * Math.sin(q * 0.083 + i * 4.1)
export const BEND_GLSL = 'float bendOf(float q, float i) { return 1.5 * sin(q * 0.21 + i * 1.7) + 1.1 * sin(q * 0.083 + i * 4.1); }'

export class SeaWaves {
  private readonly om: number[]
  private clock = 0
  private hs = -1
  private heading: number | null = null

  constructor(readonly u: WaveUniforms, private readonly anchor: THREE.Vector3, private readonly radiusM: number, private readonly grav: number) {
    this.om = WAVE_M.map(L => Math.sqrt(grav * 2 * Math.PI / L))
  }

  /** Significant wave height as drawn now, m. */
  get height(): number { return Math.max(0, this.hs) }

  /** Turn the waves to run with the wind (`deg` from north, blowing toward) at the anchor. Only while nobody is looking closely: they all jump. */
  aim(deg: number, east: THREE.Vector3, north: THREE.Vector3): void {
    this.heading = deg
    OFF_DEG.forEach((o, i) => {
      const a = (deg + o) * Math.PI / 180
      const d = this.u.uWaveA.value[i]
      const v = east.clone().multiplyScalar(Math.sin(a)).addScaledVector(north, Math.cos(a))
      d.set(v.x, v.y, v.z, d.w)
    })
  }

  get aimed(): boolean { return this.heading !== null }

  /** Move on by `dt` seconds, growing or falling toward a sea of `hs` metres (`snap`: at once). */
  update(dt: number, hs: number, snap: boolean): void {
    this.clock += dt
    this.hs = snap || this.hs < 0 ? hs : this.hs + (hs - this.hs) * (1 - Math.exp(-dt / 6))
    const a = waveHeights(this.hs, this.grav)
    this.om.forEach((w, i) => this.u.uWaveB.value[i].set(a[i], -((w * this.clock) % (2 * Math.PI))))
    this.u.uSeaState.value.set(this.hs, THREE.MathUtils.smoothstep(this.hs, 2.2, 9))
  }

  /** Height of the water over its mean at a point of the planet frame, metres. */
  at(p: THREE.Vector3): number {
    let y = 0
    for (let i = 0; i < TALL_WAVES; i++) {
      const d = this.u.uWaveA.value[i], b = this.u.uWaveB.value[i]
      const c = this.u.uWaveA.value[bentBy(i)], x = p.x - this.anchor.x, py = p.y - this.anchor.y, z = p.z - this.anchor.z
      const along = this.radiusM * (x * d.x + py * d.y + z * d.z), across = this.radiusM * (x * c.x + py * c.y + z * c.z)
      y += b.x * Math.cos(d.w * along + b.y + bend(d.w * across, i))
    }
    return y
  }
}

/** The disc of moving water round a site. It replaces the planet's own mesh there (which gets a hole cut). */
export class SeaDisc {
  readonly mesh: THREE.Mesh
  /** Radius, planet radii. */
  readonly radius: number

  constructor(readonly centre: THREE.Vector3, ground: MeshGround, radiusM: number, material: THREE.Material, fine: boolean) {
    this.radius = DISC_M / radiusM
    const segs = fine ? 288 : 144, grow = fine ? 0.032 : 0.06, first = fine ? 5 : 9
    const radii = [0]
    while (radii[radii.length - 1] < DISC_M) {
      const r = radii[radii.length - 1]
      radii.push(Math.min(DISC_M, r + Math.max(first, r * grow)))
    }
    const up = centre.clone().normalize()
    const side = new THREE.Vector3().crossVectors(up, Math.abs(up.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).normalize()
    const fwd = new THREE.Vector3().crossVectors(side, up)
    const n = radii.length * segs
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), sea = new Float32Array(n * 2)
    const p = new THREE.Vector3(), q = new THREE.Vector3()
    radii.forEach((r, i) => {
      const step = Math.max(first, r * grow, r * 2 * Math.PI / segs)
      const fade = 1 - THREE.MathUtils.smoothstep(r, DISC_M * 0.55, DISC_M * 0.96)
      for (let j = 0; j < segs; j++) {
        const k = i * segs + j, a = j / segs * Math.PI * 2
        p.copy(centre).addScaledVector(side, Math.cos(a) * r / radiusM).addScaledVector(fwd, Math.sin(a) * r / radiusM).normalize()
        q.copy(p).multiplyScalar(ground.at(p.x, p.y, p.z))
        pos.set([q.x - centre.x, q.y - centre.y, q.z - centre.z], k * 3)
        nor.set([p.x, p.y, p.z], k * 3)
        // The planet map's own coordinates (three.js sphere), kept from wrapping inside the disc.
        let u = Math.atan2(p.z, -p.x) / (2 * Math.PI)
        const u0 = Math.atan2(centre.z, -centre.x) / (2 * Math.PI)
        u += Math.round(u0 - u)
        uv.set([u, 1 - Math.acos(Math.max(-1, Math.min(1, p.y))) / Math.PI], k * 2)
        sea.set([step, fade], k * 2)
      }
    })
    const index: number[] = []
    for (let i = 0; i + 1 < radii.length; i++) for (let j = 0; j < segs; j++) {
      const a = i * segs + j, b = i * segs + (j + 1) % segs, c = a + segs, d = b + segs
      if (i > 0) index.push(a, b, c)
      index.push(b, d, c)
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
    geo.setAttribute('aSea', new THREE.BufferAttribute(sea, 2))
    geo.setIndex(index)
    // Wind the faces outward whichever way the axes came out.
    const [i0, i1, i2] = [index[0], index[1], index[2]].map(k => new THREE.Vector3().fromArray(pos, k * 3))
    if (i1.sub(i0).cross(i2.sub(i0)).dot(up) < 0) {
      for (let k = 0; k < index.length; k += 3) [index[k], index[k + 1]] = [index[k + 1], index[k]]
      geo.setIndex(index)
    }
    this.mesh = new THREE.Mesh(geo, material)
    this.mesh.position.copy(centre)
    this.mesh.receiveShadow = true
    this.mesh.frustumCulled = false
  }

  dispose(): void {
    this.mesh.geometry.dispose()
    ;(this.mesh.material as THREE.Material).dispose()
  }
}
