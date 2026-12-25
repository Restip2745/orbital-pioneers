import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { HEIGHT_H, HEIGHT_W, buildPlanetGeometry } from '../src/render/planetMesh'
import { dirFromLatLon } from '../src/sim/geo'

/** A field of bumps the same in every direction, a little too small for the mesh's rows (about 0.9° each). */
function bumps(): Float32Array {
  const g = new Float32Array((HEIGHT_W + 1) * (HEIGHT_H + 1))
  for (let j = 0; j <= HEIGHT_H; j++) for (let i = 0; i <= HEIGHT_W; i++) {
    const [x, y, z] = dirFromLatLon(Math.PI / 2 - (j / HEIGHT_H) * Math.PI, (i / HEIGHT_W) * Math.PI * 2)
    g[j * (HEIGHT_W + 1) + i] = Math.sin(x * 190) * Math.sin(z * 190 + y)
  }
  return g
}

describe('the poles of the planet mesh', () => {
  const geo = buildPlanetGeometry(bumps(), 1737)
  const { widthSegments: W, heightSegments: H } = geo.parameters
  const pos = geo.attributes.position as THREE.BufferAttribute, nor = geo.attributes.normal as THREE.BufferAttribute
  const at = (a: THREE.BufferAttribute, j: number, i: number) => new THREE.Vector3().fromBufferAttribute(a, j * (W + 1) + i)

  it('has no spokes: neighbouring points along a row hardly differ where they crowd together', () => {
    // Slope between neighbours along the row, near the pole and halfway to the equator.
    const steep = (j: number) => {
      let s = 0
      for (let i = 0; i < W; i++) { const a = at(pos, j, i), b = at(pos, j, i + 1); s += Math.abs(a.length() - b.length()) / a.distanceTo(b) }
      return s / W
    }
    const usual = steep(H / 2 - 7)
    for (const j of [2, 4, 8, 14, H - 4]) expect(steep(j)).toBeLessThan(usual * 1.3)
  })

  it('lights both sides of the date line, and the pole itself, alike', () => {
    for (let j = 1; j < H; j += 5) expect(at(nor, j, 0).distanceTo(at(nor, j, W))).toBeLessThan(1e-6)
    for (const j of [0, H]) for (let i = 1; i <= W; i += 17) {
      expect(at(nor, j, i).distanceTo(at(nor, j, 0))).toBeLessThan(1e-6)
      expect(at(pos, j, i).distanceTo(at(pos, j, 0))).toBeLessThan(1e-6)
    }
  })
})
