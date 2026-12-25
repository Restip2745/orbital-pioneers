import * as THREE from 'three'

/**
 * Light in space, as a camera set for sunlight sees it. The sun is some hundred times stronger than any
 * lamp, so by day the ship's lamps only just show in the shade, and they take over as the sun is
 * left behind. What the sun does not reach is lit by the planet below and nothing else.
 */

/** What a lamp's face looks like: its brightest channel, in the dark and in full sun, and the glass when it is off. */
interface Lamp { dark: number; day: number; glass: [number, number, number] }
const LAMPS: [RegExp, Lamp][] = [
  [/^Window/, { dark: 1.1, day: 0.13, glass: [0.03, 0.036, 0.042] }],
  [/^WarmLight/, { dark: 1.3, day: 0.42, glass: [0.12, 0.1, 0.08] }],
  // Plants under glass: green because leaves are, not because it shines.
  [/^FarmGlow/, { dark: 0.42, day: 0.05, glass: [0.05, 0.1, 0.045] }],
  [/^Nav/, { dark: 1.8, day: 0.7, glass: [0.08, 0.08, 0.08] }],
  [/^ReactorGlow/, { dark: 0.9, day: 0.14, glass: [0.06, 0.07, 0.08] }],
]

const WHITE = new THREE.Color(1, 1, 1)

/**
 * A ship's own copies of the game's ship materials: lit by the scene's surroundings, with lamps that know the sun.
 * The prologue dresses its sets in it, and the game what flies in orbit (orbitLight.ts).
 */
export class Skin {
  private own = new Map<THREE.Material, THREE.MeshStandardMaterial>()
  private lamps: { m: THREE.MeshStandardMaterial; lamp: Lamp; colour: THREE.Color; nav: boolean }[] = []
  private on = 1
  private sun = 1
  /** What each mesh wore before. */
  private plain = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>()

  /** `finish` has the last word on each new copy. */
  constructor(private finish?: (m: THREE.MeshStandardMaterial) => void) {}

  dress(o: THREE.Object3D): void {
    o.traverse(c => {
      const m = c as THREE.Mesh
      if (!m.isMesh || this.plain.has(m)) return
      this.plain.set(m, m.material)
      m.material = Array.isArray(m.material) ? m.material.map(x => this.copy(x)) : this.copy(m.material)
      const see = !(Array.isArray(m.material) ? m.material[0] : m.material).transparent
      m.castShadow = m.receiveShadow = see
    })
  }

  /** Back to the shared materials, without shadows. */
  undress(o: THREE.Object3D): void {
    o.traverse(c => {
      const m = c as THREE.Mesh
      const was = this.plain.get(m)
      if (!was) return
      m.material = was
      m.castShadow = m.receiveShadow = false
      this.plain.delete(m)
    })
  }

  private copy(x: THREE.Material): THREE.Material {
    const src = x as THREE.MeshStandardMaterial
    if (!src.isMeshStandardMaterial || src.userData.skin) return x
    let m = this.own.get(x)
    if (m) return m
    m = src.clone()
    m.userData.skin = true
    // The map's soft studio light is no light for open space: use the scene's.
    m.envMap = null
    // The yard moves this plane as the next hull grows: share it.
    m.clippingPlanes = src.clippingPlanes
    m.clipShadows = true
    this.own.set(x, m)
    const lamp = LAMPS.find(([re]) => re.test(src.name))?.[1]
    if (lamp) {
      const colour = src.emissive.clone()
      colour.multiplyScalar(1 / Math.max(colour.r, colour.g, colour.b, 1e-3))
      m.map = null
      this.lamps.push({ m, lamp, colour, nav: src.name.startsWith('Nav') })
      this.apply()
    }
    this.finish?.(m)
    return m
  }

  /** `on`: how many of the ship's lamps burn, 0 to 1. `sun`: how much sunlight the camera is set for, 0 to 1. */
  set(on: number, sun: number): void {
    if (on === this.on && sun === this.sun) return
    this.on = on
    this.sun = sun
    this.apply()
  }

  private apply(): void {
    for (const { m, lamp, colour, nav } of this.lamps) {
      m.color.setRGB(...lamp.glass)
      // Seen beside sunlit paint a lamp is pale; its colour comes out in the dark.
      m.emissive.copy(colour)
      if (!nav) m.emissive.lerp(WHITE, 0.45 * this.sun)
      // The position lights stay on all the way.
      m.emissiveIntensity = THREE.MathUtils.lerp(lamp.dark, lamp.day, this.sun) * (nav ? Math.max(0.6, this.on) : this.on)
    }
  }
}

/** The light that comes back off a planet: half the sky from low orbit, none of it between the stars. */
export interface Shine { dir: THREE.Vector3; /** Cosine of the planet's angular radius. */ cos: number; colour: THREE.Color; /** Light from everywhere else. */ dark: number }

/** Gives a scene its surroundings: black sky and the lit planet, for fill light and for what metal mirrors. */
export class Surround {
  private scene = new THREE.Scene()
  private mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { uDir: { value: new THREE.Vector3(0, -1, 0) }, uCos: { value: 1 }, uCol: { value: new THREE.Color() }, uDark: { value: 0 }, uSun: { value: new THREE.Vector3() } },
    vertexShader: 'varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform vec3 uDir; uniform vec3 uCol; uniform vec3 uSun; uniform float uCos; uniform float uDark; varying vec3 vD;
      void main() {
        vec3 d = normalize(vD);
        float in_ = smoothstep(uCos - 0.03, uCos + 0.03, dot(d, uDir));
        // Brighter on the sun's side of the planet.
        float side = 0.75 + 0.5 * dot(d, uSun);
        gl_FragColor = vec4(uCol * in_ * side + vec3(0.8, 0.9, 1.0) * uDark, 1.0);
      }`,
  })
  private pm: THREE.PMREMGenerator | null = null
  private out: THREE.WebGLRenderTarget | null = null
  constructor() { this.scene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), this.mat)) }

  take(r: THREE.WebGLRenderer, to: THREE.Scene, shine: Shine, sun: THREE.Vector3): void {
    const u = this.mat.uniforms
    u.uDir.value.copy(shine.dir).normalize()
    u.uCos.value = shine.cos
    u.uCol.value.copy(shine.colour)
    u.uDark.value = shine.dark
    u.uSun.value.copy(sun)
    this.pm ??= new THREE.PMREMGenerator(r)
    const next = this.pm.fromScene(this.scene, 0, 0.1, 100)
    to.environment = next.texture
    this.out?.dispose()
    this.out = next
  }
}

/** Point a sun's shadow map at a ball of radius `size` round `at`, one texel of slack against stripes. */
export function aimSun(sun: THREE.DirectionalLight, dir: THREE.Vector3, at: THREE.Vector3, size: number, reach = 3): void {
  sun.target.position.copy(at)
  sun.position.copy(at).addScaledVector(dir, reach + size)
  const c = sun.shadow.camera
  const far = reach + size * 2
  if (c.right !== size || c.far !== far) {
    Object.assign(c, { left: -size, right: size, top: size, bottom: -size, near: 0.01, far })
    c.updateProjectionMatrix()
    const texel = (size * 2) / sun.shadow.mapSize.x
    sun.shadow.normalBias = texel * 1.2
    sun.shadow.bias = -texel / far
  }
}
