import * as THREE from 'three'
import type { PlanetArchetype } from '../data/types'
import { terrainKind } from '../sim/localTerrain'

/**
 * What the ground is made of, close up: three tileable textures per world,
 * drawn once on the GPU when the planet loads (nothing to download).
 *
 *   soil: what most of the land is covered with;
 *   rock: what shows on slopes and scarps, where nothing loose can lie;
 *   sand: what the wind has gathered in the hollows.
 *
 * Red and green hold the slope (−2…2 → 0…1), so the light on it is right at any
 * size it is laid out; blue is how light or dark it is; alpha how sheltered
 * (0 in cracks and between stones).
 */
export interface GroundTextures {
  soil: THREE.Texture
  rock: THREE.Texture
  sand: THREE.Texture
}

interface Recipe {
  /** Stones: share of cells with one, how round (0 sharp … 1 river cobble), how much darker or lighter than the soil. */
  stones: number
  round: number
  stoneTone: number
  /** Rolling unevenness, and fine grain. */
  lumps: number
  grain: number
  /** Wind ripples: height, crests across the tile. */
  ripples: number
  crests: number
  /** Cracked into plates: depth of the cracks, plates across the tile, how much the plates tilt. */
  cracks: number
  plates: number
  tilt: number
  /** Ledges of layered rock. */
  ledges: number
  /** Stretch along one direction (wind-cut rock). */
  streak: number
}

const BASE: Recipe = { stones: 0, round: 0, stoneTone: 0, lumps: 0.5, grain: 0.5, ripples: 0, crests: 18, cracks: 0, plates: 6, tilt: 0, ledges: 0, streak: 1 }

const RECIPES: Record<ReturnType<typeof terrainKind>, { soil: Partial<Recipe>; rock: Partial<Recipe>; sand: Partial<Recipe> }> = {
  // Iron-rich regolith strewn with angular basalt, layered bedrock, ripples of dark-crested dust.
  rocky: {
    soil: { stones: 0.55, stoneTone: -0.22, lumps: 0.8, grain: 0.8 },
    rock: { cracks: 0.3, plates: 9, tilt: 0.8, ledges: 1.3, lumps: 1.1, grain: 0.9, stones: 0.12, stoneTone: -0.05 },
    sand: { ripples: 1, crests: 16, lumps: 0.5, grain: 0.4, stones: 0.05, stoneTone: -0.2 },
  },
  // Worn, weathered soil with half-buried stones; blocky rock; gravel sheets.
  superEarth: {
    soil: { stones: 0.4, round: 0.5, stoneTone: 0.16, lumps: 1.1, grain: 1 },
    rock: { cracks: 0.22, plates: 10, tilt: 0.7, ledges: 0.9, lumps: 1.4, grain: 1, stones: 0.2, round: 0.3, stoneTone: 0.05 },
    sand: { stones: 0.9, round: 0.8, stoneTone: 0.08, lumps: 0.5, grain: 0.7 },
  },
  // Frost-grained ice with blocks thrown about, shattered scarps, smooth fine frost.
  iceShell: {
    soil: { stones: 0.22, stoneTone: 0.12, lumps: 1.2, grain: 0.7, cracks: 0.1, plates: 4 },
    rock: { cracks: 0.5, plates: 8, tilt: 1.3, lumps: 0.8, grain: 0.4 },
    sand: { lumps: 0.8, grain: 0.5, ripples: 0.12, crests: 9 },
  },
  // Damp organic plain with rounded water-ice cobbles (what Huygens saw), washed ice, rippled dune sand.
  methaneSea: {
    soil: { stones: 0.45, round: 1, stoneTone: 0.3, lumps: 0.7, grain: 0.5 },
    rock: { cracks: 0.2, plates: 8, tilt: 0.7, lumps: 1.5, grain: 0.6 },
    sand: { ripples: 1, crests: 13, lumps: 0.4, grain: 0.3 },
  },
  // Wind-scoured stony ground, fluted rock, streaks of dust and dry snow.
  tidalLock: {
    soil: { stones: 0.6, stoneTone: -0.15, lumps: 0.8, grain: 0.8, streak: 2 },
    rock: { cracks: 0.2, plates: 7, tilt: 0.7, ledges: 0.9, lumps: 1.2, grain: 0.8, streak: 3 },
    sand: { ripples: 0.8, crests: 20, lumps: 0.6, grain: 0.4 },
  },
  // Fine clinging powder pocked by tiny impacts, with sharp pale chips; no wind, so no ripples.
  lunar: {
    soil: { stones: 0.35, stoneTone: 0.12, lumps: 1.3, grain: 0.7 },
    rock: { cracks: 0.15, plates: 7, tilt: 0.6, lumps: 1.5, grain: 0.8, stones: 0.4, stoneTone: 0.1 },
    sand: { stones: 0.12, stoneTone: 0.1, lumps: 1.1, grain: 0.6 },
  },
  // No ground at all: only sea ice near the poles ever shows these.
  ocean: {
    soil: { lumps: 0.8, grain: 0.3 },
    rock: { lumps: 0.8, grain: 0.3 },
    sand: { lumps: 0.8, grain: 0.3 },
  },
}

const VERT = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`

const FRAG = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform float uSeed;
  uniform float stones, round_, stoneTone, lumps, grain, ripples, crests, cracks, plates, tilt, ledges, streak;
  vec3 h3(vec2 c, float per, float salt) {
    uvec3 v = uvec3(uint(mod(c.x, per)), uint(mod(c.y, per)), uint(salt + uSeed));
    v = v * 1664525u + 1013904223u;
    v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
    v ^= v >> 16u;
    v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
    return vec3(v) * (1.0 / 4294967295.0);
  }
  // Tileable noise: "per" cells across the tile, −0.5…0.5.
  float ns(vec2 uv, float per, float salt) {
    vec2 p = uv * per, i = floor(p), f = p - i;
    f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    return mix(mix(h3(i, per, salt).x, h3(i + vec2(1, 0), per, salt).x, f.x),
               mix(h3(i + vec2(0, 1), per, salt).x, h3(i + vec2(1, 1), per, salt).x, f.x), f.y) - 0.5;
  }
  float fb(vec2 uv, float per, float salt) {
    float s = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) { s += a * ns(uv, per, salt + float(i)); a *= 0.5; per *= 2.0; }
    return s;
  }
  // One layer of stones: height (tile units), cover, and each stone's own shade.
  vec3 stoneLayer(vec2 uv, float per, float share, float salt) {
    vec2 p = uv * per, b = floor(p);
    vec3 best = vec3(0.0);
    for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
      vec2 c = b + vec2(float(i), float(j));
      vec3 r = h3(c, per, salt);
      // Stones lie in drifts, not evenly.
      if (r.x > share * (0.55 + 1.6 * (ns(c / per, 4.0, salt + 40.0) + 0.3))) continue;
      vec3 q = h3(c, per, salt + 1.0);
      float rad = 0.10 + 0.36 * r.y * r.y;
      vec2 d = p - (c + 0.25 + 0.5 * q.xy);
      float a = q.z * 6.2832;
      d = mat2(cos(a), -sin(a), sin(a), cos(a)) * d * vec2(1.0, 1.15 + 0.5 * r.z);
      // Broken stones have corners: cut the outline with a few straight faces.
      float o = length(d);
      float ang = max(max(abs(d.x), abs(d.y) * 1.02), abs(d.x * 0.62 + d.y * 0.78) * 1.03);
      float e = mix(ang * 1.08, o, round_) / rad;
      if (e < 1.0) {
        float dome = mix(min(1.0, (1.0 - e) * 2.6) * (0.75 + 0.5 * dot(d, vec2(0.6, -0.8)) / rad), sqrt(1.0 - e * e), 0.3 + 0.7 * round_);
        float h = dome * rad * 0.62 / per;
        if (h > best.x) best = vec3(h, smoothstep(1.0, 0.82, e), r.z);
      }
    }
    return best;
  }
  // Plates split by cracks: distance to the nearest crack, and the plate's own random numbers.
  vec4 plate(vec2 uv, float per, float salt, out vec2 rel) {
    vec2 p = uv * per + 0.35 * vec2(ns(uv, per * 2.0, salt + 5.0), ns(uv, per * 2.0, salt + 6.0));
    vec2 b = floor(p);
    float d1 = 9.0, d2 = 9.0; vec3 id = vec3(0.0); rel = vec2(0.0);
    for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
      vec2 c = b + vec2(float(i), float(j));
      vec3 r = h3(c, per, salt);
      vec2 dv = p - (c + r.xy);
      float d = dot(dv, dv);
      if (d < d1) { d2 = d1; d1 = d; id = h3(c, per, salt + 9.0); rel = dv; }
      else if (d < d2) d2 = d;
    }
    return vec4(sqrt(d2) - sqrt(d1), id);
  }
  // Height (tile units), shade, shelter.
  vec3 ground(vec2 uv0) {
    vec2 uv = vec2(uv0.x, uv0.y * streak);
    float h = 0.0, tone = 0.5, open = 1.0;
    float base = fb(uv, 4.0, 1.0);
    h += lumps * (base * 0.030 + fb(uv, 16.0, 11.0) * 0.007);
    tone += base * 0.22 + fb(uv, 24.0, 15.0) * 0.16;
    if (ledges > 0.0) {
      float l = fb(uv, 3.0, 21.0) * 9.0 + 4.0, s = floor(l), f = l - s;
      h += ledges * 0.011 * (s + smoothstep(0.0, 0.22, f));
      tone += ledges * 0.16 * (h3(vec2(s, 3.0), 64.0, 25.0).x - 0.5);
      open *= 1.0 - 0.3 * ledges * smoothstep(0.5, 0.0, f) * smoothstep(0.0, 0.08, f);
    }
    if (cracks > 0.0) {
      vec2 rel, rel2;
      vec4 a = plate(uv, plates, 31.0, rel), b = plate(uv, plates * 3.0, 33.0, rel2);
      float ca = smoothstep(0.0, 0.10, a.x), cb = smoothstep(0.0, 0.14, b.x);
      h += cracks * (0.016 * ca + 0.0035 * cb) + tilt * (dot(rel, a.zw - 0.5) * 0.15 + a.y * 0.10 + dot(rel2, b.zw - 0.5) * 0.06) / plates;
      tone += (a.y - 0.5) * 0.14 * tilt + (b.y - 0.5) * 0.08 * tilt;
      open *= mix(1.0, 0.35 + 0.65 * ca, min(1.0, cracks)) * mix(1.0, 0.7 + 0.3 * cb, min(1.0, cracks));
    }
    if (ripples > 0.0) {
      // Crests run across the wind, wander, fork and die out; steep on the lee side.
      float w = uv.x * crests + 1.3 * fb(uv, 3.0, 41.0) * 2.0 + 0.5 * ns(uv, 9.0, 44.0);
      float f = fract(w), up = f < 0.68 ? f / 0.68 : (1.0 - f) / 0.32;
      up = up * up * (3.0 - 2.0 * up);
      float s = 0.45 + 1.1 * (ns(uv, 5.0, 46.0) + 0.5);
      h += ripples * s * up * 0.16 / crests;
      tone += ripples * (up - 0.45) * 0.16;
      open *= 1.0 - 0.25 * ripples * (1.0 - up);
    }
    if (stones > 0.0) {
      float cover = 0.0;
      for (int i = 0; i < 4; i++) {
        float per = i == 0 ? 5.0 : i == 1 ? 13.0 : i == 2 ? 31.0 : 73.0;
        vec3 s = stoneLayer(uv0, per, stones * (i == 0 ? 0.35 : i == 1 ? 0.6 : 0.9), 51.0 + 3.0 * float(i));
        if (s.y > 0.0) {
          h = max(h, mix(h, base * 0.030 * lumps, 0.5) + s.x);
          tone = mix(tone, 0.5 + stoneTone + (s.z - 0.5) * 0.3, s.y);
          open = mix(open, 1.0, s.y);
        }
        cover = max(cover, s.y);
      }
      // Dirt darkens in the gaps.
      open *= 1.0 - 0.12 * stones * (1.0 - cover);
    }
    h += grain * fb(uv, 90.0, 71.0) * 0.0022;
    tone += grain * ns(uv, 240.0, 75.0) * 0.12;
    return vec3(h, tone, open);
  }
  void main() {
    float e = 1.0 / 1024.0;
    vec3 g = ground(vUv);
    float hx = ground(vUv + vec2(e, 0.0)).x - ground(vUv - vec2(e, 0.0)).x;
    float hy = ground(vUv + vec2(0.0, e)).x - ground(vUv - vec2(0.0, e)).x;
    vec2 slope = clamp(vec2(hx, hy) / (2.0 * e), -2.0, 2.0);
    gl_FragColor = vec4(slope * 0.25 + 0.5, clamp(g.y, 0.0, 1.0), clamp(g.z, 0.0, 1.0));
  }
`

export function buildGroundTextures(renderer: THREE.WebGLRenderer, planet: PlanetArchetype, size: number): GroundTextures {
  const set = RECIPES[terrainKind(planet)]
  const scene = new THREE.Scene()
  const camera = new THREE.Camera()
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2))
  quad.frustumCulled = false
  scene.add(quad)
  const before = renderer.getRenderTarget()
  const make = (part: Partial<Recipe>, seed: number): THREE.Texture => {
    const r = { ...BASE, ...part }
    const uniforms: Record<string, THREE.IUniform> = { uSeed: { value: seed }, round_: { value: r.round } }
    for (const [k, v] of Object.entries(r)) if (k !== 'round') uniforms[k] = { value: v }
    const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms, depthTest: false, depthWrite: false })
    const rt = new THREE.WebGLRenderTarget(size, size, {
      depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
      wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 4,
    })
    quad.material = mat
    renderer.setRenderTarget(rt)
    renderer.render(scene, camera)
    mat.dispose()
    return rt.texture
  }
  const out = { soil: make(set.soil, 1000), rock: make(set.rock, 2000), sand: make(set.sand, 3000) }
  renderer.setRenderTarget(before)
  quad.geometry.dispose()
  return out
}
