/**
 * Everyday weather in the picture (the rules are in sim/weather.ts).
 *
 *  - CloudShell: the clouds and dust veils of the whole planet seen from
 *    above. The same field that rains on an outpost is baked into a small
 *    texture a few rows a frame, drifts with the wind and gets its fine
 *    structure in the shader.
 *  - Precipitation: rain, drops of methane, snow, blowing dust and snow,
 *    ballistic ice, ash and the specks charged particles leave on a camera,
 *    in a box of space around what the camera looks at.
 *  - DustDevils: columns of dust wandering near the site.
 *
 * Everything moves on the weather clock: it stands still when the game is
 * paused and runs a little faster, never a thousand times faster, when time
 * does (a frame of real rain at a sol a second would be noise).
 */
import * as THREE from 'three'
import type { Precip } from '../data/weather'
import type { Game } from '../sim/game'
import { DEG } from '../sim/geo'
import { Rng } from '../sim/rng'
import { airAt, seasonPhase, weatherDef, type Weather } from '../sim/weather'

const TAU = Math.PI * 2

/** Seconds of visible motion for a frame: 0 when paused, and gently quicker at high game speeds. */
export function weatherStep(realDt: number, gameDt: number): number {
  if (gameDt <= 0 || realDt <= 0) return 0
  const rate = gameDt / realDt
  return Math.min(gameDt, realDt * Math.min(2.5, 1 + 0.3 * Math.max(0, Math.log10(rate / 60))))
}

// ── Clouds from orbit ─────────────────────────────────────────────────────

const CLOUD_FRAG = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_fragment>
  uniform sampler2D uA; uniform sampler2D uB;
  uniform float uMix; uniform vec3 uShift; uniform float uEvolve; uniform float uFade;
  uniform vec3 uSun; uniform vec3 uCloud; uniform vec3 uVeil; uniform vec3 uSunObj;
  varying vec3 vPos; varying vec3 vWN;
  float h(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float n3(vec3 p) {
    vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  vec2 cover(vec3 p) {
    float lon = atan(p.z, -p.x) / ${TAU.toFixed(7)};
    float lat = 0.5 + asin(clamp(p.y, -1.0, 1.0)) / ${Math.PI.toFixed(7)};
    return mix(texture2D(uA, vec2(lon - uShift.x, lat)).rg, texture2D(uB, vec2(lon - uShift.y, lat)).rg, uMix);
  }
  void main() {
    #include <logdepthbuf_fragment>
    vec3 p = normalize(vPos);
    vec2 c = cover(p);
    if (c.x + c.y < 0.01) discard;
    // Fine structure rides along with the drift.
    float a = uShift.z * ${TAU.toFixed(7)}, ca = cos(a), sa = sin(a);
    vec3 q = vec3(ca * p.x + sa * p.z, p.y * 1.35, -sa * p.x + ca * p.z);
    // Wisps are drawn out by the wind: bend the lookup with a slower noise first.
    vec3 bend = vec3(n3(q * 5.0 + uEvolve), n3(q * 5.0 + 19.0), n3(q * 5.0 - 7.0)) - 0.5;
    vec3 r = q * 11.0 + bend * 2.6 + vec3(0.0, uEvolve, 0.0);
    float n = 0.0, w = 0.42;
    for (int i = 0; i < OCTAVES; i++) { n += w * n3(r); r = r * 2.13 + 3.1; w *= 0.6; }
    float th = 1.12 - n * 1.25;
    float cloud = smoothstep(th, th + 0.3, c.x);
    float veil = c.y * (0.45 + 0.75 * n);
    float light = clamp(dot(normalize(vWN), normalize(uSun)) * 1.25 + 0.12, 0.0, 1.0);
    // Thick cloud shades itself a little: bright rims, greyer middles.
    vec3 col = uCloud * (0.80 + 0.45 * n - 0.16 * cloud);
    float al = cloud * 0.9;
    float mixA = al + veil * 0.7 * (1.0 - al);
    col = mix(uVeil * (0.75 + 0.5 * n), col, al / max(mixA, 1e-3));
    #ifdef SHADOWS
      // Cloud shadow on the ground beside it, down-sun.
      float sh = smoothstep(0.35, 0.8, cover(normalize(p + uSunObj * 0.012)).x) * 0.28 * (1.0 - mixA);
      col *= mixA / max(mixA + sh, 1e-3); mixA += sh;
    #endif
    gl_FragColor = vec4(col * light, mixA * uFade * smoothstep(0.0, 0.14, light));
  }`

export class CloudShell {
  readonly mesh: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>
  private tex: [THREE.DataTexture, THREE.DataTexture]
  private at = [0, 0]
  private W: number
  private H: number
  private row = -1
  private bakeT = 0
  /** Which texture is newest, and the real-time blend toward it. */
  private front = 0
  private blend = 1
  private has = false

  constructor(private g: Game, low: boolean) {
    this.W = low ? 112 : 176
    this.H = this.W / 2
    const make = () => {
      const t = new THREE.DataTexture(new Uint8Array(this.W * this.H * 4), this.W, this.H, THREE.RGBAFormat)
      t.wrapS = THREE.RepeatWrapping
      t.minFilter = t.magFilter = THREE.LinearFilter
      return t
    }
    this.tex = [make(), make()]
    const look = weatherDef(g).globe
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      defines: { OCTAVES: low ? 3 : 5, ...(low ? {} : { SHADOWS: 1 }) },
      uniforms: {
        uA: { value: this.tex[0] }, uB: { value: this.tex[1] }, uMix: { value: 0 }, uShift: { value: new THREE.Vector3() },
        uEvolve: { value: 0 }, uFade: { value: 0 }, uSun: { value: new THREE.Vector3(1, 0, 0) }, uSunObj: { value: new THREE.Vector3(1, 0, 0) },
        uCloud: { value: new THREE.Color(...(look?.cloud ?? [1, 1, 1])) }, uVeil: { value: new THREE.Color(...(look?.veil ?? [1, 1, 1])) },
      },
      vertexShader: `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        varying vec3 vPos; varying vec3 vWN;
        void main() {
          vPos = position; vWN = mat3(modelMatrix) * position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader: CLOUD_FRAG,
    })
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1 + (look?.heightKm ?? 24) / g.planet.radiusKm, 128, 64), mat)
    this.mesh.renderOrder = 1
    this.mesh.visible = false
  }

  /** @param fade how much of the clouds to show (0 near the ground, less over data layers). */
  update(realDt: number, fade: number, sun: THREE.Vector3, sunObj: THREE.Vector3): void {
    const def = weatherDef(this.g)
    this.mesh.visible = !!def.globe && fade > 0.01
    if (!this.mesh.visible) return
    const t = this.g.state.t, sol = this.g.solSeconds
    if (!this.has) { this.start(t); while (this.row >= 0) this.bake(8); this.blend = 1; this.has = true }
    else if (this.row >= 0) this.bake(this.W > 128 ? 6 : 4)
    else if (this.blend >= 1 && Math.abs(t - this.at[this.front]) > 0.03 * sol) this.start(t)
    this.blend = Math.min(1, this.blend + realDt / 0.5)
    const u = this.mesh.material.uniforms
    // Between bakes the pattern keeps drifting, so the clouds glide instead of stepping.
    const turn = (from: number) => (((def.driftDeg / 360) * (t - from)) / sol) % 1
    u.uShift.value.set(turn(this.at[0]), turn(this.at[1]), turn(0))
    u.uMix.value = this.front === 1 ? this.blend : 1 - this.blend
    u.uEvolve.value = ((t / sol) * def.pace * 1.5) % 500
    u.uFade.value = fade
    u.uSun.value.copy(sun)
    u.uSunObj.value.copy(sunObj)
  }

  private start(t: number): void {
    this.row = 0
    this.bakeT = t
  }

  private bake(rows: number): void {
    const back = this.has ? 1 - this.front : this.front
    const d = this.tex[back].image.data as Uint8Array
    const { globe } = weatherDef(this.g)
    const peri = seasonPhase(this.g, this.bakeT)
    for (const end = Math.min(this.H, this.row + rows); this.row < end; this.row++) {
      const lat = ((this.row + 0.5) / this.H - 0.5) * Math.PI
      for (let x = 0; x < this.W; x++) {
        const lon = ((x + 0.5) / this.W) * TAU
        const a = airAt(this.g, lat, lon, this.bakeT)
        const [cloud, veil] = globe!.cover(a.w, a.v, Math.abs(lat) / DEG, peri, this.g.planet.tidalLock ? this.g.terrain.sunAtLatLon(lat, lon) : 0)
        const i = (this.row * this.W + x) * 4
        d[i] = Math.max(0, Math.min(1, cloud)) * 255
        d[i + 1] = Math.max(0, Math.min(1, veil)) * 255
      }
    }
    if (this.row < this.H) return
    this.row = -1
    this.tex[back].needsUpdate = true
    this.at[back] = this.bakeT
    this.front = back
    this.blend = 0
    if (!this.has) this.at[1 - back] = this.bakeT
  }
}

// ── What falls and blows ──────────────────────────────────────────────────

interface PrecipLook {
  /** Fall speed, m/s, and how much of the wind it takes. */
  fall: number
  wind: number
  /** Streak length and width, as a share of the box. */
  len: number
  width: number
  alpha: number
  color: [number, number, number]
  /** Height of the layer as a share of the box (1 = the whole sky; less hugs the ground). */
  layer: number
  /** Side-to-side flutter. */
  sway?: number
  /** Light it gives or catches of its own (specks on a camera). */
  glow?: number
}

/** Terminal speeds follow each world's gravity and air (rain on Graven 6–9 m/s, methane on Seran 1.6 m/s). */
const PRECIP: Record<Precip, PrecipLook> = {
  rain: { fall: 9, wind: 0.5, len: 0.045, width: 0.0008, alpha: 0.36, color: [0.8, 0.86, 0.94], layer: 1 },
  methane: { fall: 1.7, wind: 0.6, len: 0.0085, width: 0.0026, alpha: 0.6, color: [0.96, 0.83, 0.6], layer: 1 },
  snow: { fall: 1.1, wind: 0.5, len: 0.0036, width: 0.0036, alpha: 0.85, color: [1, 1, 1], layer: 1, sway: 0.006 },
  ash: { fall: 1.3, wind: 0.4, len: 0.0046, width: 0.0034, alpha: 0.8, color: [0.2, 0.19, 0.19], layer: 1, sway: 0.008 },
  // No air: every grain follows its own arc and comes straight down.
  ice: { fall: 26, wind: 0, len: 0.012, width: 0.0011, alpha: 0.7, color: [0.88, 0.95, 1], layer: 1 },
  dust: { fall: 0.1, wind: 1, len: 0.16, width: 0.016, alpha: 0.11, color: [0.84, 0.62, 0.42], layer: 0.24, sway: 0.004 },
  drift: { fall: 0.25, wind: 1, len: 0.13, width: 0.008, alpha: 0.2, color: [0.95, 0.95, 0.97], layer: 0.13, sway: 0.004 },
}

const PRECIP_VERT = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_vertex>
  attribute vec4 aSeed;
  uniform vec3 uBox; uniform vec3 uOff; uniform vec3 uCentre; uniform vec3 uVel;
  uniform float uNear; uniform float uLen; uniform float uWidth; uniform float uRate; uniform float uSway; uniform float uClock; uniform float uHits;
  varying vec2 vUv; varying float vA;
  void main() {
    vUv = position.xy * 2.0;
    float on = step(aSeed.w, uRate);
    vec3 s = aSeed.xyz;
    vec3 f;
    if (uHits > 0.5) {
      // A charged particle lights a few pixels for one frame of the camera, anywhere in the picture.
      float tick = floor(uClock * 14.0 + aSeed.w * 7.0);
      f = fract(sin(s * 91.7 + tick * vec3(12.9898, 78.233, 37.719)) * 43758.5453) - 0.5;
    } else f = fract(s + uOff) - 0.5;
    vec3 p = uCentre + f * uBox;
    p.xz += uSway * uBox.x * vec2(sin(uClock * 1.7 + s.x * 40.0), cos(uClock * 1.3 + s.z * 40.0));
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vec3 dir = uHits > 0.5 ? normalize(vec3(s.xy - 0.5, 0.0)) : normalize((modelViewMatrix * vec4(uVel, 0.0)).xyz);
    vec3 side = cross(dir, normalize(mv.xyz));
    side = length(side) > 0.05 ? normalize(side) : vec3(1.0, 0.0, 0.0);
    float size = 0.65 + 0.7 * s.y;
    mv.xyz += (dir * position.y * uLen + side * position.x * uWidth) * size * length((modelMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz);
    gl_Position = projectionMatrix * mv;
    vec3 e = abs(f) * 2.0;
    float dist = length(p) / uBox.x;
    // Soft at the box's walls, and nothing right against the lens.
    vA = on * (1.0 - smoothstep(0.75, 1.0, max(e.x, e.z))) * smoothstep(uNear, uNear * 3.0, dist) * (uHits > 0.5 ? 1.0 : 1.0 - smoothstep(0.6, 1.0, e.y));
    if (vA < 0.003) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    #include <logdepthbuf_vertex>
  }`

const PRECIP_FRAG = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_fragment>
  uniform vec3 uColor; uniform float uAlpha;
  varying vec2 vUv; varying float vA;
  void main() {
    #include <logdepthbuf_fragment>
    float r = dot(vUv, vUv);
    float a = (1.0 - smoothstep(0.15, 1.0, r)) * uAlpha * vA;
    if (a < 0.004) discard;
    gl_FragColor = vec4(uColor, a);
  }`

/** Where the weather is drawn: the ground point in view, its own axes, and the camera. */
export interface Site {
  /** World position of the ground point and one metre in world units. */
  point: THREE.Vector3
  unit: number
  up: THREE.Vector3
  east: THREE.Vector3
  north: THREE.Vector3
  camera: THREE.Vector3
  forward: THREE.Vector3
  /** Camera to ground point, metres. */
  distM: number
  /** Daylight at the site, 0–1. */
  day: number
}

const wrap = (x: number) => x - Math.floor(x)

export class Precipitation {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  private kind: Precip | 'hits' | '' = ''
  private rate = 0
  private fallen = new THREE.Vector3()
  private clock = 0

  constructor(n: number) {
    const geo = new THREE.InstancedBufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3))
    geo.setIndex([0, 1, 2, 0, 2, 3])
    const rng = new Rng(4711)
    const seeds = new Float32Array(n * 4)
    for (let i = 0; i < n; i++) seeds.set([rng.next(), rng.next(), rng.next(), (i + 0.5) / n], i * 4)
    geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4))
    geo.instanceCount = n
    const v = () => ({ value: new THREE.Vector3() })
    this.mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      vertexShader: PRECIP_VERT, fragmentShader: PRECIP_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: {
        uBox: v(), uOff: v(), uCentre: v(), uVel: v(), uColor: { value: new THREE.Color() }, uAlpha: { value: 0 }, uNear: { value: 0.05 }, uLen: { value: 1 }, uWidth: { value: 1 },
        uRate: { value: 0 }, uSway: { value: 0 }, uClock: { value: 0 }, uHits: { value: 0 },
      },
    }))
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 4
    this.mesh.visible = false
  }

  /** What is on screen now (for the debug handle). */
  get state(): { kind: string; rate: number } { return { kind: this.kind, rate: this.rate } }

  /**
   * @param want what should fall and how much of it (0–1)
   * @param dt weather-clock seconds, `realDt` for fading between kinds
   */
  update(site: Site | null, want: Precip | 'hits' | undefined, amount: number, wx: { windMs: number; windDeg: number } | null, dt: number, realDt: number, tint?: THREE.Color): void {
    // One kind dies away before the next sets in.
    const target = site && want && want === this.kind ? amount : 0
    this.rate += Math.max(-realDt / 1.2, Math.min(realDt / 1.8, target - this.rate))
    if (this.rate < 0.004 && want && site) this.kind = want
    this.mesh.visible = !!site && this.rate > 0.004 && this.kind !== ''
    if (!site || !this.mesh.visible) return
    const hits = this.kind === 'hits'
    const look: PrecipLook = hits ? { fall: 0, wind: 0, len: 0.006, width: 0.0018, alpha: 0.9, color: [0.9, 0.96, 1], layer: 1, glow: 1 } : PRECIP[this.kind as Precip]
    const box = Math.max(70, Math.min(6000, site.distM * 1.5))
    const low = look.layer < 1
    const size = new THREE.Vector3(box, box * look.layer, box)
    const u = this.mesh.material.uniforms
    this.clock += dt
    // Speeds are the real ones at a hundred metres; from further off the whole scene is scaled up, and so are they.
    const zoom = box / 100
    const a = (wx?.windDeg ?? 0) * DEG, w = (wx?.windMs ?? 0) * look.wind
    const vel = new THREE.Vector3(Math.sin(a) * w, -look.fall, Math.cos(a) * w)
    this.fallen.addScaledVector(vel, (dt * zoom) / box)
    this.fallen.set(wrap(this.fallen.x), look.layer * wrap(this.fallen.y / look.layer), wrap(this.fallen.z))
    // Everything below is in metres along the site's own east, up and north, seen from the camera.
    const m = this.mesh
    m.position.copy(site.camera)
    m.scale.setScalar(site.unit)
    m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(site.east, site.up, site.north.clone().negate()))
    const rel = site.point.clone().sub(site.camera).multiplyScalar(1 / site.unit)
    const ground = new THREE.Vector3(rel.dot(site.east), rel.dot(site.up), -rel.dot(site.north))
    const f = new THREE.Vector3(site.forward.dot(site.east), site.forward.dot(site.up), -site.forward.dot(site.north))
    const centre = f.multiplyScalar(box * 0.42)
    // Blowing dust stays on the ground whatever the camera does.
    if (low) centre.set(centre.x + ground.x * 0.4, ground.y + size.y * 0.32, centre.z + ground.z * 0.4)
    vel.z *= -1
    // Anchor the pattern to the ground, not to the camera, so drops don't swim when the view turns.
    const c2 = centre.clone().sub(ground)
    u.uOff.value.set(wrap(this.fallen.x - c2.x / size.x), wrap(this.fallen.y / look.layer - c2.y / size.y), wrap(-this.fallen.z - c2.z / size.z))
    u.uBox.value.copy(size)
    u.uCentre.value.copy(centre)
    u.uVel.value.copy(vel.lengthSq() > 1e-6 ? vel : vel.set(0, -1, 0))
    u.uLen.value = look.len * box
    u.uWidth.value = look.width * box
    u.uRate.value = this.rate
    u.uSway.value = look.sway ?? 0
    u.uClock.value = this.clock % 1000
    u.uHits.value = hits ? 1 : 0
    u.uAlpha.value = look.alpha
    // Long soft streaks right in front of the lens would read as smudges.
    u.uNear.value = low ? 0.15 : 0.05
    const col = u.uColor.value as THREE.Color
    if (tint && this.kind === 'dust') col.copy(tint).lerp(new THREE.Color(1, 1, 1), 0.12)
    else col.setRGB(...look.color)
    col.multiplyScalar(look.glow ?? 0.34 + 0.66 * site.day)
  }
}

// ── Dust devils ───────────────────────────────────────────────────────────

const PALE_DUST = new THREE.Color(0.8, 0.66, 0.54)
const DEVILS = 3
const GRAINS = 420

export class DustDevils {
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>
  private k = 0
  private clock = 0

  constructor() {
    const rng = new Rng(99)
    const seed = new Float32Array(DEVILS * GRAINS * 4)
    for (let i = 0; i < DEVILS * GRAINS; i++) seed.set([rng.next(), rng.next() ** 1.25, rng.next(), i % DEVILS], i * 4)
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(DEVILS * GRAINS * 3), 3))
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4))
    this.points = new THREE.Points(geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: {
        uAt: { value: Array.from({ length: DEVILS }, () => new THREE.Vector4()) }, uClock: { value: 0 }, uPx: { value: 1 }, uAlpha: { value: 0 }, uColor: { value: new THREE.Color() },
      },
      vertexShader: `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        attribute vec4 aSeed;
        uniform vec4 uAt[${DEVILS}]; uniform float uClock; uniform float uPx;
        varying float vA;
        void main() {
          vec4 at = uAt[int(aSeed.w + 0.5)];
          float H = at.w;
          float y = fract(aSeed.y + uClock * 0.035 * (0.5 + aSeed.z));
          // A skirt of dust at the foot, a thin tube, and a plume that widens and leans at the top.
          float r = H * (0.035 + 0.12 * y * y + 0.06 * exp(-y * 22.0)) * (0.55 + 0.75 * aSeed.z);
          float a = aSeed.x * 6.2832 + uClock * (2.6 - 1.7 * y) * (1.2 - 0.5 * aSeed.z);
          vec3 p = at.xyz + vec3(cos(a) * r, y * H, sin(a) * r);
          p.x += H * (0.10 * y * y + 0.03 * sin(y * 5.0 + uClock * 0.35 + aSeed.w));
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float s = H * (0.035 + 0.075 * y) * length((modelMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz);
          gl_PointSize = clamp(s * uPx / max(1e-9, -mv.z), 1.0, 160.0);
          vA = smoothstep(0.0, 0.04, y) * (1.0 - smoothstep(0.45, 1.0, y)) * step(0.5, H);
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader: `
        #include <common>
        #include <logdepthbuf_pars_fragment>
        uniform vec3 uColor; uniform float uAlpha; varying float vA;
        void main() {
          #include <logdepthbuf_fragment>
          vec2 d = gl_PointCoord * 2.0 - 1.0;
          float a = exp(-dot(d, d) * 3.2) * uAlpha * vA;
          if (a < 0.004) discard;
          gl_FragColor = vec4(uColor, a);
        }`,
    }))
    this.points.frustumCulled = false
    this.points.renderOrder = 3
    this.points.visible = false
  }

  update(site: Site | null, amount: number, wx: { windMs: number; windDeg: number } | null, dt: number, realDt: number, px: number, color: THREE.Color): void {
    const target = site ? amount : 0
    this.k += Math.max(-realDt / 2, Math.min(realDt / 2, target - this.k))
    this.points.visible = !!site && this.k > 0.01
    if (!site || !this.points.visible) return
    this.clock += dt
    const u = this.points.material.uniforms
    const p = this.points
    p.position.copy(site.point)
    p.scale.setScalar(site.unit)
    p.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(site.east, site.up, site.north.clone().negate()))
    // They stand well outside the buildings and wander with the wind.
    const reach = Math.max(260, Math.min(2500, site.distM))
    const a = (wx?.windDeg ?? 90) * DEG
    for (let i = 0; i < DEVILS; i++) {
      const way = ((this.clock * 0.012 * (1 + i * 0.3) + i * 0.37) % 1) * 2 - 1
      const across = (i % 2 ? -1 : 1) * (0.75 + 0.35 * i) + 0.12 * Math.sin(this.clock * 0.11 + i * 2)
      const x = (Math.sin(a) * way * 1.3 + Math.cos(a) * across) * reach, n = (Math.cos(a) * way * 1.3 - Math.sin(a) * across) * reach
      const h = reach * (0.55 + 0.25 * ((i * 7) % 3)) * (1 - Math.abs(way) ** 6)
      ;(u.uAt.value as THREE.Vector4[])[i].set(x, -0.04 * h, -n, h * Math.min(1, this.k * 1.5))
    }
    u.uClock.value = this.clock
    u.uPx.value = px
    u.uAlpha.value = 0.3 * Math.min(1, this.k * 1.6)
    ;(u.uColor.value as THREE.Color).copy(color).lerp(PALE_DUST, 0.6).multiplyScalar(0.15 + 0.85 * site.day)
  }
}

// ── The air at the site ───────────────────────────────────────────────────

/** Everything the scene eases between as the weather turns. */
export interface AirLook {
  cloud: number
  /** Haze: share of the view lost at the distance of the site. */
  murk: number
  /** Multiplier on the planet's own clear-day haze (below 1 on a very clear day). */
  clear: number
  frost: number
  wet: number
  tint: THREE.Color
  /** How much of the tint the air takes on. */
  tinted: number
}

export const clearAir = (): AirLook => ({ cloud: 0, murk: 0, clear: 1, frost: 0, wet: 0, tint: new THREE.Color(1, 1, 1), tinted: 0 })

/** The look a weather asks for. */
export function airLook(wx: Weather | null, out = clearAir()): AirLook {
  if (!wx) { out.cloud = out.murk = out.frost = out.wet = out.tinted = 0; out.clear = 1; return out }
  const { kind, k } = wx
  const haze = kind.haze ?? 1
  out.cloud = (kind.cloud ?? 0) * (0.6 + 0.4 * k)
  out.murk = haze > 1 ? 0.44 * Math.min(1, ((haze - 1) * k) / 11) ** 0.6 : 0
  out.clear = haze < 1 ? haze : 1
  out.frost = (kind.frost ?? 0) * k
  out.wet = (kind.wet ?? 0) * (0.5 + 0.5 * k)
  if (kind.tint) out.tint.setRGB(...kind.tint)
  out.tinted = kind.tint ? Math.min(1, Math.max(out.cloud, out.murk * 2.2)) : 0
  return out
}

/** Ease `cur` toward `to` over a couple of real seconds (also while paused: the player may have moved the camera). */
export function easeAir(cur: AirLook, to: AirLook, realDt: number): void {
  const q = 1 - Math.exp(-realDt * 1.6)
  for (const f of ['cloud', 'murk', 'clear', 'frost', 'wet', 'tinted'] as const) cur[f] += (to[f] - cur[f]) * q
  if (to.tinted > 0.01) cur.tint.lerp(to.tint, cur.tinted < 0.03 ? 1 : q)
}

/** Lightning: when the next flash comes and how bright the sky is now. At most one every few seconds, and soft. */
export class Lightning {
  private wait = 3
  private t = 9
  private rng = new Rng(2024)
  /** Direction of the last strike round the horizon, radians. */
  heading = 0
  onStrike: (() => void) | null = null
  private readonly calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

  update(on: boolean, dt: number): number {
    this.t += dt
    if (on && (this.wait -= dt) <= 0) {
      this.wait = 5 + this.rng.next() * 11
      this.t = 0
      this.heading = this.rng.next() * TAU
      this.onStrike?.()
    }
    // Two quick pulses, then a fading glow.
    const f = this.t < 0.7 ? Math.exp(-this.t * 9) + 0.6 * Math.exp(-(((this.t - 0.16) / 0.05) ** 2)) : 0
    return Math.min(1, f) * (this.calm ? 0 : 1)
  }
}
