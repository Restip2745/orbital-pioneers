import * as THREE from 'three'
import surfaces from '../models/surfaces.json'

/**
 * The look of the Blender models' surfaces: shared tileable textures (made by
 * tools/blender/textures.py) and a soft surrounding light for reflections.
 *
 * Every model material is named after its kind of surface (`metal_paint`,
 * `foil_bare`, …; src/models/surfaces.json), so one small set of textures
 * covers everything from the ark to a crew member's boots.
 */
type Kind = keyof typeof surfaces.kinds

const URLS = import.meta.glob<string>('../models/textures/*.webp', { eager: true, query: '?url', import: 'default' })
const textures = new Map<string, THREE.Texture>()
/** Materials given textures, so the detail can be turned down and up again. */
const dressed = new Map<THREE.MeshStandardMaterial, { normal: THREE.Texture | null; rough: THREE.Texture | null }>()
let detail = true

export async function loadSurfaces(): Promise<void> {
  const loader = new THREE.TextureLoader()
  await Promise.all(Object.entries(URLS).map(async ([path, url]) => {
    const name = path.slice(path.lastIndexOf('/') + 1, -'.webp'.length)
    try {
      const t = await loader.loadAsync(url)
      t.wrapS = t.wrapT = THREE.RepeatWrapping
      // Texture coordinates are stored divided by this, to fit 16 bits.
      t.repeat.setScalar(surfaces.uvScale)
      t.anisotropy = 4
      if (name.endsWith('_c')) t.colorSpace = THREE.SRGBColorSpace
      textures.set(name, t)
    } catch (e) {
      console.warn('surface texture failed to load', name, e)
    }
  }))
}

/** Give a model's material the textures of its kind of surface, and something to reflect. */
export function dressMaterial(m: THREE.Material): void {
  const mat = m as THREE.MeshStandardMaterial
  if (!mat.isMeshStandardMaterial || dressed.has(mat)) return
  const prefix = mat.name.split('_')[0]
  const kind = (prefix in surfaces.kinds ? prefix : 'plain') as Kind
  const look = surfaces.kinds[kind]
  mat.envMap = surroundings()
  mat.envMapIntensity = look.env
  mat.map = textures.get(`${kind}_c`) ?? null
  mat.normalScale.setScalar(look.normal)
  const maps = { normal: textures.get(`${kind}_n`) ?? null, rough: textures.get(`${kind}_r`) ?? null }
  dressed.set(mat, maps)
  mat.normalMap = detail ? maps.normal : null
  mat.roughnessMap = detail ? maps.rough : null
}

/**
 * A new material of one kind of surface, for shapes made in code (the prologue's rooms).
 * One texture repeat covers 1/uvScale of the texture coordinates, as in the model files.
 */
export function surfaceMaterial(kind: Kind, p: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial(p)
  m.name = `${kind}_code`
  dressMaterial(m)
  return m
}
export const SURFACE_UV = 1 / surfaces.uvScale

/** Surface relief on or off (off for the low graphics setting). */
export function setSurfaceDetail(on: boolean): void {
  if (on === detail) return
  detail = on
  for (const [mat, maps] of dressed) {
    mat.normalMap = on ? maps.normal : null
    mat.roughnessMap = on ? maps.rough : null
    mat.needsUpdate = true
  }
}

let env: THREE.DataTexture | undefined

/**
 * What the metal reflects: a dim, almost even surround with a few broad bright
 * patches. It is a plain picture rather than a prefiltered target, so any
 * renderer can use it (three prefilters it once for each). It has no real "up":
 * models stand all round the planet.
 */
function surroundings(): THREE.DataTexture {
  if (env) return env
  const W = 128, H = 64
  const data = new Uint16Array(W * H * 4)
  const patches: [number, number, number, number, [number, number, number]][] = [
    // direction (x, y, z), tightness, colour
    [0.6, 0.7, 0.4, 9, [1.5, 1.42, 1.3]],
    [-0.8, 0.2, -0.5, 6, [0.5, 0.6, 0.78]],
    [0.1, -0.8, 0.6, 5, [0.42, 0.32, 0.25]],
    [0.3, 0.1, -0.95, 14, [0.8, 0.78, 0.74]],
  ]
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const th = ((y + 0.5) / H) * Math.PI - Math.PI / 2, ph = ((x + 0.5) / W) * Math.PI * 2
    const d = [Math.cos(th) * Math.cos(ph), Math.sin(th), Math.cos(th) * Math.sin(ph)]
    const c = [0.17, 0.18, 0.2]
    for (const [px, py, pz, k, col] of patches) {
      const w = Math.exp(k * ((d[0] * px + d[1] * py + d[2] * pz) / Math.hypot(px, py, pz) - 1))
      for (let i = 0; i < 3; i++) c[i] += col[i] * w
    }
    const o = (y * W + x) * 4
    for (let i = 0; i < 3; i++) data[o + i] = THREE.DataUtils.toHalfFloat(c[i])
    data[o + 3] = THREE.DataUtils.toHalfFloat(1)
  }
  env = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.HalfFloatType)
  env.mapping = THREE.EquirectangularReflectionMapping
  env.magFilter = env.minFilter = THREE.LinearFilter
  env.wrapS = THREE.RepeatWrapping
  env.needsUpdate = true
  return env
}
