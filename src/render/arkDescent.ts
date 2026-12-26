import * as THREE from 'three'
import { buildStandingArk, scorch, type StandingArk } from './arkLanded'
import { LandingDust } from './landingDust'
import { ArkDeck, SEA_DECK } from './seaPlatform'

/**
 * The ark's landing, played as a short scene once the player commits to it.
 *
 * Real seconds (the game is paused while it plays):
 *   0 – 3.6   in orbit: the ark turns engine-first and burns to drop out of orbit
 *   3.6 – 4   cut to the landing site
 *   4 – 28    entry and powered descent along one path, tail first: behind the
 *             heat shield with a plasma sheath and a smoke trail where there is
 *             air (on an airless world the engine burns the whole way down),
 *             turning upright over the last kilometres, legs out below ~900 m,
 *             dust blown off the ground below ~700 m
 *   28        touchdown; a hard landing leans onto the broken leg
 *   29.5      the descending ark is swapped for the base model (same pose)
 *   34        the scene ends and the view goes to the new base
 *
 * On an ocean world (`sea`) it cuts the engine over the water, drops in and bobs
 * up again; the folded deck opens round its foot, then the columns lift ship and
 * deck clear of the waves. See CINE_SEA.
 *
 * Everything here lives in a metre frame on the landing site (+Y up along the
 * ground normal, the ark's foot at the origin). The camera path is given in
 * the same frame.
 */

export const CINE = {
  turnEnd: 1.2,
  burnEnd: 3.4,
  cut: 3.6,
  start: 4,
  touch: 28,
  tiltEnd: 29,
  swap: 29.5,
  end: 34,
}

/** The same for a landing at sea: the deck opens, then rises. */
export const CINE_SEA: typeof CINE = { ...CINE, tiltEnd: 41, swap: 41.5, end: 45 }
/** When the deck unfolds, the ark's legs come down on it, the columns slide out, and it all rises. */
const UNFOLD = { from: 30.2, flat: 33.6, legs: 35, out: 35.2, up: 41 }
/** How deep the foot rides before the ballast goes out, and how high it ends, m. */
const AFLOAT_M = -15
const DECK_M = SEA_DECK * 60

/** Metres per ship unit (the orbit model is about 1.1 units ≈ 400 m). */
const SHIP_M = 360
/** The dust cloud is the lander's, drawn this many times larger. */
const DUST_SCALE = 6

/** Approach path, metres: entry from high and far, then the powered descent to the site. */
const P0 = new THREE.Vector3(46000, 31000, -9000)
const C0 = new THREE.Vector3(19000, 8500, -3000)
const P1 = new THREE.Vector3(2600, 2300, -300)
const C1 = new THREE.Vector3(350, 1300, -40)
const P2 = new THREE.Vector3(0, 0, 0)
/** Where the camera stands on the ground, and where it looks once the ark is down. */
const CAM = new THREE.Vector3(-1750, 120, 1500)
const REST_LOOK = new THREE.Vector3(0, 170, 0)

export interface DescentInfo {
  caption: string
  /** Height of the ark's foot above the site, m. */
  altM: number
  /** Story speed, m/s (the path is time-compressed; this follows the real profile). */
  speed: number
  /** 0…1 black between the orbit shot and the ground shot. */
  fade: number
}

export interface DescentOptions {
  modules: string[]
  slotsOf: (id: string) => number
  hard: boolean
  /** Surface pressure, kPa (0 = airless: no plasma, no smoke, the engine burns all the way). */
  pressureKPa: number
  gravity: number
  dustColor: THREE.Color
  smokeColor: THREE.Color
  glow: THREE.Texture
  /** Orbital speed and the share the engine kills, m/s (for the readout). */
  vOrbit: number
  dvEngine: number
  /** It comes down on the sea. */
  sea?: boolean
}

const bez = (a: THREE.Vector3, c: THREE.Vector3, b: THREE.Vector3, u: number) =>
  a.clone().multiplyScalar((1 - u) ** 2).addScaledVector(c, 2 * u * (1 - u)).addScaledVector(b, u * u)

const smooth = (a: number, b: number, x: number) => {
  const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

/** A path sampled by arc length, so the ark's speed falls smoothly across the two legs of the descent. */
class Path {
  private pts: THREE.Vector3[] = []
  private dist: number[] = []
  readonly entryLen: number
  readonly length: number
  constructor() {
    const n = 400
    for (let i = 0; i <= n; i++) this.pts.push(bez(P0, C0, P1, i / n))
    const n2 = 200
    for (let i = 1; i <= n2; i++) this.pts.push(bez(P1, C1, P2, i / n2))
    let d = 0
    this.dist.push(0)
    for (let i = 1; i < this.pts.length; i++) {
      d += this.pts[i].distanceTo(this.pts[i - 1])
      this.dist.push(d)
    }
    this.entryLen = this.dist[n]
    this.length = d
  }
  /** Point and unit direction of travel at distance `d` along the path. */
  at(d: number): { p: THREE.Vector3; dir: THREE.Vector3 } {
    const D = THREE.MathUtils.clamp(d, 0, this.length)
    let lo = 0, hi = this.dist.length - 1
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1
      if (this.dist[mid] <= D) lo = mid
      else hi = mid
    }
    const span = this.dist[hi] - this.dist[lo] || 1
    const k = (D - this.dist[lo]) / span
    const p = this.pts[lo].clone().lerp(this.pts[hi], k)
    const dir = this.pts[hi].clone().sub(this.pts[lo]).normalize()
    return { p, dir }
  }
}

export class ArkDescent {
  /** Put this in the planet frame at the site, turned to the ground normal, scaled to metres. */
  readonly group = new THREE.Group()
  private readonly ark: StandingArk
  private readonly path = new Path()
  private readonly air: number
  private readonly plasma: THREE.Sprite
  private readonly plasmaCore: THREE.Sprite
  private readonly shock: THREE.Mesh
  private readonly nozzle: THREE.Sprite
  private readonly trail: { s: THREE.Sprite; age: number }[] = []
  private trailNext = 0
  private readonly mark: THREE.Mesh
  readonly dust: LandingDust
  private kicked = false
  private readonly deck: ArkDeck | null = null
  /** When things happen in this landing. */
  readonly time: typeof CINE
  /** The engine is firing (for the scene's light on the ground). */
  burning = false

  constructor(private readonly o: DescentOptions) {
    this.air = o.pressureKPa <= 0 ? 0 : Math.min(1, Math.sqrt(o.pressureKPa / 60) + 0.15)
    this.ark = buildStandingArk(o.modules, o.slotsOf, o.hard)
    this.ark.group.scale.setScalar(SHIP_M)
    this.group.add(this.ark.group)
    this.time = o.sea ? CINE_SEA : CINE
    if (o.sea) {
      this.deck = new ArkDeck()
      this.deck.group.scale.setScalar(60 / SHIP_M)
      this.deck.set(0, 0)
      this.ark.group.add(this.deck.group)
    }
    // Plasma sheath at the leading (engine) end, and the bow shock around it.
    this.plasma = new THREE.Sprite(new THREE.SpriteMaterial({ map: o.glow, color: 0xffb070, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }))
    this.plasma.visible = false
    this.group.add(this.plasma)
    this.plasmaCore = new THREE.Sprite(new THREE.SpriteMaterial({ map: o.glow, color: 0xfff2dc, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }))
    this.plasma.add(this.plasmaCore)
    this.plasmaCore.scale.setScalar(0.35)
    this.shock = new THREE.Mesh(
      new THREE.ConeGeometry(0.22, 0.42, 24, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xff9a50, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
    )
    // Apex below the bell, opening up round the hull.
    this.shock.rotation.x = Math.PI
    this.shock.position.y = 0.17
    this.shock.visible = false
    this.ark.body.add(this.shock)
    this.nozzle = new THREE.Sprite(new THREE.SpriteMaterial({ map: o.glow, color: 0xcfe4ff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }))
    this.nozzle.scale.setScalar(0.35)
    this.nozzle.position.y = 0.03
    this.ark.flame.add(this.nozzle)
    for (let i = 0; i < 70; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: o.glow, color: o.smokeColor, transparent: true, depthWrite: false, opacity: 0 }))
      s.visible = false
      this.group.add(s)
      this.trail.push({ s, age: 99 })
    }
    // Scorch mark appears as the engine reaches the ground.
    this.mark = scorch()
    this.mark.scale.setScalar(SHIP_M)
    this.mark.visible = false
    this.group.add(this.mark)
    this.dust = new LandingDust({ color: o.dustColor, pressureKPa: o.pressureKPa, gravity: o.gravity, water: o.sea })
    this.dust.group.scale.setScalar(DUST_SCALE)
    this.group.add(this.dust.group)
  }

  /** Distance travelled along the path at time t (falls off as (1-τ)³: fast entry, slow touchdown). */
  private travelled(t: number): number {
    const tau = THREE.MathUtils.clamp((t - CINE.start) / (CINE.touch - CINE.start), 0, 1)
    return this.path.length * (1 - (1 - tau) ** 3)
  }

  /** Height of the ark's foot over the still sea after it dropped in, m: under, up, and settling; later lifted by the columns. */
  private seaLift(t: number): number {
    const s = Math.max(0, t - CINE.touch)
    const bob = smooth(0, 0.9, s) * (AFLOAT_M * (1 - Math.exp(-2 * s)) - 24 * Math.exp(-0.7 * s) * Math.sin(1.6 * s))
    return bob + (DECK_M - AFLOAT_M) * smooth(UNFOLD.out, UNFOLD.up, t)
  }

  /**
   * Pose everything for time `t` (real seconds since the start). `dt` drives
   * the dust and smoke, which carry on from frame to frame.
   */
  update(t: number, dt: number, pxPerMetre: number, light: number): DescentInfo {
    const P = this.path
    const d = this.travelled(t)
    const { p, dir } = P.at(d)
    const alt = Math.max(0, p.y)
    const down = t >= CINE.touch
    // Tail first along the path, turning upright over the last two and a half kilometres.
    const nose = dir.clone().negate()
    const upright = smooth(P.length - 2600, P.length - 500, d)
    nose.lerp(new THREE.Vector3(0, 1, 0), upright).normalize()
    const a = this.ark
    a.group.position.copy(p)
    a.group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), nose)
    a.group.visible = t < this.time.swap && t >= CINE.start
    if (this.deck) {
      a.group.position.y += this.seaLift(t)
      // Rocking on the swell until the deck stands clear of it.
      const rock = smooth(CINE.touch, CINE.touch + 1, t) * (1 - smooth(UNFOLD.out, UNFOLD.up, t)) * (0.02 + 0.05 * Math.exp(-0.5 * Math.max(0, t - CINE.touch)))
      a.group.rotateX(Math.sin(t * 0.9) * rock)
      a.group.rotateZ(Math.sin(t * 0.7 + 1) * rock)
      this.deck.set(smooth(UNFOLD.from, UNFOLD.flat, t), smooth(UNFOLD.flat, UNFOLD.out + 1, t))
      a.setLegs(smooth(UNFOLD.from + 1.5, UNFOLD.legs, t))
    } else a.setLegs(smooth(900, 350, alt))
    a.setTilt(this.o.hard ? smooth(this.deck ? UNFOLD.legs : CINE.touch, this.time.tiltEnd, t) : 0)
    a.ring.rotation.z = Math.max(0, 1 - (t - CINE.start) / 18) * t * 0.4

    // Heat: plasma over the middle of the entry, only where there is air.
    const entryK = d / P.entryLen
    const heat = this.air * (entryK < 1 ? Math.sin(Math.PI * Math.min(1, entryK * 1.1)) ** 0.8 : 0)
    this.plasma.visible = heat > 0.02 && a.group.visible
    if (this.plasma.visible) {
      const bottom = p.clone().addScaledVector(nose, -0.05 * SHIP_M)
      this.plasma.position.copy(bottom)
      const flick = 0.9 + 0.2 * Math.sin(t * 37) * Math.sin(t * 13)
      this.plasma.scale.setScalar((300 + 900 * heat) * flick)
      this.plasma.material.opacity = Math.min(1, heat * 1.6)
      this.plasmaCore.material.opacity = Math.min(1, heat * 1.2)
    }
    this.shock.visible = heat > 0.05 && a.group.visible
    ;(this.shock.material as THREE.MeshBasicMaterial).opacity = 0.55 * heat
    this.shock.scale.set(1, 0.8 + 0.4 * heat, 1)

    // Engine: all the way down on an airless world; else relit near the end of the entry.
    const burning = t >= CINE.start && !down && (this.air === 0 || d > P.entryLen * 0.86)
    a.flame.visible = burning
    this.burning = burning
    if (burning) {
      const k = 0.85 + 0.3 * Math.random()
      a.flame.scale.set(1, k * (0.8 + 0.6 * (1 - upright * 0.5)), 1)
      ;(this.nozzle.material as THREE.SpriteMaterial).opacity = 0.9
    }

    // Smoke and ionised wake behind it during the entry.
    this.trailNext -= dt
    if (heat > 0.05 && this.trailNext <= 0 && dt > 0) {
      this.trailNext = 0.07
      const slot = this.trail.reduce((o, x) => (x.age > o.age ? x : o))
      slot.age = 0
      slot.s.position.copy(p).addScaledVector(nose, -0.05 * SHIP_M)
      slot.s.userData.heat = heat
    }
    for (const x of this.trail) {
      x.age += dt
      const life = 2 + 3 * this.air
      const u = x.age / life
      x.s.visible = u < 1
      if (!x.s.visible) continue
      x.s.scale.setScalar(200 + 900 * u)
      x.s.material.opacity = (x.s.userData.heat ?? 0) * 0.32 * (1 - u) ** 1.5
    }

    // Dust: the plume reaches the ground below ~700 m; touchdown throws one big blast.
    const strength = burning ? THREE.MathUtils.clamp(1 - alt / 700, 0, 1) ** 1.4 : 0
    if (down && !this.kicked) {
      this.kicked = true
      this.dust.kick(this.deck ? 2.4 : 4.5)
    }
    this.mark.visible = !this.deck && (alt < 200 || down)
    ;(this.mark.material as THREE.MeshBasicMaterial).opacity = down ? 1 : smooth(200, 20, alt)
    const at = new THREE.Vector2(p.x / DUST_SCALE, p.z / DUST_SCALE)
    if (dt > 0) this.dust.update(dt, strength, at, pxPerMetre * DUST_SCALE, light)

    // Readout.
    const v = entryK < 1
      ? this.o.vOrbit - (this.o.vOrbit - this.o.dvEngine) * smooth(0, 1, entryK)
      : this.o.dvEngine * (1 - THREE.MathUtils.clamp((d - P.entryLen) / (P.length - P.entryLen), 0, 1)) ** 1.6
    let caption = ''
    if (t < CINE.turnEnd) caption = '轉向：引擎朝前'
    else if (t < CINE.cut) caption = '脫離軌道點火'
    else if (down && this.deck) caption = t < UNFOLD.from ? '落海' : t < UNFOLD.out ? '平台展開' : t < UNFOLD.up ? '排出壓艙水，平台升起' : this.o.hard ? '重落地' : '著陸成功'
    else if (down) caption = t < CINE.touch + 2.5 ? '觸地' : this.o.hard ? '重落地' : '著陸成功'
    else if (alt < 900 && alt > 300) caption = this.deck ? '準備落海' : '著陸腿展開'
    else if (entryK < 0.86) caption = this.air ? '大氣進入：隔熱盾在前' : '無大氣：主引擎全程減速'
    else caption = '動力下降'
    const fade = t < CINE.cut ? smooth(CINE.cut - 0.4, CINE.cut, t) : 1 - smooth(CINE.cut, CINE.start, t)
    return { caption, altM: t < CINE.cut ? NaN : down ? 0 : alt, speed: t < CINE.cut ? this.o.vOrbit : down ? 0 : v, fade }
  }

  /** Ark's foot and nose direction now (metre frame). */
  get arkPos(): THREE.Vector3 {
    return this.ark.group.position.clone()
  }

  /** Camera position and look point for time t (metre frame), with a short shake at touchdown. */
  camera(t: number): { pos: THREE.Vector3; look: THREE.Vector3 } {
    const d = this.travelled(t)
    const { p } = this.path.at(d)
    // Look at the middle of the hull, easing to the base once it is down.
    const mid = p.clone().add(new THREE.Vector3(0, 0.45 * SHIP_M, 0))
    const settle = smooth(this.path.length - 3000, this.path.length, d)
    const look = mid.lerp(REST_LOOK, settle * 0.6)
    // A slow dolly toward the site while it comes down.
    const k = smooth(CINE.start, this.time.end, t)
    // At sea closer in: the deck opening is small beside the ship.
    const pos = CAM.clone().multiplyScalar(1 - (this.deck ? 0.55 : 0.25) * k).setY(CAM.y + 40 * k)
    if (t > CINE.touch && t < CINE.touch + 1.6) {
      const s = (1 - (t - CINE.touch) / 1.6) * 6
      pos.x += Math.sin(t * 61) * s
      pos.y += Math.sin(t * 47 + 1) * s
    }
    return { pos, look }
  }

  dispose(): void {
    // Only what this scene made: the ark's own materials are shared with the base model.
    this.dust.dispose()
    for (const m of [this.plasma.material, this.plasmaCore.material, this.shock.material as THREE.Material, this.nozzle.material, this.mark.material as THREE.Material, ...this.trail.map(x => x.s.material)]) m.dispose()
    this.shock.geometry.dispose()
    this.mark.geometry.dispose()
  }
}
