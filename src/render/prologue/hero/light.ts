import * as THREE from 'three'
import type { Actor } from './actor'
import { SHADE_BALLS, shade } from './deck'

/** The room as seen from one point, blurred for every roughness: what lights and mirrors in the people standing there. */
export class Probe {
  private cube = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType, generateMipmaps: false })
  private cam = new THREE.CubeCamera(0.1, 60, this.cube)
  private pm: THREE.PMREMGenerator | null = null
  private out: THREE.WebGLRenderTarget | null = null
  /** Take the picture with `hide` out of it and give it to the scene. */
  take(r: THREE.WebGLRenderer, scene: THREE.Scene, at: THREE.Vector3, hide: THREE.Object3D[]): void {
    this.pm ??= new THREE.PMREMGenerator(r)
    const was = hide.map(o => o.visible), tone = r.toneMapping, sh = r.shadowMap.enabled
    hide.forEach(o => (o.visible = false))
    r.toneMapping = THREE.NoToneMapping
    r.shadowMap.enabled = false
    const env = scene.environment
    this.cam.position.copy(at)
    this.cam.updateMatrixWorld()
    this.cam.update(r, scene)
    void env
    const next = this.pm.fromCubemap(this.cube.texture)
    scene.environment = next.texture
    this.out?.dispose()
    this.out = next
    r.toneMapping = tone
    r.shadowMap.enabled = sh
    hide.forEach((o, i) => (o.visible = was[i]))
  }
  dispose(): void { this.out?.dispose(); this.pm?.dispose(); this.cube.dispose() }
}

const PARTS: [string, number][] = [['Hips', 0.2], ['Foot_L', 0.1], ['Foot_R', 0.1], ['Chest', 0.21], ['Shin_L', 0.09], ['Shin_R', 0.09]]
/** Tell the rooms where people stand. */
export function shadeUnder(actors: Actor[]): void {
  let n = 0
  for (const a of actors) if (a.group.visible) for (const [b, r] of PARTS) {
    if (n >= SHADE_BALLS) break
    const p = a.rig.at(b)
    shade.value[n++].set(p.x, p.y, p.z, r)
  }
  for (; n < SHADE_BALLS; n++) shade.value[n].w = 0
}
