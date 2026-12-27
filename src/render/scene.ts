import { assessSite, topSites, type SiteAssessment } from '../sim/advisor'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import type { Game } from '../sim/game'
import { FIND_INFO, surveyOrder } from '../sim/recon'
import { yardProgress } from '../sim/shipyard'
import { MODULE_MAP } from '../data/modules'
import { Terrain, TILE_COLS, TILE_DEG, TILE_ROWS } from '../sim/terrain'
import { circularSpeed, inertialToFixed, orbitPosition, orbitPositionAtU, planetRotation, subSatellitePoint, sunFixed, type Orbit } from '../sim/orbit'
import { DEG, dirFromLatLon, latLonFromDir, type Vec3 } from '../sim/geo'
import type { BaseState, BuildingState, Mission } from '../sim/state'
import { annexName } from '../sim/hinterland'
import { ARK_ENTRY_ENGINE_SHARE } from '../sim/landing'
import {
  OVERLAY_H, OVERLAY_W, buildAtmosphere, buildOverlay, buildPlanetGeometry, buildPlanetTextures,
  CAP_PX, MeshGround, type PlanetTextures, atmosphereIntensity, heightAt, sampleHeights, surfaceRadius,
} from './planetMesh'
import { SeaDisc, SeaWaves } from './sea'
import { SEA_DECK, landerFloats, seaLegs } from './seaPlatform'
import { ConstructionSite, buildLinks, buildPiles, setRoadGround, siteLinks, type SiteSlot } from './baseSite'
import { LandingDust } from './landingDust'
import { MeteorFall } from './meteorFall'
import { ArkDescent, CINE, type DescentInfo } from './arkDescent'
import { ARRIVAL, HOME_VIEW, arrivalLag, arrivalPose, type ArrivalPose } from './arrival'
import { Plume } from './prologue/common'
import { buildLandedArk } from './arkLanded'
import { buildBuilding, buildFlame, buildLander, buildProbe, buildReconVehicle, buildSatellite, buildShip, buildModules, setRefineryBoxes, setWorldStyle, setYardMiner, setYardProgress } from './models'
import { engineBurning } from './burn'
import { buildNebula, buildSkyDome, buildStars, buildSun } from './sky'
import { MAX_SITE_HOLES, addSurfaceDetail, setAnchor, type SurfaceUniforms } from './surface'
import { buildGroundTextures } from './groundTextures'
import { GroundRocks } from './groundRocks'
import { HaulTraffic } from './haulTraffic'
import { SitePatch, type Pad, type RoadBed } from './sitePatch'
import { loadModels } from './assets'
import { setSurfaceDetail } from './surfaces'
import { FieldTeam, FIGURE_HEIGHT_M } from './fieldTeam'
import { OrbitLook, aimAtCraft, meanColor } from './orbitLight'
import { MAST_H, buildMast, installDepthPrecision, installPlanetShadow, mastSpots, nightLevel, setLensGlow } from './nightLights'
import { icon } from '../ui/icons'
import { mapLook, onTheme } from '../ui/theme'
import { heatColor } from '../ui/heat'
import { along, convoyPos } from '../sim/network'
import { roverPos } from '../sim/roadRecon'
import { MOOR_KM, driftPath } from '../sim/ocean'
import { seaHs } from '../sim/waves'
import { surfaceTemp, tempSpan, weatherAt, type Weather } from '../sim/weather'
import { CloudShell, DustDevils, Lightning, Precipitation, airLook, clearAir, easeAir, weatherStep, type Site } from './weatherView'

export type MapMode = 'terrain' | 'site' | 'ice' | 'metal' | 'temperature' | 'survey' | 'shell' | 'carbon' | 'flow' | 'sun' | 'wind' | 'weather' | 'light' | 'depth' | 'current'
export type Focus = { kind: 'planet' } | { kind: 'ship' } | { kind: 'tile'; col: number; row: number; height?: number }
  /** A unit: 'sat:<facility>', 'm:<mission id>', 'c:<convoy id>' or 'b:<base id>'. */
  | { kind: 'unit'; key: string }

/** Where each kind of satellite flies (planet radii are added in orbitPosition). */
const SAT_ORBITS: Record<string, { altKm: number; incDeg: number; raanDeg: number; u0: number; color: string }> = {
  relay: { altKm: 2600, incDeg: 2, raanDeg: 0, u0: 0, color: '#9fe3ff' },
  weathersat: { altKm: 6500, incDeg: 8, raanDeg: 120, u0: 2, color: '#c6b6ff' },
  telescope: { altKm: 5200, incDeg: 60, raanDeg: 180, u0: 3, color: '#a8f0d8' },
  refinery: { altKm: 11000, incDeg: 14, raanDeg: 300, u0: 5, color: '#ffb48a' },
  powersat: { altKm: 1400, incDeg: 35, raanDeg: 240, u0: 4, color: '#ffd36b' },
  mirror: { altKm: 4200, incDeg: 85, raanDeg: 60, u0: 1, color: '#ffe9a8' },
}
const SAT_KM = 0.03
/** Something in orbit at least this many px across casts shadows on itself. */
const CRAFT_SHADOW_PX = 60
/** The planet's light on craft in orbit, against what its bare ground would send back (clouds and haze add to it). */
const GROUND_SHINE = 2.6

/**
 * Sun direction in the inertial frame, this frame. Fixed on a world that
 * turns; on a tidally locked world it goes round with the planet (one orbit
 * of the star per turn), so it stays put over the ground.
 */
const SUN_DIR = new THREE.Vector3(1, 0, 0)
const Y_AXIS = new THREE.Vector3(0, 1, 0)
/**
 * True sizes, km per model unit. Everything is drawn at real scale (the world
 * unit is one planet radius); when a unit is too small to see, a screen-space
 * icon marks it instead.
 */
const CAMERA_FOV = 45
const SHIP_KM = 0.36 // ship model ≈ 1.1 units → ≈ 400 m
const BUILDING_KM = 0.06 // one module ≈ 60 m
/** Seawater thrown into the air. */
const SPRAY = 0xdfeaf0
const NO_PLUME = new THREE.Vector2()
/** Radius of the real-relief ground round each site, metres: out to the horizon (less where regions are narrow). */
const SITE_PATCH_M = 30000
/** A site's ground is built once the camera is this close, km, a few milliseconds a frame. */
const PATCH_FROM_KM = 2500
/** Level ground kept round a recon lander, metres: the team walks on the planet's bare face. */
const RECON_FLAT_M = 420
/** Loose rocks are drawn within this distance, km. */
const ROCKS_FROM_KM = 5
/** Recon rovers: length as drawn, and km per metre of the model (2.4 times life size, like the trucks). */
const ROVER_KM = 0.02
const ROVER_M = 0.0024
const LANDER_KM = 0.021 // lander ≈ 25 m tall
/** How far out a lander's floats lie at sea, metres. */
const LANDER_FLOAT_R = 9
/** What a floodlight mast stands on at sea. */
const mastPile = new THREE.CylinderGeometry(0.014, 0.02, SEA_DECK + 0.3, 8)
const mastPileMat = new THREE.MeshStandardMaterial({ color: 0x8d9297, metalness: 0.5, roughness: 0.6 })
const PROBE_KM = 0.003
/** How far from a building's middle its builders stand, metres (buildings are about 60 m across, rovers circle just outside). */
const SITE_RING_M = 42
/** Steepest a landed craft leans with the ground, radians. */
const MAX_LANDER_TILT = 0.2
/** A craft higher than this over the ground is in the sky: ground weather is no longer drawn around it. */
const FLIGHT_KM = 3
/** Below this on-screen size (px) a unit is marked by its icon. */
const ICON_BELOW_PX = 14
/**
 * Close to the ground the map's aids (icons, orbit and route lines, region
 * outlines) fade out so only the place itself is left. Looking at a unit, they
 * are gone once it is big enough on screen to need no icon, and full again at
 * twice that distance; over open ground, by height (km): gone, full.
 */
const AIDS_FADE_KM: [number, number] = [6, 12]

interface BaseVisual {
  group: THREE.Group
  /** The landed ark's base: the hull stands in the middle, so the first ring of slots stays clear. */
  ark?: boolean
  /** The region it was set up in, `col,row` (outposts move on ocean worlds). */
  at?: string
  buildings: Map<number, { obj: THREE.Group; site?: ConstructionSite; def: string; x: number; z: number; y: number; cls: number; piles?: THREE.Group }>
  links?: THREE.Group
  /** The site's ground as real relief, graded under the buildings and roads (none out on a methane sea). */
  patch?: SitePatch
  /** Index of the hole the planet mesh cuts for the patch. */
  hole?: number
  /** Loose rocks round the buildings, once the camera has been near. */
  rocks?: GroundRocks
  linksKey?: string
  beacon: THREE.Sprite
  label: THREE.Sprite
  /** Floodlight masts round the base, rebuilt when the layout grows a ring. */
  masts?: THREE.Group
  mastRing?: number
}

/** Point lights the scene keeps for the outpost nearest the camera after dark (one per mast). */
const BASE_LIGHTS = 5

interface MissionVisual {
  obj: THREE.Group
  flame: THREE.Mesh
  marker: THREE.Sprite
  sizeKm: number
  /** Recon: the team out on the ground, and the terrain face it stands on. */
  team?: FieldTeam
  /** Inflated floats, on open water. */
  floats?: THREE.Group
  ground?: { point: THREE.Vector3; normal: THREE.Vector3 }
  /** Night lamps on the lander (recon on the surface). */
  lamps?: THREE.Group
  /** Dust the engine raises near the ground, and the tile it is anchored on. */
  dust?: LandingDust
  dustTile?: string
  /** Last phase and ground strength seen, to catch touchdown and lift-off. */
  dustPhase?: string
  dustStrength?: number
}

/**
 * Three.js view of the game. Reads Game state every frame; never mutates it.
 * The camera handling follows the argus-situational-awareness globe: orbit
 * controls with distance-sensitive rotation, a floor above the surface, and
 * smooth re-focusing on a clicked target.
 */
export class SceneView {
  readonly renderer: THREE.WebGLRenderer
  readonly scene = new THREE.Scene()
  readonly camera: THREE.PerspectiveCamera
  readonly controls: OrbitControls
  private planetGroup = new THREE.Group()
  private planetMesh!: THREE.Mesh
  private overlay!: { mesh: THREE.Mesh; canvas: HTMLCanvasElement; texture: THREE.CanvasTexture }
  private atmo!: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>
  private dust!: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>
  private heights!: Float32Array
  private sunLight = new THREE.DirectionalLight(0xfff4e6, 2.6)
  private sunSprite!: THREE.Group
  private ambient = new THREE.AmbientLight(0x404858, 0.35)
  /**
   * Work lights for a recon team after dark: a floodlight mast on the lander and
   * one hung over the team. Always in the scene (dark by day) so turning them on
   * never recompiles the materials; they go to the nearest team at night.
   */
  /** Low-altitude sky and the terrain shader's haze, driven from the camera's height each frame. */
  private sky = buildSkyDome()
  private stars = buildStars()
  private surface?: SurfaceUniforms
  private siteFlood = new THREE.PointLight(0xffe0b8, 0, 0, 0)
  private teamFlood = new THREE.PointLight(0xfff0dc, 0, 0, 0)
  private nearestNightTeam: { dist: number; v: MissionVisual; night: number } | null = null
  /** Floodlights on the masts of the darkest outpost near the camera; always in the scene so nothing recompiles. */
  private baseLights = Array.from({ length: BASE_LIGHTS }, () => new THREE.PointLight(0xffe4c4, 0, 0, 0))
  private ship!: ReturnType<typeof buildShip>
  private shipMarker!: THREE.Sprite
  private orbitLine!: THREE.LineLoop
  private trackLine!: THREE.Line
  private beam!: THREE.Mesh
  private bases = new Map<number, BaseVisual>()
  /** Holes the planet mesh cuts where base-site patches lie (centre xyz, radius w; planet frame). */
  private holes = { value: Array.from({ length: MAX_SITE_HOLES }, () => new THREE.Vector4(0, 0, 0, 0)) }
  /** The planet's map, for the ground materials; one material per site (they differ in origin). */
  private groundMaps?: PlanetTextures
  private meshGround!: MeshGround
  /** Ground round recon landers, by region, where there is no base. */
  private reconSites = new Map<number, BaseVisual>()
  /** Hinterland regions: their own small cluster of facilities, a marker and the haul road. */
  private annexVis = new Map<number, BaseVisual & { road?: THREE.Line; roadKey: string }>()
  /** Trucks on the haul roads. */
  private traffic?: HaulTraffic
  private missions = new Map<number, MissionVisual>()
  private strandedMarks = new Map<number, { sprite: THREE.Sprite; key: string }>()
  private routeLines = new Map<number, { line: THREE.Line; key: string }>()
  private convoyMarks = new Map<number, { sprite: THREE.Sprite; key: string }>()
  private findMarks = new Map<string, THREE.Sprite>()
  /** Best-landing-site badges (landing-site layer only), keyed by "col,row" and rank. */
  private rankMarks = new Map<string, THREE.Sprite>()
  /** The ark's own light in orbit; satellites carry theirs. */
  private shipLook!: OrbitLook
  /** Colour of the planet's ground on average: what it sends back to things in orbit. */
  private groundColor = new THREE.Color(0.2, 0.2, 0.2)
  private groundShine = new THREE.Color()
  private craftSlack = 0
  private shipMods: { key: string; group: THREE.Group } | null = null
  private sats = new Map<string, { group: THREE.Group; marker: THREE.Sprite; line: THREE.Line; orbit: Orbit; look: OrbitLook }>()
  /** Last frame's pose of the followed unit (orbital frame), for the follow camera. */
  private lastUnitQuat: THREE.Quaternion | null = null
  private focusPoint: THREE.Vector3 | null = null
  private selection = new THREE.Group()
  private outlines = new Map<string, THREE.Line>()
  private nearGrid: { key: string; obj: THREE.LineSegments } | null = null
  /** Best landing sites from the advisor, refreshed with the overlay. */
  recommended: SiteAssessment[] = []
  private mapMode: MapMode = 'terrain'
  private overlayDirty = true
  private lastOverlay = 0
  private lastTrack = -1
  /** Game clock at the last frame, for the ground crews' game-time step. */
  private lastT?: number
  private orbitKey = ''
  private focus: Focus = { kind: 'planet' }
  private shadowParked = false
  /**
   * Oblique ground camera (outposts, landers, recon teams, convoys): heading
   * from local north, pitch above the horizon and distance, all in the unit's
   * own frame so the view holds still while the planet turns. `goal` is where
   * the player's drag and zoom are taking it; `cur` eases towards it.
   */
  private obl = { cur: { heading: 0, pitch: OBL_PITCH, dist: 0 }, goal: { heading: 0, pitch: OBL_PITCH, dist: 0 } }
  private focusBlend = 1
  private lastFocusPoint = new THREE.Vector3()
  private lastRot = 0
  private flyFrom: { pos: THREE.Vector3; target: THREE.Vector3 } | null = null
  selected: { col: number; row: number } | null = null
  onPick: (tile: { col: number; row: number } | null, button: 'click' | 'dbl') => void = () => {}
  onPickShip: () => void = () => {}
  onPickUnit: (key: string) => void = () => {}
  /** The mouse rests over a region (null: off the planet, over a unit, or dragging). */
  onHover: (tile: { col: number; row: number } | null, x: number, y: number) => void = () => {}
  /** Sound cues from the ark landing scene. */
  onCue: (id: 'launch' | 'arkLanding' | 'arkSplash' | 'thunder') => void = () => {}
  /** Everyday weather (weatherView.ts): clouds from orbit, and the air, sky and rain where the camera is low. */
  private clouds!: CloudShell
  private precip!: Precipitation
  private devils = new DustDevils()
  private lightning = new Lightning()
  private air = clearAir()
  /** Weather clock: visible motion this frame, and in all, in seconds. */
  private wxDt = 0
  private wxClock = 0
  /** How fast wind turbines turn at the outpost being drawn (1 = an average wind). */
  private rotorPace = 1
  private skyDrift = new THREE.Vector2()
  /** Full daylight and skylight on this world, before weather dims them. */
  private light = { sun: 2.6, sky: 0.35, skyColor: new THREE.Color(0x404858) }
  /** Haze over buildings and machines, matched to the ground's own (surface.ts). */
  private fog = new THREE.FogExp2(0xffffff, 0)
  /** The ark landing scene while it plays (see playArkLanding). */
  private cine: {
    d: ArkDescent
    t: number
    baseId: number
    info: DescentInfo
    shipFlame: THREE.Mesh
    cues: Set<string>
    done: () => void
    /** Radius of the drawn ground where the camera stands (planet frame). */
    camGround: number
  } | null = null

  /** The end of the opening story while it plays (see playArrival). */
  private arrival: { t: number; pose: ArrivalPose; plume: Plume; cued: boolean; pulled: boolean; onPull: () => void; done: () => void } | null = null

  /** 'low' is the phone/battery mode: lower resolution, no MSAA, 30 fps (see main loop). */
  quality: Quality

  constructor(private canvas: HTMLCanvasElement, private game: Game, quality: Quality = 'high') {
    this.quality = quality
    setSurfaceDetail(quality !== 'low')
    setWorldStyle(game.planet.style)
    setRoadGround(game.terrain.lunar)
    SUN_DIR.set(...sunFixed(game.planet)).normalize()
    installPlanetShadow()
    installDepthPrecision(5000)
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: quality === 'high', logarithmicDepthBuffer: true, powerPreference: quality === 'low' ? 'low-power' : 'high-performance' })
    // Construction sites reveal their structure up to the build height with a clipping plane.
    this.renderer.localClippingEnabled = true
    this.renderer.setPixelRatio(pixelRatioFor(quality))
    // Sun shadows near the ground (buildings, masts, landers and people on the terrain).
    // The shadow box follows what the camera looks at; see syncShadows.
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    this.sunLight.castShadow = true
    this.sunLight.shadow.mapSize.setScalar(quality === 'high' ? 2048 : 1024)
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.05
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.camera = new THREE.PerspectiveCamera(CAMERA_FOV, 1, 1e-6, 5000)
    this.camera.position.set(...HOME_VIEW)
    this.controls = new OrbitControls(this.camera, canvas)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.08
    this.controls.enablePan = false
    this.controls.zoomSpeed = 1.1
    this.controls.minDistance = 1.15
    this.controls.maxDistance = 30
    this.controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE }
    // Touch: one finger turns the view, two fingers pinch to zoom (and twist).
    this.controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_ROTATE }
    this.scene.add(this.planetGroup)
    this.scene.fog = this.fog
    this.scene.add(this.ambient)
    this.sunLight.position.copy(SUN_DIR).multiplyScalar(50)
    this.scene.add(this.sunLight, this.sunLight.target)
    this.scene.add(this.siteFlood, this.teamFlood, ...this.baseLights)
    this.scene.add(this.sky.mesh)
    this.scene.add(this.stars)
    this.scene.add(buildNebula())
    const star = game.planet.palette.sunColor
    this.sunSprite = buildSun(SUN_DIR, star ? { color: star, size: 2.6 } : undefined)
    this.scene.add(this.sunSprite)
    if (star) this.sunLight.color.setRGB(...star)
    this.installPicking()
    this.installObliqueInput()
  }

  /** Heavy setup: terrain sampling and textures. */
  async init(onProgress?: (f: number, text: string) => void, sliceMs = 60): Promise<void> {
    const g = this.game
    onProgress?.(0, '測繪地形高度場…')
    this.heights = await sampleHeights(g.terrain, f => onProgress?.(f * 0.7, '測繪地形高度場…'), undefined, undefined, sliceMs)
    onProgress?.(0.75, '生成地表材質…')
    await Promise.all([loadModels(), tick()])
    const geo = buildPlanetGeometry(this.heights, g.planet.radiusKm)
    const { color, bump, sea, caps } = await buildPlanetTextures(g.terrain, this.heights, undefined, undefined, sliceMs, CAP_PX)
    onProgress?.(0.92, '組裝場景…')
    await tick()
    const planetMat = new THREE.MeshStandardMaterial({
      map: color, bumpMap: bump, bumpScale: 2.2, roughness: 0.95, metalness: 0,
    })
    this.surface = addSurfaceDetail(planetMat, g.planet, buildGroundTextures(this.renderer, g.planet, this.quality === 'high' ? 1024 : 512), sea, { holes: this.holes, caps })
    setAnchor(this.surface, new THREE.Vector3(1, 0, 0), g.planet)
    this.meshGround = new MeshGround(geo)
    this.groundMaps = { color, bump, sea, caps }
    this.groundColor = meanColor(color)
    this.sky.uniforms.uColor.value.setRGB(...g.planet.palette.atmosphere)
    this.planetMesh = new THREE.Mesh(geo, planetMat)
    this.planetMesh.receiveShadow = true
    this.planetGroup.add(this.planetMesh)
    this.overlay = buildOverlay(geo)
    this.planetGroup.add(this.overlay.mesh)
    this.planetGroup.add(this.selection)
    this.dust = buildDustLayer(1 + 22 / g.planet.radiusKm)
    // Ice plumes: bright frost crystals instead of ochre dust.
    if (g.terrain.iceShell) {
      this.dust.material.uniforms.uColA.value.setRGB(0.62, 0.72, 0.82)
      this.dust.material.uniforms.uColB.value.setRGB(0.92, 0.96, 1.0)
    }
    // Methane rain clouds: pale grey-beige towers against the orange haze.
    if (g.terrain.methaneSea) {
      this.dust.material.uniforms.uColA.value.setRGB(0.55, 0.5, 0.44)
      this.dust.material.uniforms.uColB.value.setRGB(0.88, 0.84, 0.76)
    }
    // Any other world's own storm clouds (thunderheads on a wet world).
    const sc = g.planet.palette.storm
    if (sc) {
      this.dust.material.uniforms.uColA.value.setRGB(...sc[0])
      this.dust.material.uniforms.uColB.value.setRGB(...sc[1])
    }
    // Under a thick haze the daylight is dim and amber, with a strong orange skylight.
    if (g.planet.hazy) {
      this.sunLight.color.setRGB(1, 0.8, 0.58)
      this.sunLight.intensity = 2.1
      this.ambient.color.setRGB(0.55, 0.38, 0.22)
      this.ambient.intensity = 0.6
    }
    // Tidally locked: the night side never sees the star, but its ice sheets catch a little
    // light scattered round the limb (and the player has to be able to read them).
    if (g.terrain.tidal) {
      this.ambient.color.setRGB(0.4, 0.48, 0.66)
      this.ambient.intensity = 0.4
    }
    this.planetGroup.add(this.dust)
    this.light = { sun: this.sunLight.intensity, sky: this.ambient.intensity, skyColor: this.ambient.color.clone() }
    // The ground has its own haze in its shader.
    planetMat.fog = false
    this.clouds = new CloudShell(g, this.quality === 'low')
    this.planetGroup.add(this.clouds.mesh)
    this.precip = new Precipitation(this.quality === 'low' ? 1100 : 3200)
    this.scene.add(this.precip.mesh, this.devils.points)
    this.lightning.onStrike = () => this.onCue('thunder')
    this.atmo = buildAtmosphere(g.planet.palette.atmosphere, g.state.climate.pressureKPa)
    // No air, no limb glow.
    this.atmo.visible = !g.planet.airless
    this.scene.add(this.atmo)

    this.ship = buildShip()
    this.shipLook = new OrbitLook(this.ship.group)
    this.syncShipModules()
    this.ship.group.scale.setScalar(this.km(SHIP_KM))
    this.scene.add(this.ship.group)
    this.shipMarker = makeMarker('ship', g.tier.ship.name, 'ship')
    this.scene.add(this.shipMarker)
    this.orbitLine = new THREE.LineLoop(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: mapLook().orbit, transparent: true, opacity: 0.45 }))
    this.scene.add(this.orbitLine)
    this.trackLine = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineDashedMaterial({ color: mapLook().ship, dashSize: 0.01, gapSize: 0.008, transparent: true, opacity: 0.55 }))
    this.planetGroup.add(this.trackLine)
    this.beam = new THREE.Mesh(
      new THREE.ConeGeometry(1, 1, 24, 1, true),
      new THREE.MeshBasicMaterial({ color: mapLook().orbit, transparent: true, opacity: 0.07, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }),
    )
    this.scene.add(this.beam)
    onProgress?.(1, '就緒')
  }

  /** Recolours the ark's orbit lines after the HUD's look changed (markers redraw themselves). */
  applyLook(): void {
    if (!this.orbitLine) return
    const look = mapLook()
    ;(this.orbitLine.material as THREE.LineBasicMaterial).color.set(look.orbit)
    ;(this.trackLine.material as THREE.LineDashedMaterial).color.set(look.ship)
    ;(this.beam.material as THREE.MeshBasicMaterial).color.set(look.orbit)
  }

  setQuality(q: Quality): void {
    this.quality = q
    setSurfaceDetail(q !== 'low')
    this.renderer.setPixelRatio(pixelRatioFor(q))
    this.shipLook?.wear(q === 'high')
    for (const v of this.sats.values()) v.look.wear(q === 'high')
  }

  resize(w: number, h: number): void {
    this.renderer.setSize(w, h, false)
    this.size = { w, h }
    this.camera.aspect = w / h
    // Portrait screens: widen the vertical field so the planet still fits across.
    const aspect = w / h
    this.camera.fov = aspect >= 1 ? 45 : Math.min(80, (2 * Math.atan(Math.tan((45 * Math.PI) / 360) / aspect) * 180) / Math.PI * 0.8)
    this.applyShift()
  }

  /**
   * Move the middle of the view by (dx, dy) px, so what the camera looks at
   * sits in the part of the screen a phone drawer leaves uncovered.
   */
  setViewShift(dx: number, dy: number): void {
    this.shift = { dx, dy }
    this.applyShift()
  }

  private size = { w: 0, h: 0 }
  private shift = { dx: 0, dy: 0 }

  private applyShift(): void {
    const { w, h } = this.size
    const { dx, dy } = this.shift
    if (w && h && (dx || dy)) this.camera.setViewOffset(w, h, dx, dy, w, h)
    else this.camera.clearViewOffset()
    this.camera.updateProjectionMatrix()
  }

  setMapMode(m: MapMode): void {
    this.mapMode = m
    this.overlayDirty = true
  }

  get currentMapMode(): MapMode {
    return this.mapMode
  }

  markOverlayDirty(): void {
    this.overlayDirty = true
  }

  setFocus(f: Focus): void {
    // Once the ark has landed it stands at its base: looking at "the ark" goes there.
    const landed = this.game.state.ship.landed
    if (f.kind === 'ship' && landed) f = { kind: 'unit', key: `b:${landed.baseId}` }
    this.focus = f
    this.focusBlend = 0
    if (f.kind === 'planet') {
      this.controls.minDistance = 1.15
    } else if (f.kind === 'ship') {
      this.controls.minDistance = this.km(0.8)
    } else if (f.kind === 'unit') {
      this.controls.minDistance = this.km(unitSizeKm(f.key) * 1.5)
      if (isOblique(f)) {
        const d = this.km(obliqueDistKm(f.key, this.baseSpanKm(f.key)))
        this.obl.goal = { heading: NaN, pitch: OBL_PITCH, dist: d }
        this.obl.cur = { ...this.obl.goal }
      }
    } else {
      // Orbit around the planet's centre, so the floor is the surface.
      // Distance is from the planet's centre; the ground clamp in updateCamera keeps it above the surface.
      this.controls.minDistance = 0.99
    }
  }

  /**
   * How close the camera is to what it looks at, km (for the ambient sound mix):
   * the distance to the focus point, or the height above the mean surface if that is less.
   * (Height alone misleads on high ground: an outpost on a 5 km plateau.)
   */
  get cameraAltKm(): number {
    const alt = Math.max(0, this.camera.position.length() - 1)
    // Close to a craft in flight is not close to the ground.
    const dist = this.targetInFlight ? Infinity : this.camera.position.distanceTo(this.controls.target)
    return Math.min(alt, dist) * this.game.planet.radiusKm
  }

  /** The camera follows a craft well above the ground (a lander or probe on its way), not a place on it. */
  private get targetInFlight(): boolean {
    const t = this.controls.target
    if (this.focus.kind !== 'unit' || !this.focus.key.startsWith('m:') || t.lengthSq() < 0.8) return false
    const { lat, lon } = latLonFromDir(t.x, t.y, t.z)
    const ground = surfaceRadius(heightAt(this.heights, lat, lon - this.planetGroup.rotation.y), this.game.planet.radiusKm)
    return (t.length() - ground) * this.game.planet.radiusKm > FLIGHT_KM
  }

  get currentFocus(): Focus {
    return this.focus
  }

  /** The camera looks at its unit from an angle (outposts and units on or near the ground). */
  get oblique(): boolean {
    return isOblique(this.focus)
  }

  /** Oblique view: swing between the angled view and looking straight down. */
  toggleTopDown(): void {
    if (!this.oblique) return
    this.obl.goal.pitch = this.obl.goal.pitch > 75 * DEG ? OBL_PITCH : OBL_MAX_PITCH
  }

  /** Looking (nearly) straight down in the oblique view. */
  get topDown(): boolean {
    return this.oblique && this.obl.goal.pitch > 75 * DEG
  }

  /** How far across an outpost's buildings spread (km), for framing it. */
  private baseSpanKm(key: string): number {
    if (!key.startsWith('b:')) return 0
    const v = this.bases.get(Number(key.slice(2)))
    const n = (v?.buildings.size ?? 4) + (v?.ark ? 8 : 0)
    const span = BUILDING_KM * 1.25 * (Math.ceil(Math.sqrt(n)) + 1)
    // The standing ark is 400 m tall: frame all of it.
    return v?.ark ? Math.max(0.45, span) : span
  }

  select(tile: { col: number; row: number } | null): void {
    this.selected = tile
    this.overlayDirty = true
  }

  // ── Frame ──────────────────────────────────────────────────────────────

  update(realDt: number): void {
    const g = this.game
    const s = g.state
    // Game seconds since the last frame: people and machines on the ground move on the game clock.
    const gameDt = this.lastT === undefined ? 0 : Math.max(0, s.t - this.lastT)
    this.lastT = s.t
    this.wxDt = weatherStep(realDt, gameDt)
    this.wxClock += this.wxDt
    const rot = planetRotation(g.planet, s.t) % (Math.PI * 2)
    this.planetGroup.rotation.y = rot
    // Tidally locked: the star turns with the ground (it hangs still over the same place).
    const star = g.terrain.starDir
    if (star) {
      SUN_DIR.set(...star).applyAxisAngle(Y_AXIS, rot)
      this.sunSprite.children[0].position.copy(SUN_DIR).multiplyScalar(800)
    }
    // Everything below reads world positions of things on the planet: use this frame's spin, not last frame's.
    this.planetGroup.updateMatrixWorld()
    this.carryCamera(rot)
    this.aids = this.aidStrength(rot)
    const bare = this.ridingAlong && !this.cine && !this.arrival && this.aids < 0.5
    if (bare !== this.bareOverlay) {
      this.bareOverlay = bare
      this.overlayDirty = true
    }

    // Ship.
    const shipT = s.t - (this.arrival ? arrivalLag(this.arrival.t) : 0)
    const p = orbitPosition(g.planet, s.orbit, shipT)
    const p2 = orbitPosition(g.planet, s.orbit, shipT + 20)
    const shipPos = new THREE.Vector3(...p)
    const ahead = new THREE.Vector3(...p2)
    this.ship.group.position.copy(shipPos)
    this.ship.group.up.copy(shipPos).normalize()
    this.ship.group.lookAt(ahead)
    this.ship.ring.rotation.z += realDt * 0.4
    this.syncShipModules()
    this.syncSatellites()
    const docked = Math.max(0, g.landersFree())
    this.ship.landers.forEach((l, i) => (l.visible = i < docked))
    this.shipMarker.position.copy(shipPos)
    const camDistShip = this.focusDist('ship') ?? this.camera.position.distanceTo(shipPos)
    this.shipMarker.visible = this.pixels(this.km(SHIP_KM * 1.1), camDistShip) < ICON_BELOW_PX * 2 && !this.occluded(shipPos)
    // Scan beam: a cone from the ship to the ground track.
    const alt = shipPos.length() - 1
    const half = Math.tan((g.tier.ship.scanSwathDeg / 2) * DEG * Math.max(0.5, Math.min(3, s.orbit.altKm / 400))) * 1
    this.beam.scale.set(half, alt, half)
    this.beam.position.copy(shipPos).multiplyScalar(1 - alt / 2 / shipPos.length())
    this.beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), shipPos.clone().normalize())

    // A landed ark is a base on the ground: nothing of it left in orbit.
    const up = !s.ship.landed
    this.ship.group.visible = up && !this.tooSmall(SHIP_KM * 1.1, camDistShip)
    this.orbitLine.visible = up
    this.beam.visible = up
    this.trackLine.visible = up
    if (!up) this.shipMarker.visible = false
    if (this.cine) this.cineShip(shipPos)
    if (this.arrival) this.stepArrival(shipPos, realDt)

    // Orbit line (inertial) when the orbit changes.
    const key = `${s.orbit.altKm.toFixed(2)}:${s.orbit.inc.toFixed(4)}:${s.orbit.raan.toFixed(4)}`
    if (key !== this.orbitKey) {
      this.orbitKey = key
      const pts: THREE.Vector3[] = []
      for (let i = 0; i < 256; i++) pts.push(new THREE.Vector3(...orbitPositionAtU(g.planet, s.orbit, (i / 256) * Math.PI * 2)))
      this.orbitLine.geometry.dispose()
      this.orbitLine.geometry = new THREE.BufferGeometry().setFromPoints(pts)
      this.lastTrack = -1
    }

    // Ground track for the next 1.5 orbits (planet-fixed frame).
    if (Math.abs(s.t - this.lastTrack) > g.orbitPeriod / 60 || this.lastTrack < 0) {
      this.lastTrack = s.t
      const pts: THREE.Vector3[] = []
      const T = g.orbitPeriod
      for (let i = 0; i <= 240; i++) {
        const t = s.t + (i / 240) * T * 1.5
        const { lat, lon } = subSatellitePoint(g.planet, s.orbit, t)
        const r = surfaceRadius(heightAt(this.heights, lat, lon), g.planet.radiusKm) + 0.004
        pts.push(new THREE.Vector3(...dirFromLatLon(lat, lon)).multiplyScalar(r))
      }
      this.trackLine.geometry.dispose()
      this.trackLine.geometry = new THREE.BufferGeometry().setFromPoints(pts)
      this.trackLine.computeLineDistances()
    }

    // Atmosphere responds to sun and terraforming.
    const sunLocal = SUN_DIR.clone()
    this.atmo.material.uniforms.uSunDir.value.copy(sunLocal)
    this.atmo.material.uniforms.uIntensity.value = atmosphereIntensity(s.climate.pressureKPa)

    // Dust storms as the colony last saw them, carried forward along their drift.
    const du = this.dust.material.uniforms
    const list = (s.stormObs ?? []).slice(0, 8)
    list.forEach((o, i) => {
      const p = g.predictStorm(o, s.t)
      const d = dirFromLatLon(p.lat, p.lon)
      const age = (s.t - o.t) / g.solSeconds
      // Old sightings fade: the map shows where it probably is, not where it surely is.
      ;(du.uStorms.value as THREE.Vector4[])[i].set(d[0], d[1], d[2], p.radius)
      ;(du.uConf.value as number[])[i] = Math.max(0.35, 1 - age * 0.15)
    })
    du.uCount.value = list.length
    du.uTime.value = performance.now() / 1000
    du.uSun.value.copy(SUN_DIR)
    du.uMapDim.value = this.bareOverlay || this.mapMode === 'terrain' ? 1 : 0.45
    this.dust.visible = list.length > 0

    this.syncBases(realDt)
    this.syncAnnexes()
    this.syncReconSites()
    this.syncPatches()
    this.syncSea(rot)
    this.syncBreakers(realDt)
    this.syncFalls(realDt)
    this.syncTraffic(realDt, rot)
    this.syncMissions(s.missions, gameDt, realDt)
    if (this.cine) this.stepCine(realDt)
    this.syncStranded()
    this.syncNetwork()
    this.syncFinds()
    this.syncRanks()
    this.syncOutlines()
    // Map lines (region outlines) would cut across the sky in the landing scene.
    this.selection.visible = !this.cine && !this.arrival
    this.fadeAids()
    this.stackPins()

    const now = performance.now()
    if (this.overlayDirty || now - this.lastOverlay > 700) {
      if (now - this.lastOverlay > 700) this.hourly = Math.abs(s.t - this.lastOverlayT) < 0.25 * g.solSeconds
      this.lastOverlayT = s.t
      this.drawOverlay()
      this.lastOverlay = now
      this.overlayDirty = false
    }

    this.updateCamera(shipPos, rot, realDt)
    // Measure the ground from a point near what is in view; far enough moves only, so nothing shifts while looking.
    if (this.surface) {
      const near = this.controls.target.lengthSq() > 0.8 && this.controls.target.lengthSq() < 1.2 ? this.controls.target : this.camera.position
      const p = this.planetGroup.worldToLocal(near.clone()).normalize()
      if (p.distanceTo(this.surface.uAnchor.value) > this.km(300)) setAnchor(this.surface, p, g.planet)
    }
    this.syncShadows()
    this.teamVisibility()
    this.updateAir(realDt)
    // Fade the map overlay when close to the ground so the terrain reads.
    const camAlt = this.camera.position.length() - 1
    // Right down at a site it goes altogether: it floats above the ground, and its fog drew dark streaks in the sky.
    // Beside something in orbit it stays, drawn without its lines and colours: its fog is what hides land not scanned yet.
    const overlayAids = this.ridingAlong && !this.cine && !this.arrival ? 1 : this.aids
    ;(this.overlay.mesh.material as THREE.MeshBasicMaterial).opacity = Math.min(1, Math.max(0.3, (camAlt - 0.03) / 0.25)) * overlayAids
    this.overlay.mesh.visible = overlayAids > 0
    if (!this.oblique && !this.cine && !this.arrival) this.controls.update()
    // Unit views: "up" is away from the planet, so the horizon doesn't roll as the unit goes round.
    if (this.arrival) {
      this.camera.up.copy(this.arrival.pose.up)
      this.camera.lookAt(this.controls.target)
    } else if (this.focusPoint) {
      this.camera.up.copy(this.focusPoint).normalize()
      this.camera.lookAt(this.controls.target)
    } else if (this.camera.up.y !== 1) {
      this.camera.up.set(0, 1, 0)
      this.camera.lookAt(this.controls.target)
    }
    this.lightCraft()
    this.renderer.render(this.scene, this.camera)
  }

  /** How much of the map's aids shows: 1 from afar, 0 close to the ground. */
  private aids = 1
  /** Close to the ark or a satellite: the map overlay is only the fog over unscanned land. */
  private bareOverlay = false

  /**
   * Turn the camera with the planet before anything is measured from it, when
   * the view is fixed to the ground. Measured from last frame's camera, a site
   * is off by the ground's travel in one frame (tens of km at high speed), which
   * made icons blink in and out in close views.
   */
  private carryCamera(rot: number): void {
    if (this.cine || this.focusBlend < 1 || !(this.oblique || this.focus.kind === 'tile')) return
    const d = rot - this.lastRot
    this.camera.position.applyAxisAngle(Y_AXIS, d)
    this.controls.target.applyAxisAngle(Y_AXIS, d)
    this.lastRot = rot
  }

  /** Distance to the ark or satellite the camera rides along with (it moves on before the camera does each frame); null if not followed. */
  private focusDist(key: string): number | null {
    const f = this.focus
    if (this.cine || this.focusBlend < 1 || (f.kind === 'unit' ? f.key : f.kind) !== key) return null
    return this.camera.position.distanceTo(this.controls.target)
  }

  /** The camera rides along with the ark or something else in orbit. */
  private get ridingAlong(): boolean {
    return this.focus.kind === 'ship' || (this.focus.kind === 'unit' && !this.oblique)
  }

  private aidStrength(rot: number): number {
    if (this.arrival) return this.arrival.pose.aids
    if (this.cine) return this.cine.t < CINE.cut ? 1 : 0
    const f = this.focus
    const c = this.camera.position
    const R = this.game.planet.radiusKm
    if (f.kind === 'unit' && this.oblique) {
      const [sizeKm, px] = f.key.startsWith('b:') ? [this.baseSpanKm(f.key), ICON_BELOW_PX * 4] : [LANDER_KM * 1.2, ICON_BELOW_PX]
      const size = this.pixels(this.km(sizeKm), c.distanceTo(this.controls.target))
      return 1 - THREE.MathUtils.smoothstep(size / px, 0.5, 1)
    }
    if (this.ridingAlong) {
      // The ark, a satellite or the shipyard: the same sizes at which their own icons go.
      const sizeKm = f.kind === 'ship' ? SHIP_KM * 1.1 : SAT_KM * 3
      const size = this.pixels(this.km(sizeKm), c.distanceTo(this.controls.target))
      return 1 - THREE.MathUtils.smoothstep(size / (ICON_BELOW_PX * 2), 0.5, 1)
    }
    if (f.kind !== 'tile') return 1
    const { lat, lon } = latLonFromDir(c.x, c.y, c.z)
    const ground = surfaceRadius(heightAt(this.heights, lat, lon - rot), R)
    return THREE.MathUtils.smoothstep((c.length() - ground) * R, ...AIDS_FADE_KM)
  }

  /** Fade every map aid by the camera's closeness; runs after the syncs have decided what would show. */
  private fadeAids(): void {
    const k = this.aids
    const fade = (o: THREE.Object3D | undefined, opacity: number, show = o?.visible ?? false) => {
      if (!o) return
      o.visible = show && k > 0
      ;((o as THREE.Mesh).material as THREE.Material).opacity = opacity * k
    }
    fade(this.shipMarker, 1)
    fade(this.orbitLine, 0.45)
    fade(this.trackLine, 0.55)
    fade(this.beam, 0.07)
    for (const [id, v] of this.sats) {
      fade(v.marker, 1)
      fade(v.line, 0.18, id !== 'shipyard')
    }
    for (const v of this.bases.values()) {
      fade(v.label, 1)
      fade(v.beacon, v.beacon.material.opacity)
    }
    for (const v of this.annexVis.values()) {
      fade(v.label, 1)
      fade(v.beacon, 1)
      fade(v.road, 0.8, true)
    }
    for (const v of this.missions.values()) fade(v.marker, 1)
    for (const v of this.strandedMarks.values()) fade(v.sprite, 1)
    for (const v of this.routeLines.values()) fade(v.line, 0.95, true)
    // A convoy has no model, only its icon: keep the one being followed.
    const followed = this.focus.kind === 'unit' ? this.focus.key : ''
    for (const [id, v] of this.convoyMarks) if (followed !== `c:${id}`) fade(v.sprite, 1)
      else v.sprite.material.opacity = 1
    for (const sp of this.findMarks.values()) fade(sp, 1)
    for (const sp of this.rankMarks.values()) fade(sp, 1)
    for (const line of this.outlines.values()) fade(line, 0.9, true)
    fade(this.nearGrid?.obj, 1, true)
  }

  /**
   * A small JPEG of the current view for the save list. Rendered and read in the
   * same task, so it works without preserveDrawingBuffer. Empty if the canvas can't be read.
   */
  snapshot(w = 192, h = 108): string {
    try {
      this.renderer.render(this.scene, this.camera)
      const src = this.renderer.domElement
      const c = document.createElement('canvas')
      c.width = w
      c.height = h
      const ctx = c.getContext('2d')
      if (!ctx || !src.width || !src.height) return ''
      // Cover: crop the source to the thumbnail's aspect.
      const scale = Math.max(w / src.width, h / src.height)
      const sw = w / scale, sh = h / scale
      ctx.drawImage(src, (src.width - sw) / 2, (src.height - sh) / 2, sw, sh, 0, 0, w, h)
      return c.toDataURL('image/jpeg', 0.7)
    } catch {
      return ''
    }
  }

  /** Where a followed unit is (world), how it is turned if it flies in orbit, and how big it is. */
  private focusPose(f: Focus, shipPos: THREE.Vector3): { point: THREE.Vector3; quat: THREE.Quaternion | null; planetFrame: boolean; sizeKm: number } | null {
    if (f.kind === 'ship') return { point: shipPos.clone(), quat: this.ship.group.quaternion, planetFrame: false, sizeKm: SHIP_KM }
    if (f.kind !== 'unit') return null
    const [k, id] = f.key.split(':')
    if (k === 'sat') {
      const v = this.sats.get(id)
      return v ? { point: v.group.position.clone(), quat: v.group.quaternion, planetFrame: false, sizeKm: unitSizeKm(f.key) } : null
    }
    if (k === 'm') {
      const v = this.missions.get(Number(id))
      return v ? { point: this.planetGroup.localToWorld(v.obj.position.clone()), quat: null, planetFrame: true, sizeKm: LANDER_KM * 3 } : null
    }
    if (k === 'c') {
      const v = this.convoyMarks.get(Number(id))
      return v ? { point: this.planetGroup.localToWorld(v.sprite.position.clone()), quat: null, planetFrame: true, sizeKm: 0.08 } : null
    }
    if (k === 'b') {
      const b = this.game.state.bases.find(x => x.id === Number(id))
      if (!b) return null
      // Aim a little above the ground, at the middle of the buildings (higher up the standing ark).
      const p = this.tileWorld(b.col, b.row)
      return { point: p.add(p.clone().normalize().multiplyScalar(this.km((b.ark ? 0.12 : 0.02) + this.deckUp * BUILDING_KM))), quat: null, planetFrame: true, sizeKm: this.baseSpanKm(f.key) }
    }
    return null
  }

  /**
   * Where the oblique camera sits for a unit at `point`: `heading` from local
   * north, `pitch` above the local horizon, `dist` away.
   */
  private obliqueEye(point: THREE.Vector3, o: { heading: number; pitch: number; dist: number }): THREE.Vector3 {
    const { up, north, east } = localFrame(point)
    const flat = north.multiplyScalar(-Math.cos(o.heading)).add(east.multiplyScalar(-Math.sin(o.heading)))
    return point.clone().add(flat.multiplyScalar(Math.cos(o.pitch) * o.dist).add(up.multiplyScalar(Math.sin(o.pitch) * o.dist)))
  }

  /** The heading that looks at `point` from where `eye` is now (so a new view swings round the least). */
  private headingFrom(point: THREE.Vector3, eye: THREE.Vector3): number {
    const { up, north, east } = localFrame(point)
    const d = eye.clone().sub(point)
    d.addScaledVector(up, -d.dot(up))
    if (d.lengthSq() < 1e-18) return 0
    return Math.atan2(-d.dot(east), -d.dot(north))
  }

  private updateCamera(shipPos: THREE.Vector3, rot: number, realDt: number): void {
    if (this.cine) { this.cineCamera(shipPos, rot); return }
    if (this.arrival) { this.arrivalCamera(rot); return }
    let f = this.focus
    const controls = this.controls
    let pose = this.focusPose(f, shipPos)
    // The unit is gone (landed and packed up, convoy arrived): back to the ark.
    if (f.kind === 'unit' && !pose) {
      this.setFocus({ kind: 'ship' })
      f = this.focus
      pose = this.focusPose(f, shipPos)
    }
    let point: THREE.Vector3
    if (pose) point = pose.point
    else if (f.kind === 'tile') point = this.tileWorld(f.col, f.row)
    else point = new THREE.Vector3()
    this.focusPoint = pose ? point.clone() : null

    if (this.focusBlend < 1) {
      // Fly to a framing of the new focus.
      if (this.focusBlend === 0) {
        this.flyFrom = { pos: this.camera.position.clone(), target: controls.target.clone() }
      }
      this.focusBlend = Math.min(1, this.focusBlend + realDt / 1.4)
      const k = easeInOut(this.focusBlend)
      const up = point.clone().normalize()
      let want: THREE.Vector3
      if (f.kind === 'tile') {
        // Straight above the site: eye, site and planet centre on one line.
        want = up.clone().multiplyScalar(point.length() + (f.height ?? 0.18))
      } else if (pose && isOblique(f)) {
        // Angled view of the site, swinging round from where the camera comes from.
        if (Number.isNaN(this.obl.goal.heading)) {
          this.obl.goal.heading = this.headingFrom(point, from0(this.flyFrom, this.camera.position))
          this.obl.cur.heading = this.obl.goal.heading
        }
        want = this.obliqueEye(point, this.obl.cur)
      } else if (pose) {
        // Behind and a little above, in the unit's own frame.
        const back = pose.quat ? new THREE.Vector3(0, 0, -1).applyQuaternion(pose.quat) : new THREE.Vector3(0, 1, 0).cross(up).normalize()
        const dist = this.km(pose.sizeKm * 3.3)
        // High satellites: look down past them so the planet fills the background.
        const high = f.kind === 'unit' && f.key.startsWith('sat:')
        want = point.clone().add(up.multiplyScalar(dist * (high ? 1.3 : 0.42))).add(back.multiplyScalar(dist * (high ? 0.5 : 1)))
      } else {
        const dir = this.camera.position.clone().normalize()
        want = dir.multiplyScalar(3.4)
      }
      const from = this.flyFrom!
      // Route via a point above the planet so the path never cuts through it.
      const mid = from.pos.clone().lerp(want, 0.5)
      const lift = Math.max(mid.length(), Math.max(from.pos.length(), want.length()) * 0.6 + 0.4)
      mid.setLength(lift)
      const a = from.pos.clone().lerp(mid, k), b = mid.clone().lerp(want, k)
      this.camera.position.copy(a.lerp(b, k))
      controls.target.copy(from.target.clone().lerp(f.kind === 'tile' ? new THREE.Vector3() : point, k))
      if (this.focusBlend >= 1) this.lastFocusPoint.copy(point)
    } else {
      // Follow the focus as it moves; rotate with the planet when on the ground.
      if (f.kind === 'tile') {
        // The view turns with the planet; rotation stays about its centre.
        const dRot = rot - this.lastRot
        controls.target.set(0, 0, 0)
        this.camera.position.applyAxisAngle(new THREE.Vector3(0, 1, 0), dRot)
      } else if (pose && isOblique(f)) {
        // Ease towards where the player dragged and zoomed, in the site's own frame.
        const c = this.obl.cur, gl = this.obl.goal
        const k = 1 - Math.exp(-realDt * 10)
        let dh = gl.heading - c.heading
        dh = Math.atan2(Math.sin(dh), Math.cos(dh))
        c.heading += dh * k
        c.pitch += (gl.pitch - c.pitch) * k
        c.dist *= Math.pow(gl.dist / c.dist, k)
        controls.target.copy(point)
        this.camera.position.copy(this.obliqueEye(point, c))
      } else if (pose) {
        // Ride along in the unit's frame: its orbital frame in space (the view turns
        // with it, so it holds still and the planet stays below at any time speed),
        // the turning planet for anything on or over the ground.
        const offset = this.camera.position.clone().sub(controls.target)
        if (pose.quat && this.lastUnitQuat) offset.applyQuaternion(pose.quat.clone().multiply(this.lastUnitQuat.clone().invert()))
        else if (pose.planetFrame) offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), rot - this.lastRot)
        controls.target.copy(point)
        this.camera.position.copy(point).add(offset)
      } else {
        const delta = point.clone().sub(this.lastFocusPoint)
        controls.target.add(delta)
        this.camera.position.add(delta)
      }
      this.lastFocusPoint.copy(point)
    }
    this.lastRot = rot
    this.lastUnitQuat = pose?.quat ? pose.quat.clone() : null

    // Never let the camera sink below the local surface.
    const camR = this.camera.position.length()
    const ground = this.groundUnder(this.camera.position)
    const minR = f.kind === 'planet' ? 1.12 : ground + this.km(isOblique(f) ? 0.012 : 0.15)
    if (camR < minR) this.camera.position.setLength(minR)
    const d = this.camera.position.distanceTo(controls.target)
    if (f.kind === 'ship' || f.kind === 'unit') {
      controls.rotateSpeed = 0.6
      controls.zoomSpeed = 0.8
    } else {
      // Rotation and zoom follow the height above ground, so you can come down
      // from orbit to a few hundred metres and still steer finely.
      const alt = Math.max(this.km(0.05), this.camera.position.length() - ground)
      controls.rotateSpeed = Math.min(1, Math.max(0.00005, alt / 2.5))
      const step = 1 - Math.min(0.5, (0.16 * alt) / d) // each wheel notch: ~16 % of the altitude
      controls.zoomSpeed = Math.log(step) / Math.log(0.95)
    }
    controls.enabled = this.focusBlend >= 1 && !isOblique(f)
  }

  /** Is a world point hidden behind the planet from the camera? */
  private occluded(p: THREE.Vector3): boolean {
    const c = this.camera.position
    const d = p.clone().sub(c)
    const len = d.length()
    d.divideScalar(len)
    const tc = -c.dot(d)
    if (tc < 0 || tc > len) return false
    const closest = c.clone().add(d.multiplyScalar(tc))
    // Hidden if the line of sight dips below the surface. Low-lying sites sit
    // under radius 0.995 themselves, so measure against the point's own radius.
    return closest.length() < Math.min(0.995, p.length() - this.km(1))
  }

  tileWorld(col: number, row: number): THREE.Vector3 {
    return this.planetGroup.localToWorld(this.tileSurface(col, row))
  }

  /** World units for a length in km (one unit = one planet radius). */
  km(v: number): number {
    return v / this.game.planet.radiusKm
  }

  /** On-screen size in px of something `size` units across at `dist`. */
  private pixels(size: number, dist: number): number {
    const h = this.canvas.clientHeight || 800
    return (size / Math.max(1e-9, dist)) * (h / (2 * Math.tan((this.camera.fov * DEG) / 2)))
  }

  /** Too small on screen to leave a mark: its icon stands in, and drawing the model would be wasted. */
  private tooSmall(sizeKm: number, dist: number): boolean {
    return this.pixels(this.km(sizeKm), dist) < 0.8
  }

  /** Show or skip a site's models. Its ground stays: it fills a hole cut in the planet. */
  private showSite(v: BaseVisual, on: boolean): void {
    for (const o of v.group.children) if (o !== v.rocks?.group) o.visible = on
  }

  private surfacePoint(dir: Vec3): THREE.Vector3 {
    const { lat, lon } = latLonFromDir(...dir)
    const r = surfaceRadius(heightAt(this.heights, lat, lon), this.game.planet.radiusKm)
    return new THREE.Vector3(...dir).normalize().multiplyScalar(r)
  }

  // ── Ark landing scene ─────────────────────────────────────────────────

  /** The landed ark as a base building (ship units → building units). */
  private landedArk(): THREE.Group {
    const s = this.game.state
    const g = new THREE.Group()
    const ark = buildLandedArk(s.ship.modules ?? [], id => MODULE_MAP.get(id)?.slots ?? 1, !!s.ship.landed?.hard, this.deckUp > 0)
    ark.scale.setScalar(SHIP_KM / BUILDING_KM)
    g.add(ark)
    return g
  }

  /**
   * Play the ark coming down onto the site it has just landed on (the game has
   * already made it a base; this only shows how it got there). Real time,
   * about half a minute; the base appears when the ark stands on its legs.
   * `done` runs when it ends or is skipped.
   */
  playArkLanding(done: () => void): boolean {
    const g = this.game
    const landed = g.state.ship.landed
    if (!landed || this.cine) return false
    const pal = g.planet.palette
    const pressure = g.planet.airless ? 0 : g.state.climate.pressureKPa
    const d = new ArkDescent({
      modules: g.state.ship.modules ?? [],
      slotsOf: id => MODULE_MAP.get(id)?.slots ?? 1,
      hard: !!landed.hard,
      pressureKPa: pressure,
      gravity: g.planet.gravity,
      sea: this.deckUp > 0,
      dustColor: this.deckUp ? new THREE.Color(SPRAY) : g.planet.style === 'iceShell' ? new THREE.Color(pal.low).lerp(new THREE.Color(pal.mid), 0.55) : new THREE.Color(pal.mid).lerp(new THREE.Color(pal.high), 0.6),
      smokeColor: new THREE.Color(pal.mid).lerp(new THREE.Color(0xd8d0c8), 0.6),
      glow: glowTexture(),
      vOrbit: Math.round(circularSpeed(g.planet, g.state.orbit.altKm)),
      dvEngine: Math.round(circularSpeed(g.planet, g.state.orbit.altKm) * (g.planet.arkEntryShare ?? ARK_ENTRY_ENGINE_SHARE)),
    })
    const { point, normal } = this.tileGround(landed.col, landed.row)
    d.group.position.copy(point).addScaledVector(normal, this.km(0.0005))
    d.group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal)
    d.group.scale.setScalar(this.km(0.001))
    this.planetGroup.add(d.group)
    // Deorbit burn: a plume from the orbit model's engine.
    const shipFlame = new THREE.Mesh(
      new THREE.ConeGeometry(0.06, 0.5, 16, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x8fb8ff, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
    )
    // Apex at the nozzle, opening aft (-Z).
    shipFlame.rotation.x = -Math.PI / 2
    shipFlame.position.z = -0.52 - 0.25
    shipFlame.visible = false
    this.ship.group.add(shipFlame)
    // The drawn terrain under the camera's stand (the height field alone can sit below the mesh's faces).
    d.group.updateMatrix()
    let camGround = 0
    for (const t of [CINE.start, d.time.end]) {
      const dir = d.camera(t).pos.applyMatrix4(d.group.matrix).normalize()
      this.surfaceRay.set(dir.clone().multiplyScalar(1.2), dir.clone().negate())
      const hit = this.surfaceRay.intersectObject(new THREE.Mesh(this.planetMesh.geometry, this.planetMesh.material))[0]
      camGround = Math.max(camGround, hit ? hit.point.length() : 0)
    }
    this.cine = { d, t: 0, baseId: landed.baseId, info: { caption: '', altM: NaN, speed: 0, fade: 0 }, shipFlame, cues: new Set(), done, camGround }
    return true
  }

  /**
   * End of the opening story: the capture burn beside the hull, then one pull-out to the view the
   * game starts in. Real time; the game clock stands still. `onPull` runs as the camera sets off,
   * `done` when it has arrived. The picture is drawn by update() as always.
   */
  playArrival(onPull: () => void, done: () => void): void {
    if (this.arrival) return
    const plume = new Plume(0.05, 0.2, 1.5, 0xe8f0ff, 0x6a86ff)
    plume.group.position.z = -0.53
    this.ship.group.add(plume.group)
    this.controls.enabled = false
    const pose = arrivalPose(0, new THREE.Vector3(1, 0, 0), new THREE.Quaternion(), 1)
    this.arrival = { t: 0, pose, plume, cued: false, pulled: false, onPull, done }
  }

  /** The arrival shot's clock and how black the picture is, or null. */
  get arrivalInfo(): { t: number; fade: number; pulling: boolean } | null {
    return this.arrival ? { t: this.arrival.t, fade: this.arrival.pose.fade, pulling: this.arrival.pulled } : null
  }

  skipArrival(): void {
    if (this.arrival) this.arrival.t = ARRIVAL.end
  }

  private stepArrival(shipPos: THREE.Vector3, realDt: number): void {
    const a = this.arrival!
    a.t = Math.min(ARRIVAL.end, a.t + Math.min(0.1, realDt))
    if (!a.cued && a.t >= ARRIVAL.burn && a.t < ARRIVAL.burnEnd) { a.cued = true; this.onCue('launch') }
    if (!a.pulled && a.t >= ARRIVAL.pull) { a.pulled = true; a.onPull() }
    a.pose = arrivalPose(a.t, shipPos, this.ship.group.quaternion, this.km(SHIP_KM))
    this.ship.group.visible = true
    this.ship.group.rotateY(a.pose.turn)
    a.plume.set(a.pose.burn, a.t)
  }

  private arrivalCamera(rot: number): void {
    const a = this.arrival!
    this.camera.position.copy(a.pose.pos)
    this.controls.target.copy(a.pose.target)
    this.focusPoint = null
    this.lastRot = rot
    this.lastUnitQuat = null
    if (a.t < ARRIVAL.end) return
    // Exactly the pose the game starts in: the player's controls take over from here.
    this.arrival = null
    this.ship.group.remove(a.plume.group)
    a.plume.dispose()
    this.controls.target.set(0, 0, 0)
    this.lastFocusPoint.set(0, 0, 0)
    this.controls.enabled = true
    a.done()
  }

  /** What the landing scene shows now (for the caption and readout), or null. */
  get cineInfo(): (DescentInfo & { t: number; end: number }) | null {
    return this.cine ? { ...this.cine.info, t: this.cine.t, end: this.cine.d.time.end } : null
  }

  /** Jump to the end of the landing scene. */
  skipCine(): void {
    if (this.cine) this.cine.t = this.cine.d.time.end
  }

  /** The orbit shot: the ark turns engine-first and burns, then leaves orbit. */
  private cineShip(shipPos: THREE.Vector3): void {
    const c = this.cine!
    const inOrbit = c.t < CINE.cut
    this.ship.group.visible = inOrbit
    this.shipMarker.visible = false
    this.beam.visible = false
    if (!inOrbit) { c.shipFlame.visible = false; return }
    const turn = THREE.MathUtils.smoothstep(c.t, 0, CINE.turnEnd)
    this.ship.group.rotateY(Math.PI * turn)
    const burn = c.t >= CINE.turnEnd && c.t < CINE.burnEnd
    c.shipFlame.visible = burn
    if (burn) c.shipFlame.scale.set(1, 0.85 + Math.random() * 0.3, 1)
    void shipPos
  }

  /** Advance the landing scene by a frame. */
  private stepCine(realDt: number): void {
    const c = this.cine!
    const dt = Math.min(0.1, realDt)
    c.t += dt
    if (c.t >= CINE.turnEnd && !c.cues.has('burn')) { c.cues.add('burn'); this.onCue('launch') }
    if (c.t >= CINE.touch - 4.9 && c.t < CINE.touch && !c.cues.has('touch')) { c.cues.add('touch'); this.onCue(this.deckUp ? 'arkSplash' : 'arkLanding') }
    const grp = c.d.group
    grp.updateMatrixWorld()
    const h = this.canvas.clientHeight || 800
    const pxPerMetre = this.km(0.001) * (h / (2 * Math.tan((this.camera.fov * DEG) / 2)))
    const up = this.planetGroup.localToWorld(grp.position.clone()).normalize()
    const light = THREE.MathUtils.clamp((up.dot(SUN_DIR) + 0.05) / 0.25, 0, 1)
    c.info = c.d.update(c.t, dt, pxPerMetre, light)
    // The engine lights up the ground at night.
    if (c.d.burning) {
      this.siteFlood.position.copy(grp.localToWorld(c.d.arkPos.add(new THREE.Vector3(0, -30, 0))))
      this.siteFlood.distance = this.km(1.6)
      this.siteFlood.intensity = 6 * Math.max(0.2, 1 - light)
    }
    if (c.t >= c.d.time.end) this.finishCine()
  }

  private finishCine(): void {
    const c = this.cine
    if (!c) return
    this.cine = null
    this.planetGroup.remove(c.d.group)
    c.d.dispose()
    this.ship.group.remove(c.shipFlame)
    c.shipFlame.geometry.dispose()
    ;(c.shipFlame.material as THREE.Material).dispose()
    this.siteFlood.intensity = 0
    this.camera.fov = CAMERA_FOV
    this.camera.updateProjectionMatrix()
    c.done()
  }

  /** Scene camera: riding with the ark in orbit, then standing on the ground watching it come down. */
  private cineCamera(shipPos: THREE.Vector3, rot: number): void {
    const c = this.cine!
    const controls = this.controls
    controls.enabled = false
    if (c.t < CINE.cut) {
      // Off the ark's side and a little above, drifting round as it turns.
      const q = this.ship.group.quaternion
      const dist = this.km(SHIP_KM * 3)
      const a = 0.9 + c.t * 0.08
      const off = new THREE.Vector3(Math.cos(a), 0.45, Math.sin(a) * 0.8).applyQuaternion(q).multiplyScalar(dist)
      this.camera.position.copy(shipPos).add(off)
      controls.target.copy(shipPos)
      this.focusPoint = shipPos.clone()
    } else {
      const { pos, look } = c.d.camera(c.t)
      const grp = c.d.group
      grp.updateMatrixWorld()
      const p = grp.localToWorld(pos)
      // Stay above the ground where the camera stands.
      const ground = Math.max(this.groundUnder(p), c.camGround) + this.km(0.04)
      if (p.length() < ground) p.setLength(ground)
      this.camera.position.copy(p)
      controls.target.copy(grp.localToWorld(look))
      this.focusPoint = this.planetGroup.localToWorld(grp.position.clone())
      // A tracking telephoto: the far-off ark is held at a readable size, widening as it comes close.
      const distM = p.distanceTo(grp.localToWorld(c.d.arkPos.add(new THREE.Vector3(0, 180, 0)))) / this.km(0.001)
      const fov = THREE.MathUtils.clamp(2 * Math.atan(1100 / Math.max(1, distM)) / DEG, 3, CAMERA_FOV)
      if (Math.abs(this.camera.fov - fov) > 0.01) { this.camera.fov = fov; this.camera.updateProjectionMatrix() }
    }
    this.lastRot = rot
    this.lastUnitQuat = null
  }

  // ── Bases ──────────────────────────────────────────────────────────────

  private syncBases(realDt: number): void {
    const g = this.game
    let lit: { v: BaseVisual; night: number; dist: number; span: number } | null = null
    for (const b of g.state.bases) {
      let v = this.bases.get(b.id)
      // On an ocean world an outpost can end up in another region: set it up again there.
      if (v && v.at !== `${b.col},${b.row}`) { this.dropBaseVisual(v); v = undefined }
      if (!v) v = this.createBaseVisual(b)
      g.layoutBase(b)
      this.rotorPace = weatherAt(g, b.col, b.row).turbine
      this.syncBuildingSet(v, [...b.buildings.filter(x => x.annex === undefined), ...this.spareDeck(b)])
      // Floodlight masts, and how dark it is there.
      let ring = v.ark ? 1 : 0
      for (const [uid, bv] of v.buildings) if (uid >= 0) ring = Math.max(ring, Math.round(Math.max(Math.abs(bv.x), Math.abs(bv.z)) / 1.25))
      if (v.mastRing !== ring) this.buildMasts(v, ring)
      const up = this.planetGroup.localToWorld(v.group.position.clone()).normalize()
      const night = nightLevel(up.dot(SUN_DIR))
      v.masts!.children.forEach(m => m.children.forEach(c => {
        if (c.userData.glow) ((c as THREE.Sprite).material as THREE.SpriteMaterial).opacity = 0.9 * night
      }))
      const d = this.camera.position.distanceTo(this.tileWorld(b.col, b.row))
      const spanKm = BUILDING_KM * 1.25 * (2 * ring + 2)
      // The ark coming down: its base appears once it stands there.
      if (this.cine?.baseId === b.id) {
        const show = this.cine.t >= this.cine.d.time.swap
        v.group.visible = show
        if (!show) { v.label.visible = v.beacon.visible = false; continue }
      } else v.group.visible = true
      if (night > 0.02 && d < this.km(60) && (!lit || d < lit.dist)) lit = { v, night, dist: d, span: spanKm }
      const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 300)
      const broken = b.buildings.some(x => x.broken)
      ;(v.beacon.material as THREE.SpriteMaterial).color.set(broken ? 0xff5050 : 0x66ffcc)
      v.beacon.material.opacity = 0.4 + 0.6 * pulse
      const camD = this.camera.position.distanceTo(this.tileWorld(b.col, b.row))
      const wpos = this.tileWorld(b.col, b.row)
      // The whole base is a few hundred metres across: icon + name until it is big enough to see.
      const span = this.km(BUILDING_KM * 1.25 * (Math.ceil(Math.sqrt(v.buildings.size)) + 1))
      const small = this.pixels(span, camD) < ICON_BELOW_PX * 4
      this.showSite(v, !this.tooSmall(Math.max(spanKm, 0.4), camD))
      const hidden = this.occluded(wpos.clone().multiplyScalar(1 + this.km(0.1)))
      v.label.visible = small && !hidden
      v.beacon.visible = small && !hidden
      void realDt
    }
    this.syncBaseLights(lit)
  }

  /** Masts round the outside of the layout (and one in the middle), standing on the base's ground. */
  private buildMasts(v: BaseVisual, ring: number): void {
    if (v.masts) v.group.remove(v.masts)
    const g = new THREE.Group()
    for (const [x, z] of mastSpots(ring)) {
      const m = buildMast(glowTexture())
      m.position.set(x, v.patch?.ground(x, z) ?? this.deckUp, z)
      if (this.deckUp) {
        // Over the sea each stands on a pile of its own.
        const pile = new THREE.Mesh(mastPile, mastPileMat)
        pile.position.y = -(SEA_DECK + 0.3) / 2
        m.add(pile)
      }
      // Lamps face the middle of the base.
      m.rotation.y = Math.atan2(-x, -z)
      castsShadow(m)
      g.add(m)
    }
    v.masts = g
    v.mastRing = ring
    v.group.add(g)
  }

  /** Hang the scene's floodlights on the masts of the outpost picked in syncBases (dark if none). */
  private syncBaseLights(lit: { v: BaseVisual; night: number; span: number } | null): void {
    setLensGlow(lit ? lit.night : 0)
    const masts = lit?.v.masts?.children ?? []
    lit?.v.group.updateMatrixWorld()
    this.baseLights.forEach((l, i) => {
      const m = masts[i]
      if (!lit || !m) { l.intensity = 0; return }
      l.position.copy(lit.v.group.localToWorld(new THREE.Vector3(m.position.x, m.position.y + MAST_H, m.position.z)))
      // Corner masts throw light across the base; the middle one covers the core.
      const reach = i === 0 ? Math.max(0.16, lit.span * 0.55) : Math.max(0.2, lit.span * 0.85)
      l.distance = this.km(reach)
      l.intensity = (i === 0 ? 1.25 : 1.0) * lit.night
    })
  }

  /** How far the decks of an ocean world stand over the mean sea, building units; 0 where there is ground. */
  private get deckUp(): number {
    return this.game.terrain.ocean ? SEA_DECK : 0
  }

  /** On an ocean world landers need a deck to come down on: a bare one beside the outpost until it has its own. */
  private spareDeck(b: BaseState): BuildingState[] {
    if (!this.deckUp || b.buildings.some(x => x.def === 'pad' && x.done && x.annex === undefined)) return []
    let ring = b.ark ? 2 : 0
    for (const x of b.buildings) if (x.annex === undefined) ring = Math.max(ring, Math.round(Math.abs(x.z ?? 0) / 1.25))
    return [{ uid: -1 - ring, def: 'seapad', done: true, progress: 1, x: 0, z: -(ring + 1) * 1.25 } as BuildingState]
  }

  /** Where landers come down at an outpost on the sea: its landing deck. */
  private seaPad(col: number, row: number): THREE.Vector3 | null {
    if (!this.deckUp) return null
    const b = this.game.state.bases.find(x => x.col === col && x.row === row), v = b && this.bases.get(b.id)
    if (!b || !v || v.at !== `${col},${row}`) return null
    const pad = [...b.buildings.filter(x => x.def === 'pad' && x.done && x.annex === undefined), ...this.spareDeck(b)][0]
    const bv = pad && v.buildings.get(pad.uid)
    if (!bv) return null
    v.group.updateMatrix()
    return new THREE.Vector3(bv.x, bv.y + (pad.def === 'pad' ? 0.03 : 0), bv.z).applyMatrix4(v.group.matrix)
  }

  /** Building models of one cluster (a base, or a hinterland region), the roads and pipes between them, and working sites while under construction. */
  private syncBuildingSet(v: BaseVisual, list: BuildingState[]): void {
    for (const x of list) {
      let bv = v.buildings.get(x.uid)
      if (!bv) {
        const obj = x.def === 'arkhull' ? this.landedArk() : buildBuilding(x.def)
        let ox: number, oz: number
        if (x.x !== undefined && x.z !== undefined) [ox, oz] = [x.x, x.z]
        else [ox, oz] = slot(v.buildings.size + (v.ark && v.buildings.size ? 8 : 0))
        const cls = x.cls ?? 0
        // Flat and graded ground: a pad cut to the level of the middle. Steep: piles up to the highest corner.
        const nat = (dx: number, dz: number) => v.patch?.natural(ox + dx, oz + dz) ?? 0
        const corners = [[-0.42, -0.42], [0.42, -0.42], [0.42, 0.42], [-0.42, 0.42]]
        const oy = cls >= 2 ? Math.max(...corners.map(([dx, dz]) => nat(dx, dz))) + 0.02 : nat(0, 0) + this.deckUp
        obj.position.set(ox, oy, oz)
        v.group.add(obj)
        bv = { obj, def: x.def, x: ox, z: oz, y: oy, cls }
        if (cls >= 2 && v.patch) {
          const piles = buildPiles(corners.map(([dx, dz]) => oy - nat(dx, dz)), this.game.terrain.iceShell)
          piles.position.set(ox, oy, oz)
          castsShadow(piles)
          v.group.add(piles)
          bv.piles = piles
        }
        if (this.deckUp) {
          const legs = seaLegs(x.def)
          legs.position.set(ox, oy, oz)
          castsShadow(legs)
          v.group.add(legs)
          bv.piles = legs
        }
        v.buildings.set(x.uid, bv)
      }
      if (!x.done) {
        // A working site: the structure rises from the ground with the progress, under a crane.
        if (!bv.site) bv.site = new ConstructionSite(bv.obj, this.deckUp > 0)
        bv.site.update(x.progress, this.game.state.t)
      } else if (bv.site) {
        bv.site.dispose()
        bv.site = undefined
      }
      bv.obj.traverse(o => {
        // Cranes and rising structures come and go: mark whatever is there now.
        if ((o as THREE.Mesh).isMesh && !o.receiveShadow) { o.castShadow = !isClear(o as THREE.Mesh); o.receiveShadow = true }
        if (o.userData.spin) o.rotation.z += this.wxDt * o.userData.spin * this.rotorPace
        if (o.userData.plume) {
          o.position.y = (o.userData.plumeY ?? 1.3) + ((performance.now() / 1000) % 1.5) * 0.3
          ;(o as THREE.Mesh).scale.setScalar(1 + ((performance.now() / 1000) % 1.5))
        }
      })
    }
    // Remove cancelled buildings.
    for (const [uid, bv] of v.buildings) {
      if (!list.some(x => x.uid === uid)) {
        bv.site?.dispose()
        v.group.remove(bv.obj)
        if (bv.piles) v.group.remove(bv.piles)
        v.buildings.delete(uid)
      }
    }
    // Roads between neighbours (graded from the start), then pipes and walkway tubes once both ends work.
    const slots: SiteSlot[] = []
    const done = new Map(list.map(x => [x.uid, x.done]))
    // Roads meet a building at its floor, or at the foot of its piles.
    for (const [uid, bv] of v.buildings) slots.push({ uid, def: bv.def, done: done.get(uid) ?? true, x: bv.x, z: bv.z, y: bv.cls >= 2 ? (v.patch?.natural(bv.x, bv.z) ?? 0) : bv.y })
    const linksKey = slots.map(s => `${s.uid}${s.done ? 'd' : ''}`).join(',')
    if (linksKey !== v.linksKey) {
      if (v.links) {
        v.group.remove(v.links)
      }
      if (v.patch) {
        const pads: Pad[] = [...v.buildings.values()].map(bv => ({ x: bv.x, z: bv.z, y: bv.y, graded: bv.cls < 2 }))
        const roads: RoadBed[] = siteLinks(slots).map(([a, b]) => ({ ax: a.x, az: a.z, ay: a.y ?? 0, bx: b.x, bz: b.z, by: b.y ?? 0 }))
        v.patch.setLayout(pads, roads)
        v.rocks?.place()
        if (v.masts) v.masts.children.forEach(m => { m.position.y = v.patch!.ground(m.position.x, m.position.z) })
      }
      v.links = buildLinks(slots, this.deckUp > 0)
      castsShadow(v.links)
      v.group.add(v.links)
      v.linksKey = linksKey
    }
  }

  /** Hinterland regions: facilities at the region's centre, a marker, and the haul road back to the outpost. */
  private syncAnnexes(): void {
    const g = this.game
    const live = new Set<number>()
    for (const b of g.state.bases) {
      for (const a of b.annexes ?? []) {
        live.add(a.id)
        let v = this.annexVis.get(a.id)
        if (!v) {
          const group = new THREE.Group()
          const p = this.tileSurface(a.col, a.row)
          this.placeOnGround(group, a.col, a.row)
          group.scale.setScalar(this.km(BUILDING_KM))
          this.planetGroup.add(group)
          const beacon = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0x5ef0a8, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: false }))
          beacon.scale.setScalar(0.022)
          beacon.position.copy(p).multiplyScalar(1 + this.km(0.05))
          this.planetGroup.add(beacon)
          const label = makeMarker('target', annexName(b, a), '#5ef0a8')
          label.position.copy(p).multiplyScalar(1 + this.km(0.05))
          this.planetGroup.add(label)
          v = { group, buildings: new Map(), beacon, label, roadKey: '' }
          this.addPatch(v, a.col, a.row)
          this.annexVis.set(a.id, v)
        }
        this.rotorPace = weatherAt(g, a.col, a.row).turbine
        this.syncBuildingSet(v, b.buildings.filter(x => x.annex === a.id))
        // Haul road: dashed while it is being built, amber while a storm stops it.
        const key = `${a.done ? 1 : 0}${a.cut ? 1 : 0}${Math.round(a.progress * 20)}${g.terrain.ocean ? `:${b.col},${b.row}` : ''}`
        if (v.roadKey !== key) {
          if (v.road) { this.planetGroup.remove(v.road); v.road.geometry.dispose() }
          const n = 24
          const pts: THREE.Vector3[] = []
          for (let i = 0; i <= n; i++) {
            const q = along(b.col, b.row, a.col, a.row, i / n)
            const r0 = surfaceRadius(heightAt(this.heights, q.lat, q.lon), g.planet.radiusKm) + 0.003
            pts.push(new THREE.Vector3(...dirFromLatLon(q.lat, q.lon)).multiplyScalar(r0))
          }
          const geo = new THREE.BufferGeometry().setFromPoints(pts)
          const colors: number[] = []
          const c = new THREE.Color(a.cut ? 0xffb060 : 0x5ef0a8)
          const upto = a.done ? n : Math.round(n * a.progress)
          for (let i = 0; i <= n; i++) {
            const f = i <= upto ? 0.85 : 0.2
            colors.push(c.r * f, c.g * f, c.b * f)
          }
          geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
          const road = new THREE.Line(geo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.8 }))
          road.renderOrder = 3
          this.planetGroup.add(road)
          v.road = road
          v.roadKey = key
        }
        const wpos = this.tileWorld(a.col, a.row)
        const camD = this.camera.position.distanceTo(wpos)
        const span = this.km(BUILDING_KM * 1.25 * (Math.ceil(Math.sqrt(v.buildings.size)) + 1))
        const small = this.pixels(span, camD) < ICON_BELOW_PX * 4
        this.showSite(v, this.pixels(span, camD) >= 0.8)
        const hidden = this.occluded(wpos.clone().multiplyScalar(1 + this.km(0.1)))
        // From far out the region sits right next to its outpost: show it only once regions are far enough apart on screen.
        const apart = this.pixels(this.km(a.km), camD) > 70
        v.label.visible = small && !hidden && apart
        v.beacon.visible = small && !hidden
      }
    }
    for (const [id, v] of this.annexVis) {
      if (live.has(id)) continue
      this.planetGroup.remove(v.group, v.beacon, v.label)
      if (v.road) { this.planetGroup.remove(v.road); v.road.geometry.dispose() }
      this.removePatch(v)
      this.annexVis.delete(id)
    }
  }

  /** Trucks between outposts and their hinterland, and the tracks they use. */
  private syncTraffic(realDt: number, rot: number): void {
    const g = this.game
    this.traffic ??= new HaulTraffic(this.planetGroup, { game: g, glow: glowTexture() })
    const sun = SUN_DIR.clone().applyAxisAngle(Y_AXIS, -rot)
    this.traffic.update({
      game: g,
      camera: this.camera.position.clone().applyAxisAngle(Y_AXIS, -rot),
      pixels: (size, dist) => this.pixels(size, dist),
      surface: dir => dir.clone().multiplyScalar(this.meshGround.at(dir.x, dir.y, dir.z)),
      mapLine: (b, a, k) => {
        const q = along(b.col, b.row, a.col, a.row, k)
        return new THREE.Vector3(...dirFromLatLon(q.lat, q.lon)).multiplyScalar(surfaceRadius(heightAt(this.heights, q.lat, q.lon), g.planet.radiusKm) + 0.003)
      },
      night: p => nightLevel(p.clone().normalize().dot(sun)),
      aids: this.aids,
      wet: (col, row) => { const p = weatherAt(g, col, row).kind.precip; return !!p && p !== 'dust' },
      deck: this.deckUp,
      low: this.quality === 'low',
      glow: glowTexture(),
    }, realDt, (b, a) => {
      const home = this.bases.get(b.id), out = this.annexVis.get(a.id)
      return home && out ? [home, out] : null
    })
  }

  /** Real relief round a site. It is built, and the planet mesh cut open for it, once the camera comes near (syncPatches). */
  private addPatch(v: BaseVisual, col: number, row: number, flatM = 0): void {
    const g = this.game
    if (!this.groundMaps || g.tile(col, row).liquid || this.deckUp) return
    v.group.updateMatrix()
    const { color, bump, sea, caps } = this.groundMaps
    const mat = new THREE.MeshStandardMaterial({ map: color, bumpMap: bump, bumpScale: 2.2, roughness: 0.95, metalness: 0 })
    // The ground has its own haze in its shader.
    mat.fog = false
    addSurfaceDetail(mat, g.planet, null, sea, { shared: this.surface, patch: v.group.position.clone(), caps })
    // Regions narrow toward the poles: neighbours must not overlap.
    const { lat } = Terrain.center(col, row)
    const room = TILE_DEG * DEG * Math.cos(lat) * g.planet.radiusKm * 1000 * 0.46
    v.patch = new SitePatch(g.localTerrain(col, row), v.group.matrix.clone(), this.meshGround, mat, { radiusM: Math.min(SITE_PATCH_M, room), flatM })
  }

  private removePatch(v: BaseVisual): void {
    if (v.rocks) { v.group.remove(v.rocks.group); v.rocks.dispose(); v.rocks = undefined }
    if (!v.patch) return
    this.planetGroup.remove(v.patch.group)
    v.patch.dispose()
    if (v.hole !== undefined) this.holes.value[v.hole].set(0, 0, 0, 0)
    v.patch = undefined
    v.hole = undefined
  }

  /** Ground for recon landers standing where there is no base. */
  private syncReconSites(): void {
    const g = this.game
    const live = new Set<number>()
    for (const m of g.state.missions) {
      if (m.kind !== 'recon' || g.state.bases.some(b => (b.col === m.col && b.row === m.row) || b.annexes?.some(a => a.col === m.col && a.row === m.row))) continue
      const key = m.row * TILE_COLS + m.col
      live.add(key)
      if (this.reconSites.has(key)) continue
      const group = new THREE.Group()
      this.placeOnGround(group, m.col, m.row)
      group.scale.setScalar(this.km(BUILDING_KM))
      this.planetGroup.add(group)
      const v = { group, buildings: new Map() } as unknown as BaseVisual
      this.addPatch(v, m.col, m.row, RECON_FLAT_M)
      this.reconSites.set(key, v)
    }
    for (const [key, v] of this.reconSites) {
      if (live.has(key)) continue
      this.removePatch(v)
      this.planetGroup.remove(v.group)
      this.reconSites.delete(key)
    }
  }

  /** Build the ground of sites the camera is near, a little each frame, then open the planet mesh for it; and lay out rocks. */
  private syncPatches(): void {
    let budget = this.quality === 'low' ? 5 : 8
    const at = new THREE.Vector3()
    for (const list of [this.bases, this.annexVis, this.reconSites]) for (const v of list.values()) {
      if (!v.patch) continue
      const km = this.camera.position.distanceTo(this.planetGroup.localToWorld(at.copy(v.group.position))) * this.game.planet.radiusKm
      if (v.hole === undefined) {
        // The ark's landing cuts straight to its site: have the ground ready by then.
        const cut = this.cine && v === this.bases.get(this.cine.baseId)
        if ((km > PATCH_FROM_KM && !cut) || budget <= 0) continue
        if (!v.patch.ready) {
          const t = performance.now()
          v.patch.step(budget)
          budget -= performance.now() - t
          if (!v.patch.ready) continue
        }
        const hole = this.holes.value.findIndex(h => h.w === 0)
        if (hole < 0) continue
        const c = v.group.position
        this.holes.value[hole].set(c.x, c.y, c.z, this.km(v.patch.radius * BUILDING_KM) * 0.985)
        v.hole = hole
        this.planetGroup.add(v.patch.group)
      }
      if (!v.rocks && km < ROCKS_FROM_KM * 4) {
        const recon = list === this.reconSites
        v.rocks = new GroundRocks(this.game.planet, v.patch, this.mapColor(v.group.position), `${this.game.state.seed}:${v.group.position.x.toFixed(4)}:${v.group.position.y.toFixed(4)}`, this.quality === 'low', recon ? 260 : 0)
        v.group.add(v.rocks.group)
      }
      if (v.rocks) v.rocks.group.visible = km < ROCKS_FROM_KM
    }
  }

  private breakers: LandingDust[] = []

  /** A wave of `m` metres comes over an outpost's deck: water thrown up along the edge it runs against. */
  waveHit(baseId: number, m: number): void {
    const v = this.bases.get(baseId), s = this.surface, b = this.game.state.bases.find(x => x.id === baseId)
    if (!v || !b || !s?.waves || !this.waves?.aimed || this.breakers.length > 2) return
    const spray = new LandingDust({ color: new THREE.Color(SPRAY), pressureKPa: this.game.state.climate.pressureKPa, gravity: this.game.planet.gravity, water: true })
    const grp = spray.group, normal = v.group.position.clone().normalize()
    grp.position.copy(v.group.position)
    grp.quaternion.setFromUnitVectors(Y_AXIS, normal)
    grp.scale.setScalar(this.km(0.001))
    this.planetGroup.add(grp)
    const deg = weatherAt(this.game, b.col, b.row).windDeg * DEG
    const wind = s.uEast.value.clone().multiplyScalar(Math.sin(deg)).addScaledVector(s.uNorth.value, Math.cos(deg)).applyQuaternion(grp.quaternion.clone().invert())
    const run = new THREE.Vector2(wind.x, wind.z).normalize()
    // Out to the farthest deck on the side the wave comes from.
    let out = 0, side = 0
    const p = new THREE.Vector3(), back = v.group.quaternion.clone(), to = grp.quaternion.clone().invert()
    for (const x of v.buildings.values()) {
      p.set(x.x, 0, x.z).applyQuaternion(back).applyQuaternion(to).multiplyScalar(BUILDING_KM * 1000)
      out = Math.max(out, -(p.x * run.x + p.z * run.y))
      side = Math.max(side, Math.abs(p.x * run.y - p.z * run.x))
    }
    out += 35
    spray.breaker(new THREE.Vector3(-run.x * out, 6, -run.y * out), run, Math.min(240, 2 * side + 60), 1.6 * m)
    this.breakers.push(spray)
  }

  private falls: MeteorFall[] = []

  /** A meteorite comes down. */
  meteorFall(lat: number, lon: number, size: number, burst: boolean, heading: number): void {
    const g = this.game
    const at = this.groundPoint(lat, lon)
    const fall = new MeteorFall(glowTexture(), size, burst, heading, { color: g.terrain.ocean ? new THREE.Color(SPRAY) : this.mapColor(at), pressureKPa: g.planet.airless ? 0 : g.state.climate.pressureKPa, gravity: g.planet.gravity, water: g.terrain.ocean })
    fall.group.position.copy(at)
    fall.group.quaternion.setFromUnitVectors(Y_AXIS, at.clone().normalize())
    fall.group.scale.setScalar(this.km(0.001))
    this.planetGroup.add(fall.group)
    this.falls.push(fall)
  }

  private groundPoint(lat: number, lon: number): THREE.Vector3 {
    return new THREE.Vector3(...dirFromLatLon(lat, lon)).multiplyScalar(surfaceRadius(heightAt(this.heights, lat, lon), this.game.planet.radiusKm))
  }

  private craters?: { group: THREE.Group; key: string }
  /** The ground thrown out around fresh craters: dark where dust was blown away, bright on ice and airless rock. Seen from orbit only. */
  private syncCraters(): void {
    const g = this.game, list = g.state.craters ?? [], key = `${list.length}/${list[list.length - 1]?.t}`
    if (this.craters?.key !== key) {
      if (this.craters) {
        this.planetGroup.remove(this.craters.group)
        for (const x of this.craters.group.children as THREE.Mesh[]) { x.geometry.dispose(); (x.material as THREE.Material).dispose() }
      }
      const group = new THREE.Group()
      for (const c of list) {
        const p = this.groundPoint(c.lat, c.lon), up = p.clone().normalize()
        const mesh = new THREE.Mesh(new THREE.CircleGeometry(this.km(Math.max(25, c.d * 0.25)), 32), new THREE.MeshLambertMaterial({
          alphaMap: ejectaTexture(), color: g.planet.airless ? 0xf2f2ee : 0x2a1c16, transparent: true, opacity: g.planet.airless ? 0.6 : 0.7, depthWrite: false,
        }))
        mesh.position.copy(p).addScaledVector(up, 0.004)
        mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), up)
        mesh.rotateZ(c.t % 6.28)
        group.add(mesh)
      }
      this.planetGroup.add(group)
      this.craters = { group, key }
    }
    // From close by the patch of colour would float over the hills.
    for (const x of this.craters!.group.children) x.visible = this.planetGroup.localToWorld(x.position.clone()).distanceTo(this.camera.position) > this.km(250)
  }

  /** Is the camera close over this place? */
  watching(base: { col: number; row: number }): boolean {
    return this.tileWorld(base.col, base.row).distanceTo(this.camera.position) < this.km(15)
  }

  private syncFalls(dt: number): void {
    this.syncCraters()
    if (!this.falls.length) return
    const px = (this.canvas.clientHeight || 800) / (2 * Math.tan((this.camera.fov * DEG) / 2))
    for (const x of [...this.falls]) {
      const p = this.planetGroup.localToWorld(x.group.position.clone())
      x.group.visible = !this.occluded(p.clone().multiplyScalar(1 + this.km(3)))
      x.update(dt, p.distanceTo(this.camera.position) / px / this.km(0.001), px * this.km(0.001), THREE.MathUtils.clamp((p.normalize().dot(SUN_DIR) + 0.05) / 0.25, 0, 1))
      if (x.active) continue
      this.planetGroup.remove(x.group)
      x.dispose()
      this.falls.splice(this.falls.indexOf(x), 1)
    }
  }

  private syncBreakers(dt: number): void {
    if (!this.breakers.length) return
    const px = this.km(0.001) * ((this.canvas.clientHeight || 800) / (2 * Math.tan((this.camera.fov * DEG) / 2)))
    for (const x of [...this.breakers]) {
      const up = this.planetGroup.localToWorld(x.group.position.clone()).normalize()
      x.update(dt, 0, NO_PLUME, px, THREE.MathUtils.clamp((up.dot(SUN_DIR) + 0.05) / 0.25, 0, 1))
      if (x.active) continue
      this.planetGroup.remove(x.group)
      x.dispose()
      this.breakers.splice(this.breakers.indexOf(x), 1)
    }
  }

  private waves?: SeaWaves
  private seaDisc?: SeaDisc
  private seaHole = -1
  /** The region the disc of moving water lies round, `col,row`. */
  private seaAt = ''

  /** The moving sea: its waves follow the weather where the camera is, and round the site in view the water itself moves. */
  private syncSea(rot: number): void {
    const s = this.surface
    if (!s?.waves || !this.groundMaps) return
    const g = this.game
    const eye = this.camera.position.clone().applyAxisAngle(Y_AXIS, -rot)
    const altKm = (eye.length() - 1) * g.planet.radiusKm
    this.waves ??= new SeaWaves(s.waves, s.uAnchor.value, g.planet.radiusKm * 1000, g.planet.gravity)
    // The nearest place where something floats.
    let site: { col: number; row: number } | undefined, best = altKm < 60 ? this.km(60) : 0
    const places = best > 0 ? [...g.state.bases.flatMap(b => [b, ...(b.annexes ?? [])]), ...g.state.missions.filter(m => m.phase !== 'scheduled')] : []
    for (const p of places) {
      const d = this.tileSurface(p.col, p.row).distanceTo(eye)
      if (d < best) { best = d; site = { col: p.col, row: p.row } }
    }
    const at = site ? `${site.col},${site.row}` : ''
    const fresh = at !== this.seaAt
    if (fresh) {
      this.seaAt = at
      this.dropSeaDisc()
      if (site) {
        const c = this.tileSurface(site.col, site.row)
        // Measure from the site itself: closest there, the numbers are finest.
        setAnchor(s, c, g.planet)
        this.waves.aim(weatherAt(g, site.col, site.row).windDeg, s.uEast.value, s.uNorth.value)
        const hole = this.holes.value.findIndex(h => h.w === 0)
        if (hole >= 0) {
          const { color, bump, sea } = this.groundMaps
          const mat = new THREE.MeshStandardMaterial({ map: color, bumpMap: bump, bumpScale: 2.2, roughness: 0.95, metalness: 0 })
          mat.fog = false
          addSurfaceDetail(mat, g.planet, null, sea, { shared: s, sea: c.clone() })
          this.seaDisc = new SeaDisc(c.clone(), this.meshGround, g.planet.radiusKm * 1000, mat, this.quality === 'high')
          this.planetGroup.add(this.seaDisc.mesh)
          this.holes.value[hole].set(c.x, c.y, c.z, this.seaDisc.radius * 0.985)
          this.seaHole = hole
        }
      }
    }
    if (!this.waves.aimed) this.waves.aim(80, s.uEast.value, s.uNorth.value)
    // Away from any site the open sea has its usual swell.
    this.waves.update(this.wxDt, site ? seaHs(g, site.col, site.row) : 2.5, fresh)
  }

  private dropSeaDisc(): void {
    if (this.seaHole >= 0) this.holes.value[this.seaHole].set(0, 0, 0, 0)
    this.seaHole = -1
    if (!this.seaDisc) return
    this.planetGroup.remove(this.seaDisc.mesh)
    this.seaDisc.dispose()
    this.seaDisc = undefined
  }

  /** A lander down on open water stands on inflated floats and rides the swell. */
  private floatLander(m: Mission, v: MissionVisual, k: number): void {
    if (!this.deckUp || m.kind === 'probe') return
    const wet = !this.seaPad(m.col, m.row)
    const out = wet && (m.phase === 'surface' || (m.phase === 'descent' && k > 0.93))
    if (out && !v.floats && !m.road) {
      v.floats = landerFloats(LANDER_FLOAT_R)
      v.floats.scale.setScalar(0.001 / v.sizeKm)
      castsShadow(v.floats)
      v.obj.add(v.floats)
    }
    if (v.floats) v.floats.visible = out
    if (!wet || m.phase !== 'surface' || !this.waves || !this.seaDisc) return
    const at = v.obj.position.clone(), up = at.clone().normalize(), arm = 12
    const side = new THREE.Vector3().crossVectors(up, Y_AXIS).normalize(), fwd = new THREE.Vector3().crossVectors(side, up)
    const h = (d: THREE.Vector3, metres: number) => this.waves!.at(at.clone().addScaledVector(d, this.km(metres / 1000)))
    const [e, w, n, s] = [h(side, arm), h(side, -arm), h(fwd, arm), h(fwd, -arm)]
    v.obj.quaternion.setFromUnitVectors(Y_AXIS, up.clone().addScaledVector(side, (w - e) / (2 * arm)).addScaledVector(fwd, (s - n) / (2 * arm)).normalize())
    v.obj.position.addScaledVector(up, this.km(((e + w + n + s) / 4 + 1) / 1000))
  }

  /** The planet map's colour (linear) under a planet-frame point. */
  private mapColor(p: THREE.Vector3): THREE.Color {
    const out = new THREE.Color(0.5, 0.4, 0.3)
    const c = this.groundMaps?.color.image as HTMLCanvasElement | undefined
    const { lat, lon } = latLonFromDir(p.x, p.y, p.z)
    const ctx = c?.getContext('2d')
    if (!c || !ctx) return out
    const u = ((lon / (Math.PI * 2)) % 1 + 1) % 1
    const d = ctx.getImageData(Math.min(c.width - 1, Math.floor(u * c.width)), Math.min(c.height - 1, Math.floor((0.5 - lat / Math.PI) * c.height)), 1, 1).data
    return out.setRGB(d[0] / 255, d[1] / 255, d[2] / 255, THREE.SRGBColorSpace)
  }

  /** The drawn ground's distance from the planet's centre under a world point: a site's own ground, or the planet mesh. */
  private groundUnder(p: THREE.Vector3): number {
    const q = this.planetGroup.worldToLocal(p.clone())
    for (const list of [this.bases, this.annexVis, this.reconSites]) for (const v of list.values()) {
      if (v.hole === undefined || !v.patch) continue
      if (q.clone().normalize().distanceTo(v.group.position.clone().normalize()) > this.km(v.patch.radius * BUILDING_KM)) continue
      const r = v.patch.radiusUnder(q)
      if (r) return r
    }
    q.normalize()
    return this.meshGround.at(q.x, q.y, q.z)
  }

  /** The point of the drawn ground under a planet-frame point: a site's own ground, or the planet mesh. */
  private standOn(p: THREE.Vector3): THREE.Vector3 {
    const q = p.clone().normalize()
    q.multiplyScalar(this.meshGround.at(q.x, q.y, q.z))
    for (const list of [this.bases, this.annexVis, this.reconSites]) for (const v of list.values()) {
      if (v.hole === undefined || !v.patch) continue
      if (q.distanceTo(v.group.position) > this.km(v.patch.radius * BUILDING_KM)) continue
      const on = v.patch.drawnUnder(q)
      if (on) return on
    }
    return q
  }

  /**
   * Where a craft stands in a region and how the ground lies there. Landers come
   * down just off the buildings, 150 m from the centre; the ground there can be
   * tens of metres higher or lower than at the centre.
   */
  private landingSpot(col: number, row: number, probe = false): { point: THREE.Vector3; normal: THREE.Vector3 } {
    const deck = probe ? null : this.seaPad(col, row)
    if (deck) return { point: deck, normal: deck.clone().normalize() }
    const site = this.tileSurface(col, row)
    const up = site.clone().normalize()
    const side = new THREE.Vector3().crossVectors(up, new THREE.Vector3(0, 1, 0)).normalize()
    const fwd = new THREE.Vector3().crossVectors(side, up)
    if (!probe) site.addScaledVector(side, this.km(0.15))
    // Level across the feet.
    const r = this.km(probe ? 0.002 : 0.01)
    const at = (d: THREE.Vector3, k: number) => this.standOn(site.clone().addScaledVector(d, k))
    const a = at(side, r).sub(at(side, -r)), b = at(fwd, r).sub(at(fwd, -r))
    const normal = a.cross(b).normalize()
    if (normal.dot(up) < 0) normal.negate()
    // Legs take up what is steeper than this.
    const tilt = normal.angleTo(up)
    if (tilt > MAX_LANDER_TILT) normal.copy(up.clone().lerp(normal, MAX_LANDER_TILT / tilt).normalize())
    return { point: this.standOn(site), normal }
  }

  private dropBaseVisual(v: BaseVisual): void {
    this.removePatch(v)
    this.planetGroup.remove(v.group, v.beacon, v.label)
  }

  private createBaseVisual(b: BaseState): BaseVisual {
    const group = new THREE.Group()
    const p = this.tileSurface(b.col, b.row)
    this.placeOnGround(group, b.col, b.row)
    group.scale.setScalar(this.km(BUILDING_KM))
    this.planetGroup.add(group)
    const beacon = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0x66ffcc, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: false }))
    beacon.scale.setScalar(0.035)
    beacon.position.copy(p).multiplyScalar(1 + this.km(0.05))
    this.planetGroup.add(beacon)
    const label = makeMarker('house', b.name, '#a5edca')
    label.position.copy(p).multiplyScalar(1 + this.km(0.05))
    this.planetGroup.add(label)
    const v: BaseVisual = { group, buildings: new Map(), beacon, label, ark: !!b.ark, at: `${b.col},${b.row}` }
    this.addPatch(v, b.col, b.row)
    this.bases.set(b.id, v)
    return v
  }

  private surfaceCache = new Map<number, THREE.Vector3>()
  private surfaceRay = new THREE.Raycaster()

  /**
   * A tile's centre on the rendered terrain mesh (planet-local). At true scale a
   * 25 m lander would float or sink on the analytic height, so hit the mesh itself.
   */
  private tileSurface(col: number, row: number): THREE.Vector3 {
    const key = row * TILE_COLS + col
    const hit = this.surfaceCache.get(key)
    if (hit) return hit.clone()
    const { lat, lon } = Terrain.center(col, row)
    const dir = new THREE.Vector3(...dirFromLatLon(lat, lon)).normalize()
    let p = this.surfacePoint(dir.toArray() as Vec3)
    if (this.planetMesh) {
      const geo = this.planetMesh.geometry
      // Ray in the mesh's own frame: the mesh has no transform of its own inside planetGroup.
      this.surfaceRay.set(dir.clone().multiplyScalar(1.2), dir.clone().negate())
      const tmp = new THREE.Mesh(geo, this.planetMesh.material)
      const hits = this.surfaceRay.intersectObject(tmp)
      if (hits.length) p = hits[0].point.clone()
    }
    this.surfaceCache.set(key, p)
    return p.clone()
  }

  // ── Missions (landers and probes) ──────────────────────────────────────

  private syncMissions(missions: Mission[], gameDt: number, realDt: number): void {
    const g = this.game
    const live = new Set<number>()
    this.nearestNightTeam = null
    for (const m of missions) {
      // Still aboard the ship, waiting for a pass over the site.
      if (m.phase === 'scheduled') continue
      live.add(m.id)
      let v = this.missions.get(m.id)
      if (!v) {
        const obj = new THREE.Group()
        const body = m.road ? buildReconVehicle(this.deckUp > 0) : m.kind === 'probe' ? buildProbe() : buildLander()
        castsShadow(body)
        obj.add(body)
        const flame = buildFlame()
        obj.add(flame)
        const sizeKm = m.road ? ROVER_KM : m.kind === 'probe' ? PROBE_KM : LANDER_KM
        obj.scale.setScalar(this.km(m.road ? ROVER_M : sizeKm))
        this.planetGroup.add(obj)
        const [ic, text, color] = MISSION_MARK[m.kind] ?? MISSION_MARK.transport
        const marker = makeMarker(ic, text, color)
        this.planetGroup.add(marker)
        v = { obj, flame, marker, sizeKm }
        this.missions.set(m.id, v)
      }
      const s = g.state
      const probe = m.kind === 'probe'
      const spot = this.landingSpot(m.col, m.row, probe)
      const site = spot.point
      const span = Math.max(1, m.phaseEnd - m.phaseStart)
      const k = Math.min(1, Math.max(0, (s.t - m.phaseStart) / span))
      let pos: THREE.Vector3
      const burning = !m.road && engineBurning(m.phase, k, !!g.planet.airless)
      if (m.road && m.phase !== 'surface') {
        pos = this.onTheRoad(m)
      } else if (m.phase === 'descent') {
        const from = new THREE.Vector3(...m.from)
        pos = arc(from, site, easeInOut(k), 0.15)
      } else if (m.phase === 'hop' && m.hopFrom) {
        // Airlift hop: a low ballistic arc from one base to the other.
        pos = arc(this.landingSpot(m.hopFrom.col, m.hopFrom.row, probe).point, site, easeInOut(k), 0.04)
      } else if (m.phase === 'surface') {
        pos = site.clone()
      } else {
        const shipFixed = new THREE.Vector3(...inertialToFixed(g.planet, orbitPosition(g.planet, s.orbit, s.t), s.t))
        pos = arc(site, shipFixed, easeInOut(k), 0.1)
      }
      v.obj.position.copy(pos)
      // Upright in flight, square to the ground once its feet are on it.
      const down = m.phase === 'surface' ? 1 : m.phase === 'descent' || m.phase === 'hop' ? THREE.MathUtils.smoothstep(easeInOut(k), 0.97, 1) : 0
      v.obj.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), pos.clone().normalize().lerp(spot.normal, down).normalize())
      if (m.road) this.steerRover(m, v, spot.normal)
      this.floatLander(m, v, k)
      v.flame.visible = burning
      if (burning) v.flame.scale.set(1, 0.8 + Math.random() * 0.5, 1)
      if (m.kind !== 'probe' && !m.road) this.syncLandingDust(m, v, burning, k, realDt)
      // Icon marker while the craft is too small to see.
      v.marker.position.copy(v.obj.position)
      const wp = this.planetGroup.localToWorld(v.obj.position.clone())
      const dist = this.camera.position.distanceTo(wp)
      const hidden = this.occluded(wp.multiplyScalar(1 + this.km(0.02)))
      v.obj.visible = !this.tooSmall(v.sizeKm * 1.5, dist)
      v.marker.visible = this.pixels(this.km(v.sizeKm * 1.2), dist) < ICON_BELOW_PX && !hidden
      this.syncTeam(m, v, dist, hidden, gameDt)
    }
    this.syncWorkLights()
    for (const [id, v] of this.missions) {
      if (!live.has(id)) {
        this.planetGroup.remove(v.obj)
        this.planetGroup.remove(v.marker)
        if (v.team) this.planetGroup.remove(v.team.group)
        if (v.dust) { this.planetGroup.remove(v.dust.group); v.dust.dispose() }
        this.missions.delete(id)
      }
    }
  }

  /** Where a recon team's rovers are on their way, on the drawn ground; both ends lie beside the buildings, where they park. */
  private onTheRoad(m: Mission): THREE.Vector3 {
    const r = m.road!
    const end = (p: { lat: number; lon: number }): THREE.Vector3 => {
      const t = Terrain.tileAt(p.lat, p.lon), c = Terrain.center(t.col, t.row)
      const centre = Math.abs(c.lat - p.lat) < 1e-6 && Math.abs(c.lon - p.lon) < 1e-6
      return centre ? this.landingSpot(t.col, t.row).point.normalize() : new THREE.Vector3(...dirFromLatLon(p.lat, p.lon))
    }
    const p = roverPos(m), k = r.km > 0 ? Math.min(1, r.done / r.km) : 1
    const at = new THREE.Vector3(...dirFromLatLon(p.lat, p.lon))
    // The way runs between region centres: shift it by what each end is off its centre.
    const a = end(r.a).sub(new THREE.Vector3(...dirFromLatLon(r.a.lat, r.a.lon)))
    const b = end(r.b).sub(new THREE.Vector3(...dirFromLatLon(r.b.lat, r.b.lon)))
    return this.standOn(at.add(a.multiplyScalar(1 - k)).add(b.multiplyScalar(k)))
  }

  /** Turn the rovers along their way, square to the ground they stand on. */
  private steerRover(m: Mission, v: MissionVisual, parked: THREE.Vector3): void {
    const r = m.road!, at = v.obj.position
    const up = m.phase === 'surface' ? parked.clone() : at.clone().normalize()
    const to = new THREE.Vector3(...dirFromLatLon(r.b.lat, r.b.lon)), from = new THREE.Vector3(...dirFromLatLon(r.a.lat, r.a.lon))
    const fwd = to.sub(from)
    fwd.addScaledVector(up, -fwd.dot(up))
    // Surveying round its own outpost: any way will do.
    if (fwd.lengthSq() < 1e-12) fwd.copy(localFrame(at).north)
    fwd.normalize()
    if (m.phase !== 'surface') {
      // Follow the slope ahead.
      const step = this.km(0.01)
      const a = this.standOn(at.clone().addScaledVector(fwd, step)), b = this.standOn(at.clone().addScaledVector(fwd, -step))
      const slope = a.sub(b)
      if (slope.lengthSq() > 0 && slope.angleTo(fwd) < 0.6) fwd.copy(slope.normalize())
    }
    const side = new THREE.Vector3().crossVectors(up, fwd).normalize()
    v.obj.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, new THREE.Vector3().crossVectors(fwd, side), fwd))
  }

  /**
   * Dust blown off the ground by the engine as the lander comes down or lifts
   * off. Anchored on the terrain face under whichever end of the flight is
   * near the ground; strength rises as the engine gets within ~120 m of it.
   */
  private syncLandingDust(m: Mission, v: MissionVisual, burning: boolean, k: number, realDt: number): void {
    // Which ground the craft is near: a hop starts at its origin, everything else touches the mission tile.
    const tile = m.phase === 'hop' && m.hopFrom && k < 0.5 ? m.hopFrom : { col: m.col, row: m.row }
    const key = `${tile.col},${tile.row}`
    let strength = 0
    let ground: { point: THREE.Vector3; normal: THREE.Vector3 } | null = null
    if (burning && m.phase !== 'surface') {
      ground = this.landingSpot(tile.col, tile.row)
      const altM = Math.max(0, v.obj.position.length() - ground.point.length()) * this.game.planet.radiusKm * 1000
      strength = THREE.MathUtils.clamp(1 - altM / 120, 0, 1) ** 1.5
    }
    // Touchdown, lift-off, or the engine first reaching the ground: a blast on the real clock.
    const prevPhase = v.dustPhase
    const kick = (prevPhase !== undefined && prevPhase !== m.phase && m.phase !== 'descent') || (strength > 0 && !(v.dustStrength! > 0))
    v.dustPhase = m.phase
    v.dustStrength = strength
    if (strength <= 0 && !kick && !v.dust?.active) {
      if (v.dust) v.dust.group.visible = false
      return
    }
    if (!v.dust) {
      const pal = this.game.planet.palette
      // Lighter than the ground it lifts off, except on bright ice, where the spray shows as a grey-blue veil.
      // On an ocean world: spray, unless it comes down on a deck, where there is next to nothing to blow about.
      const color = this.deckUp ? new THREE.Color(SPRAY) : this.game.planet.style === 'iceShell'
        ? new THREE.Color(pal.low).lerp(new THREE.Color(pal.mid), 0.55)
        : new THREE.Color(pal.mid).lerp(new THREE.Color(pal.high), 0.6)
      v.dust = new LandingDust({
        color,
        pressureKPa: this.game.planet.airless ? 0 : this.game.state.climate.pressureKPa,
        gravity: this.game.planet.gravity,
        water: this.deckUp > 0,
      })
      this.planetGroup.add(v.dust.group)
    }
    const grp = v.dust.group
    // Re-anchor only once the last cloud has settled, so grains never jump.
    if (v.dustTile !== key && !v.dust.active) {
      ground ??= this.landingSpot(tile.col, tile.row)
      grp.position.copy(ground.point)
      grp.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), ground.normal)
      grp.scale.setScalar(this.km(0.001))
      grp.updateMatrix()
      grp.updateMatrixWorld()
      v.dustTile = key
    }
    if (kick && v.dustTile === key) v.dust.kick()
    // Plume centre: straight under the craft, in the dust frame.
    const under = v.obj.position.clone().applyMatrix4(grp.matrix.clone().invert())
    const at = new THREE.Vector2(under.x, under.z)
    const h = this.canvas.clientHeight || 800
    const pxPerMetre = this.km(0.001) * (h / (2 * Math.tan((this.camera.fov * DEG) / 2)))
    const up = this.planetGroup.localToWorld(grp.position.clone()).normalize()
    const light = THREE.MathUtils.clamp((up.dot(SUN_DIR) + 0.05) / 0.25, 0, 1)
    v.dust.update(realDt, v.dustTile === key ? strength : 0, at, pxPerMetre, light)
  }

  /**
   * Recon team figures searching near their lander. The group sits on the
   * terrain face under the site, in metres; the search centre drifts toward
   * the tile the team is surveying now.
   */
  private syncTeam(m: Mission, v: MissionVisual, camDist: number, hidden: boolean, gameDt: number): void {
    // A team putting up its outpost lives in the lander and works round the core.
    const site = m.kind === 'outpost' && m.phase === 'surface' ? this.game.state.bases.find(b => b.id === m.baseId && b.setup) : undefined
    const out = !!site || (m.kind === 'recon' && m.phase === 'surface')
    if (!out) {
      if (v.team) { this.planetGroup.remove(v.team.group); v.team.dispose(); v.team = undefined }
      if (v.lamps) v.lamps.visible = false
      return
    }
    // Dark at the site: lamps on the lander and the team, and the scene's floodlights come here if it is the nearest.
    const up = this.planetGroup.localToWorld(v.obj.position.clone()).normalize()
    const sunUp = up.dot(SUN_DIR)
    const night = Math.min(1, Math.max(0, (0.1 - sunUp) / 0.15))
    if (!v.lamps) {
      v.lamps = landerLamps()
      if (m.road) v.lamps.scale.setScalar(3.4)
      v.obj.add(v.lamps)
    }
    v.lamps.visible = night > 0.02
    v.lamps.children.forEach(c => { ((c as THREE.Sprite).material as THREE.SpriteMaterial).opacity = night * (c.userData.k ?? 1) })
    if (night > 0.02 && !hidden && (!this.nearestNightTeam || camDist < this.nearestNightTeam.dist)) this.nearestNightTeam = { dist: camDist, v, night }
    // At sea there is nowhere to walk: the team works from its lander.
    if (this.deckUp) return
    if (!v.team) {
      v.team = new FieldTeam()
      castsShadow(v.team.group)
      v.ground = this.tileGround(m.col, m.row)
      const grp = v.team.group
      grp.position.copy(v.ground.point)
      grp.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.ground.normal)
      grp.scale.setScalar(this.km(0.001))
      grp.updateMatrix()
      this.planetGroup.add(grp)
      // The faces of the planet mesh meet at an angle, often right under a region's centre: follow the ground, not one face's plane.
      const inv = grp.matrix.clone().invert(), p = new THREE.Vector3()
      v.team.ground = (x, z) => {
        let y = 0
        for (let i = 0; i < 2; i++) y = this.standOn(p.set(x, y, z).applyMatrix4(grp.matrix)).applyMatrix4(inv).y
        return y
      }
    }
    const grp = v.team.group
    const toLocal = grp.matrix.clone().invert()
    const local = (p: THREE.Vector3) => { const q = p.clone().applyMatrix4(toLocal); return new THREE.Vector2(q.x, q.z) }
    // Search centre: the site itself, or a couple of hundred metres toward the outer tile being surveyed.
    const order = surveyOrder(m.col, m.row)
    const t = order[Math.min(order.length - 1, m.surveyIdx ?? 0)]
    const centre = new THREE.Vector2()
    if (t.ring > 0) {
      const dir = local(this.tileSurface(t.col, t.row))
      if (dir.lengthSq() > 0) centre.copy(dir.normalize().multiplyScalar(t.ring === 1 ? 150 : 250))
    }
    const p = m.payload
    const g = this.game
    if (site) {
      const bv = this.bases.get(site.id), x = site.buildings.find(b => site.setup!.kit.includes(b.uid) && !b.done)
      const at = bv && x && bv.buildings.get(x.uid)
      if (at) {
        bv.group.updateMatrix()
        centre.copy(local(new THREE.Vector3(at.x, at.y, at.z).applyMatrix4(bv.group.matrix)))
      }
    }
    v.team.sync(site ? {
      people: site.adults, injured: 0, robots: site.robots, robotsDown: 0, gather: g.tileInStorm(m.col, m.row), site: SITE_RING_M,
    } : {
      people: Math.max(0, p.crew - (m.injured ?? 0)),
      injured: Math.min(p.crew, m.injured ?? 0),
      robots: Math.max(0, p.robots - (m.robotsDown ?? 0)),
      robotsDown: Math.min(p.robots, m.robotsDown ?? 0),
      gather: !!m.recalled || g.state.t >= m.phaseEnd || g.tileInStorm(m.col, m.row),
    }, centre, local(v.obj.position))
    // Figures keep walking even while off screen, so they never jump when the view comes back.
    grp.updateMatrixWorld()
    v.team.setSun(SUN_DIR.clone().transformDirection(grp.matrixWorld.clone().invert()))
    v.team.setNight(night)
    v.team.update(gameDt)
  }

  /**
   * Sky colour and terrain haze from the camera's height above the ground:
   * nothing from orbit, a full sky and hazy horizon below a few tens of km.
   */
  private updateAir(realDt: number): void {
    const g = this.game
    const c = this.camera.position
    const up = c.clone().normalize()
    const rot = this.planetGroup.rotation.y
    const { lat, lon } = latLonFromDir(c.x, c.y, c.z)
    const ground = surfaceRadius(heightAt(this.heights, lat, lon - rot), g.planet.radiusKm)
    const altKm = Math.max(0, (c.length() - ground) * g.planet.radiusKm)
    const air = g.planet.airless ? 0 : atmosphereIntensity(g.state.climate.pressureKPa)
    // Sky: full below ~15 km, gone by ~120 km. With no air the sky stays black.
    const low = g.planet.airless ? 0 : 1 - THREE.MathUtils.smoothstep(altKm, 15, 120)
    const u = this.sky.uniforms
    u.uUp.value.copy(up)
    u.uSun.value.copy(SUN_DIR)
    u.uAlpha.value = low * Math.min(1, 0.55 + 0.45 * air)
    const { site, wx } = this.weatherSite(realDt)
    // The weather overhead: full near the ground, gone from the height the clouds are drawn at.
    const near = site ? 1 - THREE.MathUtils.smoothstep(altKm, 5, 26) : 0
    easeAir(this.air, airLook(near > 0 ? wx : null), realDt)
    const a = this.air
    const flash = this.lightning.update(!!site && near > 0.5 && !!wx?.storm && wx.kind.precip === 'rain', this.wxDt) * near
    const atm = new THREE.Color(...g.planet.palette.atmosphere).lerp(a.tint, 0.85 * a.tinted * near)
    u.uColor.value.copy(atm)
    u.uCloud.value = g.planet.airless ? 0 : a.cloud * near
    // Cloud takes the weather's tint, or pales the planet's own air.
    u.uCloudCol.value.copy(atm).lerp(new THREE.Color(1, 1, 1), 0.45 * (1 - a.tinted))
    const veil = Math.min(1, a.cloud * 0.95 + a.murk * 1.6) * near
    u.uVeil.value = veil
    const frame = localFrame(c)
    u.uEast.value.copy(frame.east)
    u.uNorth.value.copy(frame.north)
    if (wx) {
      const w = (0.004 + wx.windMs * 0.0011) * this.wxDt
      this.skyDrift.x = (this.skyDrift.x - Math.sin(wx.windDeg * DEG) * w) % 512
      this.skyDrift.y = (this.skyDrift.y - Math.cos(wx.windDeg * DEG) * w) % 512
    }
    u.uDrift.value.copy(this.skyDrift)
    u.uFlash.value = flash
    u.uFlashDir.value.copy(frame.east).multiplyScalar(Math.cos(this.lightning.heading)).addScaledVector(frame.north, Math.sin(this.lightning.heading)).addScaledVector(up, 0.35).normalize()
    // Under cloud or dust the sun is dim and shadows soften; part of the light comes back from the whole sky.
    this.sunLight.intensity = this.light.sun * (1 - 0.58 * veil)
    const day0 = THREE.MathUtils.smoothstep(up.dot(SUN_DIR), -0.12, 0.3)
    // By day the sky itself lights what the sun doesn't reach, in its own colour. Without air, shadows stay black.
    const skyLight = low * day0 * Math.min(1, air * 1.4)
    this.ambient.color.copy(this.light.skyColor).lerp(atm.clone().lerp(new THREE.Color(1, 1, 1), 0.35).multiplyScalar(0.62), 0.75 * skyLight)
    this.ambient.intensity = this.light.sky * (1 + 1.5 * skyLight + 3.4 * veil * day0) + flash * 1.2
    // With the sun near the horizon the picture is exposed for the dim light, as an eye or a camera would be.
    const se0 = up.dot(SUN_DIR)
    const dusk = THREE.MathUtils.smoothstep(se0, -0.12, 0.04) * (1 - THREE.MathUtils.smoothstep(se0, 0.12, 0.42))
    // Grey regolith is as dark as asphalt: close to it the exposure is set for the ground, as the Apollo cameras' was.
    const low1 = 1 - THREE.MathUtils.smoothstep(altKm, 20, 150)
    this.renderer.toneMappingExposure = 1.05 * (1 + ((g.terrain.tidal ? 1.5 : 0.55) * dusk + (g.terrain.lunar ? (0.3 + 0.6 * this.mareUnder(lat, lon - rot)) * THREE.MathUtils.smoothstep(se0, 0, 0.2) : 0)) * low1)
    ;((this.sunSprite.children[0] as THREE.Sprite).material as THREE.SpriteMaterial).opacity = 1 - 0.94 * Math.min(1, veil * 1.15)
    this.sky.mesh.visible = low > 0.001
    this.sky.mesh.position.copy(c)
    this.sky.mesh.scale.setScalar(3)
    // Stars wash out under a lit sky, and behind cloud.
    const day = THREE.MathUtils.smoothstep(up.dot(SUN_DIR), -0.18, 0.12)
    ;(this.stars.material as THREE.PointsMaterial).opacity = (1 - 0.95 * low * day) * (1 - 0.9 * u.uCloud.value)
    if (this.surface) {
      // Haze: about half-way to clear at the horizon distance, thicker in denser air.
      const horizonM = Math.sqrt(2 * g.planet.radiusKm * Math.max(altKm, 0.2)) * 1000
      const hazeLow = 1 - THREE.MathUtils.smoothstep(altKm, 30, 200)
      this.surface.uHazeDensity.value = g.planet.airless ? 0 : hazeLow * (0.55 + 0.45 * air) * (1.1 / horizonM)
      // A hazy world stays veiled from orbit too: about a third of the way to the haze colour from a high view.
      if (g.planet.hazy) this.surface.uHazeDensity.value = Math.max(this.surface.uHazeDensity.value, 9e-8)
      this.surface.uSunObj.value.copy(SUN_DIR).applyAxisAngle(new THREE.Vector3(0, 1, 0), -rot)
      // The sky's horizon colour as it shows over black space (sky.ts: mix toward warm white, x1.15, times its opacity).
      // Fog, rain and dust: thick enough to swallow the distance, never the outpost in the middle of the view.
      const distM = site?.distM ?? 1000
      const thick = g.planet.airless ? 0 : (-Math.log(1 - a.murk) / distM) * near
      this.surface.uHazeDensity.value = this.surface.uHazeDensity.value * (1 + (a.clear - 1) * near) + thick
      this.surface.uFrost.value = a.frost * near
      this.surface.uWet.value = a.wet * near
      this.surface.uHazeColor.value.copy(atm).lerp(new THREE.Color(1, 0.95, 0.88), 0.35).multiplyScalar(1.15 * Math.max(u.uAlpha.value, 0.5))
      // Under an overcast the far ground fades into the cloud's grey, not a sunny horizon.
      this.surface.uHazeColor.value.lerp(u.uCloudCol.value.clone().multiplyScalar(0.7), 0.85 * u.uCloud.value)
      const se = up.dot(SUN_DIR)
      u.uMurk.value = g.planet.airless ? 0 : a.murk * near
      const hc = u.uMurkCol.value.copy(this.surface.uHazeColor.value).multiplyScalar((0.45 + 0.65 * THREE.MathUtils.smoothstep(se, -0.05, 0.6)) * THREE.MathUtils.smoothstep(se, -0.18, 0.12))
      // The haze shaders mix finished screen colours; three.js expects a linear one here.
      this.fog.color.setRGB(hc.r, hc.g, hc.b, THREE.SRGBColorSpace)
      // Squared-exponential fog, set to match the ground's haze at the distance of the site.
      const deep = thick * distM
      this.fog.density = deep > 0.002 ? Math.sqrt(deep) / this.km(distM / 1000) : 0
    }
  }

  /** The region under the camera when it is low enough to see weather there, or null. */
  get groundTile(): { col: number; row: number } | null {
    if (this.cine || this.cameraAltKm > 60) return null
    const t = this.controls.target
    // Looking at something on the ground; otherwise straight down from the camera.
    const p = t.lengthSq() > 0.8 && t.lengthSq() < 1.2 ? t : this.camera.position
    if (this.focus.kind === 'ship' || (this.focus.kind === 'unit' && !isOblique(this.focus))) return null
    const { lat, lon } = latLonFromDir(p.x, p.y, p.z)
    return Terrain.tileAt(lat, lon - this.planetGroup.rotation.y)
  }

  /** Clouds, rain and dust for this frame, and where the ground weather is drawn. */
  private weatherSite(realDt: number): { site: Site | null; wx: Weather | null } {
    const g = this.game
    const c = this.camera.position
    const target = this.controls.target
    const onGround = target.lengthSq() > 0.8 && target.lengthSq() < 1.2 && !this.targetInFlight
    const altKm = onGround ? c.distanceTo(target) * g.planet.radiusKm : this.cameraAltKm
    // From above, clouds ride over the map; data layers keep only a hint of them.
    const high = THREE.MathUtils.smoothstep(altKm, 26, 160)
    const layer = this.mapMode === 'terrain' ? 0.8 : this.mapMode === 'weather' ? 0.4 : 0.16
    const rot = this.planetGroup.rotation.y
    this.clouds.update(realDt, high * layer, SUN_DIR, SUN_DIR.clone().applyAxisAngle(Y_AXIS, -rot))
    const at = this.groundTile
    const wx = at ? weatherAt(g, at.col, at.row) : null
    let site: Site | null = null
    if (at && altKm < 26) {
      const point = onGround ? target.clone() : c.clone().normalize().multiplyScalar(c.length() - this.km(altKm))
      const { up, north, east } = localFrame(point)
      // Units are looked at from a little above their feet.
      if (onGround) point.setLength(point.length() - this.km(0.02))
      site = {
        point, up, north, east, unit: this.km(0.001), camera: c, forward: this.camera.getWorldDirection(new THREE.Vector3()),
        distM: Math.max(60, altKm * 1000), day: THREE.MathUtils.smoothstep(up.dot(SUN_DIR), -0.12, 0.25),
      }
    }
    const kind = wx?.kind
    // Specks on the lens stand for a particle storm: there is nothing else to see of one.
    const falls = kind?.precip ?? (kind?.id === 'particles' ? 'hits' : undefined)
    const amount = kind && wx ? (kind.precip ? (kind.rate ?? 0.5) * (0.45 + 0.55 * wx.k) : 0.05 + 0.1 * wx.k) : 0
    const dustCol = kind?.tint ? new THREE.Color(...kind.tint) : new THREE.Color(...g.planet.palette.atmosphere)
    this.precip.update(site, falls, amount, wx, this.wxDt, realDt, dustCol)
    const px = this.renderer.domElement.height / (2 * Math.tan((this.camera.fov * DEG) / 2))
    this.devils.update(site, kind?.id === 'devils' ? wx!.k : 0, wx, this.wxDt, realDt, px, dustCol)
    return { site, wx }
  }

  /**
   * Point the sun's shadow box at what the camera is looking at when it is
   * close to the ground, sized to the view. Everything is at true scale (one
   * unit = one planet radius), so the box and the light sit a few km from the
   * site rather than out in space, which keeps the shadow map's depth sharp.
   * From high up there is nothing worth a shadow: the box is parked on the
   * far side of the sun-lit hemisphere where it catches nothing.
   */
  private syncShadows(): void {
    const light = this.sunLight
    const sh = light.shadow
    const cam = sh.camera
    const target = this.controls.target
    const ground = target.length() > 0.9 && target.length() < 1.1
    const d = this.camera.position.distanceTo(target)
    const craft = this.craftInView()
    if (craft) {
      this.craftSlack = aimAtCraft(light, SUN_DIR, craft.at, craft.r)
      this.shadowParked = false
      return
    }
    if (!ground || d > this.km(25)) {
      // The sun can move (tidally locked worlds): keep the light on it even with shadows parked.
      light.position.copy(SUN_DIR).multiplyScalar(50)
      if (!this.shadowParked) {
        light.target.position.set(0, 0, 0)
        cam.left = cam.bottom = -1e-6
        cam.right = cam.top = 1e-6
        cam.near = 0
        cam.far = 1e-6
        cam.updateProjectionMatrix()
        this.shadowParked = true
      }
      return
    }
    this.shadowParked = false
    // Half-width of the box: what is on screen around the target, at least half a km.
    const half = Math.max(this.km(0.5), d * 1.1)
    // Snap the centre to shadow-map texels so edges don't crawl as the camera moves.
    const texel = (2 * half) / sh.mapSize.x
    const c = target.clone()
    light.position.copy(c).addScaledVector(SUN_DIR, this.km(4))
    light.target.position.copy(c)
    light.target.updateMatrixWorld()
    light.updateMatrixWorld()
    void texel
    cam.left = cam.bottom = -half
    cam.right = cam.top = half
    cam.near = 0
    cam.far = this.km(8)
    cam.updateProjectionMatrix()
    sh.bias = -0.0005
    sh.normalBias = this.km(0.004)
  }

  /** What flies in orbit and is close enough to show its own shadows (high quality only), or null. */
  private craftInView(): { at: THREE.Vector3; r: number } | null {
    let craft: THREE.Object3D | undefined, look: OrbitLook | undefined
    const f = this.focus
    if (this.arrival || (this.cine ? this.cine.t < CINE.cut : f.kind === 'ship')) { craft = this.ship.group; look = this.shipLook }
    else if (!this.cine && f.kind === 'unit' && f.key.startsWith('sat:')) {
      const v = this.sats.get(f.key.slice(4))
      craft = v?.group
      look = v?.look
    }
    if (!craft?.visible || !look?.on) return null
    const at = craft.position, r = look.radius
    return this.pixels(r * 2, this.camera.position.distanceTo(at)) > CRAFT_SHADOW_PX ? { at, r } : null
  }

  /** Sun, planet light and shadows on what flies in orbit; last, once the camera stands still for this frame. */
  private lightCraft(): void {
    this.camera.updateMatrixWorld()
    this.groundShine.copy(this.groundColor).multiply(this.sunLight.color).multiplyScalar((this.light.sun / Math.PI) * GROUND_SHINE)
    const one = (o: THREE.Object3D, look: OrbitLook) => {
      if (!o.visible) return
      look.update(SUN_DIR, this.groundShine)
      look.syncShadow(this.sunLight, this.camera, this.craftSlack)
    }
    one(this.ship.group, this.shipLook)
    for (const v of this.sats.values()) one(v.group, v.look)
  }

  /**
   * Whether each recon team is drawn, decided after the camera has moved this
   * frame: deciding it before, against last frame's camera, made the figures
   * blink in and out whenever the camera follows a site across a fast-turning planet.
   */
  private teamVisibility(): void {
    for (const v of this.missions.values()) {
      if (!v.team) continue
      const wp = this.planetGroup.localToWorld(v.obj.position.clone())
      const dist = this.camera.position.distanceTo(wp)
      const hidden = this.occluded(wp.multiplyScalar(1 + this.km(0.02)))
      // Only drawn once a figure would be a couple of pixels tall.
      v.team.group.visible = !hidden && this.pixels(this.km(FIGURE_HEIGHT_M / 1000), dist) > 2
    }
  }

  private mareSpot = { key: '', v: 0 }
  /** How far onto a dark basalt plain the camera is (moon-like worlds), measured again every tenth of a degree. */
  private mareUnder(lat: number, lon: number): number {
    const key = `${(lat / DEG).toFixed(1)},${(lon / DEG).toFixed(1)}`
    if (this.mareSpot.key !== key) this.mareSpot = { key, v: this.game.terrain.mareAt(...dirFromLatLon(lat, lon)) }
    return this.mareSpot.v
  }

  /** Floodlights over the nearest recon team that is working in the dark. */
  private syncWorkLights(): void {
    const n = this.nearestNightTeam
    if (!n || !n.v.team) {
      this.siteFlood.intensity = this.teamFlood.intensity = 0
      return
    }
    const grp = n.v.team.group
    grp.updateMatrixWorld()
    const toWorld = (x: number, y: number, z: number) => grp.localToWorld(new THREE.Vector3(x, y, z))
    // Lander mast: about 30 m up, lighting a couple of hundred metres round the lander.
    const lander = grp.worldToLocal(this.planetGroup.localToWorld(n.v.obj.position.clone()))
    this.siteFlood.position.copy(toWorld(lander.x, lander.y + 30, lander.z))
    this.siteFlood.distance = this.km(0.22)
    this.siteFlood.intensity = 2.2 * n.night
    // Over the team, wherever the search has taken them.
    const c = n.v.team.centroid(new THREE.Vector2())
    this.teamFlood.position.copy(toWorld(c.x, n.v.team.ground(c.x, c.y) + 25, c.y))
    this.teamFlood.distance = this.km(0.15)
    this.teamFlood.intensity = 1.6 * n.night
  }

  /**
   * Stand a building cluster on the terrain face under a region's centre,
   * tilted with it and lifted half a metre, so foundations and roads sit on the
   * ground instead of sinking into it where the face slopes or lies higher
   * than the height field's value at the centre.
   */
  private placeOnGround(group: THREE.Group, col: number, row: number): void {
    const { point, normal } = this.tileGround(col, row)
    group.position.copy(point).addScaledVector(normal, this.km(0.0005))
    group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal)
  }

  /** The terrain mesh face under a tile's centre: where to stand things that are flat on the ground. */
  private tileGround(col: number, row: number): { point: THREE.Vector3; normal: THREE.Vector3 } {
    const point = this.tileSurface(col, row)
    const dir = point.clone().normalize()
    let normal = dir.clone()
    if (this.planetMesh) {
      this.surfaceRay.set(dir.clone().multiplyScalar(1.2), dir.clone().negate())
      const hit = this.surfaceRay.intersectObject(new THREE.Mesh(this.planetMesh.geometry, this.planetMesh.material))[0]
      if (hit?.face) normal = hit.face.normal.clone().normalize()
    }
    return { point, normal }
  }

  /** SOS markers where crash survivors are waiting. */
  private syncStranded(): void {
    const list = this.game.state.stranded ?? []
    const live = new Set<number>()
    for (const st of list) {
      live.add(st.id)
      const n = st.crew + st.colonists
      const key = `${n}/${st.robots}`
      let v = this.strandedMarks.get(st.id)
      if (!v || v.key !== key) {
        if (v) this.planetGroup.remove(v.sprite)
        const sprite = makeMarker('risk', n ? `受困 ${n} 人` : `受困機器人 ${st.robots}`, '#ff7a6a')
        sprite.position.copy(this.tileSurface(st.col, st.row))
        this.planetGroup.add(sprite)
        v = { sprite, key }
        this.strandedMarks.set(st.id, v)
      }
      const wp = this.planetGroup.localToWorld(v.sprite.position.clone())
      v.sprite.visible = !this.occluded(wp.multiplyScalar(1 + this.km(0.05)))
    }
    for (const [id, v] of this.strandedMarks) if (!live.has(id)) { this.planetGroup.remove(v.sprite); this.strandedMarks.delete(id) }
  }

  /** Ground routes (lines along the surface) and convoys on the move (markers). */
  private syncNetwork(): void {
    const s = this.game.state
    const live = new Set<number>()
    for (const r of s.routes ?? []) {
      const a = s.bases.find(b => b.id === r.a), b = s.bases.find(x => x.id === r.b)
      if (!a || !b) continue
      live.add(r.id)
      const key = `${r.done ? 1 : 0}${r.cut ? 1 : 0}${Math.round(r.progress * 20)}`
      let v = this.routeLines.get(r.id)
      if (v && v.key === key) continue
      if (v) { this.planetGroup.remove(v.line); v.line.geometry.dispose() }
      // Built part solid, the rest faint; amber when a storm has cut it.
      const n = 64
      const pts: THREE.Vector3[] = []
      const upto = r.done ? n : Math.round(n * r.progress)
      for (let i = 0; i <= n; i++) {
        const p = along(a.col, a.row, b.col, b.row, i / n)
        const r0 = surfaceRadius(heightAt(this.heights, p.lat, p.lon), this.game.planet.radiusKm) + 0.003
        pts.push(new THREE.Vector3(...dirFromLatLon(p.lat, p.lon)).multiplyScalar(r0))
      }
      const geo = new THREE.BufferGeometry().setFromPoints(pts)
      const colors: number[] = []
      const col = new THREE.Color(r.cut ? 0xffb060 : 0xa5edca)
      for (let i = 0; i <= n; i++) {
        const f = i <= upto ? 1 : 0.25
        colors.push(col.r * f, col.g * f, col.b * f)
      }
      geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
      const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.95 }))
      line.renderOrder = 3
      this.planetGroup.add(line)
      this.routeLines.set(r.id, { line, key })
    }
    for (const [id, v] of this.routeLines) if (!live.has(id)) { this.planetGroup.remove(v.line); v.line.geometry.dispose(); this.routeLines.delete(id) }

    const liveC = new Set<number>()
    for (const c of s.convoys ?? []) {
      liveC.add(c.id)
      const key = `${c.adults}/${c.held ? 1 : 0}`
      let v = this.convoyMarks.get(c.id)
      if (!v || v.key !== key) {
        if (v) this.planetGroup.remove(v.sprite)
        const label = c.kind === 'pioneer' ? `拓荒隊 ${c.adults} 人` : `車隊 ${c.adults} 人`
        const sprite = makeMarker(c.kind === 'pioneer' ? 'person' : 'staff', label, c.held ? '#ffb060' : '#a5edca')
        this.planetGroup.add(sprite)
        v = { sprite, key }
        this.convoyMarks.set(c.id, v)
      }
      const p = convoyPos(c)
      v.sprite.position.copy(this.surfacePoint(dirFromLatLon(p.lat, p.lon))).multiplyScalar(1 + this.km(0.3))
      const wp = this.planetGroup.localToWorld(v.sprite.position.clone())
      v.sprite.visible = !this.occluded(wp)
    }
    for (const [id, v] of this.convoyMarks) if (!liveC.has(id)) { this.planetGroup.remove(v.sprite); this.convoyMarks.delete(id) }
  }

  /** Satellites in their own orbits, each with a model, an icon label and a faint orbit line. */
  private syncSatellites(): void {
    const g = this.game
    const s = g.state
    const live = new Set(s.ship.facilities)
    for (const id of live) {
      let v = this.sats.get(id)
      if (!v) {
        const o = SAT_ORBITS[id] ?? { altKm: 3000, incDeg: 20, raanDeg: 30 * this.sats.size, u0: this.sats.size, color: '#9fe3ff' }
        const orbit: Orbit = { altKm: o.altKm, inc: o.incDeg * DEG, raan: o.raanDeg * DEG, u0: o.u0 }
        const group = buildSatellite(id)
        group.scale.setScalar(this.km(SAT_KM * (id === 'shipyard' ? 3 : id === 'refinery' ? 2.4 : 1)))
        this.scene.add(group)
        const name = g.tier.orbital.find(x => x.id === id)?.name ?? id
        const marker = makeMarker('orbit', name, o.color)
        this.scene.add(marker)
        const pts: THREE.Vector3[] = []
        for (let i = 0; i <= 192; i++) pts.push(new THREE.Vector3(...orbitPositionAtU(g.planet, orbit, (i / 192) * Math.PI * 2)))
        const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: o.color, transparent: true, opacity: 0.18, depthWrite: false }))
        this.scene.add(line)
        v = { group, marker, line, orbit, look: new OrbitLook(group) }
        v.look.wear(this.quality === 'high')
        this.sats.set(id, v)
      }
      // The shipyard flies alongside the ark, a little behind it in the same orbit.
      const yard = id === 'shipyard'
      const p = new THREE.Vector3(...orbitPosition(g.planet, yard ? s.orbit : v.orbit, yard ? s.t - 25 : s.t))
      const ahead = new THREE.Vector3(...orbitPosition(g.planet, yard ? s.orbit : v.orbit, (yard ? s.t - 25 : s.t) + 60))
      if (yard) {
        v.line.visible = false
      }
      v.group.position.copy(p)
      v.group.up.copy(p).normalize()
      v.group.lookAt(ahead)
      if (yard) {
        setYardProgress(v.group, yardProgress(g))
        setYardMiner(v.group, s.mining?.ships.some(x => x.at === 'yard') ? 1 : s.yard?.job?.what === 'miner' ? s.yard.job.p ?? 0 : 0)
      }
      if (id === 'refinery') setRefineryBoxes(v.group, Object.values(s.mining?.pile ?? {}).reduce((a, n) => a + n, 0) / 1000)
      v.marker.position.copy(p)
      const dist = this.focusDist(`sat:${id}`) ?? this.camera.position.distanceTo(p)
      const followed = this.focus.kind === 'unit' && this.focus.key === `sat:${id}`
      v.group.visible = !this.tooSmall(yard ? SAT_KM * 24 : SAT_KM * 5, dist)
      v.marker.visible = !followed && this.pixels(this.km(SAT_KM * 3), dist) < ICON_BELOW_PX * 2 && !this.occluded(p)
    }
    for (const [id, v] of this.sats) {
      if (live.has(id)) continue
      this.scene.remove(v.group, v.marker, v.line)
      this.sats.delete(id)
    }
  }

  /** Rebuild the ark's module sections when a refit changes them. */
  private syncShipModules(): void {
    const ids = this.game.state.ship.modules ?? []
    const key = ids.join(',')
    if (this.shipMods?.key === key) return
    if (this.shipMods) this.ship.group.remove(this.shipMods.group)
    const group = buildModules(ids, id => MODULE_MAP.get(id)?.slots ?? 1)
    this.ship.group.add(group)
    this.shipMods = { key, group }
    this.shipLook.wear(this.quality === 'high')
  }

  /** Field finds from recon teams (hidden once a base sits on top). */
  private syncFinds(): void {
    const s = this.game.state
    const live = new Set<string>()
    for (const f of s.finds ?? []) {
      if (this.game.baseAt(f.col, f.row)) continue
      const k = `${f.col},${f.row}`
      live.add(k)
      let sp = this.findMarks.get(k)
      if (!sp) {
        const info = FIND_INFO[f.kind]
        sp = makeMarker(info.icon, this.game.loc(info.name), info.color)
        sp.scale.multiplyScalar(0.8)
        const { lat, lon } = Terrain.center(f.col, f.row)
        sp.position.copy(this.surfacePoint(dirFromLatLon(lat, lon))).multiplyScalar(1 + this.km(0.3))
        this.planetGroup.add(sp)
        this.findMarks.set(k, sp)
      }
      sp.visible = !this.occluded(this.planetGroup.localToWorld(sp.position.clone()))
    }
    for (const [k, sp] of this.findMarks) if (!live.has(k)) { this.planetGroup.remove(sp); this.findMarks.delete(k) }
  }

  /** Landing-site layer: the advisor's best sites as numbered landing badges. */
  private syncRanks(): void {
    const live = new Set<string>()
    if (this.mapMode === 'site') {
      this.recommended.forEach((r, i) => {
        const k = `${r.col},${r.row}|${i + 1}|${r.grade}`
        live.add(k)
        let sp = this.rankMarks.get(k)
        if (!sp) {
          sp = makeMarker('target', `${r.grade} 級降落點`, '#ffd26a', String(i + 1))
          sp.scale.multiplyScalar(0.85)
          sp.position.copy(this.tileSurface(r.col, r.row)).multiplyScalar(1 + this.km(0.05))
          this.planetGroup.add(sp)
          this.rankMarks.set(k, sp)
        }
        sp.visible = !this.occluded(this.planetGroup.localToWorld(sp.position.clone()))
      })
    }
    for (const [k, sp] of this.rankMarks) if (!live.has(k)) { this.planetGroup.remove(sp); this.rankMarks.delete(k) }
  }

  /**
   * Several markers on one 區域 (a base, a find, a landing badge, a lander…)
   * would draw on top of each other: stack them upward into a short column,
   * icons aligned, each keeping its own label.
   */
  private stackPins(): void {
    const s = this.game.state
    const groups = new Map<string, THREE.Sprite[]>()
    const add = (col: number, row: number, sp: THREE.Sprite | undefined) => {
      if (!sp) return
      sp.center.y = 0.5
      if (!sp.visible) return
      const k = `${col},${row}`
      const list = groups.get(k)
      if (list) list.push(sp)
      else groups.set(k, [sp])
    }
    // Bottom to top: what is there now first, then what could be.
    for (const b of s.bases) add(b.col, b.row, this.bases.get(b.id)?.label)
    for (const b of s.bases) for (const a of b.annexes ?? []) add(a.col, a.row, this.annexVis.get(a.id)?.label)
    for (const st of s.stranded ?? []) add(st.col, st.row, this.strandedMarks.get(st.id)?.sprite)
    for (const m of s.missions) if (m.phase === 'surface') add(m.col, m.row, this.missions.get(m.id)?.marker)
    for (const [k, sp] of this.findMarks) { const [c, r] = k.split(',').map(Number); add(c, r, sp) }
    for (const [k, sp] of this.rankMarks) { const [c, r] = k.split('|')[0].split(',').map(Number); add(c, r, sp) }
    for (const list of groups.values()) {
      if (list.length < 2) continue
      // Sprite heights differ (finds and badges are drawn smaller), so stack in screen units.
      const h0 = list[0].scale.y
      let below = 0
      for (const sp of list) {
        const h = sp.scale.y
        sp.center.y = (h0 / 2 - below) / h
        below += h * 1.08
      }
    }
  }

  // ── Tile outlines (crisp at any zoom, unlike the overlay texture) ──────

  private syncOutlines(): void {
    const s = this.game.state
    const want = new Map<string, number>()
    // Terrain view: only the selected tile is outlined.
    if (this.mapMode !== 'terrain') {
    for (const b of s.bases) want.set(`${b.col},${b.row}`, 0x64ffc8)
    for (const b of s.bases) for (const a of b.annexes ?? []) want.set(`${a.col},${a.row}`, a.cut ? 0xffb060 : 0x2f9c72)
    for (const m of s.missions) if (!want.has(`${m.col},${m.row}`)) want.set(`${m.col},${m.row}`, 0xffd25a)
    for (const st of s.stranded ?? []) want.set(`${st.col},${st.row}`, 0xff5a4a)
    if (this.mapMode === 'site') for (const r of this.recommended) if (!want.has(`${r.col},${r.row}`)) want.set(`${r.col},${r.row}`, 0xffb43c)
    }
    if (this.selected) want.set(`${this.selected.col},${this.selected.row}`, 0xffffff)
    this.syncNearGrid()
    for (const [k, line] of this.outlines) {
      const c = want.get(k)
      if (c === undefined) {
        this.selection.remove(line)
        line.geometry.dispose()
        this.outlines.delete(k)
      } else (line.material as THREE.LineBasicMaterial).color.setHex(c)
    }
    for (const [k, c] of want) {
      if (this.outlines.has(k)) continue
      const [col, row] = k.split(',').map(Number)
      const line = this.tileOutline(col, row, c)
      this.selection.add(line)
      this.outlines.set(k, line)
    }
  }

  /** Terrain view: grid lines around the selected tile that fade out with distance. */
  private syncNearGrid(): void {
    const sel = this.mapMode === 'terrain' ? this.selected : null
    const key = sel ? `${sel.col},${sel.row}` : ''
    if (this.nearGrid?.key === key) return
    if (this.nearGrid) {
      this.selection.remove(this.nearGrid.obj)
      this.nearGrid.obj.geometry.dispose()
      ;(this.nearGrid.obj.material as THREE.Material).dispose()
      this.nearGrid = null
    }
    if (!sel) return
    const R = 3.2 // fade radius in tiles
    const N = 4 // lines on each side
    const step = 5 * DEG
    const cc = sel.col + 0.5, cr = sel.row + 0.5
    const pos: number[] = [], col: number[] = []
    const point = (c: number, r: number) => {
      const la = (90 - r * 5) * DEG, lo = c * step
      const rad = surfaceRadius(heightAt(this.heights, la, lo), this.game.planet.radiusKm) + 0.002
      return new THREE.Vector3(...dirFromLatLon(la, lo)).multiplyScalar(rad)
    }
    const alpha = (c: number, r: number) => {
      const d = Math.hypot((c - cc) * Math.max(0.3, Math.cos((90 - r * 5) * DEG)), r - cr)
      const t = Math.max(0, 1 - d / R)
      return 0.55 * t * t
    }
    const seg = (c0: number, r0: number, c1: number, r1: number) => {
      const n = 8
      for (let i = 0; i < n; i++) {
        const a = [c0 + (c1 - c0) * (i / n), r0 + (r1 - r0) * (i / n)]
        const b = [c0 + (c1 - c0) * ((i + 1) / n), r0 + (r1 - r0) * ((i + 1) / n)]
        const aa = alpha(a[0], a[1]), ab = alpha(b[0], b[1])
        if (aa <= 0 && ab <= 0) continue
        if (a[1] < 0 || b[1] > TILE_ROWS || a[1] > TILE_ROWS || b[1] < 0) continue
        pos.push(...point(a[0], a[1]).toArray(), ...point(b[0], b[1]).toArray())
        col.push(1, 1, 1, aa, 1, 1, 1, ab)
      }
    }
    const rLo = Math.max(0, sel.row - N), rHi = Math.min(TILE_ROWS, sel.row + 1 + N)
    for (let c = sel.col - N; c <= sel.col + 1 + N; c++) seg(c, rLo, c, rHi)
    for (let r = rLo; r <= rHi; r++) if (r > 0 && r < TILE_ROWS) seg(sel.col - N, r, sel.col + 1 + N, r)
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4))
    const obj = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }))
    obj.renderOrder = 2
    this.selection.add(obj)
    this.nearGrid = { key, obj }
  }

  private tileOutline(col: number, row: number, color: number): THREE.Line {
    const step = (5 * Math.PI) / 180
    const lat0 = (90 - row * 5) * DEG, lat1 = lat0 - step
    const lon0 = col * step, lon1 = lon0 + step
    const pts: THREE.Vector3[] = []
    const edge = (la0: number, lo0: number, la1: number, lo1: number) => {
      for (let i = 0; i < 12; i++) {
        const t = i / 12
        const la = la0 + (la1 - la0) * t, lo = lo0 + (lo1 - lo0) * t
        const r = surfaceRadius(heightAt(this.heights, la, lo), this.game.planet.radiusKm) + 0.0025
        pts.push(new THREE.Vector3(...dirFromLatLon(la, lo)).multiplyScalar(r))
      }
    }
    edge(lat0, lon0, lat0, lon1)
    edge(lat0, lon1, lat1, lon1)
    edge(lat1, lon1, lat1, lon0)
    edge(lat1, lon0, lat0, lon0)
    const line = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.9 }))
    line.renderOrder = 3
    return line
  }

  // ── Overlay ─────────────────────────────────────────────────────────────

  private fogSmall?: HTMLCanvasElement
  private fogBig?: HTMLCanvasElement
  private fogSig = NaN
  private wispData?: Float32Array

  /** The temperature map shows the hour of the day, or whole-day averages once days fly past faster than it is redrawn. */
  hourly = true
  private lastOverlayT = 0
  private heat?: HTMLCanvasElement

  private drawOverlay(): void {
    const g = this.game
    const s = g.state
    const ctx = this.overlay.canvas.getContext('2d')!
    const cw = OVERLAY_W / TILE_COLS, ch = OVERLAY_H / TILE_ROWS
    ctx.clearRect(0, 0, OVERLAY_W, OVERLAY_H)
    this.recommended = topSites(g, 5)
    if (this.bareOverlay) {
      this.drawFog(ctx)
      this.overlay.texture.needsUpdate = true
      return
    }
    for (let row = 0; row < TILE_ROWS; row++) {
      for (let col = 0; col < TILE_COLS; col++) {
        const i = row * TILE_COLS + col
        const scan = s.scan[i]
        const x = col * cw, y = row * ch
        // Unscanned and barely scanned land is fogged below, with soft edges.
        if (scan <= 0 && !this.seesAll) continue
        if (this.mapMode === 'temperature') continue // drawn below, without steps between regions
        if (this.mapMode !== 'terrain') {
          const v = g.tileView(col, row)
          let c = ''
          if (this.mapMode === 'site') {
            const a = assessSite(g, col, row)
            if (!a || a.blockers.length) { ctx.fillStyle = 'rgba(120,30,40,0.45)'; ctx.fillRect(x, y, cw, ch); continue }
            c = a.grade === 'A' ? 'rgb(255,214,90)' : a.grade === 'B' ? 'rgb(150,210,120)' : a.grade === 'C' ? 'rgb(70,110,120)' : 'rgb(30,40,60)'
          } else if (this.mapMode === 'ice') c = ramp(v.ice ?? 0, [20, 40, 80], [120, 220, 255])
          else if (this.mapMode === 'metal') c = ramp(v.metal ?? 0, [40, 30, 20], [255, 190, 60])
          else if (this.mapMode === 'shell') c = ramp(1 - ((v.shellKm ?? 40) - 3) / 30, [20, 30, 70], [255, 160, 90])
          else if (this.mapMode === 'carbon') c = ramp(v.carbon ?? 0, [30, 25, 20], [230, 120, 80])
          else if (this.mapMode === 'flow') c = v.liquid ? 'rgb(10,30,60)' : ramp(v.flow ?? 0, [20, 30, 40], [120, 230, 255])
          else if (this.mapMode === 'sun') {
            const sun = v.sun ?? 0
            c = v.habitable ? ramp(0.5 + sun * 1.9, [60, 150, 170], [150, 235, 140])
              : sun > 0 ? ramp(sun, [200, 110, 50], [255, 220, 120]) : ramp(-sun, [40, 60, 120], [10, 15, 45])
          }
          else if (this.mapMode === 'light') {
            // Half the time in the sun is ordinary; what matters is how far a ridge gets beyond that, and where it is dark for good.
            const lit = v.lit ?? 0.5
            c = lit < 0.5 ? ramp(lit * 2, [8, 10, 40], [90, 100, 130]) : ramp((lit - 0.5) / 0.36, [90, 100, 130], [255, 226, 130])
          }
          else if (this.mapMode === 'wind') c = ramp(v.wind ?? 0, [25, 35, 45], [200, 245, 255])
          else if (this.mapMode === 'weather') {
            const wx = weatherAt(g, col, row)
            c = wx.storm || (wx.kind.fly !== undefined && wx.k > wx.kind.fly) ? 'rgb(255,90,80)'
              : wx.work < 0.985 ? ramp((1 - wx.work) / 0.25, [205, 200, 130], [255, 170, 60]) : ramp((wx.work - 0.985) / 0.08, [80, 150, 120], [110, 235, 160])
          }
          else if (this.mapMode === 'depth') c = depthColor(v.shallowKm ?? 6)
          else if (this.mapMode === 'current') c = ramp((v.curMs ?? 0) / 0.6, [18, 60, 80], [255, 140, 90])
          else if (this.mapMode === 'survey') c = v.surveyed ? 'rgb(80,255,170)' : `rgb(${Math.round(60 + 120 * scan)},${Math.round(80 + 80 * scan)},120)`
          ctx.fillStyle = c.replace('rgb', 'rgba').replace(')', `,${this.mapMode === 'survey' ? (v.surveyed ? 0.55 : 0.25) : 0.6})`)
          ctx.fillRect(x, y, cw, ch)
        }
      }
    }
    if (this.mapMode === 'temperature') this.drawHeat(ctx)
    if (!this.seesAll) this.drawFog(ctx)
    // Grid every tile, faint (data layers only: the plain terrain view stays clean).
    if (this.mapMode !== 'terrain') {
    ctx.strokeStyle = 'rgba(255,205,160,0.10)'
    ctx.lineWidth = 1
    ctx.beginPath()
    for (let c = 0; c <= TILE_COLS; c++) { ctx.moveTo(c * cw, 0); ctx.lineTo(c * cw, OVERLAY_H) }
    for (let r = 0; r <= TILE_ROWS; r++) { ctx.moveTo(0, r * ch); ctx.lineTo(OVERLAY_W, r * ch) }
    ctx.stroke()
    }
    if (g.terrain.tidal) this.drawTwilightBand(ctx)
    if (this.mapMode === 'depth') this.drawMoorLine(ctx)
    if (this.mapMode === 'current') this.drawCurrents(ctx)
    if (g.terrain.ocean) this.drawSeaTracks(ctx)
    // Dust storms (as observed) and where they are forecast to be.
    const ahead = g.stormLead
    const ell = (lat: number, lon: number, r: number) => {
      const cx = (lon / (Math.PI * 2)) * OVERLAY_W
      const cy = ((Math.PI / 2 - lat) / Math.PI) * OVERLAY_H
      const rx = (r / (Math.PI * 2)) * OVERLAY_W / Math.max(0.3, Math.cos(lat))
      const ry = (r / Math.PI) * OVERLAY_H
      return { cx, cy, rx: Math.min(OVERLAY_W, rx), ry }
    }
    const ice = g.terrain.iceShell || g.terrain.methaneSea || g.terrain.ocean
    for (const o of s.stormObs ?? []) {
      if (o.global) continue
      const now = g.predictStorm(o, s.t)
      const fut = g.predictStorm(o, s.t + ahead * g.solSeconds)
      const a = ell(now.lat, now.lon, now.radius)
      const b = ell(fut.lat, fut.lon, fut.radius)
      for (const dx of [-OVERLAY_W, 0, OVERLAY_W]) {
        ctx.fillStyle = ice ? 'rgba(170,210,240,0.12)' : 'rgba(210,150,90,0.12)'
        ctx.strokeStyle = ice ? 'rgba(190,230,255,0.8)' : 'rgba(255,190,120,0.75)'
        ctx.lineWidth = 3
        ctx.setLineDash([])
        ctx.beginPath(); ctx.ellipse(a.cx + dx, a.cy, a.rx, a.ry, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke()
        ctx.strokeStyle = ice ? 'rgba(190,230,255,0.45)' : 'rgba(255,190,120,0.45)'
        ctx.lineWidth = 2
        ctx.setLineDash([10, 8])
        ctx.beginPath(); ctx.ellipse(b.cx + dx, b.cy, b.rx, b.ry, 0, 0, Math.PI * 2); ctx.stroke()
        // Drift arrow.
        ctx.setLineDash([])
        ctx.beginPath(); ctx.moveTo(a.cx + dx, a.cy); ctx.lineTo(b.cx + dx, b.cy); ctx.stroke()
        const ang = Math.atan2(b.cy - a.cy, b.cx - a.cx)
        ctx.beginPath()
        ctx.moveTo(b.cx + dx, b.cy)
        ctx.lineTo(b.cx + dx - 10 * Math.cos(ang - 0.5), b.cy - 10 * Math.sin(ang - 0.5))
        ctx.moveTo(b.cx + dx, b.cy)
        ctx.lineTo(b.cx + dx - 10 * Math.cos(ang + 0.5), b.cy - 10 * Math.sin(ang + 0.5))
        ctx.stroke()
      }
    }
    ctx.setLineDash([])
    this.overlay.texture.needsUpdate = true
  }

  /** Ocean worlds: the edge of the water shallow enough to moor in. */
  private drawMoorLine(ctx: CanvasRenderingContext2D): void {
    const g = this.game, cw = OVERLAY_W / TILE_COLS, ch = OVERLAY_H / TILE_ROWS
    const moor = (c: number, r: number) => {
      if (r < 0 || r >= TILE_ROWS) return false
      const v = g.tileView((c + TILE_COLS) % TILE_COLS, r)
      return v.shallowKm !== undefined && v.shallowKm <= MOOR_KM
    }
    ctx.strokeStyle = 'rgba(255,226,150,0.95)'
    ctx.lineWidth = 2
    ctx.beginPath()
    for (let r = 0; r < TILE_ROWS; r++) for (let c = 0; c < TILE_COLS; c++) {
      if (!moor(c, r)) continue
      const x = c * cw, y = r * ch
      if (!moor(c, r - 1)) { ctx.moveTo(x, y); ctx.lineTo(x + cw, y) }
      if (!moor(c, r + 1)) { ctx.moveTo(x, y + ch); ctx.lineTo(x + cw, y + ch) }
      if (!moor(c - 1, r)) { ctx.moveTo(x, y); ctx.lineTo(x, y + ch) }
      if (!moor(c + 1, r)) { ctx.moveTo(x + cw, y); ctx.lineTo(x + cw, y + ch) }
    }
    ctx.stroke()
  }

  /** Ocean worlds: which way the water runs in each scanned region. */
  private drawCurrents(ctx: CanvasRenderingContext2D): void {
    const g = this.game, cw = OVERLAY_W / TILE_COLS, ch = OVERLAY_H / TILE_ROWS
    ctx.strokeStyle = 'rgba(235,250,255,0.85)'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    for (let r = 0; r < TILE_ROWS; r++) for (let c = 0; c < TILE_COLS; c++) {
      const v = g.tileView(c, r)
      if (v.curMs === undefined || v.curDeg === undefined) continue
      const a = (v.curDeg - 90) * DEG, l = Math.min(1, 0.25 + v.curMs / 0.5) * ch * 0.42
      const x = (c + 0.5) * cw, y = (r + 0.5) * ch
      arrow(ctx, x - Math.cos(a) * l, y - Math.sin(a) * l, x + Math.cos(a) * l, y + Math.sin(a) * l, 5)
    }
    ctx.stroke()
  }

  /** Ocean worlds: eddies close enough to have been seen, where a drifting outpost is being carried, and the course of one under way. */
  private drawSeaTracks(ctx: CanvasRenderingContext2D): void {
    const g = this.game, s = g.state, cw = OVERLAY_W / TILE_COLS, ch = OVERLAY_H / TILE_ROWS
    const xy = (lat: number, lon: number): [number, number] => [lon / (Math.PI * 2) * OVERLAY_W, (Math.PI / 2 - lat) / Math.PI * OVERLAY_H]
    ctx.lineWidth = 2.5
    for (const x of s.eddies ?? []) {
      if (!x.said) continue
      const [cx, cy] = xy(x.lat, x.lon), r = 150 / g.planet.radiusKm / Math.PI * OVERLAY_H
      ctx.strokeStyle = x.warm ? 'rgba(255,170,110,0.9)' : 'rgba(130,200,255,0.9)'
      ctx.beginPath()
      for (let i = 0; i <= 40; i++) {
        const a = i / 40 * Math.PI * 4, k = r * (0.2 + 0.8 * i / 40)
        ctx.lineTo(cx + Math.cos(a) * k / Math.max(0.3, Math.cos(x.lat)), cy + Math.sin(a) * k)
      }
      ctx.stroke()
    }
    for (const b of s.bases) {
      const move = b.sea?.move
      const pts = move ? [{ col: move.col, row: move.row }] : b.sea?.adrift ? driftPath(g, b).slice(0, 6) : []
      if (!pts.length) continue
      ctx.strokeStyle = move ? 'rgba(120,255,200,0.95)' : 'rgba(255,110,90,0.95)'
      ctx.setLineDash(move ? [] : [8, 6])
      let [px, py] = xy(b.sea!.lat, b.sea!.lon)
      ctx.beginPath()
      for (const q of pts) {
        let x = (q.col + 0.5) * cw
        const y = (q.row + 0.5) * ch
        // The short way round the map's edge.
        if (x - px > OVERLAY_W / 2) x -= OVERLAY_W
        if (px - x > OVERLAY_W / 2) x += OVERLAY_W
        arrow(ctx, px, py, x, y, 9)
        px = x; py = y
      }
      ctx.stroke()
      ctx.setLineDash([])
    }
  }

  /** A weather satellite watches the air over the whole planet, land the ark has not scanned included. */
  private get seesAll(): boolean {
    return this.game.hasWeatherSat && (this.mapMode === 'temperature' || this.mapMode === 'weather')
  }

  /** Surface temperature now, one reading per region, blended so that fronts and the day's warmth read as shapes. */
  private drawHeat(ctx: CanvasRenderingContext2D): void {
    const g = this.game
    const [lo, hi] = tempSpan(g)
    // One extra column on each side carries the far edge, so the map has no seam at 0° longitude.
    const small = this.heat ??= Object.assign(document.createElement('canvas'), { width: TILE_COLS + 2, height: TILE_ROWS })
    const sx = small.getContext('2d')!
    const img = sx.createImageData(TILE_COLS + 2, TILE_ROWS)
    for (let row = 0; row < TILE_ROWS; row++) for (let x = 0; x < TILE_COLS + 2; x++) {
      const col = (x + TILE_COLS - 1) % TILE_COLS
      const [r, gr, b] = heatColor((surfaceTemp(g, col, row, this.hourly ? 1 : 0) - lo) / (hi - lo))
      img.data.set([r, gr, b, 190], (row * (TILE_COLS + 2) + x) * 4)
    }
    sx.putImageData(img, 0, 0)
    const cw = OVERLAY_W / TILE_COLS
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(small, -cw, 0, OVERLAY_W + 2 * cw, OVERLAY_H)
  }

  /**
   * Fog over land the ark has not scanned: one alpha value per region, scaled
   * up with smoothing and blurred so the edge is a soft mist instead of a
   * staircase of rectangles, then broken up by a fixed wisp pattern.
   */
  private drawFog(ctx: CanvasRenderingContext2D): void {
    const s = this.game.state
    const terrainView = this.bareOverlay || this.mapMode === 'terrain'
    // The fog only changes when the scan does (or the view switches between terrain and data layers):
    // keep the finished layer and redraw it from cache otherwise.
    let sig = terrainView ? 1 : 0
    for (let i = 0; i < s.scan.length; i++) sig = (sig * 31 + Math.round(Math.min(0.5, s.scan[i]) * 40)) | 0
    const big = this.fogBig ??= Object.assign(document.createElement('canvas'), { width: OVERLAY_W, height: OVERLAY_H })
    if (sig === this.fogSig) { ctx.drawImage(big, 0, 0); return }
    this.fogSig = sig
    const MAX = 0.74
    // Fog cover per region, 0–1.
    const cover = (col: number, row: number) => {
      const scan = s.scan[Math.max(0, Math.min(TILE_ROWS - 1, row)) * TILE_COLS + ((col % TILE_COLS) + TILE_COLS) % TILE_COLS]
      return scan <= 0 ? 1 : terrainView && scan < 0.5 ? (0.35 / MAX) * (1 - scan * 2) : 0
    }
    // A finer grid (SUB px per region): cover is interpolated between region centres, and where it is
    // part-way (the edge) a fixed cloud pattern pushes it in or out, so the edge wanders like mist.
    // Fully fogged and fully clear land are left as they are, so the fog never gives away hidden terrain.
    const SUB = 4
    const MW = TILE_COLS * SUB, MH = TILE_ROWS * SUB
    const mid = this.fogSmall ??= Object.assign(document.createElement('canvas'), { width: MW, height: MH })
    const mx = mid.getContext('2d')!
    const img = mx.createImageData(MW, MH)
    const wisp = this.wisps(MW, MH)
    for (let y = 0; y < MH; y++) {
      const v = (y + 0.5) / SUB - 0.5
      const r0 = Math.floor(v), ty = v - r0
      for (let x = 0; x < MW; x++) {
        const u = (x + 0.5) / SUB - 0.5
        const c0 = Math.floor(u), tx = u - c0
        const top = cover(c0, r0) + (cover(c0 + 1, r0) - cover(c0, r0)) * tx
        const bot = cover(c0, r0 + 1) + (cover(c0 + 1, r0 + 1) - cover(c0, r0 + 1)) * tx
        const f = top + (bot - top) * ty
        const edge = 4 * f * (1 - f)
        const g = Math.max(0, Math.min(1, f + (wisp[y * MW + x] - 0.5) * 0.9 * edge))
        const o = (y * MW + x) * 4
        img.data[o] = 4; img.data[o + 1] = 8; img.data[o + 2] = 16
        img.data[o + 3] = Math.round(g * MAX * 255)
      }
    }
    mx.putImageData(img, 0, 0)
    // Scale up with smoothing and a light blur so nothing of the pixel grid shows.
    const bx = big.getContext('2d')!
    bx.clearRect(0, 0, OVERLAY_W, OVERLAY_H)
    bx.imageSmoothingEnabled = true
    bx.imageSmoothingQuality = 'high'
    bx.filter = `blur(${Math.round(OVERLAY_W / MW)}px)`
    // The blur would thin the fog at the canvas edges, a pale streak over the pole at 0° longitude:
    // draw a copy running over every edge, the neighbouring turn of the globe east and west.
    const wide = Object.assign(document.createElement('canvas'), { width: MW + 2 * SUB, height: MH + 2 * SUB })
    const wx = wide.getContext('2d')!
    for (const x of [SUB - MW, SUB, SUB + MW]) {
      wx.drawImage(mid, 0, 0, MW, 1, x, 0, MW, SUB)
      wx.drawImage(mid, 0, MH - 1, MW, 1, x, SUB + MH, MW, SUB)
      wx.drawImage(mid, x, SUB)
    }
    const px = OVERLAY_W / MW, py = OVERLAY_H / MH
    bx.drawImage(wide, -SUB * px, -SUB * py, wide.width * px, wide.height * py)
    bx.filter = 'none'
    ctx.drawImage(big, 0, 0)
  }

  /** A fixed cloud pattern (0–1 per pixel), seamless east–west, used to make the fog's edge wander. */
  private wisps(W: number, H: number): Float32Array {
    if (this.wispData?.length === W * H) return this.wispData
    const out = new Float32Array(W * H)
    let seed = 1337
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
    // Value noise on lattices that wrap east–west, summed over a few octaves.
    const octaves = [9, 18, 36, 72].map(n => ({ n, m: n / 2, v: Array.from({ length: n * (n / 2 + 1) }, rnd) }))
    const smooth = (t: number) => t * t * (3 - 2 * t)
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let sum = 0, amp = 0.5, tot = 0
      for (const o of octaves) {
        const gx = (x / W) * o.n, gy = (y / H) * o.m
        const x0 = Math.floor(gx), y0 = Math.floor(gy)
        const tx = smooth(gx - x0), ty = smooth(gy - y0)
        const at = (i: number, j: number) => o.v[Math.min(o.m, j) * o.n + ((i % o.n) + o.n) % o.n]
        const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * tx
        const b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * tx
        sum += (a + (b - a) * ty) * amp
        tot += amp
        amp *= 0.5
      }
      out[y * W + x] = sum / tot
    }
    return (this.wispData = out)
  }

  /**
   * Tidally locked worlds: the terminator and the edges of the twilight band
   * where people can live. Each is a small circle round the substellar point:
   * where cos(lat)·cos(lon − lon₀) equals the sine of the star's elevation.
   */
  private drawTwilightBand(ctx: CanvasRenderingContext2D): void {
    const t = this.game.terrain
    const sub = (this.game.planet.tidalLock?.substellarLonDeg ?? 0) * DEG
    const edge = t.bandSin
    const curve = (k: number, style: string, width: number, dash: number[]) => {
      ctx.strokeStyle = style
      ctx.lineWidth = width
      ctx.setLineDash(dash)
      for (const side of [1, -1]) {
        ctx.beginPath()
        let lastX: number | null = null
        for (let j = 0; j <= 180; j++) {
          const lat = Math.PI / 2 - (j / 180) * Math.PI
          const cl = Math.cos(lat)
          if (Math.abs(k) > cl - 1e-6) { lastX = null; continue }
          const lon = sub + side * Math.acos(k / cl)
          const x = ((((lon / (Math.PI * 2)) % 1) + 1) % 1) * OVERLAY_W
          const y = (j / 180) * OVERLAY_H
          if (lastX === null || Math.abs(x - lastX) > OVERLAY_W / 2) ctx.moveTo(x, y)
          else ctx.lineTo(x, y)
          lastX = x
        }
        ctx.stroke()
      }
    }
    curve(edge, 'rgba(255,200,120,0.55)', 2, [12, 8])
    curve(-edge, 'rgba(140,190,255,0.55)', 2, [12, 8])
    curve(0, 'rgba(255,255,255,0.25)', 1, [])
    ctx.setLineDash([])
  }

  // ── Picking ─────────────────────────────────────────────────────────────

  /**
   * Drag, wheel and pinch for the oblique view (OrbitControls turns about the
   * planet's axis, which tips the horizon away from the poles). One finger or
   * either mouse button: sideways turns round the site, up and down tilts.
   * Wheel or pinch zooms; two fingers moving up or down tilt, twisting turns.
   */
  private installObliqueInput(): void {
    const pts = new Map<number, { x: number; y: number }>()
    let two: { d: number; a: number; y: number } | null = null
    const pair = () => {
      const [a, b] = [...pts.values()]
      return { d: Math.hypot(b.x - a.x, b.y - a.y), a: Math.atan2(b.y - a.y, b.x - a.x), y: (a.y + b.y) / 2 }
    }
    const live = () => this.oblique && this.focusBlend >= 1
    const tilt = (dy: number) => {
      const g = this.obl.goal
      g.pitch = Math.min(OBL_MAX_PITCH, Math.max(OBL_MIN_PITCH, g.pitch + dy))
    }
    const zoom = (f: number) => {
      const g = this.obl.goal
      g.dist = Math.min(this.km(OBL_MAX_KM), Math.max(this.km(OBL_MIN_KM), g.dist * f))
    }
    this.canvas.addEventListener('pointerdown', e => {
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY })
      two = pts.size === 2 ? pair() : null
    })
    this.canvas.addEventListener('pointermove', e => {
      const p = pts.get(e.pointerId)
      if (!p) return
      const dx = e.clientX - p.x, dy = e.clientY - p.y
      p.x = e.clientX; p.y = e.clientY
      if (!live()) return
      const h = this.canvas.clientHeight || 800
      if (pts.size === 1) {
        this.obl.goal.heading -= (dx / h) * Math.PI * 1.2
        tilt((dy / h) * Math.PI * 0.8)
      } else if (pts.size === 2 && two) {
        const n = pair()
        if (n.d > 1 && two.d > 1) zoom(two.d / n.d)
        let da = n.a - two.a
        da = Math.atan2(Math.sin(da), Math.cos(da))
        this.obl.goal.heading += da
        tilt(((n.y - two.y) / h) * Math.PI * 0.8)
        two = n
      }
    })
    const up = (e: PointerEvent) => {
      pts.delete(e.pointerId)
      two = pts.size === 2 ? pair() : null
    }
    this.canvas.addEventListener('pointerup', up)
    this.canvas.addEventListener('pointercancel', up)
    this.canvas.addEventListener('wheel', e => {
      if (!live()) return
      e.preventDefault()
      zoom(Math.exp(Math.max(-1, Math.min(1, e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0015)))))
    }, { passive: false })
    this.canvas.addEventListener('contextmenu', e => { if (this.oblique) e.preventDefault() })
  }

  private installPicking(): void {
    const ray = new THREE.Raycaster()
    let down: { x: number; y: number } | null = null
    const pick = (e: MouseEvent): { col: number; row: number } | null | 'ship' | { unit: string } => {
      const rect = this.canvas.getBoundingClientRect()
      const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1)
      ray.setFromCamera(ndc, this.camera)
      if (this.ship) {
        const shipHit = ray.intersectObjects([this.shipMarker, this.ship.group].filter(o => o.visible), true)
        const planetHit = this.planetMesh ? ray.intersectObject(this.planetMesh) : []
        if (shipHit.length && (!planetHit.length || shipHit[0].distance < planetHit[0].distance)) return 'ship'
        // Unit icons: satellites, landers, convoys.
        const marks: [THREE.Object3D, string][] = [
          ...[...this.sats].map(([id, v]) => [v.marker, `sat:${id}`] as [THREE.Object3D, string]),
          ...[...this.missions].map(([id, v]) => [v.marker, `m:${id}`] as [THREE.Object3D, string]),
          ...[...this.convoyMarks].map(([id, v]) => [v.sprite, `c:${id}`] as [THREE.Object3D, string]),
        ].filter(([o]) => o.visible)
        const uh = ray.intersectObjects(marks.map(m => m[0]), false)
        if (uh.length && (!planetHit.length || uh[0].distance < planetHit[0].distance)) {
          const key = marks.find(m => m[0] === uh[0].object)?.[1]
          if (key) return { unit: key }
        }
      }
      if (!this.planetMesh) return null
      const hit = ray.intersectObject(this.planetMesh)
      if (!hit.length) return null
      const local = this.planetGroup.worldToLocal(hit[0].point.clone())
      const { lat, lon } = latLonFromDir(local.x, local.y, local.z)
      return Terrain.tileAt(lat, lon)
    }
    // Hover: one pick at most every 80 ms, mouse only, never while a button is held.
    let hoverAt = 0
    let hoverTimer = 0
    let hoverEv: PointerEvent | null = null
    const doHover = () => {
      hoverTimer = 0
      const e = hoverEv
      if (!e) return
      hoverAt = performance.now()
      const r = pick(e)
      this.onHover(r && r !== 'ship' && !('unit' in r) ? r : null, e.clientX, e.clientY)
    }
    this.canvas.addEventListener('pointermove', e => {
      if (e.pointerType !== 'mouse' || e.buttons) { hoverEv = null; this.onHover(null, 0, 0); return }
      hoverEv = e
      if (!hoverTimer) hoverTimer = window.setTimeout(doHover, Math.max(0, 80 - (performance.now() - hoverAt)))
    })
    this.canvas.addEventListener('pointerleave', () => { hoverEv = null; this.onHover(null, 0, 0) })
    // Touch has no dblclick: a second tap close in time and place counts as one.
    let lastTap = { t: 0, x: 0, y: 0 }
    let fingers = 0
    this.canvas.addEventListener('pointerdown', e => {
      fingers++
      down = fingers === 1 ? { x: e.clientX, y: e.clientY } : null
    })
    const lift = () => { fingers = Math.max(0, fingers - 1) }
    this.canvas.addEventListener('pointercancel', () => { lift(); down = null })
    this.canvas.addEventListener('pointerup', e => {
      lift()
      if (!down || e.button !== 0) return
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y)
      down = null
      if (moved > (e.pointerType === 'touch' ? 12 : 5)) return
      const r = pick(e)
      if (e.pointerType === 'touch') {
        const now = performance.now()
        const dbl = now - lastTap.t < 350 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 30
        lastTap = dbl ? { t: 0, x: 0, y: 0 } : { t: now, x: e.clientX, y: e.clientY }
        if (dbl) {
          if (r === 'ship') this.setFocus({ kind: 'ship' })
          else if (r && 'unit' in r) this.onPickUnit(r.unit)
          else if (r) this.onPick(r, 'dbl')
          return
        }
      }
      if (r === 'ship') this.onPickShip()
      else if (r && 'unit' in r) this.onPickUnit(r.unit)
      else this.onPick(r, 'click')
    })
    this.canvas.addEventListener('dblclick', e => {
      const r = pick(e)
      if (r === 'ship') this.setFocus({ kind: 'ship' })
      else if (r && 'unit' in r) this.onPickUnit(r.unit)
      else if (r) this.onPick(r, 'dbl')
    })
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────

/** Every mesh in it casts and receives sun shadows. */
function castsShadow(o: THREE.Object3D): void {
  o.traverse(c => { if ((c as THREE.Mesh).isMesh) { c.castShadow = !isClear(c as THREE.Mesh); c.receiveShadow = true } })
}

/** Glass and other see-through parts let the sun through. */
function isClear(m: THREE.Mesh): boolean {
  const mat = m.material as THREE.Material
  return !!mat && mat.transparent && mat.opacity < 0.6
}

function unitSizeKm(key: string): number {
  return key === 'sat:shipyard' ? SAT_KM * 12 : key === 'sat:refinery' ? SAT_KM * 9 : key.startsWith('sat:') ? SAT_KM * 4 : key.startsWith('m:') ? LANDER_KM * 3 : key.startsWith('b:') ? 0.3 : 0.08
}

/** Oblique view: default tilt above the horizon, and how far it can be tilted and zoomed. */
const OBL_PITCH = 35 * DEG
const OBL_MIN_PITCH = 8 * DEG
const OBL_MAX_PITCH = 88 * DEG
const OBL_MIN_KM = 0.06
const OBL_MAX_KM = 400

/** Units seen at an angle: outposts and everything on or near the ground (not the ark or satellites). */
function isOblique(f: Focus): boolean {
  return f.kind === 'unit' && /^(b|m|c):/.test(f.key)
}

/** Opening distance of the oblique view: the whole outpost in frame, a lander or a convoy close up. */
function obliqueDistKm(key: string, baseSpanKm: number): number {
  if (key.startsWith('b:')) return Math.max(0.32, baseSpanKm * 2.2)
  if (key.startsWith('m:')) return 0.28
  return 0.5
}

/** Up, north and east at a point (world frame; the planet turns about +Y). */
function localFrame(p: THREE.Vector3): { up: THREE.Vector3; north: THREE.Vector3; east: THREE.Vector3 } {
  const up = p.clone().normalize()
  let east = new THREE.Vector3(0, 1, 0).cross(up)
  // At a pole any direction will do for north.
  if (east.lengthSq() < 1e-10) east = new THREE.Vector3(1, 0, 0).cross(up)
  east.normalize()
  const north = up.clone().cross(east).normalize()
  return { up, north, east }
}

function from0(f: { pos: THREE.Vector3 } | null | undefined, fallback: THREE.Vector3): THREE.Vector3 {
  return f?.pos ?? fallback
}

/**
 * A shell of dust above the ground: billowing, slowly churning clouds inside
 * each storm's radius, lit by the sun so they vanish into the night side.
 */
function buildDustLayer(radius: number): THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial> {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uStorms: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) },
      uConf: { value: new Array(8).fill(1) },
      uCount: { value: 0 },
      uTime: { value: 0 },
      uSun: { value: new THREE.Vector3(1, 0, 0) },
      uMapDim: { value: 1 },
      uColA: { value: new THREE.Color(0.55, 0.36, 0.22) },
      uColB: { value: new THREE.Color(0.86, 0.64, 0.42) },
    },
    // The renderer uses a logarithmic depth buffer; custom shaders must write it too.
    vertexShader: `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec3 vPos; varying vec3 vWN;
      void main() {
        vPos = normalize(position);
        vWN = normalize(mat3(modelMatrix) * position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: `
      #include <logdepthbuf_pars_fragment>
      uniform vec4 uStorms[8]; uniform float uConf[8]; uniform int uCount; uniform float uTime; uniform vec3 uSun; uniform float uMapDim;
      uniform vec3 uColA; uniform vec3 uColB;
      varying vec3 vPos; varying vec3 vWN;
      float h(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      float n3(vec3 p) {
        vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y),
                   mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z);
      }
      float fbm(vec3 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * n3(p); p *= 2.1; a *= 0.5; } return s; }
      void main() {
        #include <logdepthbuf_fragment>
        float dens = 0.0;
        for (int i = 0; i < 8; i++) {
          if (i >= uCount) break;
          vec4 st = uStorms[i];
          float d = acos(clamp(dot(vPos, st.xyz), -1.0, 1.0));
          float edge = st.w >= 3.1 ? 1.0 : 1.0 - smoothstep(st.w * 0.45, st.w * 1.05, d);
          // Swirl: rotate the noise lookup around the storm centre over time.
          vec3 q = vPos * 7.0 + st.xyz * uTime * 0.05;
          float cloud = fbm(q + vec3(0.0, uTime * 0.02, 0.0)) * 0.7 + fbm(vPos * 22.0 - uTime * 0.03) * 0.3;
          dens = max(dens, edge * smoothstep(0.25, 0.75, cloud + edge * 0.25) * uConf[i]);
        }
        if (dens <= 0.002) discard;
        float light = clamp(dot(normalize(vWN), normalize(uSun)) * 1.2 + 0.15, 0.05, 1.0);
        vec3 col = mix(uColA, uColB, dens) * light;
        gl_FragColor = vec4(col, dens * 0.82 * uMapDim);
      }`,
  })
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 128, 64), mat)
  mesh.renderOrder = 2
  return mesh
}

export type Quality = 'high' | 'low'

function pixelRatioFor(q: Quality): number {
  const dpr = window.devicePixelRatio || 1
  return q === 'high' ? Math.min(2, dpr) : Math.min(1.25, dpr)
}

/** Spiral layout for buildings around the base centre, in footprint units. */
function slot(i: number): [number, number] {
  if (i === 0) return [0, 0]
  const ring = Math.ceil((Math.sqrt(i + 1) - 1) / 2)
  const side = ring * 2
  const start = (2 * ring - 1) ** 2
  const k = i - start
  const sp = 1.25
  if (k < side) return [ring * sp, (-ring + 1 + k) * sp]
  if (k < 2 * side) return [(ring - 1 - (k - side)) * sp, ring * sp]
  if (k < 3 * side) return [-ring * sp, (ring - 1 - (k - 2 * side)) * sp]
  return [(-ring + 1 + (k - 3 * side)) * sp, -ring * sp]
}

function arc(a: THREE.Vector3, b: THREE.Vector3, t: number, lift: number): THREE.Vector3 {
  const ra = a.length(), rb = b.length()
  const da = a.clone().normalize(), db = b.clone().normalize()
  const q = new THREE.Quaternion().setFromUnitVectors(da, db)
  const qt = new THREE.Quaternion().slerp(q, t)
  const dir = da.clone().applyQuaternion(qt)
  const r = ra + (rb - ra) * t + Math.sin(Math.PI * t) * lift * Math.abs(rb - ra)
  return dir.multiplyScalar(r)
}

function easeInOut(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2
}

/** Sea depth: pale over a shoal, one clear step at the mooring depth, near-black over a trench. */
function depthColor(km: number): string {
  return km <= MOOR_KM ? ramp(km / MOOR_KM, [235, 250, 225], [80, 185, 190]) : ramp((km - MOOR_KM) / 3.5, [40, 95, 150], [8, 14, 48])
}

function arrow(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, head: number): void {
  const a = Math.atan2(y1 - y0, x1 - x0)
  ctx.moveTo(x0, y0); ctx.lineTo(x1, y1)
  ctx.lineTo(x1 - head * Math.cos(a - 0.5), y1 - head * Math.sin(a - 0.5))
  ctx.moveTo(x1, y1)
  ctx.lineTo(x1 - head * Math.cos(a + 0.5), y1 - head * Math.sin(a + 0.5))
}

function ramp(v: number, a: [number, number, number], b: [number, number, number]): string {
  v = Math.max(0, Math.min(1, v))
  return `rgb(${Math.round(a[0] + (b[0] - a[0]) * v)},${Math.round(a[1] + (b[1] - a[1]) * v)},${Math.round(a[2] + (b[2] - a[2]) * v)})`
}

function tick(): Promise<void> {
  return new Promise(r => setTimeout(r, 0))
}

let _glow: THREE.Texture | null = null
export function glowTexture(): THREE.Texture {
  if (_glow) return _glow
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const x = c.getContext('2d')!
  const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32)
  gr.addColorStop(0, 'rgba(255,255,255,1)')
  gr.addColorStop(0.25, 'rgba(255,255,255,0.6)')
  gr.addColorStop(1, 'rgba(255,255,255,0)')
  x.fillStyle = gr
  x.fillRect(0, 0, 64, 64)
  _glow = new THREE.CanvasTexture(c)
  return _glow
}

const MISSION_MARK: Record<string, [string, string, string]> = {
  probe: ['probe', '探測器', '#ffd25a'],
  recon: ['staff', '偵查隊', '#ffd25a'],
  outpost: ['kit', '建站', '#a5edca'],
  transport: ['lander', '登陸艇', 'ship'],
  rescue: ['lander', '救援艇', '#ff9a8a'],
  airlift: ['lander', '空運', 'ship'],
}

let ejecta: THREE.CanvasTexture | undefined
/** Splash with uneven rays, for the ground around a fresh crater. */
function ejectaTexture(): THREE.CanvasTexture {
  if (ejecta) return ejecta
  const cv = document.createElement('canvas')
  cv.width = cv.height = 128
  const x = cv.getContext('2d')!
  x.fillStyle = '#000'
  x.fillRect(0, 0, 128, 128)
  x.globalCompositeOperation = 'lighter'
  const blob = (r: number, a: number) => {
    const f = x.createRadialGradient(64, 64, 0, 64, 64, r)
    f.addColorStop(0, `rgba(255,255,255,${a})`)
    f.addColorStop(1, 'rgba(255,255,255,0)')
    x.fillStyle = f
  }
  blob(30, 1)
  x.fillRect(0, 0, 128, 128)
  for (let i = 0; i < 17; i++) {
    const a = i * 2.4, r = 34 + ((i * 37) % 28), w = 0.05 + ((i * 13) % 7) * 0.012
    blob(r, 0.6)
    x.beginPath()
    x.moveTo(64, 64)
    x.arc(64, 64, r, a - w, a + w)
    x.fill()
  }
  return (ejecta = new THREE.CanvasTexture(cv))
}

/** Redraws of the markers in use, for when the HUD's look changes. */
const markerPaints = new Set<WeakRef<() => void>>()
onTheme(() => markerPaints.forEach(r => { const f = r.deref(); if (f) f(); else markerPaints.delete(r) }))

/**
 * Screen-space unit marker: a round icon badge with a name, drawn from the
 * same SVG icons as the HUD. Fixed pixel size at any distance. `tone` is a colour, or
 * 'ship' for the ark's own (which follows the HUD's look).
 */
function makeMarker(iconName: string, text: string, tone: string, badge?: string): THREE.Sprite {
  const c = document.createElement('canvas')
  c.width = 320
  c.height = 64
  const x = c.getContext('2d')!
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  let color = ''
  const draw = (img?: HTMLImageElement) => {
    x.clearRect(0, 0, c.width, c.height)
    x.beginPath()
    x.arc(32, 32, 24, 0, Math.PI * 2)
    x.fillStyle = mapLook().back
    x.fill()
    x.lineWidth = 3
    x.strokeStyle = color
    x.stroke()
    // A second, faint ring: the double rim the panels have.
    x.beginPath()
    x.arc(32, 32, 28.5, 0, Math.PI * 2)
    x.lineWidth = 1
    x.globalAlpha = 0.45
    x.stroke()
    x.globalAlpha = 1
    if (img) x.drawImage(img, 17, 17, 30, 30)
    if (badge) {
      // Small numbered disc on the badge's upper right, like a notification count.
      x.beginPath()
      x.arc(50, 15, 13, 0, Math.PI * 2)
      x.fillStyle = color
      x.fill()
      x.lineWidth = 2.5
      x.strokeStyle = 'rgba(23, 19, 31, 0.95)'
      x.stroke()
      x.font = 'bold 18px sans-serif'
      x.textAlign = 'center'
      x.textBaseline = 'middle'
      x.fillStyle = '#1a1206'
      x.fillText(badge, 50, 16)
      x.textAlign = 'start'
      x.textBaseline = 'alphabetic'
    }
    x.font = mapLook().font
    x.fillStyle = color
    x.shadowColor = 'rgba(0,0,0,0.9)'
    x.shadowBlur = 6
    x.fillText(text, 66, 41)
    x.shadowBlur = 0
    tex.needsUpdate = true
  }
  const paint = () => {
    color = tone === 'ship' ? mapLook().ship : tone
    const { font } = mapLook()
    let icn: HTMLImageElement | undefined
    draw()
    // Canvas text does not wait for web fonts: draw once more when the face is in.
    if (typeof document !== 'undefined' && document.fonts && !document.fonts.check(font, text)) {
      document.fonts.load(font, text).then(() => { if (mapLook().font === font) draw(icn) }, () => { /* keeps the fallback face */ })
    }
    if (typeof Image !== 'undefined') {
      const img = new Image()
      const svg = icon(iconName).replace('<svg ', `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" style="color:${color}" `).replace(/currentColor/g, color)
      img.onload = () => { icn = img; draw(img) }
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
    }
  }
  paint()
  markerPaints.add(new WeakRef(paint))
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, sizeAttenuation: false, fog: false }))
  s.userData.paint = paint // held by the sprite, so the redraw list lets go with it
  s.center.set(32 / 320, 0.5)
  s.scale.set(0.2, 0.04, 1)
  s.renderOrder = 10
  return s
}


/** Lamp glows on a landed recon lander: a mast floodlight, cabin windows and beacon (lander units, 1 ≈ its height). */
function landerLamps(): THREE.Group {
  const g = new THREE.Group()
  const add = (color: number, x: number, y: number, z: number, size: number, k = 1) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }))
    s.position.set(x, y, z)
    s.scale.setScalar(size)
    s.userData.k = k
    g.add(s)
  }
  add(0xffe0b8, 0, 1.25, 0, 0.9, 0.8)
  add(0xffc070, 0, 0.75, 0.42, 0.5, 0.8)
  add(0xff4040, 0, 1.12, 0, 0.25, 0.9)
  add(0xffe0b8, 0, 0.05, 0, 2.4, 0.18)
  g.visible = false
  return g
}
