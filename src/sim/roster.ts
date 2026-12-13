import { hashSeed } from './rng'
import { deptForRole } from '../portrait-bitmap/pool'
import { partsCharacter } from '../portrait-parts/index'

/** A named colonist, crew member or robot. Stasis sleepers and embryos stay anonymous. */
export interface Person {
  id: number
  name: string
  kind: 'human' | 'robot'
  role: string
  /** 'ship', `b<baseId>` or `m<missionId>`. */
  loc: string
  since: number
  origin: 'crew' | 'awoken' | 'born' | 'built'
  /** Old pre-drawn portrait (art stem), from saves before part-layer faces. */
  art?: string
  /** Part-layer face: `sex|seed` for the portrait generator. */
  face?: string
}

export interface Fallen {
  name: string
  role: string
  t: number
  where: string
}

const ROLES: [string, number][] = [['工程師', 24], ['技師', 18], ['農藝師', 12], ['地質學家', 10], ['醫師', 8], ['化學家', 8], ['生態學家', 6], ['駕駛員', 7], ['教師', 4], ['通訊員', 3]]
const CREW_ROLES = ['船長', '領航員', '船醫', '地質官', '反應爐技師', '通訊官', '工程官', '登陸艇駕駛', '化學官', '大副', '系統官', '補給官']
const ROBOT_TYPES: [string, string][] = [['挖掘型', 'RG'], ['搬運型', 'HL'], ['建造型', 'CN'], ['維修型', 'MT']]
const ROBOT_NICK = ['老鐵', '螞蟻', '阿布', '跳跳', '小鏟', '磐石', '燈籠', '豆豆', '鐵牛', '飛輪', '咕咕', '扳手', '團長', '路標', '小灰', '雷達']

function pick<T>(h: number, list: T[]): T {
  return list[h % list.length]
}

/** Deterministic name and role for a new person, from the game seed and their id. */
export function makePerson(seed: string, id: number, kind: 'human' | 'robot', origin: Person['origin'], crewIndex: number, salt = 0): Pick<Person, 'name' | 'role' | 'face'> {
  const h = hashSeed(`${seed}:person:${id}:${salt}`)
  const h2 = hashSeed(`${seed}:role:${id}`)
  if (kind === 'robot') {
    const [type, prefix] = pick(h, ROBOT_TYPES)
    const nick = (h2 % 3 === 0) ? `「${pick(h2 >>> 3, ROBOT_NICK)}」` : ''
    const name = `${prefix}-${String(100 + (id % 900)).padStart(3, '0')}${nick}`
    return { name, role: type, face: `r|${seed}:${id}` }
  }
  let role: string
  if (origin === 'crew') role = CREW_ROLES[Math.min(crewIndex, CREW_ROLES.length - 1)]
  else {
    let w = h2 % ROLES.reduce((a, r) => a + r[1], 0)
    role = ROLES[0][0]
    for (const [r, n] of ROLES) { if (w < n) { role = r; break } w -= n }
    if (origin === 'born') role = `${role}（本地出生）`
  }
  // The face is generated from part layers (uniform from the role's department); the name
  // comes with it, so it fits the face's sex and cultural background.
  const sex = (h >>> 3) % 2 ? 'm' : 'f'
  const key = `${seed}:${id}:${salt}`
  const c = partsCharacter(key, { sex, dept: deptForRole(role) })
  return { name: c.name, role, face: `${sex}|${key}` }
}
