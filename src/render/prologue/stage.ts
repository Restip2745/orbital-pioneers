import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { ROOT, type Look, type PrologueSet } from './common'

/**
 * Keep broken pixels out of the bloom. One pixel that is not a number, or infinite, would be
 * blurred into a black box over most of the picture; the test reads the bits, because graphics
 * drivers may optimise isnan() away.
 */
function keepFinite(m: THREE.ShaderMaterial): void {
  const read = 'vec4 texel = texture2D( tDiffuse, vUv );'
  if (!m.fragmentShader.includes(read)) console.warn('bloom shader changed: broken pixels are no longer filtered')
  m.fragmentShader = m.fragmentShader.replace(read, `${read}
    bool broken = any( equal( floatBitsToUint( texel ) & uvec4( 0x7f800000u ), uvec4( 0x7f800000u ) ) );
    // Nothing in the sets is brighter than about 30; far above that is the remains of a broken pixel.
    if ( broken || any( greaterThan( abs( texel ), vec4( 200.0 ) ) ) ) texel = vec4( 0.0 );
    texel = clamp( texel, 0.0, 30.0 );`)
  m.needsUpdate = true
}

/**
 * Draws the prologue: one renderer and camera that move from set to set. The director
 * (src/ui/prologue.ts) says which set and shot is on; the set poses itself and gives the camera.
 *
 * On high quality bright things bloom; on low there is no post-processing and about 30 frames a second.
 */
export class PrologueStage {
  readonly canvas = document.createElement('canvas')
  private renderer: THREE.WebGLRenderer
  private camera = new THREE.PerspectiveCamera(35, 1, 0.01, 4000)
  private composer: EffectComposer | null = null
  private pass: RenderPass | null = null
  private bloom: UnrealBloomPass | null = null
  private set: PrologueSet | null = null
  private shot = ''
  private t = 0
  private last = 0
  private raf = 0
  private size = { w: 0, h: 0 }
  /** Pixels at the right and bottom covered by a panel: the picture is centred in the rest. */
  private inset = { r: 0, b: 0 }
  private insetNow = { r: 0, b: 0 }
  private goal: Look = { yaw: 0, pitch: 0, zoom: 1 }
  private look: Look = { yaw: 0, pitch: 0, zoom: 1 }
  /** The player may turn the view. */
  free = false
  onFrame: (t: number, dt: number) => void = () => {}
  /** The graphics driver took the picture away (a phone short of memory) and has not given it back. */
  lost = false
  /** It stayed away for a few seconds. */
  onLost: () => void = () => {}

  constructor(readonly low: boolean) {
    this.canvas.className = 'pl-canvas'
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: low, powerPreference: low ? 'low-power' : 'high-performance' })
    this.renderer.setPixelRatio(Math.min(low ? 1.25 : 2, window.devicePixelRatio || 1))
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.05
    this.renderer.localClippingEnabled = true
    this.renderer.shadowMap.enabled = !low
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    if (!low) {
      const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 })
      this.composer = new EffectComposer(this.renderer, target)
      this.pass = new RenderPass(new THREE.Scene(), this.camera)
      this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.2, 0.5, 1.6)
      keepFinite(this.bloom.materialHighPassFilter)
      this.composer.addPass(this.pass)
      this.composer.addPass(this.bloom)
      this.composer.addPass(new OutputPass())
    }
    this.installDrag()
    let timer = 0
    this.canvas.addEventListener('webglcontextlost', () => {
      this.lost = true
      timer = window.setTimeout(() => { if (this.canvas.isConnected) this.onLost() }, 3000)
    })
    this.canvas.addEventListener('webglcontextrestored', () => {
      this.lost = false
      clearTimeout(timer)
      this.set?.renew?.()
    })
  }

  /** Cut to a shot (its clock starts at zero). */
  show(set: PrologueSet | null, shot: string): void {
    this.set = set
    this.shot = shot
    this.t = 0
    if (!this.free) { this.goal = { yaw: 0, pitch: 0, zoom: 1 }; this.look = { ...this.goal } }
  }

  get time(): number { return this.t }
  get showing(): string { return this.shot }

  setInset(right: number, bottom: number): void {
    this.inset = { r: right, b: bottom }
  }

  start(): void {
    if (this.raf) return
    this.last = performance.now()
    this.raf = requestAnimationFrame(this.frame)
  }

  stop(): void {
    cancelAnimationFrame(this.raf)
    this.raf = 0
  }

  dispose(): void {
    this.stop()
    this.composer?.dispose()
    this.renderer.dispose()
    // Phones allow only a few live contexts: hand this one back at once.
    this.renderer.forceContextLoss()
    this.canvas.remove()
  }

  private frame = (now: number): void => {
    this.raf = requestAnimationFrame(this.frame)
    const dt = (now - this.last) / 1000
    if (this.low && dt < 1 / 32) return
    this.last = now
    this.step(Math.max(0, Math.min(0.1, dt)))
  }

  /** Advance by `dt` seconds and draw. */
  step(dt: number, draw = true): void {
    // The story goes on even when there is nothing to draw it with.
    const s = this.set
    this.t += dt
    this.onFrame(this.t, dt)
    // The director may have cut to another set just now.
    if (!s || this.set !== s || this.lost) return
    const k = 1 - Math.exp(-dt * 7)
    this.look.yaw += (this.goal.yaw - this.look.yaw) * k
    this.look.pitch += (this.goal.pitch - this.look.pitch) * k
    this.look.zoom += (this.goal.zoom - this.look.zoom) * k
    s.scene.updateMatrixWorld()
    const v = s.update(this.shot, this.t, dt, this.look)
    this.resize()
    const { w, h } = this.size
    const i = this.insetNow, ki = 1 - Math.exp(-dt * 5)
    i.r += (this.inset.r - i.r) * ki
    i.b += (this.inset.b - i.b) * ki
    // Keep most of a wide picture's width in frame on narrower screens, and fill only the uncovered part.
    const fw = Math.max(1, w - i.r), fh = Math.max(1, h - i.b)
    const narrow = Math.max(1, (16 / 9 / (fw / fh)) * 0.66)
    const tan = Math.min(Math.tan((v.fov * Math.PI) / 360) * narrow, 1.05) * (h / fh)
    const c = this.camera
    c.fov = (Math.atan(tan) * 360) / Math.PI
    c.aspect = w / h
    c.near = v.near ?? 0.01
    c.far = v.far ?? 3000
    if (i.r > 1 || i.b > 1) c.setViewOffset(w, h, i.r / 2, i.b / 2, w, h)
    else c.clearViewOffset()
    c.position.copy(v.pos).add(ROOT)
    c.lookAt(v.look.clone().add(ROOT))
    if (v.roll) c.rotateZ(v.roll)
    c.updateProjectionMatrix()
    if (s.sky) s.sky.position.copy(c.position)
    if (!draw) return
    s.before?.(this.renderer, c)
    if (this.composer) {
      this.pass!.scene = s.scene
      this.composer.render(dt)
    } else this.renderer.render(s.scene, c)
  }

  private resize(): void {
    const w = Math.max(1, this.canvas.clientWidth || window.innerWidth), h = Math.max(1, this.canvas.clientHeight || window.innerHeight)
    if (w === this.size.w && h === this.size.h) return
    this.size = { w, h }
    this.renderer.setSize(w, h, false)
    this.composer?.setPixelRatio(this.renderer.getPixelRatio())
    this.composer?.setSize(w, h)
    // The glow is soft anyway: half size costs a quarter.
    this.bloom?.setSize((w * this.renderer.getPixelRatio()) / 2, (h * this.renderer.getPixelRatio()) / 2)
  }

  private installDrag(): void {
    const c = this.canvas
    let from: { x: number; y: number } | null = null
    c.addEventListener('pointerdown', e => { if (this.free) { from = { x: e.clientX, y: e.clientY }; c.setPointerCapture(e.pointerId) } })
    c.addEventListener('pointermove', e => {
      if (!from || !this.free) return
      this.goal.yaw += (e.clientX - from.x) * 0.006
      this.goal.pitch = THREE.MathUtils.clamp(this.goal.pitch + (e.clientY - from.y) * 0.004, -1.2, 1.2)
      from = { x: e.clientX, y: e.clientY }
    })
    for (const ev of ['pointerup', 'pointercancel'] as const) c.addEventListener(ev, () => { from = null })
    c.addEventListener('wheel', e => {
      if (!this.free) return
      e.preventDefault()
      this.goal.zoom = THREE.MathUtils.clamp(this.goal.zoom * Math.exp(e.deltaY * 0.0009), 0.55, 1.6)
    }, { passive: false })
  }
}
