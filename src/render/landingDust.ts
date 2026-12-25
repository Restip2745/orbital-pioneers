import * as THREE from 'three'

/**
 * Dust kicked up by a lander's engine near the ground, on lift-off and on
 * touchdown. Lives in a metre frame on the terrain under the lander (y up).
 *
 * The physics follows the world: with no air the grains fly out on straight
 * ballistic arcs and drop, nothing hangs in the sky; with air they are slowed
 * by drag, billow, drift a little and linger as a settling cloud. Animated on
 * the real clock so it reads the same at any game speed.
 */

/** Grains the buffers hold, and how many an engine raises at most. */
const MAX = 520
const PLUME_MAX = 220

export interface DustLook {
  /** Grain colour (the ground it is blown off). */
  color: THREE.ColorRepresentation
  /** Surface pressure in kPa; 0 = airless. */
  pressureKPa: number
  /** Surface gravity in m/s². */
  gravity: number
  /** Spray thrown off water: more of it goes up, and it falls back sooner. */
  water?: boolean
}

interface Grain {
  life: number
  max: number
  p: THREE.Vector3
  v: THREE.Vector3
  size: number
  grow: number
  /** Fine haze (grows, lingers) or coarse grit (small, falls). */
  fine: boolean
  /** How much the air holds it back, 1/s (default by kind). */
  drag?: number
}

const VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute float aSize;
attribute float aAlpha;
uniform float uPx;
varying float vAlpha;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(aSize * uPx / max(1e-6, -mv.z), 0.0, 512.0);
  vAlpha = aAlpha;
  #include <logdepthbuf_vertex>
}`

const FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform sampler2D uTex;
uniform vec3 uColor;
uniform float uLight;
varying float vAlpha;
void main() {
  #include <logdepthbuf_fragment>
  float a = texture2D(uTex, gl_PointCoord).a * vAlpha;
  if (a < 0.004) discard;
  gl_FragColor = vec4(uColor * uLight, a);
}`

let _puff: THREE.Texture | null = null
/** A soft, slightly lumpy puff so overlapping grains read as cloud, not discs. */
function puffTexture(): THREE.Texture {
  if (_puff) return _puff
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const x = c.getContext('2d')!
  const blob = (cx: number, cy: number, r: number, a: number) => {
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, r)
    g.addColorStop(0, `rgba(255,255,255,${a})`)
    g.addColorStop(0.5, `rgba(255,255,255,${a * 0.45})`)
    g.addColorStop(1, 'rgba(255,255,255,0)')
    x.fillStyle = g
    x.fillRect(0, 0, 64, 64)
  }
  blob(32, 32, 30, 0.75)
  blob(24, 28, 16, 0.35)
  blob(40, 36, 15, 0.3)
  blob(34, 22, 12, 0.25)
  _puff = new THREE.CanvasTexture(c)
  return _puff
}

export class LandingDust {
  readonly group = new THREE.Group()
  private grains: Grain[] = []
  private points: THREE.Points
  private geo = new THREE.BufferGeometry()
  private pos = new Float32Array(MAX * 3)
  private alpha = new Float32Array(MAX)
  private size = new Float32Array(MAX)
  private mat: THREE.ShaderMaterial
  private carry = 0
  private kickLeft = 0
  private kickLen = 1
  private air: number
  private gravity: number
  private readonly water: boolean

  constructor(look: DustLook) {
    // 0 airless … 1 for about an Earth atmosphere or thicker.
    this.air = Math.min(1, Math.max(0, look.pressureKPa) / 60) ** 0.5
    if (look.pressureKPa > 0 && this.air < 0.12) this.air = 0.12
    this.water = !!look.water
    this.gravity = Math.max(0.5, look.gravity)
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage))
    this.geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage))
    this.geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage))
    this.geo.setDrawRange(0, 0)
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: {
        uTex: { value: puffTexture() },
        uColor: { value: new THREE.Color(look.color) },
        uLight: { value: 1 },
        uPx: { value: 1 },
      },
      transparent: true,
      depthWrite: false,
    })
    this.points = new THREE.Points(this.geo, this.mat)
    this.points.frustumCulled = false
    this.points.renderOrder = 2
    this.group.add(this.points)
    this.group.visible = false
  }

  /** True while any grain is still in the air or a blast is still running. */
  get active(): boolean {
    return this.grains.length > 0 || this.kickLeft > 0
  }

  /**
   * A blast of `seconds` real time: touchdown or lift-off. At fast game speeds
   * the engine is near the ground for a frame or less, so the moment itself
   * raises the cloud, whatever the clock is doing.
   */
  kick(seconds = 2.2): void {
    this.kickLeft = this.kickLen = seconds
  }

  /**
   * A wave breaks against the edge of a deck: a sheet of water thrown up along a line, blown over the deck.
   * @param edge middle of the line, `run` the way the wave travels (unit), `width` its length, `height` how high it is thrown; metres.
   */
  breaker(edge: THREE.Vector3, run: THREE.Vector2, width: number, height: number): void {
    const up = Math.sqrt(2 * this.gravity * height)
    for (let i = this.grains.length; i < MAX; i++) {
      const mist = Math.random() < 0.5, s = (Math.random() - 0.5) * width
      const v = up * (0.35 + 0.65 * Math.random()), drift = 4 + 14 * Math.random()
      this.grains.push({
        // The crest runs along the edge: not everywhere at once.
        life: -1.2 * (s / width + 0.5) - 0.6 * Math.random(),
        max: 2.2 * v / this.gravity,
        p: new THREE.Vector3(edge.x - run.y * s, edge.y, edge.z + run.x * s),
        v: new THREE.Vector3(run.x * drift, v, run.y * drift),
        size: mist ? 13 + 12 * Math.random() : 4 + 5 * Math.random(),
        grow: mist ? 4 : 1,
        fine: false,
        drag: 0.12,
      })
    }
  }

  /**
   * Advance by `dt` real seconds.
   * @param strength 0…1 how hard the plume is hitting the ground now.
   * @param at the plume's centre on the ground, in the group's metre frame (x, z).
   * @param pxPerMetre on-screen px of 1 m at unit camera distance.
   * @param light 0…1 sunlight on the site (dust is dim at night, lit by the plume).
   */
  update(dt: number, strength: number, at: THREE.Vector2, pxPerMetre: number, light: number): void {
    dt = Math.min(dt, 0.1)
    const air = this.air
    if (this.kickLeft > 0) {
      const u = this.kickLeft / this.kickLen
      strength = Math.max(strength, Math.min(1, u * 1.6))
      this.kickLeft = Math.max(0, this.kickLeft - dt)
    }
    if (strength > 0.001) {
      this.carry += dt * strength * (air > 0 ? 130 : 160)
      while (this.carry >= 1 && this.grains.length < PLUME_MAX) {
        this.carry -= 1
        this.spawn(strength, at)
      }
      if (this.grains.length >= PLUME_MAX) this.carry = 0
    }
    const g = this.gravity
    // Drag: fine grains in air slow within a second or so; coarse grit carries further.
    for (let i = this.grains.length - 1; i >= 0; i--) {
      const q = this.grains[i]
      q.life += dt
      if (q.life < 0) continue
      if (q.life >= q.max) { this.grains.splice(i, 1); continue }
      const drag = q.drag ?? air * (q.fine ? 2.2 : 0.7)
      q.v.multiplyScalar(Math.exp(-drag * dt))
      // Fine dust in air: weight balanced by turbulence, a lazy rise and a breeze.
      if (q.fine && air > 0) {
        q.v.y += (0.6 * air - g * 0.04) * dt
        q.v.x += 0.4 * air * dt
      } else {
        q.v.y -= g * dt
      }
      q.p.addScaledVector(q.v, dt)
      if (q.p.y < 0) {
        // Grit hits the ground: in vacuum it stops dead, in air it skids and settles.
        if (!q.fine || air === 0) { this.grains.splice(i, 1); continue }
        q.p.y = 0
        q.v.y = Math.abs(q.v.y) * 0.2
      }
      q.size += q.grow * dt
    }
    const n = this.grains.length
    for (let i = 0; i < n; i++) {
      const q = this.grains[i]
      const u = q.life / q.max
      this.pos[i * 3] = q.p.x
      this.pos[i * 3 + 1] = q.p.y
      this.pos[i * 3 + 2] = q.p.z
      this.size[i] = q.size
      const fadeIn = Math.min(1, q.life / 0.12)
      const base = q.fine ? (air > 0 ? 0.5 + 0.2 * air : 0.6) : 0.85
      this.alpha[i] = q.life < 0 ? 0 : base * fadeIn * (1 - u) ** (q.fine ? 1.4 : 0.6)
    }
    this.geo.setDrawRange(0, n)
    ;(this.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true
    ;(this.geo.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true
    ;(this.geo.attributes.aSize as THREE.BufferAttribute).needsUpdate = true
    this.mat.uniforms.uPx.value = pxPerMetre
    // Plume glow lights the dust it raises, even at night.
    this.mat.uniforms.uLight.value = Math.max(0.12 + 0.88 * light, 0.5 * strength)
    this.group.visible = n > 0
  }

  private spawn(strength: number, at: THREE.Vector2): void {
    const air = this.air
    const ang = Math.random() * Math.PI * 2
    const dx = Math.cos(ang)
    const dz = Math.sin(ang)
    const r0 = 2 + Math.random() * 5
    const fine = air > 0 ? Math.random() < (this.water ? 0.42 : 0.8) : Math.random() < 0.35
    // Exhaust runs out along the ground: tens of m/s, faster with no air to slow it.
    const speed = (air > 0 ? 18 + 30 * Math.random() : 35 + 60 * Math.random()) * (0.5 + 0.5 * strength)
    const lift = fine ? (air > 0 ? 1 + 5 * Math.random() : 3 + 8 * Math.random()) : 4 + 10 * Math.random()
    const up = this.water && !fine ? 3 : 1
    this.grains.push({
      life: 0,
      max: fine ? (air > 0 ? 2.5 + 2.5 * air + 2 * Math.random() : 1.4 + Math.random()) : (0.8 + 0.8 * Math.random()) * up,
      p: new THREE.Vector3(at.x + dx * r0, 0.5 + Math.random(), at.y + dz * r0),
      v: new THREE.Vector3(dx * speed / up, lift * up, dz * speed / up),
      size: fine ? 8 + 8 * Math.random() : 3 + 3 * Math.random(),
      grow: fine ? (air > 0 ? 6 + 5 * air : 4) : 0,
      fine,
    })
  }

  dispose(): void {
    this.geo.dispose()
    this.mat.dispose()
  }
}
