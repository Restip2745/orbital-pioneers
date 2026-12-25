import * as THREE from 'three'
import { surfaceMaterial } from '../surfaces'
import { Builder, bakeFigure, Figure, Puffs, ROOT, clamp01, lerp, mixV, smooth, v3, type Look, type PrologueSet, type View } from './common'
import { Gaze, Helmet, waking } from './helmet'

/**
 * A stasis deck inside the ark, in metres: an aisle between two walls of upright pods. Dark and
 * cold during the voyage; on arrival the power comes back frame by frame and the crew's pods open.
 *
 * Shots: patrol (dark, a robot on its round), power (lights come up), open (one pod opens and the
 * captain steps out), talk (captain and robot), crew (more of the crew on their feet).
 */
const LEN = 48
const HALF = 2.9
const TOP = 3.7
const STEP = 1.9
const BAYS = 12 // light segments, 4 m each

export class CryoSet implements PrologueSet {
  readonly scene = new THREE.Scene()
  private root = new THREE.Group()
  private bars: THREE.MeshStandardMaterial[] = []
  private floorStrip = new THREE.MeshStandardMaterial({ color: 0x080a0c, emissive: 0x4aa8ff, emissiveIntensity: 0.25 })
  private lit = 0
  private env: { m: THREE.MeshStandardMaterial; k: number }[] = []
  private lamps = [0, 1, 2].map(() => new THREE.PointLight(0xe8f1ff, 0, 15, 1.5))
  private key = new THREE.SpotLight(0xf2f6ff, 0, 14, 0.75, 0.7, 1.3)
  private podLight = new THREE.PointLight(0x8fd0ff, 0, 4.5, 1.6)
  private hemi = new THREE.HemisphereLight(0x9fb4d0, 0x1a1c22, 0.05)
  private podGlow: THREE.InstancedMesh
  private statusMesh: THREE.InstancedMesh
  private helmet = new Helmet()
  private gaze = new Gaze()
  private lids: { m: THREE.Group; i: number }[] = []
  private vapour = new Puffs(90, 0xd6e6f5)
  private captain = new Figure('Astronaut', 0, 0, 0)
  private crew: Figure[] = []
  private robot = new Figure('Robot', 0, 0, 0)
  private headlamp = new THREE.SpotLight(0xdfeeff, 0, 18, 0.5, 0.6, 1.2)
  private shot = ''
  private clock = 0
  private low: boolean
  onCue: (id: 'segment' | 'pod') => void = () => {}
  private cued = new Set<string>()

  constructor(low: boolean) {
    this.low = low
    this.scene.add(this.root, this.helmet.group)
    this.root.position.copy(ROOT)
    this.scene.background = new THREE.Color(0x020305)
    this.scene.fog = new THREE.FogExp2(0x05080d, 0.03)
    this.buildShell()
    const pods = this.buildPods()
    this.podGlow = pods.glow
    this.statusMesh = pods.status
    this.key.castShadow = !low
    this.key.shadow.mapSize.setScalar(1024)
    this.key.shadow.bias = -0.0006
    this.key.shadow.normalBias = 0.02
    this.key.position.set(0.6, 3.5, 2)
    this.root.add(this.hemi, ...this.lamps, this.key, this.key.target, this.podLight, this.vapour.group)
    this.root.add(this.captain.group, this.robot.group, this.headlamp, this.headlamp.target)
    for (let i = 0; i < 3; i++) {
      const c = new Figure('Astronaut', 0, 0, 0)
      this.crew.push(c)
      this.root.add(c.group)
    }
  }

  private mat(kind: 'metal' | 'hull', color: number, rough: number, metal: number): THREE.MeshStandardMaterial {
    const m = surfaceMaterial(kind, { color, roughness: rough, metalness: metal })
    this.env.push({ m, k: m.envMapIntensity })
    return m
  }

  private podZ(i: number): number { return 4 - Math.floor(i / 2) * STEP }
  private podX(i: number): number { return i % 2 ? HALF - 0.42 : -HALF + 0.42 }

  private buildShell(): void {
    const wall = this.mat('hull', 0x8f979f, 0.55, 0.35)
    const dark = this.mat('metal', 0x2c3238, 0.6, 0.6)
    const floor = this.mat('metal', 0x3a4046, 0.5, 0.6)
    const pipe = this.mat('metal', 0x8a7a60, 0.4, 0.8)
    const b = new Builder()
    const mid = 6 - LEN / 2
    b.box(HALF * 2, 0.12, LEN, 0, -0.06, mid, dark)
    // Walkway plates down the middle.
    for (let z = 5; z > 6 - LEN; z -= 1.2) b.box(1.9, 0.05, 1.12, 0, 0.0, z, floor, { span: 1.6 })
    for (const s of [-1, 1]) {
      b.box(0.14, TOP, LEN, s * (HALF + 0.05), TOP / 2, mid, wall)
      b.box(0.09, 0.03, LEN, s * 1.02, 0.02, mid, this.floorStrip)
      // Haunches between wall and ceiling, cable trays and pipes.
      b.box(0.9, 0.1, LEN, s * (HALF - 0.32), TOP - 0.28, mid, wall, { rz: s * 0.72 })
      b.box(0.34, 0.08, LEN, s * 1.35, TOP - 0.16, mid, dark)
      b.tube(0.055, LEN, s * 1.62, TOP - 0.34, mid, pipe, 'z')
      b.tube(0.035, LEN, s * 1.76, TOP - 0.42, mid, pipe, 'z')
    }
    b.box(HALF * 2, 0.12, LEN, 0, TOP + 0.02, mid, dark)
    // Frames every 4 m, each with its light bar.
    for (let i = 0; i < BAYS; i++) {
      const z = 4 - i * 4
      for (const s of [-1, 1]) {
        b.box(0.16, TOP, 0.26, s * (HALF - 0.05), TOP / 2, z + STEP / 2 - 0.02, wall)
        b.box(1.3, 0.16, 0.26, s * (HALF - 0.45), TOP - 0.36, z + STEP / 2, wall, { rz: s * 0.72 })
      }
      b.box(3.4, 0.16, 0.26, 0, TOP - 0.06, z + STEP / 2, wall)
      const m = new THREE.MeshStandardMaterial({ color: 0x101214, emissive: 0xdcebff, emissiveIntensity: 0 })
      this.bars.push(m)
      for (const s of [-1, 1]) b.box(0.13, 0.05, 2.7, s * 0.72, TOP - 0.08, z - 0.2, m)
    }
    // Far bulkhead with its hatch.
    const end = 6 - LEN
    b.box(HALF * 2, TOP, 0.3, 0, TOP / 2, end, wall)
    b.box(1.7, 2.5, 0.2, 0, 1.25, end + 0.15, dark)
    b.box(HALF * 2, TOP, 0.3, 0, TOP / 2, 6.2, wall)
    this.root.add(b.build())
  }

  private buildPods(): { glow: THREE.InstancedMesh; status: THREE.InstancedMesh } {
    const shell = this.mat('hull', 0xc9ced3, 0.42, 0.25)
    const trim = this.mat('metal', 0x23282d, 0.5, 0.7)
    const n = Math.floor((LEN - 6) / STEP) * 2
    const b = new Builder()
    // One pod, back to the wall, opening toward +Z, 2.5 m tall.
    b.box(1.34, 0.34, 0.8, 0, 0.17, 0, trim, { span: 1.2 })
    b.box(1.34, 0.42, 0.78, 0, 2.62, 0, shell, { span: 1.4 })
    b.box(1.2, 2.2, 0.16, 0, 1.35, -0.32, trim)
    for (const s of [-1, 1]) {
      b.box(0.17, 2.14, 0.72, s * 0.585, 1.37, 0, shell, { span: 1.4 })
      b.box(0.05, 2.0, 0.05, s * 0.5, 1.37, 0.35, trim)
      b.tube(0.028, 2.3, s * 0.72, 1.3, -0.12, trim)
    }
    b.box(0.34, 0.16, 0.04, 0.36, 2.62, 0.4, trim)
    const place = (i: number, dz = 0) => new THREE.Matrix4().compose(
      v3(this.podX(i), 0, this.podZ(i) + dz), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, i % 2 ? -Math.PI / 2 : Math.PI / 2, 0)), v3(1, 1, 1))
    const inst = (g: THREE.BufferGeometry, m: THREE.Material, skip: (i: number) => boolean = () => false) => {
      const im = new THREE.InstancedMesh(g, m, n)
      for (let i = 0; i < n; i++) im.setMatrixAt(i, skip(i) ? new THREE.Matrix4().makeScale(0, 0, 0) : place(i))
      im.castShadow = im.receiveShadow = true
      im.frustumCulled = false
      this.root.add(im)
      return im
    }
    for (const [g, m] of b.geometries()) inst(g, m)
    // Cold light inside, and the small status lamp over each lid.
    const back = new THREE.PlaneGeometry(0.98, 2.0).translate(0, 1.37, -0.23)
    const glowM = inst(back, new THREE.MeshBasicMaterial({ map: podBack() }))
    const lampG = new THREE.BoxGeometry(0.22, 0.045, 0.03).translate(-0.36, 2.62, 0.4)
    const status = inst(lampG, new THREE.MeshBasicMaterial({ color: 0xffffff }))
    const opened = (i: number) => OPENED.includes(i)
    // Sleepers, suited like the one who will step out. Only the near pods: further off the frost hides them.
    const shown = this.low ? 10 : 16
    const sleeper = bakeFigure('Astronaut', 'Idle', 0.6)
    if (sleeper) inst(sleeper.translate(0, 0.32, 0), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }), i => opened(i) || i >= shown).castShadow = false
    const glass = new THREE.MeshStandardMaterial({ color: 0xbfe0f5, map: frost(), transparent: true, opacity: 0.93, roughness: 0.22, metalness: 0, depthWrite: false })
    const lidG = new THREE.CylinderGeometry(0.62, 0.62, 2.02, 18, 1, true, -0.92, 1.84).translate(0, 1.37, -0.17)
    inst(lidG, glass, opened).castShadow = false
    const rim = new Builder()
    for (const s of [-1, 1]) rim.box(1.02, 0.05, 0.12, 0, 1.37 + s * 1.01, 0.4, trim)
    for (const i of OPENED) {
      const lid = rim.build()
      const pane = new THREE.Mesh(lidG, glass)
      lid.add(pane)
      const h = new THREE.Group()
      h.applyMatrix4(place(i))
      h.add(lid)
      this.root.add(h)
      this.lids.push({ m: lid, i })
    }
    return { glow: glowM, status }
  }

  private setPods(level: number, open: (i: number) => number): void {
    const c = new THREE.Color()
    for (let i = 0; i < this.podGlow.count; i++) {
      const flick = 0.92 + 0.08 * Math.sin(this.clock * 0.9 + i * 1.7)
      const o = open(i)
      c.setRGB(0.05, 0.16, 0.26).multiplyScalar(level * flick).lerp(new THREE.Color(1.15, 1.05, 0.85), o * 0.85)
      this.podGlow.setColorAt(i, c)
      if (o > 0.02) c.setRGB(0.4, 2.2, 0.9)
      else c.setRGB(0.12, 0.5, 0.85).multiplyScalar(0.5 + level)
      this.statusMesh.setColorAt(i, c)
    }
    this.podGlow.instanceColor!.needsUpdate = true
    this.statusMesh.instanceColor!.needsUpdate = true
  }

  /** Room power, 0 to 1, and how many light frames are on (counted from the far end). */
  private power(k: number, bays: number): void {
    this.bars.forEach((m, i) => {
      const on = clamp01(bays - (BAYS - 1 - i))
      // Tubes catch with a flicker.
      const f = on > 0 && on < 1 ? (Math.sin(on * 60) > 0 ? 1 : 0.2) : on
      m.emissiveIntensity = 2 * f
    })
    for (const e of this.env) e.m.envMapIntensity = e.k * lerp(0.05, 0.42, k)
    this.hemi.intensity = lerp(0.3, 0.85, k)
    this.floorStrip.emissiveIntensity = lerp(1.1, 0.7, k)
    ;(this.scene.fog as THREE.FogExp2).color.setRGB(lerp(0.004, 0.06, k), lerp(0.007, 0.075, k), lerp(0.012, 0.095, k))
    this.lit = k
  }

  private enter(shot: string): void {
    this.shot = shot
    this.cued.clear()
    const dark = shot === 'patrol'
    this.robot.group.visible = shot !== 'power'
    this.captain.group.visible = shot !== 'patrol' && shot !== 'power'
    this.crew.forEach(c => (c.group.visible = shot === 'crew' || shot === 'talk'))
    this.headlamp.intensity = dark ? 9 : 0
    this.podLight.intensity = 0
    this.key.intensity = 0
    this.lamps.forEach(l => (l.intensity = 0))
    this.lids.forEach(l => (l.m.position.y = 0))
    const z = this.podZ(OPENED[0])
    if (shot === 'patrol') this.robot.act('Walk')
    if (shot === 'open') {
      this.captain.group.position.set(this.podX(OPENED[0]) + 0.02, 0.32, z)
      this.captain.group.rotation.y = Math.PI / 2
      this.captain.act('Idle', 1)
      this.robot.group.position.set(1.0, 0.03, z - 0.75)
      this.robot.group.rotation.y = -0.95
      this.robot.act('Scan')
    }
    this.helmet.group.visible = shot === 'wake'
    this.helmet.cut()
    this.gaze.cut()
    if (shot === 'talk' || shot === 'crew' || shot === 'wake') {
      this.captain.group.position.set(-0.45, 0.03, z + 0.1)
      this.captain.group.rotation.y = 1.0
      this.captain.act(shot === 'crew' ? 'Talk' : 'Idle')
      this.robot.group.position.set(0.75, 0.03, z - 0.1)
      this.robot.group.rotation.y = -1.0
      this.robot.act(shot === 'crew' ? 'Scan' : 'Idle')
    }
    if (shot === 'talk' || shot === 'wake') this.crew.forEach(c => (c.group.visible = false))
  }

  before(_r: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera): void { this.helmet.fit(camera) }

  update(shot: string, t: number, dt: number, _look: Look): View {
    if (shot !== this.shot) this.enter(shot)
    this.clock += dt
    const z = this.podZ(OPENED[0])
    let view: View
    switch (shot) {
      case 'patrol': {
        this.power(0, 0)
        this.setPods(0.55, () => 0)
        // Walks up the aisle toward us, lamp sweeping the pods.
        const rz = -16 + t * 1.15
        this.robot.group.position.set(-0.25, 0.03, rz)
        this.robot.group.rotation.y = 0.0
        this.headlamp.position.set(-0.25, 1.75, rz + 0.25)
        const sweep = Math.sin(t * 0.9) * 1.6
        this.headlamp.target.position.set(sweep, 0.7, rz + 6)
        view = { pos: v3(0.75, 1.25 + t * 0.02, 0.8), look: v3(-0.15, 1.35, -12), fov: 36 }
        break
      }
      case 'power': {
        const bays = Math.max(0, (t - 1.2) / 0.36)
        const k = clamp01(bays / BAYS)
        const n = Math.floor(bays)
        if (bays > 0 && n < BAYS && !this.cued.has(`s${n}`)) { this.cued.add(`s${n}`); if (n % 2 === 0) this.onCue('segment') }
        this.power(k, bays)
        this.setPods(lerp(0.55, 1, k), () => 0)
        const near = 4 - (BAYS - 1 - Math.min(BAYS - 1, n)) * 4
        this.lamps.forEach((l, i) => {
          l.position.set(0, TOP - 0.5, near - i * 7)
          l.intensity = bays > 0 && near - i * 7 > 6 - LEN ? 9 : 0
        })
        view = { pos: v3(0.2, lerp(1.3, 1.65, smooth(0, 7, t)), 4.9), look: v3(-0.1, 1.55, -10), fov: 46 }
        break
      }
      case 'open': {
        this.power(1, BAYS)
        const o = smooth(0.9, 3.0, t)
        if (t > 0.8 && !this.cued.has('pod')) { this.cued.add('pod'); this.onCue('pod') }
        this.setPods(1, i => (i === OPENED[0] ? smooth(0.2, 1.4, t) : 0))
        this.lids[0].m.position.y = -2.3 * o
        this.podLight.position.set(this.podX(OPENED[0]) + 0.5, 2.2, z)
        this.podLight.color.set(0xffe6c0)
        this.podLight.intensity = 2.2 * smooth(0.2, 1.4, t)
        // Cold air pours out and rolls along the floor.
        if (t > 0.9 && t < 4.5) for (let i = 0; i < (this.low ? 1 : 2); i++) if (Math.random() < dt * 34 * (1 - smooth(3, 4.5, t))) {
          this.vapour.emit(v3(this.podX(OPENED[0]) + 0.35, 0.4 + Math.random() * 0.8, z + (Math.random() - 0.5) * 0.9), v3(0.75 + Math.random() * 0.5, -0.35, (Math.random() - 0.5) * 0.6), 0.35, 2.6, 0.55, 0.2)
        }
        const c = this.captain
        if (t < 4.4) c.act('Idle', 1)
        else {
          c.walk(t, 4.4, 6.0, [this.podX(OPENED[0]) + 0.02, z], [-0.45, z + 0.1], 'Idle', 1.0)
          c.group.position.y = lerp(0.32, 0.03, smooth(4.7, 5.2, t))
        }
        this.room(z)
        const k = smooth(0, 8, t)
        view = { pos: mixV(v3(1.55, 1.5, z + 2.6), v3(1.35, 1.6, z + 3.0), k), look: mixV(v3(-1.7, 1.45, z), v3(-0.6, 1.35, z), k), fov: 42 }
        break
      }
      case 'talk': {
        this.power(1, BAYS)
        this.setPods(1, i => (i === OPENED[0] ? 1 : 0))
        this.lids[0].m.position.y = -2.3
        this.captain.act(t > 0.6 && t < 3.6 ? 'Talk' : 'Idle')
        this.robot.act(t > 4 ? 'Scan' : 'Idle')
        this.room(z)
        view = { pos: v3(0.65 - t * 0.03, 1.6, z + 3.1), look: v3(0.12, 1.4, z), fov: 33 }
        break
      }
      case 'wake': {
        // Through the commander's visor; the story is the same, only the pod is left out.
        this.power(1, BAYS)
        this.setPods(1, i => (i === OPENED[0] ? 1 : 0))
        this.lids[0].m.position.y = -2.3
        this.captain.act(t > 6 && t < 9 ? 'Talk' : 'Idle')
        this.room(z)
        this.helmet.set(waking(t), dt)
        view = this.gaze.view(v3(0.12, lerp(1.45, 1.62, smooth(8, 10, t)), z + 2.3), t < 5.5 ? v3(0.5, 1.2, z) : t < 10 ? v3(-0.35, 1.55, z + 0.1) : v3(0, 1.4, z - 6), dt, 52)
        break
      }
      default: {
        // 'crew': the rest of the watch climbs out along the aisle.
        this.power(1, BAYS)
        this.setPods(1, i => (OPENED.includes(i) ? (i === OPENED[0] ? 1 : smooth(0, 1.2, t - OPENED.indexOf(i) * 0.5)) : 0))
        this.lids.forEach((l, k) => { l.m.position.y = k ? -2.3 * smooth(0.2, 1.7, t - k * 0.5 + 0.3) : -2.3 })
        this.crew.forEach((c, k) => {
          const i = OPENED[k + 1], x0 = this.podX(i), z0 = this.podZ(i), side = Math.sign(x0)
          const s = 1.5 + k * 0.6
          if (t < s) { c.group.position.set(x0, 0.32, z0); c.group.rotation.y = -side * Math.PI / 2; c.act('Idle', k * 1.3) }
          else {
            const to: [number, number] = [side * 0.55, z0 + 0.9 + k * 0.4]
            c.walk(t, s, s + 1.8, [x0, z0], to, 'Idle', 0.2 * -side)
            c.group.position.y = lerp(0.32, 0.03, smooth(s + 0.2, s + 0.7, t))
          }
          if (t > s - 1.2 && t < s && Math.random() < dt * 16) this.vapour.emit(v3(x0 - side * 0.35, 0.5, z0), v3(-side * 0.7, -0.2, (Math.random() - 0.5) * 0.5), 0.35, 2.2, 0.5, 0.16)
        })
        this.room(z - 3)
        const k = smooth(0, 7, t)
        view = { pos: mixV(v3(0.5, 1.75, z + 4.1), v3(0.35, 1.95, z + 3.4), k), look: v3(-0.1, 1.2, z - 3), fov: 44 }
      }
    }
    this.vapour.update(dt, 0.9)
    const lamps = this.lit > 0.5 ? 0.8 : 1
    const env = lerp(0.3, 0.6, this.lit)
    for (const f of [this.captain, this.robot, ...this.crew]) if (f.group.visible) f.light(env, lamps).update(dt)
    view.near = 0.05
    view.far = 90
    return view
  }

  /** Full light round the stage at depth z. */
  private room(z: number): void {
    this.lamps.forEach((l, i) => { l.position.set(0, TOP - 0.45, z + 2 - i * 6); l.intensity = 6.5 })
    this.key.position.set(0.9, TOP - 0.3, z + 1.7)
    this.key.target.position.set(-0.5, 0.9, z)
    this.key.intensity = 15
  }
}

/** The pods that open: the captain's first, then the rest of the watch. */
const OPENED = [4, 7, 8, 11]

/** The padded back of a pod: dark cushions between two strips of light. */
function podBack(): THREE.Texture {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 256
  const x = c.getContext('2d')!
  x.fillStyle = '#6a6a6a'
  x.fillRect(0, 0, 128, 256)
  for (let i = 0; i < 8; i++) {
    const g = x.createLinearGradient(0, i * 32, 0, i * 32 + 32)
    g.addColorStop(0, '#303030')
    g.addColorStop(0.35, '#8c8c8c')
    g.addColorStop(1, '#262626')
    x.fillStyle = g
    x.fillRect(22, i * 32 + 2, 84, 28)
  }
  x.fillStyle = '#ffffff'
  x.fillRect(5, 6, 9, 244)
  x.fillRect(114, 6, 9, 244)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** Frost on the glass: dense at the edges, with a wiped-clear middle. */
export function frost(): THREE.Texture {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 512
  const x = c.getContext('2d')!
  const g = x.createRadialGradient(128, 200, 30, 128, 240, 270)
  g.addColorStop(0, 'rgba(235,246,255,0.14)')
  g.addColorStop(0.5, 'rgba(228,242,252,0.42)')
  g.addColorStop(1, 'rgba(240,248,255,0.95)')
  x.fillStyle = g
  x.fillRect(0, 0, 256, 512)
  for (let i = 0; i < 1400; i++) {
    const a = Math.random() * 6.28, r = 90 + Math.random() * 190
    const px = 128 + Math.cos(a) * r * 0.62, py = 240 + Math.sin(a) * r * 1.15
    x.strokeStyle = `rgba(255,255,255,${0.05 + Math.random() * 0.2})`
    x.beginPath()
    x.moveTo(px, py)
    x.lineTo(px + (Math.random() - 0.5) * 26, py + (Math.random() - 0.5) * 26)
    x.stroke()
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}
