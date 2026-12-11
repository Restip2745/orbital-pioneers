/**
 * Name pools by cultural background (same order as CULTURES in parts.ts), with male,
 * female and gender-neutral given names, written the way the game writes foreign
 * names in Traditional Chinese. Slavic surnames have male/female forms.
 */

import { hashSeed } from '../sim/rng'

export interface NamePool {
  /** 'east' = family name first, no separator; 'west' = given·family. */
  order: 'east' | 'west'
  family: (string | [string, string])[]
  male: string[]
  female: string[]
  neutral: string[]
}

export const NAME_POOLS: NamePool[] = [
  { // 華人
    order: 'east',
    family: '林陳王張李吳周趙黃許鄭謝郭何羅葉蔡宋江方高馮沈韓曾彭蕭潘杜孟'.split(''),
    male: ['宇恆', '子謙', '承翰', '柏宇', '冠廷', '明哲', '建宏', '振宇', '浩然', '致遠', '立群', '定邦', '天佑', '向陽', '北辰', '啟明', '書豪', '嘉豪'],
    female: ['若晴', '思妤', '品妍', '雨彤', '詩涵', '心怡', '曉薇', '靜宜', '佳穎', '書瑤', '芷寧', '映雪', '語桐', '采薇', '湘雲', '望舒', '雅婷', '婉君'],
    neutral: ['星河', '初夏', '南星', '子安', '以晨', '安然', '亦舟'],
  },
  { // 日本
    order: 'east',
    family: ['森田', '佐藤', '高橋', '中村', '小林', '渡邊', '山本', '加藤', '鈴木', '藤原', '石川', '早川'],
    male: ['健', '拓海', '大輔', '翔太', '蓮', '悠真', '隼人', '誠', '涼介'],
    female: ['優子', '美咲', '葵', '結衣', '千尋', '七海', '遙', '彩花', '紗希'],
    neutral: ['光', '薰', '真琴', '渚', '晶'],
  },
  { // 韓國
    order: 'east',
    family: ['金', '李', '朴', '崔', '鄭', '姜', '尹', '韓', '徐', '申'],
    male: ['敏俊', '志勳', '賢宇', '在亨', '東旭', '成浩', '泰民'],
    female: ['智媛', '秀雅', '恩惠', '瑞妍', '夏恩', '敏貞', '有娜'],
    neutral: ['珉', '智允', '海印'],
  },
  { // 斯拉夫
    order: 'west',
    family: [['彼得洛夫', '彼得洛娃'], ['伊凡諾夫', '伊凡諾娃'], ['沃爾科夫', '沃爾科娃'], ['索科洛夫', '索科洛娃'], ['莫羅佐夫', '莫羅佐娃'], '科瓦奇', '諾瓦克', '科瓦連科'],
    male: ['伊凡', '德米特里', '亞歷克賽', '米哈伊爾', '尤里', '謝爾蓋', '帕維爾', '博格丹'],
    female: ['安雅', '娜塔莎', '葉卡捷琳娜', '伊琳娜', '塔蒂亞娜', '薇拉', '斯維特拉娜', '奧爾加'],
    neutral: ['薩沙', '熱尼亞', '瓦利亞'],
  },
  { // 拉丁
    order: 'west',
    family: ['羅德里格斯', '費雷拉', '克魯茲', '索托', '羅西', '加西亞', '門多薩', '莫拉萊斯', '巴爾加斯', '里韋拉'],
    male: ['馬特奧', '盧卡斯', '迭戈', '哈維爾', '加布里埃爾', '拉斐爾', '安德烈斯', '托馬斯'],
    female: ['伊莎貝拉', '艾琳娜', '瑪雅', '卡蜜拉', '露西亞', '瓦倫蒂娜', '索菲亞', '卡塔莉娜'],
    neutral: ['亞歷克斯', '阿里爾', '克里斯'],
  },
  { // 南亞
    order: 'west',
    family: ['夏爾馬', '帕特爾', '雷迪', '古普塔', '拉奧', '梅塔', '奈爾', '喬希'],
    male: ['阿爾瓊', '拉胡爾', '維克拉姆', '卡比爾', '羅漢', '阿南德', '德夫'],
    female: ['帕薇', '普莉雅', '阿南雅', '卡維婭', '迪薇雅', '米拉', '塔拉'],
    neutral: ['基蘭', '薩伊', '阿什'],
  },
  { // 中東
    order: 'west',
    family: ['哈桑', '法拉赫', '汗', '阿巴斯', '拉希德', '薩利赫', '納賽爾', '哈達德'],
    male: ['卡里姆', '奧馬爾', '塔里克', '優素福', '薩米爾', '哈米德', '扎伊德'],
    female: ['阿依莎', '娜迪亞', '萊拉', '雅斯敏', '法蒂瑪', '瑪麗安', '薩爾瑪'],
    neutral: ['努爾', '薩巴', '達里'],
  },
  { // 非洲
    order: 'west',
    family: ['奧孔科沃', '恩科莫', '阿迪耶米', '奧卡福', '恩萬科', '巴洛貢', '基普羅普', '奧蒂諾', '曼薩雷'],
    male: ['克瓦米', '楚克武', '塞昆', '馬庫', '埃梅卡', '基托', '塔博'],
    female: ['阿瑪拉', '恩戈齊', '阿杜瓦', '茲瑪', '伊菲', '娜拉', '瑪卡'],
    neutral: ['奧拉', '奇迪', '阿德'],
  },
  { // 歐美
    order: 'west',
    family: ['林德', '尼爾森', '貝克', '杜邦', '霍夫曼', '卡特', '莫雷爾', '哈根', '沃克'],
    male: ['湯瑪斯', '拉斯', '尤納斯', '艾瑞克', '亨利', '盧卡', '奧斯卡'],
    female: ['索菲', '英格麗', '艾瑪', '克萊兒', '芙蕾雅', '露易絲', '漢娜'],
    neutral: ['羅賓', '艾利克斯', '喬丹', '諾亞'],
  },
]

function pick<T>(h: number, list: T[]): T {
  return list[h % list.length]
}

/** A name that fits a cultural background and sex, stable for a seed. */
export function personName(seed: string, culture: number, female: boolean): { name: string; shortName: string } {
  const pool = NAME_POOLS[culture] ?? NAME_POOLS[0]
  const h = hashSeed(`${seed}:name`)
  const h2 = hashSeed(`${seed}:family`)
  const given = h % 100 < 14 ? pick(h >>> 7, pool.neutral) : pick(h >>> 7, female ? pool.female : pool.male)
  const fam = pick(h2, pool.family)
  const family = Array.isArray(fam) ? fam[female ? 1 : 0] : fam
  if (pool.order === 'east') return { name: family + given, shortName: family + given }
  return { name: `${given}·${family}`, shortName: `${given}·${family[0]}.` }
}
