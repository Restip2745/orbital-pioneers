import * as THREE from 'three'
import { cloneModel } from './assets'

/**
 * A recon team on the ground: small crew figures and survey rovers walking
 * search patterns near their lander. Purely visual; it reads the team's
 * make-up from the mission and never touches game state.
 *
 * The group's local frame is the ground plane in metres: +Y is up (the
 * terrain face normal), X/Z lie along the surface. The scene places and
 * scales the group; this class only moves figures within it.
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
  /** Night only: suit or rover lamp, and the patch of ground it lights ahead. */
  lamp: THREE.Sprite
  pool: THREE.Mesh
}

/** At most this many of each shown, so a big team stays cheap to draw. */
const MAX_SHOWN = 8
/** Walking pace in game time, m/s: suited crew on rough ground, survey rovers a bit faster. */
const SPEED: Record<Role, number> = { person: 1.1, robot: 2.5 }
const ROAM: Record<Role, number> = { person: 45, robot: 70 }
/** How long a stop to look, sample and log lasts, game seconds (min, spread). */
const STOP: Record<Role, [number, number]> = { person: [180, 420], robot: [90, 300] }
/** Metres walked per stride half-cycle, for the bob. */
const STRIDE = 0.8
/** Most legs of walk/stop worked through in one frame; past that the rest of the frame's time is skipped. */
const MAX_LEGS = 6

export class FieldTeam {
  readonly group = new THREE.Group()
  private figures: Figure[] = []
  private key = ''
  private centre = new THREE.Vector2()
  private lander = new THREE.Vector2()
  private gather = false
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
      }
      f.mode = mode
      f.slot = this.figures.length
      if (mode === 'down') {
        // Stalled where it was, listing to one side.
        obj.rotation.set(0, f.heading, 0.35)
      } else {
        obj.rotation.set(0, f.heading, 0)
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

  /** A random search point around the current survey centre. */
  private pickTarget(f: Figure): void {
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
    const d = new THREE.Vector2()
    for (const f of this.figures) {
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
      this.placeShadow(f)
      this.placeLamp(f)
      if (f.mode === 'down') {
        f.obj.position.set(f.pos.x, 0, f.pos.y)
        continue
      }
      const bob = bobbing && f.walking && f.role === 'person' ? Math.abs(Math.sin(f.step)) * 0.06 * FIGURE_SCALE : 0
      f.obj.position.set(f.pos.x, bob, f.pos.y)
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
    f.pool.position.set(f.pos.x + Math.sin(f.heading) * ahead, 0.08, f.pos.y + Math.cos(f.heading) * ahead)
  }

  private placeShadow(f: Figure): void {
    const elev = Math.asin(Math.max(-1, Math.min(1, this.sun.y)))
    f.shadow.visible = elev > 0.03
    if (!f.shadow.visible) return
    const h = (f.role === 'person' ? 1.8 : 1.2) * FIGURE_SCALE
    const w = (f.role === 'person' ? 0.6 : 1.1) * FIGURE_SCALE
    const len = Math.min(h * 5, h / Math.tan(elev))
    // Away from the sun along the ground.
    const az = Math.atan2(-this.sun.x, -this.sun.z)
    f.shadow.position.set(f.pos.x + Math.sin(az) * len / 2, 0.05, f.pos.y + Math.cos(az) * len / 2)
    f.shadow.rotation.set(-Math.PI / 2, 0, az, 'YXZ')
    f.shadow.scale.set(w, Math.max(w, len), 1)
  }

  dispose(): void {
    for (const f of this.figures) {
      this.group.remove(f.obj, f.shadow, f.pool)
      ;(f.lamp.material as THREE.Material).dispose()
      ;(f.pool.material as THREE.Material).dispose()
    }
    this.figures = []
  }
}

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

/** A helmet or rover lamp on the figure, and the pool of light it throws on the ground. */
function makeLamp(obj: THREE.Object3D, role: Role): { lamp: THREE.Sprite; pool: THREE.Mesh } {
  const lamp = new THREE.Sprite(new THREE.SpriteMaterial({ map: lampTexture(), color: 0xfff1d6, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }))
  // Figure-local units are life-size metres (the figure is scaled by FIGURE_SCALE).
  lamp.position.set(0, role === 'person' ? 1.6 : 0.9, role === 'person' ? 0.2 : 0.7)
  lamp.scale.setScalar(role === 'person' ? 1.2 : 1.6)
  lamp.visible = false
  obj.add(lamp)
  const pool = new THREE.Mesh(poolGeo, new THREE.MeshBasicMaterial({ map: lampTexture(), color: 0xffe2b0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }))
  const r = (role === 'person' ? 7 : 10) * FIGURE_SCALE * 0.5
  pool.scale.set(r * 2, 1, r * 2)
  pool.visible = false
  return { lamp, pool }
}

const fallbackMat = new THREE.MeshStandardMaterial({ color: 0xe8e6e0, roughness: 0.7 })

function makeFigure(role: Role): THREE.Object3D {
  const model = cloneModel(role === 'person' ? 'Astronaut' : 'Rover')
  const o = new THREE.Group()
  if (model) {
    o.add(model)
  } else {
    // Stand-in if the model file did not load.
    const m = role === 'person'
      ? new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 1.2, 4, 8), fallbackMat)
      : new THREE.Mesh(new THREE.BoxGeometry(1, 0.8, 1.2), fallbackMat)
    m.position.y = role === 'person' ? 0.9 : 0.4
    o.add(m)
  }
  o.scale.setScalar(FIGURE_SCALE)
  return o
}
