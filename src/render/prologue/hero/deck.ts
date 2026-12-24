import * as THREE from 'three'
import { Builder, v3 } from '../common'
import { LOOK, type HeroKit, type Tiles } from './load'

/**
 * The stasis deck: one 2.4 m bay from Blender, repeated down the aisle. Its light is baked, with
 * all its bounces, into two maps (ceiling lights; the glow of pods and floor strips) that each bay
 * mixes by itself, so the power can come back bay by bay.
 */
export const BAY = 2.4
/** Bays from the near end to the far one. */
export const BAYS = 15
/** Middle of bay 0. */
const Z0 = 4.8
const PX = 1.68

export interface RoomLight { lit: THREE.Texture; dark: THREE.Texture; litRange: number; darkRange: number }

/** People standing in a room, as a few balls each, to darken the baked light round them. */
export const SHADE_BALLS = 24
export const shade = { value: Array.from({ length: SHADE_BALLS }, () => new THREE.Vector4(0, -99, 0, 0)) }
export const lightGain = { value: new THREE.Vector2(1, 1) }

/** A material lit by the two baked maps; `aLit` (instance attribute) says how much of each. */
export function roomMaterial(name: string, tiles: Tiles, light: RoomLight, balls: number): THREE.MeshStandardMaterial {
  const L = LOOK[name]
  const m = new THREE.MeshStandardMaterial()
  if (L) {
    m.color.setRGB(L[0], L[1], L[2])
    m.metalness = L[3]
    m.roughness = L[4]
    if (L[5]) { m.normalMap = tiles[L[5]]; m.normalScale.setScalar(L[6]) }
  } else if (name === 'decal') { m.map = tiles.decal; m.roughness = 0.55 } else if (name === 'screen') { m.color.set(0); m.emissive.set(0xffffff); m.emissiveMap = tiles.decal; m.emissiveIntensity = 1.6; m.roughness = 0.2 }
  const wear = !!L && name !== 'pad'
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uLit: { value: light.lit }, uDark: { value: light.dark }, uWear: { value: tiles.wear }, uShade: shade, uGain: lightGain })
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aLit; attribute vec2 uv1; varying vec2 vLit; varying vec2 vLm; varying vec3 vAt; varying vec2 vTile;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vLit = aLit; vLm = uv1; vTile = uv; vec4 at = vec4( transformed, 1.0 );
        #ifdef USE_INSTANCING
          at = instanceMatrix * at;
        #endif
        vAt = at.xyz;`)
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        uniform sampler2D uLit, uDark, uWear; uniform vec4 uShade[ ${balls} ]; uniform vec2 uGain;
        varying vec2 vLit; varying vec2 vLm; varying vec3 vAt; varying vec2 vTile;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        ${wear ? `vec3 wear = texture2D( uWear, vTile * 0.8 ).rgb;
        roughnessFactor = clamp( roughnessFactor + ( wear.r - 0.5 ) * 0.4, 0.08, 1.0 );
        diffuseColor.rgb *= 0.93 + 0.14 * wear.g;` : ''}`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
        vec3 lm = pow( texture2D( uLit, vLm ).rgb, vec3( 2.2 ) ) * ${light.litRange.toFixed(1)} * vLit.x * uGain.x + pow( texture2D( uDark, vLm ).rgb, vec3( 2.2 ) ) * ${light.darkRange.toFixed(1)} * vLit.y * uGain.y;
        vec3 wn = inverseTransformDirection( normal, viewMatrix );
        float open = 1.0;
        for ( int i = 0; i < ${balls}; i ++ ) {
          vec3 d = uShade[ i ].xyz - vAt; float r = uShade[ i ].w, l2 = dot( d, d );
          if ( r > 0.0 && l2 < 2.6 ) open *= 1.0 - clamp( dot( wn, d ) / sqrt( l2 ) * 0.6 + 0.4, 0.0, 1.0 ) * min( 1.0, r * r / l2 ) * 0.75;
        }
        lm *= open;
        irradiance += lm * PI;
        // Mirrored light cannot be brighter in a corner than what reaches the corner.
        radiance *= clamp( dot( lm, vec3( 0.33 ) ) * 2.2, 0.0, 1.0 ) * open;`)
  }
  m.customProgramCacheKey = () => `room-${wear}-${balls}`
  return m
}

export class Deck {
  readonly group = new THREE.Group()
  readonly mats: THREE.MeshStandardMaterial[] = []
  private meshes: THREE.InstancedMesh[] = []
  private lit: THREE.InstancedBufferAttribute
  private lamps: { mesh: THREE.InstancedMesh; kind: string }[] = []
  private status: THREE.InstancedMesh[] = []
  private doors: { mesh: THREE.InstancedMesh; k: number }[] = []
  private level: [number, number][] = []
  private angle = new Map<string, number>()

  constructor(kit: HeroKit, low: boolean, frost: THREE.Texture) {
    this.lit = new THREE.InstancedBufferAttribute(new Float32Array(BAYS * 2), 2)
    const light = { lit: kit.deckLit, dark: kit.deckDark, litRange: 6, darkRange: 3 }
    const mats = new Map<string, THREE.Material>()
    const mat = (n: string): THREE.Material => {
      let m = mats.get(n)
      if (m) return m
      if (n === 'lamp' || n === 'cold' || n === 'strip' || n === 'status') m = new THREE.MeshBasicMaterial({ color: 0xffffff })
      else if (n === 'glass') m = new THREE.MeshStandardMaterial({ color: 0xcfe4ee, map: frost, transparent: true, opacity: 0.9, roughness: 0.16, metalness: 0, depthWrite: false, side: THREE.DoubleSide })
      else { m = roomMaterial(n, kit.tiles, light, low ? 8 : SHADE_BALLS) }
      if (m instanceof THREE.MeshStandardMaterial) this.mats.push(m)
      mats.set(n, m)
      return m
    }
    for (const c of kit.deck.children) {
      const src = c as THREE.Mesh
      const [g, n] = src.name.split('|').length > 1 ? src.name.split('|') : src.name.split(/_(?=[a-z]+$)/)
      const geo = src.geometry.clone()
      geo.setAttribute('aLit', this.lit)
      const im = new THREE.InstancedMesh(geo, mat(n), BAYS)
      im.name = `${g}|${n}`
      const c0 = new THREE.Color(0, 0, 0)
      for (let i = 0; i < BAYS; i++) { im.setMatrixAt(i, new THREE.Matrix4().makeTranslation(0, 0, Z0 - i * BAY)); if (im.material instanceof THREE.MeshBasicMaterial) im.setColorAt(i, c0) }
      im.frustumCulled = false
      im.receiveShadow = !low && n !== 'glass'
      im.castShadow = !low && (g.startsWith('door') || g === 'bay') && !['lamp', 'cold', 'strip', 'status', 'glass'].includes(n)
      if (g === 'small' && low) im.count = 5
      if (n === 'lamp' || n === 'cold' || n === 'strip') this.lamps.push({ mesh: im, kind: n })
      if (n === 'status') this.status.push(im)
      if (/^(door|glass)\d/.test(g)) this.doors.push({ mesh: im, k: +g.slice(-1) })
      if (n === 'glass') im.renderOrder = 3
      this.meshes.push(im)
      this.group.add(im)
    }
    for (let i = 0; i < BAYS; i++) this.light(i, 0, 1)
    this.bulkhead(kit)
  }

  /** The aisle ends at a pressure door. */
  private bulkhead(kit: HeroKit): void {
    const paint = (r: number, g: number, b: number, rough: number) => { const m = new THREE.MeshStandardMaterial({ roughness: rough, normalMap: kit.tiles.paint }); m.color.setRGB(r, g, b); return m }
    const wall = paint(0.3, 0.31, 0.32, 0.5), dark = paint(0.04, 0.043, 0.048, 0.5), door = paint(0.42, 0.13, 0.035, 0.5)
    const b = new Builder()
    b.box(4.4, 2.8, 0.1, 0, 1.4, -0.1, wall).box(1.5, 2.3, 0.1, 0, 1.15, -0.02, dark).box(1.16, 2.05, 0.1, 0, 1.06, 0.03, door).box(0.34, 0.34, 0.04, 0, 1.55, 0.09, dark).box(0.9, 0.05, 0.05, 0, 0.95, 0.1, dark)
    for (const [z, turn] of [[Z0 - (BAYS - 0.5) * BAY, 0], [Z0 + BAY * 0.5, Math.PI]]) { const g = b.build(false); g.position.z = z; g.rotation.y = turn; this.group.add(g) }
  }

  /** Pod `i`: two on each side per bay, left (−x) first. Where it stands, and the turn that faces the aisle. */
  static pod(i: number): { bay: number; k: number; x: number; z: number; side: -1 | 1 } {
    const bay = Math.floor(i / 4), k = i % 4, side = k < 2 ? -1 : 1
    return { bay, k, x: side * PX, z: Z0 - bay * BAY - (k % 2 ? 0.61 : -0.61), side }
  }
  static readonly floor = (x: number) => (Math.abs(x) > 1.27 ? 0.222 : 0)

  /** Ceiling lights and pod glow of a bay, 0 to 1. */
  light(bay: number, lit: number, dark: number): void {
    const now = this.level[bay]
    if (now && now[0] === lit && now[1] === dark) return
    this.level[bay] = [lit, dark]
    this.lit.setXY(bay, lit, dark)
    this.lit.needsUpdate = true
    const c = new THREE.Color()
    for (const l of this.lamps) {
      if (l.kind === 'lamp') c.setRGB(1, 0.985, 0.95).multiplyScalar(0.012 + 1.5 * lit)
      else if (l.kind === 'cold') c.setRGB(0.5, 0.8, 1).multiplyScalar(0.25 + 1.5 * dark)
      else c.setRGB(0.4, 0.7, 1).multiplyScalar(0.05 + 0.75 * dark)
      l.mesh.setColorAt(bay, c)
      l.mesh.instanceColor!.needsUpdate = true
    }
    c.setRGB(0.15, 0.6, 1).multiplyScalar(0.6 + 0.8 * dark)
    for (const s of this.status) { s.setColorAt(bay, c); s.instanceColor!.needsUpdate = true }
  }
  levelAt(bay: number): [number, number] { return this.level[bay] }

  /** Swing pod `i`'s door, radians. */
  door(i: number, angle: number): void {
    const p = Deck.pod(i), key = String(i)
    if (this.angle.get(key) === angle) return
    this.angle.set(key, angle)
    const z = Z0 - p.bay * BAY
    // The hinge stile is at the pod's own left: toward +z on the left wall, −z on the right.
    const hinge = v3(p.side * (PX - 0.44), 0, p.z - z + (p.side < 0 ? 0.475 : -0.475))
    const m = new THREE.Matrix4().makeTranslation(0, 0, z).multiply(new THREE.Matrix4().makeTranslation(hinge.x, 0, hinge.z)).multiply(new THREE.Matrix4().makeRotationY(-angle)).multiply(new THREE.Matrix4().makeTranslation(-hinge.x, 0, -hinge.z))
    for (const d of this.doors) if (d.k === p.k) { d.mesh.setMatrixAt(p.bay, m); d.mesh.instanceMatrix.needsUpdate = true }
  }
}
