import * as THREE from 'three'
import type { PlanetArchetype } from '../../data/types'
import { Terrain } from '../../sim/terrain'
import { buildPlanetTextures, sampleHeights } from '../planetMesh'
import { fetchBytes } from '../assets'
import landUrl from '../../models/earth-land.webp?url'

/** Globes for the prologue: Earth, and the candidate worlds drawn from the game's own terrain. */

const NOISE = /* glsl */ `
  float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z); }
  float fbm(vec3 p, int n) { float s = 0.0, a = 0.5; for (int i = 0; i < 8; i++) { if (i >= n) break; s += a * noise(p); p = p * 2.07 + 7.3; a *= 0.5; } return s; }`

// ── Air seen from outside ───────────────────────────────────────────────────

const AIR_VERT = /* glsl */ `
  varying vec3 vW;
  void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`
const AIR_FRAG = /* glsl */ `
  uniform vec3 uCentre; uniform float uR; uniform float uH; uniform vec3 uSun; uniform vec3 uDay; uniform vec3 uDusk; uniform float uGain;
  varying vec3 vW;
  void main() {
    // Nearest point of this line of sight to the planet's centre: how deep it cuts into the air, and where.
    vec3 d = normalize(vW - cameraPosition);
    vec3 c = uCentre - cameraPosition;
    vec3 near = cameraPosition + d * max(dot(c, d), 0.0) - uCentre;
    float alt = max(length(near) - uR, 0.0) / uH;
    float sun = dot(normalize(near), uSun);
    float day = smoothstep(-0.22, 0.25, sun);
    float low = (sun + 0.02) / 0.16;
    float dusk = exp(-low * low);
    float ahead = pow(max(dot(d, uSun), 0.0), 24.0);
    vec3 col = mix(uDay, uDusk, dusk * exp(-alt * 0.8)) * (day + ahead * 1.6 * smoothstep(-0.4, 0.0, sun));
    float a = exp(-alt * 1.15) * (1.0 - smoothstep(4.0, 6.5, alt));
    gl_FragColor = vec4(col * a * uGain, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`

/** The thin bright line of air round a planet's edge. `H` is its scale height in the globe's units. */
export class AirRim {
  readonly mesh: THREE.Mesh
  readonly mat: THREE.ShaderMaterial
  constructor(R: number, H: number, day: THREE.Color, dusk: THREE.Color, sun: THREE.Vector3, gain: number) {
    this.mat = new THREE.ShaderMaterial({
      vertexShader: AIR_VERT, fragmentShader: AIR_FRAG, side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uCentre: { value: new THREE.Vector3() }, uR: { value: R }, uH: { value: H }, uSun: { value: sun }, uDay: { value: day }, uDusk: { value: dusk }, uGain: { value: gain } },
    })
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(R + H * 7, 128, 64), this.mat)
    this.mesh.onBeforeRender = () => {
      const u = this.mat.uniforms
      u.uCentre.value.setFromMatrixPosition(this.mesh.matrixWorld)
      const s = this.mesh.matrixWorld.getMaxScaleOnAxis()
      u.uR.value = R * s
      u.uH.value = H * s
      this.mat.uniformsNeedUpdate = true
    }
  }
}

// ── Earth ───────────────────────────────────────────────────────────────────

const EARTH_VERT = /* glsl */ `
  varying vec3 vP; varying vec3 vN; varying vec3 vW;
  void main() { vP = normalize(position); vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`
const EARTH_FRAG = /* glsl */ `
  uniform sampler2D uLand; uniform vec3 uSun; uniform vec3 uSunP; uniform float uTime; uniform float uCities;
  varying vec3 vP; varying vec3 vN; varying vec3 vW;
  ${NOISE}
  void main() {
    vec3 p = normalize(vP), n = normalize(vN), v = normalize(cameraPosition - vW);
    float lat = asin(clamp(p.y, -1.0, 1.0)), lon = atan(-p.z, p.x);
    float raw = texture2D(uLand, vec2(lon / 6.2831853 + 0.5, lat / 3.14159265 + 0.5)).r;
    // The coast map is coarse: noise gives the shoreline its bays and islands.
    float fine = fbm(p * 34.0, OCT);
    float land = smoothstep(0.47, 0.53, raw + (fine - 0.48) * 0.34);
    float shelf = smoothstep(0.1, 0.5, raw);
    float al = abs(lat);
    float wet = fbm(p * 5.0 + 3.0, 4);
    float dry = smoothstep(0.2, 0.36, al) * (1.0 - smoothstep(0.5, 0.68, al)) * smoothstep(0.36, 0.52, wet);
    vec3 green = mix(vec3(0.03, 0.075, 0.02), vec3(0.10, 0.12, 0.045), fine);
    vec3 sand = mix(vec3(0.34, 0.22, 0.12), vec3(0.46, 0.34, 0.2), fine);
    vec3 ground = mix(green, sand, dry);
    ground = mix(ground, vec3(0.13, 0.11, 0.08), smoothstep(0.55, 0.72, fbm(p * 60.0, OCT)) * 0.6);
    float ice = smoothstep(1.08, 1.2, al + (fine - 0.5) * 0.25);
    ground = mix(ground, vec3(0.75, 0.8, 0.86), ice);
    vec3 sea = mix(vec3(0.004, 0.018, 0.055), vec3(0.01, 0.07, 0.11), shelf * 0.7);
    sea = mix(sea, vec3(0.6, 0.68, 0.75), smoothstep(1.24, 1.32, al + (fine - 0.5) * 0.1));
    vec3 col = mix(sea, ground, land);
    // Weather systems: stretched along the parallels, curling.
    vec3 q = p * vec3(5.0, 8.0, 5.0) + vec3(uTime * 0.003, 0.0, 0.0);
    q += (vec3(noise(p * 6.0), noise(p * 6.0 + 9.0), noise(p * 6.0 + 21.0)) - 0.5) * 2.4;
    float cl = smoothstep(0.52, 0.8, fbm(q, OCT) + 0.05 * sin(lat * 9.0));
    // Clouds are thick: the side away from the sun is greyer, and they shade the ground beside them.
    float up = smoothstep(0.52, 0.8, fbm(q + uSunP * 0.22, 4) + 0.05 * sin(lat * 9.0));
    float s = dot(n, uSun);
    float day = smoothstep(-0.04, 0.16, s);
    vec3 warm = mix(vec3(1.0, 0.42, 0.18), vec3(1.0, 0.97, 0.92), smoothstep(0.0, 0.28, s));
    float glint = pow(max(dot(reflect(-uSun, n), v), 0.0), 90.0) * (1.0 - land) * (1.0 - cl);
    vec3 lit = (mix(col, vec3(0.6) * (1.0 - 0.38 * up), cl * 0.92) * (1.0 - 0.3 * up * (1.0 - cl)) * max(s, 0.0) * 1.6 + vec3(1.6, 1.3, 0.9) * glint * 0.7) * warm * day;
    // Air in front of the ground, thicker toward the edge.
    float rim = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 2.6);
    lit += vec3(0.10, 0.26, 0.62) * (0.07 + 0.8 * rim) * day * (0.35 + 0.65 * smoothstep(0.0, 0.6, s));
    // City lights: clusters along the coasts and in the temperate belts.
    float night = 1.0 - smoothstep(-0.12, 0.04, s);
    float belt = smoothstep(1.12, 0.75, al) * (1.0 - 0.85 * dry);
    float town = smoothstep(0.5, 0.78, fbm(p * 11.0 + 5.0, 3)) * (0.5 + 0.8 * (1.0 - smoothstep(0.55, 0.95, raw)));
    float spark = smoothstep(0.62, 0.92, noise(p * 1900.0)) * (0.25 + noise(p * 3700.0));
    float haze = town * 0.05;
    lit += vec3(1.0, 0.58, 0.24) * (spark * town * 3.4 + haze) * land * belt * night * (1.0 - cl * 0.8) * uCities;
    lit += vec3(0.010, 0.016, 0.032) * night * (0.4 + cl + rim);
    gl_FragColor = vec4(lit, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`

export class Earth {
  readonly group = new THREE.Group()
  readonly mat: THREE.ShaderMaterial
  readonly globe: THREE.Mesh
  constructor(R: number, readonly sun: THREE.Vector3, low: boolean) {
    this.mat = new THREE.ShaderMaterial({
      vertexShader: EARTH_VERT, fragmentShader: EARTH_FRAG.replace(/OCT/g, low ? '4' : '7'),
      uniforms: { uLand: { value: blank() }, uSun: { value: sun }, uSunP: { value: new THREE.Vector3() }, uTime: { value: 0 }, uCities: { value: 1 } },
    })
    this.globe = new THREE.Mesh(new THREE.SphereGeometry(R, 384, 192), this.mat)
    const rim = new AirRim(R, R * 0.0062, new THREE.Color(0.22, 0.5, 1), new THREE.Color(1, 0.42, 0.16), sun, 1.5)
    // The sun as the turning globe sees it.
    const q = new THREE.Quaternion()
    this.globe.onBeforeRender = () => {
      this.mat.uniforms.uSunP.value.copy(sun).applyQuaternion(this.globe.getWorldQuaternion(q).invert())
      this.mat.uniformsNeedUpdate = true
    }
    this.group.add(this.globe, rim.mesh)
    void this.load()
  }
  private async load(): Promise<void> {
    try {
      const bmp = await createImageBitmap(new Blob([await fetchBytes(landUrl)], { type: 'image/webp' }), { imageOrientation: 'flipY' })
      const t = new THREE.Texture(bmp)
      t.flipY = false
      t.wrapS = THREE.RepeatWrapping
      t.minFilter = t.magFilter = THREE.LinearFilter // no mipmaps: they would show a seam at ±180°
      t.generateMipmaps = false
      t.needsUpdate = true
      this.mat.uniforms.uLand.value = t
    } catch (e) {
      console.warn('earth map failed to load', e)
    }
  }
}
function blank(): THREE.DataTexture {
  const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1)
  t.needsUpdate = true
  return t
}

// ── Candidate worlds ────────────────────────────────────────────────────────

export interface WorldGlobe {
  group: THREE.Group
  globe: THREE.Mesh
  color: THREE.Texture
}

/** Air colour and thickness for a world's rim (null: airless). */
function airOf(p: PlanetArchetype, sun: THREE.Vector3): AirRim | null {
  if (p.airless || p.pressureKPa < 0.001) return null
  const day = new THREE.Color(...p.palette.atmosphere)
  const thick = THREE.MathUtils.clamp(0.4 + 0.24 * Math.log1p(p.pressureKPa), 0.4, 1.7)
  return new AirRim(1, p.hazy ? 0.016 : 0.008 + 0.002 * thick, day, day.clone().lerp(new THREE.Color(1, 0.45, 0.2), 0.5), sun, thick)
}

/** One of the game's worlds as a globe of radius 1, with the very terrain this seed gives the game. */
export async function buildWorldGlobe(p: PlanetArchetype, seed: string, sun: THREE.Vector3, width: number, sliceMs: number): Promise<WorldGlobe> {
  const W = width, H = width / 2
  const terrain = new Terrain(p, seed)
  const grid = await sampleHeights(terrain, undefined, W, H, sliceMs)
  const { color, bump, sea } = await buildPlanetTextures(terrain, grid, W, H, sliceMs)
  const mat = new THREE.MeshStandardMaterial({ map: color, bumpMap: bump, bumpScale: 1.6 * (W / 1024) * 2, roughness: 0.94, metalness: 0 })
  if (sea) {
    // Liquid: smooth where the mask is white.
    mat.roughnessMap = sea
    mat.onBeforeCompile = s => {
      s.fragmentShader = s.fragmentShader.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, 0.22, texture2D(roughnessMap, vRoughnessMapUv).r);')
    }
  }
  const globe = new THREE.Mesh(new THREE.SphereGeometry(1, 128, 64), mat)
  const group = new THREE.Group()
  group.add(globe)
  const rim = airOf(p, sun)
  if (rim) group.add(rim.mesh)
  if (p.hazy) {
    // An even veil over the whole disc, as thick haze looks from outside.
    const c = new THREE.Color(...p.palette.atmosphere)
    group.add(new THREE.Mesh(new THREE.SphereGeometry(1.006, 96, 48), new THREE.MeshStandardMaterial({ color: c, transparent: true, opacity: 0.38, roughness: 1, depthWrite: false })))
  }
  return { group, globe, color }
}

/** A banded gas giant, for the sky behind its moon. */
export function buildGasGiant(R: number, sun: THREE.Vector3): THREE.Mesh {
  return new THREE.Mesh(new THREE.SphereGeometry(R, 96, 48), new THREE.ShaderMaterial({
    vertexShader: EARTH_VERT,
    fragmentShader: /* glsl */ `
      uniform vec3 uSun; varying vec3 vP; varying vec3 vN; varying vec3 vW;
      ${NOISE}
      void main() {
        vec3 p = normalize(vP), n = normalize(vN), v = normalize(cameraPosition - vW);
        float w = fbm(p * vec3(3.0, 9.0, 3.0), 5);
        float b = fbm(vec3(0.0, p.y * 9.0 + w * 0.9, 0.0), 4);
        vec3 c = mix(vec3(0.42, 0.24, 0.12), vec3(0.86, 0.7, 0.48), smoothstep(0.25, 0.7, b));
        c = mix(c, vec3(0.62, 0.36, 0.2), smoothstep(0.5, 0.7, fbm(p * vec3(6.0, 30.0, 6.0) + w, 4)) * 0.4);
        float s = dot(n, uSun);
        vec3 lit = c * smoothstep(-0.08, 0.9, s) * 0.9 * (0.55 + 0.45 * dot(n, v));
        gl_FragColor = vec4(lit, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    uniforms: { uSun: { value: sun } },
  }))
}
