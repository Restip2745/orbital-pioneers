import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { gunzip } from '../../assets'
import type { Finish, Suit } from './cast'
import { RobotFace } from './robotFace'

/**
 * The prologue's own models: people, robot and rooms at real scale, far finer than the map's.
 * They are separate files beside the page (public/hero), fetched only when a new game's opening
 * starts. If one is missing the sets fall back to the game's ordinary models.
 */
const BASE = './hero/'
/** Paint, metal and cloth: base colour (linear), metalness, roughness, and the relief that belongs to it. */
export const LOOK: Record<string, [number, number, number, number, number, 'paint' | 'tread' | 'weave' | '', number]> = {
  white: [0.56, 0.575, 0.57, 0, 0.44, 'paint', 0.5], grey: [0.2, 0.215, 0.23, 0, 0.5, 'paint', 0.6], dark: [0.035, 0.038, 0.043, 0.1, 0.55, 'paint', 0.6],
  metal: [0.42, 0.43, 0.44, 1, 0.33, 'paint', 0.35], steel: [0.2, 0.21, 0.22, 1, 0.42, 'paint', 0.5], copper: [0.55, 0.27, 0.14, 1, 0.38, 'paint', 0.4],
  rubber: [0.018, 0.018, 0.02, 0, 0.75, 'paint', 0.8], pad: [0.33, 0.315, 0.28, 0, 0.88, 'weave', 0.8], floor: [0.085, 0.09, 0.098, 0.5, 0.46, 'tread', 0.7],
  orange: [0.62, 0.17, 0.035, 0, 0.48, 'paint', 0.5], blue: [0.03, 0.12, 0.34, 0.2, 0.4, 'paint', 0.5], seat: [0.05, 0.054, 0.06, 0, 0.72, 'weave', 0.7], yellow: [0.65, 0.42, 0.04, 0, 0.5, 'paint', 0.5],
  cloth: [0.41, 0.41, 0.395, 0, 0.46, 'weave', 0.7], glove: [0.055, 0.058, 0.066, 0, 0.42, 'weave', 0.8], accent: [0.62, 0.17, 0.035, 0, 0.4, 'weave', 0.5], red: [0.42, 0.03, 0.022, 0, 0.3, 'paint', 0.4],
}

/** Seconds without a single byte before a download counts as stuck. */
const STUCK = 9

/** A few files at a time: phones choke on the lot at once. */
let busy = 0
const queue: (() => void)[] = []
async function turn<T>(job: () => Promise<T>): Promise<T> {
  if (busy >= 3) await new Promise<void>(go => queue.push(go))
  else busy++
  try { return await job() } finally { const next = queue.shift(); if (next) next(); else busy-- }
}

/** Fetch a file, giving up when nothing arrives any more (some in-app browsers never answer), with one more try. */
export async function download(url: string, stuck = STUCK, tries = 2): Promise<ArrayBuffer> {
  const stop = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const wait = <T>(p: Promise<T>): Promise<T> => new Promise((ok, no) => {
    timer = setTimeout(() => { no(new Error(`${url}: no answer`)); stop.abort() }, stuck * 1000)
    p.then(ok, no)
  }).finally(() => clearTimeout(timer)) as Promise<T>
  try {
    const r = await wait(fetch(url, { signal: stop.signal }))
    if (!r.ok) { tries = 1; throw new Error(`${url}: ${r.status}`) }
    if (!r.body) return await wait(r.arrayBuffer())
    const reader = r.body.getReader(), parts: Uint8Array[] = []
    let size = 0
    for (;;) {
      const { done, value } = await wait(reader.read())
      if (done) break
      parts.push(value)
      size += value.length
    }
    const all = new Uint8Array(size)
    let at = 0
    for (const p of parts) { all.set(p, at); at += p.length }
    return all.buffer
  } catch (e) {
    if (tries > 1) return download(url, stuck, tries - 1)
    throw e
  }
}

const glb = (name: string): Promise<THREE.Group> => turn(async () => {
  const data = await gunzip(await download(`${BASE}${name}.glb.gz`))
  return (await new GLTFLoader().parseAsync(data, '')).scene
})
function texture(file: string, o: { srgb?: boolean; tile?: number; channel?: number } = {}): Promise<THREE.Texture> {
  const image = () => new Promise<THREE.Texture>((ok, no) => {
    setTimeout(() => no(new Error(`${file}: no answer`)), STUCK * 2000)
    new THREE.TextureLoader().loadAsync(BASE + file).then(ok, no)
  })
  return turn(image).then(t => {
    t.flipY = false
    if (o.srgb) t.colorSpace = THREE.SRGBColorSpace
    if (o.tile) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.setScalar(o.tile) }
    if (o.channel) t.channel = o.channel
    t.anisotropy = 8
    return t
  })
}

/** A fine weave over the suit's own relief (the baked map is too coarse for threads). */
function weaveShader(m: THREE.MeshStandardMaterial, weave: THREE.Texture): void {
  m.onBeforeCompile = s => {
    s.uniforms.uWeave = { value: weave }
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uWeave;').replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replace(
      'mapN.xy *= normalScale;', 'mapN.xy *= normalScale; mapN.xy += ( texture2D( uWeave, vNormalMapUv * 26.0 ).xy * 2.0 - 1.0 ) * 0.4;'))
  }
  m.customProgramCacheKey = () => 'hero-weave'
}

export interface Tiles { paint: THREE.Texture; tread: THREE.Texture; weave: THREE.Texture; wear: THREE.Texture; /** The same, for roughness maps (read from green). */ wearG: THREE.Texture; decal: THREE.Texture }

export class HeroKit {
  private suit!: THREE.Group
  /** The suit's cloth: colour, relief, occlusion. */
  private cloth = {} as Record<'c' | 'n' | 'ao', THREE.Texture>
  robotModel: THREE.Group | null = null
  deck!: THREE.Group
  bridge: THREE.Group | null = null
  hull: THREE.Group | null = null
  deckLit!: THREE.Texture
  deckDark!: THREE.Texture
  bridgeLit: THREE.Texture | null = null
  bridgeDark: THREE.Texture | null = null
  tiles!: Tiles

  static async load(): Promise<HeroKit | null> {
    const k = new HeroKit()
    try {
      const people = Promise.all([
        ...(['Lit', 'Dark'] as const).map(n => texture(`bridge-${n.toLowerCase()}.webp`).then(t => { k[`bridge${n}`] = t }).catch(() => {})),
        glb('suit').then(g => { k.suit = g }),
        ...(['c', 'n', 'ao'] as const).map(n => texture(`suit_${n}.webp`, { srgb: n === 'c' }).then(t => { k.cloth[n] = t })),
        ...(['robotModel', 'hull', 'bridge'] as const).map(n => glb(n === 'robotModel' ? 'robot' : n).then(g => { k[n] = g }).catch(() => {})),
      ])
      people.catch(() => {}) // reported below, once the room's own files are through
      const [deck, lit, dark, paint, tread, weave, wear, decal] = await Promise.all([
        glb('deck'), texture('deck-lit.webp', { channel: 1 }), texture('deck-dark.webp', { channel: 1 }),
        texture('paint_n.webp', { tile: 2 }), texture('tread_n.webp', { tile: 3.4 }), texture('weave_n.webp', { tile: 4 }), texture('wear.webp', { tile: 0.8 }), texture('decal.webp', { srgb: true }),
      ])
      await people
      Object.assign(k, { deck, deckLit: lit, deckDark: dark, tiles: { paint, tread, weave, wear, wearG: wear, decal } })
      k.dress()
      return k
    } catch (e) {
      console.warn('prologue models failed to load', e)
      return null
    }
  }

  /** Robot, suit and hull share the rooms' paint and metal; their corners are darkened by baked occlusion (vertex colour). */
  private dress(): void {
    for (const g of [this.robotModel, this.hull, this.suit]) g?.traverse(o => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      const n = m.name.split('_').pop()!
      m.castShadow = m.receiveShadow = true
      m.frustumCulled = false
      m.userData.part = n
      if (n === 'suit') {
        const mat = m.material = new THREE.MeshStandardMaterial({ map: this.cloth.c, normalMap: this.cloth.n, aoMap: this.cloth.ao, roughness: 0.86 })
        mat.color.setScalar(0.78)
        mat.aoMapIntensity = 0.8
        weaveShader(mat, this.tiles.weave)
      } else m.material = this.solid(n)
    })
  }

  private solids = new Map<string, THREE.MeshStandardMaterial>()
  private solid(n: string): THREE.MeshStandardMaterial {
    let mat = this.solids.get(n)
    if (mat) return mat
    mat = new THREE.MeshStandardMaterial({ vertexColors: true })
    const L = LOOK[n]
    if (L) {
      mat.color.setRGB(L[0], L[1], L[2])
      // Bare metal mirrors a mostly black sky out there: keep some colour of its own.
      mat.metalness = L[3] * 0.75
      mat.normalMap = L[5] === 'weave' ? this.tiles.weave : this.tiles.paint
      mat.normalScale.setScalar(L[5] === 'weave' ? 0.28 : 0.45)
      mat.roughnessMap = this.tiles.wearG
      mat.roughness = Math.min(1, L[4] * 1.9)
    } else if (n === 'visor') { mat.color.setRGB(0.3, 0.205, 0.1); mat.roughness = 0.06; mat.metalness = 1 } else if (n === 'face') { mat.color.setRGB(0.004, 0.004, 0.005); mat.roughness = 0.08 } else if (n === 'decal') { mat.map = this.tiles.decal; mat.roughness = 0.6 } else if (n === 'scorch') { mat.color.setRGB(0.02, 0.018, 0.016); mat.roughness = 0.95 } else if (n === 'foil') { mat.color.setRGB(0.55, 0.36, 0.12); mat.metalness = 1; mat.roughness = 0.36; mat.normalMap = this.tiles.paint; mat.normalScale.setScalar(2.2) } else {
      mat.color.set(0)
      mat.emissive.set(n === 'lamp' ? 0xffffff : 0x8fd4ff)
      mat.emissiveIntensity = n === 'lamp' ? 0.4 : 1.6
    }
    this.solids.set(n, mat)
    return mat
  }

  /** Same surface, another colour. */
  private tinted(n: string, colour: string): THREE.MeshStandardMaterial {
    const mat = this.solid(n).clone()
    mat.color.set(colour)
    return mat
  }

  /** A crew member in a pressure suit; the pack comes off for sleeping and sitting. */
  person(who: Suit, pack = false): THREE.Object3D {
    const o = cloneSkinned(this.suit), accent = this.tinted('accent', who.accent), shell = this.tinted('white', '#b0b2b0')
    const drop: THREE.Object3D[] = []
    o.traverse(c => {
      const m = c as THREE.Mesh
      if (!m.isMesh) return
      if (m.name.startsWith('pack')) { if (!pack) drop.push(m) }
      if (m.userData.part === 'accent') m.material = accent
      if (m.userData.part === 'white') m.material = shell
    })
    drop.forEach(m => m.removeFromParent())
    return o
  }

  /** The robot in its portrait's paint, with its face on the screen. */
  robot(as: Finish): { model: THREE.Object3D; face: RobotFace } | null {
    if (!this.robotModel) return null
    const model = cloneSkinned(this.robotModel), face = new RobotFace(as.glow, as.emote)
    const paint = as.paint ? this.tinted('white', as.paint) : null
    // Workshop enamel, not toy plastic: a little darker and greyer than the portrait's flat colour.
    paint?.color.lerp(new THREE.Color(0.16, 0.16, 0.16), 0.14).multiplyScalar(0.82)
    model.traverse(c => {
      const m = c as THREE.Mesh
      if (!m.isMesh) return
      if (m.userData.part === 'white' && paint) m.material = paint
      if (m.userData.part === 'face') {
        const mat = this.solid('face').clone()
        mat.vertexColors = false
        mat.emissive.set(0xffffff)
        mat.emissiveMap = face.texture
        mat.emissiveIntensity = 1.5
        m.material = mat
      }
    })
    return { model, face }
  }
}

/** Cut a figure's head, neck and collar off into meshes of their own, to be hidden when the picture is seen through its eyes. */
export function splitHead(o: THREE.Object3D): THREE.Object3D[] {
  const skins: THREE.SkinnedMesh[] = [], heads: THREE.Object3D[] = []
  o.traverse(c => { if ((c as THREE.SkinnedMesh).isSkinnedMesh) skins.push(c as THREE.SkinnedMesh) })
  for (const s of skins) {
    const g = s.geometry, J = g.attributes.skinIndex, W = g.attributes.skinWeight, P = g.attributes.position, I = g.index
    if (!I) continue
    const top = s.skeleton.bones.map(b => /^(Head|Neck|Eye_[LR])$/.test(b.name))
    const above = (i: number) => { let k = 0; for (let j = 1; j < 4; j++) if (W.getComponent(i, j) > W.getComponent(i, k)) k = j; return top[J.getComponent(i, k)] || P.getY(i) > 1.47 }
    const parts: [number[], number[]] = [[], []]
    for (let i = 0; i < I.count; i += 3) { const t = [I.getX(i), I.getX(i + 1), I.getX(i + 2)]; parts[t.some(above) ? 1 : 0].push(...t) }
    if (!parts[1].length) continue
    const cut = (idx: number[]) => { const n = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(g.attributes)) n.setAttribute(k, a); n.setIndex(idx); return n }
    const head = s.clone()
    head.geometry = cut(parts[1])
    s.geometry = cut(parts[0])
    s.parent!.add(head)
    heads.push(head)
  }
  return heads
}

/** Freeze a posed figure into plain meshes, one per material, for copies that never move. */
export function freeze(o: THREE.Object3D): { geometry: THREE.BufferGeometry; material: THREE.Material; part: string }[] {
  o.updateMatrixWorld(true)
  const out: { geometry: THREE.BufferGeometry; material: THREE.Material; part: string }[] = []
  const v = new THREE.Vector3(), n = new THREE.Vector3(), m = new THREE.Matrix4(), sum = new THREE.Matrix4()
  o.traverse(c => {
    const s = c as THREE.SkinnedMesh
    if (!s.isSkinnedMesh) return
    const g = s.geometry, P = g.attributes.position, N = g.attributes.normal, J = g.attributes.skinIndex, W = g.attributes.skinWeight
    const p = new Float32Array(P.count * 3), q = new Float32Array(P.count * 3)
    const mats = s.skeleton.bones.map((b, i) => m.clone().multiplyMatrices(b.matrixWorld, s.skeleton.boneInverses[i]))
    const inf = s.morphTargetInfluences, mt = g.morphAttributes.position
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i)
      if (mt && inf) mt.forEach((a, k) => { if (inf[k]) v.add(n.fromBufferAttribute(a, i).multiplyScalar(inf[k])) })
      n.fromBufferAttribute(N, i)
      sum.elements.fill(0)
      for (let k = 0; k < 4; k++) { const w = W.getComponent(i, k); if (w) { const e = mats[J.getComponent(i, k)].elements; for (let j = 0; j < 16; j++) sum.elements[j] += e[j] * w } }
      v.applyMatrix4(sum).toArray(p, i * 3)
      n.transformDirection(sum).toArray(q, i * 3)
    }
    const r = new THREE.BufferGeometry()
    r.setAttribute('position', new THREE.BufferAttribute(p, 3))
    r.setAttribute('normal', new THREE.BufferAttribute(q, 3))
    for (const k of ['uv', 'color']) if (g.attributes[k]) r.setAttribute(k, g.attributes[k])
    r.setIndex(g.index)
    out.push({ geometry: r, material: s.material as THREE.Material, part: s.userData.part })
  })
  return out
}
