import * as THREE from 'three'
import type { PlanetArchetype } from '../../data/types'
import { lookFor, skyDome } from '../eventStage'
import { SeaPlane } from '../seaPlane'
import { ROOT, lerp, smooth, v3, type PrologueSet, type View } from './common'

/**
 * An ocean world as the AGI works it out before arrival, from spectra and radar: a grid of waves
 * that fills in to a sea without an edge. Nobody has been down there yet, so it says it is a model.
 */
export class SeaSet implements PrologueSet {
  readonly scene = new THREE.Scene()
  readonly sky: THREE.Object3D
  private sea: SeaPlane
  private skyMat: THREE.ShaderMaterial

  constructor(world: PlanetArchetype, low: boolean) {
    const look = lookFor(world)
    const sunDir = v3(0.34, 0.2, -0.92).normalize()
    this.skyMat = skyDome(look, sunDir, 1, 0)
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(8000, 32, 16), this.skyMat)
    this.sky.renderOrder = -1
    this.scene.add(this.sky)
    this.sea = new SeaPlane({ ...look, sunDir, fog: 0.00032, gravity: world.gravity }, 4.5, !low)
    this.sea.mesh.position.copy(ROOT)
    this.scene.add(this.sea.mesh)
  }

  /** Shown once: give its memory back. */
  dispose(): void {
    for (const m of [this.sea.mesh, this.sky as THREE.Mesh]) {
      m.geometry.dispose()
      for (const x of [m.material].flat()) x.dispose()
    }
  }

  update(_shot: string, t: number, dt: number): View {
    this.sea.update(dt)
    this.sea.real = smooth(1.2, 5, t)
    this.sky.visible = t > 1.2
    // From high over the grid down to just above the crests.
    const k = smooth(0, 7.5, t)
    const pos = v3(lerp(-60, 0, k), lerp(210, 13, k), lerp(260, 40, k) - t * 4)
    return { pos, look: pos.clone().add(v3(lerp(0.1, 0.16, k), lerp(-0.62, -0.055, k), -1)), fov: 42, near: 0.5, far: 9000 }
  }
}
