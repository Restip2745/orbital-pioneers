import { BEND_GLSL, TALL_WAVES, WAVE_M, waveUniforms, type WaveUniforms } from './sea'
import * as THREE from 'three'
import type { PlanetArchetype } from '../data/types'
import { terrainKind } from '../sim/localTerrain'
import type { GroundTextures } from './groundTextures'
import { CAP_BLEND, CAP_REACH } from './planetMesh'

/**
 * The planet's ground, added to its MeshStandardMaterial.
 *
 * The colour and height maps are about 24 km a texel and the mesh about 60 km
 * a facet. Everything finer comes from here, at true scale, and differs by world:
 *   - landforms in octaves from 160 km down to ~60 m (stretched along the wind
 *     where wind made them), craters where craters survive, ridged cracks on ice;
 *   - below that, the ground itself: soil, bedrock and drift sand
 *     (groundTextures.ts), each laid out at three sizes. Rock shows on slopes,
 *     sand gathers in hollows;
 *   - each part fades in only once it is bigger than a pixel, so nothing
 *     shimmers from orbit;
 *   - aerial perspective: low over the ground, distant terrain fades into
 *     the sky's colour (lit by the sun, dark at night).
 *
 * Precision: a position on the planet in 32-bit floats is only good to ~30 cm,
 * and slopes taken from it by screen derivatives turn to dark speckle close up.
 * So positions here are metres from an anchor near the camera, the lattice cell
 * of the anchor is worked out in 64 bits on the CPU (setAnchor), and every slope
 * is computed directly instead of from neighbouring pixels.
 */
export interface SurfaceUniforms {
  uHazeColor: { value: THREE.Color }
  /** 1 / metres: how fast the haze thickens with distance. 0 from orbit. */
  uHazeDensity: { value: number }
  /** Sun direction in the planet's own frame (the mesh's object space). */
  uSunObj: { value: THREE.Vector3 }
  /** Weather on the ground in view: frost or snow lying, and rain-wet, 0–1. */
  uFrost: { value: number }
  uWet: { value: number }
  /** The anchor (planet frame, planet radii), its cell in each lattice, and the ground axes there. */
  uAnchor: { value: THREE.Vector3 }
  uCell: { value: THREE.Vector3[] }
  uFrac: { value: THREE.Vector3[] }
  uEast: { value: THREE.Vector3 }
  uNorth: { value: THREE.Vector3 }
  /** Ice worlds: the anchor's place across each family of cracks (cell, fraction). */
  uCrack: { value: THREE.Vector2[] }
  uSoil: { value: THREE.Texture | null }
  uRock: { value: THREE.Texture | null }
  uSand: { value: THREE.Texture | null }
  /** Ocean worlds: the moving sea (sea.ts). */
  waves?: WaveUniforms
}

/** Most base-site terrain patches the planet surface cuts holes for. */
export const MAX_SITE_HOLES = 32

export interface SurfaceOptions {
  /** Share these uniforms (haze, sun, anchor, textures) with the planet material instead of making new ones. */
  shared?: SurfaceUniforms
  /**
   * A site's ground (sitePatch.ts), whose origin this is: its geometry carries the large
   * relief itself (attribute aGeo) and its vertices are relative to this point.
   */
  patch?: THREE.Vector3
  /** The planet mesh: cut round holes where site patches lie (uHoles: centre xyz, radius w; object space). */
  holes?: { value: THREE.Vector4[] }
  /** The disc of moving water round a site (sea.ts), whose centre this is: vertices are relative to it. */
  sea?: THREE.Vector3
  /** The poles' own maps (planetMesh.ts), used there instead of the main one. */
  caps?: THREE.Texture
}

type Kind = ReturnType<typeof terrainKind>

/** Wavelengths of the landform octaves, metres. */
const OCTAVES = [160000, 67000, 28000, 11700, 4900, 2050, 860, 360, 150, 62]
/** Crater lattices (cell size, metres). */
const CRATERS = [90000, 18000, 2600, 420]
/** Ice cracks: spacing of each family (metres) and its direction. */
const CRACKS: [number, [number, number, number]][] = [
  [420000, [0.62, 0.55, -0.56]], [330000, [-0.71, 0.45, 0.54]],
  [70000, [0.2, 0.76, 0.62]], [52000, [0.93, -0.3, 0.2]],
  [11000, [-0.4, 0.85, -0.35]], [8200, [0.67, 0.2, 0.71]],
  [1700, [0.55, -0.74, 0.38]], [1300, [-0.15, 0.6, 0.79]],
].map(([l, d]) => [l, new THREE.Vector3(...(d as [number, number, number])).normalize().toArray()] as [number, [number, number, number]])

interface Look {
  /** Slope of the landform octaves (rise over run), large to small. */
  rough: [number, number]
  /** How much light and dark the octaves carry. */
  tone: number
  /** Share of crater cells filled, per lattice. */
  craters: [number, number, number, number]
  /** Octaves stretched east–west by this much (dunes, wind-cut ridges). */
  stretch: number
  /** Colour of each ground, as a multiple of the map's colour there. */
  soil: [number, number, number]
  rock: [number, number, number]
  sand: [number, number, number]
  /** A second soil tint that comes and goes over tens of km and again over hundreds of metres. */
  patchy: [number, number, number]
  /** Slope (tangent) at which bedrock takes over, and how much of the flat land is drift sand. */
  rockAt: number
  sandShare: number
  /** Contrast of the layered bands on scarps. */
  strata: number
}

const LOOKS: Record<Kind, Look> = {
  rocky: {
    rough: [0.05, 0.10], tone: 0.55, craters: [0.14, 0.15, 0.17, 0.16], stretch: 1,
    soil: [1.12, 1.03, 0.98], rock: [0.78, 0.66, 0.62], sand: [1.42, 1.3, 1.16], patchy: [0.66, 0.6, 0.64],
    rockAt: 0.34, sandShare: 0.42, strata: 0.5,
  },
  superEarth: {
    rough: [0.05, 0.13], tone: 0.6, craters: [0, 0, 0, 0], stretch: 1,
    soil: [1.3, 1.2, 1.02], rock: [1.18, 1.2, 1.26], sand: [1.62, 1.52, 1.34], patchy: [0.86, 0.72, 0.52],
    rockAt: 0.36, sandShare: 0.34, strata: 0.22,
  },
  iceShell: {
    rough: [0.03, 0.09], tone: 0.3, craters: [0.03, 0.04, 0.05, 0.04], stretch: 1,
    soil: [1.02, 1.05, 1.1], rock: [0.8, 0.95, 1.12], sand: [1.22, 1.22, 1.22], patchy: [0.86, 0.82, 0.78],
    rockAt: 0.3, sandShare: 0.4, strata: 0,
  },
  methaneSea: {
    rough: [0.04, 0.07], tone: 0.55, craters: [0.03, 0, 0, 0], stretch: 3.5,
    soil: [2.1, 1.96, 1.74], rock: [2.7, 2.55, 2.3], sand: [1.2, 1.05, 0.88], patchy: [1.5, 1.3, 1.05],
    rockAt: 0.42, sandShare: 0.55, strata: 0,
  },
  tidalLock: {
    rough: [0.06, 0.13], tone: 0.6, craters: [0.08, 0.08, 0.06, 0.05], stretch: 2.6,
    soil: [1.3, 1.24, 1.2], rock: [0.95, 0.88, 0.9], sand: [1.85, 1.75, 1.66], patchy: [0.82, 0.76, 0.8],
    rockAt: 0.36, sandShare: 0.36, strata: 0.35,
  },
  // Grey dust over everything, craters at every size and nothing else; bare rock only on the steepest walls.
  lunar: {
    rough: [0.05, 0.08], tone: 0.45, craters: [0.3, 0.34, 0.36, 0.34], stretch: 1,
    soil: [1.04, 1.03, 1.02], rock: [1.18, 1.17, 1.16], sand: [1.1, 1.09, 1.07], patchy: [0.84, 0.83, 0.84],
    rockAt: 0.5, sandShare: 0.4, strata: 0,
  },
  // Water everywhere (the sea shading takes over); this is for the ice at the poles.
  ocean: {
    rough: [0.02, 0.04], tone: 0.3, craters: [0, 0, 0, 0], stretch: 1,
    soil: [1, 1, 1], rock: [1, 1, 1], sand: [1.05, 1.05, 1.05], patchy: [0.9, 0.93, 0.96],
    rockAt: 0.9, sandShare: 0.3, strata: 0,
  },
}

function blankUniforms(): SurfaceUniforms {
  const n = OCTAVES.length + CRATERS.length
  return {
    uHazeColor: { value: new THREE.Color(0.8, 0.6, 0.45) },
    uHazeDensity: { value: 0 },
    uSunObj: { value: new THREE.Vector3(1, 0, 0) },
    uFrost: { value: 0 }, uWet: { value: 0 },
    uAnchor: { value: new THREE.Vector3() },
    uCell: { value: Array.from({ length: n }, () => new THREE.Vector3()) },
    uFrac: { value: Array.from({ length: n }, () => new THREE.Vector3()) },
    uEast: { value: new THREE.Vector3(1, 0, 0) },
    uNorth: { value: new THREE.Vector3(0, 0, 1) },
    uCrack: { value: CRACKS.map(() => new THREE.Vector2()) },
    uSoil: { value: null }, uRock: { value: null }, uSand: { value: null },
  }
}

/** Measure the ground from this point (planet frame, planet radii) from now on. Move it only when the view has gone far. */
export function setAnchor(u: SurfaceUniforms, p: THREE.Vector3, planet: PlanetArchetype): void {
  const R = planet.radiusKm * 1000
  // The shader subtracts this from 32-bit vertex positions: round it the same way first.
  const a = u.uAnchor.value.set(Math.fround(p.x), Math.fround(p.y), Math.fround(p.z))
  const st = LOOKS[terrainKind(planet)].stretch
  const lattices = [...OCTAVES.map(L => [L * st, L, L * st]), ...CRATERS.map(L => [L, L, L])]
  lattices.forEach((L, i) => {
    const q = [a.x * R / L[0], a.y * R / L[1], a.z * R / L[2]]
    u.uCell.value[i].set(Math.floor(q[0]), Math.floor(q[1]), Math.floor(q[2]))
    u.uFrac.value[i].set(q[0] - Math.floor(q[0]), q[1] - Math.floor(q[1]), q[2] - Math.floor(q[2]))
  })
  CRACKS.forEach(([L, d], i) => {
    const q = (a.x * d[0] + a.y * d[1] + a.z * d[2]) * R / L
    u.uCrack.value[i].set(Math.floor(q), q - Math.floor(q))
  })
  const up = a.clone().normalize()
  const east = new THREE.Vector3(0, 1, 0).cross(up)
  if (east.lengthSq() < 1e-8) east.set(1, 0, 0)
  u.uEast.value.copy(east.normalize())
  u.uNorth.value.copy(up).cross(east).normalize()
}

const f = (v: number) => v.toFixed(4)
const v3 = (c: readonly number[]) => `vec3(${c.map(f).join(', ')})`

const WAVES = `uniform vec4 uWaveA[${WAVE_M.length}];
        uniform vec2 uWaveB[${WAVE_M.length}];
        uniform vec2 uSeaState;
        ${BEND_GLSL}
        // Phase of wave i at a place (metres from the anchor).
        float phaseAt(int i, vec3 at) {
          vec4 w = uWaveA[i];
          return w.w * dot(w.xyz, at) + uWaveB[i].y + bendOf(w.w * dot(uWaveA[(i + 4) % ${WAVE_M.length}].xyz, at), float(i));
        }`

const NOISE = /* glsl */ `
        // pcg3d integer hash: stable for lattice coordinates in the hundreds of thousands.
        vec3 hash3(vec3 p) {
          uvec3 v = uvec3(ivec3(p) + 1048576);
          v = v * 1664525u + 1013904223u;
          v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
          v ^= v >> 16u;
          v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
          return vec3(v) * (1.0 / 4294967295.0);
        }
        // Gradient noise (about −0.5…0.5) and its slope per cell. c: whole cell, f: place in it.
        vec4 noised(vec3 c, vec3 f) {
          vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
          vec3 du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
          vec3 ga = hash3(c) * 2.0 - 1.0, gb = hash3(c + vec3(1,0,0)) * 2.0 - 1.0;
          vec3 gc = hash3(c + vec3(0,1,0)) * 2.0 - 1.0, gd = hash3(c + vec3(1,1,0)) * 2.0 - 1.0;
          vec3 ge = hash3(c + vec3(0,0,1)) * 2.0 - 1.0, gf = hash3(c + vec3(1,0,1)) * 2.0 - 1.0;
          vec3 gg = hash3(c + vec3(0,1,1)) * 2.0 - 1.0, gh = hash3(c + vec3(1,1,1)) * 2.0 - 1.0;
          float va = dot(ga, f), vb = dot(gb, f - vec3(1,0,0)), vc = dot(gc, f - vec3(0,1,0)), vd = dot(gd, f - vec3(1,1,0));
          float ve = dot(ge, f - vec3(0,0,1)), vf = dot(gf, f - vec3(1,0,1)), vg = dot(gg, f - vec3(0,1,1)), vh = dot(gh, f - vec3(1,1,1));
          float k1 = vb - va, k2 = vc - va, k3 = ve - va, k4 = va - vb - vc + vd, k5 = va - vc - ve + vg, k6 = va - vb - ve + vf, k7 = -va + vb + vc - vd + ve - vf - vg + vh;
          float v = va + u.x * k1 + u.y * k2 + u.z * k3 + u.x * u.y * k4 + u.y * u.z * k5 + u.z * u.x * k6 + u.x * u.y * u.z * k7;
          vec3 g = ga + u.x * (gb - ga) + u.y * (gc - ga) + u.z * (ge - ga) + u.x * u.y * (ga - gb - gc + gd) + u.y * u.z * (ga - gc - ge + gg)
            + u.z * u.x * (ga - gb - ge + gf) + u.x * u.y * u.z * (-ga + gb + gc - gd + ge - gf - gg + gh)
            + du * vec3(k1 + u.y * k4 + u.z * k6 + u.y * u.z * k7, k2 + u.z * k5 + u.x * k4 + u.z * u.x * k7, k3 + u.x * k6 + u.y * k5 + u.x * u.y * k7);
          return vec4(v, g) * 0.85;
        }
        // One landform octave at a place (metres from the anchor): value, and gradient per metre times its wavelength.
        vec4 octave(vec3 at, int o, float L) {
          vec3 s = STRETCH;
          vec3 q = at / (L * s) + uFrac[o], b = floor(q);
          vec4 n = noised(b + uCell[o], q - b);
          n.yzw /= s;
          return n;
        }
`

/** Octaves a site's ground works out per vertex: its grid is far finer than they are. */
const VERTEX_OCTAVES = 6

export function addSurfaceDetail(mat: THREE.MeshStandardMaterial, planet: PlanetArchetype, textures: GroundTextures | null, seaMap?: THREE.Texture, opts: SurfaceOptions = {}): SurfaceUniforms {
  const kind = terrainKind(planet)
  const look = LOOKS[kind]
  const uniforms: SurfaceUniforms & { uSeaMap?: { value: THREE.Texture }; uHoles?: { value: THREE.Vector4[] }; uOrigin?: { value: THREE.Vector3 }; uCaps?: { value: THREE.Texture } } = opts.shared ? { ...opts.shared } : blankUniforms()
  if (textures) {
    uniforms.uSoil.value = textures.soil
    uniforms.uRock.value = textures.rock
    uniforms.uSand.value = textures.sand
  }
  const patch = !!opts.patch
  const disc = !!opts.sea, ocean = kind === 'ocean'
  if (ocean) uniforms.waves ??= waveUniforms()
  if (opts.patch ?? opts.sea) uniforms.uOrigin = { value: (opts.patch ?? opts.sea)! }
  if (opts.holes) uniforms.uHoles = opts.holes
  const holes = !!opts.holes
  const caps = !!opts.caps
  if (opts.caps) uniforms.uCaps = { value: opts.caps }
  // Methane-sea worlds: a liquid mask (red channel) makes the seas smooth and glossy, with no rocks or craters.
  const sea = !!seaMap
  if (seaMap) uniforms.uSeaMap = { value: seaMap }
  mat.customProgramCacheKey = () => `surface:${kind}:${planet.radiusKm}:${patch ? 'patch' : disc ? 'disc' : 'planet'}:${holes ? 'holes' : ''}:${sea ? 'sea' : ''}:${caps ? 'caps' : ''}`
  const NO = OCTAVES.length, NC = CRATERS.length, ice = kind === 'iceShell'
  const latticeUniforms = `uniform vec3 uCell[${NO + NC}];
        uniform vec3 uFrac[${NO + NC}];
        const vec3 STRETCH = vec3(${f(look.stretch)}, 1.0, ${f(look.stretch)});`
  const slopeOf = (o: number) => look.rough[0] + (look.rough[1] - look.rough[0]) * o / (NO - 1)
  // The slope an octave adds, unless the geometry already carries it.
  const carried = (L: number, geo: string) => `(1.0 - smoothstep(0.5 * ${geo}, ${geo}, ${f(L)}))`
  const vertexOctaves = `
        { vec4 n; vGrad = vec3(0.0);
        ${OCTAVES.slice(0, VERTEX_OCTAVES).map((L, o) => `n = octave(vRel, ${o}, ${f(L)}); ${o < 3 ? 'vNa' : 'vNb'}[${o % 3}] = n.x; vGrad += n.yzw * ${f(slopeOf(o))} * ${carried(L, 'aGeo.w')};`).join('\n        ')} }`
  mat.onBeforeCompile = shader => {
    const { waves, ...plain } = uniforms
    Object.assign(shader.uniforms, plain, waves)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        varying vec3 vObjPos;
        varying vec3 vRel;
        uniform vec3 uAnchor;
        ${latticeUniforms}
        ${patch ? 'uniform vec3 uOrigin;\nattribute float aTint;\nattribute vec4 aGeo;\nvarying float vTint;\nvarying vec4 vGeo;\nvarying vec3 vNa;\nvarying vec3 vNb;\nvarying vec3 vGrad;' : ''}
        ${disc ? `uniform vec3 uOrigin;\nattribute vec2 aSea;\n${WAVES}` : ''}
        ${patch ? NOISE : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        ${patch
    ? 'vObjPos = position + uOrigin;\nvRel = (position + (uOrigin - uAnchor)) * RADIUS_M;\nvTint = aTint;\nvGeo = aGeo;' + vertexOctaves
    : disc ? `vObjPos = position + uOrigin;
        vRel = (position + (uOrigin - uAnchor)) * RADIUS_M;
        {
          vec3 up = normalize(uOrigin), move = vec3(0.0);
          for (int i = 0; i < ${TALL_WAVES}; i++) {
            float th = phaseAt(i, vRel);
            // A wave the grid is too coarse for is left out here; it still shades the water.
            float a = uWaveB[i].x * aSea.y * smoothstep(2.5, 5.0, 6.2832 / (uWaveA[i].w * aSea.x));
            move += up * a * cos(th) - uWaveA[i].xyz * a * 0.8 * sin(th);
          }
          transformed += move / RADIUS_M;
        }`
    : 'vObjPos = position;\nvRel = (position - uAnchor) * RADIUS_M;'}`)
      .replace('void main() {', `const float RADIUS_M = ${(planet.radiusKm * 1000).toFixed(1)};\nvoid main() {`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vObjPos;
        varying vec3 vRel;               // metres from the anchor, planet axes
        uniform vec3 uHazeColor;
        uniform float uHazeDensity;
        uniform vec3 uSunObj;
        uniform float uFrost;
        uniform float uWet;
        ${latticeUniforms}
        uniform vec3 uEast;
        uniform vec3 uNorth;
        uniform sampler2D uSoil;
        uniform sampler2D uRock;
        uniform sampler2D uSand;
        uniform mat3 normalMatrix;
        const float RADIUS_M = ${(planet.radiusKm * 1000).toFixed(1)};
        ${patch ? 'varying float vTint;\nvarying vec4 vGeo;\nvarying vec3 vNa;\nvarying vec3 vNb;\nvarying vec3 vGrad;' : 'const float vTint = 1.0;\nconst vec4 vGeo = vec4(0.0, 0.0, 0.0, 1e6);'}
        ${holes ? `uniform vec4 uHoles[${MAX_SITE_HOLES}];` : ''}
        ${sea ? 'uniform sampler2D uSeaMap;' : ''}
        ${ocean ? `${WAVES}\nfloat gFoam = 0.0;\nfloat gChop = 0.0;` : ''}
        ${ice ? `uniform vec2 uCrack[${CRACKS.length}];` : ''}
        ${caps ? `uniform sampler2D uCaps;
        // Place on the polar maps (north on the left half), and how far they have taken over from the main map.
        vec3 capAt(vec3 p) {
          vec3 n = normalize(p);
          vec2 q = clamp(n.xz * ${f(0.5 / CAP_REACH)} + 0.5, 0.0, 1.0);
          return vec3((q.x + (n.y > 0.0 ? 0.0 : 1.0)) * 0.5, q.y, 1.0 - smoothstep(${f(CAP_BLEND[0])}, ${f(CAP_BLEND[1])}, length(n.xz)));
        }
        vec2 capSlope(vec3 at, float scale) {
          vec2 dx = dFdx(at.xy), dy = dFdy(at.xy);
          float h = texture2D(uCaps, at.xy).a;
          return vec2(texture2D(uCaps, at.xy + dx).a - h, texture2D(uCaps, at.xy + dy).a - h) * scale;
        }` : ''}
        float gSea;
        float gPuddle = 0.0;
        float gPx;                       // metres a pixel
        vec3 gGrad = vec3(0.0);          // slope of the ground, planet axes

        ${NOISE}
        // Craters in one lattice: gradient, and how bright (fresh rims and rays) or dark (floors) in w.
        // "warp" bends their outlines so no two are perfect circles.
        vec4 craters(int i, float L, float density, float warp) {
          vec3 q = vRel / L + uFrac[i];
          vec3 b = floor(q - 0.5);
          vec4 acc = vec4(0.0);
          for (int k = 0; k < 8; k++) {
            vec3 c = b + vec3(float(k & 1), float((k >> 1) & 1), float((k >> 2) & 1));
            vec3 r = hash3(c + uCell[i] + 17.0);
            if (r.x > density) continue;
            vec3 dv = q - (c + 0.3 + 0.4 * hash3(c + uCell[i] + 91.0));
            float rad = 0.05 + 0.27 * r.y * r.y; // many small, few large
            float d = length(dv) / rad * (1.0 + warp * 0.55);
            if (d > 2.6) continue;
            // Worn craters are shallow and rimless, fresh ones sharp and bright.
            float fresh = 0.12 + 0.88 * r.z * r.z;
            float w = 0.10 + 0.22 * (1.0 - fresh);
            // Bowl with a flat floor, a crest at d = 1, an apron falling away outside.
            float in1 = smoothstep(0.35, 1.0 - 0.3 * w, d) * (1.0 - smoothstep(1.0 - w, 1.0 + 0.4 * w, d));
            float out1 = smoothstep(1.0 - 0.2 * w, 1.0 + w, d) * exp(-(d - 1.0) * 3.2);
            acc.xyz += dv / max(1e-4, length(dv)) * (0.95 * in1 - 0.42 * out1) * fresh;
            acc.w += fresh * fresh * exp(-abs(d - 1.0) * 4.0) * 0.9 - (1.0 - smoothstep(0.5, 0.95, d)) * 0.35 * fresh;
          }
          return acc;
        }
        ${ice ? `
        // Long straight cracks of one family: a groove between two ridges, stained along the big ones.
        void cracks(int i, float L, vec3 dir, float bend, float along, inout float stain) {
          float q = dot(vRel, dir) / L + uCrack[i].y + bend, b = floor(q);
          for (int k = -1; k <= 1; k++) {
            vec3 r = hash3(vec3(b + float(k) + uCrack[i].x, float(i) * 7.0, 5.0));
            if (r.x > 0.72) continue;
            float w = L * (0.006 + 0.012 * r.z * r.z);     // half the gap between the crests, metres
            float vis = 1.0 - smoothstep(w * 0.5, w * 2.0, gPx);
            float d = (q - (b + float(k)) - 0.2 - 0.6 * r.y) * L;
            float keep = smoothstep(-0.16, 0.05, along + r.y * 0.3 - 0.1);
            float t = (abs(d) - w) / (0.55 * w), g = d / (0.5 * w);
            gGrad += dir * keep * vis * (1.0 - smoothstep(18.0 * vGeo.w, 45.0 * vGeo.w, L)) * (-t * exp(-t * t) * sign(d) * 0.75 + g * exp(-g * g) * 0.6);
            stain += keep * exp(-abs(d) / (w * 3.0)) * (i < 4 ? 0.5 : 0.22) * (1.0 - smoothstep(w * 3.0, w * 12.0, gPx));
          }
        }` : ''}
        // The three grounds at one size: slope in the ground plane, shade, shelter.
        // k: how much of each shows at this size (a stone texture laid out ten times too large is no stone field).
        vec4 look3(vec2 uv, vec2 gx, vec2 gy, vec3 w, vec3 k) {
          const vec4 none = vec4(0.5, 0.5, 0.5, 1.0);
          vec4 s = vec4(0.0);
          if (w.x > 0.01) s += (textureGrad(uSoil, uv, gx, gy) - none) * w.x * k.x;
          if (w.y > 0.01) s += (textureGrad(uRock, uv, gx, gy) - none) * w.y * k.y;
          if (w.z > 0.01) s += (textureGrad(uSand, uv, gx, gy) - none) * w.z * k.z;
          return vec4(s.xy * 4.0, s.zw);
        }
      `)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        ${holes ? `for (int i = 0; i < ${MAX_SITE_HOLES}; i++) { vec4 hl = uHoles[i]; if (hl.w > 0.0 && distance(vObjPos, hl.xyz) < hl.w) discard; }` : ''}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        ${caps ? 'vec3 cap = capAt(vObjPos); diffuseColor.rgb = mix(diffuseColor.rgb, diffuse * texture2D(uCaps, cap.xy).rgb, cap.z);' : ''}
        diffuseColor.rgb *= vTint;
        gSea = ${disc ? '1.0' : sea ? 'texture2D(uSeaMap, vMapUv).r' : '0.0'};
        vec3 rdx = dFdx(vRel), rdy = dFdy(vRel);
        gPx = max(length(rdx), length(rdy));
        if (gSea < 0.5) {
          vec4 n[${NO}];
          float tone = 0.0;
          ${patch ? 'gGrad = vGrad * (1.0 - smoothstep(400.0, 1500.0, gPx));' : ''}
          ${OCTAVES.map((L, o) => {
    const w = `1.0 - smoothstep(${f(0.18 * L)}, ${f(0.5 * L)}, gPx)`
    const tone = `tone += n[${o}].x * ${f(look.tone * (o < 3 ? 0.3 : o < 6 ? 0.34 : 0.26))};`
    if (patch && o < VERTEX_OCTAVES) return `n[${o}] = vec4(${o < 3 ? 'vNa' : 'vNb'}[${o % 3}] * (${w}), 0.0, 0.0, 0.0); ${tone}`
    return `{ float w = ${w}; n[${o}] = vec4(0.0);
            if (w > 0.0) { n[${o}] = octave(vRel, ${o}, ${f(L)}) * w;
              gGrad += n[${o}].yzw * ${f(slopeOf(o))} * ${carried(L, 'vGeo.w')};
              ${tone} } }`
  }).join('\n          ')}
          float bright = 0.0;
          ${CRATERS.map((L, i) => look.craters[i] <= 0 ? '' : `{ float w = (1.0 - smoothstep(${f(0.03 * L)}, ${f(0.12 * L)}, gPx)) * (1.0 - smoothstep(0.25 * vGeo.w, 0.6 * vGeo.w, ${f(L)}));
            if (w > 0.0) { vec4 c = craters(${NO + i}, ${f(L)}, ${f(look.craters[i])}, n[${[1, 3, 5, 7][i]}].x + 0.6 * n[${[2, 4, 6, 8][i]}].x) * w; gGrad += c.xyz * ${f([0.5, 0.55, 0.6, 0.6][i])}; bright += c.w; } }`).join('\n          ')}
          float stain = 0.0;
          ${ice ? CRACKS.map(([L, d], i) => `if (gPx < ${f(L * 0.2)}) cracks(${i}, ${f(L)}, ${v3(d)}, n[${[0, 0, 1, 2, 3, 3, 5, 5][i]}].x * ${f([0.05, 0.05, 0.16, 0.12, 0.2, 0.2, 0.24, 0.24][i])}, n[${[0, 1, 2, 1, 3, 4, 6, 5][i]}].x, stain);`).join('\n          ') : ''}
          // Steepness from the geometry and from what was just added to it.
          vec3 upO = normalize(vObjPos);
          float steep = length(vec2(vGeo.x, length(gGrad - upO * dot(gGrad, upO))));
          float low = vGeo.y;                                     // hollows gather sand, crests are swept bare
          float mid = n[5].x + 0.8 * n[7].x + 0.6 * n[8].x + 0.5 * n[9].x;
          // What lies here: x soil, y rock, z sand.
          vec3 mix3;
          mix3.y = smoothstep(${f(look.rockAt * 0.72)}, ${f(look.rockAt * 1.25)}, steep + 0.22 * mid - 0.10 * low);
          // Seen from afar the edges between them blur, so the far ground doesn't break into flakes.
          float blur = smoothstep(4.0, 120.0, gPx) * 0.4;
          mix3.z = smoothstep(-blur, 0.22 + blur, mid * 0.8 + 0.9 * low - ${f(0.5 - look.sandShare)} * 0.9 + 0.25 * n[3].x) * (1.0 - smoothstep(0.18, 0.4, steep)) * (1.0 - mix3.y);
          mix3.x = max(0.0, 1.0 - mix3.y - mix3.z);
          // Seen close: the ground textures at three sizes, turned against each other so the tiles never line up.
          vec4 g3 = vec4(0.0, 0.0, 0.5, 1.0);
          if (gPx < 60.0) {
            vec2 p2 = vec2(dot(vRel, uEast), dot(vRel, uNorth));
            vec2 px = vec2(dot(rdx, uEast), dot(rdx, uNorth)), py = vec2(dot(rdy, uEast), dot(rdy, uNorth));
            vec2 slope = vec2(0.0); float shade = 0.0, open = 1.0;
            ${([[19, 0.35, [0.85, 0.85, 0.85]], [137, 1.3, [0.55, 0.75, 0.6]], [1010, 2.5, [0.14, 0.6, 0.22]]] as [number, number, number[]][]).map(([T, a, k], i) => {
    const c = Math.cos(a) / T, s = Math.sin(a) / T, C = Math.cos(a), S = Math.sin(a)
    return `{ float w = 1.0 - smoothstep(${f(T * 0.02)}, ${f(T * 0.075)}, gPx); if (w > 0.0) {
              mat2 m = mat2(${c.toFixed(8)}, ${(-s).toFixed(8)}, ${s.toFixed(8)}, ${c.toFixed(8)});
              vec4 t = look3(m * p2 + ${f(0.37 * i)}, m * px, m * py, mix3, ${v3(k)}) * w;
              slope += vec2(${f(C)} * t.x - ${f(S)} * t.y, ${f(S)} * t.x + ${f(C)} * t.y); shade += t.z; open *= 1.0 + t.w; } }`
  }).join('\n            ')}
            gGrad += uEast * slope.x + uNorth * slope.y;
            g3 = vec4(slope, shade, open);
          }
          // Colour: each ground tints the map's own colour; a second soil comes and goes.
          vec3 soilC = mix(${v3(look.soil)}, ${v3(look.patchy)}, smoothstep(-0.16, 0.34, n[0].x * 0.7 + n[1].x * 0.25 + n[4].x * 0.6 + n[6].x * 0.5));
          vec3 rockC = ${v3(look.rock)};
          ${look.strata > 0 ? `{
            // Beds of harder and softer rock, level across the whole country.
            float z = vGeo.z / 17.0 + n[6].x * 1.2, zi = floor(z), zf = z - zi;
            float bed = mix(hash3(vec3(zi, 3.0, 9.0)).x, hash3(vec3(zi + 1.0, 3.0, 9.0)).x, smoothstep(0.7, 1.0, zf));
            float vis = (1.0 - smoothstep(4.0, 14.0, gPx)) * step(0.001, abs(vGeo.z));
            rockC *= 1.0 + ${f(look.strata)} * (bed - 0.45) * vis;
          }` : ''}
          vec3 groundC = soilC * mix3.x + rockC * mix3.y + ${v3(look.sand)} * mix3.z;
          ${ice || kind === 'methaneSea' || kind === 'lunar' ? '' : 'groundC = mix(groundC, vec3(1.02), smoothstep(0.24, 0.46, diffuseColor.b)); // caps and glaciers keep their own white'}
          diffuseColor.rgb *= groundC;
          diffuseColor.rgb *= max(0.25, 1.0 + tone + 0.30 * bright) * (1.0 + 1.5 * g3.z) * mix(1.0, g3.w, 0.75);
          diffuseColor.rgb *= 1.0 - 0.22 * max(0.0, low);            // less of the sky reaches a hollow
          ${ice ? 'diffuseColor.rgb *= mix(vec3(1.0), vec3(0.62, 0.42, 0.32), min(0.8, stain));' : ''}
          // Weather lying on the ground: snow and frost gather in patches first, rain darkens and pools.
          if (uFrost > 0.01 || uWet > 0.01) {
            float lie = 0.5 + 0.9 * (n[8].x + 0.7 * n[9].x) + 0.8 * g3.z;
            float cover = smoothstep(0.92 - 1.15 * uFrost, 1.34 - 1.05 * uFrost, lie + 0.12) * (1.0 - 0.55 * mix3.y);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.80, 0.84, 0.90), cover * (0.45 + 0.45 * uFrost));
            gPuddle = uWet * smoothstep(0.62, 0.40, lie) * (1.0 - mix3.y) * (1.0 - smoothstep(3.0, 9.0, gPx));
            diffuseColor.rgb *= 1.0 - 0.24 * uWet - 0.2 * gPuddle;
            gGrad *= 1.0 - 0.85 * gPuddle;
          }
        } else {
          ${ocean ? `
          // The sea: slopes of every wave wide enough on screen to see; the rest only roughen the water.
          float h = 0.0;
          for (int i = 0; i < ${WAVE_M.length}; i++) {
            float k = uWaveA[i].w, see = 1.0 - smoothstep(0.12, 0.4, gPx * k / 6.2832), ka = k * uWaveB[i].x;
            gChop += ka * ka * 0.5 * (1.0 - see);
            if (see <= 0.0) continue;
            float th = phaseAt(i, vRel);
            gGrad -= uWaveA[i].xyz * ka * sin(th) * see;
            h += uWaveB[i].x * cos(th) * see * step(float(i), ${f(TALL_WAVES - 0.5)});
          }
          float crest = h / max(0.4, uSeaState.x * 0.5);
          diffuseColor.rgb += vec3(0.004, 0.030, 0.034) * smoothstep(-0.4, 1.2, crest) * (1.0 - smoothstep(12.0, 60.0, gPx)) * min(1.0, uSeaState.x * 0.25);
          // Crests break into white water, and streaks of it trail down the wind.
          if (uSeaState.y > 0.0) {
            vec3 wind = uWaveA[1].xyz, across = cross(normalize(vObjPos), wind);
            vec3 q = vec3(dot(vRel, wind) / 13.0, dot(vRel, across) / 5.5, 0.5), q2 = q * 4.3 + 7.0;
            float n1 = noised(floor(q), fract(q)).x, n2 = noised(floor(q2), fract(q2)).x;
            float torn = n1 + 0.7 * n2 * (1.0 - smoothstep(1.0, 6.0, gPx));
            float fine = 1.0 - smoothstep(6.0, 25.0, gPx);
            float cap = smoothstep(1.35 - 0.6 * uSeaState.y, 2.0 - 0.6 * uSeaState.y, crest + 1.6 * torn);
            float streak = smoothstep(0.16, 0.5, torn) * 0.35 * uSeaState.y;
            gFoam = clamp(mix(0.05 * uSeaState.y, max(cap, streak) * min(1.0, 0.25 + 2.0 * uSeaState.y), fine), 0.0, 0.9);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.68, 0.71), gFoam);
          }` : `
          // Liquid. On a methane sea a few centimetre-high wavelets at most (light wind, low gravity).
          vec4 a = octave(vRel, ${NO - 1}, ${f(OCTAVES[NO - 1])}), b = octave(vRel, ${NO - 2}, ${f(OCTAVES[NO - 2])});
          gGrad = (a.yzw + b.yzw) * 0.012 * (1.0 - smoothstep(10.0, 30.0, gPx));`}
        }`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        // Dusty regolith barely glints: damp the grazing-angle Fresnel sheen that otherwise
        // turns the whole plain silver when you look toward a low sun.
        float gloss = max(gSea, max(gPuddle, uWet * 0.35));
        material.specularColor *= mix(0.35, 1.0, gloss);
        material.specularF90 = mix(0.25, 1.0, gloss);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, ${ocean ? 'mix(min(0.45, sqrt(0.0144 + 0.6 * gChop)), 0.9, gFoam)' : '0.12'}, gSea);
        roughnessFactor = mix(roughnessFactor - 0.25 * uWet, 0.3, gPuddle);`)
      .replace('#include <normal_fragment_maps>', `
        // The 8-bit height map only serves the view from high up; close to, its steps would show.
        float mapBump = smoothstep(60.0, 500.0, gPx);
        ${caps ? 'vec2 fall = mix(dHdxy_fwd(), capSlope(cap, bumpScale), cap.z);' : 'vec2 fall = dHdxy_fwd();'}
        if (mapBump > 0.0) normal = perturbNormalArb(-vViewPosition, normal, fall * mapBump, faceDirection);
        {
          vec3 nO = normalize(vObjPos);
          vec3 g = gGrad - nO * dot(gGrad, nO);
          g *= min(1.0, 1.6 / max(1e-4, length(g)));
          normal = normalize(normal - normalMatrix * g);
        }`)
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
        ${ocean ? `if (gSea > 0.5) {
          // The sky mirrored in the water, more of it the flatter one looks: this is what shows the shape of the waves.
          float se = dot(normalize(vObjPos), uSunObj), nv = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
          vec3 sky = uHazeColor * (0.45 + 0.65 * smoothstep(-0.05, 0.6, se)) * smoothstep(-0.18, 0.12, se);
          float F = 0.02 + 0.98 * pow(1.0 - max(nv, 1.4 * sqrt(gChop)), 5.0);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, sky, min(0.75, F) * (1.0 - gFoam) * (1.0 - smoothstep(8.0e4, 2.5e5, length(vViewPosition) * RADIUS_M)));
        }` : ''}
        if (uHazeDensity > 0.0) {
          float dist = length(vViewPosition) * RADIUS_M;
          float haze = 1.0 - exp(-dist * uHazeDensity);
          // Same horizon colour and brightness as the sky dome (sky.ts), so far ground melts into the sky.
          float se = dot(normalize(vObjPos), uSunObj);
          vec3 hc = uHazeColor * (0.45 + 0.65 * smoothstep(-0.05, 0.6, se)) * smoothstep(-0.18, 0.12, se);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, hc, haze);
        }`)
  }
  return uniforms
}
