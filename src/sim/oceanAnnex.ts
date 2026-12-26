import type { Game } from './game'
import { annexName, annexRange, levelDef, regionSteps } from './hinterland'
import type { Annex, BaseState } from './state'

/**
 * Hinterland rigs are moored: they can't come along when their outpost leaves.
 * Another outpost in reach with room for them takes them over; otherwise they
 * are shut down and wait, and start again if an outpost of theirs comes back
 * within reach. Returns what happened, as text for the log.
 */
export function clearAnnexes(g: Game, b: BaseState, lost: Annex[]): string {
  const out: string[] = []
  for (const a of lost) {
    const name = annexName(b, a)
    const heir = g.state.bases.find(x => x !== b && a.done && levelDef(x).annexes > (x.annexes?.length ?? 0) && regionSteps(x.col, x.row, a.col, a.row) <= annexRange(g, x))
    if (!heir) { out.push(`${name}的設備先停機等候。`); continue }
    const moved = b.buildings.filter(x => x.annex === a.id)
    b.buildings = b.buildings.filter(x => x.annex !== a.id)
    b.annexes = b.annexes!.filter(x => x !== a)
    ;(heir.annexes ??= []).push(a)
    heir.buildings.push(...moved)
    out.push(`${name}移交給「${heir.name}」。`)
  }
  return out.join('')
}
