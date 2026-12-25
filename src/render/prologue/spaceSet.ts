import * as THREE from 'three'
import type { PlanetArchetype } from '../../data/types'
import { buildSatellite, setYardProgress } from '../models'
import {
  ArkRig, Builder, Figure, Puffs, ROOT, Star, buildSpace, glow, lerp, mixV, smooth, turned, v3, type Look, type PrologueSet, type View,
} from './common'
import { Surround, aimSun, type Shine } from './daylight'
import { Earth, buildWorldGlobe, type WorldGlobe } from './globe'

/**
 * Everything outside the ark: Earth and the orbital yard where it is fitted out, the departure,
 * the years between the stars and the arrival at the new world.
 *
 * 1 unit = 360 m (the ark is about 1.1 long and points along +X here). Earth is drawn far smaller
 * than life but curves away like it does from low orbit.
 *
 * Shots: sunrise, yard, dock (free camera), undock, away, coast, robot, brake, stage.
 */
const R = 100
const HEIGHT = 9
const X_AXIS_TURN = Math.PI / 2 // the ark model's nose is +Z

export class SpaceSet implements PrologueSet {
  readonly scene = new THREE.Scene()
  readonly root = new THREE.Group()
  readonly ark = new ArkRig()
  /** The ark's frame: nose along +X. */
  readonly arkFrame = new THREE.Group()
  private earth: Earth
  private yard = new THREE.Group()
  private arms: THREE.Group[] = []
  private yardModel = buildSatellite('shipyard')
  readonly sunDir = v3(-0.5, 0.42, 0.75).normalize()
  private sun = new THREE.DirectionalLight(0xfff2e2, 3.6)
  private surround = new Surround()
  private shine: Shine = { dir: v3(0, -1, 0), cos: 1, colour: new THREE.Color(0), dark: 0 }
  private stale = true
  readonly sky: THREE.Group
  private gas = new Puffs(40, 0xdfe8f4)
  private sparks = new Puffs(60, 0xffd9a0, true)
  private arc = glow(0xcfe2ff, 1)
  private weld = new THREE.PointLight(0xbfd8ff, 0, 0.12, 1.6)
  private robot: Figure | null = null
  private robotRoot = new THREE.Group()
  private target: WorldGlobe | null = null
  private targetHolder = new THREE.Group()
  private star = new Star()
  private starSize = 1
  private clock = 0
  private shot = ''
  onCue: (id: 'clamps' | 'ignite' | 'separate') => void = () => {}
  private cues = new Set<string>()

  constructor(low: boolean) {
    this.scene.add(this.root)
    this.root.position.copy(ROOT)
    this.earth = new Earth(R, this.sunDir, low)
    this.earth.group.position.y = -R - HEIGHT
    this.root.add(this.earth.group)
    this.sky = buildSpace()
    this.sky.add(this.star.group)
    this.scene.add(this.sky)
    this.sun.castShadow = !low
    this.sun.shadow.mapSize.setScalar(4096)
    this.root.add(this.sun, this.sun.target)
    this.arkFrame.rotation.y = X_AXIS_TURN
    this.arkFrame.add(this.ark.group)
    this.root.add(this.arkFrame, this.targetHolder, this.gas.group, this.sparks.group, this.weld, this.arc)
    this.buildYard()
    this.arkFrame.add(this.robotRoot)
  }

  private buildYard(): void {
    const y = this.yardModel
    y.scale.setScalar(0.42)
    y.rotation.y = X_AXIS_TURN
    this.ark.skin.dress(y)
    this.yard.add(y)
    this.yard.position.set(-0.15, -0.12, -1.75)
    this.root.add(this.yard)
    // Mooring arms from the yard to the ark's spine: a truss boom with a clamp at the end.
    const steel = new THREE.MeshStandardMaterial({ color: 0x8d969f, metalness: 0.7, roughness: 0.42 })
    const paint = new THREE.MeshStandardMaterial({ color: 0xc8742c, metalness: 0.35, roughness: 0.55 })
    for (const x of [0.42, -0.95]) {
      const b = new Builder()
      const len = 1.42
      for (const [dy, dx] of [[0.02, 0.02], [0.02, -0.02], [-0.02, 0.02], [-0.02, -0.02]]) b.tube(0.0028, len, dx, dy, -len / 2 - 0.1, steel, 'z', 0.0028, 6)
      for (let i = 0; i < 15; i++) {
        const z = -0.12 - (i / 14) * (len - 0.05)
        b.box(0.044, 0.004, 0.004, 0, 0.02, z, steel).box(0.044, 0.004, 0.004, 0, -0.02, z, steel)
        b.box(0.004, 0.044, 0.004, 0.02, 0, z, steel).box(0.004, 0.044, 0.004, -0.02, 0, z, steel)
        if (i < 14) b.box(0.003, 0.003, 0.108, 0, 0.02, z - 0.047, steel, { ry: i % 2 ? 0.4 : -0.4 })
      }
      b.box(0.07, 0.07, 0.03, 0, 0, -0.1, paint)
      b.box(0.02, 0.012, 0.06, 0, 0.032, -0.062, paint).box(0.02, 0.012, 0.06, 0, -0.032, -0.062, paint)
      const g = b.build(false)
      this.ark.skin.dress(g)
      const lamp = glow(0xffd6a0, 0.012, 0.7)
      lamp.position.set(0, 0.05, -0.1)
      g.add(lamp)
      g.position.x = x
      this.arms.push(g)
      this.root.add(g)
    }
  }

  /** The world the ark is bound for, once it has been drawn (for the arrival). */
  async setTarget(p: PlanetArchetype, seed: string, width: number): Promise<WorldGlobe> {
    const w = await buildWorldGlobe(p, seed, this.sunDir, width, 5)
    if (this.target) this.targetHolder.remove(this.target.group)
    this.target = w
    this.targetHolder.add(w.group)
    return w
  }

  /** Tint of the light at the destination. */
  starColor = new THREE.Color(1, 0.95, 0.87)

  private setSun(x: number, y: number, z: number): void {
    this.sunDir.set(x, y, z).normalize()
  }

  private fill(dir: THREE.Vector3, cos: number, colour: [number, number, number], dark: number): void {
    this.shine = { dir: dir.normalize(), cos, colour: new THREE.Color(...colour), dark }
    this.stale = true
  }

  renew(): void { this.stale = true }

  before(r: THREE.WebGLRenderer): void {
    if (!this.stale) return
    this.stale = false
    this.surround.take(r, this.scene, this.shine, this.sunDir)
  }

  private cue(id: 'clamps' | 'ignite' | 'separate'): void {
    if (this.cues.has(id)) return
    this.cues.add(id)
    this.onCue(id)
  }

  /** Where the hull is under a point in the ark's own frame, for standing a robot on it. */
  private hullAt(x: number, z: number): THREE.Vector3 {
    this.ark.group.updateWorldMatrix(true, true)
    const o = this.ark.group.localToWorld(v3(x, 0.6, z))
    const d = v3(0, -1, 0).transformDirection(this.ark.group.matrixWorld)
    const hit = new THREE.Raycaster(o, d, 0, 1).intersectObject(this.ark.ship.group, true)[0]
    return hit ? this.ark.group.worldToLocal(hit.point.clone()) : v3(x, 0.1, z)
  }

  private enter(shot: string): void {
    this.shot = shot
    this.cues.clear()
    const home = shot === 'sunrise' || shot === 'yard' || shot === 'dock' || shot === 'undock' || shot === 'away'
    this.earth.group.visible = home
    this.yard.visible = home && shot !== 'sunrise'
    this.arms.forEach(a => { a.visible = this.yard.visible; a.position.y = a.position.z = 0 })
    this.targetHolder.visible = shot === 'brake' || shot === 'stage'
    this.arkFrame.visible = shot !== 'sunrise'
    this.ark.group.position.set(0, 0, 0)
    this.ark.group.rotation.set(0, 0, 0)
    this.ark.cruise.position.set(0, 0, 0)
    this.ark.cruise.visible = true
    this.ark.cruisePlume.set(0, 0)
    this.robotRoot.visible = shot === 'robot'
    this.weld.intensity = 0
    this.arc.visible = false
    this.starSize = 1
    this.sun.color.setRGB(1, 0.95, 0.88)
    this.sun.intensity = 3.6
    // Earth fills what the sun leaves dark; further out there is only starlight.
    this.fill(home ? v3(0, -1, 0) : v3(0.5, -0.2, -0.8), home ? R / (R + HEIGHT) : shot === 'stage' ? 0.9 : 2, home ? [0.4, 0.5, 0.64] : [0.3, 0.17, 0.1], home ? 0.03 : 0.04)
    this.ark.setLights(shot === 'robot' ? 0.1 : 1, home ? 1 : 0.75)
    if (shot === 'robot' && !this.robot) {
      this.robot = new Figure('Robot', 0, 0, 0)
      this.robot.group.scale.setScalar(1 / 360)
      this.ark.skin.dress(this.robot.group)
      const at = this.hullAt(0.0585, -0.2)
      this.robotRoot.position.copy(at)
      this.robotRoot.rotation.y = 0.9
      this.robotRoot.add(this.robot.group)
      this.robot.act('Work')
    }
  }

  update(shot: string, t: number, dt: number, look: Look): View {
    const v = this.pose(shot, t, dt, look)
    // Shadows need sharp edges: the map covers the ark, or only the robot's corner of it.
    if (shot === 'robot') aimSun(this.sun, this.sunDir, this.arkFrame.localToWorld(this.robotRoot.position.clone()).sub(ROOT), 0.09, 2)
    else if (this.yard.visible) aimSun(this.sun, this.sunDir, v3(-0.2, 0, -0.8), 2.1)
    else aimSun(this.sun, this.sunDir, this.arkFrame.localToWorld(this.ark.group.position.clone().add(v3(0, 0, -0.6))).sub(ROOT), 1.5)
    this.star.set(this.sunDir, this.starSize, this.sun.color)
    return v
  }

  private pose(shot: string, t: number, dt: number, look: Look): View {
    if (shot !== this.shot) this.enter(shot)
    this.clock += dt
    const T = this.clock
    this.earth.mat.uniforms.uTime.value = T
    this.ark.update(T, dt)
    this.gas.update(dt)
    this.sparks.update(dt)
    // The next hull keeps growing in the yard behind.
    if (this.yard.visible) {
      this.yardModel.updateWorldMatrix(true, true)
      setYardProgress(this.yardModel, 0.42 + 0.1 * Math.sin(T * 0.02))
    }
    const e = this.earth.globe
    switch (shot) {
      case 'sunrise': {
        // Night side: city lights slide under, then the sun clears the edge of the world.
        const up = lerp(-0.6, -0.355, smooth(0, 16, t))
        this.setSun(0.25, up, -1)
        e.rotation.set(0.75, 0.9 + t * 0.006, 0)
        return { pos: v3(0, 0, 0), look: v3(0.6, -3.1 + t * 0.035, -10), fov: 38, far: 3000, near: 0.1 }
      }
      case 'yard': {
        this.setSun(-0.12, 0.42, 0.9)
        e.rotation.set(0.5, 2.0 + t * 0.006, 0)
        this.sparksAt(t, dt)
        const k = smooth(0, 14, t)
        return { pos: mixV(v3(2.3, 0.75, 1.5), v3(1.3, 0.5, 2.1), k), look: mixV(v3(-0.1, -0.2, -0.7), v3(-0.3, -0.12, -0.2), k), fov: 36 }
      }
      case 'dock': {
        this.setSun(-0.32, 0.46, 0.83)
        e.rotation.set(0.5, 2.2 + T * 0.004, 0)
        this.sparksAt(t, dt)
        const at = v3(-0.26, -0.02, 0)
        const p = turned(v3(0.6 + Math.sin(T * 0.07) * 0.16, 0.56, 1.78), at, look, -0.9, 1.3)
        return { pos: p, look: at, fov: 35 }
      }
      case 'undock': {
        this.setSun(0.12, 0.44, 0.89)
        e.rotation.set(0.5, 2.6 + t * 0.006, 0)
        // Clamps open, booms swing back, the ark slides clear on its gas jets.
        const open = smooth(0.8, 3.4, t)
        if (t > 0.7) this.cue('clamps')
        this.arms.forEach(a => { a.position.z = -0.32 * open; a.position.y = -0.03 * open })
        const drift = Math.max(0, t - 2.6)
        const out = 0.028 * drift * drift
        this.ark.group.position.set(-Math.min(out, 0.9) * 0.55, Math.min(out, 0.9) * 0.2, 0)
        if (t > 2.6 && t < 4.6 && Math.random() < dt * 22) {
          for (const x of [0.45, -0.3]) this.gas.emit(v3(x, 0.02, -0.06), v3((Math.random() - 0.5) * 0.05, -0.04, -0.3 - Math.random() * 0.1), 0.015, 0.8, 0.12, 0.35)
        }
        const k = smooth(0, 8, t)
        return { pos: mixV(v3(1.02, 0.1, 0.62), v3(1.5, 0.3, 1.5), k), look: mixV(v3(0.25, 0.02, -0.12), v3(-0.1, 0.05, 0), k), fov: 34 }
      }
      case 'away': {
        // The cruise engine lights and the ark climbs away; the camera is left behind with the Earth.
        this.setSun(-0.35, 0.3, 0.85)
        e.rotation.set(0.42, 3.0 + t * 0.006, 0)
        this.arms.forEach(a => (a.visible = false))
        this.yard.visible = false
        const on = smooth(1.2, 3, t)
        if (t > 1.2) this.cue('ignite')
        this.ark.cruisePlume.set(on, T)
        const go = Math.max(0, t - 1.6)
        const s = 0.05 * go * go + 0.012 * go ** 3
        this.ark.group.position.set(0, s * 0.12, s)
        const ahead = this.arkFrame.localToWorld(this.ark.group.position.clone()).sub(ROOT)
        // From above, so the Earth lies behind it.
        const pos = v3(-3.0 + t * 0.05, 1.5, 1.7)
        return { pos, look: mixV(v3(-0.5, -0.1, 0), ahead.add(v3(0, -0.12, 0)), smooth(0.5, 3, t)), fov: lerp(38, 27, smooth(2, 11, t)), far: 4000 }
      }
      case 'coast': {
        // Alone. The sun behind is only the brightest star; the windows go dark one deck at a time.
        this.setSun(-0.5, 0.34, 0.8)
        this.sun.intensity = lerp(3.2, 1.3, smooth(0, 9, t))
        this.starSize = lerp(0.7, 0.12, smooth(0, 9, t))
        this.ark.setLights(lerp(1, 0.08, smooth(1.5, 7, t)), lerp(0.35, 0, smooth(0, 6, t)))
        const a = 0.55 + t * 0.045
        return { pos: v3(Math.cos(a) * 3.3 - 0.4, 0.55 + t * 0.03, Math.sin(a) * 3.3), look: v3(-0.42, 0, 0), fov: 32 }
      }
      case 'robot': {
        // A maintenance robot at work on the hull, decades from anywhere.
        this.setSun(-0.9, 0.35, 0.5)
        this.sun.intensity = 2.4
        const m = 1 / 360
        const r = this.robot!
        r.light(0.55, 1)
        r.update(dt)
        const base = this.robotRoot.position
        const w = (x: number, y: number, z: number) => this.arkFrame.localToWorld(base.clone().add(v3(x, y, z).multiplyScalar(m))).sub(ROOT)
        const hand = r.group.getObjectByName('Robot_Hand_R')
        const tip = hand ? this.root.worldToLocal(hand.getWorldPosition(v3(0, 0, 0))) : w(0.4, 1, 0.5)
        const arc = Math.sin(T * 2.1) > -0.2 ? 0.5 + 0.5 * Math.random() : 0
        this.weld.position.copy(tip)
        this.weld.distance = 9 * m
        this.weld.decay = 1.2
        this.weld.intensity = arc * 0.004
        this.arc.visible = arc > 0
        this.arc.position.copy(tip)
        this.arc.scale.setScalar(m * (0.5 + 0.7 * arc))
        this.arc.material.color.setRGB(2.4, 3, 4).multiplyScalar(arc)
        if (arc && Math.random() < dt * 40) this.sparks.emit(tip, v3((Math.random() - 0.5) * 2, Math.random() * 1.6, (Math.random() - 0.5) * 2).multiplyScalar(m * 0.6), 0.05 * m, 0.7, 0, 1)
        const k = t * 0.05
        return { pos: w(5.2 - k * 2, 1.5 + k, -3.6), look: w(-0.6, 1.25, 0.4), fov: 38, near: 0.0008, far: 3000 }
      }
      case 'brake': {
        // Tail first toward the new star, braking for months.
        this.setSun(1, 0.12, 0.42)
        this.sun.color.copy(this.starColor)
        this.sun.intensity = lerp(2.2, 3.3, smooth(0, 8, t))
        this.starSize = lerp(0.25, 0.7, smooth(0, 8, t))
        this.ark.group.rotation.y = Math.PI
        this.ark.setLights(0.1, 0.5)
        this.ark.cruisePlume.set(0.85 * smooth(0, 1.2, t), T)
        this.targetHolder.visible = false
        return { pos: v3(3.4 - t * 0.1, 0.7, 2.5), look: v3(0.9, 0.02, 0), fov: 33 }
      }
      default: {
        // 'stage': the spent cruise stage lets go, and the world comes round into the light.
        this.setSun(-0.75, 0.22, 0.42)
        this.sun.color.copy(this.starColor)
        this.sun.intensity = 3.4
        this.ark.setLights(lerp(0.1, 1, smooth(0, 3, t)), 0.8)
        this.targetHolder.scale.setScalar(7)
        this.targetHolder.position.set(10, -1.6, -15)
        if (this.target) this.target.globe.rotation.y = 1.2 + t * 0.012
        if (t > 1.8) this.cue('separate')
        const s = Math.max(0, t - 1.8)
        this.ark.cruise.position.z = -0.05 * s - 0.022 * s * s
        this.ark.cruise.rotation.x = s * 0.018
        if (t > 1.75 && t < 2.3) for (let i = 0; i < 2; i++) {
          const a = Math.random() * 6.28
          this.gas.emit(v3(-0.52, Math.sin(a) * 0.08, Math.cos(a) * 0.08), v3(-0.05, Math.sin(a) * 0.22, Math.cos(a) * 0.22), 0.02, 1.1, 0.14, 0.4)
        }
        const k = smooth(0, 10, t)
        return { pos: mixV(v3(-2.1, 0.5, 1.7), v3(-2.7, 0.75, 2.1), k), look: mixV(v3(-0.5, -0.02, 0), v3(0.7, -0.1, -0.6), smooth(1.5, 8, t)), fov: 36 }
      }
    }
  }

  /** Welders at work in the yard. */
  private sparksAt(t: number, dt: number): void {
    const on = Math.sin(t * 1.7) * Math.sin(t * 0.63) > -0.1
    if (on && Math.random() < dt * 26) {
      const at = v3(-0.5 + Math.sin(Math.floor(t / 3)) * 0.5, -0.02, -1.55)
      this.sparks.emit(at, v3((Math.random() - 0.5) * 0.2, (Math.random() - 0.3) * 0.2, Math.random() * 0.2), 0.012, 0.6, 0, 1)
      this.sparks.emit(at, v3(0, 0, 0), 0.09, 0.07, 0, 0.9)
    }
  }
}
