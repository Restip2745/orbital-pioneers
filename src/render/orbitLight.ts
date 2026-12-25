import * as THREE from 'three'
import { Skin } from './prologue/daylight'

/**
 * Light on the things in orbit (the ark, satellites, the shipyard), as in the opening story:
 * hard sunlight with real shadows of one part on another, and in the shade only what the lit
 * planet below sends back. High quality only; on low they keep the game's shared materials.
 *
 * The planet's light is worked out in the shader rather than from a prefiltered picture: the
 * craft circle the planet in seconds at high time speed, and a new picture every frame costs too much.
 */

/** Everything in orbit is lit by one planet and one sun; what differs is where the craft is. */
interface PlanetLight {
  /** World direction from the planet's centre to the craft, and its distance in planet radii. */
  uCraftUp: { value: THREE.Vector3 }
  uCraftR: { value: number }
  uSunW: { value: THREE.Vector3 }
  /** Radiance of the planet's ground under a high sun. */
  uGround: { value: THREE.Color }
  uSky: { value: THREE.Color }
  /** From view space to the sun's shadow map (see syncShadow). */
  uShadowFromView: { value: THREE.Matrix4 }
  uShadowSlack: { value: number }
}

/** Direct sun on a craft against the sun on the ground, where air and the map's look hold it down (the opening's ratio). */
const SUN_GAIN = 1.35
/** Light from no one direction: starlight in the planet's shadow; in the sun, what a craft's own lit parts throw on each other. */
const SKY_NIGHT = new THREE.Color(0.022, 0.026, 0.033)
const SKY_DAY = new THREE.Color(0.075, 0.075, 0.08)

function planetLit(m: THREE.MeshStandardMaterial, u: PlanetLight): void {
  m.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, u)
    // three.js takes the shadow lookup through world space, where one step of a float is about
    // 40 cm at a planet's radius: far too coarse on a satellite. Go straight from view space.
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform mat4 uShadowFromView;\nuniform float uShadowSlack;')
      .replace('#include <shadowmap_vertex>', `#include <shadowmap_vertex>
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
	vDirectionalShadowCoord[ 0 ] = uShadowFromView * vec4( mvPosition.xyz + normalize( transformedNormal ) * uShadowSlack, 1.0 );
#endif`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform vec3 uCraftUp; uniform float uCraftR; uniform vec3 uSunW; uniform vec3 uGround; uniform vec3 uSky;
/** Light from the planet's ground along d; \`blur\` softens its edge and its day-night line. */
vec3 groundShine( vec3 d, float blur ) {
	float b = uCraftR * dot( uCraftUp, d );
	float disc = max( 0.0, b * b - uCraftR * uCraftR + 1.0 );
	vec3 at = normalize( uCraftUp * uCraftR + d * max( 0.0, - b - sqrt( disc ) ) );
	return uGround * saturate( ( dot( at, uSunW ) + blur * 0.35 ) / ( 1.0 + blur * 0.35 ) );
}`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
	reflectedLight.directDiffuse *= ${SUN_GAIN.toFixed(2)};
	reflectedLight.directSpecular *= ${SUN_GAIN.toFixed(2)};
	{
		vec3 nW = inverseTransformDirection( geometryNormal, viewMatrix );
		vec3 rW = inverseTransformDirection( reflect( - geometryViewDir, geometryNormal ), viewMatrix );
		// The planet's disc: how much of the sky it fills, and where its edge is.
		float s2 = 1.0 / ( uCraftR * uCraftR );
		float edge = sqrt( max( 0.0, 1.0 - s2 ) );
		float c = - dot( nW, uCraftUp );
		float seen = s2 * mix( max( c, 0.0 ), 0.5 + 0.5 * c, s2 );
		iblIrradiance += PI * ( groundShine( normalize( nW * 0.6 - uCraftUp ), 1.0 ) * seen + uSky );
		float w = 0.02 + material.roughness * 0.7;
		float hit = smoothstep( edge - w, edge + w, - dot( rW, uCraftUp ) );
		radiance += groundShine( rW, material.roughness ) * hit + uSky * 2.8; // foil and bare metal live by what they mirror
	}`)
  }
}

/** One craft's own look: its materials, lamps that know the sun, and the planet's light where it is. */
export class OrbitLook {
  readonly u: PlanetLight = {
    uCraftUp: { value: new THREE.Vector3(0, 1, 0) }, uCraftR: { value: 1.1 }, uSunW: { value: new THREE.Vector3(1, 0, 0) },
    uGround: { value: new THREE.Color(0) }, uSky: { value: new THREE.Color(0) }, uShadowFromView: { value: new THREE.Matrix4() }, uShadowSlack: { value: 0 },
  }
  private skin = new Skin(m => planetLit(m, this.u))
  private worn = false
  /** Reach of the craft from its own origin, in its own units. */
  private reach = 1

  constructor(private craft: THREE.Object3D) {}

  /** Dress the craft, or give it back its shared materials. Call again with `true` after parts were added. */
  wear(on: boolean): void {
    if (!on && !this.worn) return
    this.worn = on
    if (!on) { this.skin.undress(this.craft); return }
    this.skin.dress(this.craft)
    this.reach = reachOf(this.craft)
  }

  get on(): boolean { return this.worn }
  /** Radius of a ball round the craft's origin that holds all of it, in world units. */
  get radius(): number { return this.reach * this.craft.scale.x }

  update(sun: THREE.Vector3, ground: THREE.Color): void {
    if (!this.worn) return
    const p = this.craft.position
    this.u.uCraftR.value = Math.max(1.0001, p.length())
    this.u.uCraftUp.value.copy(p).normalize()
    this.u.uSunW.value.copy(sun)
    this.u.uGround.value.copy(ground)
    const lit = sunlit(p, sun)
    this.u.uSky.value.copy(SKY_NIGHT).lerp(SKY_DAY, lit)
    this.skin.set(1, lit)
  }

  /** After the camera and the sun's shadow box are final for this frame. */
  syncShadow(light: THREE.DirectionalLight, camera: THREE.Camera, slack: number): void {
    if (!this.worn) return
    this.u.uShadowFromView.value.multiplyMatrices(light.shadow.matrix, camera.matrixWorld)
    this.u.uShadowSlack.value = slack
  }
}

/** How much of the sun reaches a point in orbit (planet = unit ball): 0 in its shadow. Same edge as nightLights.ts. */
export function sunlit(p: THREE.Vector3, sun: THREE.Vector3): number {
  const along = p.dot(sun)
  if (along > 0) return 1
  return THREE.MathUtils.smoothstep(Math.sqrt(Math.max(0, p.lengthSq() - along * along)), 0.9965, 1.0008)
}

/** Average colour of a planet's map (linear), for the light it sends back. */
export function meanColor(map: THREE.CanvasTexture): THREE.Color {
  const c = document.createElement('canvas')
  c.width = 32
  c.height = 16
  const ctx = c.getContext('2d', { willReadFrequently: true })
  if (!ctx) return new THREE.Color(0.2, 0.2, 0.2)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(map.image as HTMLCanvasElement, 0, 0, 32, 16)
  const d = ctx.getImageData(0, 0, 32, 16).data
  const sum = new THREE.Color(0, 0, 0), one = new THREE.Color()
  let all = 0
  for (let y = 0; y < 16; y++) {
    // Rows near the poles stand for less ground.
    const w = Math.sin(((y + 0.5) / 16) * Math.PI)
    for (let x = 0; x < 32; x++) {
      const i = (y * 32 + x) * 4
      sum.add(one.setRGB(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255, THREE.SRGBColorSpace).multiplyScalar(w))
      all += w
    }
  }
  sum.multiplyScalar(1 / all)
  // Haze and scattered light take some of the colour out of it on the way up.
  const grey = 0.2126 * sum.r + 0.7152 * sum.g + 0.0722 * sum.b
  return sum.lerp(one.setRGB(grey, grey, grey), 0.3)
}

/** Aim the sun's shadow box at a craft of radius `r`. Returns the slack along normals that keeps lit faces clean. */
export function aimAtCraft(light: THREE.DirectionalLight, sun: THREE.Vector3, at: THREE.Vector3, r: number): number {
  const c = light.shadow.camera
  light.target.position.copy(at)
  light.position.copy(at).addScaledVector(sun, r * 2)
  light.target.updateMatrixWorld()
  light.updateMatrixWorld()
  Object.assign(c, { left: -r, right: r, top: r, bottom: -r, near: 0, far: r * 4 })
  c.updateProjectionMatrix()
  const texel = (r * 2) / light.shadow.mapSize.x
  light.shadow.normalBias = 0
  light.shadow.bias = -texel / (r * 4)
  light.shadow.updateMatrices(light)
  return texel * 1.3
}

/** Farthest any part reaches from the object's origin, in the object's own units. */
function reachOf(o: THREE.Object3D): number {
  o.updateMatrixWorld(true)
  const inv = o.matrixWorld.clone().invert(), m = new THREE.Matrix4()
  let r = 0
  o.traverse(c => {
    const g = (c as THREE.Mesh).isMesh && c.castShadow ? (c as THREE.Mesh).geometry : null
    if (!g) return
    if (!g.boundingBox) g.computeBoundingBox()
    m.multiplyMatrices(inv, c.matrixWorld)
    const b = g.boundingBox!, v = new THREE.Vector3()
    for (let i = 0; i < 8; i++) r = Math.max(r, v.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).applyMatrix4(m).length())
  })
  return r || 1
}
