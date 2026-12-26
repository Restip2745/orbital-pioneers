import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { gunzipSync } from 'three/examples/jsm/libs/fflate.module.js'
import { isPacked, unpackGlb } from './packedModel'
import { dressMaterial, loadSurfaces } from './surfaces'
import crewUrl from '../models/crew.glb.gz?url'
import landerUrl from '../models/lander.glb.gz?url'
import arkUrl from '../models/ark.glb.gz?url'
import buildingsUrl from '../models/buildings.glb.gz?url'
import orbitalUrl from '../models/orbital.glb.gz?url'
import worldsUrl from '../models/worlds.glb.gz?url'
import oceanUrl from '../models/ocean.glb.gz?url'
import vehiclesUrl from '../models/vehicles.glb.gz?url'

/**
 * Models made in Blender (tools/blender/*.py → src/models/*.glb.gz).
 * Loaded once at start-up; each named root mesh becomes a template that
 * callers clone. If a file fails to load the game carries on: callers get
 * null and fall back to their procedural stand-ins.
 */
const templates = new Map<string, THREE.Object3D>()
/** Animation clips, named `<Model>_<Action>` in Blender (e.g. Astronaut_Walk). */
const clips = new Map<string, THREE.AnimationClip>()

const FILES = [crewUrl, landerUrl, arkUrl, buildingsUrl, orbitalUrl, worldsUrl, oceanUrl, vehiclesUrl]

let loading: Promise<void> | null = null

/** Load every model file; later calls (the next game) share the first one's result. */
export function loadModels(): Promise<void> {
  return (loading ??= loadAll())
}

async function loadAll(): Promise<void> {
  const loader = new GLTFLoader()
  await loadSurfaces()
  await Promise.all(FILES.map(async url => {
    try {
      const raw = await gunzip(await fetchBytes(url))
      const gltf = await loader.parseAsync(isPacked(raw) ? unpackGlb(raw) : raw, '')
      for (const child of gltf.scene.children) {
        prepare(child)
        templates.set(child.name, child)
      }
      for (const clip of gltf.animations) clips.set(clip.name, clip)
    } catch (e) {
      console.warn('model failed to load', url, e)
    }
  }))
}

/**
 * The single-file build inlines each .glb as a base64 data: URL. Some hosts
 * (a sandboxed page with a strict connect-src) refuse to fetch() a data: URL,
 * so decode those here and only fetch real URLs.
 */
export async function fetchBytes(url: string): Promise<ArrayBuffer> {
  if (url.startsWith('data:')) {
    const comma = url.indexOf(',')
    const meta = url.slice(5, comma)
    const body = url.slice(comma + 1)
    if (meta.endsWith(';base64')) {
      const bin = atob(body)
      const bytes = new Uint8Array(bin.length)
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
      return bytes.buffer
    }
    return new TextEncoder().encode(decodeURIComponent(body)).buffer as ArrayBuffer
  }
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${res.status} ${url}`)
  return res.arrayBuffer()
}

/** The files are gzipped; a server may already have unpacked them on the way. */
export async function gunzip(buf: ArrayBuffer): Promise<ArrayBuffer> {
  const head = new Uint8Array(buf, 0, 2)
  if (head[0] !== 0x1f || head[1] !== 0x8b) return buf
  if (typeof DecompressionStream === 'undefined') return gunzipSync(new Uint8Array(buf)).slice().buffer as ArrayBuffer
  return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
}

/**
 * Ready a model from a file for use as a template: surfaces, and positions back
 * to plain numbers. The files keep positions as 16-bit fractions with the size
 * on the node, but callers place models by setting position and scale.
 */
function prepare(root: THREE.Object3D): void {
  root.updateMatrixWorld(true)
  root.traverse(o => {
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) dressMaterial(mat)
    if ((m as THREE.SkinnedMesh).isSkinnedMesh) return // its skeleton undoes the packing
    const src = m.geometry.getAttribute('position')
    const pos = new Float32Array(src.count * 3)
    const v = new THREE.Vector3()
    for (let i = 0; i < src.count; i++) v.fromBufferAttribute(src, i).applyMatrix4(m.matrixWorld).toArray(pos, i * 3)
    m.geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    m.geometry.computeBoundingBox()
    m.geometry.computeBoundingSphere()
  })
  root.traverse(o => {
    if ((o as THREE.Bone).isBone || (o as THREE.SkinnedMesh).isSkinnedMesh) return
    o.position.set(0, 0, 0)
    o.quaternion.identity()
    o.scale.set(1, 1, 1)
  })
}

/** A fresh copy of a named model (geometry and materials are shared), or null. */
export function cloneModel(name: string): THREE.Object3D | null {
  const t = templates.get(name)
  if (!t) return null
  // A rigged model needs its skeleton rebound to the copy's own bones.
  let skinned = false
  t.traverse(c => { if ((c as THREE.SkinnedMesh).isSkinnedMesh) skinned = true })
  const o = skinned ? cloneSkinned(t) : t.clone()
  if (skinned) poseLocally(o)
  o.position.set(0, 0, 0)
  o.rotation.set(0, 0, 0)
  return o
}

/** A model's animation clip (`<model>_<action>` in the files), or null if it has none. */
export function modelClip(model: string, action: string): THREE.AnimationClip | null {
  return clips.get(`${model}_${action}`) ?? null
}

/**
 * Work a figure's skeleton out relative to the figure instead of the world. The
 * graphics card gets bone matrices in single precision, and a person on a planet
 * of radius 1 is a few millionths tall: in world space they would shake apart.
 */
function poseLocally(root: THREE.Object3D): void {
  const inv = new THREE.Matrix4(), b = new THREE.Matrix4()
  let shared: THREE.Skeleton | undefined
  root.traverse(o => {
    const m = o as THREE.SkinnedMesh
    if (!m.isSkinnedMesh) return
    if (!shared) {
      const sk = shared = m.skeleton
      sk.update = () => {
        inv.copy(m.matrixWorld).invert()
        sk.bones.forEach((bone, i) => b.multiplyMatrices(inv, bone.matrixWorld).multiply(sk.boneInverses[i]).toArray(sk.boneMatrices, i * 16))
        if (sk.boneTexture) sk.boneTexture.needsUpdate = true
      }
    }
    m.bindMode = THREE.DetachedBindMode
    m.bind(shared, new THREE.Matrix4())
    // Room for any pose; working it out from the bones would also mix the two frames up.
    m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.5)
    m.boundingBox = new THREE.Box3(new THREE.Vector3(-0.8, 0, -0.8), new THREE.Vector3(0.8, 1.9, 0.8))
  })
}
