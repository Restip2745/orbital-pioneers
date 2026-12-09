/**
 * CharacterProfile: everything the game needs about one person or robot, all derived
 * from a seed (plus any hand-picked parts), so the same seed always gives the same
 * face, name, department and role.
 */
import { hashSeed } from '../sim/rng'
import { generatePortrait, KindRequest, PortraitSpec } from './index'
import { NAME_POOLS } from './names'
import { CULTURES, DEPARTMENTS, PortraitKind, ROBOT_MODELS } from './parts'

export interface CharacterProfile {
  seed: string
  kind: PortraitKind
  /** 男 / 女 / 機器人 */
  sexLabel: string
  /** Cultural background (humans only). */
  culture?: string
  name: string
  /** Short form for tight spaces: given name plus the family name's first character, e.g. 阿瑪拉·奧. */
  shortName: string
  dept: string
  deptColor: string
  role: string
  /** Robot model type, e.g. 挖掘型 (robots only). */
  model?: string
  spec: PortraitSpec
}

const ROLES: string[][] = [
  ['指揮官', '大副', '領航員', '通訊官'],
  ['工程師', '反應爐技師', '維修技師', '系統工程師'],
  ['醫師', '生物學家', '護理師', '遺傳學家'],
  ['地質學家', '化學家', '測繪員', '礦物分析師'],
  ['維安官', '救援隊員', 'EVA 巡邏員'],
  ['補給官', '農藝師', '登陸艇駕駛', '廚務長'],
]
const ROBOT_NICK = ['老鐵', '螞蟻', '阿布', '跳跳', '小鏟', '磐石', '燈籠', '豆豆', '鐵牛', '飛輪', '咕咕', '扳手', '團長', '路標', '小灰', '雷達']

function pick<T>(h: number, list: T[]): T {
  return list[h % list.length]
}

function personName(seed: string, culture: number, female: boolean): { name: string; shortName: string } {
  const pool = NAME_POOLS[culture] ?? NAME_POOLS[0]
  const h = hashSeed(`${seed}:name`)
  const h2 = hashSeed(`${seed}:family`)
  const given = h % 100 < 14 ? pick(h >>> 7, pool.neutral) : pick(h >>> 7, female ? pool.female : pool.male)
  const fam = pick(h2, pool.family)
  const family = Array.isArray(fam) ? fam[female ? 1 : 0] : fam
  if (pool.order === 'east') return { name: family + given, shortName: family + given }
  return { name: `${given}·${family}`, shortName: `${given}·${family[0]}.` }
}

export function profileFromSpec(seed: string, spec: PortraitSpec): CharacterProfile {
  const p = spec.parts
  const dept = DEPARTMENTS[p.dept ?? 0]
  const hr = hashSeed(`${seed}:role`)
  if (spec.kind === 'robot') {
    const [code, model] = ROBOT_MODELS[p.dept ?? 0]
    const nick = hr % 3 === 0 ? `「${pick(hr >>> 3, ROBOT_NICK)}」` : ''
    const id = `${code}-${String(p.serial ?? 0).padStart(3, '0')}`
    return { seed, kind: 'robot', sexLabel: '機器人', name: id + nick, shortName: id, dept: dept.name, deptColor: dept.c!, role: `${model}機器人`, model, spec }
  }
  const female = spec.kind === 'female'
  const { name, shortName } = personName(seed, p.culture ?? 0, female)
  return {
    seed, kind: spec.kind, sexLabel: female ? '女' : '男', culture: CULTURES[p.culture ?? 0].name,
    name, shortName, dept: dept.name, deptColor: dept.c!, role: pick(hr, ROLES[p.dept ?? 0]), spec,
  }
}

export function generateCharacter(seed: string, kind: KindRequest = 'any', locks: Record<string, number> = {}): CharacterProfile {
  return profileFromSpec(seed, generatePortrait(seed, kind, locks))
}
