import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import crewUrl from '../models/crew.glb?url'
import landerUrl from '../models/lander.glb?url'
import arkUrl from '../models/ark.glb?url'
import buildingsUrl from '../models/buildings.glb?url'
import orbitalUrl from '../models/orbital.glb?url'
import worldsUrl from '../models/worlds.glb?url'

/**
 * Models made in Blender (tools/blender/*.py → src/models/*.glb).
 * Loaded once at start-up; each named root mesh becomes a template that
 * callers clone. If a file fails to load the game carries on: callers get
 * null and fall back to their procedural stand-ins.
 */
const templates = new Map<string, THREE.Object3D>()
/** Animation clips, named `<Model>_<Action>` in Blender (e.g. Astronaut_Walk). */
const clips = new Map<string, THREE.AnimationClip>()

const FILES = [crewUrl, landerUrl, arkUrl, buildingsUrl, orbitalUrl, worldsUrl]

export async function loadModels(): Promise<void> {
  const loader = new GLTFLoader()
  await Promise.all(FILES.map(async url => {
    try {
      const gltf = await loader.parseAsync(await fetchBytes(url), '')
      for (const child of gltf.scene.children) templates.set(child.name, child)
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
async function fetchBytes(url: string): Promise<ArrayBuffer> {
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

/** A fresh copy of a named model (geometry and materials are shared), or null. */
export function cloneModel(name: string): THREE.Object3D | null {
  const t = templates.get(name)
  if (!t) return null
  // A rigged model needs its skeleton rebound to the copy's own bones.
  let skinned = false
  t.traverse(c => { if ((c as THREE.SkinnedMesh).isSkinnedMesh) skinned = true })
  const o = skinned ? cloneSkinned(t) : t.clone()
  o.position.set(0, 0, 0)
  o.rotation.set(0, 0, 0)
  return o
}

/** A model's animation clip (`<model>_<action>` in the files), or null if it has none yet. */
export function modelClip(model: string, action: string): THREE.AnimationClip | null {
  return clips.get(`${model}_${action}`) ?? null
}
