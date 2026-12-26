/**
 * Which piece of music belongs to which part of the long game. The colony's
 * story is told by its milestones (src/sim/saga.ts); the soundtrack follows
 * them, one looping track per stage.
 */

export interface MusicStage {
  id: string
  /** Shown in the settings / now-playing line. */
  name: string
  /** File under public/music/. */
  file: string
  /** The track loops the stretch [loopStart, loopEnd) seconds of its file. */
  loopStart: number
  loopEnd: number
  /** Tempo and bar length, used to start a transition on a phrase boundary. */
  bpm: number
  beatsPerBar: number
  /** The stage begins once ANY of these milestones is reached (empty = from the start). */
  after: string[]
}

/**
 * Stages in story order. The furthest stage the colony has reached plays.
 * Loop points and tempos come from scripts/music-loops.py (see docs/music.md).
 */
export const STAGES: MusicStage[] = [
  // "Uncharted Orbit": the ark circles an unknown world, before anyone lands.
  { id: 'survey', name: '軌道測繪', file: 'stage1-survey.mp3', loopStart: 0.5, loopEnd: 77.3917, bpm: 74.9, beatsPerBar: 4, after: [] },
  // "First Light on Krios": the first habitat on the ground.
  { id: 'outpost', name: '第一座前哨', file: 'stage2-outpost.mp3', loopStart: 0.5, loopEnd: 72.3827, bpm: 80.1, beatsPerBar: 4, after: ['outpost'] },
  // "The Quiet Table": outposts feed themselves, children are born, towns grow.
  { id: 'homestead', name: '家園', file: 'stage3-homestead.mp3', loopStart: 0.5, loopEnd: 83.3321, bpm: 84, beatsPerBar: 4, after: ['selfOutpost', 'born', 'town'] },
  // "The Geometry of Home": the ground makes its own electronics and stands on its own.
  { id: 'standing', name: '自立', file: 'stage4-standing.mp3', loopStart: 0.5, loopEnd: 72.6862, bpm: 93.1, beatsPerBar: 4, after: ['electronics', 'standing'] },
  // "Cold Iron Anchor": an orbital shipyard, the second ark's keel is laid.
  { id: 'shipyard', name: '軌道船塢', file: 'stage5-shipyard.mp3', loopStart: 0.5, loopEnd: 103.0633, bpm: 74.9, beatsPerBar: 4, after: ['shipyard'] },
  // "Where the Ark Remains": the second ark is finished and waits for its crew.
  { id: 'ark2', name: '第二艘方舟', file: 'stage6-ark2.mp3', loopStart: 0.5, loopEnd: 80.5962, bpm: 74.9, beatsPerBar: 4, after: ['ark2', 'floatingCity'] },
]

/** The stage the colony is in, given the milestones reached so far. */
export function stageFor(done: Record<string, number>): MusicStage {
  let cur = STAGES[0]
  for (const s of STAGES) if (!s.after.length || s.after.some(id => done[id] !== undefined)) cur = s
  return cur
}
