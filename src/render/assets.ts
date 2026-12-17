import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import crewUrl from '../models/crew.glb?url'
import landerUrl from '../models/lander.glb?url'
import arkUrl from '../models/ark.glb?url'
import buildingsUrl from '../models/buildings.glb?url'

/**
 * Models made in Blender (tools/blender/*.py → src/models/*.glb).
 * Loaded once at start-up; each named root mesh becomes a template that
 * callers clone. If a file fails to load the game carries on: callers get
 * null and fall back to their procedural stand-ins.
 */
const templates = new Map<string, THREE.Object3D>()

const FILES = [crewUrl, landerUrl, arkUrl, buildingsUrl]

export async function loadModels(): Promise<void> {
  const loader = new GLTFLoader()
  await Promise.all(FILES.map(async url => {
    try {
      const gltf = await loader.loadAsync(url)
      for (const child of gltf.scene.children) templates.set(child.name, child)
    } catch (e) {
      console.warn('model failed to load', url, e)
    }
  }))
}

/** A fresh copy of a named model (geometry and materials are shared), or null. */
export function cloneModel(name: string): THREE.Object3D | null {
  const t = templates.get(name)
  if (!t) return null
  const o = t.clone()
  o.position.set(0, 0, 0)
  o.rotation.set(0, 0, 0)
  return o
}
