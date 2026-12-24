import * as THREE from 'three'
import { clamp01, lerp, smooth, v3 } from '../common'
import type { RobotFace } from './robotFace'
import { Rig, SIDES, euler, sgn, type Arm, type Foot, type Pose, type Reach, type Side } from './rig'

/** A walk worked out in advance: where each foot lands and when, on ground that may have steps. */
export interface Walk {
  t0: number
  /** Seconds per step. */
  T: number
  steps: { side: Side; from: Plant; to: Plant }[]
  body: { s: number; yaw: number }[]
  a: THREE.Vector2; b: THREE.Vector2
  D: number
}
interface Plant { x: number; z: number; y: number; yaw: number }
export type Ground = (x: number, z: number) => number
export interface Stand { x: number; z: number; yaw: number }

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const turnTo = (a: number, b: number, k: number) => a + wrap(b - a) * k

/** Feet of somebody standing at `s`: hip width apart, toes a little out. */
function stance(s: Stand, side: Side, ground: Ground, width: number, ahead = 0): Plant {
  const k = sgn(side) * width
  const x = s.x + Math.cos(s.yaw) * k + Math.sin(s.yaw) * ahead, z = s.z - Math.sin(s.yaw) * k + Math.cos(s.yaw) * ahead
  return { x, z, y: ground(x, z), yaw: s.yaw + sgn(side) * 0.13 }
}

export function planWalk(from: Stand, to: Stand, t0: number, o: { stride?: number; T?: number; ground?: Ground; first?: Side; width?: number } = {}): Walk {
  const ground = o.ground ?? (() => 0), width = o.width ?? 0.17, T = o.T ?? 0.56
  const a = new THREE.Vector2(from.x, from.z), b = new THREE.Vector2(to.x, to.z), D = a.distanceTo(b)
  const n = Math.max(1, Math.round(D / (o.stride ?? 0.66))), l = D / n
  const dir = D > 0.05 ? Math.atan2(b.x - a.x, b.y - a.y) : to.yaw
  // Turn into the walk over the first step or two, and to the final facing over the last ones.
  const turnIn = Math.min(n, Math.max(1, Math.ceil(Math.abs(wrap(dir - from.yaw)) / 0.9))), turnOut = Math.max(1, Math.ceil(Math.abs(wrap(to.yaw - dir)) / 0.8))
  const yawAt = (k: number) => {
    const y = turnTo(from.yaw, dir, smooth(0, turnIn, k))
    return turnTo(y, to.yaw, smooth(n - turnOut * 0.6, n + 1, k))
  }
  const at = (s: number, yaw: number): Stand => ({ x: lerp(a.x, b.x, s / (D || 1)), z: lerp(a.y, b.y, s / (D || 1)), yaw })
  const feet: Record<Side, Plant> = { L: stance(from, 'L', ground, width), R: stance(from, 'R', ground, width) }
  const steps: Walk['steps'] = [], body = [{ s: 0, yaw: from.yaw }]
  let side = o.first ?? 'R', prev = 0
  for (let k = 0; k <= n; k++) {
    const s = Math.min(D, (k + 1) * l), yaw = yawAt(k + 1)
    const last = k >= n - 1
    const plant = last ? stance(to, side, ground, width) : stance(at(s, yaw), side, ground, width * 0.55)
    steps.push({ side, from: feet[side], to: plant })
    feet[side] = plant
    body.push({ s: k === n ? D : (s + prev) / 2, yaw: last && k === n ? to.yaw : yawAt(k + 0.7) })
    prev = s
    side = side === 'L' ? 'R' : 'L'
  }
  return { t0, T, steps, body, a, b, D }
}
export const walkEnd = (w: Walk) => w.t0 + w.steps.length * w.T + 0.15

/** Hands reaching for something: easing in and out at given times. */
export interface Gesture { side: Side; from: number; to: number; in?: number; out?: number; reach: (t: number) => Reach; curl?: number; point?: number }

export interface Act {
  /** Walks in order, or where they stand. */
  stand: Stand
  walks?: Walk[]
  ground?: Ground
  gestures?: Gesture[]
  /** What they look at, in the set's frame, at time t. */
  look?: (t: number) => THREE.Vector3 | null
  /** Talking between these times. */
  talk?: [number, number][]
  lean?: (t: number) => [number, number, number]
  /** Bend at the knees, metres. */
  crouch?: (t: number) => number
  /** Off their feet: where hips and feet are, for kneeling and the like. */
  posed?: (t: number) => { hips: THREE.Vector3; feet: Record<Side, Foot> }
  /** Arms hang closer and stiffer (a sleeper, a robot at rest). */
  still?: number
}

/** One person or robot: a rig plus the small things that keep a body alive between moves. */
export class Actor {
  readonly group = new THREE.Group()
  readonly rig: Rig
  private seed: number
  private gaze = { yaw: 0, pitch: 0, eyeYaw: 0, eyePitch: 0 }
  private fresh = true
  private blinkAt = 1
  /** Mechanical: moves crisply, no breathing or swaying. */
  constructor(model: THREE.Object3D, readonly robot = false, seed = 1, soleY = 0, private screen?: RobotFace) {
    this.group.add(model)
    let hips: THREE.Object3D | undefined
    model.traverse(o => {
      if (o.name === 'Hips') hips = o
    })
    this.rig = new Rig(hips!, soleY)
    this.seed = seed * 17.3
  }

  /** Forget the last pose's momentum: a cut. */
  cut(): void { this.fresh = true; this.blinkAt = 0.8 + (this.seed % 1.7) }

  private noise(t: number, f: number, k: number): number {
    const p = this.seed + k * 11.7
    return Math.sin(t * f + p) * 0.6 + Math.sin(t * f * 1.73 + p * 2.1) * 0.4
  }

  /** Pose the figure for second `t` of its act. */
  update(a: Act, t: number, dt: number): void {
    const ground = a.ground ?? (() => 0), rig = this.rig, live = this.robot ? 0 : 1 - (a.still ?? 0)
    // Which walk is on, or the last one finished.
    let w: Walk | undefined
    for (const x of a.walks ?? []) if (t >= x.t0) w = x
    const first = a.walks?.[0]
    const width = 0.17
    let x = a.stand.x, z = a.stand.z, yaw = a.stand.yaw
    const feet = {} as Pose['feet']
    let swingK = 0, moving = 0, sway = 0, bob = 0, legs: Record<Side, number> = { L: 0, R: 0 }
    const set = (s: Side, p: Plant, lift = 0, pitch = 0) => { feet[s] = { pos: v3(p.x, p.y + lift, p.z), yaw: p.yaw, pitch } }
    if (!w || !w.steps.length) {
      const at = a.stand
      for (const s of SIDES) set(s, first ? first.steps.find(q => q.side === s)?.from ?? stance(at, s, ground, width) : stance(at, s, ground, width))
    } else {
      const u = (t - w.t0) / w.T, n = w.steps.length, k = Math.min(n - 1, Math.floor(u)), done = u >= n
      const h = (i: number) => w!.body[Math.max(0, Math.min(n, i))]
      // Catmull-Rom through the body's marks: even speed in the middle, easing at the ends.
      const f = done ? 1 : u - k, m0 = (h(k + 1).s - h(k - 1).s) / 2, m1 = (h(k + 2).s - h(k).s) / 2
      const f2 = f * f, f3 = f2 * f
      const s = (2 * f3 - 3 * f2 + 1) * h(k).s + (f3 - 2 * f2 + f) * m0 + (3 * f2 - 2 * f3) * h(k + 1).s + (f3 - f2) * m1
      x = lerp(w.a.x, w.b.x, s / (w.D || 1))
      z = lerp(w.a.y, w.b.y, s / (w.D || 1))
      yaw = turnTo(h(k).yaw, h(k + 1).yaw, f * f * (3 - 2 * f))
      const dir = w.D > 0.05 ? Math.atan2(w.b.x - w.a.x, w.b.y - w.a.y) : yaw
      const along = (p: { x: number; z: number }) => (p.x - x) * Math.sin(dir) + (p.z - z) * Math.cos(dir)
      moving = done ? 1 - smooth(0, 0.5, u - n) : Math.min(1, smooth(0, 0.7, u))
      const amp = Math.min(1, w.D / Math.max(1, n - 1) / 0.62)
      for (const side of SIDES) {
        // The step this foot is in, has just finished, or is about to start.
        let cur = -1
        for (let i = 0; i < n; i++) if (w.steps[i].side === side && u >= i - 0.28) cur = i
        const q = cur >= 0 ? w.steps[cur] : null
        if (!q) { const nx = w.steps.find(o => o.side === side); set(side, nx ? nx.from : stance(a.stand, side, ground, width)); continue }
        const v = u - cur, len = Math.hypot(q.to.x - q.from.x, q.to.z - q.from.z), big = Math.min(1, len / 1.1), rise = q.to.y - q.from.y
        const SW = 0.84
        if (v < 0) set(side, q.from, 0, -0.62 * big * smooth(-0.28, 0, v) ** 1.3)
        else if (v < SW) {
          const e = v / SW, g = e * e * (3 - 2 * e) * 0.75 + e * 0.25
          const p = { x: lerp(q.from.x, q.to.x, g), z: lerp(q.from.z, q.to.z, g), y: lerp(q.from.y, q.to.y, rise > 0 ? smooth(0, 0.55, e) : smooth(0.45, 1, e)), yaw: turnTo(q.from.yaw, q.to.yaw, smooth(0.1, 0.8, e)) }
          const lift = (0.035 + 0.075 * big) * Math.sin(Math.PI * e) ** 1.2 * (len > 0.02 ? 1 : 0) + Math.abs(rise) * 0.5 * Math.sin(Math.PI * e)
          const pitch = lerp(-0.62 * big, 0.3 * big * (rise ? 0.2 : 1), smooth(0, 0.8, e))
          set(side, p, lift, pitch)
        } else set(side, q.to, 0, 0.3 * big * (rise ? 0.2 : 1) * (1 - smooth(SW, SW + 0.17, v)))
        legs[side] = along(feet[side].pos)
      }
      if (!done) {
        const st = w.steps[k].side // swinging leg
        sway = -sgn(st) * 0.022 * Math.sin(Math.PI * f) * moving
        bob = (0.018 * Math.cos(2 * Math.PI * (f - 0.5)) - 0.012) * amp * moving
      }
      swingK = moving * amp
    }
    // Weight shifts from leg to leg while standing.
    const rest = (1 - moving) * live
    const shift = rest * 0.018 * this.noise(t, 0.31, 1)
    sway += shift
    const crouch = a.crouch?.(t) ?? 0
    const cy = Math.cos(yaw), sy = Math.sin(yaw)
    // The hips ride as high as the legs allow: nearly straight on the standing leg, lower in a long stride.
    const reach = (side: Side) => {
      const f = feet[side], k = rig.ankle(side, f).at, h = rig.hip[side]
      const hx = x + cy * (sway + h.x) , hz = z - sy * (sway + h.x)
      const flat = Math.hypot(k.x - hx, k.z - hz)
      return k.y + Math.sqrt(Math.max(0.05, (rig.legLength * 0.9985) ** 2 - flat * flat)) - h.y
    }
    const hl = reach('L'), hr = reach('R'), d = Math.abs(hl - hr)
    const top = Math.min(hl, hr) - Math.max(0, 0.02 - d) ** 2 / 0.08
    const hipY = top - rig.hipHeight + bob * 0.4 - 0.002 - crouch
    const twist = 0.5 * (legs.L - legs.R)
    const pelvis = euler(0.02, -twist * 0.16 * swingK, sway * 1.6 + shift * 1.2)
    const own = a.posed?.(t)
    if (own) { feet.L = own.feet.L; feet.R = own.feet.R }
    const breath = Math.sin(t * 1.5 + this.seed) * live
    const lean = a.lean?.(t) ?? [0, 0, 0]
    const pose: Pose = {
      hips: own ? own.hips.clone().sub(v3(0, rig.hipHeight, 0)) : v3(x + cy * sway, hipY, z - sy * sway), yaw, pelvis,
      lean: [lean[0] + 0.035 * swingK, lean[1], lean[2]],
      chest: [-0.012 * breath - 0.02 * live, -shift * 1.5, twist * 0.2 * swingK + 0.02 * rest * this.noise(t, 0.23, 2)],
      feet, arms: {} as Pose['arms'], head: [0, 0, 0], eyes: [0, 0],
    }
    for (const s of SIDES) {
      const opp = s === 'L' ? legs.R : legs.L
      const hang: Arm = {
        swing: 0.03 + 0.75 * opp * swingK + rest * 0.02 * this.noise(t, 0.4, s === 'L' ? 3 : 4),
        out: this.robot ? 0.2 : 0.17, bend: (this.robot ? 0.3 : 0.26) + 0.28 * swingK * clamp01(0.4 + opp * 1.6), w: 0, curl: this.robot ? 0.3 : 0.3 + 0.04 * this.noise(t, 0.5, 5),
      }
      for (const g of a.gestures ?? []) {
        if (g.side !== s) continue
        const k = smooth(g.from, g.from + (g.in ?? 0.7), t) * (1 - smooth(g.to - (g.out ?? 0.7), g.to, t))
        if (k <= 0) continue
        hang.reach = g.reach(t)
        hang.w = k
        hang.curl = lerp(hang.curl, g.curl ?? 0.3, k)
        hang.point = (g.point ?? 0) * k
      }
      pose.arms[s] = hang
    }
    this.lookAt(a, t, dt, pose, yaw)
    rig.apply(pose)
    this.expression(a, t)
  }

  private lookAt(a: Act, t: number, dt: number, pose: Pose, yaw: number): void {
    const at = a.look?.(t)
    let ty = 0, tp = this.robot ? 0 : -0.03
    if (at) {
      const from = v3(pose.hips.x, this.rig.eyeHeight + pose.hips.y, pose.hips.z)
      const d = at.clone().sub(from)
      ty = wrap(Math.atan2(d.x, d.z) - yaw)
      tp = Math.atan2(d.y, Math.hypot(d.x, d.z))
      if (Math.abs(ty) > 2.2) ty = 0
    }
    ty = THREE.MathUtils.clamp(ty, -1.25, 1.25)
    tp = THREE.MathUtils.clamp(tp, a.posed ? -1.25 : -0.75, 0.6)
    const g = this.gaze
    // Eyes jump there first, the head follows, the chest turns a little with a big look.
    const kh = this.fresh ? 1 : 1 - Math.exp(-dt * (this.robot ? 5 : 3.6)), ke = this.fresh ? 1 : 1 - Math.exp(-dt * 16)
    g.yaw += (ty * 0.86 - g.yaw) * kh
    g.pitch += (tp * 0.8 - g.pitch) * kh
    g.eyeYaw += (THREE.MathUtils.clamp(ty - g.yaw, -0.5, 0.5) - g.eyeYaw) * ke
    g.eyePitch += (THREE.MathUtils.clamp(tp - g.pitch, -0.3, 0.3) - g.eyePitch) * ke
    this.fresh = false
    const live = this.robot ? 0 : 1 - (a.still ?? 0)
    const dart = live * 0.03 * Math.sign(this.noise(t, 0.9, 7)) * (Math.abs(this.noise(t, 0.9, 7)) > 0.5 ? 1 : 0)
    pose.chest[2] += g.yaw * 0.2
    pose.head = [g.pitch + 0.012 * live * this.noise(t, 0.6, 8), g.yaw + 0.02 * live * this.noise(t, 0.45, 9), 0.03 * live * this.noise(t, 0.35, 10)]
    pose.eyes = this.robot ? [0, 0] : [g.eyePitch, g.eyeYaw + dart]
  }

  private expression(a: Act, t: number): void {
    if (this.screen) {
      if (t > this.blinkAt + 0.16) this.blinkAt = t + 2.2 + 3 * Math.abs(Math.sin(t * 7.7 + this.seed))
      const talking = (a.talk ?? []).some(([f, e]) => t > f && t < e)
      this.screen.show(t > this.blinkAt && t < this.blinkAt + 0.16, talking ? [1, 2, 0, 3, 1, 0][Math.floor(t * 7.5) % 6] : 0)
    }
  }
}
