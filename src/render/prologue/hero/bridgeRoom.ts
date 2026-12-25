import * as THREE from 'three'
import { v3 } from '../common'
import { Actor, type Act } from './actor'
import { SHADE_BALLS, lightGain, roomMaterial } from './deck'
import { Probe, shadeUnder } from './light'
import type { Cast, Suit } from './cast'
import type { HeroKit } from './load'
import type { Reach } from './rig'

/** The bridge's fine room and crew, for bridgeSet.ts to stand its projection and window view in. */
export class BridgeRoom {
  readonly group = new THREE.Group()
  private actors: { a: Actor; act: (shot: string) => Act }[] = []
  private probe = new Probe()
  private stale = true
  private acts = new Map<Actor, Act>()
  private shot = ''
  private key = new THREE.SpotLight(0xfff3e4, 17, 9, 0.75, 0.9, 1.6)
  private rim = new THREE.SpotLight(0xdfeaff, 14, 9, 0.8, 0.9, 1.6)

  constructor(kit: HeroKit, cast: Cast, low: boolean, accent: string, screens: THREE.Texture) {
    const lit = new THREE.InstancedBufferAttribute(new Float32Array([1, 1]), 2)
    const light = { lit: kit.bridgeLit!, dark: kit.bridgeDark!, litRange: 5, darkRange: 2 }
    const flat: Record<string, THREE.Color> = {
      lamp: new THREE.Color(1.5, 1.48, 1.42), cold: new THREE.Color(0.7, 1.1, 1.4), strip: new THREE.Color(accent).multiplyScalar(1.1), lens: new THREE.Color(accent).multiplyScalar(0.3),
    }
    for (const c of kit.bridge!.children) {
      const src = c as THREE.Mesh, [g, n] = src.name.split('|')
      if (low && g === 'small' && n === 'steel') continue
      const mat = flat[n] ? new THREE.MeshBasicMaterial({ color: flat[n] }) : n === 'scr' ? new THREE.MeshBasicMaterial({ map: screens }) : roomMaterial(n, kit.tiles, light, low ? 8 : SHADE_BALLS)
      // Wide bare metal would mirror the projection as a brown stain across the ceiling.
      if (n === 'steel') (mat as THREE.MeshStandardMaterial).envMapIntensity = 0.3
      const geo = src.geometry.clone()
      geo.setAttribute('aLit', lit)
      const m = new THREE.InstancedMesh(geo, mat, 1)
      m.setMatrixAt(0, new THREE.Matrix4())
      m.frustumCulled = false
      m.receiveShadow = !low
      m.castShadow = false
      this.group.add(m)
    }
    for (const [l, x, y, z, tx, ty, tz] of [[this.key, -0.2, 3.0, 2.6, -0.7, 1.1, 1.0], [this.rim, 0.6, 3.0, -1.6, 0.4, 1.1, 0.2]] as const) {
      l.position.set(x, y, z)
      l.target.position.set(tx, ty, tz)
      l.castShadow = !low
      l.shadow.mapSize.setScalar(2048)
      l.shadow.bias = -0.0004
      l.shadow.normalBias = 0.012
      l.shadow.radius = 5
      this.group.add(l, l.target)
    }
    const add = (a: Actor, act: (shot: string) => Act) => { this.actors.push({ a, act }); this.group.add(a.group) }
    const holo = v3(0, 1.95, 0)
    // The commander at the rail, back to us.
    const cmd = new Actor(kit.person(cast.crew[4], true), false, 5), cap = new Actor(kit.person(cast.crew[0], true), false, 1)
    const cy = Math.atan2(0.92, -1.2)
    const rail = (x: number, z: number, side: number): Reach => ({ at: v3(x, 1.015, z), fingers: v3(-x, -0.25, -z).normalize().applyAxisAngle(v3(0, 1, 0), side * 0.4).normalize(), palm: v3(0, -1, 0) })
    add(cmd, shot => ({
      stand: { x: -0.92, z: 1.2, yaw: cy },
      look: t => (shot === 'enter' ? (t < 1.2 || t > 4 ? v3(1.2, 1.6, -0.6) : holo) : shot === 'go' ? v3(-0.6, 1.9, -6) : v3(0.15, 1.9 + 0.1 * Math.sin(t * 0.3), 0)),
      lean: () => [0.1, 0, 0],
      gestures: [
        { side: 'R', from: -9, to: 9999, curl: 0.5, reach: () => rail(-0.36, 1.13, -1) },
        ...(shot === 'go' ? [{ side: 'L' as const, from: 0.3, to: 99, in: 0.8, curl: 0.75, point: 1, reach: () => ({ at: v3(-0.92, 1.52, 0.56), fingers: v3(0.06, 0.12, -1).normalize(), palm: v3(0.3, -0.95, -0.1).normalize() }) }] : [{ side: 'L' as const, from: -9, to: 9999, curl: 0.5, reach: () => rail(-1.02, 0.6, 1) }]),
      ],
    }))
    add(cap, shot => ({
      stand: { x: 1.42, z: -0.55, yaw: Math.atan2(-1.42, 0.75) },
      look: t => (shot === 'enter' && t > 2.2 && t < 3.8 ? holo : cmd.rig.at('Eye_L')),
      talk: shot === 'enter' ? [[0.9, 3.4], [3.8, 6.6]] : [],
      gestures: shot === 'enter' ? [{ side: 'R', from: 1.8, to: 5.2, in: 0.9, out: 1, curl: 0.18, reach: t => ({ at: v3(0.88, 1.28 + 0.02 * Math.sin(t * 3), -0.62), fingers: v3(-0.85, 0.35, 0.35).normalize(), palm: v3(0, 0.8, 0.55).normalize() }) }] : [],
    }))
    // Two at their stations.
    const seated = (h: Suit, seed: number, x: number, z: number, yaw: number) => {
      const a = new Actor(kit.person(h), false, seed), f = v3(Math.sin(yaw), 0, Math.cos(yaw)), l = v3(Math.cos(yaw), 0, -Math.sin(yaw)), at = v3(x, 0, z)
      const on = (ahead: number, side: number, y: number) => at.clone().addScaledVector(f, ahead).addScaledVector(l, side).setY(y)
      const legs = a.rig.legLength * 0.5
      const hands = (s: 'L' | 'R', k: number) => ({ side: s, from: -9, to: 9999, curl: 0.38, reach: (t: number): Reach => ({ at: on(0.50 + 0.01 * Math.sin(t * 2.3 + k), k * (0.15 + 0.05 * Math.sin(t * 0.7 + k)), 0.86 + 0.008 * Math.sin(t * 5 + k)), fingers: f.clone().addScaledVector(l, -k * 0.2).add(v3(0, -0.25, 0)).normalize(), palm: v3(0, -1, 0).addScaledVector(f, -0.2).normalize() }) })
      add(a, () => ({
        stand: { x, z, yaw }, lean: () => [0.2, 0, 0],
        posed: () => ({ hips: on(-0.06, 0, 0.635), feet: { L: { pos: on(legs * 0.85, 0.15, 0), yaw: yaw + 0.1, pitch: 0 }, R: { pos: on(legs * 0.7, -0.15, 0), yaw: yaw - 0.1, pitch: 0 } } }),
        look: t => on(1.0, 0.35 * Math.sin(t * 0.5 + seed), 1.05 + 0.2 * Math.sin(t * 0.31 + seed)), gestures: [hands('L', 1), hands('R', -1)],
      }))
    }
    seated(cast.crew[1], 2, -2.95, -1.95, -1.33)
    seated(cast.crew[3], 4, 1.75, -2.32, Math.PI)
    const bot = kit.robot(cast.robot)
    if (bot) {
      const r = new Actor(bot.model, true, 8, 0, bot.face)
      const hands = (s: 'L' | 'R', k: number) => ({ side: s, from: -9, to: 9999, curl: 0.3, reach: (t: number): Reach => ({ at: v3(3.60, 0.93 + 0.01 * Math.sin(t * 4 + k), -1.95 - k * (0.17 + 0.05 * Math.sin(t * 0.8 + k))), fingers: v3(0.95, -0.3, 0).normalize(), palm: v3(-0.2, -1, 0).normalize() }) })
      add(r, () => ({ stand: { x: 3.18, z: -1.95, yaw: Math.PI / 2 }, lean: () => [0.12, 0, 0], look: t => v3(4.2, 1.3, -1.95 + 0.4 * Math.sin(t * 0.45)), gestures: [hands('L', 1), hands('R', -1)] }))
    }
  }

  /** The view outside changed: its light in here has too. */
  refresh(): void { this.stale = true }

  update(shot: string, t: number, dt: number): void {
    lightGain.value.set(0.23, 0.9)
    if (shot !== this.shot) {
      this.shot = shot
      for (const { a, act } of this.actors) { this.acts.set(a, act(shot)); if (shot !== 'go') a.cut() }
    }
    for (const { a } of this.actors) a.update(this.acts.get(a)!, t, dt)
    shadeUnder(this.actors.map(x => x.a))
  }

  renew(): void { this.stale = true }

  before(r: THREE.WebGLRenderer, scene: THREE.Scene, root: THREE.Vector3, hide: THREE.Object3D[]): void {
    if (!this.stale) return
    this.stale = false
    scene.updateMatrixWorld()
    this.probe.take(r, scene, v3(-0.35, 1.45, 0.9).add(root), [...this.actors.map(x => x.a.group), ...hide])
  }
}
