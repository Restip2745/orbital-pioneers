import type { MissionPhase } from '../sim/state'

/**
 * Whether a lander's engine is firing, at share `k` (0–1) of its flight phase.
 * It coasts between burns, so the plume goes out in mid-flight. With no air to
 * slow it down, a descent has to brake on the engine alone and starts earlier.
 */
export function engineBurning(phase: MissionPhase, k: number, airless: boolean): boolean {
  switch (phase) {
    case 'descent': return k < 0.12 || k > (airless ? 0.5 : 0.62)
    case 'hop': return k < 0.3 || k > 0.7
    case 'ascent': return k < 0.65
    default: return false
  }
}
