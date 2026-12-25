/**
 * The last shot of the opening story, played in the game's own scene: the ark burns into orbit
 * engine first, turns, and the camera pulls out in one move from beside the hull to the view the
 * game starts in. Pure geometry here (scene.ts applies it), so the ends can be tested.
 */
import * as THREE from 'three'
import type { Game } from '../sim/game'
import { sunFixed } from '../sim/orbit'

/** Seconds. The pull-out begins while the ark is still turning, so nothing ever stops. */
export const ARRIVAL = { burn: 0.7, burnEnd: 4.6, turnEnd: 7.6, pull: 5.2, end: 12.6 }

/** Where the camera stands when a game starts, in planet radii. */
export const HOME_VIEW: [number, number, number] = [0.6, 1.4, 3.6]

/** Where over the planet the ark should come in: in sunlight, and on the side the game's first view shows. */
export function arrivalSpot(g: Game): [number, number, number] {
  const home = new THREE.Vector3(...HOME_VIEW).normalize()
  const sun = new THREE.Vector3(...(g.terrain.starDir ?? sunFixed(g.planet))).normalize()
  const at = home.clone()
  for (let k = 0.5; k < 3; k += 0.1) {
    const v = home.clone().addScaledVector(sun, k).normalize()
    if (v.dot(home) < 0.4) break
    at.copy(v)
    if (v.dot(sun) >= 0.4) break
  }
  return at.toArray()
}

export interface ArrivalPose {
  pos: THREE.Vector3
  target: THREE.Vector3
  up: THREE.Vector3
  /** Map lines, icons and the survey overlay, 0–1. */
  aids: number
  /** Engine power 0–1. */
  burn: number
  /** How far the ark is turned engine first, radians. */
  turn: number
  /** Black over the picture, 0–1. */
  fade: number
}

const ease = (a: number, b: number, t: number) => THREE.MathUtils.smootherstep(t, a, b)

/** `ship` is the ark's place, `q` its attitude along the orbit, `size` its length (all in planet radii). */
export function arrivalPose(t: number, ship: THREE.Vector3, q: THREE.Quaternion, size: number): ArrivalPose {
  const home = new THREE.Vector3(...HOME_VIEW)
  const k = ease(ARRIVAL.pull, ARRIVAL.end, t)
  // Beside the hull, a little above, drifting round while the engine burns.
  const a = 0.62 + Math.min(t, ARRIVAL.end) * 0.05
  const near = new THREE.Vector3(Math.cos(a), 0.4, Math.sin(a)).applyQuaternion(q)
  const far = home.clone().sub(ship)
  const d0 = size * 2.5, d1 = far.length()
  // Equal steps in scale: the ark shrinks at an even rate all the way out.
  const d = d0 * Math.pow(d1 / d0, k)
  const swing = new THREE.Quaternion().slerp(new THREE.Quaternion().setFromUnitVectors(near.clone().normalize(), far.clone().normalize()), ease(ARRIVAL.pull, ARRIVAL.end - 1.5, t))
  const pos = ship.clone().addScaledVector(near.normalize().applyQuaternion(swing), d)
  // The eye moves from the ark to the whole world as the ark becomes a point.
  const w = THREE.MathUtils.smoothstep(Math.pow(d / d1, 0.6), 0, 1)
  const target = ship.clone().multiplyScalar(1 - w)
  const up = ship.clone().normalize().lerp(new THREE.Vector3(0, 1, 0), ease(ARRIVAL.pull, ARRIVAL.end - 1, t)).normalize()
  return {
    pos, target, up,
    aids: THREE.MathUtils.smoothstep(k, 0.72, 1),
    burn: ease(ARRIVAL.burn, ARRIVAL.burn + 0.6, t) * (1 - ease(ARRIVAL.burnEnd - 0.5, ARRIVAL.burnEnd, t)),
    turn: Math.PI * (1 - ease(ARRIVAL.burnEnd + 0.2, ARRIVAL.turnEnd, t)),
    fade: 1 - THREE.MathUtils.smoothstep(t, 0.05, 1),
  }
}

/** Game seconds the ark is behind its place on the orbit: it glides in and is there when the clock starts. */
export function arrivalLag(t: number): number {
  const left = Math.max(0, ARRIVAL.end - t)
  return (9 * left * left) / ARRIVAL.end
}
