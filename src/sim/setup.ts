/**
 * Putting a new outpost up. The kit doesn't unfold itself: the team grades the
 * ground, rolls out the solar array and assembles the core habitat, a few sols'
 * work for a full crew. Until both stand, everyone lives in what they came in
 * (the lander stays on the ground for them, or the rovers of a pioneer team),
 * and the outpost doesn't count as founded.
 */
import type { Game } from './game'
import { ROBOT, WHO } from './game'
import { seaWork } from './ocean'
import type { BaseState, BuildingState, Mission } from './state'

/** What they live in meanwhile: their lander, the wreck of it after a crash, or a pioneer team's rovers. */
export type SetupShelter = 'lander' | 'wreck' | 'rover'

export interface SetupState {
  /** When the work began. */
  t: number
  shelter: SetupShelter
  /** The kit's own buildings (uid): the core and the solar array. */
  kit: number[]
  /** Stage of the core last reported. */
  stage?: number
}

/** The kit's buildings, in the order the crews take them. */
export const KIT_DEFS = ['outpost', 'solar']
/** Hours a lander needs to close up and leave once the outpost no longer needs it. */
export const LANDER_LEAVE_H = 2

const STAGES = [
  { from: 0, land: '整地打錨', sea: '展開浮體', say: '套件卸下來了，開始整地、打地錨。', saySea: '套件卸下來了，浮體正在充氣展開。' },
  { from: 0.15, land: '架設骨架', sea: '架設骨架', say: '地基弄平了，開始架核心艙的骨架。', saySea: '浮體站穩了，開始架核心艙的骨架。' },
  { from: 0.5, land: '艙壁充氣固化', sea: '艙壁充氣固化', say: '骨架鎖好了，艙壁開始充氣，要等它固化。' },
  { from: 0.8, land: '維生管線與氣密測試', sea: '維生管線與氣密測試', say: '艙壁硬了，正在接維生管線，接著測氣密。' },
] as const

const stageAt = (progress: number) => STAGES.reduce((a, x, i) => (progress >= x.from ? i : a), 0)

/** What is being done on the core now. */
export function stageName(g: Game, x: BuildingState): string {
  const s = STAGES[stageAt(x.progress)]
  return g.terrain.ocean ? s.sea : s.land
}

/** Outposts that are up and running. */
export const standing = (g: Game): BaseState[] => g.state.bases.filter(b => !b.setup)

const work = (g: Game, def: string) => g.buildingDef(def).labor

/** Sols from touchdown to a working outpost for a team, on an average day; Infinity with nobody to do it. */
export function setupSols(g: Game, site: { col: number; row: number }, adults: number, robots: number): number {
  const hands = (adults * g.humanLaborMul() + robots * ROBOT.labor * g.robotEfficiency()) * seaWork(g, site)
  return hands > 0 ? KIT_DEFS.reduce((a, d) => a + work(g, d), 0) / hands : Infinity
}

/** Sols left at today's pace. */
export function setupLeft(g: Game, b: BaseState): number {
  if (!b.setup) return 0
  const left = b.buildings.filter(x => b.setup!.kit.includes(x.uid) && !x.done).reduce((a, x) => a + (1 - x.progress) * work(g, x.def), 0)
  return b.rates.labor > 1e-6 ? left / b.rates.labor : Infinity
}

/** 0–1 over the whole kit. */
export function setupProgress(g: Game, b: BaseState): number {
  if (!b.setup) return 1
  const kit = b.buildings.filter(x => b.setup!.kit.includes(x.uid))
  const all = kit.reduce((a, x) => a + work(g, x.def), 0)
  return all > 0 ? kit.reduce((a, x) => a + x.progress * work(g, x.def), 0) / all : 1
}

/** The outpost this lander is waiting for: its people still live aboard. */
export function waitsFor(g: Game, m: Mission): BaseState | undefined {
  if (m.kind !== 'outpost' || m.phase !== 'surface') return undefined
  const b = g.state.bases.find(x => x.id === m.baseId)
  return b?.setup?.shelter === 'lander' && b.adults > 0 ? b : undefined
}

/** Where they live meanwhile, in words. */
export const SHELTER_NAME: Record<SetupShelter, string> = { lander: '登陸艇', wreck: '登陸艇殘骸的避難艙', rover: '探測車' }

/** When a waiting lander can leave, as things stand (game seconds). Looked at again every step. */
export function leaveAt(g: Game, b: BaseState): number {
  return g.state.t + Math.min(60, setupLeft(g, b)) * g.solSeconds + LANDER_LEAVE_H * 3600
}

/** After each step's construction: report the core's stages, and open the outpost once the whole kit stands. */
export function stepSetup(g: Game): void {
  for (const b of g.state.bases) {
    const su = b.setup
    if (!su) continue
    const core = b.buildings.find(x => su.kit.includes(x.uid) && x.def === 'outpost')
    if (core && !core.done && core.progress > 0) {
      const i = stageAt(core.progress)
      if (i !== su.stage) {
        su.stage = i
        const st = STAGES[i]
        g.say(`b:${b.id}`, g.terrain.ocean && 'saySea' in st ? st.saySea : st.say, { who: WHO.build })
      }
    }
    const lander = g.state.missions.find(m => waitsFor(g, m) === b)
    if (b.buildings.some(x => su.kit.includes(x.uid) && !x.done)) {
      if (lander && !lander.stormHold) lander.phaseEnd = leaveAt(g, b)
      continue
    }
    b.setup = undefined
    if (lander) lander.phaseEnd = g.state.t + LANDER_LEAVE_H * 3600
    g.opened(b, su)
  }
}
