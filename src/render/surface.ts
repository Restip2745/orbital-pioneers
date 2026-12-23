import * as THREE from 'three'

/**
 * Close-up detail for the planet surface, added to its MeshStandardMaterial.
 *
 * The colour and height maps are about 24 km a texel and the mesh about 60 km
 * a facet, so below a few tens of kilometres the ground would be a flat smear.
 * This shader adds what a camera coming down would see, at true scale:
 *   - rolling relief in octaves from 20 km down to about 10 m, lit by the sun
 *     through a bump normal (screen-space derivatives of a height function);
 *   - impact craters at two sizes, with dark floors and bright ejecta rims;
 *   - scattered rocks and pale dust streaks;
 *   - each octave fades in only once it is bigger than a pixel, so nothing
 *     shimmers from orbit;
 *   - aerial perspective: low over the ground, distant terrain fades into
 *     the sky's colour (lit by the sun, dark at night).
 *
 * Noise uses an integer hash, so it holds steady far from the origin (the old
 * sin() hash broke down into streaks at the fine octaves).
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
}

/** Most base-site terrain patches the planet surface cuts holes for. */
export const MAX_SITE_HOLES = 32

export interface SurfaceOptions {
  /** Share these uniforms (haze, sun) with the planet material instead of making new ones. */
  shared?: SurfaceUniforms
  /**
   * A base-site terrain patch (sitePatch.ts): its geometry already carries the
   * relief above ~250 m, so those octaves and the big craters are left out, except
   * toward the rim (attribute aRim 0→1) where it hands over to the planet mesh.
   */
  patch?: boolean
  /** The planet mesh: cut round holes where site patches lie (uHoles: centre xyz, radius w; object space). */
  holes?: { value: THREE.Vector4[] }
}

export function addSurfaceDetail(mat: THREE.MeshStandardMaterial, radiusKm: number, seaMap?: THREE.Texture, opts: SurfaceOptions = {}): SurfaceUniforms {
  const uniforms: SurfaceUniforms & { uSeaMap?: { value: THREE.Texture }; uHoles?: { value: THREE.Vector4[] } } = opts.shared ? { ...opts.shared } : {
    uHazeColor: { value: new THREE.Color(0.8, 0.6, 0.45) },
    uHazeDensity: { value: 0 },
    uSunObj: { value: new THREE.Vector3(1, 0, 0) },
    uFrost: { value: 0 }, uWet: { value: 0 },
  }
  const patch = !!opts.patch
  if (opts.holes) uniforms.uHoles = opts.holes
  const holes = !!opts.holes
  mat.customProgramCacheKey = () => `surface:${patch ? 'patch' : 'planet'}:${holes ? 'holes' : ''}:${seaMap ? 'sea' : ''}`
  const radiusM = radiusKm * 1000
  // Methane-sea worlds: a liquid mask (red channel) makes the seas smooth and glossy, with no rocks or craters.
  const sea = !!seaMap
  if (seaMap) uniforms.uSeaMap = { value: seaMap }
  mat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObjPos;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvObjPos = position;${patch ? '\nvRim = aRim;\nvTint = aTint;' : ''}`)
      .replace('#include <common>', `#include <common>${patch ? '\nattribute float aRim;\nattribute float aTint;\nvarying float vRim;\nvarying float vTint;' : ''}`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vObjPos;
        uniform vec3 uHazeColor;
        uniform float uHazeDensity;
        uniform vec3 uSunObj;
        uniform float uFrost;
        uniform float uWet;
        const float RADIUS_M = ${radiusM.toFixed(1)};
        ${patch ? 'varying float vRim;\nvarying float vTint;' : 'const float vRim = 1.0;\nconst float vTint = 1.0;'}
        ${holes ? `uniform vec4 uHoles[${MAX_SITE_HOLES}];` : ''}
        ${sea ? 'uniform sampler2D uSeaMap;' : ''}
        float gSea;
        float gPuddle = 0.0;

        // pcg3d integer hash: stable for lattice coordinates in the hundreds of thousands.
        vec3 hash3(vec3 p) {
          uvec3 v = uvec3(ivec3(floor(p)) + 1048576);
          v = v * 1664525u + 1013904223u;
          v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
          v ^= v >> 16u;
          v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
          return vec3(v) * (1.0 / 4294967295.0);
        }
        float hash1(vec3 p) { return hash3(p).x; }
        float vnoise(vec3 p) {
          vec3 i = floor(p); vec3 f = p - i; f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(hash1(i), hash1(i + vec3(1,0,0)), f.x), mix(hash1(i + vec3(0,1,0)), hash1(i + vec3(1,1,0)), f.x), f.y),
                     mix(mix(hash1(i + vec3(0,0,1)), hash1(i + vec3(1,0,1)), f.x), mix(hash1(i + vec3(0,1,1)), hash1(i + vec3(1,1,1)), f.x), f.y), f.z);
        }
        // Weight of an octave: 1 while its features span several pixels, 0 once they shrink below one.
        float lod(vec3 q) {
          float w = length(fwidth(q));
          return 1.0 - smoothstep(0.18, 0.55, w);
        }
        // Craters in cells of the given size (metres): height (-1 floor .. +rim) and a rim/floor mask.
        vec2 craters(vec3 pm, float cell, float density) {
          vec3 q = pm / cell;
          vec3 b = floor(q - 0.5);
          float h = 0.0, rim = 0.0;
          for (int i = 0; i < 2; i++) for (int j = 0; j < 2; j++) for (int k = 0; k < 2; k++) {
            vec3 c = b + vec3(float(i), float(j), float(k));
            vec3 r = hash3(c + 17.0);
            if (r.x > density) continue;
            vec3 centre = c + 0.2 + 0.6 * hash3(c + 91.0);
            float rad = 0.07 + 0.3 * r.y * r.y; // many small, few large
            float d = length(q - centre) / rad;
            if (d < 1.0) { h += mix(-1.0, 0.25, d * d * d) * rad / 0.37; rim -= 1.0 - d; }
            else { float e = exp(-(d - 1.0) * 7.0); h += 0.25 * e * rad / 0.37; rim += e; }
          }
          return vec2(h, rim);
        }
        // Boulders in cells of the given size: dome height (in cells) and coverage.
        vec2 boulders(vec3 pm, float cell, float density) {
          vec3 q = pm / cell;
          vec3 b = floor(q - 0.5);
          float h = 0.0, cover = 0.0;
          for (int i = 0; i < 2; i++) for (int j = 0; j < 2; j++) for (int k = 0; k < 2; k++) {
            vec3 c = b + vec3(float(i), float(j), float(k));
            vec3 r = hash3(c + 41.0);
            if (r.x > density) continue;
            vec3 centre = c + 0.25 + 0.5 * hash3(c + 7.0);
            float rad = 0.08 + 0.22 * r.y * r.y;
            float d = length(q - centre) / rad;
            if (d < 1.0) { float dome = sqrt(1.0 - d * d); h = max(h, dome * rad * 0.8); cover = max(cover, smoothstep(1.0, 0.7, d)); }
          }
          return vec2(h, cover);
        }
        float gDetailH;
      `)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        ${holes ? `for (int i = 0; i < ${MAX_SITE_HOLES}; i++) { vec4 hl = uHoles[i]; if (hl.w > 0.0 && distance(vObjPos, hl.xyz) < hl.w) discard; }` : ''}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        diffuseColor.rgb *= vTint;
        gSea = ${sea ? 'texture2D(uSeaMap, vMapUv).r' : '0.0'};
        if (gSea < 0.5) {
          vec3 pm = vObjPos * RADIUS_M;           // metres, planet-fixed
          float h = 0.0, tone = 0.0;
          // Rolling ground: wavelengths 20 km down to ~10 m.
          float amp = 600.0;
          float L = 20000.0;
          for (int o = 0; o < 11; o++) {
            vec3 q = pm / L;
            float w = lod(q);
            // On a site patch the geometry already has the long wavelengths.
            if (L > 250.0) w *= vRim;
            if (w > 0.0) {
              float n = vnoise(q + float(o) * 13.7) - 0.5;
              h += n * amp * w;
              tone += n * w * (o < 5 ? 0.3 : 0.16);
            }
            amp *= 0.42;
            L *= 0.42;
          }
          // Craters: a few kilometre-scale, many small ones.
          vec3 qa = pm / 2600.0, qb = pm / 320.0;
          float wa = lod(qa * 4.0) * vRim, wb = lod(qb * 4.0);
          vec2 ca = wa > 0.0 ? craters(pm, 2600.0, 0.22) : vec2(0.0);
          vec2 cb = wb > 0.0 ? craters(pm, 320.0, 0.2) : vec2(0.0);
          vec3 qc = pm / 18000.0;
          float wc = lod(qc * 4.0) * vRim;
          vec2 cc = wc > 0.0 ? craters(pm, 18000.0, 0.16) : vec2(0.0);
          h += cc.x * 900.0 * wc + ca.x * 180.0 * wa + cb.x * 18.0 * wb;
          // Boulders: ~12 m and ~4 m cells, thicker on small-crater rims; they stand up and catch the light.
          float rimBoost = clamp(cb.y, 0.0, 1.0) * wb;
          vec2 ba = boulders(pm, 12.0, 0.12 + 0.35 * rimBoost);
          vec2 bb = boulders(pm, 4.0, 0.1 + 0.3 * rimBoost);
          float wba = lod(pm / 12.0 * 3.0), wbb = lod(pm / 4.0 * 3.0);
          h += ba.x * 12.0 * wba + bb.x * 4.0 * wbb;
          float rocks = ba.y * wba * 0.3 + bb.y * wbb * 0.25;
          // Pale dust streaks lying in the low ground.
          float dust = smoothstep(0.55, 0.8, vnoise(pm / vec3(1800.0, 600.0, 1800.0) + 3.0)) * lod(pm / 600.0) * 0.18;
          float shade = 1.0 + tone;
          shade *= 1.0 - 0.15 * clamp(-cc.y, 0.0, 1.0) * wc - 0.18 * clamp(-ca.y, 0.0, 1.0) * wa - 0.15 * clamp(-cb.y, 0.0, 1.0) * wb; // darker floors
          shade *= 1.0 + 0.14 * clamp(cc.y, 0.0, 1.0) * wc + 0.16 * clamp(ca.y, 0.0, 1.0) * wa + 0.18 * clamp(cb.y, 0.0, 1.0) * wb;   // bright ejecta
          diffuseColor.rgb *= shade * (1.0 - rocks);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.25 + 0.03, dust);
          // Weather lying on the ground: snow and frost gather in patches first, rain darkens and pools.
          if (uFrost > 0.01 || uWet > 0.01) {
            float lie = 0.6 * vnoise(pm / 90.0) + 0.4 * vnoise(pm / 17.0);
            float cover = smoothstep(0.92 - 1.15 * uFrost, 1.34 - 1.05 * uFrost, lie + 0.12) * (1.0 - 0.55 * rocks);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.80, 0.84, 0.90), cover * (0.45 + 0.45 * uFrost));
            gPuddle = uWet * smoothstep(0.62, 0.40, lie) * lod(pm / 17.0);
            diffuseColor.rgb *= 1.0 - 0.24 * uWet - 0.2 * gPuddle;
          }
          // Height in planet radii (the view-space unit) for the bump below.
          gDetailH = h * 2.0 / RADIUS_M; // exaggerated like the large-scale relief, so it reads from above
        } else {
          // Liquid: a few centimetre-high wavelets at most (light wind, low gravity).
          vec3 pm = vObjPos * RADIUS_M;
          gDetailH = (vnoise(pm / 40.0) - 0.5) * 0.4 * lod(pm / 40.0) * 2.0 / RADIUS_M;
        }`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        // Dusty regolith barely glints: damp the grazing-angle Fresnel sheen that otherwise
        // turns the whole plain silver when you look toward a low sun.
        float gloss = max(gSea, max(gPuddle, uWet * 0.35));
        material.specularColor *= mix(0.35, 1.0, gloss);
        material.specularF90 = mix(0.25, 1.0, gloss);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.12, gSea);
        roughnessFactor = mix(roughnessFactor - 0.25 * uWet, 0.2, gPuddle);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          // perturbNormalArb normalises the screen-space position steps, so give it slope (height per unit length), not height per pixel.
          vec2 stepLen = vec2(length(dFdx(vViewPosition)), length(dFdy(vViewPosition))) + 1e-12;
          vec2 slope = vec2(dFdx(gDetailH), dFdy(gDetailH)) / stepLen;
          normal = perturbNormalArb(-vViewPosition, normal, clamp(slope, -3.0, 3.0), faceDirection);
        }`)
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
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
