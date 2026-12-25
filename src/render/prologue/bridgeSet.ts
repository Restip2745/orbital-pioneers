import * as THREE from 'three'
import type { PlanetArchetype } from '../../data/types'
import { DEG } from '../../sim/geo'
import { meanMotion, orbitPositionAtU, planetRotation } from '../../sim/orbit'
import { surfaceMaterial } from '../surfaces'
import { Builder, Figure, ROOT, buildSpace, clamp01, glow, smooth, turned, v3, type Look, type PrologueSet, type View } from './common'
import type { WorldGlobe } from './globe'
import { BridgeRoom } from './hero/bridgeRoom'
import type { Cast } from './hero/cast'
import type { HeroKit } from './hero/load'

/**
 * The ark's bridge, in metres: the commander at the plotting table, the captain across from them,
 * crew at the consoles and the new world in the forward window. Over the table hangs a projection
 * of that world with the orbit being chosen, its ground tracks and the band of latitudes they reach.
 *
 * Shots: enter (coming in behind the commander), orbit (free camera while the player decides), go.
 */
const HOLO_R = 0.74
const HOLO_Y = 2.02
const TRACKS = 9
const TRACK_PTS = 80

export class BridgeSet implements PrologueSet {
  readonly scene = new THREE.Scene()
  private root = new THREE.Group()
  readonly sky: THREE.Group
  private sun = new THREE.DirectionalLight(0xfff1df, 2.4)
  private world: THREE.Group | null = null
  private planet: PlanetArchetype | null = null
  private holo = new THREE.Group()
  private spinning = new THREE.Group()
  private holoMat: THREE.ShaderMaterial
  private orbit = new THREE.Group()
  private arkDot: THREE.Sprite
  private tracks: THREE.LineSegments
  private inc = 55
  private shown = 55
  private u = 0
  private clock = 0
  private shot = ''
  /** The fine room and crew; without them, the game's own models in space suits. */
  private fine: BridgeRoom | null = null
  private commander: Figure | null = null
  private others: Figure[] = []
  private tableGlow = new THREE.PointLight(0xffffff, 6, 6, 1.4)

  constructor(accent: string, hero?: { kit: HeroKit; cast: Cast; low: boolean }) {
    this.scene.add(this.root)
    this.root.position.copy(ROOT)
    this.scene.background = new THREE.Color(0x010204)
    this.sky = buildSpace()
    this.scene.add(this.sky)
    if (hero?.kit.bridge && hero.kit.bridgeLit && hero.kit.bridgeDark) {
      this.fine = new BridgeRoom(hero.kit, hero.cast, hero.low, accent, atlas(accent))
      this.tableGlow.color.set(accent)
      this.tableGlow.position.set(0, 1.35, 0)
      this.root.add(this.fine.group, this.tableGlow, this.sun, this.sun.target, beam(accent))
    } else this.room(accent)

    this.holoMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.FrontSide, blending: THREE.AdditiveBlending,
      uniforms: { uMap: { value: null }, uInc: { value: 55 * DEG }, uTime: { value: 0 }, uTint: { value: new THREE.Color(accent) }, uShow: { value: 0 } },
      vertexShader: /* glsl */ `
        varying vec2 vUv; varying vec3 vN; varying vec3 vV; varying vec3 vO;
        void main() { vUv = uv; vO = normalize(position); vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap; uniform float uInc; uniform float uTime; uniform vec3 uTint; uniform float uShow;
        varying vec2 vUv; varying vec3 vN; varying vec3 vV; varying vec3 vO;
        void main() {
          vec3 m = texture2D(uMap, vUv).rgb;
          float l = dot(m, vec3(0.3, 0.55, 0.15));
          float lat = abs(asin(clamp(vO.y, -1.0, 1.0)));
          // Latitudes the orbit passes over are lit; the rest stay a faint outline.
          float seen = 1.0 - smoothstep(uInc - 0.02, uInc + 0.05, lat);
          float rim = pow(1.0 - clamp(dot(vN, vV), 0.0, 1.0), 2.2);
          float scan = 0.86 + 0.14 * sin(gl_FragCoord.y * 1.9 + uTime * 5.0);
          float cut = smoothstep(0.0, 0.05, uShow * 1.1 - (0.5 - 0.5 * vO.y));
          vec3 c = mix(uTint, m * 2.6 + uTint * 0.12, 0.7) * (0.2 + 2.3 * smoothstep(0.01, 0.4, l));
          c *= mix(0.16, 1.0, seen);
          c += uTint * rim * 0.75;
          float edge = smoothstep(0.012, 0.0, abs(lat - uInc));
          c += uTint * edge * 0.9;
          gl_FragColor = vec4(c * scan * cut * 0.62, 0.92);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })
    const ball = new THREE.Mesh(new THREE.SphereGeometry(HOLO_R, 96, 48), this.holoMat)
    // A dark core keeps the room from showing through the projection.
    const core = new THREE.Mesh(new THREE.SphereGeometry(HOLO_R * 0.985, 48, 24), new THREE.MeshBasicMaterial({ color: 0x05070a, transparent: true, opacity: 0.72 }))
    const line = (op: number) => new THREE.LineBasicMaterial({ color: accent, transparent: true, opacity: op, depthWrite: false })
    this.tracks = new THREE.LineSegments(new THREE.BufferGeometry(), line(0.5))
    this.tracks.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRACKS * TRACK_PTS * 6), 3))
    this.tracks.frustumCulled = false
    this.spinning.add(ball, this.tracks)
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.0045, 6, 160), new THREE.MeshBasicMaterial({ color: new THREE.Color(accent).multiplyScalar(2.2) }))
    ring.rotation.x = Math.PI / 2
    this.orbit.add(ring)
    this.arkDot = glow(0xffffff, 0.11)
    // Equator plane marks round the globe, fixed, to read the tilt against.
    const marks: THREE.Vector3[] = []
    for (let i = 0; i < 72; i++) {
      const a = i * 5 * DEG, r0 = 1.03, r1 = i % 6 ? 1.05 : 1.085
      marks.push(v3(Math.cos(a) * r0, 0, Math.sin(a) * r0), v3(Math.cos(a) * r1, 0, Math.sin(a) * r1))
    }
    // Same centre, so say who comes first: the core would else be laid over the picture.
    core.renderOrder = -1
    this.holo.add(core, this.spinning, this.orbit, this.arkDot, new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(marks), line(0.35)))
    this.holo.position.y = HOLO_Y
    this.root.add(this.holo)
  }

  private room(accent: string): void {
    const wall = surfaceMaterial('hull', { color: 0x5e666f, roughness: 0.55, metalness: 0.4 })
    const dark = surfaceMaterial('metal', { color: 0x24292e, roughness: 0.55, metalness: 0.65 })
    const floor = surfaceMaterial('metal', { color: 0x2d3237, roughness: 0.42, metalness: 0.7 })
    for (const m of [wall, dark, floor]) m.envMapIntensity *= 0.28
    const strip = new THREE.MeshStandardMaterial({ color: 0x080808, emissive: new THREE.Color(accent), emissiveIntensity: 1.6 })
    const cool = new THREE.MeshStandardMaterial({ color: 0x080808, emissive: 0xcfe2ff, emissiveIntensity: 1.5 })
    const W = 5.2, F = -4.4, B = 5.6, T = 3.9
    const b = new Builder()
    b.box(W * 2, 0.2, B - F, 0, -0.1, (B + F) / 2, dark)
    for (let x = -4; x <= 4; x++) for (let z = -3; z <= 4; z++) b.box(1.16, 0.03, 1.16, x * 1.2, 0.0, z * 1.2, floor, { span: 2 })
    b.box(W * 2, 0.2, B - F, 0, T + 0.1, (B + F) / 2, dark)
    b.box(W * 2, T, 0.2, 0, T / 2, B, wall)
    for (const s of [-1, 1]) {
      b.box(0.2, T, B - F, s * W, T / 2, (B + F) / 2, wall)
      b.box(1.1, 0.12, B - F, s * (W - 0.42), T - 0.36, (B + F) / 2, wall, { rz: s * 0.75 })
      b.box(0.05, 0.05, B - F - 0.6, s * (W - 0.95), T - 0.08, (B + F) / 2, cool)
      b.box(0.04, 0.03, B - F - 0.6, s * (W - 0.14), 0.1, (B + F) / 2, strip)
      // Console bank along the wall, screens tilted back.
      b.box(0.8, 0.86, 5.4, s * (W - 0.55), 0.43, -1.1, dark)
      b.box(0.66, 0.05, 5.4, s * (W - 0.72), 0.9, -1.1, wall, { rz: s * 0.16 })
      for (let i = 0; i < 4; i++) {
        const z = -3.2 + i * 1.4
        b.box(0.07, 0.86, 1.28, s * (W - 0.3), 1.5, z, dark, { rz: s * -0.16 })
        const scr = new THREE.Mesh(new THREE.PlaneGeometry(1.16, 0.74), new THREE.MeshBasicMaterial({ map: screen(i + (s > 0 ? 4 : 0), accent) }))
        const h = new THREE.Group()
        h.position.set(s * (W - 0.345), 1.5, z)
        h.rotation.y = -s * Math.PI / 2
        scr.rotation.x = -0.16
        h.add(scr)
        this.root.add(h)
      }
    }
    // Ribs across the ceiling and down the walls.
    for (let i = 0; i < 4; i++) {
      const z = -3.4 + i * 2.6
      b.box(W * 2, 0.16, 0.22, 0, T - 0.06, z, wall)
      for (const s of [-1, 1]) b.box(0.18, T, 0.22, s * (W - 0.14), T / 2, z, wall)
    }
    // Forward window: sill, header and raked mullions.
    b.box(W * 2, 0.95, 0.4, 0, 0.47, F, wall)
    b.box(W * 2, 0.5, 0.4, 0, T - 0.25, F, wall)
    b.box(W * 2, 0.06, 0.5, 0, 0.97, F, dark)
    b.box(W * 2 - 1, 0.025, 0.04, 0, 1.02, F + 0.23, strip)
    for (const x of [-W + 0.2, -2.6, 0, 2.6, W - 0.2]) b.box(Math.abs(x) > 4 ? 0.5 : 0.11, T, 0.26, x, T / 2, F, dark)
    // The plotting table.
    b.tube(0.95, 0.12, 0, 0.92, 0, wall, 'y', 1.05, 40).tube(0.42, 0.86, 0, 0.43, 0, dark, 'y', 0.6, 24)
    b.tube(1.2, 0.05, 0, 0.03, 0, dark, 'y', 1.15, 40)
    this.root.add(b.build())
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.02, 0.014, 8, 80).rotateX(Math.PI / 2), strip)
    rim.position.y = 0.985
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.72, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(accent).multiplyScalar(0.35) }))
    lens.position.y = 0.985
    this.root.add(rim, lens, beam(accent))
    // Light: the new sun through the window, cool ceiling strips, warm spill from the table.
    const fill = new THREE.PointLight(0xbfd4f5, this.fine ? 2.4 : 7, 14, 1.5)
    fill.position.set(0, 3.5, 2.6)
    this.tableGlow.color.set(accent)
    this.tableGlow.position.set(0, 1.5, 0)
    this.root.add(this.sun, this.sun.target, fill, this.tableGlow, new THREE.HemisphereLight(0x8fa6c8, 0x1a1614, 0.35))
    const put = (f: Figure, x: number, z: number, yaw: number, action: string, at: number) => {
      f.group.position.set(x, 0.015, z)
      f.group.rotation.y = yaw
      f.act(action, at).light(0.42, 0.7)
      this.root.add(f.group)
    }
    this.commander = new Figure('Astronaut', 0, 0, 0)
    this.others = [new Figure('Astronaut', 0, 0, 0), new Figure('Astronaut', 0, 0, 0), new Figure('Robot', 0, 0, 0)]
    put(this.commander, -1.15, 1.75, Math.PI - 0.35, 'Idle', 0)
    put(this.others[0], 1.75, -0.35, -Math.PI / 2 - 0.1, 'Talk', 0.6)
    put(this.others[1], -3.85, -1.9, -Math.PI / 2, 'Idle', 2.2)
    put(this.others[2], 3.8, -2.6, Math.PI / 2, 'Work', 1)
  }

  /** Hang the world outside the window and over the table. `sun` is the direction its air rim is lit from. */
  setWorld(p: PlanetArchetype, w: WorldGlobe, sun: THREE.Vector3, star: THREE.Color): void {
    this.planet = p
    if (this.world) this.root.remove(this.world)
    this.world = w.group
    w.group.scale.setScalar(24)
    w.group.position.set(-9, -10, -84)
    this.root.add(w.group)
    sun.set(-0.78, 0.5, 0.3).normalize()
    this.sun.position.copy(sun).multiplyScalar(20)
    this.sun.color.copy(star)
    this.holoMat.uniforms.uMap.value = w.color
    this.lastInc = -1
    this.fine?.refresh()
  }

  renew(): void { this.fine?.renew() }

  before(r: THREE.WebGLRenderer): void { this.fine?.before(r, this.scene, ROOT, [this.holo]) }

  setInclination(deg: number): void { this.inc = deg }

  private lastInc = -1
  /** The next few passes over the turning ground, in the globe's own frame. */
  private drawTracks(): void {
    const p = this.planet
    if (!p || Math.abs(this.shown - this.lastInc) < 0.05) return
    this.lastInc = this.shown
    const o = { altKm: Math.max(450, p.minOrbitKm + 300), inc: this.shown * DEG, raan: 0, u0: 0 }
    const n = meanMotion(p, o.altKm)
    const a = this.tracks.geometry.attributes.position as THREE.BufferAttribute
    const at = (k: number) => {
      const u = (k / TRACK_PTS) * Math.PI * 2
      const q = orbitPositionAtU(p, o, u)
      return v3(...q).applyAxisAngle(v3(0, 1, 0), -planetRotation(p, u / n)).setLength(HOLO_R * 1.004)
    }
    let from = at(0)
    for (let k = 0; k < TRACKS * TRACK_PTS; k++) {
      const to = at(k + 1)
      a.setXYZ(k * 2, from.x, from.y, from.z)
      a.setXYZ(k * 2 + 1, to.x, to.y, to.z)
      from = to
    }
    a.needsUpdate = true
  }

  private enter(shot: string): void {
    this.shot = shot
    this.commander?.act(shot === 'go' ? 'Point' : 'Idle')
  }

  update(shot: string, t: number, dt: number, look: Look): View {
    if (shot !== this.shot) this.enter(shot)
    this.clock += dt
    this.shown += (this.inc - this.shown) * (1 - Math.exp(-dt * 9))
    const u = this.holoMat.uniforms
    u.uTime.value = this.clock
    u.uInc.value = Math.max(0.01, this.shown * DEG)
    const show = shot === 'enter' ? smooth(1.2, 3.2, t) : 1
    u.uShow.value = show
    this.drawTracks()
    this.spinning.rotation.y += dt * 0.07
    // The orbit's tilt, its node on the left-right axis so the angle reads from the front.
    const R = HOLO_R * 1.2
    this.orbit.scale.setScalar(R)
    const q = new THREE.Quaternion().setFromAxisAngle(v3(0, 0, 1), this.shown * DEG)
    this.orbit.quaternion.copy(q)
    this.u += dt * 0.55
    this.arkDot.position.set(Math.cos(this.u) * R, 0, -Math.sin(this.u) * R).applyQuaternion(q)
    this.orbit.visible = this.arkDot.visible = this.tracks.visible = show > 0.95
    ;(this.tracks.material as THREE.LineBasicMaterial).opacity = 0.42
    this.tableGlow.intensity = (this.fine ? 1.5 : 4) * clamp01(show + 0.3) * (0.97 + 0.03 * Math.sin(this.clock * 13))
    if (this.world) this.world.children[0].rotation.y += dt * 0.004
    for (const f of [this.commander, ...this.others]) f?.update(dt)
    this.fine?.update(shot, t, dt)
    if (shot === 'enter') {
      const k = smooth(0, 6.5, t)
      return { pos: v3(-1.9 + k * 0.55, 1.72 + k * 0.5, 5.1 - k * 0.5), look: v3(-0.25 + k * 0.2, 1.62 + k * 0.12, -1), fov: 44, near: 0.1, far: 3000 }
    }
    if (shot === 'go') {
      const k = smooth(0, 3.2, t)
      return { pos: v3(-0.9 - k * 0.1, 2.05, 4.2 - k * 1.5), look: v3(-0.5, 1.95 + k * 0.15, -4), fov: 42 - k * 5, near: 0.1, far: 3000 }
    }
    const at = v3(0, 1.86, 0)
    return { pos: turned(v3(-1.05, 2.4, 3.95), at, look, -0.12, 0.8), look: at, fov: 38, near: 0.1, far: 3000 }
  }
}

/** Light rising from the table into the projection. */
function beam(accent: string): THREE.Mesh {
  return new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.62, 0.5, 48, 1, true).translate(0, 1.24, 0), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uC: { value: new THREE.Color(accent) } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 uC; varying vec2 vUv; void main() { gl_FragColor = vec4(uC, 0.16 * pow(clamp(1.0 - vUv.y, 0.0, 1.0), 1.6)); }',
  }))
}

/** Eight displays on one picture, four across. */
function atlas(accent: string): THREE.Texture {
  const c = document.createElement('canvas')
  c.width = 384 * 4
  c.height = 244 * 2
  const x = c.getContext('2d')!
  for (let i = 0; i < 8; i++) x.drawImage(screen(i, accent).image as HTMLCanvasElement, (i % 4) * 384, Math.floor(i / 4) * 244)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.flipY = false
  t.anisotropy = 8
  return t
}

/** A console display: a few of the readings a bridge would show, drawn once. */
function screen(kind: number, accent: string): THREE.Texture {
  const c = document.createElement('canvas')
  c.width = 384
  c.height = 244
  const x = c.getContext('2d')!
  x.fillStyle = '#05080b'
  x.fillRect(0, 0, 384, 244)
  const a = kind % 3 === 1 ? '#8fd9b6' : kind % 3 === 2 ? '#9cc7f0' : accent
  x.strokeStyle = x.fillStyle = a
  x.globalAlpha = 0.9
  x.fillRect(14, 14, 120 + ((kind * 37) % 80), 9)
  x.globalAlpha = 0.25
  for (let i = 0; i < 9; i++) { x.beginPath(); x.moveTo(14, 44 + i * 20); x.lineTo(370, 44 + i * 20); x.stroke() }
  x.globalAlpha = 0.9
  x.lineWidth = 2
  if (kind % 4 === 0) {
    for (let k = 0; k < 2; k++) {
      x.globalAlpha = k ? 0.4 : 0.95
      x.beginPath()
      for (let i = 0; i <= 88; i++) { const y = 124 + Math.sin(i * 0.12 + kind + k) * 40 + Math.sin(i * 0.5 + k * 2) * 9; if (i) x.lineTo(14 + i * 4, y); else x.moveTo(14, y) }
      x.stroke()
    }
  } else if (kind % 4 === 1) {
    for (let i = 0; i < 14; i++) { const h = 24 + ((i * 53 + kind * 17) % 130); x.globalAlpha = 0.35 + ((i * 7) % 5) / 8; x.fillRect(18 + i * 25, 224 - h, 15, h) }
  } else if (kind % 4 === 2) {
    x.beginPath(); x.arc(120, 134, 78, 0, 7); x.stroke()
    x.beginPath(); x.ellipse(120, 134, 92, 26, -0.6, 0, 7); x.stroke()
    x.globalAlpha = 0.5
    for (let i = 0; i < 9; i++) x.fillRect(240, 58 + i * 18, 50 + ((i * 41) % 80), 7)
  } else {
    for (let i = 0; i < 9; i++) { x.globalAlpha = 0.3 + (i % 3) * 0.25; x.fillRect(16, 46 + i * 20, 90 + ((i * 61) % 90), 8); x.fillRect(250, 46 + i * 20, 40 + ((i * 29) % 70), 8) }
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}
