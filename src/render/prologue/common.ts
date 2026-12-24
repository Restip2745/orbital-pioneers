import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { buildModules, buildShip } from '../models'
import { MODULE_MAP } from '../../data/modules'
import { cloneModel, modelClip } from '../assets'
import { buildNebula, buildStars } from '../sky'
import { SURFACE_UV, surfaceMaterial } from '../surfaces'

/**
 * Shared pieces of the prologue's sets (src/render/prologue): the ark with its cruise stage,
 * engine plumes, rigged figures, glows and vapour.
 *
 * Each set is its own three.js scene, drawn by PrologueStage. Everything stands far from the
 * world's origin (see ROOT): once a game has run, the shared shaders darken whatever lies in
 * the shadow of a unit sphere there (nightLights.ts).
 */

export const ROOT = new THREE.Vector3(0, 4000, 0)

/** Where the camera is for a moment of a shot, in the set's own frame. */
export interface View {
  pos: THREE.Vector3
  look: THREE.Vector3
  /** Vertical field of view on a 16:9 picture, degrees. */
  fov: number
  roll?: number
  near?: number
  far?: number
}

/** The player's drag, for the shots that let them look round. */
export interface Look { yaw: number; pitch: number; zoom: number }

export interface PrologueSet {
  readonly scene: THREE.Scene
  /** Pose the set `t` seconds into shot `shot` and say where the camera is. */
  update(shot: string, t: number, dt: number, look: Look): View
  /** Pictures the set takes of itself before it is drawn (mirrored light). */
  before?(renderer: THREE.WebGLRenderer): void
  /** Things that stay round the camera (stars). */
  readonly sky?: THREE.Object3D
}

export const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
export const clamp01 = (x: number) => THREE.MathUtils.clamp(x, 0, 1)
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}
export const lerp = THREE.MathUtils.lerp
export const mixV = (a: THREE.Vector3, b: THREE.Vector3, k: number) => a.clone().lerp(b, k)

/** Orbit `pos` round `look` by the player's drag. */
export function turned(pos: THREE.Vector3, look: THREE.Vector3, l: Look, minPitch = -1.2, maxPitch = 1.2): THREE.Vector3 {
  const s = new THREE.Spherical().setFromVector3(pos.clone().sub(look))
  s.theta -= l.yaw
  const pitch = THREE.MathUtils.clamp(Math.PI / 2 - s.phi + l.pitch, minPitch, maxPitch)
  s.phi = Math.PI / 2 - pitch
  s.radius *= l.zoom
  return new THREE.Vector3().setFromSpherical(s).add(look)
}

let _soft: THREE.Texture | null = null
export function softTexture(): THREE.Texture {
  if (_soft) return _soft
  // Falls off smoothly all the way: a straight ramp shows its edge once things are bright.
  const n = 128, data = new Uint8Array(n * n * 4)
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const r = Math.min(1, Math.hypot(i - (n - 1) / 2, j - (n - 1) / 2) / (n / 2 - 1))
    const a = Math.exp(-7 * r * r) * (1 - r * r) ** 2
    data.set([255, 255, 255, Math.round(a * 255)], (j * n + i) * 4)
  }
  _soft = new THREE.DataTexture(data, n, n)
  _soft.magFilter = _soft.minFilter = THREE.LinearFilter
  _soft.needsUpdate = true
  return _soft
}

export function glow(color: THREE.ColorRepresentation, size: number, opacity = 1): THREE.Sprite {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTexture(), color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }))
  s.scale.setScalar(size)
  return s
}

/** Stars, the galaxy's band and a sun, for a set in space. Kept centred on the camera by the stage. */
export function buildSpace(): THREE.Group {
  const g = new THREE.Group()
  const neb = buildNebula()
  const m = neb.material as THREE.ShaderMaterial
  // Fainter than behind the map: these pictures are mostly sky.
  m.fragmentShader = m.fragmentShader.replace('dens * 0.55', 'dens * 0.2')
  g.add(neb, buildStars())
  return g
}

/** The nearest star: a hard white point in a glow. `set` places it and sizes the glow (1 = the Sun from Earth). */
export class Star {
  readonly group = new THREE.Group()
  private core = glow(0xffffff, 1)
  private halo = glow(0xffffff, 1)
  private wide = glow(0xffffff, 1)
  constructor() {
    this.group.add(this.wide, this.halo, this.core)
  }
  set(dir: THREE.Vector3, size: number, color: THREE.Color): void {
    this.group.position.copy(dir).multiplyScalar(800)
    this.core.scale.setScalar(44 * size)
    this.halo.scale.setScalar(200 * size)
    this.wide.scale.setScalar(900 * size)
    this.core.material.color.copy(color).lerp(new THREE.Color(1, 1, 1), 0.7).multiplyScalar(9)
    this.halo.material.color.copy(color).multiplyScalar(0.8)
    this.wide.material.color.copy(color).multiplyScalar(0.07)
  }
}

// ── Engine plume ────────────────────────────────────────────────────────────

// Also used in the map's scene, whose depth buffer is logarithmic.
const PLUME_VERT = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_vertex>
  varying float vV; varying vec3 vN; varying vec3 vP;
  void main() {
    vV = uv.y; vN = normalize(normalMatrix * normal);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vP = mv.xyz;
    gl_Position = projectionMatrix * mv;
    #include <logdepthbuf_vertex>
  }`
const PLUME_FRAG = /* glsl */ `
  #include <logdepthbuf_pars_fragment>
  uniform vec3 uCore; uniform vec3 uEdge; uniform float uPower; uniform float uTime;
  varying float vV; varying vec3 vN; varying vec3 vP;
  void main() {
    // Dense where the line of sight runs through the middle, thinning to nothing at the rim and the tail.
    float face = min(abs(dot(normalize(vN), normalize(-vP))), 1.0);
    // Smoothed edges read a little past the mesh, where vV drops below 0: pow() of that is not a number on many graphics cards.
    float v = clamp(vV, 0.0, 1.0);
    float along = pow(v, 2.2);
    float flick = 0.92 + 0.08 * sin(uTime * 61.0 + v * 30.0) * sin(uTime * 37.0);
    float a = pow(face, 4.0) * along * uPower * flick;
    vec3 c = mix(uEdge, uCore, pow(v, 3.0) * face);
    gl_FragColor = vec4(c * (0.6 + 2.6 * pow(v, 6.0)), a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`

/** An engine's exhaust: starts at the group's origin and runs `len` along -Z. Set `power` 0 to 1. */
export class Plume {
  readonly group = new THREE.Group()
  private mats: THREE.ShaderMaterial[] = []
  private flare: THREE.Sprite
  private size: number
  constructor(r0: number, r1: number, len: number, core: THREE.ColorRepresentation, edge: THREE.ColorRepresentation) {
    for (const [a, b, l] of [[r0, r1, len], [r0 * 0.6, r1 * 0.4, len * 0.62]]) {
      const geo = new THREE.CylinderGeometry(a, b, l, 28, 12, true)
      geo.translate(0, -l / 2, 0).rotateX(Math.PI / 2)
      const m = new THREE.ShaderMaterial({
        vertexShader: PLUME_VERT, fragmentShader: PLUME_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
        uniforms: { uCore: { value: new THREE.Color(core) }, uEdge: { value: new THREE.Color(edge) }, uPower: { value: 0 }, uTime: { value: 0 } },
      })
      this.mats.push(m)
      this.group.add(new THREE.Mesh(geo, m))
    }
    this.size = r0 * 7
    this.flare = glow(core, this.size)
    this.group.add(this.flare)
    this.set(0, 0)
  }
  set(power: number, t: number): void {
    this.group.visible = power > 0.003
    for (const m of this.mats) { m.uniforms.uPower.value = power; m.uniforms.uTime.value = t }
    const k = 0.92 + 0.08 * Math.sin(t * 47) * Math.sin(t * 29)
    this.group.scale.set(1, 1, 0.35 + 0.65 * power)
    this.flare.material.opacity = Math.min(1, power * k)
    this.flare.scale.setScalar(this.size * (0.6 + 0.4 * power) * k)
  }
  dispose(): void {
    this.group.children.forEach(c => { if (c instanceof THREE.Mesh) c.geometry.dispose() })
    this.mats.forEach(m => m.dispose())
    this.flare.material.dispose()
  }
}

// ── The ark ─────────────────────────────────────────────────────────────────

const slotsOf = (id: string) => MODULE_MAP.get(id)?.slots ?? 1
const LIT = /^(Window|WarmLight|FarmGlow)/

interface Mounted {
  obj: THREE.Object3D
  key: string
  home: THREE.Vector3
  out: THREE.Vector3
  /** Seconds since this module started moving (negative: still waiting its turn). */
  t: number
  mode: 'in' | 'home' | 'out'
  tug: THREE.Object3D | null
}
const FLY_IN = 2.1
const FLY_OUT = 1.1

/**
 * The ark, 1 unit = 360 m, nose along +Z, with its modules, the cruise stage behind it and
 * the ship's own lights (windows can be turned down for the years asleep).
 */
export class ArkRig {
  readonly group = new THREE.Group()
  readonly ship = buildShip()
  /** Everything that comes off at the end of the voyage. */
  readonly cruise = buildCruiseStage()
  readonly cruisePlume = new Plume(0.055, 0.3, 3.4, 0xe8f0ff, 0x6a7dff)
  private mods: Mounted[] = []
  private lit = new Map<THREE.Material, THREE.MeshStandardMaterial>()
  private level = 1
  spin = 0.35
  /** A module reached its slot. */
  onDock: () => void = () => {}

  constructor() {
    this.group.add(this.ship.group, this.cruise)
    this.cruisePlume.group.position.z = CRUISE_END
    this.cruise.add(this.cruisePlume.group)
    this.ownLights(this.ship.group)
  }

  private ownLights(o: THREE.Object3D): void {
    o.traverse(c => {
      const m = c as THREE.Mesh
      const mat = m.material as THREE.MeshStandardMaterial
      if (!m.isMesh || !LIT.test(mat.name)) return
      let own = this.lit.get(mat)
      if (!own) {
        own = mat.clone()
        own.userData.full = mat.emissiveIntensity
        own.emissiveIntensity = mat.emissiveIntensity * this.level
        this.lit.set(mat, own)
      }
      m.material = own
    })
  }

  /** How many of the ship's lights are on, 0 to 1. */
  setLights(k: number): void {
    this.level = k
    for (const m of this.lit.values()) {
      m.emissiveIntensity = (m.userData.full as number) * k
      m.color.setScalar(0.08 + 0.5 * k)
    }
  }

  /** Fit these modules. Animated: tugs bring the new ones in and take the old ones away. */
  setModules(ids: string[], animate: boolean): void {
    const next = buildModules(ids, slotsOf)
    const left = this.mods.filter(m => m.mode !== 'out')
    const gone = this.mods.filter(m => m.mode === 'out')
    const keep: Mounted[] = []
    let wait = 0
    const add: Mounted[] = []
    for (const obj of [...next.children]) {
      const key = `${obj.userData.module}@${obj.position.toArray().map(n => n.toFixed(3)).join()}`
      const i = left.findIndex(m => m.key === key)
      if (i >= 0) { keep.push(left.splice(i, 1)[0]); continue }
      this.ownLights(obj)
      const home = obj.position.clone()
      const out = v3(home.x, home.y, 0).normalize()
      add.push({ obj, key, home, out, t: 0, mode: animate ? 'in' : 'home', tug: null })
    }
    for (const m of left) {
      if (!animate) { this.group.remove(m.obj); continue }
      m.mode = 'out'
      m.t = 0
      this.giveTug(m)
      gone.push(m)
    }
    if (left.length && animate) wait = 0.5
    for (const m of add) {
      this.group.add(m.obj)
      if (animate) {
        m.t = -wait
        wait += 0.22
        this.giveTug(m)
        m.obj.visible = false
      }
    }
    this.mods = [...keep, ...add, ...(animate ? gone : [])]
  }

  private giveTug(m: Mounted): void {
    if (m.tug) return
    m.tug = buildTug()
    m.tug.position.set(0.075, 0, 0)
    m.obj.add(m.tug)
  }

  update(t: number, dt: number): void {
    this.ship.ring.rotation.z += dt * this.spin
    for (const m of [...this.mods]) {
      if (m.mode === 'home') {
        if (!m.tug) continue
        // The tug lets go and backs off.
        m.t += dt
        const u = m.t / 1.4
        m.tug.position.x = 0.075 + u * u * 0.9
        jets(m.tug, u > 0.05 && u < 0.4 ? 1 : 0, t)
        if (u >= 1) { m.obj.remove(m.tug); m.tug = null }
        continue
      }
      m.t += dt
      if (m.mode === 'in') {
        m.obj.visible = m.t >= 0
        const u = clamp01(m.t / FLY_IN)
        // Fast at first, creeping over the last few metres.
        const d = 0.85 * (1 - u) ** 2.6
        m.obj.position.copy(m.home).addScaledVector(m.out, d)
        m.obj.position.z += d * 0.35
        jets(m.tug, u > 0.25 && u < 0.85 ? 0.7 : 0, t, true)
        if (u >= 1) {
          m.obj.position.copy(m.home)
          m.mode = 'home'
          m.t = -0.25
          this.onDock()
        }
      } else {
        const u = m.t / FLY_OUT
        const d = 0.9 * u * u
        m.obj.position.copy(m.home).addScaledVector(m.out, d)
        jets(m.tug, 0.8, t)
        if (u >= 1) {
          this.group.remove(m.obj)
          this.mods.splice(this.mods.indexOf(m), 1)
        }
      }
    }
  }
}

/** Where the cruise stage's nozzle ends, along the ark's axis. */
const CRUISE_END = -1.92

/**
 * The stage that carries the ark between the stars and is dropped on arrival: a long truss, six
 * propellant tanks and a magnetic nozzle, behind the ark's own engine. The tanks are the ark's
 * hydrogen module, larger, so they match the rest of the hull.
 */
function buildCruiseStage(): THREE.Group {
  const g = new THREE.Group()
  const dark = new THREE.MeshStandardMaterial({ color: 0x3b4148, metalness: 0.75, roughness: 0.45 })
  const steel = new THREE.MeshStandardMaterial({ color: 0x9aa2aa, metalness: 0.7, roughness: 0.4 })
  const parts: { steel: THREE.BufferGeometry[]; dark: THREE.BufferGeometry[] } = { steel: [], dark: [] }
  const bar = (a: THREE.Vector3, b: THREE.Vector3, r: number, to: THREE.BufferGeometry[]) => {
    const len = a.distanceTo(b)
    const c = new THREE.CylinderGeometry(r, r, len, 6)
    c.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), b.clone().sub(a).normalize()))
    c.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2)
    to.push(c)
  }
  const z0 = -0.6, z1 = -1.72, n = 9, r = 0.062
  const at = (i: number, k: number) => v3(Math.cos((k / 4 + 0.125) * Math.PI * 2) * r, Math.sin((k / 4 + 0.125) * Math.PI * 2) * r, lerp(z0, z1, i / n))
  for (let k = 0; k < 4; k++) {
    bar(at(0, k), at(n, k), 0.005, parts.steel)
    for (let i = 0; i < n; i++) bar(at(i, k), at(i + 1, (k + 1) % 4), 0.0028, parts.dark)
    for (let i = 0; i <= n; i++) bar(at(i, k), at(i, (k + 1) % 4), 0.0035, parts.steel)
    // Struts up to the collar that clamps round the ark's thrust frame.
    bar(at(0, k), at(0, k).multiplyScalar(1).add(v3(0, 0, 0.17)), 0.006, parts.steel)
  }
  const ring = (rad: number, tube: number, z: number, to: THREE.BufferGeometry[]) => {
    const t = new THREE.TorusGeometry(rad, tube, 10, 40)
    t.translate(0, 0, z)
    to.push(t)
  }
  ring(0.088, 0.008, -0.43, parts.steel)
  ring(0.09, 0.01, -0.62, parts.dark)
  // Magnetic nozzle: coils opening aft.
  for (let i = 0; i < 4; i++) ring(0.06 + i * 0.022, 0.011 - i * 0.001, -1.74 - i * 0.055, i % 2 ? parts.steel : parts.dark)
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2
    bar(v3(Math.cos(a) * 0.06, Math.sin(a) * 0.06, -1.72), v3(Math.cos(a) * 0.128, Math.sin(a) * 0.128, -1.91), 0.004, parts.steel)
  }
  g.add(new THREE.Mesh(mergeGeometries(parts.steel.map(x => x.toNonIndexed())), steel), new THREE.Mesh(mergeGeometries(parts.dark.map(x => x.toNonIndexed())), dark))
  for (let i = 0; i < 2; i++) for (let k = 0; k < 3; k++) {
    const tank = cloneModel(k % 3 === 1 ? 'Mod_hydrogen' : 'Mod_methalox') ?? new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.03, 6, 14).rotateX(Math.PI / 2), steel)
    const a = (k / 3) * Math.PI * 2 + Math.PI / 6
    tank.position.set(Math.cos(a) * 0.15, Math.sin(a) * 0.15, -0.82 - i * 0.33)
    tank.rotation.z = a
    tank.scale.set(2.35, 2.35, 3.4)
    g.add(tank)
  }
  // Radiators, edge-on to the drive.
  const fin = surfaceMaterial('radiator', { color: 0xb9b4aa, metalness: 0.15, roughness: 0.6 })
  const b = new Builder()
  for (let i = 0; i < 5; i++) {
    b.box(0.26, 0.0035, 0.052, 0.2, 0, -1.42 - i * 0.058, fin, { span: 0.12 })
    b.box(0.27, 0.006, 0.004, 0.2, 0, -1.391 - i * 0.058, dark)
  }
  b.box(0.006, 0.008, 0.3, 0.332, 0, -1.535, steel).box(0.008, 0.012, 0.3, 0.072, 0, -1.535, steel)
  const panel = b.build(false)
  for (let k = 0; k < 3; k++) {
    const p = panel.clone()
    p.rotation.z = (k / 3) * Math.PI * 2 - Math.PI / 6
    g.add(p)
  }
  return g
}

/** A little space tug that carries one module: an open frame, two tanks, a lamp and gas jets. Points along +X (away from the ark). */
function buildTug(): THREE.Group {
  const g = new THREE.Group()
  const f = new THREE.MeshStandardMaterial({ color: 0xc8742c, metalness: 0.4, roughness: 0.5 })
  const d = new THREE.MeshStandardMaterial({ color: 0x33383e, metalness: 0.7, roughness: 0.5 })
  const box = (w: number, h: number, l: number, x: number, y: number, z: number, m: THREE.Material) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), m)
    b.position.set(x, y, z)
    g.add(b)
  }
  box(0.02, 0.03, 0.045, 0.012, 0, 0, f)
  box(0.012, 0.05, 0.006, 0, 0, 0.025, d)
  box(0.012, 0.05, 0.006, 0, 0, -0.025, d)
  for (const s of [-1, 1]) {
    const t = new THREE.Mesh(new THREE.SphereGeometry(0.011, 12, 8), new THREE.MeshStandardMaterial({ color: 0xc9a14a, metalness: 0.9, roughness: 0.35 }))
    t.position.set(0.02, s * 0.021, 0)
    g.add(t)
  }
  const lamp = glow(0xfff0d0, 0.05, 0.9)
  lamp.position.set(-0.004, 0, 0.03)
  g.add(lamp)
  const jet = new Plume(0.004, 0.022, 0.12, 0xf4f8ff, 0xbfd0e8)
  jet.group.rotation.y = -Math.PI / 2 // exhaust outward (+X): pushes toward the ark
  jet.group.position.x = 0.028
  const back = new Plume(0.004, 0.018, 0.09, 0xf4f8ff, 0xbfd0e8)
  back.group.rotation.set(0, Math.PI / 2 - 0.5, 0) // braking jet, angled past the module
  back.group.position.set(0, 0, 0.034)
  g.add(jet.group, back.group)
  g.userData.jet = jet
  g.userData.back = back
  return g
}
function jets(tug: THREE.Object3D | null, power: number, t: number, brake = false): void {
  if (!tug) return
  const pulse = power > 0 && Math.sin(t * 11) > -0.35 ? power : 0
  ;(tug.userData.jet as Plume).set(brake ? 0 : pulse * 0.6, t)
  ;(tug.userData.back as Plume).set(pulse * 0.6, t)
}

// ── Figures ─────────────────────────────────────────────────────────────────

/** A rigged crew member or robot, life size in metres, feet at the group's origin, facing +Z. */
export class Figure {
  readonly group = new THREE.Group()
  private mixer: THREE.AnimationMixer | null = null
  private current: THREE.AnimationAction | null = null
  private action = ''
  private mats: { m: THREE.MeshStandardMaterial; env: number; emi: number }[] = []

  constructor(readonly model: 'Astronaut' | 'Robot', x: number, z: number, rotY: number) {
    const o = cloneModel(model) ?? new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 1.2).translate(0, 0.9, 0), new THREE.MeshStandardMaterial({ color: 0xd0d0d0 }))
    // Own materials: what they reflect dims with the room, not with the map's crew.
    const own = new Map<THREE.Material, THREE.MeshStandardMaterial>()
    o.traverse(c => {
      const m = c as THREE.Mesh
      if (!m.isMesh) return
      const one = (x: THREE.Material) => {
        let y = own.get(x)
        if (!y) {
          y = x.clone() as THREE.MeshStandardMaterial
          own.set(x, y)
          this.mats.push({ m: y, env: y.envMapIntensity ?? 0, emi: y.emissiveIntensity ?? 0 })
        }
        return y
      }
      m.material = Array.isArray(m.material) ? m.material.map(one) : one(m.material)
      m.castShadow = true
      m.receiveShadow = true
      m.frustumCulled = false
    })
    this.group.add(o)
    this.mixer = new THREE.AnimationMixer(o)
    this.group.position.set(x, 0, z)
    this.group.rotation.y = rotY
  }

  /** Room light on this figure: reflections and its own lamps. */
  light(env: number, lamps = 1): this {
    for (const x of this.mats) { x.m.envMapIntensity = x.env * env; x.m.emissiveIntensity = x.emi * lamps }
    return this
  }

  act(action: string, at = 0, fade = 0.35): this {
    if (this.action === action || !this.mixer) return this
    const clip = modelClip(this.model, action)
    if (!clip) return this
    const next = this.mixer.clipAction(clip)
    next.reset()
    next.time = at % clip.duration
    next.play()
    if (this.current) this.current.crossFadeTo(next, fade, false)
    this.current = next
    this.action = action
    return this
  }

  /** Walk along a straight line between times t0 and t1, standing before and after. */
  walk(t: number, t0: number, t1: number, from: [number, number], to: [number, number], then = 'Idle', thenYaw?: number): void {
    const k = clamp01((t - t0) / (t1 - t0))
    const dx = to[0] - from[0], dz = to[1] - from[1]
    this.group.position.x = from[0] + dx * k
    this.group.position.z = from[1] + dz * k
    const yaw = Math.atan2(dx, dz)
    if (t >= t0 && t < t1) { this.group.rotation.y = yaw; this.act('Walk') }
    else if (t >= t1) {
      this.act(then)
      if (thenYaw !== undefined) this.group.rotation.y = lerp(yaw, thenYaw, smooth(t1, t1 + 0.7, t))
    } else this.act('Idle')
  }

  update(dt: number): void {
    this.mixer?.update(dt)
  }
}

// ── Vapour ──────────────────────────────────────────────────────────────────

/** Soft puffs that drift, grow and fade: cold vapour from a pod, gas from a thruster, sparks. */
export class Puffs {
  readonly group = new THREE.Group()
  private live: { s: THREE.Sprite; v: THREE.Vector3; age: number; life: number; size: number; grow: number; a: number }[] = []
  private free: THREE.Sprite[] = []
  constructor(n: number, color: THREE.ColorRepresentation, additive = false) {
    for (let i = 0; i < n; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTexture(), color, transparent: true, depthWrite: false, opacity: 0, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending }))
      s.visible = false
      this.free.push(s)
      this.group.add(s)
    }
  }
  emit(at: THREE.Vector3, v: THREE.Vector3, size: number, life: number, grow: number, a: number): void {
    const s = this.free.pop()
    if (!s) return
    s.position.copy(at)
    s.material.rotation = Math.random() * 6
    s.visible = true
    this.live.push({ s, v, age: 0, life, size, grow, a })
  }
  update(dt: number, drag = 0, gravity = 0): void {
    this.live = this.live.filter(p => {
      p.age += dt
      const u = p.age / p.life
      if (u >= 1) { p.s.visible = false; this.free.push(p.s); return false }
      p.v.multiplyScalar(Math.max(0, 1 - drag * dt))
      p.v.y -= gravity * dt
      p.s.position.addScaledVector(p.v, dt)
      p.s.scale.setScalar(p.size + p.grow * p.age)
      p.s.material.opacity = p.a * Math.min(1, u * 6) * (1 - u) ** 1.4
      return true
    })
  }
}

/** One frame of a figure's action as plain geometry coloured per vertex, for a crowd that holds still. */
export function bakeFigure(model: 'Astronaut' | 'Robot', action: string, at: number): THREE.BufferGeometry | null {
  const o = cloneModel(model), clip = modelClip(model, action)
  if (!o || !clip) return null
  const mixer = new THREE.AnimationMixer(o)
  mixer.clipAction(clip).play()
  mixer.setTime(at)
  o.updateMatrixWorld(true)
  const pos: number[] = [], col: number[] = []
  const p = new THREE.Vector3()
  o.traverse(c => {
    const m = c as THREE.SkinnedMesh
    if (!m.isMesh) return
    const g = m.geometry, n = g.index ? g.index.count : g.attributes.position.count
    const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial
    for (let k = 0; k < n; k++) {
      m.getVertexPosition(g.index ? g.index.getX(k) : k, p).applyMatrix4(m.matrixWorld)
      pos.push(p.x, p.y, p.z)
      col.push(mat.color.r, mat.color.g, mat.color.b)
    }
  })
  const out = new THREE.BufferGeometry()
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  out.computeVertexNormals()
  return out
}

// ── Rooms built in code ─────────────────────────────────────────────────────

/** Collects boxes and tubes per material and merges each lot into one mesh. Texture coordinates follow real size. */
export class Builder {
  private lots = new Map<THREE.Material, THREE.BufferGeometry[]>()

  add(geo: THREE.BufferGeometry, mat: THREE.Material): this {
    const g = geo.index ? geo.toNonIndexed() : geo
    const l = this.lots.get(mat)
    if (l) l.push(g)
    else this.lots.set(mat, [g])
    return this
  }

  /** A box centred at (x, y, z). One texture repeat spans `span` metres. */
  box(w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material, o: { rx?: number; ry?: number; rz?: number; span?: number } = {}): this {
    const g = new THREE.BoxGeometry(w, h, d)
    const uv = g.attributes.uv as THREE.BufferAttribute
    const k = SURFACE_UV / (o.span ?? 2.4)
    const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]
    for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) {
      const j = f * 4 + i
      uv.setXY(j, uv.getX(j) * dims[f][0] * k + x * k, uv.getY(j) * dims[f][1] * k + z * k)
    }
    g.applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0)))
    g.translate(x, y, z)
    return this.add(g, mat)
  }

  /** A cylinder lying along `axis`. */
  tube(r: number, len: number, x: number, y: number, z: number, mat: THREE.Material, axis: 'x' | 'y' | 'z' = 'y', r2 = r, seg = 16): this {
    const g = new THREE.CylinderGeometry(r2, r, len, seg)
    const uv = g.attributes.uv as THREE.BufferAttribute
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * r * 6.28 * SURFACE_UV / 2.4, uv.getY(i) * len * SURFACE_UV / 2.4)
    if (axis === 'x') g.rotateZ(Math.PI / 2)
    if (axis === 'z') g.rotateX(Math.PI / 2)
    g.translate(x, y, z)
    return this.add(g, mat)
  }

  /** One mesh per material. */
  build(shadows = true): THREE.Group {
    const g = new THREE.Group()
    for (const [mat, list] of this.lots) {
      const m = new THREE.Mesh(mergeGeometries(list), mat)
      m.castShadow = shadows
      m.receiveShadow = true
      g.add(m)
    }
    return g
  }

  /** The merged geometry per material, for instancing. */
  geometries(): [THREE.BufferGeometry, THREE.Material][] {
    return [...this.lots].map(([m, l]) => [mergeGeometries(l), m])
  }
}
