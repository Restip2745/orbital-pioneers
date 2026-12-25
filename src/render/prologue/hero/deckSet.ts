import * as THREE from 'three'
import { frost } from '../cryoSet'
import { Puffs, ROOT, glow, clamp01, lerp, mixV, smooth, v3, type Look, type PrologueSet, type View } from '../common'
import { Actor, planWalk, walkEnd, type Act, type Ground, type Stand } from './actor'
import type { Reach } from './rig'
import { BAY, BAYS, Deck, lightGain } from './deck'
import { Probe, shadeUnder } from './light'
import type { Cast } from './cast'
import { freeze, splitHead, type HeroKit } from './load'
import { AWAKE, Gaze, Helmet, waking } from '../helmet'

/**
 * The stasis deck with the fine models. Same story as cryoSet.ts, which stands in when these
 * files are missing.
 *
 * Shots: patrol (dark, the robot on its round), power (lights come up bay by bay), open (one pod
 * opens and the captain steps out), talk (captain and robot), wake (the commander comes round,
 * seen from inside their helmet), crew (the first watch gets up, seen by the commander).
 */
/** Pods that open: the captain's, then the watch's. */
const OPEN = [7, 10, 9, 14]
/** The commander's: across the aisle from the captain, one pod nearer. */
const MINE = 4
/** Where the commander stops, looking down the aisle. */
const ME: Stand = { x: -0.12, z: 3.08, yaw: 2.85 }
/** Where the watch ends up, each on the open side of their own door and clear of the neighbour's. */
const WATCH: Stand[] = [{ x: 0.36, z: 0.56, yaw: -0.4 }, { x: -0.3, z: -0.8, yaw: 0.15 }, { x: 0.14, z: -1.62, yaw: -0.1 }]
/** Asleep they hang in the harness a little, which also keeps the helmet under the door's lintel. */
const SLUMP = 0.235
const FAR = 4.8 - (BAYS - 1) * BAY
const ground: Ground = x => Deck.floor(x)
const inPod = (i: number): Stand => { const p = Deck.pod(i); return { x: p.x - p.side * 0.02, z: p.z, yaw: (-p.side * Math.PI) / 2 } }

/** A reach measured from someone's own face: right is −x, ahead +z. */
function near(a: Actor, yaw: number, at: number[], fingers: number[], palm: number[], elbow: number[]): Reach {
  const q = new THREE.Quaternion().setFromAxisAngle(v3(0, 1, 0), yaw), d = (n: number[]) => v3(n[0], n[1], n[2]).normalize().applyQuaternion(q)
  return { at: v3(at[0], at[1], at[2]).applyQuaternion(q).add(a.rig.at('Eye_L').lerp(a.rig.at('Eye_R'), 0.5)), fingers: d(fingers), palm: d(palm), elbow: d(elbow) }
}

export class DeckSet implements PrologueSet {
  readonly scene = new THREE.Scene()
  private root = new THREE.Group()
  private deck: Deck
  private probe = new Probe()
  private key = new THREE.SpotLight(0xfff6ea, 0, 9, 0.62, 0.9, 1.6)
  private rim = new THREE.SpotLight(0xe6f0ff, 0, 9, 0.7, 0.9, 1.6)
  private podLight = new THREE.PointLight(0x9fd6ff, 0, 3.2, 1.6)
  private headlamp = new THREE.SpotLight(0xe8f1ff, 0, 20, 0.42, 0.7, 1.3)
  /** The head lamp's light caught by the cold air. */
  private beam = new THREE.Mesh(new THREE.ConeGeometry(1.5, 5, 40, 1, true).translate(0, -2.5, 0), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: 'varying float vK; varying vec3 vN; varying vec3 vP; void main() { vK = clamp(-position.y / 5.0, 0.0, 1.0); vN = normalMatrix * normal; vec4 p = modelViewMatrix * vec4(position, 1.0); vP = p.xyz; gl_Position = projectionMatrix * p; }',
    fragmentShader: 'varying float vK; varying vec3 vN; varying vec3 vP; void main() { float k = clamp(vK, 0.0, 1.0); float f = clamp(abs(dot(normalize(vN), normalize(vP))), 0.0, 1.0); gl_FragColor = vec4(vec3(0.75, 0.87, 1.0), 0.16 * f * f * (1.0 - k) * (1.0 - k) * smoothstep(0.0, 0.03, k)); }',
  }))
  private lampGlow = glow(0xdcebff, 0.16, 0.7)
  private vapour = new Puffs(90, 0xd6e6f5)
  private captain: Actor
  private crew: Actor[]
  private robot: Actor | null
  /** The commander, whose eyes some shots are seen through; the head is hidden in those. */
  private me: Actor
  private myHead: THREE.Object3D[]
  private helmet = new Helmet()
  private gaze = new Gaze()
  private acts = new Map<Actor, Act>()
  private shot = ''
  private probed = ''
  private probeAt = v3(0, 1.5, 0)
  private probeKey = ''
  private cued = new Set<string>()
  private clock = 0
  onCue: (id: 'segment' | 'pod') => void = () => {}

  constructor(kit: HeroKit, cast: Cast, private low: boolean) {
    this.scene.add(this.root)
    this.root.position.copy(ROOT)
    this.scene.background = new THREE.Color(0x010203)
    this.scene.fog = new THREE.FogExp2(0x05080c, 0.012)
    this.deck = new Deck(kit, low, frost())
    this.root.add(this.deck.group)
    for (const l of [this.key, this.rim]) {
      l.castShadow = !low
      l.shadow.mapSize.setScalar(2048)
      l.shadow.bias = -0.0004
      l.shadow.normalBias = 0.012
      l.shadow.radius = 5
      l.shadow.camera.near = 0.3
    }
    this.root.add(this.key, this.key.target, this.rim, this.rim.target, this.podLight, this.headlamp, this.headlamp.target, this.beam, this.lampGlow, this.vapour.group)
    this.captain = new Actor(kit.person(cast.crew[0]), false, 1)
    this.crew = cast.crew.slice(1, 4).map((h, i) => new Actor(kit.person(h), false, i + 2))
    const r = kit.robot(cast.robot)
    this.robot = r ? new Actor(r.model, true, 9, 0, r.face) : null
    const me = kit.person(cast.crew[4])
    this.myHead = splitHead(me)
    this.me = new Actor(me, false, 6)
    for (const a of this.all()) this.root.add(a.group)
    this.scene.add(this.helmet.group)
    this.sleepers()
    this.scene.environmentIntensity = 1.15
  }

  private all(): Actor[] { return [this.captain, ...this.crew, ...(this.robot ? [this.robot] : []), this.me] }

  /** The ones who stay asleep: suits frozen where they stand, behind frosted glass. */
  private sleepers(): void {
    const near = this.low ? 7 : 14
    const a = this.captain, at: THREE.Matrix4[] = []
    a.update({ stand: { x: 0, z: 0, yaw: 0 }, still: 1, crouch: () => SLUMP }, 0, 0)
    for (let i = 0; i < near; i++) {
      if (OPEN.includes(i) || i === MINE) continue
      const s = inPod(i)
      at.push(new THREE.Matrix4().compose(v3(s.x, 0.222, s.z), new THREE.Quaternion().setFromAxisAngle(v3(0, 1, 0), s.yaw), v3(1, 1, 1)))
    }
    for (const f of freeze(a.group)) {
      if (!['suit', 'cloth', 'white', 'visor', 'glove'].includes(f.part)) continue
      const im = new THREE.InstancedMesh(f.geometry, f.material, at.length)
      at.forEach((m, i) => im.setMatrixAt(i, m))
      im.frustumCulled = false
      this.root.add(im)
    }
  }

  private power(lit: (bay: number) => number, dark: (bay: number) => number): void {
    for (let b = 0; b < BAYS; b++) this.deck.light(b, lit(b), dark(b))
  }

  private enter(shot: string): void {
    this.shot = shot
    this.cued.clear()
    this.acts.clear()
    const cap = inPod(OPEN[0]), z = cap.z
    if (this.robot) this.robot.group.visible = shot !== 'power'
    // Whoever is not up yet stands asleep in their pod.
    ;[this.captain, ...this.crew, this.me].forEach((c, k) => this.acts.set(c, { stand: inPod([...OPEN, MINE][k]), ground, still: 1, crouch: () => SLUMP }))
    this.key.intensity = this.rim.intensity = this.podLight.intensity = this.headlamp.intensity = 0
    for (const i of [...OPEN, MINE]) this.deck.door(i, 0)
    const mine = shot === 'wake' || shot === 'crew'
    this.helmet.group.visible = mine
    this.helmet.cut()
    this.gaze.cut()
    this.myHead.forEach(m => (m.visible = !mine))
    const out: Stand = { x: 0.42, z: z + 0.12, yaw: -1.75 }
    const bot: Stand = { x: -0.62, z: z - 0.28, yaw: 1.25 }
    const eyes = (a: Actor | null) => () => (a ? a.rig.at('Head').add(v3(0, 0.05, 0)) : null)
    const botFace = eyes(this.robot), capFace = eyes(this.captain)
    if (shot === 'patrol' && this.robot) {
      const w = planWalk({ x: -0.1, z: -14, yaw: 0 }, { x: 0.02, z: 2.5, yaw: 0 }, -3, { stride: 0.62, T: 0.62 })
      this.acts.set(this.robot, { stand: { x: -0.1, z: -14, yaw: 0 }, walks: [w], look: t => { const h = this.robot!.rig.at('Hips'); return v3(Math.sin(t * 0.8) * 2.2, 1.35, h.z + 2.4) } })
    }
    if (shot === 'open') {
      this.deck.door(OPEN[0], 0)
      const w = planWalk(cap, out, 4.3, { stride: 0.52, T: 0.72, ground, first: 'R' })
      const frame = Deck.pod(OPEN[0])
      this.acts.set(this.captain, {
        stand: cap, walks: [w], ground, still: 0,
        look: t => (t < 3 ? v3(-0.4, 1.35 - 0.25 * (1 - smooth(1.5, 3, t)), z) : t < 5.6 ? v3(-0.4, lerp(1.5, 0.5, smooth(3.2, 4.2, t)), z) : botFace()),
        crouch: t => SLUMP + 0.02 * smooth(3.3, 4.1, t) - (SLUMP + 0.02) * smooth(5.4, 6.4, t),
        lean: t => [0.16 * smooth(3.4, 4.4, t) * (1 - smooth(6, 7.4, t)), 0, 0],
        // A hand on the door frame while finding their feet.
        gestures: [{ side: 'R', from: 3.2, to: 5.9, in: 0.9, out: 0.8, curl: 0.45, reach: () => ({ at: v3(frame.x - 0.33, 1.2, z - 0.25), fingers: v3(-0.4, 0.9, 0).normalize(), palm: v3(0, 0, -1), elbow: v3(0.2, -1, 0.5) }) }],
      })
      if (this.robot) this.acts.set(this.robot, { stand: { x: -0.72, z: z - 0.75, yaw: 0.95 }, look: capFace, gestures: [{ side: 'L', from: 3.6, to: 7.6, in: 0.9, curl: 0.12, reach: () => ({ at: v3(-0.18, 1.02, z - 0.38), fingers: v3(0.8, 0.05, 0.5).normalize(), palm: v3(0, 1, 0) }) }] })
    }
    if (shot === 'talk') {
      this.deck.door(OPEN[0], 1.9)
      this.acts.set(this.captain, {
        stand: out, look: t => (t < 1.1 ? v3(-1.2, 1.35, z + 2.5) : botFace()), talk: [[0.7, 2.3]],
        gestures: [{ side: 'R', from: -1, to: 2.7, out: 1.1, curl: 0.3, reach: () => near(this.captain, out.yaw, [-0.085, -0.075, 0.15], [0.55, 0.8, -0.05], [0.1, 0, -1], [-0.5, -1, 0.1]) }],
      })
      if (this.robot) this.acts.set(this.robot, { stand: bot, look: capFace, talk: [[3.6, 7.6]], gestures: [{ side: 'R', from: 4.6, to: 7.4, in: 0.9, out: 0.9, curl: 0.15, reach: () => ({ at: v3(-0.16, 1.14, z + 0.16), fingers: v3(0.88, 0.1, 0.42).normalize(), palm: v3(-0.12, 1, 0.1).normalize() }) }] })
    }
    if (shot === 'wake') {
      this.deck.door(OPEN[0], 1.9)
      const bed = inPod(MINE), hand = v3(-0.93, 1.13, bed.z - 0.27)
      this.acts.set(this.captain, { stand: { x: 0.68, z: 2.2, yaw: -1.1 }, look: eyes(this.me), talk: [[6.2, 9]] })
      if (this.robot) this.acts.set(this.robot, { stand: { x: -0.58, z: bed.z - 0.56, yaw: -0.95 }, look: eyes(this.me), lean: t => [0.12 * smooth(5, 6, t) * (1 - smooth(10, 11, t)), 0, 0], gestures: [{ side: 'R', from: 5.4, to: 11, in: 1, out: 1, curl: 0.18, reach: () => ({ at: hand, fingers: v3(-0.55, 0.05, 0.6).normalize(), palm: v3(0, 1, 0) }) }] })
      this.acts.set(this.me, {
        stand: bed, ground, walks: [planWalk(bed, ME, 8.4, { stride: 0.5, T: 0.85, ground, first: 'R' })],
        crouch: t => SLUMP * (1 - smooth(9, 10.2, t)), lean: t => [0.14 * smooth(7, 8.2, t) * (1 - smooth(9.6, 10.8, t)), 0, 0],
        gestures: [{ side: 'L', from: 6.6, to: 9.9, in: 1.3, out: 0.9, curl: 0.3, reach: () => ({ at: hand.clone().add(v3(-0.1, 0.05, 0.1)), fingers: v3(0.85, -0.1, -0.35).normalize(), palm: v3(0, -1, 0) }) }],
      })
    }
    if (shot === 'crew') {
      this.deck.door(MINE, 1.9)
      this.acts.set(this.me, { stand: { ...ME, z: 3.35 }, ground })
      this.deck.door(OPEN[0], 1.9)
      this.acts.set(this.captain, { stand: { ...out, x: 0.68, yaw: -2.7 }, look: t => (t < 4 ? v3(-0.6, 1.5, z - 3) : v3(0.4, 1.5, z - 4)) })
      if (this.robot) this.acts.set(this.robot, { stand: { x: -0.78, z: z - 0.1, yaw: -2.85 }, look: t => v3(0.3, 1.4, z - 3 - t * 0.2) })
      this.crew.forEach((c, k) => {
        const from = inPod(OPEN[k + 1]), t0 = 1.7 + k * 0.75
        const to = WATCH[k]
        this.acts.set(c, { stand: from, walks: [planWalk(from, to, t0, { stride: 0.62, T: 0.8, ground })], ground, crouch: t => SLUMP * (1 - smooth(t0 + 0.5, t0 + 1.3, t)), look: t => (t < t0 + 1.2 ? v3(0, 0.9, from.z) : capFace()), lean: t => [0.09 * smooth(t0 - 0.6, t0 + 0.4, t) * (1 - smooth(t0 + 1.5, t0 + 3, t)), 0, 0] })
      })
    }
    for (const a of this.all()) a.cut()
  }

  /** The lamps over a spot, as one that casts a shadow, and the ones behind as an edge light. */
  private lampsOver(x: number, z: number, k = 1): void {
    this.key.position.set(x - 0.85, 2.5, z + 1.1)
    this.key.target.position.set(x, 1.0, z)
    this.key.intensity = 14 * k
    this.rim.position.set(x + 0.35, 2.5, z - 1.6)
    this.rim.target.position.set(x, 1.1, z)
    this.rim.intensity = 13 * k
  }

  update(shot: string, t: number, dt: number, _look: Look): View {
    if (shot !== this.shot) this.enter(shot)
    this.clock += dt
    const z = inPod(OPEN[0]).z, fog = this.scene.fog as THREE.FogExp2
    const breathe = (b: number) => 0.95 + 0.05 * Math.sin(this.clock * 0.8 + b * 1.7)
    lightGain.value.set(0.25, shot === 'patrol' ? 1.2 : 1)
    let view: View
    if (shot === 'patrol') {
      this.power(() => 0, breathe)
      fog.color.setRGB(0.004, 0.008, 0.013)
      this.probeAt.set(0, 1.5, -6)
      this.probeKey = 'dark'
      view = { pos: v3(0.62, 1.32, 1.5 - t * 0.05), look: v3(-0.12, 1.28, -8), fov: 34 }
    } else if (shot === 'power') {
      const n = Math.max(0, (t - 1.2) / 0.3), full = Math.floor(n)
      // From the far end toward us; tubes catch with a flicker.
      const on = (b: number) => { const k = n - (BAYS - 1 - b); return k <= 0 ? 0 : k < 0.9 ? (Math.sin(k * 40) > 0.1 ? 0.75 : 0.08) : 1 }
      if (n > 0 && full < BAYS && !this.cued.has(`s${full}`)) { this.cued.add(`s${full}`); if (full % 2 === 0) this.onCue('segment') }
      this.power(on, b => breathe(b) * (1 - 0.25 * on(b)))
      const k = clamp01(n / BAYS)
      fog.color.setRGB(lerp(0.004, 0.02, k), lerp(0.008, 0.024, k), lerp(0.013, 0.029, k))
      this.probeAt.set(0, 1.5, 0)
      this.probeKey = `p${Math.min(BAYS + 1, full)}`
      view = { pos: v3(0.25, lerp(1.25, 1.6, smooth(0, 7, t)), lerp(5.6, 5.0, smooth(0, 9, t))), look: v3(-0.12, 1.36, -8), fov: 50 }
    } else {
      this.power(() => 1, () => 0.75)
      fog.color.setRGB(0.02, 0.024, 0.029)
      this.probeAt.set(-0.1, 1.45, z)
      this.probeKey = 'lit'
      this.lampsOver(0.35, z)
      if (shot === 'open') {
        const pod = Deck.pod(OPEN[0])
        const o = t < 0.9 ? 0 : 1.9 * (0.06 * smooth(0.9, 1.2, t) + 0.94 * smooth(1.5, 3.3, t))
        this.deck.door(OPEN[0], o)
        if (t > 0.8 && !this.cued.has('pod')) { this.cued.add('pod'); this.onCue('pod') }
        this.podLight.position.set(pod.x - 0.25, 1.9, z)
        this.podLight.intensity = 1.1 * smooth(0.2, 1.4, t)
        // Cold air spills over the sill and rolls along the floor.
        if (t > 0.95 && t < 4.6) for (let i = 0; i < (this.low ? 1 : 2); i++) if (Math.random() < dt * 34 * (1 - smooth(3, 4.6, t))) {
          this.vapour.emit(v3(pod.x - 0.45, 0.3 + Math.random() * 1.1, z + (Math.random() - 0.5) * 0.7), v3(-0.55 - Math.random() * 0.5, -0.4, (Math.random() - 0.5) * 0.5), 0.22, 2.6, 0.5, 0.13)
        }
        const k = smooth(0, 8, t)
        view = { pos: mixV(v3(-0.95, 1.5, z + 2.0), v3(-0.62, 1.52, z + 2.35), k), look: mixV(v3(1.2, 1.22, z), v3(0.25, 1.2, z - 0.05), k), fov: 40 }
      } else if (shot === 'talk') {
        view = { pos: v3(-0.40 + t * 0.012, 1.56, z + 1.75), look: v3(-0.02, 1.43, z - 0.1), fov: 33 }
      } else if (shot === 'wake') {
        const pod = Deck.pod(MINE)
        this.deck.door(MINE, t < 4.9 ? 0 : 1.9 * (0.05 * smooth(4.9, 5.2, t) + 0.95 * smooth(5.4, 7, t)))
        if (t > 4.8 && !this.cued.has('pod')) { this.cued.add('pod'); this.onCue('pod') }
        this.podLight.position.set(pod.x + 0.2, 1.85, pod.z)
        this.podLight.intensity = 0.7
        if (t > 4.95 && t < 8) for (let i = 0; i < (this.low ? 1 : 2); i++) if (Math.random() < dt * 24 * (1 - smooth(6.6, 8, t))) {
          this.vapour.emit(v3(pod.x + 0.5, 0.4 + Math.random() * 0.9, pod.z + (Math.random() - 0.5) * 0.7), v3(0.55 + Math.random() * 0.4, -0.35, (Math.random() - 0.5) * 0.5), 0.2, 2.4, 0.5, 0.1)
        }
        this.lampsOver(0, 2.5)
        this.probeAt.set(-0.3, 1.45, 2.6)
        this.probeKey = 'mine'
        view = { pos: v3(0, 0, 0), look: v3(0, 0, 1), fov: 56 }
      } else {
        this.deck.door(OPEN[0], 1.9)
        OPEN.slice(1).forEach((i, k) => {
          this.deck.door(i, (k === 1 ? 2 : 1.6) * smooth(-0.2 + k * 0.6, 1.5 + k * 0.6, t))
          const p = Deck.pod(i)
          if (t > 0.2 + k * 0.6 && t < 2.4 + k * 0.6 && Math.random() < dt * 14) this.vapour.emit(v3(p.x - p.side * 0.45, 0.5, p.z), v3(-p.side * 0.6, -0.25, (Math.random() - 0.5) * 0.5), 0.25, 2.2, 0.45, 0.1)
        })
        this.lampsOver(0, z - 2.2)
        this.key.position.set(-0.5, 2.5, z + 0.4)
        this.rim.position.set(0.25, 2.5, z - 5.2)
        view = { pos: v3(0, 0, 0), look: v3(0, 0, 1), fov: 50 }
      }
    }
    this.vapour.update(dt, 0.9)
    for (const a of this.all()) if (a.group.visible) { const act = this.acts.get(a); if (act) a.update(act, t, dt) }
    if (this.helmet.group.visible) view = this.through(shot, t, dt, view.fov)
    if (shot === 'patrol' && this.robot) {
      const h = this.robot.rig.at('Head'), f = v3(0, 0, 1).applyQuaternion(this.robot.rig.turn('Head'))
      this.headlamp.position.copy(h).addScaledVector(f, 0.16)
      this.headlamp.target.position.copy(h).addScaledVector(f, 6).add(v3(0, -1.2, 0))
      this.headlamp.intensity = 4.5
      // The pods it passes light its near side.
      this.podLight.position.set(h.x - 0.45, h.y, h.z + 0.6)
      this.podLight.intensity = 1.3
      this.beam.visible = true
      this.beam.position.copy(this.headlamp.position)
      this.beam.quaternion.setFromUnitVectors(v3(0, -1, 0), this.headlamp.target.position.clone().sub(this.headlamp.position).normalize())
      this.lampGlow.position.copy(this.headlamp.position)
    } else this.beam.visible = false
    this.lampGlow.visible = this.beam.visible
    shadeUnder(this.all())
    view.near = 0.05
    view.far = 80
    void FAR; void walkEnd
    return view
  }

  /** What the commander sees. */
  private through(shot: string, t: number, dt: number, fov: number): View {
    const eye = this.me.rig.at('Eye_L').lerp(this.me.rig.at('Eye_R'), 0.5)
    const face = (a: Actor | null, d = v3(0, 1.4, -6)) => (a ? a.rig.at('Head').add(v3(0, 0.02, 0)) : d)
    const roll = 0.012 * Math.sin(t * 0.7)
    if (shot === 'crew') {
      this.helmet.set({ ...AWAKE, eyes: smooth(0, 0.35, t), display: 1 - smooth(0.7, 1.1, t), mist: 0.14 + 0.05 * Math.sin(t * 1.8) }, dt)
      return this.gaze.view(eye, t < 6 ? v3(0, 1.3, -1.5) : face(this.crew[0]), dt, fov, roll)
    }
    this.helmet.set(waking(t), dt)
    const bot = face(this.robot), cap = face(this.captain)
    const at = t < 5.4 ? v3(0.6, 1.05 + 0.25 * smooth(2.4, 4, t), 3.0) : t < 6.6 ? bot.lerp(cap, 0.4) : t < 7.6 ? cap.lerp(bot, 0.35) : t < 9.4 ? v3(-0.75, 0.95, 2.72) : t < 11 ? cap : v3(0, 1.35, -1.5)
    return this.gaze.view(eye, at, dt, fov, roll + 0.05 * (1 - smooth(2.5, 6, t)))
  }

  renew(): void { this.probed = '' }

  before(r: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera): void {
    this.helmet.fit(camera)
    if (this.probeKey === this.probed) return
    this.probed = this.probeKey
    this.scene.updateMatrixWorld()
    this.probe.take(r, this.scene, this.probeAt.clone().add(ROOT), [...this.all().map(a => a.group), this.vapour.group, this.helmet.group])
  }
}
