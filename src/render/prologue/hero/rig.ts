import * as THREE from 'three'

/**
 * Posing for the prologue's people and robot. They share one skeleton whose bones all rest
 * unrotated, so a bone's turn is written in the model's own axes (x left, y up, z ahead).
 * Nothing is played back: feet are planted where they step, the body is carried over them,
 * and arms and legs are solved to reach (two-bone IK).
 */
export type Side = 'L' | 'R'
export const SIDES: Side[] = ['L', 'R']
const V = THREE.Vector3
const Q = THREE.Quaternion
const X = new V(1, 0, 0), Y = new V(0, 1, 0), Z = new V(0, 0, 1)
export const sgn = (s: Side) => (s === 'L' ? 1 : -1)
export const euler = (x: number, y = 0, z = 0, order: THREE.EulerOrder = 'YXZ') => new Q().setFromEuler(new THREE.Euler(x, y, z, order))

/** The turn that takes direction `a` with side vector `b` to `c` with `d`. */
function align(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3): THREE.Quaternion {
  const frame = (u: THREE.Vector3, w: THREE.Vector3) => {
    const x = u.clone().normalize(), z = new V().crossVectors(x, w).normalize()
    return new THREE.Matrix4().makeBasis(x, new V().crossVectors(z, x), z)
  }
  return new Q().setFromRotationMatrix(frame(c, d).multiply(frame(a, b).transpose()))
}

export interface Foot { pos: THREE.Vector3; yaw: number; /** Heel up is negative, toes up positive, radians. */ pitch: number }
export interface Reach {
  /** Wrist, and which way the fingers and the palm face, in the actor's own frame. */
  at: THREE.Vector3; fingers: THREE.Vector3; palm: THREE.Vector3
  /** Where the elbow points. */
  elbow?: THREE.Vector3
}
export interface Arm {
  /** Hanging arm: shoulder forward and out, elbow bend, radians. */
  swing: number; out: number; bend: number
  reach?: Reach
  /** How far the hand has gone from hanging to the reach, 0 to 1. */
  w: number
  /** Finger curl 0 (flat) to 1 (fist); `point` keeps the index finger straight. */
  curl: number; point?: number
}
export interface Pose {
  /** Height of the hips above the ground they would have standing straight; negative sinks. */
  hips: THREE.Vector3
  yaw: number; pelvis: THREE.Quaternion
  /** Whole-spine lean in radians: ahead, to the left, turned left. */
  lean: [number, number, number]
  chest: [number, number, number]
  feet: Record<Side, Foot>
  arms: Record<Side, Arm>
  /** Head turn: up, left, and tilt. */
  head: [number, number, number]
  eyes: [number, number]
}

export class Rig {
  readonly bones = new Map<string, THREE.Bone>()
  private rest = new Map<string, THREE.Vector3>()
  /** World (model-frame) turns of this pose. */
  private q = new Map<string, THREE.Quaternion>()
  private p = new Map<string, THREE.Vector3>()
  readonly hipHeight: number
  readonly sole: Record<Side, { ball: THREE.Vector3; heel: THREE.Vector3; yaw: number }>
  readonly eyeHeight: number
  readonly legLength: number
  /** Hip joints from the pelvis bone. */
  readonly hip: Record<Side, THREE.Vector3>

  constructor(root: THREE.Object3D, readonly soleY = 0) {
    const walk = (o: THREE.Object3D, at: THREE.Vector3) => {
      const p = at.clone().add(o.position)
      if ((o as THREE.Bone).isBone) { this.bones.set(o.name, o as THREE.Bone); this.rest.set(o.name, p) }
      o.children.forEach(c => walk(c, p))
    }
    walk(root, new V())
    this.hipHeight = this.r('Hips').y - soleY
    this.eyeHeight = this.r('Eye_L').y - soleY
    this.legLength = this.d('Thigh_L', 'Shin_L').length() + this.d('Shin_L', 'Foot_L').length()
    this.hip = { L: this.d('Hips', 'Thigh_L'), R: this.d('Hips', 'Thigh_R') }
    const sole = (s: Side) => {
      const a = this.r(`Foot_${s}`), t = this.r(`Toe_${s}`)
      return { ball: new V(t.x - a.x, soleY - a.y, t.z - a.z), heel: new V(0, soleY - a.y, -0.055), yaw: Math.atan2(t.x - a.x, t.z - a.z) }
    }
    this.sole = { L: sole('L'), R: sole('R') }
  }

  r(n: string): THREE.Vector3 { return this.rest.get(n)! }
  private d(a: string, b: string): THREE.Vector3 { return this.r(b).clone().sub(this.r(a)) }

  private place(name: string, parent: string, q: THREE.Quaternion): THREE.Vector3 {
    const p = this.d(parent, name).applyQuaternion(this.q.get(parent)!).add(this.p.get(parent)!)
    this.q.set(name, q)
    this.p.set(name, p)
    this.bones.get(name)!.quaternion.copy(this.q.get(parent)!).invert().multiply(q)
    return p
  }

  /** Where a bone is after the last `apply`, in the actor's frame. */
  at(name: string): THREE.Vector3 { return (this.p.get(name) ?? this.r(name)).clone() }
  turn(name: string): THREE.Quaternion { return this.q.get(name)!.clone() }

  apply(o: Pose): void {
    const body = euler(0, o.yaw)
    const hips = body.clone().multiply(o.pelvis)
    const hp = new V(0, this.hipHeight + this.soleY, 0).add(o.hips)
    this.q.set('Hips', hips)
    this.p.set('Hips', hp)
    const b = this.bones.get('Hips')!
    b.position.copy(hp)
    b.quaternion.copy(hips)
    // The spine shares the lean; the chest adds its own turn on top.
    const [lx, lz, ly] = o.lean, [cx, cz, cy] = o.chest
    const bend = (k: number, c: number) => body.clone().multiply(new Q().slerp(o.pelvis, 1 - k)).multiply(euler(lx * k + cx * c, ly * k + cy * c, -lz * k - cz * c))
    this.place('Spine1', 'Hips', bend(0.35, 0.1))
    this.place('Spine2', 'Spine1', bend(0.68, 0.4))
    const chest = bend(1, 1)
    this.place('Chest', 'Spine2', chest)
    const [hx, hy, hz] = o.head
    const upright = body.clone().multiply(euler(-hx, hy, -hz))
    this.place('Neck', 'Chest', chest.clone().slerp(upright, 0.5))
    const head = upright
    this.place('Head', 'Neck', head)
    for (const s of SIDES) this.place(`Eye_${s}`, 'Head', head.clone().multiply(euler(-o.eyes[0], o.eyes[1])))
    for (const s of SIDES) { this.leg(s, o.feet[s], body); this.arm(s, o.arms[s], chest) }
  }

  /** Bend a two-bone limb so its end lands on `target`; returns the middle joint. */
  private solve(a: THREE.Vector3, l1: number, l2: number, target: THREE.Vector3, pole: THREE.Vector3): { u: THREE.Vector3; f: THREE.Vector3 } {
    const to = target.clone().sub(a)
    const len = Math.min(to.length(), (l1 + l2) * 0.9985), dir = to.normalize()
    const side = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize()
    const c = THREE.MathUtils.clamp((l1 * l1 + len * len - l2 * l2) / (2 * l1 * len), -1, 1)
    const mid = dir.clone().multiplyScalar(c * l1).addScaledVector(side, Math.sqrt(1 - c * c) * l1)
    return { u: mid.clone().normalize(), f: dir.multiplyScalar(len).sub(mid).normalize() }
  }

  /** Ankle position for a planted, tiptoeing or heel-striking foot. */
  ankle(s: Side, f: Foot): { at: THREE.Vector3; q: THREE.Quaternion } {
    const k = this.sole[s], q = euler(-f.pitch, f.yaw - k.yaw * 0.6)
    const flat = euler(0, f.yaw - k.yaw * 0.6)
    const pivot = f.pitch < 0 ? k.ball : k.heel
    // `pos` is the point on the ground under the ankle when flat.
    const at = f.pos.clone().add(new V(0, -k.heel.y, 0)).add(pivot.clone().applyQuaternion(flat)).sub(pivot.clone().applyQuaternion(q))
    return { at, q }
  }

  private leg(s: Side, f: Foot, body: THREE.Quaternion): void {
    const [T, S, F] = [`Thigh_${s}`, `Shin_${s}`, `Foot_${s}`]
    const hip = this.d('Hips', T).applyQuaternion(this.q.get('Hips')!).add(this.p.get('Hips')!)
    const foot = this.ankle(s, f)
    const ahead = Z.clone().applyQuaternion(euler(0, f.yaw)).lerp(Z.clone().applyQuaternion(body), 0.4).add(X.clone().applyQuaternion(body).multiplyScalar(sgn(s) * 0.1)).normalize()
    const a = this.d(T, S), b = this.d(S, F)
    const { u, f: v } = this.solve(hip, a.length(), b.length(), foot.at, ahead)
    // Taken from hip to ankle, not along the thigh: a knee raised above the hip would turn the leg back to front.
    const hinge = new V().crossVectors(ahead, foot.at.clone().sub(hip)).normalize()
    this.place(T, 'Hips', align(a, X, u, hinge))
    this.place(S, T, align(b, X, v, hinge))
    this.place(F, S, foot.q)
    // Toes stay on the floor while the heel is up.
    this.place(`Toe_${s}`, F, f.pitch < 0 ? foot.q.clone().multiply(euler(f.pitch * 0.85)) : foot.q)
  }

  private arm(s: Side, m: Arm, chest: THREE.Quaternion): void {
    const k = sgn(s), [C, U, F, W, H] = [`Clavicle_${s}`, `UpperArm_${s}`, `Forearm_${s}`, `Twist_${s}`, `Hand_${s}`]
    const a = this.d(U, F), b = this.d(F, H)
    const rh = new V().crossVectors(a, b).normalize()
    // Hanging: down from the shoulder, elbow behind.
    const hang = new V(k * Math.sin(m.out), -Math.cos(m.out), 0).applyQuaternion(euler(-m.swing))
    const fore = new V(k * Math.sin(m.out * 0.2), -Math.cos(m.out * 0.2), 0).applyQuaternion(euler(-m.swing - m.bend, -k * 0.12))
    hang.applyQuaternion(chest)
    fore.applyQuaternion(chest)
    let u = hang, f = fore
    let clav = chest.clone()
    const w = m.reach ? m.w : 0
    if (m.reach && w > 0) {
      const up = Math.max(0, m.reach.at.y - this.p.get('Chest')!.y - 0.2)
      clav = chest.clone().multiply(euler(0, -k * 0.16 * w, k * Math.min(0.35, up) * 0.6 * w))
    }
    this.place(C, 'Chest', clav)
    const sh = this.d(C, U).applyQuaternion(clav).add(this.p.get(C)!)
    const down = fore.clone()
    const palmIn = new V(-k, 0, -0.35).normalize().applyQuaternion(chest)
    let fingers = down.clone().lerp(new V(0, -1, 0), 0.25).normalize(), palm = palmIn
    if (m.reach && w > 0) {
      const rest = sh.clone().addScaledVector(hang, a.length()).addScaledVector(fore, b.length())
      // Swing the hand there on a shallow arc in front of the body rather than straight through it.
      const at = rest.lerp(m.reach.at, w).add(new V(k * 0.05, 0, 0.1).applyQuaternion(chest).multiplyScalar(4 * w * (1 - w)))
      const pole = (m.reach.elbow ?? new V(k * 0.55, -1, -0.35)).clone().applyQuaternion(m.reach.elbow ? new Q() : chest)
      const back = new V(k * 0.1, 0, -1).applyQuaternion(chest)
      ;({ u, f } = this.solve(sh, a.length(), b.length(), at, back.lerp(pole.normalize(), w)))
      fingers = fingers.lerp(m.reach.fingers, w).normalize()
      // On the way there the wrist stays nearly straight: the hand turns no faster than the forearm lifts.
      const off = f.angleTo(fingers), most = 0.3 + 2.9 * w ** 4
      if (off > most) fingers = f.clone().lerp(fingers, most / off).normalize()
      palm = palm.clone().lerp(m.reach.palm, w).normalize()
    }
    let hinge = new V().crossVectors(u, f)
    if (hinge.lengthSq() < 1e-5) hinge = X.clone().multiplyScalar(-1).applyQuaternion(chest)
    hinge.normalize()
    this.place(U, C, align(a, rh, u, hinge))
    const fq = align(b, rh, f, hinge)
    this.place(F, U, fq)
    // Hand: rest fingers run to the middle knuckle, the palm is the side they curl to.
    const hf = this.d(H, `F31_${s}`), cu = this.d(`F31_${s}`, `F33_${s}`)
    const rp = cu.clone().addScaledVector(hf, -cu.dot(hf) / hf.lengthSq()).normalize()
    const hq = align(hf, rp, fingers, palm)
    // The forearm's lower half follows half of the hand's roll, as the two bones of a real one do.
    const rel = fq.clone().invert().multiply(hq), ax = b.clone().normalize()
    const pr = ax.dot(new V(rel.x, rel.y, rel.z))
    const roll = new Q(ax.x * pr, ax.y * pr, ax.z * pr, rel.w)
    if (roll.lengthSq() < 1e-8) roll.identity()
    if (roll.w < 0) roll.set(-roll.x, -roll.y, -roll.z, -roll.w)
    this.place(W, F, fq.clone().multiply(new Q().slerp(roll.normalize(), 0.6)))
    this.place(H, W, hq)
    // Fingers curl about the line across the palm.
    const across = new V().crossVectors(hf, rp).normalize()
    for (let i = 1; i <= 5; i++) {
      let c = m.curl * (i === 1 ? 0.45 : 0.85 + i * 0.05)
      if (i === 2 && m.point) c *= 1 - m.point
      const bend = i === 1 ? across.clone().multiplyScalar(0.5).add(hf.clone().normalize().multiplyScalar(k * 0.5)).normalize() : across
      const t = i === 1 ? [0.2, 0.7, 0.7] : [1.25 * c, 1.5 * c, 1.0 * c]
      for (let j = 1; j <= 3; j++) {
        const bone = this.bones.get(`F${i}${j}_${s}`)!
        bone.quaternion.setFromAxisAngle(bend, i === 1 ? t[j - 1] * c : t[j - 1] - (i === 2 && m.point && j === 1 ? 0.15 * m.point : 0))
      }
    }
  }
}
void Y
