/**
 * Traffic between outposts and their hinterland, thin as it would really be:
 * close to the ground, driverless trucks (cargo flyers over a methane sea) on
 * a worn track at either end of the haul road; from further up, a few points
 * of light creeping along it.
 *
 * Purely visual. The trucks follow haulTrips.ts on a clock of their own that
 * runs with the game's, stops with it, stands still while a storm shuts the
 * road, and never runs so fast that a truck crosses the view in a blink.
 */
import * as THREE from 'three'
import type { Game } from '../sim/game'
import type { Annex, BaseState } from '../sim/state'
import { dirFromLatLon } from '../sim/geo'
import { along } from '../sim/network'
import { cloneModel } from './assets'
import { buildBuilding } from './models'
import { seaBridge, seaLegs } from './seaPlatform'
import { DWELL, V_NEAR, chance, haulage, legTime, tripsAt, type Load, type Trip, SLOT } from './haulTrips'
import { HaulRoad, type RoadPose, type RoadSite } from './haulRoad'
import type { SitePatch } from './sitePatch'
import type { GroundRocks } from './groundRocks'

/** Trucks are drawn this many times life size, like the other machines, so they read from base height. Building units per metre. */
const TRUCK_SCALE = 2.4 / 60
/** Trucks and tracks are drawn from this close, km. */
const NEAR_KM = 16
/** Most trucks drawn at one end, by graphics setting. */
const MOST = { high: 10, low: 5 }
/** Most lights on one road seen from above. */
const LIGHTS = 8
/** Rotor heads of the cargo flyer, metres (tools/blender/vehicles.py). */
const ROTORS = [-1, 1].flatMap(sx => [-2.1, 2.1].flatMap(z => [2.42, 2.84].map(y => [sx * 2.7, y, z])))

/** One end of a road: the outpost's site or the region's. */
export interface TrafficSite {
  group: THREE.Group
  patch?: SitePatch
  /** Set once the patch is built and shown. */
  hole?: number
  rocks?: GroundRocks
  buildings: Map<number, { x: number; z: number }>
  ark?: boolean
  /** Changes when the site's layout does. */
  linksKey?: string
}

export interface TrafficView {
  game: Game
  /** The camera, in the planet's own turning frame. */
  camera: THREE.Vector3
  /** Pixels on screen of a size (planet radii) at a distance. */
  pixels(size: number, dist: number): number
  /** Point on the drawn planet in a direction (planet frame). */
  surface(dir: THREE.Vector3): THREE.Vector3
  /** Point of the map's road line, `k` (0–1) of the way. */
  mapLine(b: BaseState, a: Annex, k: number): THREE.Vector3
  /** How dark it is at a point of the planet frame, 0–1. */
  night(p: THREE.Vector3): number
  /** Strength of the map's aids: the lights are one of them and fade with the rest near the ground. */
  aids: number
  /** Rain, snow or wet ground there: no dust. */
  wet(col: number, row: number): boolean
  low: boolean
  /** Height of the decks over the sea on an ocean world, building units; 0 on land. */
  deck: number
  glow: THREE.Texture
}

interface Truck {
  obj: THREE.Group
  kind: string
  ore?: THREE.Object3D
  blades: THREE.Object3D[]
  lamps: THREE.Object3D[]
  dust: THREE.Sprite[]
}

interface End {
  site: TrafficSite
  key: string
  road?: HaulRoad
  group: THREE.Group
  /** The loading deck, on an ocean world. */
  deck?: THREE.Group
  trucks: Map<number, Truck>
  spare: Truck[]
}

interface Line {
  clock: number
  ends: [End, End]
  lights: THREE.Points
}

export class HaulTraffic {
  private lines = new Map<number, Line>()
  private lastT?: number
  private roadMat: THREE.MeshStandardMaterial
  private apronMat: THREE.MeshStandardMaterial
  private lampMat: THREE.SpriteMaterial
  private poolMat: THREE.MeshBasicMaterial
  private shadeMat: THREE.MeshBasicMaterial
  private dustMats: THREE.SpriteMaterial[]
  private poolGeo = new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2)
  /** Dust kicked up: none without air to hold it or on ice, less on damp organic sand. */
  private readonly dusty: number
  private pose: RoadPose = { pos: new THREE.Vector3(), dir: new THREE.Vector3(), up: new THREE.Vector3() }
  private spin = 0

  constructor(private readonly planet: THREE.Object3D, private readonly v: Pick<TrafficView, 'game' | 'glow'>) {
    const p = v.game.planet
    const pal = p.palette
    const ice = p.style === 'iceShell'
    const soil = new THREE.Color(pal.mid)
    // Packed ground: a worn grey with a little of the soil in it. Icy worlds have anything from white to salt brown underfoot, so plain grey.
    const track = new THREE.Color(0x716b66)
    if (!ice && !p.tidalLock) track.lerp(soil, 0.3).multiplyScalar(0.9)
    const common = { vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: 1 }
    this.roadMat = new THREE.MeshStandardMaterial({ ...common, color: track, map: trackTexture(false) })
    this.apronMat = new THREE.MeshStandardMaterial({ ...common, color: track, map: trackTexture(true) })
    this.lampMat = new THREE.SpriteMaterial({ map: v.glow, color: 0xfff1d6, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
    this.poolMat = new THREE.MeshBasicMaterial({ map: v.glow, color: 0xffe2b0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
    this.shadeMat = new THREE.MeshBasicMaterial({ map: v.glow, color: 0x000000, transparent: true, opacity: 0.85, depthWrite: false })
    this.dusty = ice || p.airless ? 0 : p.style === 'methaneSea' ? 0.3 : 1
    const dust = soil.clone().lerp(new THREE.Color(pal.high), 0.6)
    this.dustMats = [0.26, 0.17, 0.09].map(opacity => new THREE.SpriteMaterial({ map: v.glow, color: dust, transparent: true, opacity, depthWrite: false }))
    this.dustMats.forEach(m => { m.userData.full = m.opacity })
  }

  /** `sites` gives the two ends as the scene draws them. */
  update(v: TrafficView, realDt: number, sites: (b: BaseState, a: Annex) => [TrafficSite, TrafficSite] | null): void {
    const g = v.game
    const gameDt = this.lastT === undefined ? 0 : Math.max(0, g.state.t - this.lastT)
    this.lastT = g.state.t
    if (gameDt > 0) this.spin += realDt * 23
    const kmOf = g.planet.radiusKm
    const live = new Set<number>()
    let nearest = Infinity, dark = 0
    for (const b of g.state.bases) for (const a of b.annexes ?? []) {
      const pair = sites(b, a)
      if (!pair) continue
      live.add(a.id)
      let line = this.lines.get(a.id)
      if (!line) {
        line = { clock: g.state.t, ends: [this.newEnd(pair[0]), this.newEnd(pair[1])], lights: this.newLights() }
        this.lines.set(a.id, line)
      }
      const { share, metres, loads } = haulage(g, b, a)
      const dist = pair.map(s => v.camera.distanceTo(s.group.position) * kmOf)
      if (!a.cut) line.clock += Math.min(gameDt, realDt * paceLimit(Math.min(...dist)))
      const trips = share > 0 && metres > 200 ? tripsAt(a.id, line.clock, metres, share) : []
      const air = !!g.tile(a.col, a.row).liquid
      line.ends.forEach((end, i) => {
        if (end.site.group !== pair[i].group) { this.dropEnd(end); end = line!.ends[i] = this.newEnd(pair[i]) }
        end.site = pair[i]
        const built = a.done || (i === 0 ? a.progress > 0.02 : a.progress > 0.95)
        const on = built && dist[i] < NEAR_KM && pair[i].group.visible && (!pair[i].patch || pair[i].hole !== undefined)
        end.group.visible = on
        if (!on) return
        const far = i ? b : a, here = i ? a : b
        this.layRoad(end, v, here, far, a, i === 1, air)
        this.place(end, v, trips, metres, i === 1, loads, a, air, v.wet(here.col, here.row))
        if (dist[i] < nearest) { nearest = dist[i]; dark = v.night(end.site.group.position) }
      })
      this.placeLights(line, v, b, a, trips, metres, share, dist)
    }
    this.lampMat.opacity = dark
    this.poolMat.opacity = 0.4 * dark
    for (const m of this.dustMats) m.opacity = m.userData.full * this.dusty * (1 - 0.95 * dark)
    for (const [id, line] of this.lines) {
      if (live.has(id)) continue
      line.ends.forEach(e => this.dropEnd(e))
      this.planet.remove(line.lights)
      line.lights.geometry.dispose()
      ;(line.lights.material as THREE.Material).dispose()
      this.lines.delete(id)
    }
  }

  // ── Near the ground ─────────────────────────────────────────────────────

  private newEnd(site: TrafficSite): End {
    const end: End = { site, key: '', group: new THREE.Group(), trucks: new Map(), spare: [] }
    site.group.add(end.group)
    return end
  }

  private dropEnd(end: End): void {
    end.site.group.remove(end.group)
    end.road?.dispose()
  }

  /** Plan and draw this end's stretch of road, again whenever the site's layout changes. */
  private layRoad(end: End, v: TrafficView, here: { col: number; row: number }, far: { col: number; row: number }, a: Annex, region: boolean, air: boolean): void {
    const { site } = end
    const key = `${site.linksKey}|${!!site.patch}`
    if (end.key === key) return
    end.key = key
    if (end.road) { end.group.remove(...end.road.meshes); end.road.dispose() }
    site.group.updateMatrix()
    const inv = site.group.matrix.clone().invert()
    const road: RoadSite = {
      ground: (x, z) => site.patch?.drawn(x, z) ?? v.surface(_x.set(x, 0, z).applyMatrix4(site.group.matrix).normalize()).applyMatrix4(inv).y + v.deck,
      away: m => {
        const p = along(here.col, here.row, far.col, far.row, Math.min(1, m / (a.km * 1000)))
        return v.surface(new THREE.Vector3(...dirFromLatLon(p.lat, p.lon))).applyMatrix4(inv)
      },
      buildings: [...site.buildings.values()],
      core: site.ark ? 1.9 : 0,
      air,
      sea: air && region,
      deck: v.deck > 0,
    }
    end.road = new HaulRoad(road, this.roadMat, this.apronMat)
    for (const m of end.road.meshes) end.group.add(m)
    if (end.deck) { end.group.remove(end.deck); end.deck = undefined }
    if (v.deck > 0 && !region) {
      // The flyers load on a deck of their own, joined to the outpost.
      const { apron, edge } = end.road
      const dx = apron.x - edge.x, dz = apron.z - edge.y
      const pad = new THREE.Group()
      pad.add(buildBuilding('seapad'), seaLegs('seapad'))
      pad.position.copy(apron)
      const bridge = seaBridge(Math.max(0.1, Math.hypot(dx, dz) - 0.6))
      bridge.position.set(edge.x + dx / 2, apron.y + 0.002, edge.y + dz / 2)
      bridge.rotation.y = -Math.atan2(dz, dx)
      end.deck = new THREE.Group().add(pad, bridge)
      end.deck.traverse(o => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true } })
      end.group.add(end.deck)
    }
    site.patch?.setTrack(a.id, end.road.worn())
    site.rocks?.place()
  }

  private place(end: End, v: TrafficView, trips: Trip[], metres: number, region: boolean, loads: Load[], a: Annex, air: boolean, wet: boolean): void {
    const road = end.road!
    const seen = new Set<number>()
    const most = v.low ? MOST.low : MOST.high
    for (const t of trips) {
      const s = region ? metres - t.s : t.s
      const stopped = t.leg === (region ? 'there' : 'home')
      if (s > road.length || (!stopped && (t.leg === 'there' || t.leg === 'home')) || seen.size >= most) continue
      seen.add(t.k)
      const load = loads[Math.floor(chance(a.id, t.k, 2) * loads.length)]
      let truck = end.trucks.get(t.k)
      if (!truck) {
        truck = this.newTruck(end, air ? 'air' : load, v)
        end.trucks.set(t.k, truck)
      }
      if (stopped) road.stop(t.u, DWELL, t.k, this.pose)
      else road.drive(s, (t.leg === 'out') !== region, t.k, this.pose)
      const { pos, dir, up } = this.pose
      truck.obj.position.copy(pos)
      _x.crossVectors(up, dir).normalize()
      truck.obj.quaternion.setFromRotationMatrix(_m.makeBasis(_x, _u.crossVectors(dir, _x), dir))
      // Ore only comes home; it is loaded half-way through the stop out there and tipped half-way through the one here.
      if (truck.ore) truck.ore.visible = t.leg === 'back' || (t.leg === 'there' && t.u > 0.5) || (t.leg === 'home' && t.u < 0.5)
      const moving = !stopped && !a.cut
      for (const d of truck.dust) d.visible = moving && !wet && this.dusty > 0
      for (const l of truck.lamps) l.visible = this.lampMat.opacity > 0.02
      const turning = !stopped || region || t.u < 0.06 || t.u > 0.88
      truck.blades.forEach((o, i) => { if (turning) o.rotation.y = (i % 2 ? -1 : 1) * this.spin + i })
    }
    for (const [k, t] of end.trucks) {
      if (seen.has(k)) continue
      end.trucks.delete(k)
      t.obj.visible = false
      end.spare.push(t)
    }
  }

  private newTruck(end: End, kind: string, v: TrafficView): Truck {
    const i = end.spare.findIndex(t => t.kind === kind)
    if (i >= 0) {
      const t = end.spare.splice(i, 1)[0]
      t.obj.visible = true
      return t
    }
    const obj = new THREE.Group()
    obj.scale.setScalar(TRUCK_SCALE)
    const add = (name: string): THREE.Object3D | undefined => {
      const m = cloneModel(name)
      if (!m) return undefined
      m.traverse(o => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true } })
      obj.add(m)
      return m
    }
    const truck: Truck = { obj, kind, blades: [], lamps: [], dust: [] }
    if (kind === 'air') {
      add('CargoDrone')
      for (const [x, y, z] of ROTORS) {
        const b = add('DroneBlades')
        if (b) { b.position.set(x, y, z); truck.blades.push(b) }
      }
    } else {
      add('Hauler')
      if (kind === 'ore') { add('LoadHopper'); truck.ore = add('LoadOre') }
      else add(kind === 'tank' ? 'LoadTank' : 'LoadPods')
    }
    // Headlights, and the ground they light up ahead.
    for (const sx of [-0.8, 0.8]) {
      const s = new THREE.Sprite(this.lampMat)
      s.position.set(sx, kind === 'air' ? 2.1 : 1.45, kind === 'air' ? 2.4 : 3.95)
      s.scale.setScalar(1.7)
      obj.add(s)
      truck.lamps.push(s)
    }
    if (kind !== 'air') {
      // The dark under the belly: the sun's shadow map is too coarse to reach the wheels.
      const shade = new THREE.Mesh(this.poolGeo, this.shadeMat)
      shade.position.set(0, 0.32, 0)
      shade.scale.set(2.6, 1, 6)
      shade.renderOrder = 2
      obj.add(shade)
      const pool = new THREE.Mesh(this.poolGeo, this.poolMat)
      pool.position.set(0, 0.25, 10)
      pool.scale.set(4.2, 1, 7)
      pool.renderOrder = 2
      obj.add(pool)
      truck.lamps.push(pool)
      if (this.dusty > 0 && !v.low) this.dustMats.forEach((m, i) => {
        const d = new THREE.Sprite(m)
        d.position.set((i % 2 ? -0.5 : 0.5), 0.9 + i * 0.7, -5 - i * 4.5)
        d.scale.set(5 + i * 4, 3 + i * 1.8, 1)
        obj.add(d)
        truck.dust.push(d)
      })
    }
    end.group.add(obj)
    return truck
  }

  // ── From further up ─────────────────────────────────────────────────────

  private newLights(): THREE.Points {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(LIGHTS * 3), 3))
    const p = new THREE.Points(geo, new THREE.PointsMaterial({
      map: this.v.glow, color: 0xe8fff2, size: 9, sizeAttenuation: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    }))
    p.frustumCulled = false
    p.renderOrder = 4
    this.planet.add(p)
    return p
  }

  private placeLights(line: Line, v: TrafficView, b: BaseState, a: Annex, trips: Trip[], metres: number, share: number, dist: number[]): void {
    const { lights } = line
    const mat = lights.material as THREE.PointsMaterial
    // Only once the road is long enough on screen to see anything move along it.
    const px = v.pixels(a.km / v.game.planet.radiusKm, Math.min(...dist) / v.game.planet.radiusKm)
    mat.opacity = v.aids * THREE.MathUtils.smoothstep(px, 60, 130)
    lights.visible = mat.opacity > 0.01 && trips.length > 0
    if (!lights.visible) return
    mat.color.set(a.cut ? 0xffb060 : 0xe8fff2)
    const out = share * 2 * (legTime(metres) + DWELL) / SLOT
    const pos = lights.geometry.attributes.position as THREE.BufferAttribute
    let n = 0
    for (const t of trips) {
      if (n >= LIGHTS || t.leg === 'home' || t.leg === 'there' || chance(a.id, t.k, 3) > LIGHTS * 0.75 / out) continue
      const p = v.mapLine(b, a, t.s / (a.km * 1000))
      pos.setXYZ(n++, p.x, p.y, p.z)
    }
    lights.geometry.setDrawRange(0, n)
    pos.needsUpdate = true
  }
}

const _x = new THREE.Vector3(), _u = new THREE.Vector3(), _m = new THREE.Matrix4()

/** Most clock seconds per real second, for a camera this far off (km): a truck covers at most about a third of the view's width a second. */
export function paceLimit(km: number): number {
  return Math.max(60, km * 1000 * 0.3 / V_NEAR)
}

/** Wheel ruts in two lanes with soft edges, or evenly trampled ground. */
function trackTexture(plain: boolean): THREE.CanvasTexture {
  const S = 128
  const c = document.createElement('canvas')
  c.width = c.height = S
  const x = c.getContext('2d')!
  const img = x.createImageData(S, S)
  const rut = (u: number, at: number) => Math.exp(-(((u - at) / 0.055) ** 2))
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const u = (i + 0.5) / S
    const n = chance(i, j, 7), streak = chance(i, 0, 8)
    let l = 0.86 + 0.14 * n, a = 0.5 + 0.15 * n
    if (!plain) {
      const r = rut(u, 0.17) + rut(u, 0.35) + rut(u, 0.65) + rut(u, 0.83)
      l = 0.92 + 0.08 * n - 0.2 * r - 0.06 * streak
      a = (0.58 + 0.12 * n + 0.18 * r) * Math.min(1, Math.min(u, 1 - u) / 0.12)
    }
    const o = (j * S + i) * 4
    img.data[o] = img.data[o + 1] = img.data[o + 2] = 255 * l
    img.data[o + 3] = 255 * Math.min(1, a)
  }
  x.putImageData(img, 0, 0)
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = plain ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping
  if (!plain) t.wrapT = THREE.RepeatWrapping
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}
