import * as THREE from 'three'

/**
 * Night at the outposts.
 *
 * - The planet casts its shadow: every lit material loses the sun on the night
 *   side (and in eclipse in orbit), so buildings no longer catch sunlight that
 *   comes up through the ground.
 * - Floodlight masts stand round each outpost: tall poles with lamp heads that
 *   glow after dark. The scene's pool of point lights is hung on the masts of
 *   the outpost nearest the camera, so the ground under it lights up in
 *   overlapping pools that fade out past the edge of the base.
 */

let shadowInstalled = false
/** What is left of the light from all round on the night side. */
const NIGHT_SKY = '0.10'

/**
 * Sharper logarithmic depth near the camera. Three's log depth stores
 * log2(1 + w), which for our units (one unit = one planet radius) leaves only
 * about 2 m of depth resolution at ground level: flat foundations and roads
 * flickered against the terrain under them. Measuring w in millimetre-sized
 * steps (×1e6, a unit is ~3,400 km) makes it relative everywhere: a few mm at
 * a kilometre, still the full range out to the far plane.
 */
export function installDepthPrecision(far: number): void {
  const K = 1e6
  THREE.ShaderChunk.logdepthbuf_vertex = THREE.ShaderChunk.logdepthbuf_vertex.replace(
    'vFragDepth = 1.0 + gl_Position.w;', `vFragDepth = 1.0 + gl_Position.w * ${K.toExponential()};`)
  THREE.ShaderChunk.logdepthbuf_fragment = THREE.ShaderChunk.logdepthbuf_fragment.replace(
    'log2( vFragDepth ) * logDepthBufFC * 0.5', `log2( vFragDepth ) * ${(1 / Math.log2(far * K + 1)).toFixed(10)}`)
}

/**
 * Patch the built-in lighting once so the sun is blocked by the planet (a unit
 * sphere at the origin): a cylinder of shadow behind it, softened at the edge
 * so dusk comes on gradually. Works in view space, so it needs no new uniforms.
 */
export function installPlanetShadow(): void {
  if (shadowInstalled) return
  shadowInstalled = true
  const key = 'getDirectionalLightInfo( directionalLight, directLight );'
  const chunk = THREE.ShaderChunk.lights_fragment_begin
  if (!chunk.includes(key)) return
  THREE.ShaderChunk.lights_fragment_begin = 'float planetLit = 1.0;\n' + chunk.replace(key, `${key}
		{
			// Planet shadow: the planet is the unit sphere at the world origin.
			vec3 pcV = ( viewMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ) ).xyz;
			vec3 rel = geometryPosition - pcV;
			float along = dot( rel, directLight.direction );
			float perp = length( rel - along * directLight.direction );
			float lit = along > 0.0 ? 1.0 : smoothstep( 0.9965, 1.0008, perp );
			directLight.color *= lit;
			planetLit = min( planetLit, lit );
		}`)
  // The models' reflected surroundings (surfaces.ts) go dark with the sun.
  THREE.ShaderChunk.lights_fragment_maps += `
#if defined( USE_ENVMAP ) && defined( STANDARD ) && defined( ENVMAP_TYPE_CUBE_UV )
	#if defined( RE_IndirectDiffuse )
		iblIrradiance *= mix( ${NIGHT_SKY}, 1.0, planetLit );
	#endif
	#if defined( RE_IndirectSpecular )
		radiance *= mix( ${NIGHT_SKY}, 1.0, planetLit );
	#endif
#endif`
}

const poleMat = new THREE.MeshStandardMaterial({ color: 0x8a8f96, metalness: 0.6, roughness: 0.5 })
const headMat = new THREE.MeshStandardMaterial({ color: 0x2c3036, metalness: 0.5, roughness: 0.5 })
/** The lamp faces: dark glass by day, lit (via emissive) at night. */
const lensMat = new THREE.MeshStandardMaterial({ color: 0x404040, emissive: 0xffe2b0, emissiveIntensity: 0, roughness: 0.2 })

/** Mast height in building units (1 ≈ 60 m): about 30 m. */
export const MAST_H = 0.5

/** A floodlight mast: lattice-grey pole, a bar of lamps on top, and a soft glow at night. */
export function buildMast(glowTex: THREE.Texture): THREE.Group {
  const g = new THREE.Group()
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.012, MAST_H, 6), poleMat)
  pole.position.y = MAST_H / 2
  g.add(pole)
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.014, 0.02), headMat)
  bar.position.y = MAST_H
  g.add(bar)
  for (const x of [-0.024, 0, 0.024]) {
    const lens = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.012, 0.006), lensMat)
    lens.position.set(x, MAST_H - 0.004, 0.012)
    lens.rotation.x = 0.6
    g.add(lens)
  }
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffe6c0, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }))
  glow.scale.setScalar(0.16)
  glow.position.y = MAST_H
  glow.userData.glow = true
  g.add(glow)
  return g
}

/** Night level from how high the sun stands (dot of local up and sun direction): 0 by day, 1 once it is dark. */
export function nightLevel(sunUp: number): number {
  return Math.min(1, Math.max(0, (0.1 - sunUp) / 0.15))
}

/** Lens glow follows the darkest base on screen (shared material); masts' own glow sprites are per base. */
export function setLensGlow(night: number): void {
  lensMat.emissiveIntensity = 2.2 * night
}

/**
 * Where an outpost's masts stand (base frame, building units), for a layout
 * that has reached `ring` rings of buildings: the four outer corners, between
 * the buildings, plus one in the middle by the core.
 */
export function mastSpots(ring: number): [number, number][] {
  const sp = 1.25
  const r = (ring + 0.5) * sp
  const spots: [number, number][] = [[sp / 2, sp / 2]]
  if (ring >= 1) spots.push([r, r], [-r, r], [r, -r], [-r, -r])
  else spots.push([-sp / 2, -sp / 2])
  return spots
}
