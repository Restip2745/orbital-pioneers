import * as THREE from 'three'
import { ArkRig, Puffs, ROOT, buildSpace, glow, lerp, mixV, smooth, v3, type Look, type PrologueSet, type View } from '../common'
import { Actor } from './actor'
import { Probe } from './light'
import type { Finish } from './cast'
import type { HeroKit } from './load'

/**
 * Outside, decades from anywhere: the robot kneels on the hull and welds a patch over a hole the
 * dust made. In metres, on a real-size piece of hull laid over the ark model, which is scaled up behind.
 *
 * Shot: robot.
 */
const M = 360 // metres per unit of the ark model
/** The last open side of the patch, in the hull's frame. */
const SEAM = [v3(-0.02, 0.043, -0.77), v3(-0.02, 0.043, -0.47)]
const BEADS = 34

export class HullSet implements PrologueSet {
  readonly scene = new THREE.Scene()
  readonly sky = buildSpace()
  readonly ark = new ArkRig()
  private root = new THREE.Group()
  private sun = new THREE.DirectionalLight(0xfff4e6, 3.2)
  private arc = new THREE.PointLight(0xbcd6ff, 0, 7, 1.7)
  private flash = glow(0xdceaff, 0.4)
  private sparks = new Puffs(150, 0xffc98a, true)
  private torch = new THREE.Group()
  private beads: THREE.InstancedMesh
  private robot: Actor
  private probe = new Probe()
  private probed = false
  private shot = ''
  private lit = 0

  constructor(kit: HeroKit, finish: Finish, private low: boolean) {
    this.scene.background = new THREE.Color(0x000103)
    this.scene.add(this.sky, this.root)
    this.root.position.copy(ROOT)
    for (const c of [...kit.hull!.children]) (c.name.startsWith('torch') ? this.torch : this.root).add(c.clone())
    const bot = kit.robot(finish)!
    this.robot = new Actor(bot.model, true, 3, -0.018, bot.face)
    this.sun.position.set(-7, 5.2, -5.5)
    this.sun.castShadow = !low
    this.sun.shadow.mapSize.setScalar(2048)
    const c = this.sun.shadow.camera
    Object.assign(c, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 22 })
    this.sun.shadow.bias = -0.0004
    this.sun.shadow.normalBias = 0.01
    this.beads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0062, 8, 6).scale(1, 0.55, 1), new THREE.MeshStandardMaterial({ color: 0x6a6d70, metalness: 1, roughness: 0.4 }), BEADS)
    const hot = new THREE.Color(0, 0, 0)
    for (let i = 0; i < BEADS; i++) { this.beads.setMatrixAt(i, new THREE.Matrix4().makeTranslation(0, -5, 0)); this.beads.setColorAt(i, hot) }
    this.beads.frustumCulled = false
    this.root.add(this.sun, this.sun.target, this.arc, this.flash, this.sparks.group, this.torch, this.beads, this.robot.group)
    this.placeArk()
    this.scene.environmentIntensity = 0.6
  }

  /** The whole ark at real size, turned and moved so the detailed piece lies on its hull. */
  private placeArk(): void {
    const g = new THREE.Group(), a = this.ark.group
    this.ark.setLights(0.1, 0.6)
    a.updateWorldMatrix(true, true)
    const hit = new THREE.Raycaster(v3(0.0585, 0.6, -0.2), v3(0, -1, 0), 0, 1).intersectObject(this.ark.ship.group, true)[0]
    const at = hit?.point ?? v3(0, 0.1, -0.2)
    a.position.copy(at).negate()
    g.add(a)
    g.scale.setScalar(M)
    g.rotation.y = 0.32
    g.position.y = -0.55
    this.root.add(g)
  }

  private enter(shot: string): void {
    this.shot = shot
    this.robot.cut()
    this.lit = 0
    for (let i = 0; i < BEADS; i++) this.beads.setMatrixAt(i, new THREE.Matrix4().makeTranslation(0, -5, 0))
    this.beads.instanceMatrix.needsUpdate = true
  }

  update(shot: string, t: number, dt: number, _look: Look): View {
    if (shot !== this.shot) this.enter(shot)
    const STOP = 4.9
    // Weld, pause to shift the torch, weld again, then back off and look the seam over.
    const welding = (t > 0.0 && t < 2.3) || (t > 2.75 && t < STOP)
    const along = t < 2.3 ? lerp(0.12, 0.5, t / 2.3) : t < 2.75 ? 0.5 : lerp(0.5, 0.97, Math.min(1, (t - 2.75) / (STOP - 2.75)))
    const up = smooth(2.3, 2.5, t) * (1 - smooth(2.55, 2.75, t)) * 0.035 + smooth(STOP, STOP + 1.1, t) * 0.17
    const wob = 0.0035 * Math.sin(t * 9)
    const seam = mixV(SEAM[0], SEAM[1], along)
    const tip = seam.clone().add(v3(wob + up * 0.35, 0.012 + up, up * 0.5))
    const back = smooth(STOP + 0.3, STOP + 1.7, t)
    const nose = v3(-0.42, -0.72 + 0.3 * back, -0.55).normalize()
    const across = new THREE.Vector3().crossVectors(v3(0, 1, 0), nose).normalize(), top = new THREE.Vector3().crossVectors(nose, across)
    // The torch's own frame: grip along +y, nozzle along −z, its tip 0.28 m out and 0.072 up.
    const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(top, nose.clone().negate()), top, nose.clone().negate()))
    const grip = tip.clone().sub(v3(0, 0.072, -0.285).applyQuaternion(q))
    const fingers = nose.clone().addScaledVector(top, -0.35).normalize(), palm = across.clone().normalize()
    const wrist = grip.clone().addScaledVector(fingers, -0.088).addScaledVector(palm, -0.034)
    const breathe = 0.006 * Math.sin(t * 1.3)
    const lean = lerp(0.86, 0.5, back) + breathe
    this.robot.update({
      stand: { x: 0, z: -0.1, yaw: Math.PI },
      posed: () => ({
        hips: v3(0.0, 0.475 + 0.03 * back, -0.12 + 0.05 * back),
        feet: { L: { pos: v3(-0.17, 0.0, -0.44), yaw: Math.PI + 0.12, pitch: 0 }, R: { pos: v3(0.15, 0.0, 0.36), yaw: Math.PI - 0.1, pitch: -1.15 } },
      }),
      lean: () => [lean, 0.05, -0.12 * (1 - back)],
      look: () => (t > 6.3 ? v3(-1.4, 1.1, -3) : t > 2.35 && t < 2.6 ? v3(0.1, 0.03, -0.66) : seam),
      gestures: [
        { side: 'R', from: -9, to: 99, curl: 0.72, reach: () => ({ at: wrist, fingers, palm, elbow: v3(0.75, 0.35, 0.5) }) },
        // The other hand holds on to the knee.
        { side: 'L', from: -9, to: 99, curl: 0.42, reach: () => ({ at: v3(-0.215, 0.565, -0.40), fingers: v3(0.12, -0.5, -0.9).normalize(), palm: v3(0.1, -0.9, 0.35).normalize(), elbow: v3(-0.9, 0.2, 0.4) }) },
      ],
    }, t, dt)
    // The torch sits where the hand really is.
    const h = this.robot.rig.at('Hand_R')
    this.torch.position.copy(grip).add(h.sub(wrist))
    this.torch.quaternion.copy(q)
    this.weld(t, dt, welding, seam)
    this.sparks.update(dt, 0.4)
    const k = smooth(0, 7.5, t)
    void this.low
    return { pos: mixV(v3(-1.75, 0.62, -1.75), v3(-1.45, 0.78, -1.95), k), look: mixV(v3(0.05, 0.42, -0.42), v3(0.05, 0.5, -0.38), k), fov: 40, near: 0.05, far: 3000 }
  }

  private weld(t: number, dt: number, on: boolean, seam: THREE.Vector3): void {
    const f = on ? 0.55 + 0.45 * Math.random() * (Math.sin(t * 37) > -0.7 ? 1 : 0.2) : 0
    this.arc.position.copy(seam).add(v3(0, 0.03, 0))
    this.arc.intensity = f * 1.5
    this.flash.visible = f > 0
    this.flash.position.copy(seam).add(v3(0, 0.008, 0))
    this.flash.scale.setScalar(0.05 + 0.1 * f)
    if (on) for (let i = 0; i < 4; i++) if (Math.random() < dt * 45) {
      const a = Math.random() * 6.28, r = 0.6 + Math.random() * 1.5
      this.sparks.emit(seam.clone(), v3(Math.cos(a) * r, 0.25 + Math.random() * 1.6, Math.sin(a) * r), 0.016, 0.35 + Math.random() * 0.6, 0, 1)
    }
    // Molten metal behind the torch, cooling from white to steel.
    const n = Math.round(THREE.MathUtils.clamp((seam.z - SEAM[0].z) / (SEAM[1].z - SEAM[0].z), 0, 1) * BEADS)
    const c = new THREE.Color()
    for (let i = 0; i < BEADS; i++) {
      if (i < n && i >= this.lit) this.beads.setMatrixAt(i, new THREE.Matrix4().compose(mixV(SEAM[0], SEAM[1], i / BEADS).add(v3((Math.random() - 0.5) * 0.0016, -0.006, 0)), new THREE.Quaternion(), v3(1, 1, 1)))
      const age = (n - i) / 7
      const hot = i < n ? Math.exp(-age) * (on || t < 5.6 ? 1 : Math.exp(-(t - 5.6))) : 0
      c.setRGB(0.5 + 16 * hot, 0.5 + 6 * hot * hot, 0.5 + 2.5 * hot ** 3)
      this.beads.setColorAt(i, c)
    }
    this.lit = Math.max(this.lit, n)
    this.beads.instanceMatrix.needsUpdate = true
    this.beads.instanceColor!.needsUpdate = true
  }

  renew(): void { this.probed = false }

  before(r: THREE.WebGLRenderer): void {
    if (this.probed) return
    this.probed = true
    this.sky.position.copy(ROOT)
    this.scene.updateMatrixWorld()
    this.probe.take(r, this.scene, v3(-0.2, 0.7, -0.5).add(ROOT), [this.robot.group, this.torch, this.flash])
  }
}
