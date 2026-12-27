import * as THREE from 'three'
import type { PlanetArchetype } from '../data/types'
import { Rng } from '../sim/rng'
import { cloneModel, modelClip } from './assets'
import { LandingDust } from './landingDust'
import { buildBuilding, buildFlame, buildLander, buildProbe } from './models'
import { SEA_DECK, seaLegs } from './seaPlatform'
import { SeaPlane } from './seaPlane'

/**
 * The event dialog's picture strip, acted out by the game's own 3D models.
 *
 * A small ground-level diorama in metres (y up, the camera looks toward -z):
 * a patch of the planet's ground in its palette, its sky (dusty, hazy or black
 * and starry), the low sun, and the same lander, buildings, rover and suited
 * crew the map uses, cloned from the loaded models so any improvement to them
 * shows up here too. Each event kind is a short scene: a lander comes down, the
 * rover rolls out, a meteor falls...
 *
 * One renderer and canvas for the whole game, made the first time a dialog
 * opens. The dialog's HTML is rebuilt on every change, so `mount` just moves the
 * canvas into the new strip and keeps the scene running if it is the same one.
 * It renders only while its canvas is on the page, on the real clock (the game is
 * paused under a dialog), at a lower rate and resolution on low quality.
 */

export type StageWorld = Pick<PlanetArchetype, 'id' | 'palette' | 'gravity' | 'pressureKPa' | 'airless' | 'hazy' | 'style'>

/** Life-size metres per model unit. */
const LANDER_M = 9
const BUILDING_M = 16

interface Built {
  /**
   * Camera position and the point it looks at; `width` is the view's width in metres at the target,
   * `height` the least height it must show there (a wide phone strip widens the view to keep it).
   */
  cam: { pos: [number, number, number]; look: [number, number, number]; width: number; height?: number }
  /** Advance to `t` seconds since the scene started (`dt` since the last frame). */
  update(t: number, dt: number): void
  /** Seconds into the scene that make the best still (reduced motion). */
  still: number
  /** Where the sun is for this scene (default SUN_DIR). */
  sun?: [number, number, number]
  /** Undo anything the scene changed outside its own actors. */
  dispose?(): void
}

type SceneFn = (k: Kit) => Built

// ── Shared bits ─────────────────────────────────────────────────────────────

let _soft: THREE.Texture | null = null
/** A round soft glow for sparks, lamps, flashes and smoke. */
function softTexture(): THREE.Texture {
  if (_soft) return _soft
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const x = c.getContext('2d')!
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.25, 'rgba(255,255,255,0.55)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  x.fillStyle = g
  x.fillRect(0, 0, 64, 64)
  _soft = new THREE.CanvasTexture(c)
  return _soft
}

let _grain: THREE.Texture | null = null
/** Fine regolith grain multiplied over the ground colours, so close ground is not a smooth gradient. */
function grainTexture(): THREE.Texture {
  if (_grain) return _grain
  const n = 256
  const data = new Uint8Array(n * n * 4)
  const rng = new Rng(11)
  for (let i = 0; i < n * n; i++) {
    const v = 190 + Math.floor(rng.next() * 65)
    data.set([v, v, v, 255], i * 4)
  }
  // A few darker pits and pale flecks.
  for (let k = 0; k < 900; k++) {
    const x = rng.int(0, n - 1), y = rng.int(0, n - 1), v = rng.chance(0.6) ? 120 : 255
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) data.set([v, v, v, 255], (((y + dy) % n) * n + ((x + dx) % n)) * 4)
  }
  const t = new THREE.DataTexture(data, n, n)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.colorSpace = THREE.SRGBColorSpace
  t.needsUpdate = true
  _grain = t
  return t
}

/** Smooth value noise, 2D. */
function noise2(x: number, z: number): number {
  const xi = Math.floor(x), zi = Math.floor(z)
  const xf = x - xi, zf = z - zi
  const h = (a: number, b: number) => {
    let s = Math.imul(a, 374761393) + Math.imul(b, 668265263)
    s = Math.imul(s ^ (s >>> 13), 1274126177)
    return ((s ^ (s >>> 16)) >>> 0) / 4294967296
  }
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf)
  const a = h(xi, zi), b = h(xi + 1, zi), c = h(xi, zi + 1), d = h(xi + 1, zi + 1)
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}
function fbm(x: number, z: number, oct = 5): number {
  let s = 0, amp = 0.5, f = 1
  for (let i = 0; i < oct; i++) {
    s += amp * noise2(x * f, z * f)
    f *= 2.03
    amp *= 0.5
  }
  return s
}

/** The stage stands on a deck at sea (set by the World in use). */
let afloat = false
/** The deck on an ocean world, metres: half its width, its far and near edges, and the still water below it. */
const PLATE = { x: 52, far: -46, near: 44, sea: -20 }
/** Where something from the sky comes down: on land behind the stage, at sea well clear of the platform. */
const strike = (x: number, z: number): THREE.Vector3 => afloat ? new THREE.Vector3(x * 2.6, PLATE.sea, z * 4.5) : new THREE.Vector3(x, groundHeight(x, z), z)

/** Ground height (m) of the diorama. Flat-ish where the actors stand, rising to hills behind. */
function groundHeight(x: number, z: number): number {
  if (afloat) return 0
  const near = Math.hypot(x / 70, (z + 10) / 45)
  const rise = THREE.MathUtils.smoothstep(near, 0.6, 3.5)
  const roll = (fbm(x * 0.035, z * 0.035) - 0.5) * 3
  const hills = (fbm(x * 0.006 + 3, z * 0.006 - 7, 4) - 0.35) * 160 * rise
  const ridge = Math.max(0, -z - 260) * 0.25
  return roll * (0.35 + rise) + Math.max(-6, hills) + ridge
}

// ── World: ground, sky, light ───────────────────────────────────────────────

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position.z = gl_Position.w; // on the far plane
}`

const SKY_FRAG = /* glsl */ `
uniform vec3 uHorizon;
uniform vec3 uZenith;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uDisc;
uniform float uStars;
uniform float uFlare;
varying vec3 vDir;
float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
void main() {
  vec3 d = normalize(vDir);
  float e = max(d.y, 0.0);
  vec3 col = mix(uHorizon, uZenith, pow(e, 0.45));
  float s = max(dot(d, uSunDir), 0.0);
  // Forward scattering round the sun, then the disc itself.
  col += uSunColor * (pow(s, 6.0) * 0.35 + pow(s, 60.0) * 0.6) * (1.0 - uStars * 0.7) * (1.0 + uFlare * 1.5);
  col += uSunColor * smoothstep(0.9993 - uFlare * 0.002, 0.9997 - uFlare * 0.002, s) * uDisc * 6.0;
  if (uStars > 0.0) {
    vec3 c = floor(d * 260.0);
    float h = hash(c);
    float star = step(0.9965, h) * (0.4 + 2.0 * fract(h * 91.7));
    col += vec3(star) * uStars * smoothstep(0.0, 0.08, d.y);
  }
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

export interface WorldLook {
  horizon: THREE.Color
  zenith: THREE.Color
  sun: THREE.Color
  fog: number
  ambient: number
}

export function lookFor(w: StageWorld): WorldLook {
  const a = new THREE.Color(...w.palette.atmosphere)
  const sun = new THREE.Color(...(w.palette.sunColor ?? [1, 0.93, 0.82]))
  if (w.airless) {
    return { horizon: new THREE.Color(0.012, 0.014, 0.02), zenith: new THREE.Color(0, 0, 0.004), sun, fog: 0.0006, ambient: 0.32 }
  }
  // 0 thin air … 1 for an Earth-like or thicker one.
  const air = THREE.MathUtils.clamp(Math.sqrt(w.pressureKPa / 100), 0.15, 1.4)
  if (w.hazy) {
    const h = a.clone().multiplyScalar(0.85)
    return { horizon: h, zenith: a.clone().multiplyScalar(0.45), sun: sun.lerp(a, 0.5), fog: 0.011, ambient: 1.1 }
  }
  const horizon = a.clone().lerp(new THREE.Color(1, 0.96, 0.9), 0.25).multiplyScalar(0.55 + 0.25 * Math.min(1, air))
  const zenith = a.clone().multiplyScalar(0.22 + 0.1 * air).lerp(new THREE.Color(0.08, 0.1, 0.16), 0.35)
  return { horizon, zenith, sun, fog: w.style === 'ocean' ? 0.0021 : 0.0025 + 0.004 * air, ambient: 0.65 + 0.3 * Math.min(1, air) }
}

export function skyDome(look: WorldLook, sunDir: THREE.Vector3, disc: number, stars: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    uniforms: {
      uHorizon: { value: look.horizon },
      uZenith: { value: look.zenith },
      uSunDir: { value: sunDir.clone() },
      uSunColor: { value: look.sun },
      uDisc: { value: disc },
      uStars: { value: stars },
      uFlare: { value: 0 },
    },
    side: THREE.BackSide,
    depthWrite: false,
  })
}

/** Where the sun is: fairly low, to the left and in front, so the actors are side-lit and their shadows fall back and right. */
const SUN_DIR = new THREE.Vector3(-0.6, 0.48, 0.42).normalize()

class World {
  readonly group = new THREE.Group()
  readonly sky: THREE.ShaderMaterial
  readonly sun: THREE.DirectionalLight
  readonly hemi: THREE.HemisphereLight
  readonly look: WorldLook
  readonly groundColor: THREE.Color
  /** The water under the platform, on an ocean world. */
  readonly sea: SeaPlane | null = null

  constructor(readonly w: StageWorld, shadows: number) {
    const look = this.look = lookFor(w)
    const pal = w.palette
    const ice = w.style === 'iceShell'
    const low = new THREE.Color(ice ? pal.ice : pal.low)
    const mid = new THREE.Color(ice ? pal.ice : pal.mid)
    const high = new THREE.Color(ice ? pal.high : pal.high)
    const stain = new THREE.Color(pal.stain ?? pal.low)
    if (ice) low.lerp(new THREE.Color(pal.mid), 0.35)
    this.groundColor = mid.clone()
    afloat = w.style === 'ocean'
    if (afloat) {
      // What an engine blows about here is spray.
      this.groundColor = new THREE.Color(0xdfeaf0)
      this.sea = new SeaPlane({ ...look, sunDir: SUN_DIR, fog: 0.0009, gravity: w.gravity }, 3, shadows > 0)
      this.sea.mesh.position.y = PLATE.sea
      this.group.add(this.sea.mesh, platform())
    } else this.land(w, low, mid, high, stain, ice)

    // Sky dome.
    this.sky = skyDome(look, SUN_DIR, w.hazy ? 0 : 1, w.airless ? 1 : 0)
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1500, 32, 16), this.sky)
    dome.renderOrder = -1
    this.group.add(dome)

    this.sun = new THREE.DirectionalLight(look.sun, w.airless ? 3.4 : w.hazy ? 1.2 : 2.7)
    this.sun.position.copy(SUN_DIR).multiplyScalar(120)
    this.sun.castShadow = shadows > 0
    if (shadows > 0) {
      this.sun.shadow.mapSize.set(shadows, shadows)
      const sc = this.sun.shadow.camera
      sc.left = -45; sc.right = 45; sc.top = 45; sc.bottom = -45; sc.near = 20; sc.far = 260
      this.sun.shadow.bias = -0.0004
      this.sun.shadow.normalBias = 0.04
    }
    this.group.add(this.sun, this.sun.target)
    this.hemi = new THREE.HemisphereLight(look.horizon.clone().lerp(new THREE.Color(1, 1, 1), 0.3), mid, look.ambient)
    this.group.add(this.hemi)
  }

  /** Solid ground: relief, stones and what lies between them. */
  private land(w: StageWorld, low: THREE.Color, mid: THREE.Color, high: THREE.Color, stain: THREE.Color, ice: boolean): void {
    const pal = w.palette
    // Ground: a 900 m square, dense near the middle.
    const geo = new THREE.PlaneGeometry(900, 900, 200, 200).rotateX(-Math.PI / 2)
    const pos = geo.attributes.position as THREE.BufferAttribute
    const col = new Float32Array(pos.count * 3)
    const c = new THREE.Color()
    for (let i = 0; i < pos.count; i++) {
      // Squeeze the grid toward the centre so the foreground has the detail.
      let x = pos.getX(i), z = pos.getZ(i)
      x = Math.sign(x) * 450 * Math.pow(Math.abs(x) / 450, 1.8)
      z = Math.sign(z) * 450 * Math.pow(Math.abs(z) / 450, 1.8)
      const y = groundHeight(x, z)
      pos.setXYZ(i, x, y, z)
      const n = fbm(x * 0.05 + 11, z * 0.05 - 4, 4)
      const n2 = fbm(x * 0.012 - 3, z * 0.012 + 9, 3)
      c.copy(low).lerp(mid, THREE.MathUtils.smoothstep(n, 0.3, 0.62)).lerp(high, THREE.MathUtils.smoothstep(n2 + y * 0.004, 0.55, 0.8) * 0.7)
      if (pal.stain) c.lerp(stain, THREE.MathUtils.smoothstep(fbm(x * 0.03 + 40, z * 0.08, 3), 0.55, 0.7) * (ice ? 0.5 : 0.65))
      col.set([c.r, c.g, c.b], i * 3)
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
    geo.computeVertexNormals()
    const grain = grainTexture().clone()
    grain.repeat.set(160, 160)
    grain.needsUpdate = true
    const ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, map: grain, roughness: ice ? 0.55 : 0.97, metalness: 0 }))
    ground.receiveShadow = true
    this.group.add(ground)

    // A methane sea fills the low ground in the distance.
    if (pal.sea && w.style === 'methaneSea') {
      const sea = new THREE.Mesh(new THREE.PlaneGeometry(900, 500).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: pal.sea, roughness: 0.12, metalness: 0.3 }))
      sea.position.set(0, -2.5, -350)
      this.group.add(sea)
    }

    // Rocks: a few boulders off to the sides, plenty of stones underfoot.
    const rockGeo = new THREE.IcosahedronGeometry(1, 1)
    const rp = rockGeo.attributes.position as THREE.BufferAttribute
    const rr = new Rng(5)
    for (let i = 0; i < rp.count; i++) rp.setXYZ(i, rp.getX(i) * rr.range(0.75, 1.2), rp.getY(i) * rr.range(0.55, 0.9), rp.getZ(i) * rr.range(0.75, 1.2))
    rockGeo.computeVertexNormals()
    const rockMat = new THREE.MeshStandardMaterial({ color: ice ? new THREE.Color(pal.ice).multiplyScalar(0.85) : low.clone().lerp(mid, 0.3), roughness: ice ? 0.4 : 0.95, flatShading: true })
    const N = 260
    const rocks = new THREE.InstancedMesh(rockGeo, rockMat, N)
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), e = new THREE.Euler()
    const rng = new Rng(w.id.length * 31 + 7)
    for (let i = 0; i < N; i++) {
      const x = rng.range(-140, 140), z = rng.range(-160, 30)
      // Keep the stage (where the actors stand) clear of anything bigger than a stone.
      const onStage = Math.abs(x) < 34 && z > -40 && z < 18
      const big = rng.next() ** 5
      const size = onStage ? 0.08 + rng.next() * 0.25 : 0.15 + big * 3.2
      p.set(x, groundHeight(x, z) - size * 0.25, z)
      q.setFromEuler(e.set(rng.range(0, 3), rng.range(0, 6), rng.range(0, 3)))
      s.set(size, size * rng.range(0.6, 1), size)
      rocks.setMatrixAt(i, m.compose(p, q, s))
    }
    rocks.castShadow = true
    rocks.receiveShadow = true
    this.group.add(rocks)
  }

  dispose(): void {
    this.group.traverse(o => {
      if (o.userData.shared) return
      const mesh = o as THREE.Mesh
      if (mesh.isMesh) {
        mesh.geometry.dispose()
        ;(mesh.material as THREE.Material).dispose()
      }
    })
  }
}

/** The deck the scene plays on, railed all round, and the neighbours it is one of. */
function platform(): THREE.Group {
  const g = new THREE.Group()
  const w = PLATE.x * 2, d = PLATE.near - PLATE.far, mz = (PLATE.near + PLATE.far) / 2
  // Plates about 6 m wide with dark seams, slightly unlike each other, and a yellow lane near the edge.
  const c = document.createElement('canvas')
  c.width = c.height = 1024
  const x = c.getContext('2d')!, rng = new Rng(23)
  const n = 16, s = c.width / n
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const v = 142 + rng.range(-8, 8)
    x.fillStyle = `rgb(${v * 0.93},${v * 1.04},${v * 1.02})`
    x.fillRect(i * s, j * s, s, s)
    x.fillStyle = 'rgba(20,24,26,0.55)'
    x.fillRect(i * s, j * s, s, 2)
    x.fillRect(i * s, j * s, 2, s)
  }
  // Wet and worn patches.
  for (let i = 0; i < 60; i++) {
    const cx = rng.range(0, 1024), cy = rng.range(0, 1024), r = rng.range(20, 110)
    const q = x.createRadialGradient(cx, cy, 0, cx, cy, r)
    q.addColorStop(0, i % 3 ? 'rgba(20,30,34,0.22)' : 'rgba(150,120,90,0.14)')
    q.addColorStop(1, 'rgba(20,30,34,0)')
    x.fillStyle = q
    x.fillRect(cx - r, cy - r, r * 2, r * 2)
  }
  x.strokeStyle = 'rgba(214,166,36,0.8)'
  x.lineWidth = 5
  x.strokeRect(34, 34, 956, 956)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  const top = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.62, metalness: 0.15 }))
  top.position.z = mz
  const side = new THREE.Mesh(new THREE.BoxGeometry(w, 4, d), new THREE.MeshStandardMaterial({ color: 0xc9ccca, roughness: 0.6, metalness: 0.2 }))
  side.position.set(0, -2.02, mz)
  top.receiveShadow = side.receiveShadow = true
  g.add(top, side)
  // Railing: posts every 2 m and two bars.
  const yellow = new THREE.MeshStandardMaterial({ color: 0xd8a62a, roughness: 0.55, metalness: 0.2 })
  const spots: [number, number][] = []
  for (let u = -PLATE.x; u <= PLATE.x; u += 2) spots.push([u, PLATE.far + 0.4])
  for (let v = PLATE.far + 2; v <= PLATE.near; v += 2) spots.push([-PLATE.x + 0.4, v], [PLATE.x - 0.4, v])
  const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.07, 1.15, 0.07).translate(0, 0.57, 0), yellow, spots.length)
  const m = new THREE.Matrix4()
  spots.forEach(([px, pz], i) => posts.setMatrixAt(i, m.makeTranslation(px, 0, pz)))
  posts.castShadow = true
  g.add(posts)
  for (const y of [0.6, 1.15]) {
    const bar = (bw: number, bd: number, bx: number, bz: number) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.07, bd), yellow)
      b.position.set(bx, y, bz)
      g.add(b)
    }
    bar(w, 0.07, 0, PLATE.far + 0.4)
    bar(0.07, d, -PLATE.x + 0.4, mz)
    bar(0.07, d, PLATE.x - 0.4, mz)
  }
  // Other platforms of the outpost further out, on their columns; model and materials belong to the map.
  for (const [def, px, pz, turn] of [['mine', -95, -165, 0.4], ['wind', 38, -150, 0.1], ['otec', 120, -190, -0.5], ['deck', 10, -230, 0.2]] as const) {
    const o = new THREE.Group()
    o.add(buildBuilding(def), seaLegs(def))
    // Drawn at a scale that puts its deck level with this one.
    o.scale.setScalar(-PLATE.sea / SEA_DECK)
    o.position.set(px, 0, pz)
    o.rotation.y = turn
    o.traverse(q => { q.userData.shared = true })
    g.add(o)
  }
  return g
}

// ── The kit scenes are built from ───────────────────────────────────────────

const Y_UP = new THREE.Vector3(0, 1, 0)
const ROBOT_GREY = new THREE.Color(0xaab0b8)

class Kit {
  readonly rng = new Rng(17)
  readonly dusts: LandingDust[] = []
  constructor(readonly group: THREE.Group, readonly world: World, readonly stage: EventStage) {}

  get air(): boolean { return !this.world.w.airless }

  place<T extends THREE.Object3D>(o: T, x: number, z: number, scale: number, rotY = 0): T {
    o.scale.setScalar(scale)
    o.position.set(x, groundHeight(x, z), z)
    o.rotation.y = rotY
    o.traverse(c => {
      if ((c as THREE.Mesh).isMesh) { c.castShadow = true; c.receiveShadow = true }
    })
    this.group.add(o)
    return o
  }

  building(def: string, x: number, z: number, rotY = 0, scale = BUILDING_M): THREE.Group {
    return this.place(buildBuilding(def, !afloat), x, z, scale, rotY)
  }
  model(name: string, x: number, z: number, scale = 1, rotY = 0): THREE.Object3D {
    const m = cloneModel(name) ?? new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0xdddddd }))
    const g = new THREE.Group()
    g.add(m)
    // Rigged actions are looked up by this name (see act).
    g.userData.model = name
    return this.place(g, x, z, scale, rotY)
  }
  astronaut(x: number, z: number, rotY = 0): THREE.Object3D { return this.model('Astronaut', x, z, 1, rotY) }
  rover(x: number, z: number, rotY = 0): THREE.Object3D { return this.model('Rover', x, z, 1, rotY) }

  /**
   * A humanoid robot crew member (the recon team's robots are humanoid, not rovers). Uses the
   * 'Robot' model once the kit has one; until then a suited figure in bare grey metal with a
   * glowing visor stands in.
   */
  robot(x: number, z: number, rotY = 0): THREE.Object3D {
    if (cloneModel('Robot')) return this.model('Robot', x, z, 1, rotY)
    const o = this.model('Astronaut', x, z, 1, rotY)
    o.traverse(c => {
      const m = c as THREE.Mesh
      if (!m.isMesh) return
      // Copies: the suit's materials are shared with the map's crew.
      const one = (x: THREE.Material) => {
        const c2 = x.clone() as THREE.MeshStandardMaterial
        if (c2.color) c2.color.lerp(ROBOT_GREY, 0.85)
        if ('metalness' in c2) { c2.metalness = 0.35; c2.roughness = 0.45 }
        return c2
      }
      m.material = Array.isArray(m.material) ? m.material.map(one) : one(m.material)
    })
    const eye = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTexture(), color: 0x7fe6ff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }))
    eye.position.set(0, 1.62, 0.22)
    eye.scale.setScalar(0.35)
    o.add(eye)
    return o
  }

  /** A lander with its engine plume, a glow under it and the dust it raises. */
  lander(x: number, z: number, rotY = 0.4): Lander {
    const body = this.place(buildLander(), x, z, LANDER_M, rotY)
    const flame = buildFlame()
    flame.visible = false
    body.add(flame)
    const light = new THREE.PointLight(0xffa860, 0, 40, 1.6)
    light.position.set(0, -0.2, 0)
    body.add(light)
    // Little lies about on a steel deck to be blown off it.
    const dust = this.dust(this.world.groundColor, afloat ? 0.3 : 1)
    return new Lander(body, flame, light, dust, groundHeight(x, z))
  }

  dust(color: THREE.ColorRepresentation, pressureScale = 1): LandingDust {
    const w = this.world.w
    const d = new LandingDust({ color, pressureKPa: w.airless ? 0 : w.pressureKPa * pressureScale, gravity: w.gravity, water: afloat })
    this.group.add(d.group)
    this.dusts.push(d)
    return d
  }

  /** An additive glow sprite. */
  glow(color: THREE.ColorRepresentation, size: number, x: number, y: number, z: number, opacity = 1): THREE.Sprite {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTexture(), color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }))
    s.scale.setScalar(size)
    s.position.set(x, y, z)
    this.group.add(s)
    return s
  }

  light(color: THREE.ColorRepresentation, x: number, y: number, z: number, distance = 30): THREE.PointLight {
    const l = new THREE.PointLight(color, 0, distance, 1.6)
    l.position.set(x, y, z)
    this.group.add(l)
    return l
  }

  /** A pool of short-lived soft sprites: sparks, smoke, signal pulses. */
  particles(n: number, color: THREE.ColorRepresentation, additive: boolean): Particles {
    const p = new Particles(n, color, additive)
    this.group.add(p.group)
    return p
  }

  /** On-screen px of 1 m at unit distance, for the dust's point sizes. */
  pxPerMetre(): number { return this.stage.pxPerMetre() }
}

class Lander {
  thrust = 0
  constructor(readonly body: THREE.Object3D, readonly flame: THREE.Mesh, readonly glow: THREE.PointLight, readonly dust: LandingDust, readonly floor: number) {}
  /** Put the lander `h` metres up with its engine at `thrust` (0–1); raises dust near the ground. */
  set(h: number, thrust: number, dt: number, px: number, light: number): void {
    this.body.position.y = this.floor + h
    this.thrust = thrust
    this.flame.visible = thrust > 0.02
    const flick = 0.85 + Math.random() * 0.3
    this.flame.scale.set(0.45 + thrust * 0.15, (0.5 + thrust * 1.1) * flick, 0.45 + thrust * 0.15)
    this.glow.intensity = thrust * 900 * flick
    const near = 0.6 * thrust * THREE.MathUtils.clamp(1 - h / 22, 0, 1)
    this.dust.update(dt, near, new THREE.Vector2(this.body.position.x, this.body.position.z), px, light)
  }
}

class Particles {
  readonly group = new THREE.Group()
  private items: { s: THREE.Sprite; v: THREE.Vector3; life: number; max: number; grow: number; a: number }[] = []
  private free: THREE.Sprite[] = []
  constructor(n: number, readonly color: THREE.ColorRepresentation, readonly additive: boolean) {
    for (let i = 0; i < n; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTexture(), color, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending }))
      s.visible = false
      this.group.add(s)
      this.free.push(s)
    }
  }
  emit(at: THREE.Vector3, v: THREE.Vector3, size: number, life: number, grow = 0, a = 1): void {
    const s = this.free.pop()
    if (!s) return
    s.position.copy(at)
    s.scale.setScalar(size)
    s.visible = true
    this.items.push({ s, v: v.clone(), life: 0, max: life, grow, a })
  }
  update(dt: number, gravity = 0, drag = 0): void {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const p = this.items[i]
      p.life += dt
      if (p.life >= p.max) {
        p.s.visible = false
        this.free.push(p.s)
        this.items.splice(i, 1)
        continue
      }
      p.v.y -= gravity * dt
      p.v.multiplyScalar(Math.exp(-drag * dt))
      p.s.position.addScaledVector(p.v, dt)
      p.s.scale.addScalar(p.grow * dt)
      const u = p.life / p.max
      ;(p.s.material as THREE.SpriteMaterial).opacity = p.a * Math.min(1, p.life / 0.15) * (1 - u)
    }
  }
}

const ease = (u: number) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u))
const clamp01 = (u: number) => Math.min(1, Math.max(0, u))

/**
 * A powered descent: from `from` metres up, slowing hard near the ground, touching down at
 * `at` seconds after `start`. Returns height and thrust.
 */
function descent(t: number, start: number, dur: number, from: number): [number, number] {
  const u = clamp01((t - start) / dur)
  if (u >= 1) return [0, Math.max(0, 1 - (t - start - dur) / 0.6) * 0.6]
  const h = from * Math.pow(1 - u, 2.2)
  return [h, u < 0.15 ? 0.5 : 1]
}

/** Mixers of the rigged figures in the current scene, advanced every frame. */
const mixers = new Set<THREE.AnimationMixer>()

/**
 * Play a figure's rigged action (`<Model>_<action>` from crew.glb), cross-fading from the one it
 * was doing. Returns false while the model has no such clip, so the caller can fake it.
 */
function act(o: THREE.Object3D, action: string, once = false): boolean {
  const model = o.userData.model as string | undefined
  const clip = model ? modelClip(model, action) : null
  if (!clip) return false
  if (o.userData.action === action) return true
  let mixer = o.userData.mixer as THREE.AnimationMixer | undefined
  if (!mixer) {
    mixer = new THREE.AnimationMixer(o)
    o.userData.mixer = mixer
    mixers.add(mixer)
  }
  const next = mixer.clipAction(clip)
  next.reset()
  if (once) { next.setLoop(THREE.LoopOnce, 1); next.clampWhenFinished = true }
  const prev = o.userData.current as THREE.AnimationAction | undefined
  next.play()
  if (prev) prev.crossFadeTo(next, 0.3, false)
  o.userData.current = next
  o.userData.action = action
  return true
}

/** A rigged figure's right hand (bone `<Model>_Hand_R`), to hold a prop, or null on a static model. */
function hand(o: THREE.Object3D): THREE.Object3D | null {
  return o.getObjectByName(`${o.userData.model}_Hand_R`) ?? null
}

/** Hold `prop` in the figure's right hand (`at`: from the wrist; the default is the palm), or leave it where it is if the figure has no rig. */
function hold(o: THREE.Object3D, prop: THREE.Object3D, at: [number, number, number] = [0.02, -0.075, 0.05]): void {
  const h = hand(o)
  if (!h) return
  // Bones are in the model's own units; undo the figure's scale so the prop stays life-size.
  h.add(prop)
  prop.position.set(...at)
  prop.scale.divideScalar(o.scale.x || 1)
}

/**
 * Hide everything of `o` above a horizontal plane (world y = the plane's `constant`), so a
 * building can be shown going up. The materials are shared with the map, so this clips copies.
 */
function clipAbove(o: THREE.Object3D): THREE.Plane {
  const cut = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0)
  o.traverse(c => {
    const m = c as THREE.Mesh
    if (!m.isMesh) return
    const one = (x: THREE.Material) => {
      const c2 = x.clone()
      c2.clippingPlanes = [cut]
      c2.clipShadows = true
      return c2
    }
    m.material = Array.isArray(m.material) ? m.material.map(one) : one(m.material)
  })
  return cut
}

/** Walk (or stand) a figure: its rigged Walk/Idle, else a small bob and sway on the static model. */
function walk(o: THREE.Object3D, base: number, t: number, moving: boolean, gait = 'Walk'): void {
  if (act(o, moving ? gait : 'Idle')) {
    o.position.y = base
    return
  }
  o.position.y = base + (moving ? Math.abs(Math.sin(t * 6)) * 0.06 : 0)
  o.rotation.z = moving ? Math.sin(t * 6) * 0.05 : 0
}

// ── Scenes ──────────────────────────────────────────────────────────────────

const ZERO = new THREE.Vector2()

const SCENES: Record<string, SceneFn> = {
  // A lander shuttles down, waits, and lifts off again (transport, uplift and anything that flies).
  shuttle: k => {
    k.building('outpost', 22, -30, 0.5)
    const l = k.lander(-4, -12)
    const P = 13
    return {
      cam: { pos: [4, 3.5, 16], look: [-3, 6, -12], width: 36 },
      still: 6.5,
      update(t, dt) {
        const c = t % P
        let h: number, th: number
        if (c < 5) [h, th] = descent(c, 0, 5, 90)
        else if (c < 8.5) { h = 0; th = 0 }
        else { const u = c - 8.5; h = 2 * u * u * u + 3 * u * u; th = 1 }
        if (c >= 8.5 && c < 8.6) l.dust.kick(1.6)
        l.set(h, th, dt, k.pxPerMetre(), 1)
      },
    }
  },

  // The recon team lands: its humanoid robot walks out from behind the lander, then a crew member follows.
  recon: k => {
    const l = k.lander(-12, -26, 0.6)
    const rover = k.robot(-10, -26, 0)
    const crew = k.astronaut(-10, -23, 0.4)
    const crewY = crew.position.y
    rover.visible = crew.visible = false
    return {
      cam: { pos: [3, 2.4, 9], look: [-4, 3, -16], width: 24 },
      still: 11,
      update(t, dt) {
        const [h, th] = descent(t, 0, 4.5, 80)
        l.set(h, th, dt, k.pxPerMetre(), 1)
        if (t > 4.5 && t < 4.55) l.dust.kick(1.2)
        // The robot walks out at 5.5 s, toward the camera.
        const ur = ease(clamp01((t - 5.5) / 5))
        rover.visible = t > 5.5
        rover.position.set(-10 + ur * 9, 0, -26 + ur * 15)
        walk(rover, groundHeight(rover.position.x, rover.position.z), t, ur > 0 && ur < 1)
        rover.rotation.y = 0.7 - ur * 0.4
        // A crew member follows at 7 s and stops to look at the hills.
        const uc = clamp01((t - 7) / 5)
        crew.visible = t > 7
        crew.position.x = -9 + uc * 5.5
        crew.position.z = -23 + uc * 15
        walk(crew, crewY + 0, t, uc > 0 && uc < 1)
        crew.position.y += groundHeight(crew.position.x, crew.position.z) - crewY
        crew.rotation.y = uc < 1 ? 0.35 : 0.35 - Math.min(1.1, (t - 12) * 0.4)
        if (t > 13) act(crew, 'Point', true)
        if (ur >= 1) act(rover, 'Scan')
      },
    }
  },

  // A recon team that comes by road: the rovers roll in and stop, a robot starts scanning and a crew member looks round.
  roadrecon: k => {
    const truck = k.model('Hauler', -24, -30, 1, 0)
    const pods = k.model('LoadPods', -24, -30, 1, 0)
    const robot = k.robot(0, -12, 0.5), crew = k.astronaut(4, -13, 0.2)
    const crewY = crew.position.y
    return {
      cam: { pos: [3, 2.4, 9], look: [-3, 2, -16], width: 24 },
      still: 9,
      update(t) {
        const u = ease(clamp01(t / 7))
        const x = -30 + u * 23, z = -34 + u * 15
        for (const o of [truck, pods]) {
          o.position.set(x, groundHeight(x, z), z)
          o.rotation.y = Math.atan2(23, 15)
        }
        robot.visible = crew.visible = t > 8
        const w = clamp01((t - 8) / 5)
        robot.position.x = -5 + w * 5
        robot.position.z = -15 + w * 4
        walk(robot, groundHeight(robot.position.x, robot.position.z), t, w > 0 && w < 1)
        if (w >= 1) act(robot, 'Scan')
        crew.position.x = -3 + w * 6
        crew.position.z = -17 + w * 4
        walk(crew, crewY, t, w > 0 && w < 1)
        crew.position.y += groundHeight(crew.position.x, crew.position.z) - crewY
        if (t > 14) act(crew, 'Point', true)
      },
    }
  },

  // The first lander touches down; its crew and robots carry the kit out, lay the pad, put up
  // the scaffold and build the outpost up ring by ring, welding each seam, then light it up.
  outpost: k => {
    const l = k.lander(-14, -16, 0.5)
    const sx = 6, sz = -19
    const gy = groundHeight(sx, sz)
    const base = k.building('outpost', sx, sz, -0.4)
    base.visible = false
    base.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(base)
    const top = box.max.y, bottom = box.min.y
    const r = Math.max(box.max.x - box.min.x, box.max.z - box.min.z) / 2
    const cut = clipAbove(base)
    cut.constant = bottom

    // The graded pad, and the scaffold round it.
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.15, r * 1.25, 0.3, 32), new THREE.MeshStandardMaterial({ color: new THREE.Color(k.world.w.palette.low).lerp(new THREE.Color(0x777777), 0.4), roughness: 0.95 }))
    pad.position.set(sx, gy + 0.05, sz)
    pad.receiveShadow = true
    pad.visible = false
    k.group.add(pad)
    const frameMat = new THREE.LineBasicMaterial({ color: 0xd8c27a, transparent: true, opacity: 0.85 })
    const frame = new THREE.Group()
    // As tall as the dome (the box also holds the antenna mast), standing on the ground.
    const fh = (top - bottom) * 0.7
    const ring = new THREE.EdgesGeometry(new THREE.CylinderGeometry(r * 1.05, r * 1.05, fh, 12, 4, true).translate(0, fh / 2, 0))
    frame.add(new THREE.LineSegments(ring, frameMat))
    frame.position.set(sx, gy, sz)
    frame.visible = false
    frame.scale.y = 0.001
    k.group.add(frame)

    // Kit crates the robots carry from the lander to the pad.
    const crateGeo = new THREE.BoxGeometry(0.7, 0.5, 0.5)
    const crateMat = new THREE.MeshStandardMaterial({ color: 0xd8d4cc, roughness: 0.6, metalness: 0.2 })
    const crate = () => { const c = new THREE.Mesh(crateGeo, crateMat); c.castShadow = true; return c }
    const bots = [k.robot(-11, -14, 1.2), k.robot(-12, -12, 1.2)]
    const carried = bots.map(b => { const c = crate(); hold(b, c, [0, 0.08, 0.04]); if (!c.parent) { b.add(c); c.position.set(0, 1.1, 0.4) } return c })
    const stack: THREE.Mesh[] = []
    const lead = k.astronaut(-4, -9, 0.6)
    const weld = k.astronaut(sx - r - 1.2, sz + 2.5, 1.4)
    const leadY = lead.position.y
    bots.forEach(b => (b.visible = false))
    weld.visible = false
    const sparks = k.particles(70, 0xffd28a, true)
    const fl = k.light(0xc8e2ff, 0, 0, 0, 18)
    const beacon = k.glow(0xff4a3a, 2, sx + r * 0.5, top + 1, sz + 1, 0)
    const beaconLight = k.light(0xff4a3a, sx + r * 0.5, top + 1, sz + 1, 20)
    const STEPS = 5
    return {
      cam: { pos: [-2, 4.5, 16], look: [-2, 5, -16], width: 40 },
      still: 15,
      update(t, dt) {
        const [h, th] = descent(t, 0, 5, 90)
        l.set(h, th, dt, k.pxPerMetre(), 1)
        if (t > 5 && t < 5.05) l.dust.kick(1.4)
        // 6–10 s: the robots walk out with the crates and set them down by the pad.
        bots.forEach((b, i) => {
          const u = clamp01((t - 6 - i * 0.7) / 3.5)
          b.visible = t > 6 + i * 0.7
          const tx = sx - r * 0.5 + i * 2.2, tz = sz + r + 1.2
          const x = -11 + u * (tx + 11), z = -14 + i * 2 + u * (tz + 14 - i * 2)
          b.position.x = x
          b.position.z = z
          b.rotation.y = u < 1 ? Math.atan2(tx + 11, tz + 14 - i * 2) : Math.PI
          if (u >= 1 && carried[i].visible) {
            carried[i].visible = false
            const c = crate()
            c.position.set(x + 0.6, groundHeight(x, z) + 0.25 + (i % 2) * 0, z + 0.4)
            k.group.add(c)
            stack.push(c)
          }
          if (u < 1) walk(b, groundHeight(x, z), t, u > 0)
          else if (!act(b, 'Work')) walk(b, groundHeight(x, z), t, false)
        })
        // The lead walks out and points at the site.
        const ul = clamp01((t - 5.6) / 2.5)
        lead.position.x = -4 + ul * 1.5
        walk(lead, leadY, t, ul > 0 && ul < 1)
        if (ul >= 1) act(lead, 'Point', true)
        // 9.5 s: the pad is graded (a puff of dust); 10 s: the scaffold goes up.
        pad.visible = t > 9.5
        frame.scale.y = Math.max(0.001, ease(clamp01((t - 10) / 1.5)))
        // 11.5–19 s: the outpost goes up in rings, each seam welded before the next.
        const ub = clamp01((t - 11.5) / 7.5)
        const step = Math.min(STEPS, Math.floor(ub * STEPS) + ease((ub * STEPS) % 1) * 0.999)
        base.visible = t > 11.5
        cut.constant = bottom + (top - bottom) * (ub >= 1 ? 1.02 : step / STEPS)
        weld.visible = t > 11
        const welding = ub > 0 && ub < 1 && (ub * STEPS) % 1 > 0.55
        if (!act(weld, welding ? 'Weld' : 'Idle')) walk(weld, groundHeight(weld.position.x, weld.position.z), t, false)
        const seam = new THREE.Vector3(sx + Math.cos(t * 1.7) * r * 0.9, cut.constant, sz + Math.abs(Math.sin(t * 1.7)) * r * 0.9)
        if (welding) for (let i = 0; i < 2; i++) sparks.emit(seam, new THREE.Vector3(k.rng.range(-2, 2), k.rng.range(0.5, 3.5), k.rng.range(-1, 2)), 0.25, 0.6)
        sparks.update(dt, k.world.w.gravity)
        fl.position.copy(seam)
        fl.intensity = welding ? 40 + Math.random() * 80 : 0
        // Done: the scaffold comes down and the beacon starts blinking.
        frameMat.opacity = 0.85 * (1 - clamp01((t - 19.5) / 1.5))
        frame.visible = t > 10 && frameMat.opacity > 0.01
        const on = t > 20 && (t * 1.1) % 1 < 0.25
        ;(beacon.material as THREE.SpriteMaterial).opacity = on ? 1 : 0
        beaconLight.intensity = on ? 120 : 0
      },
    }
  },

  // Medicine comes down beside the habitat; its windows glow.
  medical: k => {
    k.building('habitat', 12, -20, -0.25)
    k.building('outpost', 30, -34, 0.3)
    const l = k.lander(-10, -14, 0.3)
    const win = k.light(0xffc070, 12, 6, -12, 26)
    const crew = k.astronaut(4, -9, -0.6)
    const cy = crew.position.y
    return {
      cam: { pos: [2, 4.5, 22], look: [2, 5, -14], width: 44 },
      still: 8,
      update(t, dt) {
        const [h, th] = descent(t, 0.3, 5, 90)
        l.set(h, th, dt, k.pxPerMetre(), 1)
        if (t > 5.3 && t < 5.35) l.dust.kick(1.4)
        win.intensity = 60 + 20 * Math.sin(t * 1.3)
        // A medic hurries from the habitat toward the lander once it is down.
        const u = clamp01((t - 6) / 4)
        crew.position.x = 4 - u * 8
        crew.position.z = -9 - u * 3
        crew.rotation.y = -1.2
        walk(crew, cy, t * 1.3, u > 0 && u < 1)
      },
    }
  },

  // A dust wall swallows the outpost: the light goes brown, grit streams past, the mast beacon blinks.
  storm: k => {
    k.building('outpost', 6, -20, -0.3)
    k.building('habitat', -16, -26, 0.4)
    const l = k.lander(-30, -12, 0.2)
    l.set(0, 0, 0, k.pxPerMetre(), 1)
    const fog = k.stage.scene.fog as THREE.FogExp2
    const baseFog = fog.density
    const sun0 = k.world.sun.intensity
    const sea0 = 3
    const grit = k.particles(160, k.world.groundColor.clone().lerp(new THREE.Color(1, 1, 1), 0.15), false)
    const beacon = k.glow(0xff4a3a, 2.5, 13, groundHeight(6, -20) + 21, -18, 0)
    const bl = k.light(0xff4a3a, 13, groundHeight(6, -20) + 21, -18, 30)
    let carry = 0
    return {
      cam: { pos: [0, 4, 24], look: [-4, 6, -16], width: 50 },
      still: 6,
      update(t, dt) {
        const u = ease(clamp01(t / 4))
        fog.density = baseFog + u * (!k.air ? 0.01 : k.world.w.hazy || k.world.w.pressureKPa > 20 ? 0.012 : 0.03)
        k.world.sun.intensity = sun0 * (1 - 0.7 * u)
        // At sea the waves get up with the wind.
        k.world.sea?.set(sea0 + 7 * u)
        carry += dt * 70 * (0.3 + u)
        for (; carry >= 1; carry--) {
          const z = k.rng.range(-40, 16)
          grit.emit(new THREE.Vector3(-60, k.rng.range(0, 14), z), new THREE.Vector3(k.rng.range(28, 44), k.rng.range(-1, 1.5), k.rng.range(-2, 2)), k.rng.range(2, 7), 3, 3, 0.35)
        }
        grit.update(dt)
        const on = (t * 1.2) % 1 < 0.3
        ;(beacon.material as THREE.SpriteMaterial).opacity = on ? 1 : 0
        bl.intensity = on ? 160 : 0
      },
      dispose() { k.world.sea?.set(sea0) },
    }
  },

  // A probe streaks down from orbit and hits the ground beyond the stage.
  probe: k => {
    k.building('outpost', -30, -34, 0.4)
    const probe = k.place(buildProbe(), 0, 0, 4)
    const trail = k.glow(0xffd2a0, 1, 0, 0, 0, 0)
    const tail = k.particles(50, 0xffb070, true)
    const to = strike(14, -40), far = afloat ? 4 : 1
    const flash = k.glow(0xfff0d0, 1, to.x, to.y + 2, to.z, 0)
    const fl = k.light(0xffc080, to.x, to.y + 4, to.z, 120)
    const dust = k.dust(k.world.groundColor)
    dust.group.scale.setScalar(far)
    dust.group.position.set(to.x, to.y, to.z)
    const from = to.clone().add(new THREE.Vector3(66, 62, -60).multiplyScalar(far))
    const dir = to.clone().sub(from).normalize()
    probe.quaternion.setFromUnitVectors(Y_UP, dir.clone().negate())
    const P = 9
    return {
      cam: { pos: [-6, 4, 22], look: [4, 10, -30], width: 60 },
      still: 2.2,
      update(t, dt) {
        const c = t % P
        const u = clamp01(c / 2.6)
        probe.visible = c < 2.6
        probe.position.lerpVectors(from, to, u * u)
        trail.position.copy(probe.position).addScaledVector(dir, -2)
        trail.scale.setScalar(6 * far)
        if (c < 2.6) for (let i = 0; i < 2; i++) tail.emit(probe.position.clone().addScaledVector(dir, -k.rng.range(1, 5) * far), new THREE.Vector3(), 2.2 * far, 0.5, -2 * far, 0.7)
        tail.update(dt)
        ;(trail.material as THREE.SpriteMaterial).opacity = c < 2.6 ? 0.9 : 0
        const f = c > 2.6 ? Math.max(0, 1 - (c - 2.6) / 1.2) : 0
        flash.scale.setScalar((6 + 30 * f) * far)
        ;(flash.material as THREE.SpriteMaterial).opacity = f
        fl.intensity = f * 6000
        if (c >= 2.6 && c - dt < 2.6) dust.kick(2.5)
        dust.update(dt, 0, ZERO, k.pxPerMetre() * far, 1)
      },
    }
  },

  // The construction site: the crane swings, the new building rises out of its frame, welding sparks fly.
  build: k => {
    k.building('outpost', -26, -26, 0.5)
    const mast = k.model('CraneMast', 10, -22, BUILDING_M)
    const jib = k.model('CraneJib', 10, -22, BUILDING_M)
    const site = k.building('habitat', -2, -16, 0.1)
    const cut = clipAbove(site)
    const rover = k.rover(8, -8, -0.8)
    const worker = k.robot(-9, -9, 0.9)
    act(worker, 'Work')
    const sparks = k.particles(60, 0xffd28a, true)
    const fl = k.light(0xbfdcff, 0, 0, 0, 16)
    const y0 = site.position.y
    const top = 0.44 * BUILDING_M
    const P = 14
    void mast
    return {
      cam: { pos: [-4, 6, 22], look: [2, 6, -16], width: 46 },
      still: 6,
      update(t, dt) {
        const c = t % P
        const u = clamp01(c / 11)
        const h = y0 + 0.5 + u * top
        cut.constant = h
        jib.rotation.y = Math.sin(t * 0.25) * 0.8 - 0.6
        const at = new THREE.Vector3(-2 + Math.sin(t * 0.7) * 8, h, -16 + 5)
        if (u < 1 && k.rng.chance(0.6)) {
          for (let i = 0; i < 2; i++) sparks.emit(at, new THREE.Vector3(k.rng.range(-3, 3), k.rng.range(1, 5), k.rng.range(0, 3)), 0.35, 0.7)
        }
        sparks.update(dt, k.world.w.gravity)
        fl.position.copy(at)
        fl.intensity = u < 1 ? 50 + Math.random() * 90 : 0
        rover.position.x = 8 + Math.sin(t * 0.3) * 2
      },
    }
  },

  // Colonists talking outside the habitat.
  people: k => {
    k.building('habitat', -6, -22, 0.15)
    k.building('greenhouse', 18, -26, -0.3)
    k.rover(-20, -12, 0.9)
    const spots: [number, number, number][] = [[-2.2, -6, 0.5], [0, -7.2, -0.2], [2.2, -6.2, -0.7], [-0.4, -4.6, 3]]
    const crew = spots.map(([x, z, r]) => k.astronaut(x, z, r))
    const walker = k.astronaut(12, -10, -1.4)
    const wy = walker.position.y
    return {
      cam: { pos: [0.6, 1.9, 6.5], look: [0, 1.7, -8], width: 13 },
      still: 4,
      update(t) {
        crew.forEach((c, i) => {
          c.rotation.y = spots[i][2] + Math.sin(t * 0.6 + i * 2) * 0.18
          if (!act(c, i === 3 ? 'Idle' : 'Talk')) c.rotation.z = Math.sin(t * 0.9 + i) * 0.015
        })
        const u = (t * 0.06) % 1
        walker.position.x = 12 - u * 30
        walker.position.z = -10 - u * 4
        walk(walker, wy, t, true)
      },
    }
  },

  // A find in the rock: a glowing ice vein, scanned by a crew member with a robot behind.
  discovery: k => {
    const g = new THREE.Group()
    const crystal = new THREE.MeshStandardMaterial({ color: 0x9ff4ff, emissive: 0x3fd8ff, emissiveIntensity: 1.2, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.9 })
    const cg = new THREE.OctahedronGeometry(1, 0)
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(cg, crystal)
      const a = k.rng.range(-0.6, 0.6)
      m.position.set(k.rng.range(-1.5, 1.5), k.rng.range(0, 0.4), k.rng.range(-0.5, 0.5))
      m.scale.set(k.rng.range(0.12, 0.25), k.rng.range(0.4, 1.1), k.rng.range(0.12, 0.25))
      m.rotation.set(k.rng.range(-0.3, 0.3), k.rng.range(0, 3), a)
      g.add(m)
    }
    g.position.set(1, groundHeight(1, -7), -7)
    k.group.add(g)
    if (afloat) {
      // Brought up from the sea floor: it lies in the open skip it was hauled in.
      const steel = new THREE.MeshStandardMaterial({ color: 0xd87a2a, roughness: 0.6, metalness: 0.25 })
      for (const [w, h, d, x, y, z] of [[6.4, 0.16, 3.6, 1, 0.1, -7.4], [6.4, 0.5, 0.12, 1, 0.3, -5.6], [6.4, 0.9, 0.12, 1, 0.5, -9.2], [0.12, 0.7, 3.6, -2.2, 0.4, -7.4], [0.12, 0.7, 3.6, 4.2, 0.4, -7.4]]) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), steel)
        b.position.set(x, y, z)
        b.castShadow = b.receiveShadow = true
        k.group.add(b)
      }
      g.position.y = 0.2
      g.scale.setScalar(0.85)
    }
    // The split boulder the vein shows in.
    const rockMat = new THREE.MeshStandardMaterial({ color: afloat ? new THREE.Color(0x4a3a32) : new THREE.Color(k.world.w.palette.low).lerp(new THREE.Color(k.world.w.palette.mid), 0.3), roughness: 0.95, flatShading: true })
    for (const [x, sx] of [[-1.6, 1.8], [3.4, 2.2]] as const) {
      const r = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 0), rockMat)
      if (afloat) { r.scale.set(sx * 0.6, 0.75, 0.9); r.position.set(x < 0 ? -0.9 : 3, 0.55, -7.8) } else { r.scale.set(sx, 1.3, 1.6); r.position.set(x, groundHeight(x, -8) + 0.4, -8) }
      r.castShadow = r.receiveShadow = true
      k.group.add(r)
    }
    const glow = k.glow(0x7fe8ff, 6, 1, g.position.y + 0.6, -6.6, 0.5)
    const gl = k.light(0x6fdcff, 1, g.position.y + 1, -6, 18)
    const crew = k.astronaut(-2.6, -5, 0.9)
    const bot = k.robot(-6, -10, 0.7)
    const scan = k.glow(0xff6a4a, 0.5, -1.9, crew.position.y + 1.1, -4.6, 1)
    // A hand scanner: a small grey box with the blinking light on it.
    const scanner = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.16, 0.05), new THREE.MeshStandardMaterial({ color: 0x5a6068, metalness: 0.5, roughness: 0.4 }))
    scan.scale.setScalar(0.25)
    k.group.remove(scan)
    scanner.add(scan)
    scan.position.set(0, 0.06, 0.04)
    hold(crew, scanner)
    if (!scanner.parent) { scanner.position.set(-1.9, crew.position.y + 1.1, -4.6); k.group.add(scanner) }
    return {
      cam: { pos: [1.5, 2.2, 5.5], look: [0, 1, -7], width: 12 },
      still: 2,
      update(t) {
        act(crew, 'Kneel', true)
        act(bot, 'Scan')
        const p = 0.5 + 0.5 * Math.sin(t * 2.2)
        crystal.emissiveIntensity = 0.8 + 0.8 * p
        gl.intensity = 40 + 50 * p
        ;(glow.material as THREE.SpriteMaterial).opacity = 0.35 + 0.35 * p
        ;(scan.material as THREE.SpriteMaterial).opacity = (t * 2) % 1 < 0.5 ? 1 : 0.2
      },
    }
  },

  // An EVA repair at a broken generator: torch sparks, flicker and smoke.
  repair: k => {
    const gen = k.building('reactor', 4, -17, -0.3, 10)
    k.building('solar', -18, -26, 0.2)
    k.rover(-7, -13, 0.6)
    const crew = k.astronaut(-0.6, -11, 1.2)
    act(crew, 'Weld')
    const at = new THREE.Vector3(0.4, crew.position.y + 1.1, -11.6)
    const torch = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.3, 8).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x3a3e44, metalness: 0.6, roughness: 0.4 }))
    const tip = new THREE.Object3D()
    tip.position.z = 0.17
    torch.add(tip)
    hold(crew, torch)
    torch.rotation.x = 1.0 // with the arm raised to weld, the tip points ahead
    const sparks = k.particles(80, 0xffe2a0, true)
    const smoke = k.particles(24, 0x4a4440, false)
    const fl = k.light(0xc8e2ff, at.x, at.y, at.z, 14)
    let sm = 0
    void gen
    return {
      cam: { pos: [-2, 2.4, 3], look: [1, 1.8, -14], width: 15 },
      still: 2.5,
      update(t, dt) {
        const burst = (t % 3) < 2.1
        if (torch.parent) { tip.getWorldPosition(at); fl.position.copy(at) }
        if (burst) for (let i = 0; i < 3; i++) sparks.emit(at, new THREE.Vector3(k.rng.range(-2.5, 2.5), k.rng.range(0.5, 4), k.rng.range(-1, 2.5)), 0.12, 0.6)
        sparks.update(dt, k.world.w.gravity)
        fl.intensity = burst ? 20 + Math.random() * 50 : 0
        sm += dt * 3
        for (; sm >= 1; sm--) smoke.emit(new THREE.Vector3(5 + k.rng.range(-1, 1), groundHeight(4, -17) + 3.5, -17), new THREE.Vector3(k.air ? 0.6 : 0, k.air ? 1.2 : 2.5, 0), 1.2, 4, k.air ? 1.2 : 0.4, 0.5)
        smoke.update(dt)
      },
    }
  },

  // A humanoid survey robot patrols the outpost, its visor glowing.
  robot: k => {
    k.building('outpost', -22, -30, 0.4)
    k.rover(10, -16, -0.6)
    const r = k.robot(-6, -6, Math.PI / 2)
    return {
      cam: { pos: [0, 1.4, 6], look: [0, 1.1, -6], width: 11, height: 3.6 },
      still: 8.2,
      update(t) {
        const s = Math.sin(t * 0.3)
        const x = s * 4
        const dir = Math.cos(t * 0.3) >= 0 ? 1 : -1
        r.position.x = x
        // Turns round at each end of its beat.
        r.rotation.y = dir > 0 ? Math.PI / 2 : -Math.PI / 2
        const moving = Math.abs(Math.cos(t * 0.3)) > 0.15
        if (moving || !act(r, 'Scan')) walk(r, groundHeight(x, -6), t * 0.8, moving)
      },
    }
  },

  // The dish calls the ark: signal pulses rise toward a bright point crossing the sky.
  request: k => {
    const tower = k.building('commtower', 4, -16, -0.6, 16)
    k.building('outpost', -18, -26, 0.4)
    const ark = k.glow(0xfff6e0, 2.5, 0, 0, 0, 1)
    const pulses = k.particles(12, 0x9fdcff, true)
    const dish = new THREE.Vector3(tower.position.x + 1, tower.position.y + 17, tower.position.z)
    let next = 0
    return {
      cam: { pos: [-3, 3, 22], look: [2, 12, -16], width: 40 },
      still: 3,
      update(t, dt) {
        const u = (t * 0.03) % 1
        ark.position.set(-160 + u * 320, 140 + Math.sin(u * Math.PI) * 30, -300)
        ark.scale.setScalar(5 + Math.sin(t * 7) * 0.6)
        if (t >= next) {
          next = t + 0.7
          const v = ark.position.clone().sub(dish).normalize().multiplyScalar(60)
          pulses.emit(dish, v, 1.2, 3, 2.5, 0.9)
        }
        pulses.update(dt)
      },
    }
  },

  // A solar flare: the sun swells, its light floods the outpost and the crew heads for shelter.
  flare: k => {
    k.building('outpost', -8, -10, -0.3)
    k.building('habitat', 6, -6, 0.9)
    const crew = k.astronaut(4, -16, -0.9)
    const bloom = k.glow(0xfff0c8, 60, 0, 0, 0, 0)
    const cy = crew.position.y
    const sun0 = k.world.sun.intensity
    const hemi0 = k.world.hemi.intensity
    return {
      cam: { pos: [36, 4.5, -64], look: [-12, 8, -6], width: 60 },
      sun: [-0.72, 0.2, 0.66],
      still: 2.2,
      update(t) {
        const p = Math.pow(0.5 + 0.5 * Math.sin(t * 1.1 - 1.5), 2)
        bloom.position.set(36 - 0.72 * 300, 4.5 + 0.2 * 300, -64 + 0.66 * 300)
        bloom.scale.setScalar(70 + 140 * p)
        ;(bloom.material as THREE.SpriteMaterial).opacity = 0.15 + 0.35 * p
        k.world.sky.uniforms.uFlare.value = p
        k.world.sun.intensity = sun0 * (1 + 1.8 * p)
        k.world.hemi.intensity = hemi0 * (1 + 0.8 * p)
        const u = (t * 0.08) % 1
        crew.position.x = 4 - u * 10
        crew.position.z = -16 + u * 8
        crew.rotation.y = -0.9
        walk(crew, cy, t * 1.5, true, 'Run')
      },
      dispose() { k.world.sky.uniforms.uFlare.value = 0 },
    }
  },

  // The mine on an asteroid: the ship anchored on the rock, robots at the boxes, and the rail throwing one box after another at the stars.
  mining: k => {
    const M = 6
    const ship = k.model('Miner', -3, -12, M, 1.25)
    ship.position.y = groundHeight(-3, -12) + 0.72 * M
    // Nose up a little, so that the rail points clear of the hills.
    ship.rotation.set(0, 1.25, 0)
    ship.rotateX(-0.12)
    ship.updateMatrixWorld(true)
    for (const [x, z, r] of [[9, 3, 0.4], [11.4, 2.2, 1.1], [10.2, 5.4, 0.1], [-16, 1, 0.8]] as const) k.model('OreBox', x, z, 2, r).position.y += 0.9
    k.robot(7, 5, 1.2)
    k.robot(13.4, 4.4, -1.4)
    const from = ship.localToWorld(new THREE.Vector3(0, 0.36, -0.8)), to = ship.localToWorld(new THREE.Vector3(0, 0.36, 3))
    const dir = to.clone().sub(from).normalize()
    const box = k.model('OreBox', 0, 0, 1.15)
    const lamp = k.glow(0xff5040, 1.6, 0, 0, 0, 1)
    const spark = k.particles(24, 0xffb060, true)
    const P = 3.4, len = to.distanceTo(from)
    return {
      cam: { pos: [5, 4.4, 26], look: [3, 6, -8], width: 48, height: 17 },
      sun: [-0.5, 0.42, 0.75],
      still: 1.5,
      update(t, dt) {
        const c = t % P, d = c < 0.7 ? 0 : 26 * (c - 0.7) ** 2
        box.position.copy(from).addScaledVector(dir, d)
        box.quaternion.copy(ship.quaternion)
        lamp.position.copy(box.position).y += 1
        ;(lamp.material as THREE.SpriteMaterial).opacity = Math.sin(t * 9) > 0 ? 1 : 0.25
        if (c > 0.7 && d < len) spark.emit(box.position.clone(), new THREE.Vector3(k.rng.range(-2, 2), k.rng.range(-2, 2), k.rng.range(-2, 2)), 0.7, 0.4, -1, 0.7)
        spark.update(dt)
      },
    }
  },

  // A meteorite falls beyond the outpost; the fresh crater glows and smokes.
  impact: k => {
    k.building('outpost', -10, -18, 0.3)
    const to = strike(18, -48), far = afloat ? 4 : 1
    const from = to.clone().add(new THREE.Vector3(-98, 160, -112).multiplyScalar(far * 0.8 + 0.2))
    const dir = to.clone().sub(from).normalize()
    const head = k.glow(0xffe0b0, 5 * far, 0, 0, 0, 0)
    const tail = k.particles(60, 0xffa050, true)
    const flash = k.glow(0xfff0d0, 1, to.x, to.y + 3, to.z, 0)
    const fl = k.light(0xff9a50, to.x, to.y + 4, to.z, 160)
    const crater = k.glow(0xff6a20, 9, to.x, to.y + 0.8, to.z, 0)
    const smoke = k.particles(30, afloat ? 0xe4edf2 : 0x3a3430, false)
    const dust = k.dust(k.world.groundColor, 2)
    dust.group.scale.setScalar(far)
    dust.group.position.copy(to)
    const P = 10
    let sm = 0
    return {
      cam: { pos: [-6, 4, 22], look: [2, 12, -30], width: 70 },
      still: 2.0,
      update(t, dt) {
        const c = t % P
        const u = clamp01(c / 2.2)
        const flying = c < 2.2
        head.position.lerpVectors(from, to, u)
        ;(head.material as THREE.SpriteMaterial).opacity = flying ? 1 : 0
        if (flying) for (let i = 0; i < 3; i++) tail.emit(head.position.clone().addScaledVector(dir, -k.rng.range(0, 4) * far), new THREE.Vector3(k.rng.range(-1, 1), k.rng.range(-1, 1), k.rng.range(-1, 1)), 3.5 * far, 0.6, -3 * far, 0.8)
        tail.update(dt)
        const f = c > 2.2 ? Math.max(0, 1 - (c - 2.2) / 1.4) : 0
        flash.scale.setScalar((10 + 70 * f) * far)
        ;(flash.material as THREE.SpriteMaterial).opacity = f
        fl.intensity = c > 2.2 ? 9000 * f + 1500 * Math.max(0, 1 - (c - 2.2) / 7) : 0
        ;(crater.material as THREE.SpriteMaterial).opacity = c > 2.2 && !afloat ? Math.max(0, 1 - (c - 2.2) / 7) : 0
        if (c >= 2.2 && c - dt < 2.2) dust.kick(3)
        dust.update(dt, 0, ZERO, k.pxPerMetre() * far, 1)
        if (c > 2.4) {
          sm += dt * 4
          for (; sm >= 1; sm--) smoke.emit(new THREE.Vector3(to.x + k.rng.range(-3, 3) * far, to.y + 2, to.z), new THREE.Vector3(k.air ? 1.5 : 0, k.air ? 5 : 9, 0).multiplyScalar(far), 5 * far, 5, (k.air ? 4 : 1.5) * far, 0.55)
        }
        smoke.update(dt)
      },
    }
  },
}

/** The mine on an asteroid is the same whatever planet the colony is on. */
const ASTEROID: StageWorld = {
  id: 'asteroid', gravity: 0.0002, pressureKPa: 0, airless: true, style: 'lunar',
  palette: { low: '#3b3631', mid: '#5d554b', high: '#80776a', ice: '#a9a59c', atmosphere: [0, 0, 0] },
}

/** Dialog kinds with no scene of their own borrow one. */
const ALIAS: Record<string, string> = { crowd: 'people', study: 'discovery', next: 'robot', pioneer: 'recon', stormnew: 'storm', migrate: 'shuttle', airlift: 'shuttle', uplift: 'shuttle', transport: 'shuttle', rescue: 'shuttle' }

export function stageKind(kind: string): string {
  const k = ALIAS[kind] ?? kind
  return SCENES[k] ? k : 'shuttle'
}

// ── The stage ───────────────────────────────────────────────────────────────

export interface StageOptions {
  /** Low quality: 1× pixels, no shadows, ~24 fps. */
  low: boolean
  /** Hold one still frame instead of animating. */
  still: boolean
}

export class EventStage {
  readonly canvas: HTMLCanvasElement
  readonly scene = new THREE.Scene()
  private renderer: THREE.WebGLRenderer
  private camera = new THREE.PerspectiveCamera(30, 3, 0.3, 4000)
  private world: World | null = null
  private actors = new THREE.Group()
  private built: Built | null = null
  private kit: Kit | null = null
  private key = ''
  private t = 0
  private last = 0
  private raf = 0
  private shadows = 0
  private opts: StageOptions = { low: false, still: false }
  private camBase = { pos: new THREE.Vector3(), look: new THREE.Vector3(), width: 40, height: 0 }

  constructor() {
    this.canvas = document.createElement('canvas')
    this.canvas.className = 'stage3d'
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: false, powerPreference: 'low-power' })
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.05
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.localClippingEnabled = true
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    this.scene.add(this.actors)
  }

  /** Put the scene for `kind` on `world` into `host` (the dialog's art strip). */
  mount(host: HTMLElement, kind: string, world: StageWorld, opts: StageOptions): void {
    const k = stageKind(kind)
    const shadows = opts.low ? 0 : 1024
    if (k === 'mining') world = ASTEROID
    const key = `${k}|${world.id}|${shadows}|${opts.still}`
    host.appendChild(this.canvas)
    this.opts = opts
    if (key !== this.key) {
      if (!this.world || this.world.w.id !== world.id || this.shadows !== shadows) {
        if (this.world) {
          this.scene.remove(this.world.group)
          this.world.dispose()
        }
        this.shadows = shadows
        this.renderer.shadowMap.enabled = shadows > 0
        this.world = new World(world, shadows)
        this.scene.add(this.world.group)
      }
      this.cast(k)
      this.key = key
    }
    this.resize()
    if (opts.still) {
      this.stop()
      this.renderAt(this.built!.still)
    } else if (!this.raf) {
      this.last = performance.now()
      this.raf = requestAnimationFrame(this.frame)
    }
  }

  /** Stop drawing (the dialog closed). The scene is kept for the next one. */
  stop(): void {
    if (this.raf) cancelAnimationFrame(this.raf)
    this.raf = 0
  }

  /** For the dust's point sizes: drawn at half the map's size, as the dialog's view is much closer. */
  pxPerMetre(): number {
    return 0.5 * this.canvas.height / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2))
  }

  private cast(kind: string): void {
    const w = this.world!
    // Clear the last scene's actors (the models' geometry and materials are shared with the map; only our own are freed).
    this.built?.dispose?.()
    for (const d of this.kit?.dusts ?? []) d.dispose()
    for (const m of mixers) m.stopAllAction()
    mixers.clear()
    this.scene.remove(this.actors)
    this.actors = new THREE.Group()
    this.scene.add(this.actors)
    w.sun.intensity = w.w.airless ? 3.4 : w.w.hazy ? 1.2 : 2.7
    w.hemi.intensity = w.look.ambient
    w.sky.uniforms.uFlare.value = 0
    this.scene.fog = new THREE.FogExp2(w.look.horizon.getHex(), w.look.fog)
    this.kit = new Kit(this.actors, w, this)
    this.built = SCENES[kind](this.kit)
    const c = this.built.cam
    this.camBase.pos.set(...c.pos)
    this.camBase.look.set(...c.look)
    this.camBase.width = c.width
    this.camBase.height = c.height ?? c.width / 3.2
    this.t = 0
    // Shadow box follows the action.
    const sun = this.built.sun ? new THREE.Vector3(...this.built.sun).normalize() : SUN_DIR
    w.sky.uniforms.uSunDir.value.copy(sun)
    w.sun.target.position.copy(this.camBase.look).setY(0)
    w.sun.position.copy(w.sun.target.position).addScaledVector(sun, 120)
  }

  private resize(): void {
    const host = this.canvas.parentElement
    if (!host) return
    const wpx = Math.max(1, host.clientWidth), hpx = Math.max(1, host.clientHeight)
    const ratio = this.opts.low ? 1 : Math.min(2, window.devicePixelRatio || 1)
    this.renderer.setPixelRatio(ratio)
    const size = this.renderer.getSize(new THREE.Vector2())
    if (size.x !== wpx || size.y !== hpx) this.renderer.setSize(wpx, hpx, false)
    this.camera.aspect = wpx / hpx
    // Keep the scene's width in frame whatever the strip's shape; a taller strip shows more sky and ground.
    const dist = this.camBase.pos.distanceTo(this.camBase.look)
    const hfov = 2 * Math.atan(this.camBase.width / 2 / dist)
    const vfov = Math.max(2 * Math.atan(Math.tan(hfov / 2) / this.camera.aspect), 2 * Math.atan(this.camBase.height / 2 / dist))
    this.camera.fov = THREE.MathUtils.radToDeg(vfov)
    this.camera.updateProjectionMatrix()
  }

  private renderAt(t: number): void {
    // Run the scene up to its still in steps so dust and particles are mid-flight.
    let s = 0
    this.t = 0
    while (s < t) {
      const dt = Math.min(1 / 30, t - s)
      s += dt
      this.step(s, dt)
    }
    this.draw()
  }

  private step(t: number, dt: number): void {
    this.t = t
    this.world!.sea?.update(dt)
    this.built!.update(t, dt)
    for (const m of mixers) m.update(dt)
    // A slow drift across the scene.
    const drift = Math.sin(t * 0.08) * 1.2
    this.camera.position.copy(this.camBase.pos).add(new THREE.Vector3(drift, Math.sin(t * 0.11) * 0.15, 0))
    this.camera.lookAt(this.camBase.look.x + drift * 0.4, this.camBase.look.y, this.camBase.look.z)
  }

  private draw(): void {
    this.renderer.render(this.scene, this.camera)
  }

  private frame = (now: number): void => {
    this.raf = 0
    if (!this.canvas.isConnected || !this.canvas.offsetParent) return
    this.raf = requestAnimationFrame(this.frame)
    const dt = (now - this.last) / 1000
    // Low quality: about 24 frames a second.
    if (this.opts.low && dt < 1 / 26) return
    this.last = now
    this.resize()
    this.step(this.t + Math.min(dt, 0.1), Math.min(dt, 0.1))
    this.draw()
  }
}

let stage: EventStage | null = null
let failed = false

/** The shared stage, or null if this device has no WebGL. */
export function eventStage(): EventStage | null {
  if (stage || failed) return stage
  try {
    stage = new EventStage()
  } catch (e) {
    console.warn('event stage unavailable', e)
    failed = true
  }
  return stage
}

/** True while an event scene is on screen (the map behind it can draw less often). */
export function stageShowing(): boolean {
  return !!stage && stage.canvas.isConnected && !!stage.canvas.offsetParent
}
