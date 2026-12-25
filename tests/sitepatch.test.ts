import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { MeshGround } from '../src/render/planetMesh'
import { SitePatch } from '../src/render/sitePatch'
import type { LocalTerrain } from '../src/sim/localTerrain'

describe('ground round a site', () => {
  it('tells the height of the very triangles it draws, near and far', () => {
    const lt = {
      heightM: (x: number, z: number) => 60 * Math.sin(x / 300) * Math.cos(z / 400),
      farM: (x: number, z: number) => 200 * Math.sin(x / 2500) * Math.sin(z / 3000),
      albedo: () => 1,
    } as unknown as LocalTerrain
    const face = new MeshGround(new THREE.SphereGeometry(1, 384, 192))
    const up = new THREE.Vector3(0.6, 0.5, 0.62).normalize()
    const unit = 0.06 / 5000
    const frame = new THREE.Matrix4().compose(up.clone().multiplyScalar(face.at(up.x, up.y, up.z)), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), up), new THREE.Vector3(unit, unit, unit))
    const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })
    const patch = new SitePatch(lt, frame, face, mat, { radiusM: 20000 })
    expect(patch.drawn(3, 4)).toBeUndefined()
    while (!patch.step(50)) { /* build it all */ }
    patch.setLayout([{ x: 2, z: 1, y: 0.4, graded: true }], [])
    // The drawn meshes in the site's own frame.
    const inv = frame.clone().invert()
    const meshes = patch.group.children.map(o => {
      const geo = (o as THREE.Mesh).geometry.clone(), pos = geo.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3()
      const at = new THREE.Float32BufferAttribute(new Float32Array(pos.count * 3), 3)
      for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).add(patch.group.position).applyMatrix4(inv); at.setXYZ(i, v.x, v.y, v.z) }
      geo.setAttribute('position', at)
      geo.computeBoundingSphere()
      return new THREE.Mesh(geo, mat)
    })
    const ray = new THREE.Raycaster()
    for (let i = 0; i < 80; i++) {
      const a = i * 2.399, r = i < 10 ? 2 + i * 0.05 : 1.5 * 1.055 ** i
      const x = Math.cos(a) * r, z = Math.sin(a) * r
      ray.set(new THREE.Vector3(x, 500, z), new THREE.Vector3(0, -1, 0))
      const hit = ray.intersectObjects(meshes)[0]
      // Within a tenth of the height trucks and tracks float at, near the site.
      expect(Math.abs(patch.drawn(x, z)! - hit.point.y)).toBeLessThan(r < 48 ? 0.002 : 0.02)
      // The same ground, asked for by a point on the planet face over it.
      const on = patch.drawnUnder(new THREE.Vector3(x, 0, z).applyMatrix4(frame))!.applyMatrix4(inv)
      expect(on.distanceTo(new THREE.Vector3(x, patch.drawn(x, z)!, z))).toBeLessThan(1e-6 * 400)
    }
    expect(patch.drawn(400, 0)).toBeUndefined()
  })
})
