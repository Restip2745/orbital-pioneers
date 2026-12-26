/**
 * A meteorite coming down, seen from anywhere: a streak across the sky, then a
 * flash where it strikes (or, under thick air, where it bursts high up), and
 * the ground thrown up. Lives in a metre frame on the ground it falls toward
 * (y up) and runs on the real clock: it takes seconds, whatever the game speed.
 */
import * as THREE from 'three'
import { LandingDust, type DustLook } from './landingDust'

/** Seconds from entry to the ground, and how long the flash takes to die. */
const FALL_S = 1.8
const FLASH_S = 2.2
const TAIL = 16
/** Never smaller on screen than this, px: a fall on the far side of an outpost is still a light in the sky. */
const HEAD_PX = 7
const FLASH_PX = 110

export class MeteorFall {
  readonly group = new THREE.Group()
  private head: THREE.Sprite
  private tail: THREE.Sprite[] = []
  private flash: THREE.Sprite
  private dust?: LandingDust
  private from: THREE.Vector3
  private to: THREE.Vector3
  private t = 0

  /** `size`: across, m. `burst`: thick air stops it on the way down. `heading`: the way it comes from, rad. */
  constructor(glow: THREE.Texture, private size: number, burst: boolean, heading: number, ground: DustLook) {
    // Light spills over the ground in front of it, so nothing cuts it off; the scene hides falls beyond the horizon.
    const sprite = (color: number) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color, transparent: true, opacity: 0, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending }))
      s.frustumCulled = false
      this.group.add(s)
      return s
    }
    // Bigger ones get deeper before the air tears them apart.
    this.to = new THREE.Vector3(0, burst ? (size > 30 ? 9000 : 24000) : 0, 0)
    this.from = this.to.clone().add(new THREE.Vector3(Math.cos(heading) * 60000, 70000, Math.sin(heading) * 60000))
    for (let i = 0; i < TAIL; i++) this.tail.push(sprite(0xffa050))
    this.head = sprite(0xffe6c0)
    this.flash = sprite(0xfff0d8)
    this.flash.position.copy(this.to)
    if (!burst) {
      this.dust = new LandingDust(ground)
      this.dust.group.scale.setScalar(Math.max(1, size / 5))
      this.group.add(this.dust.group)
    }
  }

  get active(): boolean {
    return this.t < FALL_S + FLASH_S || !!this.dust?.active
  }

  /** `px`: metres across one screen pixel where it falls. */
  update(dt: number, px: number, dustPx: number, light: number): void {
    const before = this.t
    this.t += dt
    const u = Math.min(1, this.t / FALL_S), falling = this.t < FALL_S
    const at = (k: number) => this.head.position.lerpVectors(this.from, this.to, k)
    this.tail.forEach((s, i) => {
      // The trail glows on for a moment after the head has gone.
      const k = Math.min(1, this.t / FALL_S) - (i + 1) * 0.018
      s.visible = k > 0
      if (!s.visible) return
      s.position.copy(at(k))
      s.scale.setScalar(Math.max(this.size * 18, HEAD_PX * px) * (1 - i / TAIL))
      s.material.opacity = 0.55 * (1 - i / TAIL) * (falling ? 1 : Math.max(0, 1 - (this.t - FALL_S) / 0.5))
    })
    at(u)
    this.head.material.opacity = falling ? 1 : 0
    this.head.scale.setScalar(Math.max(this.size * 25, HEAD_PX * 1.6 * px))
    const f = falling ? 0 : Math.max(0, 1 - (this.t - FALL_S) / FLASH_S)
    this.flash.material.opacity = f * f
    this.flash.scale.setScalar(Math.max(this.size * 160, FLASH_PX * px) * (0.5 + 0.8 * (1 - f)))
    if (this.dust) {
      if (before < FALL_S && !falling) this.dust.kick(3)
      this.dust.update(dt, 0, ZERO, dustPx, light)
    }
  }

  dispose(): void {
    for (const s of [this.head, this.flash, ...this.tail]) s.material.dispose()
    this.dust?.dispose()
  }
}

const ZERO = new THREE.Vector2()
