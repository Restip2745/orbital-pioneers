import * as THREE from 'three'

/** How strong the tilt-shift blur is, picked in 設定. */
export type TiltLevel = 'off' | 'soft' | 'strong'

export const TILT_LEVELS: { id: TiltLevel; name: string }[] = [
  { id: 'off', name: '關閉' },
  { id: 'soft', name: '輕微' },
  { id: 'strong', name: '明顯' },
]

/** Largest blur radius, as a share of the view's height. Kept small: much more and the site reads as a scale model. */
const MAX_RADIUS: Record<TiltLevel, number> = { off: 0, soft: 0.006, strong: 0.012 }

/** What stays sharp: a level band across the view, in shares of its height (0 = bottom). */
export interface TiltBand {
  /** Middle of the band. */
  y: number
  /** Half its height. */
  half: number
  /** 0–1: how far the effect has faded in. */
  amount: number
}

const step = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/**
 * The band for an angled view of a unit: `y` where it is on screen, `size` how
 * tall a thing its width would be there (shares of the view's height), `pitch`
 * above the horizon (radians), `zoom` the distance as a multiple of the opening one.
 * Fades out when zoomed away, and when looking straight down: there everything
 * on the ground is equally far, so a tilted focus would be wrong.
 */
export function tiltBand(y: number, size: number, pitch: number, zoom: number): TiltBand {
  const reach = size * (0.5 * Math.sin(pitch) + 0.3 * Math.cos(pitch))
  return {
    y: Math.min(0.85, Math.max(0.15, y)),
    half: Math.min(0.3, Math.max(0.13, reach)),
    amount: (1 - step(1.6, 4, zoom)) * (1 - step(1.05, 1.4, pitch)),
  }
}

const VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`

/** Blur share (0–1) at a height on screen: none in the band, all of it at the edge of the view. */
const AMOUNT = /* glsl */ `
uniform vec3 uBand; // middle, half height, amount
float blurAt(float y) { return uBand.z * smoothstep(0.0, max(uBand.x, 1.0 - uBand.x) - uBand.y, abs(y - uBand.x) - uBand.y); }`

const BLUR = /* glsl */ `
varying vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uDir; // largest radius along this axis, in uv
${AMOUNT}
void main() {
  vec2 d = uDir * blurAt(vUv.y) / 6.0;
  vec3 sum = vec3(0.0);
  float tot = 0.0;
  for (int i = -6; i <= 6; i++) {
    float k = float(i);
    float w = exp(-k * k / 18.0);
    vec3 c = texture2D(uTex, vUv + d * k).rgb;
    sum += c * c * w; // average light, not display values
    tot += w;
  }
  gl_FragColor = vec4(sqrt(sum / tot), 1.0);
}`

const LAY = /* glsl */ `
varying vec2 vUv;
uniform sampler2D uTex;
${AMOUNT}
void main() { gl_FragColor = vec4(texture2D(uTex, vUv).rgb, smoothstep(0.0, 0.25, blurAt(vUv.y))); }`

/** The canvas copy and two half-size targets, for a canvas of w × h. */
interface Buffers { w: number; h: number; frame: THREE.FramebufferTexture; a: THREE.WebGLRenderTarget; b: THREE.WebGLRenderTarget }

/**
 * Tilt-shift: a light blur over the top and bottom of the finished picture.
 * It works on a copy of the canvas after the scene is drawn, so the band in
 * focus keeps every pixel (and its antialiasing), no material has to compile
 * again for a render target, and it costs nothing while it is off.
 */
export class TiltShift {
  level: TiltLevel = 'off'
  private buf?: Buffers
  private readonly band = { value: new THREE.Vector3() }
  private readonly blur = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: BLUR, depthTest: false, depthWrite: false,
    uniforms: { uTex: { value: null }, uDir: { value: new THREE.Vector2() }, uBand: this.band },
  })
  private readonly lay = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: LAY, depthTest: false, depthWrite: false, transparent: true,
    uniforms: { uTex: { value: null }, uBand: this.band },
  })
  private readonly quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.blur)
  private readonly cam = new THREE.Camera()
  private readonly px = new THREE.Vector2()

  constructor() {
    this.quad.frustumCulled = false
  }

  /** Blur what is on the canvas now. The canvas keeps its depth buffer, so more can be drawn over it. */
  apply(renderer: THREE.WebGLRenderer, band: TiltBand): void {
    const { x: w, y: h } = renderer.getDrawingBufferSize(this.px)
    if (!w || !h) return
    const { frame, a, b } = this.buffers(w, h)
    this.band.value.set(band.y, band.half, band.amount)
    const r = MAX_RADIUS[this.level]
    const u = this.blur.uniforms
    renderer.copyFramebufferToTexture(frame)
    this.quad.material = this.blur
    u.uTex.value = frame
    u.uDir.value.set((r * h) / w, 0)
    renderer.setRenderTarget(a)
    renderer.render(this.quad, this.cam)
    u.uTex.value = a.texture
    u.uDir.value.set(0, r)
    renderer.setRenderTarget(b)
    renderer.render(this.quad, this.cam)
    renderer.setRenderTarget(null)
    this.quad.material = this.lay
    this.lay.uniforms.uTex.value = b.texture
    renderer.render(this.quad, this.cam)
  }

  private buffers(w: number, h: number): Buffers {
    if (this.buf?.w === w && this.buf.h === h) return this.buf
    this.free()
    const frame = new THREE.FramebufferTexture(w, h)
    frame.minFilter = frame.magFilter = THREE.LinearFilter
    const half = () => new THREE.WebGLRenderTarget(Math.ceil(w / 2), Math.ceil(h / 2), { depthBuffer: false })
    return (this.buf = { w, h, frame, a: half(), b: half() })
  }

  /** Give the buffers back (the effect was turned off, or the view changed size). */
  free(): void {
    this.buf?.frame.dispose()
    this.buf?.a.dispose()
    this.buf?.b.dispose()
    this.buf = undefined
  }
}
