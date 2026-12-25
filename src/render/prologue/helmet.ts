import * as THREE from 'three'
import { clamp01, lerp, smooth, v3, type View } from './common'

/**
 * The picture from inside a pressure helmet: the rim round the visor, the glass itself (mist,
 * reflections), a small suit display and the wearer's eyelids. It hangs on the camera and is
 * built to fit whatever part of the picture is in view, so it frames wide and tall screens alike.
 */
/** Distance from the eye to the visor's seal, metres. */
const D = 0.2
/** Half of the opening as a share of half the picture: the letterbox bars cover the outer tenth. */
const WIDE = 0.95, UP = 0.8, DOWN = 0.76

export interface HelmetState {
  /** How far the eyes are open, 0 to 1. */
  eyes: number
  /** Everything too bright just after waking, 0 to 1. */
  haze: number
  /** Breath on the glass, 0 to 1. */
  mist: number
  /** The suit's display, 0 to 1. */
  display: number
  /** Suit readings. */
  pressure: number; warmth: number; pulse: number
}
export const AWAKE: HelmetState = { eyes: 1, haze: 0, mist: 0.12, display: 1, pressure: 78, warmth: 36.4, pulse: 72 }

const QUAD = `varying vec2 vP; uniform vec2 uFit;
  void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4( position.xy * uFit, 0.0, 1.0 ); }`

export class Helmet {
  readonly group = new THREE.Group()
  private rim = new THREE.Group()
  private parts: THREE.Mesh[] = []
  private dt = 0
  private fitted = ''
  private lean = { yaw: 0, pitch: 0 }
  private last: THREE.Quaternion | null = null
  private now: HelmetState = AWAKE
  private clock = 0
  private beat = 0
  private trace = new Float32Array(90)
  private drawn = -1
  private canvas = document.createElement('canvas')
  private texture = new THREE.CanvasTexture(this.canvas)
  private panels: THREE.Mesh[]
  private led = new THREE.MeshBasicMaterial({ color: 0x59b8e6 })
  private mats = [
    new THREE.MeshStandardMaterial({ color: 0x08090a, roughness: 0.62 }),
    new THREE.MeshStandardMaterial({ color: 0x54585c, roughness: 0.4, metalness: 0.75 }),
    new THREE.MeshStandardMaterial({ color: 0x1b1d20, roughness: 0.9 }),
  ]
  private glass = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uFit: { value: new THREE.Vector2(1, 1) }, uAspect: { value: 1 }, uMist: { value: 0 }, uHaze: { value: 0 }, uTurn: { value: new THREE.Vector2() }, uTime: { value: 0 } },
    vertexShader: QUAD,
    fragmentShader: `varying vec2 vP; uniform float uAspect, uMist, uHaze, uTime; uniform vec2 uTurn;
      float hash( vec2 p ) { return fract( sin( dot( p, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); }
      float noise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( hash( i ), hash( i + vec2( 1, 0 ) ), f.x ), mix( hash( i + vec2( 0, 1 ) ), hash( i + vec2( 1, 1 ) ), f.x ), f.y ); }
      float cloud( vec2 p ) { return noise( p ) * 0.55 + noise( p * 2.3 + 7.1 ) * 0.3 + noise( p * 5.1 + 3.7 ) * 0.15; }
      void main() {
        vec2 p = vP, q = vec2( vP.x * uAspect, vP.y );
        float edge = clamp( pow( clamp( abs( p.x ), 0.0, 1.5 ), 6.0 ) + pow( clamp( abs( p.y ) * 1.18, 0.0, 1.5 ), 6.0 ), 0.0, 1.0 );
        // Breath settles low on the glass and creeps in from the rim.
        float low = smoothstep( 0.15, -0.95, p.y ) * ( 1.0 - 0.35 * smoothstep( 0.2, 1.0, abs( p.x ) ) ) + edge * 0.55;
        float mist = clamp( uMist * low * ( 0.55 + 0.9 * cloud( q * 3.0 + vec2( 0.0, uTime * 0.02 ) ) ), 0.0, 0.85 );
        // The ceiling lamps, bent along the upper curve of the visor; they slide as the head turns.
        float a = q.x * 0.55 + uTurn.x * 1.6, arc = p.y - ( 0.7 - 0.16 * a * a ) - uTurn.y;
        float lamps = smoothstep( 0.3, 0.75, 0.5 + 0.5 * sin( a * 11.0 ) ) * smoothstep( 0.035, 0.0, abs( arc ) ) * smoothstep( 1.5, 0.3, abs( a ) );
        float side = smoothstep( 0.05, 0.0, abs( abs( p.x ) - 0.86 + 0.1 * p.y * p.y ) ) * smoothstep( 0.8, 0.1, abs( p.y ) );
        vec3 c = vec3( 0.42, 0.5, 0.56 ) * mist + vec3( 0.8, 0.92, 1.0 ) * ( lamps * 0.1 + side * 0.035 );
        float al = mist * 0.8;
        // A trace of the visor's gold film, and the dark of the helmet closing in at the edge.
        c += vec3( 0.012, 0.008, 0.002 );
        al += 0.05 + 0.45 * edge * ( 1.0 - mist );
        c += vec3( 0.75, 0.86, 0.95 ) * uHaze * 0.7; al = mix( al, 1.0, uHaze * 0.75 );
        // Without post-processing the picture is already in screen colours: convert the colour itself, then weigh it.
        al = clamp( al, 0.001, 1.0 );
        gl_FragColor = vec4( c / al, al );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb *= al;
      }`,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  })
  private lids = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false,
    uniforms: { uFit: { value: new THREE.Vector2(1, 1) }, uOpen: { value: 1 } },
    vertexShader: QUAD,
    fragmentShader: `varying vec2 vP; uniform float uOpen;
      void main() {
        float bow = 1.0 - 0.3 * min( vP.x * vP.x, 1.6 ), soft = 0.16 + 0.2 * uOpen;
        // The upper lid travels further than the lower one.
        float up = -0.25 + ( 1.75 * uOpen ) * bow, dn = -0.25 - ( 1.35 * uOpen ) * bow;
        float a = max( smoothstep( up - soft, up, vP.y ), smoothstep( dn + soft, dn, vP.y ) );
        gl_FragColor = vec4( vec3( 0.006, 0.0025, 0.002 ), uOpen < 0.02 ? 1.0 : a );
      }`,
  })
  private glassMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), this.glass)
  private lidMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), this.lids)

  constructor() {
    this.canvas.width = 512
    this.canvas.height = 256
    this.texture.colorSpace = THREE.SRGBColorSpace
    const show = new THREE.MeshBasicMaterial({ map: this.texture, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })
    this.panels = [0, 1].map(k => {
      const g = new THREE.PlaneGeometry(1, 1), uv = g.attributes.uv
      for (let i = 0; i < uv.count; i++) uv.setX(i, (uv.getX(i) + k) / 2)
      return new THREE.Mesh(g, show)
    })
    this.glassMesh.position.z = -D * 1.02
    this.lidMesh.position.z = -D * 0.6
    this.glassMesh.renderOrder = 20
    this.panels.forEach(p => (p.renderOrder = 21))
    this.lidMesh.renderOrder = 30
    this.group.add(this.rim, this.glassMesh, this.lidMesh)
    this.group.traverse(o => { o.frustumCulled = false })
    this.group.visible = false
  }

  set(s: HelmetState, dt: number): void {
    this.now = s
    this.clock += dt
    this.dt = dt
    // A heartbeat on the trace.
    this.beat += (dt * s.pulse) / 60
    const f = this.beat % 1, n = Math.max(1, Math.round(dt * 45))
    this.trace.copyWithin(0, n)
    for (let i = 0; i < n; i++) this.trace[this.trace.length - 1 - i] = Math.exp(-(((f - 0.3) / 0.022) ** 2)) - 0.28 * Math.exp(-(((f - 0.36) / 0.022) ** 2)) + 0.16 * Math.exp(-(((f - 0.58) / 0.05) ** 2))
  }

  /** A new shot: no turn carried over from the last. */
  cut(): void { this.last = null; this.lean = { yaw: 0, pitch: 0 } }

  /** Hang it on the camera that is about to draw. */
  fit(cam: THREE.PerspectiveCamera): void {
    if (!this.group.visible) return
    const s = this.now, tan = Math.tan((cam.fov * Math.PI) / 360), h = tan * D, w = h * cam.aspect
    const key = `${w.toFixed(3)} ${h.toFixed(3)}`
    if (key !== this.fitted) { this.fitted = key; this.build(w, h) }
    // The helmet follows the head a moment late.
    if (this.last) {
      const e = new THREE.Euler().setFromQuaternion(this.last.clone().invert().multiply(cam.quaternion), 'YXZ')
      const k = 1 - Math.exp(-this.dt * 7), to = (turn: number, max: number) => THREE.MathUtils.clamp((-turn / Math.max(this.dt, 1 / 240)) * 0.03, -max, max)
      this.lean.yaw += (to(e.y, 0.03) - this.lean.yaw) * k
      this.lean.pitch += (to(e.x, 0.022) - this.lean.pitch) * k
    }
    this.last = cam.quaternion.clone()
    this.group.position.copy(cam.position)
    this.group.quaternion.copy(cam.quaternion)
    this.rim.rotation.set(this.lean.pitch, this.lean.yaw, 0)
    const dir = v3(0, 0, -1).applyQuaternion(cam.quaternion)
    const g = this.glass.uniforms
    g.uFit.value.set(w, h)
    g.uAspect.value = cam.aspect
    g.uMist.value = s.mist
    g.uHaze.value = s.haze
    g.uTurn.value.set(Math.atan2(dir.x, -dir.z) % 1.2, dir.y * 0.4)
    g.uTime.value = this.clock
    this.lids.uniforms.uFit.value.set(w * 0.6, h * 0.6)
    this.lids.uniforms.uOpen.value = clamp01(s.eyes)
    this.lidMesh.visible = s.eyes < 0.995
    this.led.color.setRGB(0.1, 0.42, 0.7).multiplyScalar(0.25 + 0.75 * s.display)
    // Two small read-outs, level with the chin on a wide screen and never wider than a third of a tall one.
    const size = Math.min(h * 0.46, w * 0.6)
    this.panels.forEach((p, k) => {
      p.visible = s.display > 0.01
      p.scale.set(size, size, 1)
      p.position.set((k ? 1 : -1) * (w * (WIDE - 0.06) - size * 0.5), -h * 0.16, -D * 1.01)
      p.rotation.y = (k ? -1 : 1) * 0.3
    })
    ;(this.panels[0].material as THREE.MeshBasicMaterial).opacity = s.display * (s.display < 1 ? 0.6 + 0.4 * Math.sin(this.clock * 50) : 1) * 0.8
    if (this.clock - this.drawn > 0.066 || this.clock < this.drawn) { this.drawn = this.clock; this.write() }
  }

  /** The rim: a soft seal, a metal ring and the lining, swept round the opening toward the wearer. */
  private build(w: number, h: number): void {
    this.rim.clear()
    this.rim.add(...this.panels)
    this.parts.splice(0).forEach(c => c.geometry.dispose())
    const N = 128, cx = w * WIDE, up = h * UP, dn = h * DOWN
    const at = (i: number): THREE.Vector2 => {
      const a = (i / N) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), p = 2 / 3.6
      return new THREE.Vector2(Math.sign(c) * Math.abs(c) ** p * cx, Math.sign(s) * Math.abs(s) ** p * (s > 0 ? up : dn))
    }
    // [outward, toward the eye], metres; one strip of material between each pair.
    const bands: [number, [number, number][]][] = [
      [0, [[0, 0.0], [-0.0015, 0.003], [-0.001, 0.0065], [0.002, 0.009]]],
      [1, [[0.002, 0.009], [0.003, 0.0105], [0.0065, 0.0115], [0.0075, 0.0105]]],
      [2, [[0.0075, 0.0105], [0.009, 0.0125], [0.013, 0.022], [0.02, 0.05], [0.05, 0.1], [0.12, 0.13]]],
    ]
    for (const [m, prof] of bands) {
      const pos: number[] = [], idx: number[] = []
      for (let i = 0; i <= N; i++) {
        const a = at(i), b = at(i + 0.5).sub(at(i - 0.5)).normalize(), n = new THREE.Vector2(b.y, -b.x)
        for (const [o, e] of prof) pos.push(a.x + n.x * o, a.y + n.y * o, -D + e)
      }
      const k = prof.length
      for (let i = 0; i < N; i++) for (let j = 0; j < k - 1; j++) { const p = i * k + j; idx.push(p, p + 1, p + k, p + 1, p + k + 1, p + k) }
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
      g.setIndex(idx)
      g.computeVertexNormals()
      const mesh = new THREE.Mesh(g, this.mats[m])
      mesh.material.side = THREE.DoubleSide
      this.parts.push(mesh)
    }
    for (const x of [-0.62, 0.62]) {
      const y = -dn * (1 - Math.abs(x) ** 3.6) ** (1 / 3.6)
      const led = new THREE.Mesh(new THREE.CapsuleGeometry(0.0008, 0.006, 3, 8).rotateZ(Math.PI / 2), this.led)
      led.position.set(x * cx, y - 0.0045, -D + 0.0125)
      this.parts.push(led)
    }
    this.rim.add(...this.parts)
    this.rim.traverse(o => { o.frustumCulled = false })
  }

  private write(): void {
    const c = this.canvas.getContext('2d')!, s = this.now
    const font = (px: number, w = 500) => { c.font = `${w} ${px}px system-ui, "Noto Sans TC", "Microsoft JhengHei", "PingFang TC", sans-serif` }
    c.clearRect(0, 0, 512, 256)
    c.fillStyle = c.strokeStyle = '#8fdcff'
    c.lineWidth = 2
    c.textBaseline = 'alphabetic'
    const row = (x: number, y: number, name: string, value: string, unit: string, k: number) => {
      font(24); c.textAlign = 'left'; c.globalAlpha = 0.95; c.fillText(name, x, y)
      c.globalAlpha = 1; c.textAlign = 'right'; font(21); c.fillText(unit, x + 216, y)
      const u = c.measureText(unit).width
      font(38, 600); c.fillText(value, x + 208 - u, y)
      c.globalAlpha = 0.3; c.fillRect(x, y + 14, 216, 4)
      c.globalAlpha = 1; c.fillRect(x, y + 14, 216 * clamp01(k), 4)
    }
    row(20, 92, '艙壓', s.pressure.toFixed(0), '%', s.pressure / 100)
    row(20, 176, '體溫', s.warmth.toFixed(1), '°C', (s.warmth - 30) / 8)
    row(276, 92, '心率', s.pulse.toFixed(0), '/分', s.pulse / 140)
    c.beginPath()
    this.trace.forEach((v, i) => { const x = 276 + (i / (this.trace.length - 1)) * 216, y = 176 - v * 40; if (i) c.lineTo(x, y); else c.moveTo(x, y) })
    c.stroke()
    this.texture.needsUpdate = true
  }
}

/** The commander coming round: heavy lids, then light, then the readings settle. */
export function waking(t: number): HelmetState {
  const eyes = 0.42 * smooth(1.1, 1.7, t) * (1 - smooth(1.9, 2.2, t)) + smooth(2.6, 3.5, t) * (1 - smooth(4.4, 4.52, t) * (1 - smooth(4.58, 4.78, t)))
  const breath = 0.5 - 0.5 * Math.cos((t * Math.PI * 2) / 3.6)
  return {
    eyes, haze: 0.4 * (1 - smooth(2.4, 4.2, t)), mist: lerp(0.85, 0.2, smooth(3, 7.5, t)) * (0.7 + 0.3 * breath), display: smooth(3.6, 4.4, t),
    pressure: 71 + 7 * smooth(3, 14, t), warmth: lerp(35.2, 36.4, smooth(3, 14, t)), pulse: lerp(48, 72, smooth(3, 11, t)),
  }
}

/** Where someone looks, following a list of [time, target] with the slight lag of a waking head. */
export class Gaze {
  private at = new THREE.Vector3()
  private fresh = true
  cut(): void { this.fresh = true }
  view(eye: THREE.Vector3, target: THREE.Vector3, dt: number, fov: number, roll = 0): View {
    const d = target.clone().sub(eye).normalize()
    if (this.fresh) this.at.copy(d)
    else this.at.lerp(d, 1 - Math.exp(-dt * 2.6)).normalize()
    this.fresh = false
    return { pos: eye.clone(), look: eye.clone().add(this.at), fov, roll }
  }
}
