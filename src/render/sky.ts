import * as THREE from 'three'
import { Rng } from '../sim/rng'

/** Star field: a few thousand points with a spread of brightness and colour temperature. */
export function buildStars(): THREE.Points {
  const rng = new Rng(7)
  const n = 7000
  const pos = new Float32Array(n * 3)
  const col = new Float32Array(n * 3)
  const temps = [[0.7, 0.8, 1], [1, 1, 1], [1, 0.95, 0.85], [1, 0.8, 0.6]]
  for (let i = 0; i < n; i++) {
    const u = rng.range(-1, 1), a = rng.range(0, Math.PI * 2)
    const r = Math.sqrt(1 - u * u)
    // Concentrate a share of stars in a galactic band.
    const band = i % 3 === 0
    const y = band ? u * 0.18 : u
    const rr = band ? Math.sqrt(1 - y * y) : r
    pos.set([Math.cos(a) * rr * 900, y * 900, Math.sin(a) * rr * 900], i * 3)
    const t = temps[Math.floor(rng.next() * temps.length)]
    const b = 0.25 + Math.pow(rng.next(), 6) * 1.4
    col.set([t[0] * b, t[1] * b, t[2] * b], i * 3)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: false, vertexColors: true, depthWrite: false }))
  pts.rotation.z = 0.5
  return pts
}

const NEB_VERT = /* glsl */ `
  varying vec3 vPos;
  void main() {
    vPos = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const NEB_FRAG = /* glsl */ `
  precision highp float;
  varying vec3 vPos;
  float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453123); }
  float noise(vec3 p) {
    vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  float fbm(vec3 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }
  void main() {
    vec3 d = normalize(vPos);
    // Tilted galactic band.
    float band = exp(-pow(dot(d, normalize(vec3(0.25, 1.0, 0.1))) * 3.2, 2.0));
    float n = fbm(d * 3.0 + 2.0);
    float n2 = fbm(d * 7.0 - 5.0);
    float dens = band * smoothstep(0.35, 0.85, n) * 0.55 + band * 0.08;
    vec3 c = mix(vec3(0.10, 0.12, 0.30), vec3(0.45, 0.20, 0.32), n2);
    c = mix(c, vec3(0.95, 0.75, 0.55), smoothstep(0.6, 0.9, n) * band * 0.4);
    gl_FragColor = vec4(c * dens * 0.55, 1.0);
  }
`

/** Faint procedural nebula behind the stars (after argus's Nebula backdrop). */
export function buildNebula(): THREE.Mesh {
  const m = new THREE.Mesh(
    new THREE.SphereGeometry(1500, 48, 24),
    new THREE.ShaderMaterial({ vertexShader: NEB_VERT, fragmentShader: NEB_FRAG, side: THREE.BackSide, depthWrite: false }),
  )
  m.renderOrder = -10
  return m
}

/** A distant sun disc + glow along the light direction. */
export function buildSun(dir: THREE.Vector3): THREE.Group {
  const g = new THREE.Group()
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const x = c.getContext('2d')!
  const gr = x.createRadialGradient(128, 128, 0, 128, 128, 128)
  gr.addColorStop(0, 'rgba(255,255,245,1)')
  gr.addColorStop(0.06, 'rgba(255,250,230,1)')
  gr.addColorStop(0.15, 'rgba(255,220,170,0.35)')
  gr.addColorStop(1, 'rgba(255,200,150,0)')
  x.fillStyle = gr
  x.fillRect(0, 0, 256, 256)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, blending: THREE.AdditiveBlending, transparent: true }))
  s.position.copy(dir).multiplyScalar(800)
  s.scale.setScalar(160)
  g.add(s)
  return g
}
