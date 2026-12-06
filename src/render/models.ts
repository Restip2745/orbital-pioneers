import * as THREE from 'three'

/**
 * Procedural models. Everything is built from primitives so the game has no
 * external art dependency; each builder can later be swapped for a glTF.
 */

const hull = new THREE.MeshStandardMaterial({ color: 0xb8bec6, metalness: 0.75, roughness: 0.38 })
const hullDark = new THREE.MeshStandardMaterial({ color: 0x4a5058, metalness: 0.6, roughness: 0.5 })
const gold = new THREE.MeshStandardMaterial({ color: 0xc9a14a, metalness: 0.9, roughness: 0.3 })
const radiatorMat = new THREE.MeshStandardMaterial({ color: 0xe8e2d4, metalness: 0.1, roughness: 0.7, side: THREE.DoubleSide })
const panelMat = new THREE.MeshStandardMaterial({ color: 0x1b2a52, metalness: 0.5, roughness: 0.3, side: THREE.DoubleSide, emissive: 0x050a18 })
const lightMat = new THREE.MeshBasicMaterial({ color: 0x9fe8ff })
const warmLight = new THREE.MeshBasicMaterial({ color: 0xffc070 })
const engineGlow = new THREE.MeshBasicMaterial({ color: 0x66aaff, transparent: true, opacity: 0.85 })

/**
 * The colony ship. Nose along +Z, "up" along +Y. About 1 unit long; the
 * scene scales it down.
 */
export function buildShip(): { group: THREE.Group; ring: THREE.Object3D; landers: THREE.Object3D[] } {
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
  // Stasis / cargo modules: hexagonal clusters along the spine.
  for (let k = 0; k < 3; k++) {
    for (let i = 0; i < 6; i++) {
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.13, 6), k === 1 ? gold : hull)
      const a = (i / 6) * Math.PI * 2
      pod.rotation.x = Math.PI / 2
      pod.position.set(Math.cos(a) * 0.075, Math.sin(a) * 0.075, 0.17 - k * 0.15)
      g.add(pod)
    }
  }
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
  const glow = new THREE.Mesh(new THREE.CircleGeometry(0.055, 16), engineGlow)
  glow.position.z = -0.515
  glow.rotation.y = Math.PI
  g.add(glow)
  // Docked landers.
  const landers: THREE.Object3D[] = []
  for (let i = 0; i < 3; i++) {
    const l = buildLander()
    l.scale.setScalar(0.09)
    const a = (i / 3) * Math.PI * 2 + 0.5
    l.position.set(Math.cos(a) * 0.12, Math.sin(a) * 0.12, 0.05)
    l.rotation.x = Math.PI / 2
    g.add(l)
    landers.push(l)
  }
  // Navigation lights.
  const red = new THREE.Mesh(new THREE.SphereGeometry(0.008, 6, 6), new THREE.MeshBasicMaterial({ color: 0xff3030 }))
  red.position.set(-0.47, 0, -0.26)
  g.add(red)
  const green = new THREE.Mesh(new THREE.SphereGeometry(0.008, 6, 6), new THREE.MeshBasicMaterial({ color: 0x30ff60 }))
  green.position.set(0.47, 0, -0.26)
  g.add(green)
  return { group: g, ring, landers }
}

/** Lander: capsule + legs. Base at y = 0, up along +Y. Height ≈ 1. */
export function buildLander(): THREE.Group {
  const g = new THREE.Group()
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

export function buildBuilding(def: string): THREE.Group {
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

/** Scaffolding cage shown while a building is under construction. */
export function buildScaffold(): THREE.LineSegments {
  const geo = new THREE.EdgesGeometry(new THREE.BoxGeometry(0.9, 0.6, 0.9, 2, 2, 2))
  const m = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xffcc55, transparent: true, opacity: 0.8 }))
  m.position.y = 0.3
  return m
}
