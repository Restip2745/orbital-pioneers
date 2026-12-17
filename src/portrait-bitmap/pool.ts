/**
 * Picture pool metadata (no image data), safe to use from the simulation: which pre-drawn
 * portraits exist and which one a person gets. The images themselves load in index.ts.
 */
import { hashSeed } from '../sim/rng'
import manifest from './art/manifest.json'
import roster from '../../scripts/portrait-roster.json'

export interface ArtEntry {
  id: string
  stem: string
  sex: 'm' | 'f' | 'r'
  culture: number
  dept: number
  scale: number
  /** Patch boxes on the 512 px canvas: [x0, y0, x1, y1]. */
  patches: Partial<Record<'blink' | 'talk1' | 'talk2' | 'talk3', [number, number, number, number]>>
}

export const ART_POOL: ArtEntry[] = manifest as ArtEntry[]
export const ART_BY_STEM = new Map(ART_POOL.map((e) => [e.stem, e]))

/** Stencil numbers painted on the robots (from the prompt roster), so names can match the art. */
export const ART_CODES: Record<string, string> = Object.fromEntries((roster.characters as { id: string; code?: string }[]).filter((c) => c.code).map((c) => [c.id, c.code!]))

/** Department (DEPARTMENTS order) a game role belongs to, so the uniform fits the job. */
export function deptForRole(role: string): number | undefined {
  if (/船長|大副|領航|通訊|教師/.test(role)) return 0
  if (/工程|技師|系統|建造|維修/.test(role)) return 1
  if (/醫|生態|生物/.test(role)) return 2
  if (/地質|化學|挖掘/.test(role)) return 3
  if (/維安|巡邏|救援/.test(role)) return 4
  if (/農藝|補給|駕駛|搬運|後勤/.test(role)) return 5
  return undefined
}

/**
 * The picture for a person: same department as their role when the pool has one, else any
 * picture of the right kind; robots match on their model prefix (RG, CN, ...) first. With
 * `used`, a face that no one alive has yet wins over a better-fitting repeat.
 */
export function artForPerson(key: string, kind: 'human' | 'robot', role: string, name = '', used?: Set<string>): ArtEntry | undefined {
  const all = ART_POOL.filter((e) => (kind === 'robot') === (e.sex === 'r'))
  if (!all.length) return undefined
  let fit = all
  if (kind === 'robot') {
    const prefix = name.slice(0, 2)
    const byCode = all.filter((e) => ART_CODES[e.id]?.startsWith(prefix))
    if (byCode.length) fit = byCode
  } else {
    const d = deptForRole(role)
    const same = d === undefined ? [] : all.filter((e) => e.dept === d)
    if (same.length) fit = same
  }
  // Prefer a face nobody alive has yet: first one that fits the job, then any.
  const h = hashSeed(`${key}:art`)
  const free = (list: ArtEntry[]) => (used ? list.filter((e) => !used.has(e.stem)) : [])
  for (const list of [free(fit), free(all), fit]) if (list.length) return list[h % list.length]
  return all[h % all.length]
}
