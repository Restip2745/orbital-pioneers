import { hashSeed } from './rng'
import { artForPerson } from '../portrait-bitmap/pool'
import { personName } from '../portrait/names'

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
  /** Pre-drawn portrait (art stem); older saves have none and get one picked on display. */
  art?: string
}

export interface Fallen {
  name: string
  role: string
  t: number
  where: string
}

const SURNAMES = '林陳王張李吳周趙黃許鄭謝郭何羅葉蔡宋江方高馮沈韓曾彭蕭潘杜孟'.split('')
const GIVEN = ['宇恆', '若晴', '子謙', '思妤', '承翰', '品妍', '柏宇', '雨彤', '冠廷', '詩涵', '明哲', '心怡', '凱文', '曉薇', '建宏', '靜宜', '振宇', '佳穎',
  '浩然', '書瑤', '致遠', '芷寧', '立群', '映雪', '定邦', '語桐', '天佑', '采薇', '向陽', '湘雲', '星河', '初夏', '北辰', '望舒', '啟明', '南星']
const FOREIGN = ['瑪雅·羅德里格斯', '伊凡·彼得洛夫', '阿依莎·汗', '森田優子', '卡里姆·哈桑', '艾琳娜·索托', '奧拉·恩科莫', '湯瑪斯·林德', '帕薇·夏爾馬',
  '盧卡斯·費雷拉', '安雅·科瓦奇', '金敏俊', '索菲·杜邦', '馬特奧·羅西', '阿瑪拉·奧孔科沃', '拉斯·尼爾森', '娜迪亞·法拉赫', '佐藤健', '伊莎貝拉·克魯茲', '尤納斯·貝克']
const ROLES: [string, number][] = [['工程師', 24], ['技師', 18], ['農藝師', 12], ['地質學家', 10], ['醫師', 8], ['化學家', 8], ['生態學家', 6], ['駕駛員', 7], ['教師', 4], ['通訊員', 3]]
const CREW_ROLES = ['船長', '領航員', '船醫', '地質官', '反應爐技師', '通訊官', '工程官', '登陸艇駕駛', '化學官', '大副', '系統官', '補給官']
const ROBOT_TYPES: [string, string][] = [['挖掘型', 'RG'], ['搬運型', 'HL'], ['建造型', 'CN'], ['維修型', 'MT']]
const ROBOT_NICK = ['老鐵', '螞蟻', '阿布', '跳跳', '小鏟', '磐石', '燈籠', '豆豆', '鐵牛', '飛輪', '咕咕', '扳手', '團長', '路標', '小灰', '雷達']

function pick<T>(h: number, list: T[]): T {
  return list[h % list.length]
}

/** Deterministic name and role for a new person, from the game seed and their id. */
export function makePerson(seed: string, id: number, kind: 'human' | 'robot', origin: Person['origin'], crewIndex: number, salt = 0, used?: Set<string>): Pick<Person, 'name' | 'role' | 'art'> {
  const h = hashSeed(`${seed}:person:${id}:${salt}`)
  const h2 = hashSeed(`${seed}:role:${id}`)
  if (kind === 'robot') {
    const [type, prefix] = pick(h, ROBOT_TYPES)
    const nick = (h2 % 3 === 0) ? `「${pick(h2 >>> 3, ROBOT_NICK)}」` : ''
    const name = `${prefix}-${String(100 + (id % 900)).padStart(3, '0')}${nick}`
    return { name, role: type, art: artForPerson(`${seed}:${id}`, 'robot', type, name, used)?.stem }
  }
  let role: string
  if (origin === 'crew') role = CREW_ROLES[Math.min(crewIndex, CREW_ROLES.length - 1)]
  else {
    let w = h2 % ROLES.reduce((a, r) => a + r[1], 0)
    role = ROLES[0][0]
    for (const [r, n] of ROLES) { if (w < n) { role = r; break } w -= n }
    if (origin === 'born') role = `${role}（本地出生）`
  }
  // The face comes first (it fits the role's department), then a name that fits the face's
  // sex and cultural background.
  const art = artForPerson(`${seed}:${id}:${salt}`, 'human', role, '', used)
  if (art) return { name: personName(`${seed}:person:${id}:${salt}`, art.culture, art.sex === 'f').name, role, art: art.stem }
  const name = h % 10 < 7 ? pick(h >>> 4, SURNAMES) + pick(h >>> 9, GIVEN) : pick(h >>> 4, FOREIGN)
  return { name, role }
}
