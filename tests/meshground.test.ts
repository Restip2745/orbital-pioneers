import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { MeshGround } from '../src/render/planetMesh'

describe('drawn planet surface', () => {
  it('gives the radius of the very face a ray meets, poles and map seam included', () => {
    const geo = new THREE.SphereGeometry(1, 48, 24)
    const pos = geo.attributes.position as THREE.BufferAttribute
    const v = new THREE.Vector3()
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i)
      v.multiplyScalar(1 + 0.02 * Math.sin(5 * v.x + 3 * v.y) * Math.cos(4 * v.z))
      pos.setXYZ(i, v.x, v.y, v.z)
    }
    geo.computeVertexNormals()
    const ground = new MeshGround(geo), mesh = new THREE.Mesh(geo), ray = new THREE.Raycaster(), n = new THREE.Vector3()
    for (let i = 0; i < 300; i++) {
      const y = i < 4 ? (i % 2 ? 0.9995 : -0.9995) : Math.sin(i * 1.7), a = i < 40 ? Math.PI + (i - 20) * 1e-3 : i * 2.399
      const s = Math.sqrt(1 - y * y), d = new THREE.Vector3(Math.cos(a) * s, y, Math.sin(a) * s)
      ray.set(d.clone().multiplyScalar(3), d.clone().negate())
      const hit = ray.intersectObject(mesh)[0]
      expect(ground.at(d.x, d.y, d.z, n)).toBeCloseTo(hit.point.length(), 5)
      expect(n.dot(d)).toBeGreaterThan(0.8)
    }
  })
})
