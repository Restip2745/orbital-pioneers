import * as THREE from 'three'
import { cloneModel, modelClip } from './assets'

/**
 * A recon team on the ground: small crew figures and their robot team-mates
 * walking search patterns near their lander. Purely visual; it reads the team's
 * make-up from the mission and never touches game state.
 *
 * The group's local frame is in metres: +Y is up (the terrain face normal at
 * the site), X/Z lie along the surface. The scene places and scales the group
 * and says how high the ground is at each point; this class only moves figures
 * within it.
 */

/** Figures are drawn this many times life size so they read from a few hundred metres up. */
export const FIGURE_SCALE = 4.5
/** Height of a crew figure as drawn, metres. */
export const FIGURE_HEIGHT_M = 1.8 * FIGURE_SCALE

export interface TeamMakeup {
  /** Crew able to work outside. */
  people: number
  /** Injured crew: they stay by the lander. */
  injured: number
  /** Working robots. */
  robots: number
  /** Broken-down robots: they stop where they were. */
  robotsDown: number
  /** Storm, recall or stay over: everyone back to the lander. */
  gather: boolean
  /** They are putting a building up: they work round it, this far from its middle (metres), instead of searching. */
  site?: number
}

type Role = 'person' | 'robot'

interface Figure {
  obj: THREE.Object3D
  /** Fake cast shadow on the ground: the camera looks almost straight down, so this is what makes a figure read. */
  shadow: THREE.Mesh
  role: Role
  /** 'field' searches; 'lander' waits by the lander; 'down' is a dead robot. */
  mode: 'field' | 'lander' | 'down'
  pos: THREE.Vector2
  target: THREE.Vector2
  wait: number
  heading: number
  step: number
  /** Game seconds spent looking around, drives the slow sweep while stopped. */
  look: number
  /** Moved this frame (the walk bob shows only then). */
  walking: boolean
  /** Index for spacing figures around the lander when gathered. */
  slot: number
  /** What it does while stopped, and its motions (none for a stand-in). */
  task: string
  rig: Rig | null
  /** Night only: helmet or head lamp, and the patch of ground it lights ahead. */
  lamp: THREE.Sprite
  pool: THREE.Mesh
}

/** At most this many of each shown, so a big team stays cheap to draw. */
const MAX_SHOWN = 8
/** Walking pace in game time, m/s: suited crew on rough ground, robots a bit faster. */
const SPEED: Record<Role, number> = { person: 1.1, robot: 1.5 }
const ROAM: Record<Role, number> = { person: 45, robot: 70 }
/** How long a stop to look, sample and log lasts, game seconds (min, spread). */
const STOP: Record<Role, [number, number]> = { person: [180, 420], robot: [90, 300] }
/** Metres walked per stride half-cycle, for the stand-in figures' bob. */
const STRIDE = 0.8
/** Ground a walking clip covers a second, life size (tools/blender/rig.py). */
const CLIP_PACE = 1.2
/** Most of a clip played in one frame, seconds: at high game speeds the legs would only flicker. */
const MAX_CLIP_STEP = 0.03
/** What each does at a stop, and when back at the lander. */
const TASKS: Record<Role, string[]> = { person: ['Kneel', 'Idle', 'Kneel', 'Point'], robot: ['Scan', 'Work', 'Scan'] }
const BUILDING: Record<Role, string[]> = { person: ['Weld', 'Kneel', 'Weld', 'Point'], robot: ['Work', 'Work', 'Scan'] }
const WAITING: Record<Role, string[]> = { person: ['Talk', 'Idle'], robot: ['Idle', 'Scan'] }
/** Most legs of walk/stop worked through in one frame; past that the rest of the frame's time is skipped. */
const MAX_LEGS = 6

export class FieldTeam {
  readonly group = new THREE.Group()
  /** Height of the ground at a point, local metres. */
  ground: (x: number, z: number) => number = () => 0
  private figures: Figure[] = []
  private key = ''
  private centre = new THREE.Vector2()
  private lander = new THREE.Vector2()
  private gather = false
  private site = 0
  /** Sun direction in the group's frame (+Y up). */
  private sun = new THREE.Vector3(0, 1, 0)
  /** 0 by day, 1 at night: fades the work lamps in. */
  private night = 0

  /** How dark it is at the site (0 day, 1 night). */
  setNight(k: number): void {
    this.night = k
  }

  /** Where the team is now, on average (local metres): the scene hangs its floodlight over it. */
  centroid(out: THREE.Vector2): THREE.Vector2 {
    out.set(0, 0)
    const live = this.figures.filter(f => f.mode !== 'down')
    if (!live.length) return out.copy(this.lander)
    for (const f of live) out.add(f.pos)
    return out.divideScalar(live.length)
  }

  /** The sun's direction in this group's local frame; drives the ground shadows. */
  setSun(dir: THREE.Vector3): void {
    this.sun.copy(dir).normalize()
  }

  /** Update who is out there, where the search is centred and where the lander stands (local metres). */
  sync(team: TeamMakeup, centre: THREE.Vector2, lander: THREE.Vector2): void {
    this.centre.copy(centre)
    this.lander.copy(lander)
    this.gather = team.gather
    this.site = team.site ?? 0
    const people = Math.min(MAX_SHOWN, team.people + team.injured)
    const injured = Math.min(people, team.injured)
    const robots = Math.min(MAX_SHOWN, team.robots + team.robotsDown)
    const down = Math.min(robots, team.robotsDown)
    const key = `${people}/${injured}/${robots}/${down}`
    if (key === this.key) return
    this.key = key
    this.rebuild(people, injured, robots, down)
  }

  private rebuild(people: number, injured: number, robots: number, down: number): void {
    // Keep figures that still fit so nobody teleports when the team changes.
    const old = { person: this.figures.filter(f => f.role === 'person'), robot: this.figures.filter(f => f.role === 'robot') }
    for (const f of this.figures) this.group.remove(f.obj, f.shadow, f.pool)
    this.figures = []
    const make = (role: Role, i: number, mode: Figure['mode']): void => {
      const prev = old[role][i]
      const obj = prev?.obj ?? makeFigure(role)
      const f: Figure = prev ?? {
        obj, role, mode, slot: 0, shadow: new THREE.Mesh(shadowGeo, shadowMat), ...makeLamp(obj, role),
        // New figures step out of the lander.
        pos: this.lander.clone().add(new THREE.Vector2((Math.random() - 0.5) * 20, (Math.random() - 0.5) * 20)),
        target: new THREE.Vector2(), wait: Math.random() * STOP[role][0], heading: Math.random() * Math.PI * 2, step: Math.random() * 10, look: Math.random() * 300, walking: false,
        task: TASKS[role][this.figures.length % TASKS[role].length], rig: makeRig(obj, role),
      }
      f.mode = mode
      f.slot = this.figures.length
      if (mode === 'down') {
        // Dead where it was, face down in the dust.
        obj.rotation.set(1.46, f.heading, 0, 'YXZ')
        if (f.rig) play(f.rig, 'Idle', 1, 0)
      } else {
        obj.rotation.set(0, f.heading, 0, 'YXZ')
        if (!prev) this.pickTarget(f)
      }
      this.group.add(obj)
      this.group.add(f.shadow)
      this.group.add(f.pool)
      this.figures.push(f)
    }
    for (let i = 0; i < people; i++) make('person', i, i < people - injured ? 'field' : 'lander')
    for (let i = 0; i < robots; i++) make('robot', i, i < robots - down ? 'field' : 'down')
  }

  /** A spot in a ring round the lander's foot, one per figure. */
  private landerSpot(f: Figure, out: THREE.Vector2): THREE.Vector2 {
    const a = f.slot * 2.39996
    const r = 22 + (f.slot % 3) * 6
    return out.set(this.lander.x + Math.cos(a) * r, this.lander.y + Math.sin(a) * r)
  }

  /** A random search point around the current survey centre, or a place at the foot of the building going up. */
  private pickTarget(f: Figure): void {
    if (this.site) {
      // On round the building rather than across it: a stretch of the way at most, one figure in seven off to the lander for parts.
      const d = f.pos.clone().sub(this.centre)
      if (d.length() < this.site * 1.8 && Math.random() < 1 / 7) { this.landerSpot(f, f.target); return }
      const a = Math.atan2(d.y, d.x) + (Math.random() - 0.5) * 1.2, r = this.site * (1 + Math.random() * 0.25)
      f.target.set(this.centre.x + Math.cos(a) * r, this.centre.y + Math.sin(a) * r)
      return
    }
    const r = ROAM[f.role] * Math.sqrt(Math.random())
    const a = Math.random() * Math.PI * 2
    f.target.set(this.centre.x + Math.cos(a) * r, this.centre.y + Math.sin(a) * r)
  }

  /**
   * Advance everyone by dt GAME seconds, so they keep the same pace as the
   * clock: frozen while paused, a time-lapse at the fast speeds. A big step
   * is worked through leg by leg (walk, stop, next point) instead of one long
   * stride, so nobody cuts straight across the map.
   */
  update(dt: number): void {
    dt = Math.max(0, dt)
    // Above about 30× real time a stride is shorter than a frame: no bob, it would only flicker.
    const bobbing = dt > 0 && dt < 0.5
    const d = new THREE.Vector2(), from = new THREE.Vector2()
    for (const f of this.figures) {
      from.copy(f.pos)
      if (f.mode !== 'down') {
        const home = f.mode === 'lander' || this.gather
        let left = dt
        f.walking = false
        for (let leg = 0; left > 0 && leg < MAX_LEGS; leg++) {
          if (home) this.landerSpot(f, f.target)
          d.copy(f.target).sub(f.pos)
          const dist = d.length()
          if (dist > 1 && (home || f.wait <= 0)) {
            // Walking.
            const t = Math.min(left, dist / SPEED[f.role])
            f.pos.addScaledVector(d.divideScalar(dist), SPEED[f.role] * t)
            let turn = Math.atan2(d.x, d.y) - f.heading
            turn = Math.atan2(Math.sin(turn), Math.cos(turn))
            f.heading += turn * Math.min(1, t * 3)
            f.step += (SPEED[f.role] * t / STRIDE) * Math.PI
            if (home) f.wait = 0
            left -= t
            f.walking = true
          } else if (home) {
            // At the lander: stand by.
            f.walking = false
            break
          } else if (f.wait <= 0) {
            // Arrived: stop and search for a while.
            const [a, b] = STOP[f.role]
            f.wait = a + Math.random() * b
            const tasks = this.site ? BUILDING[f.role] : TASKS[f.role]
            f.task = tasks[Math.floor(Math.random() * tasks.length)]
            // At the work face: turn to it.
            if (this.site) f.heading = Math.atan2(this.centre.x - f.pos.x, this.centre.y - f.pos.y)
            f.walking = false
          } else {
            // Searching: look around, sweep the ground (robots turn slower).
            const t = Math.min(left, f.wait)
            f.wait -= t
            f.look += t
            f.heading += Math.sin(f.look * 0.02 + f.slot) * t * (f.role === 'person' ? 0.01 : 0.005)
            left -= t
            f.walking = false
            if (f.wait <= 0) this.pickTarget(f)
          }
        }
      }
      const y = this.ground(f.pos.x, f.pos.y)
      this.placeShadow(f, y)
      this.placeLamp(f)
      if (f.mode === 'down') {
        f.obj.position.set(f.pos.x, y + 0.2 * FIGURE_SCALE, f.pos.y)
        continue
      }
      if (f.rig && dt > 0) {
        const home = f.mode === 'lander' || this.gather
        const act = f.walking ? 'Walk' : home ? WAITING[f.role][f.slot % 2] : f.task
        // Steps match the ground covered, so feet don't slide.
        const step = f.walking ? f.pos.distanceTo(from) / (CLIP_PACE * FIGURE_SCALE) : dt
        play(f.rig, act, Math.min(1, Math.max(0.02, dt) * 4), Math.min(MAX_CLIP_STEP, step))
      }
      const bob = bobbing && f.walking && !f.rig ? Math.abs(Math.sin(f.step)) * 0.06 * FIGURE_SCALE : 0
      f.obj.position.set(f.pos.x, y + bob, f.pos.y)
      f.obj.rotation.y = f.heading
    }
  }

  private placeLamp(f: Figure): void {
    // A dead robot's lamp is out; everyone else works by lamplight after dark.
    const on = f.mode === 'down' ? 0 : this.night
    f.lamp.visible = f.pool.visible = on > 0.02
    if (!f.lamp.visible) return
    ;(f.lamp.material as THREE.SpriteMaterial).opacity = on
    ;(f.pool.material as THREE.MeshBasicMaterial).opacity = 0.55 * on
    // The pool sits a few metres ahead, where the figure is looking.
    const ahead = (f.role === 'person' ? 4 : 6) * FIGURE_SCALE * 0.5
    const x = f.pos.x + Math.sin(f.heading) * ahead, z = f.pos.y + Math.cos(f.heading) * ahead
    const r = 5
    f.pool.position.set(x, this.ground(x, z) + LIFT, z)
    f.pool.quaternion.setFromUnitVectors(UP, new THREE.Vector3(this.ground(x - r, z) - this.ground(x + r, z), 2 * r, this.ground(x, z - r) - this.ground(x, z + r)).normalize())
  }

  private placeShadow(f: Figure, y: number): void {
    const elev = Math.asin(Math.max(-1, Math.min(1, this.sun.y)))
    f.shadow.visible = elev > 0.03
    if (!f.shadow.visible) return
    if (f.mode === 'down') {
      // Lying flat: just the dark patch under it.
      f.shadow.position.set(f.pos.x + Math.sin(f.heading) * 0.95 * FIGURE_SCALE, y + LIFT, f.pos.y + Math.cos(f.heading) * 0.95 * FIGURE_SCALE)
      f.shadow.rotation.set(-Math.PI / 2, f.heading, 0, 'YXZ')
      f.shadow.scale.set(0.95 * FIGURE_SCALE, 2.1 * FIGURE_SCALE, 1)
      return
    }
    const h = 1.8 * FIGURE_SCALE
    const w = 0.6 * FIGURE_SCALE
    const len = Math.min(h * 5, h / Math.tan(elev))
    // Away from the sun along the ground.
    const az = Math.atan2(-this.sun.x, -this.sun.z)
    // Laid along the ground from the feet to where the head's shadow falls.
    const tip = this.ground(f.pos.x + Math.sin(az) * len, f.pos.y + Math.cos(az) * len)
    f.shadow.position.set(f.pos.x + Math.sin(az) * len / 2, (y + tip) / 2 + LIFT, f.pos.y + Math.cos(az) * len / 2)
    f.shadow.rotation.set(-Math.PI / 2 + Math.atan2(y - tip, len), az, 0, 'YXZ')
    f.shadow.scale.set(w, Math.max(w, len), 1)
  }

  dispose(): void {
    for (const f of this.figures) {
      this.group.remove(f.obj, f.shadow, f.pool)
      f.rig?.mixer.stopAllAction()
      ;(f.lamp.material as THREE.Material).dispose()
      ;(f.pool.material as THREE.Material).dispose()
    }
    this.figures = []
  }
}

const UP = new THREE.Vector3(0, 1, 0)
/** Shadows and lamplight lie this far over the ground, metres, so the ground doesn't cut through them. */
const LIFT = 0.25
const shadowGeo = new THREE.CircleGeometry(0.5, 12)
const shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.45, depthWrite: false })

/** Soft round light, bright in the middle: lamp glare and lit ground. */
let glowTex: THREE.Texture | undefined
function lampTexture(): THREE.Texture {
  if (glowTex) return glowTex
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const x = c.getContext('2d')!
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.35, 'rgba(255,255,255,0.45)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  x.fillStyle = g
  x.fillRect(0, 0, 64, 64)
  glowTex = new THREE.CanvasTexture(c)
  return glowTex
}
const poolGeo = new THREE.CircleGeometry(0.5, 20).rotateX(-Math.PI / 2)

/** A helmet or head lamp on the figure, and the pool of light it throws on the ground. */
function makeLamp(obj: THREE.Object3D, role: Role): { lamp: THREE.Sprite; pool: THREE.Mesh } {
  const lamp = new THREE.Sprite(new THREE.SpriteMaterial({ map: lampTexture(), color: 0xfff1d6, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }))
  // Figure-local units are life-size metres (the figure is scaled by FIGURE_SCALE).
  // On the head, so it nods and kneels with it.
  const head = obj.getObjectByName(role === 'person' ? 'Astronaut_Head' : 'Robot_Head')
  if (head) lamp.position.set(0, role === 'person' ? 0.18 : 0.16, 0.2)
  else lamp.position.set(0, role === 'person' ? 1.75 : 1.72, 0.2)
  lamp.scale.setScalar(1.2)
  lamp.visible = false
  ;(head ?? obj).add(lamp)
  const pool = new THREE.Mesh(poolGeo, new THREE.MeshBasicMaterial({ map: lampTexture(), color: 0xffe2b0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }))
  const r = (role === 'person' ? 7 : 10) * FIGURE_SCALE * 0.5
  pool.scale.set(r * 2, 1, r * 2)
  pool.visible = false
  return { lamp, pool }
}

const fallbackMat = new THREE.MeshStandardMaterial({ color: 0xe8e6e0, roughness: 0.7 })
const fallbackRobot = new THREE.MeshStandardMaterial({ color: 0xc8611c, roughness: 0.5 })
const MODEL: Record<Role, string> = { person: 'Astronaut', robot: 'Robot' }
/** Clips that play once and hold their last pose. */
const ONCE = new Set(['Kneel', 'Point'])

/** A figure's motions, blended by hand so they follow the game clock and stop with it. */
interface Rig {
  mixer: THREE.AnimationMixer
  acts: Map<string, { action: THREE.AnimationAction; length: number; time: number; weight: number }>
  now: string
}

function makeRig(obj: THREE.Object3D, role: Role): Rig | null {
  const rig: Rig = { mixer: new THREE.AnimationMixer(obj), acts: new Map(), now: '' }
  for (const name of new Set(['Walk', ...TASKS[role], ...BUILDING[role], ...WAITING[role]])) {
    const clip = modelClip(MODEL[role], name)
    if (!clip) continue
    const action = rig.mixer.clipAction(clip).play()
    action.setEffectiveWeight(0)
    rig.acts.set(name, { action, length: clip.duration, time: ONCE.has(name) ? 0 : Math.random() * clip.duration, weight: 0 })
  }
  if (!rig.acts.has('Walk') || !rig.acts.has('Idle')) return null
  play(rig, 'Idle', 1, 0)
  return rig
}

/** Move `step` seconds on in a motion, shifting `blend` (0–1) of the way over to it from the others. */
function play(rig: Rig, name: string, blend: number, step: number): void {
  if (!rig.acts.has(name)) name = 'Idle'
  if (name !== rig.now) {
    rig.now = name
    if (ONCE.has(name)) rig.acts.get(name)!.time = 0
  }
  for (const [n, a] of rig.acts) {
    a.weight += ((n === name ? 1 : 0) - a.weight) * blend
    if (a.weight < 0.01) a.weight = 0
    if (n === name) a.time = ONCE.has(n) ? Math.min(a.length - 1e-4, a.time + step) : (a.time + step) % a.length
    a.action.time = a.time
    a.action.setEffectiveWeight(a.weight)
  }
  rig.mixer.update(0)
}

function makeFigure(role: Role): THREE.Object3D {
  const model = cloneModel(MODEL[role])
  const o = new THREE.Group()
  if (model) {
    o.add(model)
  } else {
    // Stand-in if the model file did not load.
    const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 1.2, 4, 8), role === 'person' ? fallbackMat : fallbackRobot)
    m.position.y = 0.9
    o.add(m)
  }
  o.scale.setScalar(FIGURE_SCALE)
  return o
}
