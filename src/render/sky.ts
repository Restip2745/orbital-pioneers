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
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: false, vertexColors: true, depthWrite: false, transparent: true }))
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
    float off = dot(d, normalize(vec3(0.25, 1.0, 0.1))) * 3.2;
    float band = exp(-off * off);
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
export function buildSun(dir: THREE.Vector3, star?: { color: [number, number, number]; size: number }): THREE.Group {
  const g = new THREE.Group()
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const x = c.getContext('2d')!
  const gr = x.createRadialGradient(128, 128, 0, 128, 128, 128)
  if (star) {
    // A red dwarf seen from close: a bigger, deep orange disc with a dim red glow.
    const [r, gg, b] = star.color.map(v => Math.round(v * 255))
    gr.addColorStop(0, 'rgba(255,236,210,1)')
    gr.addColorStop(0.07, `rgba(${r},${Math.round(gg * 1.15)},${Math.round(b * 1.1)},1)`)
    gr.addColorStop(0.18, `rgba(${r},${gg},${b},0.35)`)
    gr.addColorStop(1, `rgba(${r},${Math.round(gg * 0.6)},${Math.round(b * 0.5)},0)`)
  } else {
    gr.addColorStop(0, 'rgba(255,255,245,1)')
    gr.addColorStop(0.06, 'rgba(255,250,230,1)')
    gr.addColorStop(0.15, 'rgba(255,220,170,0.35)')
    gr.addColorStop(1, 'rgba(255,200,150,0)')
  }
  x.fillStyle = gr
  x.fillRect(0, 0, 256, 256)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, blending: THREE.AdditiveBlending, transparent: true }))
  s.position.copy(dir).multiplyScalar(800)
  s.scale.setScalar(160 * (star?.size ?? 1))
  g.add(s)
  return g
}

/**
 * The sky seen from low over the ground: a dome around the camera, coloured
 * by the planet's air. Overhead it deepens toward the zenith, the horizon is
 * pale, there is a halo round the sun and, as the sun sets, the glow round it
 * turns cool (fine dust scatters blue forward). It fades out with height so
 * space is black from orbit, and goes clear at night so the stars come back.
 */
export interface SkyDome {
  mesh: THREE.Mesh
  uniforms: {
    uUp: { value: THREE.Vector3 }
    uSun: { value: THREE.Vector3 }
    uColor: { value: THREE.Color }
    uAlpha: { value: number }
    /** Share of the sky under cloud, and its colour. */
    uCloud: { value: number }
    uCloudCol: { value: THREE.Color }
    /** Dust or fog between here and the sun, 0–1. */
    uVeil: { value: number }
    /** Fog on the ground: how thick, and its colour as lit now. The lower sky fades into it. */
    uMurk: { value: number }
    uMurkCol: { value: THREE.Color }
    /** Ground axes the clouds are laid out on, and how far they have drifted. */
    uEast: { value: THREE.Vector3 }
    uNorth: { value: THREE.Vector3 }
    uDrift: { value: THREE.Vector2 }
    /** Lightning: brightness now and the direction of the strike. */
    uFlash: { value: number }
    uFlashDir: { value: THREE.Vector3 }
  }
}

const SKY_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize((modelMatrix * vec4(position, 1.0)).xyz - cameraPosition);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const SKY_FRAG = /* glsl */ `
  uniform vec3 uUp;
  uniform vec3 uSun;
  uniform vec3 uColor;
  uniform float uAlpha;
  uniform float uCloud; uniform vec3 uCloudCol; uniform float uVeil; uniform float uMurk; uniform vec3 uMurkCol;
  uniform vec3 uEast; uniform vec3 uNorth; uniform vec2 uDrift;
  uniform float uFlash; uniform vec3 uFlashDir;
  varying vec3 vDir;
  float h2(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h2(i), h2(i + vec2(1,0)), f.x), mix(h2(i + vec2(0,1)), h2(i + vec2(1,1)), f.x), f.y); }
  float f2(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * n2(p); p = p * 2.07 + 5.3; a *= 0.5; } return s / 0.94; }
  void main() {
    vec3 d = normalize(vDir);
    float elev = dot(d, uUp);
    float sunElev = dot(uSun, uUp);
    float day = smoothstep(-0.18, 0.12, sunElev);
    float cosSun = max(dot(d, uSun), 0.0);
    // Air colour: deeper overhead, pale and bright at the horizon.
    vec3 zenith = uColor * 0.55;
    vec3 horizon = mix(uColor, vec3(1.0, 0.95, 0.88), 0.35) * 1.15;
    float t = pow(1.0 - clamp(elev, 0.0, 1.0), 3.0);
    vec3 col = mix(zenith, horizon, t);
    // Sun halo; near sunset it turns blue-white, the rest of the sky dims and reddens.
    float low = 1.0 - smoothstep(0.0, 0.35, sunElev);
    vec3 haloCol = mix(vec3(1.0, 0.92, 0.8), vec3(0.62, 0.78, 1.0), low);
    col += haloCol * (pow(cosSun, 12.0) * 0.45 + pow(cosSun, 160.0) * 0.8) * (1.0 - 0.85 * uVeil);
    col *= mix(1.0, 0.55, low * (1.0 - pow(cosSun, 4.0)));
    // Brighter sky with the sun higher.
    col *= 0.45 + 0.65 * smoothstep(-0.05, 0.6, sunElev);
    float a = uAlpha * day * mix(0.85, 1.0, t);
    if (uCloud > 0.004) {
      // A flat layer overhead: clouds crowd together toward the horizon.
      vec2 p = vec2(dot(d, uEast), dot(d, uNorth)) / (max(elev, 0.0) + 0.16);
      float n = f2(p * 1.15 + uDrift);
      float m = f2(p * 2.6 + uDrift * 1.4 + 9.0);
      float edge = 1.0 - uCloud * 1.08;
      float cov = smoothstep(edge - 0.06, edge + 0.26, n * 0.72 + m * 0.2 + 0.08) * smoothstep(-0.02, 0.1, elev);
      cov = max(cov, smoothstep(0.75, 1.0, uCloud) * smoothstep(-0.05, 0.05, elev));
      // Lit from above and thickest in the middle: pale rims, grey undersides, a glow where the sun is behind.
      float lit = (0.42 + 0.7 * smoothstep(-0.05, 0.6, sunElev)) * day;
      vec3 cc = uCloudCol * (0.62 + 0.62 * m - 0.18 * cov * uCloud) * lit;
      cc += haloCol * pow(cosSun, 8.0) * 0.22 * (1.0 - uCloud * 0.75) * day;
      col = mix(col, cc, cov * 0.94);
      a = mix(a, max(a, 0.96), cov * uAlpha);
    }
    if (uMurk > 0.004) {
      float mk = min(1.0, uMurk * 2.6) * (1.0 - smoothstep(0.02, 0.12 + 1.1 * uMurk, elev));
      col = mix(col, uMurkCol, mk);
      a = max(a, mk * uAlpha);
    }
    if (uFlash > 0.003) {
      float near = pow(max(dot(d, uFlashDir), 0.0), 5.0);
      col += vec3(0.62, 0.7, 0.95) * uFlash * (0.10 + 0.6 * near);
    }
    gl_FragColor = vec4(col, a);
  }
`

export function buildSkyDome(): SkyDome {
  const uniforms: SkyDome['uniforms'] = {
    uUp: { value: new THREE.Vector3(0, 1, 0) },
    uSun: { value: new THREE.Vector3(1, 0, 0) },
    uColor: { value: new THREE.Color(0.8, 0.6, 0.45) },
    uAlpha: { value: 0 },
    uCloud: { value: 0 }, uCloudCol: { value: new THREE.Color(0.8, 0.8, 0.8) }, uVeil: { value: 0 },
    uMurk: { value: 0 }, uMurkCol: { value: new THREE.Color(0.8, 0.8, 0.8) },
    uEast: { value: new THREE.Vector3(1, 0, 0) }, uNorth: { value: new THREE.Vector3(0, 0, 1) }, uDrift: { value: new THREE.Vector2() },
    uFlash: { value: 0 }, uFlashDir: { value: new THREE.Vector3(1, 0, 0) },
  }
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(1, 48, 24),
    new THREE.ShaderMaterial({ vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, uniforms, side: THREE.BackSide, transparent: true, depthWrite: false }),
  )
  mesh.renderOrder = -5
  mesh.frustumCulled = false
  return { mesh, uniforms }
}
