import * as THREE from 'three'
import { cloneModel } from './assets'
import { buildModules, buildShip } from './models'

/**
 * The ark standing on the ground, and the same ark coming down.
 *
 * The ark lands the only way it can: tail first on its nuclear-thermal engine,
 * like a booster, and stays standing on four legs that fold flat against the
 * hydrogen tanks in flight. On the ground the habitat ring stops, the
 * radiators keep working for the reactor, and a service gantry with an
 * elevator and four ground airlocks join the hull to the base.
 *
 * Units are ship units (the orbit model: 1 ≈ 360 m), standing: +Y up, the
 * ground at y = 0 under the engine. The ship model's nose (+Z) becomes +Y.
 */

/** Height of the engine bell's lip above the ground when the legs are out (ship units). */
export const ARK_CLEARANCE = 0.04
/** The ship model's lowest point (the bell lip), along its own Z. */
const BELL_Z = -0.522
/** Ship-model Z → standing height. */
const LIFT = -BELL_Z + ARK_CLEARANCE
/** How far out the ground airlocks sit from the axis (ship units). */
export const ARK_AIRLOCK_R = 0.167
/** Leg hinge (on the thrust skirt) and foot, ship units. */
const HINGE_R = 0.14
const HINGE_Y = 0.13
const FOOT_R = 0.3
const LEG_LEN = Math.hypot(FOOT_R - HINGE_R, HINGE_Y)
/** Angle of a deployed leg from straight up (it folds up along the tanks). */
const LEG_OUT = Math.PI - Math.atan2(FOOT_R - HINGE_R, HINGE_Y)
/** A hard landing: the ark leans on its broken leg. */
const HARD_TILT = 3 * Math.PI / 180

const legMat = new THREE.MeshStandardMaterial({ color: 0x3e434a, metalness: 0.7, roughness: 0.45 })
const legLight = new THREE.MeshStandardMaterial({ color: 0xc9ccd0, metalness: 0.5, roughness: 0.5 })
const padMat = new THREE.MeshStandardMaterial({ color: 0x2c3036, metalness: 0.6, roughness: 0.6 })
const gantryMat = new THREE.MeshStandardMaterial({ color: 0xb8692e, metalness: 0.5, roughness: 0.55 })
const lockMat = new THREE.MeshStandardMaterial({ color: 0xe6e3dc, metalness: 0.1, roughness: 0.6 })
const lockDark = new THREE.MeshStandardMaterial({ color: 0x44484e, metalness: 0.6, roughness: 0.5 })
const warmLamp = new THREE.MeshBasicMaterial({ color: 0xffc070 })
const redLamp = new THREE.MeshBasicMaterial({ color: 0xff4040 })

const unitCyl = new THREE.CylinderGeometry(1, 1, 1, 10)
unitCyl.translate(0, 0.5, 0) // from y = 0 to y = 1
const unitBox = new THREE.BoxGeometry(1, 1, 1)

interface Leg {
  pivot: THREE.Group
  /** Unit direction outward from the axis (standing frame). */
  out: THREE.Vector3
  strut: THREE.Mesh
  pad: THREE.Object3D
  /** Broken in a hard landing. */
  broken: boolean
}

export interface StandingArk {
  /** Ground at y = 0, standing frame, ship units. */
  group: THREE.Group
  /** Hull, ring, modules and legs; tilts as a whole on a hard landing. */
  body: THREE.Group
  /** Habitat ring (spins in flight, still on the ground). */
  ring: THREE.Object3D
  /** Engine exhaust and its glow at the nozzle (hidden unless burning). */
  flame: THREE.Group
  /** Fold (0) or put out (1) the landing legs. */
  setLegs(k: number): void
  /** Lean onto the broken leg (0 upright … 1 settled). */
  setTilt(k: number): void
}

/**
 * The ark upright, legs folded. `modules` are the ark's fitted modules (they
 * ride down with it); `hard` marks a hard landing (leg 0 gives way).
 */
export function buildStandingArk(modules: string[], slotsOf: (id: string) => number, hard = false): StandingArk {
  const group = new THREE.Group()
  const body = new THREE.Group()
  group.add(body)
  // The orbit model, stood on its tail.
  const ship = buildShip()
  ship.landers.forEach(l => { l.visible = false })
  const hull = new THREE.Group()
  hull.add(ship.group)
  hull.add(buildModules(modules, slotsOf))
  hull.rotation.x = -Math.PI / 2
  hull.position.y = LIFT
  body.add(hull)
  // The orbit model's engine glow disc stays dark: the flame below does the work.
  ship.group.children.forEach(c => { if ((c as THREE.Mesh).isMesh && (c as THREE.Mesh).geometry.type === 'CircleGeometry') c.visible = false })

  // Landing skirt: four beams from the thrust frame out to the leg hinges.
  const legs: Leg[] = []
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + i * Math.PI / 2
    const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a))
    const beam = new THREE.Mesh(unitBox, legMat)
    beam.scale.set(HINGE_R - 0.02, 0.012, 0.016)
    beam.position.copy(out).multiplyScalar((HINGE_R + 0.02) / 2).setY(HINGE_Y + 0.01)
    beam.rotation.y = -a
    body.add(beam)
    const pivot = new THREE.Group()
    pivot.position.copy(out).multiplyScalar(HINGE_R).setY(HINGE_Y)
    body.add(pivot)
    const leg = cloneModel('ArkLeg')
    if (leg) {
      leg.rotation.y = -a
      pivot.add(leg)
    } else {
      // Stand-in: a light grey tube with a dark spine.
      const tube = new THREE.Mesh(unitCyl, legLight)
      tube.scale.set(0.012, LEG_LEN, 0.012)
      pivot.add(tube)
      const spine = new THREE.Mesh(unitBox, legMat)
      spine.scale.set(0.006, LEG_LEN * 0.9, 0.02)
      spine.position.y = LEG_LEN * 0.5
      spine.rotation.y = -a
      pivot.add(spine)
    }
    const pad = new THREE.Group()
    pad.add(cloneModel('ArkFoot') ?? new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.03, 0.008, 16), padMat))
    pad.position.y = LEG_LEN
    pivot.add(pad)
    // Telescopic strut from higher on the skirt to the middle of the leg.
    const strut = new THREE.Mesh(unitCyl, legMat)
    body.add(strut)
    legs.push({ pivot, out, strut, pad, broken: hard && i === 0 })
  }

  // Exhaust: hydrogen from a nuclear-thermal engine burns almost clear, a pale
  // blue-white cone with a bright core at the nozzle.
  const flame = new THREE.Group()
  const outer = new THREE.Mesh(
    new THREE.ConeGeometry(0.075, 0.5, 20, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x9cc8ff, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
  )
  outer.rotation.x = Math.PI
  outer.position.y = -0.25
  flame.add(outer)
  const core = new THREE.Mesh(
    new THREE.ConeGeometry(0.045, 0.22, 16, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xeaf4ff, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
  )
  core.rotation.x = Math.PI
  core.position.y = -0.11
  flame.add(core)
  flame.position.y = ARK_CLEARANCE + 0.002
  flame.visible = false
  body.add(flame)

  const setLegs = (k: number) => {
    const t = THREE.MathUtils.clamp(k, 0, 1)
    const e = t * t * (3 - 2 * t)
    for (const l of legs) {
      const ang = e * (l.broken ? LEG_OUT + 0.18 : LEG_OUT)
      const axis = new THREE.Vector3(0, 1, 0).cross(l.out).normalize()
      l.pivot.quaternion.setFromAxisAngle(axis, ang)
      l.pivot.scale.setScalar(l.broken && t >= 1 ? 0.9 : 1)
      // Foot pad stays level with the ground once out.
      l.pad.quaternion.copy(l.pivot.quaternion).invert()
      // Strut: skirt point above the hinge → the leg's middle.
      const from = l.out.clone().multiplyScalar(0.06).setY(HINGE_Y + 0.12)
      const mid = new THREE.Vector3(0, LEG_LEN * 0.55, 0).applyQuaternion(l.pivot.quaternion).add(l.pivot.position)
      placeRod(l.strut, from, mid, 0.006)
    }
  }
  setLegs(0)

  const tiltAxis = new THREE.Vector3(0, 1, 0).cross(legs[0].out).normalize()
  const setTilt = (k: number) => {
    body.quaternion.setFromAxisAngle(tiltAxis, hard ? HARD_TILT * THREE.MathUtils.clamp(k, 0, 1) : 0)
  }

  group.traverse(o => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true } })
  outer.castShadow = core.castShadow = false
  return { group, body, ring: ship.ring, flame, setLegs, setTilt }
}

/** Stretch a unit rod (y 0→1) between two points. */
function placeRod(m: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3, r: number): void {
  const d = b.clone().sub(a)
  m.position.copy(a)
  m.scale.set(r, d.length(), r)
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())
}

/**
 * The landed ark as a base building: standing on its legs, scorched ground
 * under it, a service gantry with an elevator up to the module section and four
 * ground airlocks where the base's walkway tubes come in. Ship units; the base
 * scales it into building units.
 */
export function buildLandedArk(modules: string[], slotsOf: (id: string) => number, hard: boolean, afloat = false): THREE.Group {
  const ark = buildStandingArk(modules, slotsOf, hard)
  ark.setLegs(1)
  ark.setTilt(1)
  const g = ark.group
  // At sea it stands on the deck it brought along, which the engine never touched.
  if (!afloat) g.add(scorch())
  g.add(gantry())
  for (let i = 0; i < 4; i++) g.add(airlock(i * Math.PI / 2))
  return g
}

/** Ground blackened and swept clean by the engine, fading out over ~150 m. */
export function scorch(): THREE.Mesh {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const x = c.getContext('2d')!
  const grad = x.createRadialGradient(64, 64, 4, 64, 64, 64)
  grad.addColorStop(0, 'rgba(14,12,11,0.85)')
  grad.addColorStop(0.35, 'rgba(24,20,18,0.6)')
  grad.addColorStop(0.7, 'rgba(40,34,30,0.25)')
  grad.addColorStop(1, 'rgba(40,34,30,0)')
  x.fillStyle = grad
  x.fillRect(0, 0, 128, 128)
  // Streaks blown outward.
  x.strokeStyle = 'rgba(10,8,8,0.18)'
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2 + Math.sin(i * 12.9) * 0.05
    const r0 = 14 + (i * 7) % 10, r1 = 40 + (i * 13) % 22
    x.lineWidth = 1 + (i % 3)
    x.beginPath()
    x.moveTo(64 + Math.cos(a) * r0, 64 + Math.sin(a) * r0)
    x.lineTo(64 + Math.cos(a) * r1, 64 + Math.sin(a) * r1)
    x.stroke()
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  const m = new THREE.Mesh(
    new THREE.CircleGeometry(0.42, 48),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
  )
  m.rotation.x = -Math.PI / 2
  m.position.y = 0.0008
  m.renderOrder = 1
  m.receiveShadow = false
  m.castShadow = false
  return m
}

/** Lattice tower beside the hull with an elevator car and an access arm into the module section. */
function gantry(): THREE.Group {
  const g = new THREE.Group()
  const H = 0.62
  const w = 0.032
  const R = 0.2
  // Between an airlock and a leg, clear of the radiators (which stand out along ±X).
  const az = 112 * Math.PI / 180
  g.position.set(Math.cos(az) * R, 0, Math.sin(az) * R)
  g.rotation.y = Math.PI / 2 - az // local +Z points away from the hull
  const model = cloneModel('ArkGantry')
  if (model) {
    g.add(model)
    return g
  }
  for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const post = new THREE.Mesh(unitBox, gantryMat)
    post.scale.set(0.004, H, 0.004)
    post.position.set(x * w / 2, H / 2, z * w / 2)
    g.add(post)
  }
  const levels = 16
  for (let k = 0; k <= levels; k++) {
    const y = (k / levels) * H
    for (const [sx, sz, rx] of [[w, 0.003, 0], [0.003, w, 0]] as const) {
      for (const s of [-1, 1]) {
        const bar = new THREE.Mesh(unitBox, gantryMat)
        bar.scale.set(sx, 0.003, sz)
        bar.position.set(rx === 0 && sz === 0.003 ? 0 : s * w / 2, y, sz === 0.003 ? s * w / 2 : 0)
        g.add(bar)
      }
    }
    if (k < levels && k % 2 === 0) {
      // Cross bracing on the outer face.
      const brace = new THREE.Mesh(unitBox, gantryMat)
      const len = Math.hypot(w, H / levels)
      brace.scale.set(len, 0.002, 0.002)
      brace.position.set(0, y + H / levels / 2, w / 2)
      brace.rotation.z = Math.atan2(H / levels, w)
      g.add(brace)
    }
  }
  // Elevator car part-way up, and a lit cab at the top.
  const car = new THREE.Mesh(unitBox, lockMat)
  car.scale.set(w * 0.7, 0.03, w * 0.7)
  car.position.y = H * 0.38
  g.add(car)
  const cab = new THREE.Mesh(unitBox, lockMat)
  cab.scale.set(w * 1.3, 0.035, w * 1.3)
  cab.position.y = H + 0.017
  g.add(cab)
  for (const s of [-1, 1]) {
    const win = new THREE.Mesh(unitBox, warmLamp)
    win.scale.set(w * 0.9, 0.008, 0.002)
    win.position.set(0, H + 0.02, s * w * 0.66)
    g.add(win)
  }
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.006, 8, 6), redLamp)
  beacon.position.y = H + 0.04
  g.add(beacon)
  // Access arm into the hull (a pressurised tube) at the top.
  const arm = new THREE.Mesh(unitBox, lockMat)
  const reach = R - 0.05
  arm.scale.set(0.016, 0.016, reach)
  arm.position.set(0, H - 0.01, -reach / 2)
  g.add(arm)
  // Ground building at the foot: the elevator lobby.
  const lobby = new THREE.Mesh(unitBox, lockMat)
  lobby.scale.set(0.05, 0.025, 0.05)
  lobby.position.y = 0.0125
  g.add(lobby)
  return g
}

/** A small ground airlock on the base side of the ark, where a walkway tube from the base ends. */
function airlock(a: number): THREE.Group {
  const g = new THREE.Group()
  const r = ARK_AIRLOCK_R
  g.position.set(Math.cos(a) * r, 0, Math.sin(a) * r)
  g.rotation.y = -a
  const model = cloneModel('ArkAirlock')
  if (model) {
    g.add(model)
    return g
  }
  const shell = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.022, 12), lockMat)
  shell.position.y = 0.011
  g.add(shell)
  const roof = new THREE.Mesh(new THREE.SphereGeometry(0.018, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), lockMat)
  roof.position.y = 0.022
  roof.scale.y = 0.5
  g.add(roof)
  const door = new THREE.Mesh(unitBox, lockDark)
  door.scale.set(0.004, 0.012, 0.012)
  door.position.set(0.02, 0.008, 0)
  g.add(door)
  const lamp = new THREE.Mesh(unitBox, warmLamp)
  lamp.scale.set(0.002, 0.003, 0.008)
  lamp.position.set(0.021, 0.017, 0)
  g.add(lamp)
  return g
}
