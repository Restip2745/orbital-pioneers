import * as THREE from 'three'
import { TALL_WAVES, WAVE_M, waveHeights } from './sea'

/**
 * A flat piece of open sea out to the horizon, for the small stages that have no planet under
 * them: the event dialog's dioramas and the opening. The same wavelengths and the same spectrum
 * as the planet's sea (sea.ts), in metres round the group's origin, y up.
 */

export interface SeaLook {
  horizon: THREE.Color
  zenith: THREE.Color
  sun: THREE.Color
  sunDir: THREE.Vector3
  /** Haze per metre. */
  fog: number
  gravity: number
}

/** Which way each wave runs, degrees off the wind. */
const OFF = [44, -12, 27, -38, 8, -57, 36, -20, 66, -44, 14, -72, 40]
const REACH = 9000

const VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
uniform vec4 uWave[${WAVE_M.length}];
attribute float aStep;
varying vec3 vP;
varying float vUp;
void main() {
  vec3 p = position;
  float far = 1.0 - smoothstep(1500.0, 3200.0, length(p.xz));
  vUp = 0.0;
  for (int i = 0; i < ${TALL_WAVES}; i++) {
    vec4 w = uWave[i];
    // A wave the mesh is too coarse for here would only make it jump.
    float fit = 1.0 - smoothstep(0.2, 0.45, aStep * length(w.xy) / 6.2832);
    float ph = dot(w.xy, position.xz) + w.w;
    vUp += w.z * cos(ph) * fit;
    p.xz -= normalize(w.xy) * w.z * sin(ph) * fit * far * 0.8;
  }
  p.y += vUp * far;
  vP = p;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}`

const FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform vec4 uWave[${WAVE_M.length}];
uniform vec3 uHorizon, uZenith, uSun, uSunDir, uDeep, uEye, uGrid;
uniform float uFog, uHs, uTime, uReal;
varying vec3 vP;
varying float vUp;
float h2(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float vn(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y);
}
vec3 sky(vec3 d) { return mix(uHorizon, uZenith, pow(max(d.y, 0.0), 0.45)); }
void main() {
  #include <logdepthbuf_fragment>
  vec3 toEye = uEye - vP;
  float dist = length(toEye);
  vec3 v = toEye / dist;
  float px = max(length(dFdx(vP.xz)), length(dFdy(vP.xz)));
  vec2 slope = vec2(0.0);
  float lost = 0.0;
  for (int i = 0; i < ${WAVE_M.length}; i++) {
    vec4 w = uWave[i];
    float k = length(w.xy), s = w.z * k;
    float seen = 1.0 - smoothstep(0.15, 0.5, px * k / 6.2832);
    slope += -(w.xy / k) * s * sin(dot(w.xy, vP.xz) + w.w) * seen;
    lost += s * s * (1.0 - seen);
  }
  // Ripples riding on the waves.
  float near = 1.0 - smoothstep(0.05, 0.6, px);
  vec2 q = vP.xz * 0.9 + vec2(uTime * 0.7, uTime * 0.4);
  slope += near * 0.16 * (vec2(vn(q), vn(q + 31.7)) - 0.5) + near * 0.1 * (vec2(vn(q * 2.7), vn(q * 2.7 + 11.3)) - 0.5);
  vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));
  float nv = max(dot(n, v), 0.02);
  float f = 0.02 + 0.98 * pow(1.0 - nv, 5.0);
  // A rough far sea never mirrors like glass.
  f = min(f, 0.62);
  vec3 r = reflect(-v, n);
  r.y = abs(r.y);
  vec3 water = uDeep * (0.55 + 0.45 * max(dot(n, uSunDir), 0.0)) * (1.0 + 0.5 * clamp(vUp / max(0.5, uHs), -0.6, 1.0));
  vec3 col = mix(water, sky(normalize(r)) * 0.8, f);
  float tight = mix(420.0, 60.0, clamp(lost * 12.0, 0.0, 1.0));
  col += uSun * pow(max(dot(n, normalize(v + uSunDir)), 0.0), tight) * 1.6;
  // White water on the steep fronts of high crests, broken up.
  float crest = smoothstep(0.32, 0.62, vUp / max(0.5, uHs)) * smoothstep(2.5, 8.0, uHs);
  float torn = smoothstep(0.42, 0.75, vn(vP.xz * 0.12 + uTime * 0.05) * 0.6 + vn(vP.xz * 0.55) * 0.4);
  col = mix(col, uSun * 0.34 + uZenith * 0.6 + 0.12, clamp(crest * torn, 0.0, 1.0) * 0.85);
  col = mix(uHorizon, col, exp(-pow(dist * uFog, 1.3)));
  if (uReal < 1.0) {
    // Not yet worked out: only a grid riding on the computed surface.
    vec2 g = abs(fract(vP.xz / 24.0 - 0.5) - 0.5) * 24.0;
    float line = 1.0 - smoothstep(0.0, 1.0, min(g.x, g.y) / max(0.12, px * 1.4));
    vec3 wire = uGrid * line * exp(-dist * 0.0016) * (0.7 + 0.5 * vUp / max(0.5, uHs));
    float shown = smoothstep(0.0, 0.25, uReal * 1.25 - min(dist / 1600.0 * 0.6, 0.75) - 0.12 * vn(vP.xz * 0.02));
    col = mix(wire, col, max(shown, smoothstep(0.9, 1.0, uReal)));
  }
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

export class SeaPlane {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  private readonly om: number[]
  private readonly phase: number[]
  private clock = 0

  private readonly gravity: number

  constructor(look: SeaLook, private hs: number, fine: boolean, deep: THREE.ColorRepresentation = 0x0a2f42) {
    this.gravity = look.gravity
    this.om = WAVE_M.map(L => Math.sqrt(look.gravity * 2 * Math.PI / L))
    this.phase = WAVE_M.map((_, i) => (i * 2.399963) % (2 * Math.PI))
    const segs = fine ? 256 : 128, grow = fine ? 0.026 : 0.05, first = fine ? 1.5 : 3
    const radii = [0]
    while (radii[radii.length - 1] < REACH) { const r = radii[radii.length - 1]; radii.push(Math.min(REACH, r + Math.max(first, r * grow))) }
    const pos: number[] = [], step: number[] = [], index: number[] = []
    radii.forEach((r, i) => {
      for (let j = 0; j < segs; j++) {
        const a = j / segs * Math.PI * 2
        pos.push(Math.cos(a) * r, 0, Math.sin(a) * r)
        step.push(Math.max(first, r * grow, r * 2 * Math.PI / segs))
        if (i + 1 < radii.length) {
          const p = i * segs + j, q = i * segs + (j + 1) % segs
          index.push(p, q + segs, p + segs)
          if (i > 0) index.push(p, q, q + segs)
        }
      }
    })
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geo.setAttribute('aStep', new THREE.Float32BufferAttribute(step, 1))
    geo.setIndex(index)
    this.mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide,
      uniforms: {
        uWave: { value: WAVE_M.map((L, i) => { const a = OFF[i] * Math.PI / 180, k = 2 * Math.PI / L; return new THREE.Vector4(Math.cos(a) * k, Math.sin(a) * k, 0, this.phase[i]) }) },
        uHorizon: { value: look.horizon }, uZenith: { value: look.zenith }, uSun: { value: look.sun }, uSunDir: { value: look.sunDir },
        uDeep: { value: new THREE.Color(deep) }, uGrid: { value: new THREE.Color(0.25, 0.9, 1) }, uEye: { value: new THREE.Vector3() },
        uFog: { value: look.fog }, uHs: { value: hs }, uTime: { value: 0 }, uReal: { value: 1 },
      },
    }))
    this.mesh.frustumCulled = false
    this.mesh.onBeforeRender = (_r, _s, camera) => { this.mesh.worldToLocal(this.mesh.material.uniforms.uEye.value.setFromMatrixPosition(camera.matrixWorld)) }
    this.set(hs)
    this.update(0)
  }

  /** Significant wave height, m. */
  set(hs: number): void {
    this.hs = hs
    const a = waveHeights(hs, this.gravity)
    this.mesh.material.uniforms.uWave.value.forEach((w: THREE.Vector4, i: number) => { w.z = a[i] })
    this.mesh.material.uniforms.uHs.value = this.hs
  }

  /** 0: a bare grid of computed waves … 1: water. */
  set real(k: number) { this.mesh.material.uniforms.uReal.value = k }

  update(dt: number): void {
    this.clock += dt
    const u = this.mesh.material.uniforms
    u.uTime.value = this.clock
    u.uWave.value.forEach((w: THREE.Vector4, i: number) => { w.w = this.phase[i] - (this.om[i] * this.clock) % (2 * Math.PI) })
  }

  dispose(): void {
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}
