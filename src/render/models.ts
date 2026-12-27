import * as THREE from 'three'
import { cloneModel } from './assets'
import { DECK_BOX } from './seaPlatform'
import type { PlanetArchetype } from '../data/types'

/**
 * Models. Builders use the Blender-made glTF models (src/render/assets.ts)
 * when they have loaded and fall back to these primitive stand-ins.
 */

const hull = new THREE.MeshStandardMaterial({ color: 0xb8bec6, metalness: 0.75, roughness: 0.38 })
const hullDark = new THREE.MeshStandardMaterial({ color: 0x4a5058, metalness: 0.6, roughness: 0.5 })
const gold = new THREE.MeshStandardMaterial({ color: 0xc9a14a, metalness: 0.9, roughness: 0.3 })
/** Orange-banded insulation on oxygen tanks. */
const warmTank = new THREE.MeshStandardMaterial({ color: 0xc98a4a, roughness: 0.55, metalness: 0.25 })
const radiatorMat = new THREE.MeshStandardMaterial({ color: 0xe8e2d4, metalness: 0.1, roughness: 0.7, side: THREE.DoubleSide })
const panelMat = new THREE.MeshStandardMaterial({ color: 0x1b2a52, metalness: 0.5, roughness: 0.3, side: THREE.DoubleSide, emissive: 0x050a18 })
const lightMat = new THREE.MeshBasicMaterial({ color: 0x9fe8ff })
const warmLight = new THREE.MeshBasicMaterial({ color: 0xffc070 })
const engineGlow = new THREE.MeshBasicMaterial({ color: 0x66aaff, transparent: true, opacity: 0.85 })

/**
 * The colony ship. Nose along +Z, "up" along +Y. About 1 unit long; the
 * scene scales it down.
 */
export function buildShip(): ShipParts {
  // The Blender ark (tools/blender/ark.py) when loaded; the primitives below otherwise.
  const hullModel = cloneModel('ArkHull')
  const ringModel = cloneModel('ArkRing')
  if (!hullModel || !ringModel) return buildShipProcedural()
  const g = new THREE.Group()
  g.add(hullModel)
  ringModel.position.z = 0.33
  g.add(ringModel)
  // The Blender bell is hollow: the glow sits down at the throat.
  const glow = engineGlowDisc()
  glow.scale.setScalar(0.27)
  glow.position.z = -0.4495
  g.add(glow)
  return { group: g, ring: ringModel, landers: dockLanders(g) }
}

type ShipParts = { group: THREE.Group; ring: THREE.Object3D; landers: THREE.Object3D[] }

function engineGlowDisc(): THREE.Mesh {
  const glow = new THREE.Mesh(new THREE.CircleGeometry(0.055, 16), engineGlow)
  glow.position.z = -0.515
  glow.rotation.y = Math.PI
  return glow
}

/** Up to three landers hang on the cradles just aft of the habitat ring. */
function dockLanders(g: THREE.Group): THREE.Object3D[] {
  const landers: THREE.Object3D[] = []
  for (let i = 0; i < 3; i++) {
    const l = buildLander()
    l.scale.setScalar(0.09)
    const a = (i / 3) * Math.PI * 2 + 0.5
    l.position.set(Math.cos(a) * 0.16, Math.sin(a) * 0.16, 0.05)
    l.rotation.x = Math.PI / 2
    g.add(l)
    landers.push(l)
  }
  return landers
}

function buildShipProcedural(): ShipParts {
  const g = new THREE.Group()
  // Spine truss.
  const spine = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.0, 8), hullDark)
  spine.rotation.x = Math.PI / 2
  g.add(spine)
  for (let i = 0; i < 4; i++) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.006, 0.95), hull)
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4
    rail.position.set(Math.cos(a) * 0.045, Math.sin(a) * 0.045, 0)
    g.add(rail)
  }
  // Command section at the nose.
  const nose = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.075, 0.12, 16), hull)
  nose.rotation.x = Math.PI / 2
  nose.position.z = 0.48
  g.add(nose)
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.05, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), hull)
  cap.rotation.x = Math.PI / 2
  cap.position.z = 0.54
  g.add(cap)
  for (let i = 0; i < 6; i++) {
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.006, 0.004), lightMat)
    const a = (i / 6) * Math.PI * 2
    win.position.set(Math.cos(a) * 0.07, Math.sin(a) * 0.07, 0.47)
    win.lookAt(win.position.clone().multiplyScalar(2))
    g.add(win)
  }
  // Rotating habitat ring with spokes (spin gravity for the awake crew).
  const ring = new THREE.Group()
  const torus = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.028, 12, 48), hull)
  ring.add(torus)
  for (let i = 0; i < 4; i++) {
    const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.22, 6), hullDark)
    const a = (i / 4) * Math.PI * 2
    spoke.position.set(Math.cos(a) * 0.11, Math.sin(a) * 0.11, 0)
    spoke.rotation.z = a - Math.PI / 2
    ring.add(spoke)
  }
  for (let i = 0; i < 24; i++) {
    const w = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.01, 0.01), i % 3 ? lightMat : warmLight)
    const a = (i / 24) * Math.PI * 2
    w.position.set(Math.cos(a) * 0.25, Math.sin(a) * 0.25, 0)
    ring.add(w)
  }
  ring.position.z = 0.33
  g.add(ring)
  // Module slots are filled by buildModules (they change with the ark's refits).
  // Propellant tanks.
  for (let i = 0; i < 4; i++) {
    const tank = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.12, 6, 12), radiatorMat)
    const a = (i / 4) * Math.PI * 2
    tank.rotation.x = Math.PI / 2
    tank.position.set(Math.cos(a) * 0.08, Math.sin(a) * 0.08, -0.22)
    g.add(tank)
  }
  // Reactor shadow shield + reactor.
  const shield = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.07, 16), hullDark)
  shield.rotation.x = -Math.PI / 2
  shield.position.z = -0.33
  g.add(shield)
  const reactor = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.06, 12), gold)
  reactor.rotation.x = Math.PI / 2
  reactor.position.z = -0.39
  g.add(reactor)
  // Radiator wings, edge-on to the reactor.
  for (const side of [-1, 1]) {
    const rad = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.16), radiatorMat)
    rad.position.set(side * 0.26, 0, -0.26)
    rad.rotation.y = 0
    rad.rotation.x = Math.PI / 2
    g.add(rad)
    // Solar backup panels on the nose.
    const pan = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.07), panelMat)
    pan.position.set(side * 0.14, 0, 0.42)
    pan.rotation.x = Math.PI / 2
    g.add(pan)
  }
  // Engine bell and plume.
  const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.07, 0.1, 16, 1, true), hullDark)
  bell.rotation.x = Math.PI / 2
  bell.position.z = -0.47
  g.add(bell)
  g.add(engineGlowDisc())
  const landers = dockLanders(g)
  // Navigation lights.
  const red = new THREE.Mesh(new THREE.SphereGeometry(0.008, 6, 6), new THREE.MeshBasicMaterial({ color: 0xff3030 }))
  red.position.set(-0.47, 0, -0.26)
  g.add(red)
  const green = new THREE.Mesh(new THREE.SphereGeometry(0.008, 6, 6), new THREE.MeshBasicMaterial({ color: 0x30ff60 }))
  green.position.set(0.47, 0, -0.26)
  g.add(green)
  return { group: g, ring, landers }
}

const farmGlass = new THREE.MeshStandardMaterial({ color: 0x4fbf6a, emissive: 0x1f6a2a, metalness: 0.2, roughness: 0.3 })
const vaultMat = new THREE.MeshStandardMaterial({ color: 0xdfe8f2, metalness: 0.4, roughness: 0.25, emissive: 0x16304a })
const redLight = new THREE.MeshBasicMaterial({ color: 0xff5050 })

/**
 * Ark modules on the spine: 4 columns around it × 4 rings along it.
 * Two-slot modules take two rings of one column.
 */
export function buildModules(ids: string[], slotsOf: (id: string) => number): THREE.Group {
  const g = new THREE.Group()
  const ring = (r: number) => 0.21 - r * 0.1
  const items = [...ids].sort((a, b) => slotsOf(b) - slotsOf(a))
  const grid: boolean[][] = [0, 1, 2, 3].map(() => [false, false, false, false])
  for (const id of items) {
    const n = slotsOf(id)
    let spot: [number, number] | null = null
    for (let c = 0; c < 4 && !spot; c++) for (let r = 0; r + n <= 4 && !spot; r++) {
      if (grid[c].slice(r, r + n).every(x => !x)) spot = [c, r]
    }
    if (!spot) continue
    const [c, r] = spot
    for (let k = 0; k < n; k++) grid[c][r + k] = true
    const len = n * 0.1 - 0.012
    const z = (ring(r) + ring(r + n - 1)) / 2
    const a = (c / 4) * Math.PI * 2 + Math.PI / 4
    const m = moduleMesh(id, len)
    m.position.set(Math.cos(a) * 0.075, Math.sin(a) * 0.075, z)
    m.rotation.z = a
    m.userData.module = id
    g.add(m)
  }
  return g
}

function moduleMesh(id: string, len: number): THREE.Object3D {
  // Blender module kit (tools/blender/ark.py); satellite payloads share one model.
  const model = cloneModel(`Mod_${id}`) ?? cloneModel('Mod_payload')
  if (model) return model
  const o = new THREE.Group()
  const cyl = (r: number, mat: THREE.Material, sides = 12) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, sides), mat)
    m.rotation.x = Math.PI / 2
    o.add(m)
    return m
  }
  const box = (w: number, h: number, mat: THREE.Material) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, len), mat); o.add(m); return m }
  const lamp = (mat: THREE.Material, x: number, y: number, z: number) => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.008, 0.008), mat); m.position.set(x, y, z); o.add(m) }
  switch (id) {
    case 'stasis': cyl(0.036, hull, 6); { const band = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.02, 6), gold); band.rotation.x = Math.PI / 2; o.add(band) } break
    case 'embryo': cyl(0.03, vaultMat); lamp(lightMat, 0.031, 0, 0) ; break
    case 'farm': cyl(0.034, farmGlass); break
    case 'printer': box(0.06, 0.05, hullDark); lamp(warmLight, 0.031, 0.01, 0.02); lamp(warmLight, 0.031, -0.01, -0.02); break
    case 'assembly': box(0.065, 0.06, hullDark); for (let k = -2; k <= 2; k++) lamp(warmLight, 0.034, 0, k * 0.03); break
    case 'methalox': { const t = new THREE.Mesh(new THREE.CapsuleGeometry(0.032, Math.max(0.01, len - 0.064), 6, 12), radiatorMat); t.rotation.x = Math.PI / 2; o.add(t) } break
    case 'hydrogen': { const t = new THREE.Mesh(new THREE.CapsuleGeometry(0.034, Math.max(0.01, len - 0.068), 6, 12), gold); t.rotation.x = Math.PI / 2; o.add(t) } break
    case 'reactorFuel': cyl(0.022, gold, 8); break
    case 'cargo': box(0.06, 0.06, hull); break
    case 'hangar': { const f = box(0.07, 0.07, hullDark); f.scale.set(1, 1, 1); lamp(lightMat, 0.036, 0.03, 0); lamp(lightMat, 0.036, -0.03, 0) } break
    case 'medbay': cyl(0.032, radiatorMat); lamp(redLight, 0.033, 0, 0); break
    case 'lab': { cyl(0.03, hull); const d = new THREE.Mesh(new THREE.SphereGeometry(0.02, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), radiatorMat); d.position.x = 0.04; d.rotation.z = -Math.PI / 2; o.add(d) } break
    case 'shield': cyl(0.04, hullDark, 16); break
    default: { box(0.04, 0.04, gold); const p = new THREE.Mesh(new THREE.PlaneGeometry(0.03, len * 0.9), panelMat); p.position.x = 0.035; p.rotation.y = Math.PI / 2; o.add(p) }
  }
  return o
}

/**
 * A satellite: bus, solar wings and whatever its job needs. About 1 unit across,
 * +Z along the flight path, +Y away from the planet. Uses the Blender models
 * (tools/blender/orbital.py) once loaded; the primitives below are the fallback.
 */
export function buildSatellite(id: string): THREE.Group {
  const model = cloneModel(`Sat_${id}`) ?? cloneModel('Sat_relay')
  if (model) {
    const g = new THREE.Group()
    g.add(model)
    if (id === 'shipyard') {
      // The next ark, revealed from the engine forward as the yard works (setYardProgress).
      const hull = cloneModel('Sat_shipyard_hull')
      if (hull) {
        const plane = new THREE.Plane()
        hull.traverse(o => {
          const m = o as THREE.Mesh
          if (!m.isMesh) return
          const clip = (mat: THREE.Material) => { const c = mat.clone(); c.clippingPlanes = [plane]; return c }
          m.material = Array.isArray(m.material) ? m.material.map(clip) : clip(m.material)
        })
        hull.position.z = -2.7
        hull.name = 'hull'
        hull.userData.clip = plane
        hull.userData.len = 5.4
        g.add(hull)
      }
      // Mining ships are built and moored on the side away from the work pods.
      const miner = cloneModel('Miner')
      if (miner) {
        miner.position.set(-2.5, 0.2, 0)
        miner.scale.setScalar(0.8)
        miner.name = 'miner'
        miner.visible = false
        g.add(miner)
      }
    }
    if (id === 'refinery') {
      // Boxes gathered by the tugs, waiting their turn at the mouth (setRefineryBoxes).
      const queue = new THREE.Group()
      queue.name = 'queue'
      for (let i = 0; i < 9; i++) {
        const b = cloneModel('OreBox')
        if (!b) break
        b.scale.setScalar(0.24)
        b.position.set((i % 3 - 1) * 0.4, (Math.floor(i / 3) - 1) * 0.36 + (i % 2) * 0.05, 1.9 + (i % 4) * 0.28)
        b.rotation.set(i * 0.7, i * 1.3, 0)
        queue.add(b)
      }
      const t = cloneModel('Tug')
      if (t) { t.scale.setScalar(0.55); t.position.set(0.1, 0.05, 3.1); t.rotation.y = Math.PI; queue.add(t) }
      queue.visible = false
      g.add(queue)
    }
    return g
  }
  const g = new THREE.Group()
  if (id === 'shipyard') {
    // An open truss cradle with work pods; the new ark's hull grows inside it.
    const truss = new THREE.MeshStandardMaterial({ color: 0x9aa4ae, metalness: 0.7, roughness: 0.45, wireframe: true })
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.4, 6, 2, 2, 10), truss)
    g.add(frame)
    for (const z of [-2.6, 2.6]) {
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.9, 12), gold)
      pod.position.set(1.1, 0, z)
      g.add(pod)
    }
    const hull = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 5.6, 16), new THREE.MeshStandardMaterial({ color: 0xd9dee4, metalness: 0.5, roughness: 0.4 }))
    hull.rotation.x = Math.PI / 2
    hull.name = 'hull'
    hull.scale.set(1, 0.001, 1)
    g.add(hull)
    for (const side of [-1, 1]) {
      const w = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.8), panelMat)
      w.position.set(side * 1.9, 0, -2.6)
      w.rotation.x = Math.PI / 2
      g.add(w)
    }
    return g
  }
  const bus = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.4), gold)
  g.add(bus)
  for (const side of [-1, 1]) {
    const w = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.22), panelMat)
    w.position.x = side * 0.52
    w.rotation.x = Math.PI / 2
    g.add(w)
  }
  if (id === 'relay' || id === 'weathersat') {
    const dish = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2.4), radiatorMat)
    dish.position.y = -0.2
    dish.rotation.x = Math.PI
    g.add(dish)
  }
  if (id === 'mirror') {
    const sail = new THREE.Mesh(new THREE.CircleGeometry(1.6, 32), new THREE.MeshStandardMaterial({ color: 0xdfe6ee, metalness: 1, roughness: 0.1, side: THREE.DoubleSide }))
    sail.position.y = 0.3
    sail.rotation.x = Math.PI / 2
    g.add(sail)
  }
  if (id === 'powersat') {
    const arr = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.5), panelMat)
    arr.position.y = 0.25
    arr.rotation.x = Math.PI / 2
    g.add(arr)
  }
  return g
}

/** Show how far the next ark has come along in the shipyard (0 to 1). Call after the yard has moved. */
export function setYardProgress(yard: THREE.Object3D, progress: number): void {
  const hull = yard.getObjectByName('hull')
  if (!hull) return
  const plane = hull.userData.clip as THREE.Plane | undefined
  if (!plane) {
    // Primitive stand-in: the hull cylinder stretches.
    hull.scale.y = Math.max(0.001, progress)
    return
  }
  hull.visible = progress > 0.001
  hull.updateWorldMatrix(true, false)
  const front = new THREE.Vector3(0, 0, Math.max(0.001, progress) * (hull.userData.len as number)).applyMatrix4(hull.matrixWorld)
  const fwd = new THREE.Vector3(0, 0, 1).transformDirection(hull.matrixWorld)
  plane.setFromNormalAndCoplanarPoint(fwd.negate(), front)
}

/** The mining ship beside the yard: absent, being put together (shown as a share of its size from the stern on), or moored. */
export function setYardMiner(yard: THREE.Object3D, progress: number): void {
  const m = yard.getObjectByName('miner')
  if (!m) return
  m.visible = progress > 0.02
  if (!m.visible) return
  let plane = m.userData.clip as THREE.Plane | undefined
  if (!plane) {
    const p = plane = m.userData.clip = new THREE.Plane()
    m.traverse(o => {
      const c = o as THREE.Mesh
      if (!c.isMesh) return
      const clip = (mat: THREE.Material) => { const n = mat.clone(); n.clippingPlanes = [p]; return n }
      c.material = Array.isArray(c.material) ? c.material.map(clip) : clip(c.material)
    })
  }
  m.updateWorldMatrix(true, false)
  // From the engine at z = -2.5 to the end of the rail at 3.1.
  const front = new THREE.Vector3(0, 0, -2.5 + 5.7 * Math.min(1, progress)).applyMatrix4(m.matrixWorld)
  plane.setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 0, -1).transformDirection(m.matrixWorld), front)
}

/** Boxes at the refinery's mouth while there is ore to work on. */
export function setRefineryBoxes(refinery: THREE.Object3D, share: number): void {
  const q = refinery.getObjectByName('queue')
  if (!q) return
  q.visible = share > 0
  const n = q.children.length - 1
  q.children.forEach((c, i) => { c.visible = i === n || i < Math.ceil(share * n) })
}

/** What a recon team drives, metres, nose along +Z: the six-wheeled hauler with crew pods, or a catamaran work boat at sea. */
export function buildReconVehicle(sea: boolean): THREE.Group {
  const g = new THREE.Group()
  if (!sea) {
    const truck = cloneModel('Hauler'), pods = cloneModel('LoadPods')
    if (truck) {
      g.add(truck)
      if (pods) g.add(pods)
      return g
    }
  }
  const box = (w: number, h: number, l: number, x: number, y: number, z: number, m: THREE.Material) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), m)
    b.position.set(x, y, z)
    g.add(b)
  }
  // Two hulls (or wheel sets), a deck, the cabin forward and a mast.
  for (const x of [-1.6, 1.6]) {
    const hullShape = new THREE.Mesh(new THREE.CapsuleGeometry(0.55, 8, 6, 14), radiatorMat)
    hullShape.rotation.x = Math.PI / 2
    hullShape.position.set(x, 0.25, 0)
    g.add(hullShape)
  }
  box(4, 0.18, 7.6, 0, 0.95, -0.2, hullDark)
  box(2.7, 1.7, 3.2, 0, 1.9, 1.2, radiatorMat)
  box(2.5, 0.5, 0.1, 0, 2.2, 2.82, panelMat)
  box(2.2, 0.8, 1.8, 0, 1.45, -2.4, gold)
  box(0.08, 2.4, 0.08, 0, 3.9, 0.4, hullDark)
  box(1.1, 0.12, 0.3, 0, 4.6, 0.4, hull)
  box(0.2, 0.2, 0.2, 0, 5.15, 0.4, warmLight)
  return g
}

/** Recon penetrator probe, nose at y = 0 and tail up; the Blender model when loaded, a cone otherwise. */
export function buildProbe(): THREE.Group {
  const g = new THREE.Group()
  const model = cloneModel('Probe')
  if (model) {
    g.add(model)
    return g
  }
  const body = new THREE.Mesh(new THREE.ConeGeometry(0.25, 1, 10), new THREE.MeshStandardMaterial({ color: 0xd0d4da, metalness: 0.7, roughness: 0.3 }))
  body.rotation.x = Math.PI
  body.position.y = 0.5
  g.add(body)
  return g
}

/**
 * Lander. Base at y = 0, up along +Y, height ≈ 1, front window toward +Z.
 * Uses the Blender model (tools/blender/lander.py) once loaded; the
 * capsule-and-legs stand-in below is the fallback.
 */
export function buildLander(): THREE.Group {
  const g = new THREE.Group()
  const model = cloneModel('Lander')
  if (model) {
    g.add(model)
    if (worldStyle === 'iceShell') addIceFeet(g)
    return g
  }
  if (worldStyle === 'iceShell') addIceFeet(g)
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.4, 0.6, 12), hull)
  body.position.y = 0.55
  g.add(body)
  const top = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.3, 12), hull)
  top.position.y = 1.0
  g.add(top)
  const shieldMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.06, 16), new THREE.MeshStandardMaterial({ color: 0x2a1a12, roughness: 0.9 }))
  shieldMesh.position.y = 0.24
  g.add(shieldMesh)
  for (let i = 0; i < 4; i++) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.4, 5), hullDark)
    const a = (i / 4) * Math.PI * 2
    leg.position.set(Math.cos(a) * 0.42, 0.14, Math.sin(a) * 0.42)
    leg.rotation.z = Math.cos(a) * 0.5
    leg.rotation.x = -Math.sin(a) * 0.5
    g.add(leg)
  }
  const win = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.06, 0.02), lightMat)
  win.position.set(0, 0.7, 0.3)
  g.add(win)
  return g
}

// ── World style ──────────────────────────────────────────────────────────────

/**
 * What kind of world the models are for. On an ice-shell world the landers
 * stand on wide snowshoe feet, pressurised buildings sit up on insulated
 * stilts (warm hulls on the ice would melt their way down), shelters are
 * mounds of sintered ice blocks, and there are a few local facilities.
 */
let worldStyle: NonNullable<PlanetArchetype['style']> = 'rocky'
export function setWorldStyle(style: PlanetArchetype['style']): void {
  worldStyle = style ?? 'rocky'
  regolith.color.setHex(worldStyle === 'lunar' ? 0x85827e : 0x8a5a40)
}

const greyed = { lunar: new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>(), ocean: new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>() }

/** Soil heaped on and dug up around the buildings is painted rust red in the model files; on a grey moon it is grey, and on decks at sea there is none: not even red dust on the concrete. */
function greySoil(root: THREE.Object3D): THREE.Object3D {
  const sea = worldStyle === 'ocean', done = greyed[sea ? 'ocean' : 'lunar'], limit = sea ? 1.08 : 1.7
  root.traverse(o => {
    const m = o as THREE.Mesh
    const col = m.isMesh && !Array.isArray(m.material) && m.material.name.startsWith('grain') ? m.geometry.getAttribute('color') : null
    if (!col) return
    let geo = done.get(m.geometry)
    if (!geo) {
      geo = new THREE.BufferGeometry()
      geo.index = m.geometry.index
      for (const [name, a] of Object.entries(m.geometry.attributes)) geo.setAttribute(name, a)
      const out = new Float32Array(col.count * 3)
      for (let i = 0; i < col.count; i++) {
        const r = col.getX(i), g = col.getY(i), b = col.getZ(i)
        // Only the reddish parts: concrete and rubber are grey already.
        const red = r > b * limit ? 1 : 0, l = (0.3 * r + 0.5 * g + 0.2 * b) * 1.7
        out[i * 3] = red ? l : r
        out[i * 3 + 1] = red ? l * 0.96 : g
        out[i * 3 + 2] = red ? l * 0.91 : b
      }
      geo.setAttribute('color', new THREE.BufferAttribute(out, 3))
      geo.boundingBox = m.geometry.boundingBox
      geo.boundingSphere = m.geometry.boundingSphere
      done.set(m.geometry, geo)
    }
    m.geometry = geo
  })
  return root
}

const footMat = new THREE.MeshStandardMaterial({ color: 0x3a3f46, roughness: 0.7, metalness: 0.4 })

/** Long splayed legs with broad pads, and a laser rangefinder under the hull for picking a flat block of ice. */
function addIceFeet(g: THREE.Group): void {
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.36, 6), footMat)
    leg.position.set(Math.cos(a) * 0.5, 0.13, Math.sin(a) * 0.5)
    leg.lookAt(Math.cos(a) * 0.9, -0.2, Math.sin(a) * 0.9)
    leg.rotateX(Math.PI / 2)
    g.add(leg)
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 0.025, 14), footMat)
    pad.position.set(Math.cos(a) * 0.62, 0.012, Math.sin(a) * 0.62)
    g.add(pad)
  }
  const lidar = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), lightMat)
  lidar.position.set(0, 0.2, 0.18)
  g.add(lidar)
}

const iceBlock = new THREE.MeshStandardMaterial({ color: 0xdfeaf2, roughness: 0.55, metalness: 0.05 })
const iceBlockDark = new THREE.MeshStandardMaterial({ color: 0xb9cad8, roughness: 0.6 })
const aerogel = new THREE.MeshStandardMaterial({ color: 0xc8d4e0, roughness: 0.9, transparent: true, opacity: 0.85 })
const brineMat = new THREE.MeshStandardMaterial({ color: 0x5a7f96, roughness: 0.15, metalness: 0.2 })
const saltMat = new THREE.MeshStandardMaterial({ color: 0xb08a6a, roughness: 0.95 })
const warmPipe = new THREE.MeshStandardMaterial({ color: 0xd87a3a, roughness: 0.5, metalness: 0.4 })

/** Buildings people live and work in: these stand on stilts above the ice. */
const ON_STILTS = new Set(['outpost', 'habitat', 'greenhouse', 'gestation', 'lab', 'fab', 'robotworks', 'cleanroom', 'depot', 'atmo', 'chem', 'workshop'])
const STILT_H = 0.09

/** Raise a building on insulated legs with aerogel pads. */
function onStilts(inner: THREE.Object3D): THREE.Group {
  const g = new THREE.Group()
  inner.position.y += STILT_H
  g.add(inner)
  const box = new THREE.Box3().setFromObject(inner)
  const w = Math.max(0.15, (box.max.x - box.min.x) / 2 - 0.05), d = Math.max(0.15, (box.max.z - box.min.z) / 2 - 0.05)
  for (const [x, z] of [[-w, -d], [w, -d], [-w, d], [w, d], [0, -d], [0, d]]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, STILT_H + 0.02, 6), footMat)
    leg.position.set(x, STILT_H / 2, z)
    g.add(leg)
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.015, 10), aerogel)
    pad.position.set(x, 0.0075, z)
    g.add(pad)
  }
  return g
}

/** Facilities only an ice-shell world has, and its versions of the usual ones. */
function buildIceBuilding(def: string): THREE.Group | null {
  const g = new THREE.Group()
  const add = (m: THREE.Mesh, x = 0, y = 0, z = 0) => { m.position.set(x, y, z); g.add(m); return m }
  switch (def) {
    case 'berm': {
      // A sunken habitat under a mound of sintered ice blocks; only the airlock shows.
      const m = add(new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), iceBlock))
      m.scale.set(1, 0.45, 0.8)
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2
        const b = add(new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.07, 0.1), i % 2 ? iceBlock : iceBlockDark), Math.cos(a) * 0.48, 0.035, Math.sin(a) * 0.38)
        b.rotation.y = -a
      }
      add(new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.12), footMat), 0, 0.06, 0.4)
      add(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.03, 0.01), warmLight), 0, 0.08, 0.465)
      return g
    }
    case 'thermal': {
      // Heat-pipe well: an insulated riser from the warm brine, a Stirling block, and radiator wings to the cold sky.
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.7, 10), warmPipe), 0, 0.35)
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.08, 12), footMat), 0, 0.04)
      add(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.2, 0.25), grey), 0, 0.12, 0.25)
      for (const sx of [-1, 1]) {
        const fin = add(new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.015, 0.34), radiatorMat), sx * 0.32, 0.42, -0.05)
        fin.rotation.z = sx * 0.18
      }
      add(new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffa050 })), 0, 0.72)
      return g
    }
    case 'borehole': {
      // Drill derrick over the hole, cable drum, and a steam plume from the melt water.
      const legs = 4
      for (let i = 0; i < legs; i++) {
        const a = (i / legs) * Math.PI * 2 + Math.PI / 4
        const leg = add(new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.02, 1.0, 5), grey), Math.cos(a) * 0.16, 0.48, Math.sin(a) * 0.16)
        leg.rotation.z = -Math.cos(a) * 0.15
        leg.rotation.x = Math.sin(a) * 0.15
      }
      add(new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.06, 0.12), grey), 0, 0.98)
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.9, 6), warmPipe), 0, 0.45)
      const drum = add(new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.18, 14), hullDark), -0.34, 0.14, 0.2)
      drum.rotation.x = Math.PI / 2
      add(new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.26), white), 0.3, 0.11, 0.25)
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.03, 16), brineMat), 0, 0.015)
      const steam = add(new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), new THREE.MeshBasicMaterial({ color: 0xeef6ff, transparent: true, opacity: 0.3, depthWrite: false })), 0, 1.1)
      steam.userData.plume = true
      return g
    }
    case 'seawater': {
      // Evaporation pans crusted with salt, settling tanks and a small refinery.
      for (let i = 0; i < 3; i++) {
        add(new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.04, 0.34), footMat), -0.3 + i * 0.3, 0.02, -0.22)
        add(new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.01, 0.32), i === 1 ? brineMat : saltMat), -0.3 + i * 0.3, 0.045, -0.22)
      }
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.32, 12), white), -0.25, 0.16, 0.25)
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.32, 12), white), 0, 0.16, 0.25)
      add(new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.26, 0.22), grey), 0.3, 0.13, 0.22)
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.5, 6), warmPipe), 0.3, 0.45, 0.22)
      return g
    }
    case 'pad': {
      // Levelled ice under bolted insulating plates, so the exhaust doesn't melt a crater.
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.5, 0.03, 24), iceBlockDark), 0, 0.015)
      for (let r = -2; r <= 2; r++) for (let c = -2; c <= 2; c++) {
        if (r * r + c * c > 5) continue
        add(new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.012, 0.15), padMat), c * 0.16, 0.036, r * 0.16)
      }
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2
        add(new THREE.Mesh(new THREE.SphereGeometry(0.025, 6, 4), lightMat), Math.cos(a) * 0.45, 0.04, Math.sin(a) * 0.45)
      }
      return g
    }
    case 'sabatier': {
      // Electrolysis stacks and two spherical cryo tanks (hydrogen larger than oxygen).
      add(new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 10), white), -0.22, 0.24, -0.05)
      add(new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 8), white), 0.25, 0.17, -0.1)
      for (let i = 0; i < 4; i++) add(new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.2, 0.18), grey), -0.2 + i * 0.12, 0.1, 0.3)
      return g
    }
  }
  return null
}

const tholinMat = new THREE.MeshStandardMaterial({ color: 0x6a4a2a, roughness: 0.95 })
const methaneMat = new THREE.MeshStandardMaterial({ color: 0x1a140f, roughness: 0.1, metalness: 0.3 })
const floatMat = new THREE.MeshStandardMaterial({ color: 0xd8862a, roughness: 0.6, metalness: 0.2 })

/** Facilities only a methane-sea world has. */
function buildMethaneBuilding(def: string): THREE.Group | null {
  const g = new THREE.Group()
  const add = (m: THREE.Mesh, x = 0, y = 0, z = 0) => { m.position.set(x, y, z); g.add(m); return m }
  switch (def) {
    case 'hydro': {
      // A low weir of ice blocks across a methane river, a turbine house and its outflow.
      add(new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.03, 0.34), methaneMat), 0, 0.015, -0.3)
      add(new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.02, 0.3), methaneMat), 0, 0.01, 0.32)
      add(new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.14, 0.14), tholinMat), 0, 0.07, 0)
      add(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.24, 0.22), white), 0.18, 0.2, 0)
      for (const x of [-0.25, -0.1]) {
        const pen = add(new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.3, 8), grey), x, 0.1, 0.05)
        pen.rotation.x = Math.PI / 2
      }
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.4, 5), grey), 0.32, 0.45, 0)
      add(new THREE.Mesh(new THREE.SphereGeometry(0.025, 6, 4), lightMat), 0.32, 0.66, 0)
      return g
    }
    case 'wind': {
      // A tall, slow turbine with broad blades for the dense air; the rotor is marked to turn.
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.05, 10), footMat), 0, 0.025)
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.04, 1.1, 8), white), 0, 0.55)
      add(new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.16), grey), 0, 1.12, 0.02)
      const rotor = new THREE.Group()
      rotor.position.set(0, 1.12, 0.12)
      rotor.userData.spin = 0.35
      g.add(rotor)
      rotor.add(new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), white))
      for (let i = 0; i < 3; i++) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.5, 0.012), white)
        const a = (i / 3) * Math.PI * 2
        blade.position.set(Math.sin(a) * 0.27, Math.cos(a) * 0.27, 0)
        blade.rotation.z = -a
        rotor.add(blade)
      }
      return g
    }
    case 'floater': {
      // An anchored platform on orange pontoons with a separation column and storage tanks.
      for (const z of [-0.3, 0.3]) {
        const p = add(new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.7, 4, 10), floatMat), 0, 0.03, z)
        p.rotation.z = Math.PI / 2
      }
      add(new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.04, 0.75), grey), 0, 0.13, 0)
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.6, 10), white), -0.2, 0.45, -0.1)
      for (const x of [0.1, 0.28]) add(new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), white), x, 0.25, 0.12)
      add(new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.18), white), 0.2, 0.22, -0.2)
      add(new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 4), redLight), -0.2, 0.77, -0.1)
      return g
    }
    case 'seabuoy': {
      // A spar buoy with an instrument mast, solar-less: a small fission battery in the hull.
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.12, 12), floatMat), 0, 0.04)
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.6, 6), grey), 0, 0.4)
      add(new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 0.08), white), 0, 0.55)
      add(new THREE.Mesh(new THREE.SphereGeometry(0.025, 6, 4), lightMat), 0, 0.73)
      return g
    }
  }
  return null
}

/** Facilities only a global ocean has. The top of the deck is y = 0; what holds it up is in seaPlatform.ts. */
function buildOceanBuilding(def: string): THREE.Group | null {
  const out = new THREE.Group(), g = new THREE.Group()
  // The parts below are laid out over a deck whose top is here.
  g.position.y = -0.1175
  out.add(g)
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); g.add(m); return m }
  const raft = (w: number, d: number) => { add(new THREE.BoxGeometry(w, DECK_BOX, d), grey, 0, 0.1175 - DECK_BOX / 2, 0) }
  switch (def) {
    case 'deck': {
      raft(0.95, 0.95)
      // Railings and marked places for what will stand here.
      for (const z of [-0.46, 0.46]) add(new THREE.BoxGeometry(0.95, 0.012, 0.012), white, 0, 0.17, z)
      for (const x of [-0.46, 0.46]) add(new THREE.BoxGeometry(0.012, 0.012, 0.95), white, x, 0.17, 0)
      for (const [x, z] of [[-0.23, -0.23], [0.23, -0.23], [-0.23, 0.23], [0.23, 0.23]]) add(new THREE.BoxGeometry(0.36, 0.006, 0.36), footMat, x, 0.121, z)
      for (const x of [-0.45, 0.45]) add(new THREE.SphereGeometry(0.02, 6, 4), lightMat, x, 0.2, 0.45)
      return out
    }
    case 'subhab': {
      // Only the way in shows: a shaft from the deck down through the waves to the hull below.
      raft(0.5, 0.5)
      add(new THREE.CylinderGeometry(0.15, 0.16, 0.14, 16), white, 0, 0.19, 0)
      add(new THREE.SphereGeometry(0.15, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2), white, 0, 0.26, 0)
      add(new THREE.BoxGeometry(0.09, 0.1, 0.03), floatMat, 0, 0.17, 0.155)
      add(new THREE.SphereGeometry(0.02, 6, 4), lightMat, 0, 0.42, 0)
      return out
    }
    case 'mine': {
      // A drilling rig: the derrick over the hole in the deck, the riser down to the vents, a crane and crew quarters.
      raft(1.04, 1.04)
      const y0 = 0.1175, h = 0.78
      for (const x of [-1, 1]) for (const z of [-1, 1]) {
        const leg = add(new THREE.CylinderGeometry(0.008, 0.012, h, 6), white, x * 0.08, y0 + h / 2, z * 0.08)
        leg.rotation.set(-z * 0.115, 0, x * 0.115)
      }
      for (let i = 0; i < 6; i++) {
        const y = y0 + 0.06 + i * 0.125, r = 0.125 - (y - y0) * 0.118
        for (const s of [-1, 1]) {
          add(new THREE.BoxGeometry(r * 2, 0.008, 0.008), white, 0, y, s * r)
          add(new THREE.BoxGeometry(0.008, 0.008, r * 2), white, s * r, y, 0)
          if (i < 5) {
            add(new THREE.BoxGeometry(0.006, 0.16, 0.006), white, 0, y + 0.062, s * r * 0.95).rotation.z = (i % 2 ? 1 : -1) * 0.95
            add(new THREE.BoxGeometry(0.006, 0.16, 0.006), white, s * r * 0.95, y + 0.062, 0).rotation.x = (i % 2 ? 1 : -1) * 0.95
          }
        }
      }
      add(new THREE.BoxGeometry(0.12, 0.05, 0.12), floatMat, 0, y0 + h, 0)
      add(new THREE.SphereGeometry(0.014, 6, 4), redLight, 0, y0 + h + 0.05, 0)
      add(new THREE.CylinderGeometry(0.018, 0.018, 1.3, 8), grey, 0, y0 - 0.35, 0)
      add(new THREE.BoxGeometry(0.3, 0.2, 0.34), white, -0.32, y0 + 0.1, -0.28)
      add(new THREE.BoxGeometry(0.24, 0.07, 0.26), white, -0.32, y0 + 0.235, -0.28)
      for (const x of [0.2, 0.38]) add(new THREE.CapsuleGeometry(0.07, 0.24, 4, 12), white, x, y0 + 0.09, -0.3).rotation.x = Math.PI / 2
      add(new THREE.BoxGeometry(0.26, 0.09, 0.2), rustMat, -0.32, y0 + 0.045, 0.3)
      add(new THREE.CylinderGeometry(0.03, 0.035, 0.24, 10), floatMat, 0.36, y0 + 0.12, 0.34)
      add(new THREE.BoxGeometry(0.42, 0.018, 0.022), floatMat, 0.2, y0 + 0.33, 0.24).rotation.set(0, 0.5, -0.35)
      return out
    }
    case 'seapad': {
      // A plain landing deck, there until the outpost builds its own: a painted circle, lamps and a net round the edge.
      add(new THREE.CylinderGeometry(0.62, 0.6, DECK_BOX, 8).rotateY(Math.PI / 8), grey, 0, 0.1175 - DECK_BOX / 2, 0)
      add(new THREE.CylinderGeometry(0.66, 0.6, 0.012, 8, 1, true).rotateY(Math.PI / 8), footMat, 0, 0.1, 0)
      add(new THREE.RingGeometry(0.36, 0.39, 40).rotateX(-Math.PI / 2), white, 0, 0.12, 0)
      for (let i = 0; i < 8; i++) add(new THREE.SphereGeometry(0.012, 6, 4), lightMat, Math.cos(i * Math.PI / 4) * 0.55, 0.125, Math.sin(i * Math.PI / 4) * 0.55)
      return out
    }
    case 'otec': {
      // Two heat-exchanger drums either side of the cold-water pipe, a turbine house between them.
      raft(0.95, 0.75)
      add(new THREE.CylinderGeometry(0.13, 0.13, 0.4, 18), white, 0, 0.3, 0)
      add(new THREE.TorusGeometry(0.14, 0.025, 8, 18), floatMat, 0, 0.5, 0).rotation.x = Math.PI / 2
      for (const x of [-0.3, 0.3]) {
        add(new THREE.CapsuleGeometry(0.1, 0.36, 4, 14), white, x, 0.23, 0).rotation.x = Math.PI / 2
        add(new THREE.CylinderGeometry(0.03, 0.03, 0.2, 8), grey, x / 2, 0.36, 0).rotation.z = Math.PI / 2
      }
      add(new THREE.BoxGeometry(0.24, 0.14, 0.16), grey, 0, 0.19, 0.25)
      return out
    }
    case 'ironworks': {
      // Settling tanks, rust red, and the reduction furnace beside them.
      raft(0.85, 0.85)
      for (const [x, z] of [[-0.22, -0.2], [0.2, -0.2], [-0.22, 0.2]]) {
        add(new THREE.CylinderGeometry(0.16, 0.16, 0.12, 18), white, x, 0.18, z)
        add(new THREE.CylinderGeometry(0.145, 0.145, 0.01, 18), rustMat, x, 0.243, z)
      }
      add(new THREE.CylinderGeometry(0.09, 0.12, 0.34, 12), grey, 0.22, 0.29, 0.22)
      add(new THREE.CylinderGeometry(0.03, 0.03, 0.2, 8), white, 0.22, 0.55, 0.22)
      return out
    }
    case 'magworks': {
      // A long cell house with its row of electrolysis cells, and a brine tank.
      raft(0.95, 0.85)
      add(new THREE.BoxGeometry(0.8, 0.2, 0.3), white, 0, 0.22, -0.18)
      for (let i = 0; i < 5; i++) add(new THREE.BoxGeometry(0.1, 0.06, 0.24), grey, -0.32 + i * 0.16, 0.35, -0.18)
      add(new THREE.CylinderGeometry(0.17, 0.17, 0.24, 18), white, -0.22, 0.24, 0.22)
      add(new THREE.BoxGeometry(0.3, 0.12, 0.2), floatMat, 0.2, 0.18, 0.22)
      return out
    }
    case 'algae': {
      // Racks of clear tubes full of green water.
      raft(0.85, 0.75)
      for (let i = 0; i < 6; i++) for (const y of [0.18, 0.28, 0.38]) add(new THREE.CylinderGeometry(0.032, 0.032, 0.6, 8), algaeMat, -0.3 + i * 0.12, y, 0).rotation.x = Math.PI / 2
      for (const z of [-0.31, 0.31]) add(new THREE.BoxGeometry(0.74, 0.34, 0.03), white, 0, 0.29, z)
      return out
    }
  }
  return null
}

/** An ordinary facility on its own piece of deck; a small one if it floats by itself. */
function onDeck(b: THREE.Object3D, w = 1.04): THREE.Group {
  const g = new THREE.Group()
  const raft = cloneModel(w > 0.8 ? 'O_raft' : 'O_raftS')
  if (raft) g.add(raft)
  else {
    g.add(new THREE.Mesh(new THREE.BoxGeometry(w, DECK_BOX, w), grey))
    g.children[0].position.y = -DECK_BOX / 2
  }
  g.add(b)
  return g
}

/** An ocean facility from the Blender kit (tools/blender/ocean.py) on its deck, or null. */
function oceanModel(def: string): THREE.Group | null {
  const model = cloneModel(`O_${def}`)
  if (!model) return null
  if (def !== 'seapad') return onDeck(model, def === 'subhab' ? 0.6 : 1.04)
  const g = new THREE.Group()
  g.add(model)
  return g
}

const rustMat = new THREE.MeshStandardMaterial({ color: 0x8c3d1e, roughness: 0.5 })
const algaeMat = new THREE.MeshStandardMaterial({ color: 0x4f9a3a, roughness: 0.2, emissive: 0x16380c, emissiveIntensity: 0.6 })

export function buildFlame(): THREE.Mesh {
  const m = new THREE.Mesh(
    new THREE.ConeGeometry(0.25, 1.2, 10, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xffb060, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false }),
  )
  m.rotation.x = Math.PI
  m.position.y = -0.45
  return m
}

// ── Base buildings. Footprint ≈ 1 × 1, base at y = 0. ────────────────────────

const white = new THREE.MeshStandardMaterial({ color: 0xe9e6df, roughness: 0.6, metalness: 0.1 })
const grey = new THREE.MeshStandardMaterial({ color: 0x8a8f96, roughness: 0.5, metalness: 0.5 })
const regolith = new THREE.MeshStandardMaterial({ color: 0x8a5a40, roughness: 1 })
const glass = new THREE.MeshStandardMaterial({ color: 0x88ffaa, transparent: true, opacity: 0.55, emissive: 0x1a5a2a, roughness: 0.2 })
const warmGlass = new THREE.MeshStandardMaterial({ color: 0xffd9a0, transparent: true, opacity: 0.6, emissive: 0x5a3010, roughness: 0.2 })
const padMat = new THREE.MeshStandardMaterial({ color: 0x5a5550, roughness: 0.95 })
const reactorGlow = new THREE.MeshBasicMaterial({ color: 0x66ccff })

/** A rotor model on its tower's hub, turned by the scene (userData.spin, radians per second). */
function addRotor(g: THREE.Group, name: string, x: number, y: number, z: number, spin: number): void {
  const rotor = cloneModel(name)
  if (!rotor) return
  const hub = new THREE.Group()
  hub.position.set(x, y, z)
  hub.rotation.z = Math.random() * Math.PI
  hub.userData.spin = spin
  hub.add(rotor)
  g.add(hub)
}

/** A steam plume the scene animates rising from height y. */
function addPlume(g: THREE.Group, x: number, y: number, z: number): void {
  const steam = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), new THREE.MeshBasicMaterial({ color: 0xeef6ff, transparent: true, opacity: 0.3, depthWrite: false }))
  steam.position.set(x, y, z)
  steam.userData.plume = true
  steam.userData.plumeY = y
  g.add(steam)
}

/** A world's own building from the Blender kit (tools/blender/worlds.py), with its moving parts, or null. */
function worldModel(prefix: 'I' | 'T', def: string): THREE.Group | null {
  const model = cloneModel(`${prefix}_${def}`)
  if (!model) return null
  const g = new THREE.Group()
  g.add(model)
  if (prefix === 'I' && def === 'borehole') addPlume(g, 0, 1.1, 0)
  if (prefix === 'T' && def === 'wind') addRotor(g, 'T_wind_rotor', 0, 1.06, 0.14, 0.35)
  return g
}

/** `deck` false: an ocean world's facility without the piece of deck it stands on (for a stage that has its own). */
export function buildBuilding(def: string, deck = true): THREE.Group {
  if (worldStyle === 'methaneSea') {
    const own = worldModel('T', def) ?? buildMethaneBuilding(def)
    if (own) return own
  }
  if (worldStyle === 'iceShell') {
    const own = worldModel('I', def) ?? buildIceBuilding(def)
    if (own) return own
    if (ON_STILTS.has(def)) return onStilts(buildBuildingBase(def))
  }
  if (worldStyle === 'ocean') {
    if (!deck) {
      const g = new THREE.Group(), top = cloneModel(`O_${def}`)
      return top ? g.add(top) : buildBuildingBase(def)
    }
    const own = oceanModel(def) ?? buildOceanBuilding(def)
    if (own) return own
    return onDeck(buildBuildingBase(def), def === 'wind' || def === 'commtower' ? 0.6 : 1.04)
  }
  return buildBuildingBase(def)
}

function buildBuildingBase(def: string): THREE.Group {
  // Blender kit (tools/blender/buildings.py); the primitives below are the fallback.
  // The life-goods workshop: a lab-sized hall with its goods stacked outside.
  const model = cloneModel(`B_${def}`) ?? (def === 'workshop' ? cloneModel('B_lab') : null)
  if (model) {
    const g = new THREE.Group()
    g.add(worldStyle === 'lunar' || worldStyle === 'ocean' ? greySoil(model) : model)
    if (def === 'workshop') addContainers(g)
    if (def === 'wind') addRotor(g, 'B_wind_rotor', 0, 0.86, 0.12, 0.6)
    if (def === 'geothermal') addPlume(g, -0.05, 0.5, 0.2)
    return g
  }
  return def === 'greenhouse' ? buildGreenhouse() : buildBuildingProcedural(def)
}

/** Stacked containers of finished goods along the workshop's front apron: what tells it apart from the lab hall it is built from. */
function addContainers(g: THREE.Group): void {
  const box = new THREE.Box3().setFromObject(g)
  const z = box.max.z - 0.06
  const paint = [0x9c4a38, 0xb98a3a, 0x3d6670, 0xb8b2a4].map(color => new THREE.MeshStandardMaterial({ color, roughness: 0.7, metalness: 0.25 }))
  ;[[-0.24, 0, 0], [-0.24, 1, 2], [-0.12, 0, 3], [0, 0, 1], [0, 1, 0], [0.12, 0, 2]].forEach(([x, level, c]) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.043, 0.042), paint[c])
    m.position.set(x, 0.045 + level * 0.045, z)
    g.add(m)
  })
}

function buildBuildingProcedural(def: string): THREE.Group {
  const g = new THREE.Group()
  const add = (m: THREE.Mesh, x = 0, y = 0, z = 0) => {
    m.position.set(x, y, z)
    g.add(m)
    return m
  }
  switch (def) {
    case 'outpost': {
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.42, 0.35, 16), white), 0, 0.175)
      add(new THREE.Mesh(new THREE.SphereGeometry(0.4, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), white), 0, 0.35)
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.5, 6), grey), 0.3, 0.6, 0.1)
      add(new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff4040 })), 0.3, 0.88, 0.1)
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2
        add(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 0.02), warmLight), Math.cos(a) * 0.42, 0.22, Math.sin(a) * 0.42).lookAt(Math.cos(a) * 9, 0.22, Math.sin(a) * 9)
      }
      break
    }
    case 'habitat': {
      const tube = add(new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.5, 6, 16), white), 0, 0.22)
      tube.rotation.z = Math.PI / 2
      for (let i = 0; i < 5; i++) add(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, 0.02), warmLight), -0.3 + i * 0.15, 0.26, 0.22)
      break
    }
    case 'berm': {
      const m = add(new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), regolith))
      m.scale.set(1, 0.6, 0.8)
      add(new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.1), grey), 0, 0.06, 0.42)
      break
    }
    case 'solar': {
      for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) {
        const p = add(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.01, 0.26), panelMat), -0.33 + c * 0.22, 0.1, -0.3 + r * 0.3)
        p.rotation.x = -0.35
      }
      break
    }
    case 'reactor': {
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.4, 12), grey), 0, 0.2)
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.05, 12), reactorGlow), 0, 0.42)
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2
        const fin = add(new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.5, 0.35), radiatorMat), Math.cos(a) * 0.38, 0.3, Math.sin(a) * 0.38)
        fin.rotation.y = -a
      }
      break
    }
    case 'fuelcell': {
      // Regenerative fuel cells: spherical hydrogen and oxygen tanks and a water tank on a skid, the cell stacks, and a radiator.
      add(new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.04, 0.62), hullDark), 0, 0.02)
      const tank = (x: number, z: number, r: number, m: THREE.Material) => {
        add(new THREE.Mesh(new THREE.SphereGeometry(r, 24, 16), m), x, 0.07 + r, z)
        const band = add(new THREE.Mesh(new THREE.TorusGeometry(r * 1.01, 0.006, 6, 28), grey), x, 0.07 + r, z)
        band.rotation.x = Math.PI / 2
        for (let i = 0; i < 4; i++) {
          const a = (i / 4 + 0.125) * Math.PI * 2
          add(new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.07 + r, 6), grey), x + Math.cos(a) * r * 0.92, (0.07 + r) / 2 + 0.02, z + Math.sin(a) * r * 0.92)
        }
        add(new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.05, 8), hullDark), x, 0.09 + 2 * r, z)
      }
      tank(-0.27, -0.13, 0.135, white)
      tank(0.03, -0.13, 0.135, white)
      tank(0.28, -0.16, 0.095, warmTank)
      // Water comes and goes between the tanks and the cells.
      const water = add(new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.26, 6, 14), grey), -0.22, 0.1, 0.17)
      water.rotation.z = Math.PI / 2
      for (let i = 0; i < 3; i++) {
        const x = 0.06 + i * 0.13
        add(new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.17, 0.2), white), x, 0.125, 0.16)
        add(new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.02, 0.006), warmLight), x, 0.17, 0.263)
        add(new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.06, 0.006), hullDark), x, 0.09, 0.262)
      }
      const pipe = (x0: number, z0: number, x1: number, z1: number, y: number) => {
        const len = Math.hypot(x1 - x0, z1 - z0)
        const p = add(new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, len, 6), grey), (x0 + x1) / 2, y, (z0 + z1) / 2)
        p.rotation.set(Math.PI / 2, 0, 0)
        p.rotation.order = 'YXZ'
        p.rotation.y = Math.atan2(x1 - x0, z1 - z0)
      }
      pipe(-0.27, 0.02, 0.32, 0.02, 0.06)
      for (const x of [-0.27, 0.03, 0.28]) pipe(x, -0.05, x, 0.08, 0.06)
      for (const x of [-0.27, 0, 0.27]) add(new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.2, 0.012), white), x, 0.18, -0.34)
      break
    }
    case 'rectenna': {
      const d = add(new THREE.Mesh(new THREE.CircleGeometry(0.48, 24), new THREE.MeshStandardMaterial({ color: 0x9aa6b0, wireframe: true })), 0, 0.03)
      d.rotation.x = -Math.PI / 2
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.3, 6), grey), 0, 0.15)
      break
    }
    case 'icemine': {
      add(new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.2, 0.3), grey), 0, 0.1)
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.06, 0.9, 6), hullDark), 0.15, 0.45)
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.25, 12), white), -0.25, 0.12, 0.2)
      break
    }
    case 'atmo': {
      add(new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.3, 0.35), grey), 0, 0.15)
      for (let i = 0; i < 3; i++) add(new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.3, 8), white), -0.15 + i * 0.15, 0.45)
      break
    }
    case 'greenhouse': {
      const m = add(new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.9, 16, 1, false, 0, Math.PI), glass), 0, 0)
      m.rotation.z = Math.PI / 2
      m.rotation.y = Math.PI / 2
      break
    }
    case 'sabatier': {
      add(new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 8), white), -0.2, 0.2, 0)
      add(new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 8), white), 0.2, 0.2, 0)
      add(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.25, 0.25), grey), 0, 0.125, 0.3)
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.6, 6), grey), 0.1, 0.3, 0.35)
      break
    }
    case 'mine': {
      const pit = add(new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.25, 0.08, 16), padMat), 0, 0.02)
      pit.scale.y = 0.6
      add(new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.6, 0.15), grey), 0.3, 0.3, 0.3)
      add(new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.25, 0.25), hullDark), -0.3, 0.125, 0.3)
      break
    }
    case 'chem': {
      add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.25, 0.3), grey), 0, 0.125)
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.5, 10), white), 0.3, 0.25, -0.2)
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.4, 10), white), -0.3, 0.2, -0.2)
      break
    }
    case 'fab': {
      add(new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.32, 0.5), white), 0, 0.16)
      add(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.2, 0.02), warmLight), 0, 0.12, 0.26)
      break
    }
    case 'pad': {
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.02, 24), padMat), 0, 0.01)
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2
        add(new THREE.Mesh(new THREE.SphereGeometry(0.025, 6, 4), lightMat), Math.cos(a) * 0.44, 0.03, Math.sin(a) * 0.44)
      }
      break
    }
    case 'gestation': {
      add(new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), warmGlass), 0, 0)
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.05, 16), white), 0, 0.02)
      break
    }
    case 'pfc': {
      add(new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.3, 0.5), grey), 0, 0.15)
      for (let i = 0; i < 3; i++) {
        add(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.2, 8), white), -0.2 + i * 0.2, 0.6, -0.15)
        const plume = add(new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffeedd, transparent: true, opacity: 0.25, depthWrite: false })), -0.2 + i * 0.2, 1.3, -0.15)
        plume.userData.plume = true
      }
      break
    }
    default:
      add(new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.3, 0.4), grey), 0, 0.15)
  }
  g.traverse(o => { if ((o as THREE.Mesh).isMesh) o.castShadow = false })
  return g
}


// ── Greenhouse ───────────────────────────────────────────────────────────────

const ghFrame = new THREE.MeshStandardMaterial({ color: 0xd9dcdf, roughness: 0.45, metalness: 0.6 })
const ghDark = new THREE.MeshStandardMaterial({ color: 0x3a3f46, roughness: 0.6, metalness: 0.4 })
/** Laminated glazing: mostly clear with a cool tint, so the frame and the rows inside read through it. */
const ghGlass = new THREE.MeshStandardMaterial({
  color: 0xbfd8e0, transparent: true, opacity: 0.2, roughness: 0.05, metalness: 0.1, depthWrite: false, side: THREE.DoubleSide,
})
const ghSoil = new THREE.MeshStandardMaterial({ color: 0x3b2a20, roughness: 1 })
const ghPlant = new THREE.MeshStandardMaterial({ color: 0x4f8a3c, roughness: 0.8, emissive: 0x0d2a0a })
/** LED grow bars: the warm pink of red-blue horticulture lights, on day and night. */
const ghGrow = new THREE.MeshBasicMaterial({ color: 0xff7ad9 })
const ghDoor = new THREE.MeshStandardMaterial({ color: 0xe0a040, roughness: 0.5, metalness: 0.3 })

/**
 * Pressurised greenhouse: a glazed barrel vault on a footing, white arch ribs
 * with purlins between them, solid end walls (one with the airlock), and
 * inside, raised planting beds in rows under pink LED grow bars.
 * Footprint ≈ 0.95 × 0.65, vault along X, base at y = 0.
 */
function buildGreenhouse(): THREE.Group {
  const g = new THREE.Group()
  const L = 0.84, R = 0.28, y0 = 0.03
  const add = (m: THREE.Mesh, x = 0, y = 0, z = 0) => { m.position.set(x, y, z); g.add(m); return m }
  // Footing and floor.
  add(new THREE.Mesh(new THREE.BoxGeometry(L + 0.06, y0, 2 * R + 0.06), ghDark), 0, y0 / 2)
  // Planting beds in four rows along the vault, each a soil trough with a ridge of crops.
  for (const z of [-0.17, -0.06, 0.06, 0.17]) {
    const h = 0.05 + 0.04 * (1 - Math.abs(z) / 0.2)
    add(new THREE.Mesh(new THREE.BoxGeometry(L - 0.1, 0.03, 0.07), ghSoil), 0, y0 + 0.015, z)
    const crop = add(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, L - 0.12, 8, 1), ghPlant), 0, y0 + 0.03 + h * 0.4, z)
    crop.rotation.z = Math.PI / 2
    crop.scale.set(1, 1, h / 0.06)
  }
  // Grow bars under the roof.
  for (const z of [-0.12, 0, 0.12]) add(new THREE.Mesh(new THREE.BoxGeometry(L - 0.12, 0.008, 0.012), ghGrow), 0, y0 + R * 0.78, z)
  // Glazed vault (a half cylinder along X).
  const vault = new THREE.Mesh(new THREE.CylinderGeometry(R, R, L, 24, 1, true, 0, Math.PI), ghGlass)
  vault.rotation.z = Math.PI / 2
  vault.renderOrder = 2
  add(vault, 0, y0, 0)
  // Arch ribs across the vault.
  const ribs = 7
  for (let k = 0; k < ribs; k++) {
    const rib = new THREE.Mesh(new THREE.TorusGeometry(R + 0.003, 0.007, 4, 24, Math.PI), ghFrame)
    rib.rotation.y = Math.PI / 2
    add(rib, -L / 2 + (k * L) / (ribs - 1), y0, 0)
  }
  // Purlins along the vault, splitting the glazing into panels.
  for (let i = 1; i < 6; i++) {
    const a = (i / 6) * Math.PI
    const p = new THREE.Mesh(new THREE.BoxGeometry(L, 0.006, 0.006), ghFrame)
    p.rotation.x = -a
    add(p, 0, y0 + Math.sin(a) * (R + 0.002), Math.cos(a) * (R + 0.002))
  }
  // Solid end walls; the east one carries the airlock.
  for (const s of [-1, 1]) {
    const wall = new THREE.Mesh(new THREE.CircleGeometry(R + 0.006, 24, 0, Math.PI), ghFrame)
    wall.rotation.y = (s * Math.PI) / 2
    add(wall, (s * (L + 0.006)) / 2, y0, 0)
    const back = wall.clone()
    back.rotation.y = (-s * Math.PI) / 2
    add(back, (s * (L - 0.002)) / 2, y0, 0)
  }
  add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.15, 0.13), ghFrame), L / 2 + 0.05, y0 + 0.075, 0)
  add(new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.1, 0.06), ghDoor), L / 2 + 0.1, y0 + 0.055, 0)
  // Service bay on the other end: heat exchanger and water tank.
  add(new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.09, 0.2), ghDark), -L / 2 - 0.045, y0 + 0.045, 0.08)
  add(new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.1, 12), ghFrame), -L / 2 - 0.045, y0 + 0.05, -0.12)
  return g
}
