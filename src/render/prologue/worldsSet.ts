import * as THREE from 'three'
import type { PlanetArchetype } from '../../data/types'
import { ROOT, buildSpace, lerp, smooth, softTexture, turned, v3, type Look, type PrologueSet, type View } from './common'
import { buildGasGiant, buildWorldGlobe } from './globe'

/**
 * The worlds the telescopes found, side by side in the dark. Each is drawn from the terrain the
 * chosen seed gives the game; until it is ready, and for the unknown world, a cloud of points stands in.
 */
const GAP = 7

export class WorldsSet implements PrologueSet {
  readonly scene = new THREE.Scene()
  private root = new THREE.Group()
  readonly sky: THREE.Group
  private sunDir = v3(-0.72, 0.3, 0.62).normalize()
  private sun = new THREE.DirectionalLight(0xffffff, 3)
  private slots: { holder: THREE.Group; ghost: THREE.Points; globe: THREE.Mesh | null; seed: string; fade: number }[] = []
  private at = 0
  private want = 0
  private clock = 0
  private ring: THREE.Group
  private starCol = new THREE.Color(1, 0.96, 0.9)

  /** `worlds` in order; a null is the unknown world. */
  constructor(private worlds: (PlanetArchetype | null)[], accent: string, private low: boolean) {
    this.scene.add(this.root)
    this.root.position.copy(ROOT)
    this.sky = buildSpace()
    this.scene.add(this.sky)
    this.sun.position.copy(this.sunDir).multiplyScalar(20)
    this.root.add(this.sun, this.sun.target, new THREE.AmbientLight(0x2a3040, 0.5))
    worlds.forEach((w, i) => {
      const holder = new THREE.Group()
      holder.position.x = i * GAP
      holder.scale.setScalar(w ? 0.8 + 0.22 * Math.min(1.6, w.radiusKm / 3900 - 0.5) : 0.95)
      const ghost = ghostWorld(accent, i)
      holder.add(ghost)
      if (w?.style === 'methaneSea') {
        // It is a moon: its giant hangs behind it.
        const g = buildGasGiant(5.2, this.sunDir)
        g.position.set(6.4, 2.6, -17)
        g.rotation.z = 0.3
        holder.add(g)
        this.giant = { mesh: g, i, x: 6.4 }
      }
      this.root.add(holder)
      this.slots.push({ holder, ghost, globe: null, seed: '', fade: 0 })
    })
    this.ring = reticle(accent)
    this.root.add(this.ring)
  }

  private giant: { mesh: THREE.Object3D; i: number; x: number } | null = null
  select(i: number): void { this.want = i }

  private run = 0
  /** Draw (or redraw, after a new seed) the worlds, the selected one first. */
  async load(seed: string, size: (id: string) => PlanetArchetype): Promise<void> {
    const run = ++this.run
    const order = this.worlds.map((_, i) => i).sort((a, b) => Math.abs(a - this.want) - Math.abs(b - this.want))
    for (const i of order) {
      const w = this.worlds[i], s = this.slots[i]
      if (!w || s.seed === seed) continue
      const g = await buildWorldGlobe(size(w.id), seed, this.sunDir, this.low ? 384 : 768, 6)
      if (run !== this.run) return
      if (s.globe) s.holder.remove(s.globe.parent!)
      s.holder.add(g.group)
      s.globe = g.globe
      s.seed = seed
      s.fade = 0
    }
  }

  /** The choice is made: give the memory of all those worlds back. */
  dispose(): void {
    this.run++
    this.scene.traverse(o => {
      const m = o as THREE.Mesh
      m.geometry?.dispose()
      for (const mat of m.material ? [m.material].flat() : []) {
        const u = (mat as THREE.ShaderMaterial).uniforms ?? {}
        for (const v of [...Object.values(mat), ...Object.values(u).map(x => x.value)]) if (v instanceof THREE.Texture) v.dispose()
        mat.dispose()
      }
    })
  }

  update(_shot: string, t: number, dt: number, look: Look): View {
    this.clock += dt
    this.at += (this.want - this.at) * (1 - Math.exp(-dt * 3.2))
    const x = this.at * GAP
    const w = this.worlds[Math.round(this.at)]
    const c = w?.palette.sunColor ?? [1, 0.96, 0.9]
    this.starCol.lerp(new THREE.Color(c[0], c[1], c[2]), 1 - Math.exp(-dt * 3))
    this.sun.color.copy(this.starCol)
    this.slots.forEach(s => {
      if (s.globe) {
        s.globe.rotation.y += dt * 0.045
        s.fade = Math.min(1, s.fade + dt / 1.4)
      }
      const u = (s.ghost.material as THREE.ShaderMaterial).uniforms
      u.uTime.value = this.clock
      u.uShow.value = s.globe ? 1 - s.fade : 1
      s.ghost.visible = u.uShow.value > 0.01
      if (s.globe) s.globe.parent!.scale.setScalar(0.94 + 0.06 * smooth(0, 1, s.fade))
    })
    if (this.giant) {
      // It belongs to one world only: out of the picture before the next one is in it.
      const away = this.at - this.giant.i
      this.giant.mesh.visible = Math.abs(away) < 0.95
      this.giant.mesh.position.x = this.giant.x - away * 26
    }
    const off = Math.abs(this.want - this.at)
    const sc = this.slots[Math.round(this.at)].holder.scale.x
    this.ring.position.set(x, 0, 0)
    this.ring.scale.setScalar(sc * (1 + off * 0.25))
    this.ring.children.forEach((r, i) => { r.rotation.z += dt * (i ? -0.05 : 0.03) })
    const target = v3(x, 0, 0)
    // Pull back a little while travelling between worlds.
    const base = v3(x + 0.25, 0.32, lerp(5.4, 3.9, smooth(0, 2.4, t)) + Math.min(1, off) * 2.2)
    const pos = turned(base, target, { ...look, zoom: 1 }, -1.1, 1.1)
    this.ring.quaternion.setFromUnitVectors(v3(0, 0, 1), pos.clone().sub(target).normalize())
    return { pos, look: target, fov: 40, near: 0.05, far: 3000 }
  }
}

/** A world known only as scattered readings: points on a sphere that never settle. */
function ghostWorld(accent: string, seed: number): THREE.Points {
  const n = 2600
  const pos = new Float32Array(n * 3), rnd = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n, a = i * 2.39996 + seed
    const r = Math.sqrt(1 - y * y)
    pos.set([Math.cos(a) * r, y, Math.sin(a) * r], i * 3)
    rnd[i] = (Math.sin(i * 91.7 + seed) * 43758.5) % 1
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('rnd', new THREE.BufferAttribute(rnd, 1))
  return new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uShow: { value: 1 }, uColor: { value: new THREE.Color(accent) }, uMap: { value: softTexture() } },
    vertexShader: /* glsl */ `
      attribute float rnd; uniform float uTime; varying float vA;
      void main() {
        float w = sin(uTime * (0.6 + abs(rnd)) + rnd * 40.0);
        vec3 p = position * (1.0 + 0.05 * w * abs(rnd));
        float c = cos(uTime * 0.07), s = sin(uTime * 0.07);
        p.xz = mat2(c, -s, s, c) * p.xz;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float front = dot(normalize(normalMatrix * p), normalize(-mv.xyz));
        float sweep = smoothstep(0.25, 0.0, abs(p.y - sin(uTime * 0.5) * 1.1));
        vA = (0.12 + 0.5 * smoothstep(-0.2, 1.0, front)) * (0.35 + 0.65 * abs(w)) + sweep * 0.4;
        gl_PointSize = (5.0 + 5.0 * sweep) * 4.0 / -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uShow; uniform sampler2D uMap; varying float vA;
      void main() { gl_FragColor = vec4(uColor, texture2D(uMap, gl_PointCoord).a * vA * uShow); 
        #include <colorspace_fragment>
      }`,
  }))
}

/** A telescope's sighting marks round the selected world. */
function reticle(color: string): THREE.Group {
  const g = new THREE.Group()
  const line = (pts: THREE.Vector3[], opacity: number) => new THREE.LineSegments(
    new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false }))
  const ticks: THREE.Vector3[] = []
  for (let i = 0; i < 120; i++) {
    const a = (i / 120) * Math.PI * 2, r = i % 10 ? 1.345 : 1.375
    ticks.push(v3(Math.cos(a) * 1.32, Math.sin(a) * 1.32, 0), v3(Math.cos(a) * r, Math.sin(a) * r, 0))
  }
  const arcs: THREE.Vector3[] = []
  for (let k = 0; k < 3; k++) for (let i = 0; i < 40; i++) {
    const a0 = (k / 3) * Math.PI * 2 + (i / 40) * 1.5, a1 = a0 + 1.5 / 40
    arcs.push(v3(Math.cos(a0) * 1.25, Math.sin(a0) * 1.25, 0), v3(Math.cos(a1) * 1.25, Math.sin(a1) * 1.25, 0))
  }
  g.add(line(ticks, 0.28), line(arcs, 0.4))
  return g
}
