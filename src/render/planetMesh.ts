import * as THREE from 'three'
import type { Terrain } from '../sim/terrain'
import { dirFromLatLon } from '../sim/geo'

/** Vertical exaggeration so 18 km of relief reads from orbit. */
export const RELIEF_EXAGGERATION = 8

export const HEIGHT_W = 1024
export const HEIGHT_H = 512

/**
 * Sample the terrain height on an equirectangular grid once. The same grid
 * feeds the mesh displacement, the colour map and the bump map. Done in
 * slices so the loading screen can update; `sliceMs` makes them short enough
 * to run behind an animation (the prologue prepares the game while it plays).
 */
export async function sampleHeights(terrain: Terrain, onProgress?: (f: number) => void, W = HEIGHT_W, H = HEIGHT_H, sliceMs = 60): Promise<Float32Array> {
  const rest = pacer(sliceMs)
  const out = new Float32Array((W + 1) * (H + 1))
  for (let j = 0; j <= H; j++) {
    const lat = Math.PI / 2 - (j / H) * Math.PI
    for (let i = 0; i <= W; i++) {
      const lon = (i / W) * Math.PI * 2
      const [x, y, z] = dirFromLatLon(lat, lon)
      out[j * (W + 1) + i] = terrain.elevationKm(x, y, z)
    }
    if (await rest()) onProgress?.(j / H)
  }
  return out
}

/** Lets the page draw whenever `sliceMs` of work has gone by; true when it did. */
export function pacer(sliceMs: number): () => Promise<boolean> {
  let from = performance.now(), slice = sliceMs
  return async () => {
    const now = performance.now()
    if (now - from < slice) return false
    // A short slice means something is animating: leave it most of the frame.
    await new Promise(r => setTimeout(r, sliceMs < 20 ? 12 : 0))
    from = performance.now()
    // On a slow machine each pause costs a whole long frame: work longer in between, or it never ends.
    slice = Math.max(sliceMs, Math.min(60, (from - now) * 0.4))
    return true
  }
}

/** Bilinear lookup in the height grid by lat/lon (radians). */
export function heightAt(grid: Float32Array, lat: number, lon: number): number {
  const W = HEIGHT_W, H = HEIGHT_H
  let u = (lon / (Math.PI * 2)) * W
  u = ((u % W) + W) % W
  const v = Math.min(H - 1e-6, Math.max(0, ((Math.PI / 2 - lat) / Math.PI) * H))
  const i = Math.floor(u), j = Math.floor(v)
  const fu = u - i, fv = v - j
  const at = (a: number, b: number) => grid[b * (W + 1) + a]
  return (at(i, j) * (1 - fu) + at(i + 1, j) * fu) * (1 - fv) + (at(i, j + 1) * (1 - fu) + at(i + 1, j + 1) * fu) * fv
}

/** Radius (planet radii) of the displaced surface for an elevation in km. */
export function surfaceRadius(elevKm: number, radiusKm: number): number {
  return 1 + (elevKm / radiusKm) * RELIEF_EXAGGERATION
}

export function buildPlanetGeometry(grid: Float32Array, radiusKm: number, segW = 384, segH = 192): THREE.SphereGeometry {
  const geo = new THREE.SphereGeometry(1, segW, segH)
  const pos = geo.attributes.position as THREE.BufferAttribute
  const uv = geo.attributes.uv as THREE.BufferAttribute
  for (let k = 0; k < pos.count; k++) {
    const u = uv.getX(k), v = uv.getY(k)
    const lon = u * Math.PI * 2
    const lat = (v - 0.5) * Math.PI
    const r = surfaceRadius(rowMean(grid, lat, lon, segW, segH), radiusKm)
    pos.setXYZ(k, pos.getX(k) * r, pos.getY(k) * r, pos.getZ(k) * r)
  }
  geo.computeVertexNormals()
  // The sphere's first and last columns are the same points, and so is each whole pole row: one normal each, or the light breaks there.
  const nor = geo.attributes.normal as THREE.BufferAttribute
  const sum = new THREE.Vector3(), n = new THREE.Vector3()
  const share = (idx: number[]) => {
    sum.set(0, 0, 0)
    for (const k of idx) sum.add(n.fromBufferAttribute(nor, k))
    sum.normalize()
    for (const k of idx) nor.setXYZ(k, sum.x, sum.y, sum.z)
  }
  const row = segW + 1
  for (let j = 1; j < segH; j++) share([j * row, j * row + segW])
  for (const j of [0, segH]) share(Array.from({ length: row }, (_, i) => j * row + i))
  return geo
}

/**
 * Height for a mesh vertex. Toward the poles the mesh's columns crowd together
 * while its rows stay as far apart as ever: anything smaller than a row, sampled
 * so, is drawn out into spokes round the pole. So average along the row over
 * as much ground as lies between two rows.
 */
function rowMean(grid: Float32Array, lat: number, lon: number, segW: number, segH: number): number {
  const squeeze = Math.cos(lat) * segH * 2 / segW
  if (squeeze > 0.8) return heightAt(grid, lat, lon)
  // Half the averaging window, radians of longitude (a triangular window: its foot is a whole row away).
  const half = Math.min(Math.PI, Math.PI / segH / Math.max(1e-6, Math.cos(lat)))
  const n = Math.min(HEIGHT_W / 2, Math.ceil(half / (Math.PI * 2 / HEIGHT_W)))
  let sum = 0, weight = 0
  for (let i = -n; i <= n; i++) {
    // Round the pole itself every direction counts the same.
    const w = half >= Math.PI ? 1 : 1 - Math.abs(i) / (n + 1)
    sum += w * heightAt(grid, lat, lon + (i / n) * half)
    weight += w
  }
  return sum / weight
}

/**
 * The drawn planet surface under any direction: the exact face of the mesh
 * (not the smooth height field, which can lie hundreds of metres off it), and
 * the smooth normal the shader sees there.
 */
export class MeshGround {
  private readonly pos: THREE.BufferAttribute
  private readonly nor: THREE.BufferAttribute
  private readonly w: number
  private readonly h: number

  constructor(geo: THREE.SphereGeometry) {
    this.pos = geo.attributes.position as THREE.BufferAttribute
    this.nor = geo.attributes.normal as THREE.BufferAttribute
    this.w = geo.parameters.widthSegments
    this.h = geo.parameters.heightSegments
  }

  /** Radius of the surface along unit direction (x, y, z); the normal goes into `n` if given. */
  at(x: number, y: number, z: number, n?: THREE.Vector3): number {
    const { w, h } = this
    // three.js SphereGeometry: x = -cos(φ)·sin(θ), z = sin(φ)·sin(θ).
    let phi = Math.atan2(z, -x)
    if (phi < 0) phi += Math.PI * 2
    const i0 = Math.min(w - 1, Math.floor(phi / (Math.PI * 2) * w))
    const j0 = Math.min(h - 1, Math.floor(Math.acos(Math.max(-1, Math.min(1, y))) / Math.PI * h))
    let best = -Infinity, br = 1
    // The mesh's edges are chords, so near one the face can be the next row's.
    for (const dj of [0, -1, 1]) {
      const j = j0 + dj
      if (j < 0 || j >= h) continue
      const a = j * (w + 1) + i0 + 1, b = a - 1, c = b + w + 1, d = c + 1
      for (const [p, q, r] of [[a, b, d], [b, c, d]]) {
        const s = this.hit(p, q, r, x, y, z)
        if (s && s.min > best) {
          best = s.min
          br = s.t
          if (n) {
            n.set(0, 0, 0)
            const wts = [s.u, s.v, s.w], idx = [p, q, r]
            for (let k = 0; k < 3; k++) n.set(n.x + this.nor.getX(idx[k]) * wts[k], n.y + this.nor.getY(idx[k]) * wts[k], n.z + this.nor.getZ(idx[k]) * wts[k])
            n.normalize()
          }
        }
      }
      if (best >= -1e-9) break
    }
    return br
  }

  /** Where the ray from the centre along (x, y, z) meets a face: distance and barycentric weights. */
  private hit(p: number, q: number, r: number, x: number, y: number, z: number): { t: number; u: number; v: number; w: number; min: number } | null {
    const P = this.pos
    const ax = P.getX(p), ay = P.getY(p), az = P.getZ(p)
    const bx = P.getX(q), by = P.getY(q), bz = P.getZ(q)
    const cx = P.getX(r), cy = P.getY(r), cz = P.getZ(r)
    // d·t = u·a + v·b + w·c, solved with triple products.
    const u = x * (by * cz - bz * cy) + y * (bz * cx - bx * cz) + z * (bx * cy - by * cx)
    const v = x * (cy * az - cz * ay) + y * (cz * ax - cx * az) + z * (cx * ay - cy * ax)
    const w = x * (ay * bz - az * by) + y * (az * bx - ax * bz) + z * (ax * by - ay * bx)
    const sum = u + v + w
    if (Math.abs(sum) < 1e-18) return null
    const det = ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)
    return { t: det / sum, u: u / sum, v: v / sum, w: w / sum, min: Math.min(u, v, w) / sum }
  }
}

function hex(c: string): [number, number, number] {
  const n = parseInt(c.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

/** The polar maps reach this far from the axis (planet radii: 59° latitude), and take over from the main map between these two. */
export const CAP_REACH = 0.515
export const CAP_BLEND: [number, number] = [0.38, 0.46]
/** Texels across each polar map: 0.23° each at the pole, against the main map's 0.35°. */
export const CAP_PX = 256

export interface PlanetTextures {
  color: THREE.CanvasTexture
  bump: THREE.CanvasTexture
  sea?: THREE.CanvasTexture
  /** Both poles seen from above. The main map's texels are needles there, and filtering smears them into spokes. */
  caps?: THREE.DataTexture
}

/** Colour and bump textures from the height grid; `capPx` adds the polar maps. */
export async function buildPlanetTextures(terrain: Terrain, grid: Float32Array, W = HEIGHT_W, H = HEIGHT_H, sliceMs = 60, capPx = 0): Promise<PlanetTextures> {
  const rest = pacer(sliceMs)
  const pal = terrain.planet.palette
  const low = hex(pal.low), mid = hex(pal.mid), high = hex(pal.high), ice = hex(pal.ice)
  const stain = hex(pal.stain ?? pal.low)
  const relief = terrain.planet.terrain.reliefKm * 0.5
  const cc = document.createElement('canvas')
  cc.width = W
  cc.height = H
  const bc = document.createElement('canvas')
  bc.width = W
  bc.height = H
  const cx = cc.getContext('2d')!, bx = bc.getContext('2d')!
  const cimg = cx.createImageData(W, H), bimg = bx.createImageData(W, H)
  // Methane-sea worlds: liquid mask (smooth, glossy, no rocks) for the surface shader.
  const methane = terrain.methaneSea
  const seaPal = hex(pal.sea ?? '#100c09')
  const seaKm = terrain.seaLevelKm
  let sc: HTMLCanvasElement | undefined, sx: CanvasRenderingContext2D | undefined, simg: ImageData | undefined
  if (methane || terrain.ocean) {
    sc = document.createElement('canvas')
    sc.width = W
    sc.height = H
    sx = sc.getContext('2d')!
    simg = sx.createImageData(W, H)
  }
  let hmin = Infinity, hmax = -Infinity
  for (const h of grid) { if (h < hmin) hmin = h; if (h > hmax) hmax = h }
  /** The map's colour at a point: `slope` 0–1 from the fall over one texel of the map; `wet` 1 where liquid lies. */
  const paint = (lat: number, x: number, y: number, z: number, h: number, slope: number): { c: [number, number, number]; wet: boolean } => {
    let wet = false
    if (terrain.ocean && !terrain.isCap(lat, x, y, z)) {
      // Open sea: deep blue, greener in patches where dissolved iron wells up, lighter over the shallowest banks.
      const tone = terrain.albedo(x, y, z)
      const depth = terrain.deep!.depthKm(x, y, z)
      const cold = Math.min(1, Math.max(0, (Math.abs(lat) * 57.3 - 35) / 40))
      const sea = mix(mix(low, high, Math.max(0, Math.min(1, (tone - 0.8) * 1.6))), mid, cold * 0.6)
      return { c: mix(sea, [sea[0] * 1.5 + 14, sea[1] * 1.45 + 22, sea[2] * 1.3 + 20], 0.7 * Math.max(0, 1 - depth / 0.9)), wet: true }
    }
    const t = Math.max(-1, Math.min(1, h / relief))
    let c: [number, number, number]
    if (t < 0) c = mix(low, mid, t + 1)
    else c = mix(mid, high, t)
    // Slope darkening: steep ground is darker rock.
    c = mix(c, [c[0] * 0.55, c[1] * 0.5, c[2] * 0.48], terrain.iceShell ? slope * 0.4 : terrain.lunar ? 0 : slope)
    // Albedo variation from a fine noise field.
    const var1 = terrain.iceShell ? 0.93 + 0.4 * (terrain.albedo(x, y, z) - 0.95) : terrain.albedo(x, y, z)
    c = [c[0] * var1, c[1] * var1, c[2] * var1]
    if (methane) {
      const depth = terrain.seaDepth(x, y, z)
      if (depth > 0 && h <= seaKm + 1e-6) {
        // Liquid: near-black, faintly lighter over the shallows near the coast.
        const shallow = Math.max(0, 1 - depth / 0.12)
        c = mix(seaPal, [seaPal[0] * 2.6 + 18, seaPal[1] * 2.4 + 12, seaPal[2] * 2 + 6], shallow * 0.55)
        wet = true
      } else {
        // Dark organic dunes in long east–west streaks; bare ice uplands bright.
        const d = terrain.dunesAt(x, y, z)
        const streak = 0.55 + 0.45 * Math.sin(lat * 900 + 6 * terrain.albedo(x * 3, y * 3, z * 3))
        c = mix(c, stain, Math.min(0.85, d * (0.65 + 0.35 * streak)))
        // Wet lowlands along the coasts and river mouths: darker mud.
        const coast = Math.max(0, 1 - (h - seaKm) / 0.35)
        c = mix(c, [c[0] * 0.55, c[1] * 0.52, c[2] * 0.5], coast * 0.6)
      }
    } else if (terrain.iceShell) {
      // Reddish-brown salts stain the cracks and their margins; chaos terrain is darker, mottled, salt-rich.
      const line = terrain.lineae(x, y, z)
      const halo = terrain.lineae(x, y, z, 0.15)
      const chaos = terrain.chaosAt(x, y, z)
      c = mix(c, stain, Math.min(0.7, halo * 0.22 + chaos * 0.5))
      c = mix(c, [stain[0] * 0.6, stain[1] * 0.55, stain[2] * 0.55], line * 0.75)
      // Fresh frost on the coldest, thickest ice: brighter and bluer.
      const fresh = Math.max(0, terrain.shellNorm(x, y, z) - 0.6) * 1.2
      c = mix(c, [225, 238, 250], fresh * (1 - halo))
    } else if (terrain.tidal) {
      // Day side: dark, sun-scorched rock with pale salt-crusted flats in the hollows.
      // Night side: ice sheets, rough and bluish at the edge, smooth and bright further in.
      const sun = terrain.sunAt(x, y, z)
      const scorch = Math.max(0, Math.min(1, sun * 1.4))
      c = mix(c, [c[0] * 0.78, c[1] * 0.62, c[2] * 0.55], scorch * 0.6)
      if (t < -0.2 && sun > 0.15) c = mix(c, [222, 196, 168], Math.min(0.45, (-t - 0.2) * 1.2) * scorch)
      const gl = terrain.glacierAt(x, y, z)
      if (gl > 0) {
        // Flow lines and crevasse fields: brighter, smoother ice further from the edge.
        const crev = 0.82 + 0.3 * (terrain.albedo(x * 3, y * 3, z * 3) - 0.95)
        const sheet: [number, number, number] = mix([120, 140, 165], ice, Math.min(1, -sun * 2))
        c = mix(c, [sheet[0] * crev, sheet[1] * crev, sheet[2] * crev], Math.min(1, gl * 1.15))
      } else if (sun < 0.1 && h < 0) c = mix(c, ice, 0.2 * Math.min(1, -h / relief + 0.2))
    } else if (terrain.lunar) {
      // Dark basalt plains, a shade bluer than the highlands (titanium); fresh rock on steep walls is paler.
      c = mix(c, [c[0] * 0.95, c[1] * 0.98, c[2] * 1.04], terrain.mareAt(x, y, z))
      c = mix(c, [c[0] * 1.12, c[1] * 1.11, c[2] * 1.09], slope * 0.5)
    } else if (terrain.isCap(lat, x, y, z)) {
      const edge = Math.min(1, (Math.abs(lat) * 57.3 - terrain.planet.terrain.polarCapLat + 6) / 6)
      c = mix(c, ice, 0.55 + 0.45 * Math.max(0, edge))
    } else if (Math.abs(lat) * 57.3 > terrain.planet.terrain.polarCapLat - 12 && h < 0) {
      // Seasonal frost in polar lowlands.
      c = mix(c, ice, 0.25)
    }
    return { c, wet }
  }
  for (let j = 0; j < H; j++) {
    await rest()
    const lat = Math.PI / 2 - ((j + 0.5) / H) * Math.PI
    for (let i = 0; i < W; i++) {
      const h = grid[j * (W + 1) + i]
      const lon = ((i + 0.5) / W) * Math.PI * 2
      const hE = grid[j * (W + 1) + Math.min(W, i + 1)]
      const hS = grid[Math.min(H, j + 1) * (W + 1) + i]
      const [x, y, z] = dirFromLatLon(lat, lon)
      const { c, wet } = paint(lat, x, y, z, h, Math.min(1, (Math.abs(hE - h) + Math.abs(hS - h)) * 0.9))
      if (simg) { simg.data[(j * W + i) * 4] = wet ? 255 : 0; simg.data[(j * W + i) * 4 + 3] = 255 }
      const p = (j * W + i) * 4
      cimg.data[p] = clamp255(c[0]); cimg.data[p + 1] = clamp255(c[1]); cimg.data[p + 2] = clamp255(c[2]); cimg.data[p + 3] = 255
      const b = clamp255(((h - hmin) / Math.max(1e-6, hmax - hmin)) * 255)
      bimg.data[p] = b; bimg.data[p + 1] = b; bimg.data[p + 2] = b; bimg.data[p + 3] = 255
    }
  }
  cx.putImageData(cimg, 0, 0)
  bx.putImageData(bimg, 0, 0)
  const color = new THREE.CanvasTexture(cc)
  color.colorSpace = THREE.SRGBColorSpace
  const bump = new THREE.CanvasTexture(bc)
  // Longitude runs round: without this the map's two ends show as a line from pole to pole.
  for (const t of [color, bump]) { t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8 }
  let sea: THREE.CanvasTexture | undefined
  if (sx && simg && sc) {
    sx.putImageData(simg, 0, 0)
    sea = new THREE.CanvasTexture(sc)
    sea.wrapS = THREE.RepeatWrapping
  }
  if (!capPx) return { color, bump, sea }

  // The two poles from straight above, side by side (north first): colour, and height in alpha.
  const N = capPx, data = new Uint8Array(N * 2 * N * 4)
  const hs = new Float32Array((N + 1) * (N + 1))
  const step = 2 * CAP_REACH / N
  // Slope as the map measures it: the fall over one of its texels.
  const perTexel = 0.9 * (Math.PI / H) / step
  for (const side of [1, -1]) {
    const dir = (i: number, j: number): [number, number, number] => {
      const x = (i + 0.5) * step - CAP_REACH, z = (j + 0.5) * step - CAP_REACH
      const y = side * Math.sqrt(Math.max(0, 1 - x * x - z * z)), l = Math.hypot(x, y, z)
      return [x / l, y / l, z / l]
    }
    for (let j = 0; j <= N; j++) {
      await rest()
      for (let i = 0; i <= N; i++) hs[j * (N + 1) + i] = terrain.elevationKm(...dir(i, j))
    }
    for (let j = 0; j < N; j++) {
      await rest()
      for (let i = 0; i < N; i++) {
        const [x, y, z] = dir(i, j)
        const k = j * (N + 1) + i, h = hs[k]
        const { c } = paint(Math.asin(y), x, y, z, h, Math.min(1, (Math.abs(hs[k + 1] - h) + Math.abs(hs[k + N + 1] - h)) * perTexel))
        data.set([clamp255(c[0]), clamp255(c[1]), clamp255(c[2]), clamp255(((h - hmin) / (hmax - hmin)) * 255)], (j * N * 2 + i + (side > 0 ? 0 : N)) * 4)
      }
    }
  }
  const caps = new THREE.DataTexture(data, N * 2, N)
  caps.colorSpace = THREE.SRGBColorSpace
  caps.magFilter = THREE.LinearFilter
  caps.minFilter = THREE.LinearMipmapLinearFilter
  caps.generateMipmaps = true
  caps.anisotropy = 8
  caps.needsUpdate = true
  return { color, bump, sea, caps }
}

function mix(a: [number, number, number], b: [number, number, number], t: number): [number, number, number] {
  t = Math.max(0, Math.min(1, t))
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
}

function clamp255(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v
}


// ── Atmosphere (Fresnel limb glow, brighter on the day side) ─────────────────

/** Radius of the glowing shell of air, in planet radii. */
const ATMOSPHERE_TOP = 1.045

const atmoVert = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vWorldPos;
  void main() {
    vNormal = normalize(mat3(modelMatrix) * normal);
    vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const atmoFrag = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uSunDir;
  uniform float uIntensity;
  uniform float uTop;
  varying vec3 vNormal;
  varying vec3 vWorldPos;
  void main() {
    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    float rim = 1.0 - abs(dot(vNormal, viewDir));
    float day = smoothstep(-0.35, 0.5, dot(vNormal, uSunDir));
    float glow = pow(max(rim, 0.0), 3.5);
    // Past the planet's edge the air thins with height: brightest along the ground, nothing at the top of the shell.
    float pass = length(cross(cameraPosition, viewDir));
    if (pass > 1.0) glow = 0.85 * pow(clamp((uTop - pass) / (uTop - 1.0), 0.0, 1.0), 2.0);
    float alpha = glow * uIntensity * (0.15 + 0.85 * day);
    gl_FragColor = vec4(uColor, alpha);
  }
`

export function buildAtmosphere(color: [number, number, number], pressureKPa: number): THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial> {
  const mat = new THREE.ShaderMaterial({
    vertexShader: atmoVert,
    fragmentShader: atmoFrag,
    uniforms: {
      uColor: { value: new THREE.Color(...color) },
      uSunDir: { value: new THREE.Vector3(1, 0, 0) },
      uIntensity: { value: atmosphereIntensity(pressureKPa) },
      uTop: { value: ATMOSPHERE_TOP },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })
  return new THREE.Mesh(new THREE.SphereGeometry(ATMOSPHERE_TOP, 96, 48), mat)
}

/** Thin air glows faintly; a terraformed sky glows more. */
export function atmosphereIntensity(pressureKPa: number): number {
  return Math.min(1.4, 0.35 + 0.18 * Math.log1p(pressureKPa))
}

// ── Overlay: fog of war, map modes, selection ────────────────────────────────

export const OVERLAY_W = 1440
export const OVERLAY_H = 720

export function buildOverlay(geo: THREE.BufferGeometry): { mesh: THREE.Mesh; canvas: HTMLCanvasElement; texture: THREE.CanvasTexture } {
  const canvas = document.createElement('canvas')
  canvas.width = OVERLAY_W
  canvas.height = OVERLAY_H
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  const mat = new THREE.MeshBasicMaterial({
    map: texture, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  })
  const mesh = new THREE.Mesh(geo, mat)
  mesh.scale.setScalar(1.0015)
  mesh.renderOrder = 2
  return { mesh, canvas, texture }
}
