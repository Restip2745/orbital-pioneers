import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { OrbitLook, aimAtCraft, sunlit } from '../src/render/orbitLight'

const SUN = new THREE.Vector3(1, 0, 0)

function craft() {
  const hull = new THREE.MeshStandardMaterial({ name: 'metal_paint', color: 0xffffff })
  const lamp = new THREE.MeshStandardMaterial({ name: 'Window_a', emissive: 0xffeecc })
  const g = new THREE.Group()
  const body = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 4), hull)
  const pane = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), lamp)
  g.add(body, pane)
  g.scale.setScalar(1e-4)
  g.position.set(1.1, 0, 0)
  return { g, body, pane, hull, lamp }
}

describe('light on craft in orbit', () => {
  it('knows the planet\'s shadow', () => {
    expect(sunlit(new THREE.Vector3(1.1, 0, 0), SUN)).toBe(1)
    expect(sunlit(new THREE.Vector3(-1.1, 0, 0), SUN)).toBe(0)
    expect(sunlit(new THREE.Vector3(-1.1, 1.2, 0), SUN)).toBe(1)
  })

  it('dresses a craft in its own materials and gives the shared ones back', () => {
    const { g, body, hull } = craft()
    const look = new OrbitLook(g)
    look.wear(true)
    look.wear(true) // parts added later: nothing is dressed twice
    expect(body.material).not.toBe(hull)
    expect(body.castShadow && body.receiveShadow).toBe(true)
    look.wear(false)
    expect(body.material).toBe(hull)
    expect(body.castShadow || body.receiveShadow).toBe(false)
  })

  it('turns the windows up in the planet\'s shadow', () => {
    const { g, pane } = craft()
    const look = new OrbitLook(g)
    look.wear(true)
    look.update(SUN, new THREE.Color(0.2, 0.2, 0.2))
    const day = (pane.material as THREE.MeshStandardMaterial).emissiveIntensity
    g.position.x = -1.1
    look.update(SUN, new THREE.Color(0.2, 0.2, 0.2))
    expect((pane.material as THREE.MeshStandardMaterial).emissiveIntensity).toBeGreaterThan(day * 3)
  })

  it('fits the shadow box round all of the craft', () => {
    const { g } = craft()
    const look = new OrbitLook(g)
    look.wear(true)
    const light = new THREE.DirectionalLight()
    aimAtCraft(light, SUN, g.position, look.radius)
    const far = new THREE.Vector3(0.5, 0.5, 2).applyMatrix4(g.matrixWorld).applyMatrix4(light.shadow.matrix)
    for (const v of far.toArray()) { expect(v).toBeGreaterThan(0); expect(v).toBeLessThan(1) }
  })
})
