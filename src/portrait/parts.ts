/**
 * Part catalogue for the portrait generator. Every part is an index into one of
 * these option lists, so a portrait is fully described by a handful of small
 * numbers (see PortraitSpec in index.ts).
 *
 * Weights: `m` / `f` are the relative chances for male and female humans; an
 * option with weight 0 can still be chosen by hand in the test page.
 */

export type PortraitKind = 'male' | 'female' | 'robot'

export interface PartOption {
  name: string
  /** Weight for male, female (humans) or the single weight for robots. */
  m?: number
  f?: number
  w?: number
  /** Colour value for colour parts. */
  c?: string
  /** Secondary colour (accent / glow etc.). */
  c2?: string
}

export interface PartDef {
  key: string
  label: string
  options: PartOption[]
  /** Optional weight override that can look at parts already rolled. */
  bias?: (opt: PartOption, idx: number, parts: Record<string, number>, kind: PortraitKind) => number
}

// ---------------------------------------------------------------- humans

export const BACKDROPS: PartOption[] = [
  { name: '深空藍', c: '#0c1a2e', c2: '#6fd8ff', w: 3 },
  { name: '艦橋綠', c: '#0b231f', c2: '#5ef0a8', w: 2 },
  { name: '警戒琥珀', c: '#241808', c2: '#ffc857', w: 2 },
  { name: '醫療緋紅', c: '#260c11', c2: '#ff6b6b', w: 1.5 },
  { name: '科研紫', c: '#191030', c2: '#b48cff', w: 1.5 },
  { name: '鋼灰', c: '#14191f', c2: '#9fb3c8', w: 2 },
]

const SKIN: PartOption[] = [
  { name: '瓷白', c: '#fbe3d2', m: 1, f: 1 },
  { name: '淺膚', c: '#f3cdb0', m: 1.4, f: 1.4 },
  { name: '暖杏', c: '#e8b68f', m: 1.4, f: 1.4 },
  { name: '蜜色', c: '#d39a6c', m: 1.2, f: 1.2 },
  { name: '小麥', c: '#b97d52', m: 1, f: 1 },
  { name: '棕褐', c: '#965f3b', m: 1, f: 1 },
  { name: '深棕', c: '#734429', m: 0.9, f: 0.9 },
  { name: '烏木', c: '#55301c', m: 0.8, f: 0.8 },
]

const FACE: PartOption[] = [
  { name: '鵝蛋臉', m: 1, f: 3 },
  { name: '圓臉', m: 1, f: 2 },
  { name: '方臉', m: 3, f: 0.6 },
  { name: '長臉', m: 2, f: 1 },
  { name: '心形臉', m: 0.5, f: 2.5 },
  { name: '稜角臉', m: 2.5, f: 0.8 },
]

const AGE: PartOption[] = [
  { name: '青年', m: 4, f: 4 },
  { name: '中年', m: 3, f: 3 },
  { name: '年長', m: 1.3, f: 1.3 },
]

const EYES: PartOption[] = [
  { name: '杏眼', m: 2, f: 3 },
  { name: '圓眼', m: 1, f: 2.5 },
  { name: '細長眼', m: 2.5, f: 1 },
  { name: '內雙垂眼', m: 2, f: 1.5 },
  { name: '單眼皮', m: 2, f: 2 },
  { name: '疲憊眼', m: 1.5, f: 0.8 },
  { name: '銳利眼', m: 2, f: 1.5 },
]

const EYE_COLOR: PartOption[] = [
  { name: '深褐', c: '#3a2415', m: 4, f: 4 },
  { name: '褐色', c: '#6b4426', m: 3, f: 3 },
  { name: '榛色', c: '#80682f', m: 1.5, f: 1.5 },
  { name: '綠色', c: '#4f8a4c', m: 1, f: 1 },
  { name: '藍色', c: '#3f7fc0', m: 1.2, f: 1.2 },
  { name: '灰色', c: '#7d8c99', m: 1, f: 1 },
  { name: '琥珀', c: '#c08a2a', m: 0.6, f: 0.6 },
]

const BROWS: PartOption[] = [
  { name: '平直', m: 3, f: 1.5 },
  { name: '細彎', m: 0.3, f: 3 },
  { name: '濃眉', m: 3, f: 0.6 },
  { name: '劍眉', m: 2.5, f: 1 },
  { name: '八字眉', m: 1, f: 1.5 },
  { name: '粗獷', m: 1.5, f: 0.2 },
  { name: '挑眉', m: 1, f: 2 },
]

const NOSE: PartOption[] = [
  { name: '小巧', m: 1, f: 3 },
  { name: '挺直', m: 3, f: 2 },
  { name: '寬鼻', m: 2, f: 1 },
  { name: '鷹勾', m: 1.5, f: 0.5 },
  { name: '圓鼻頭', m: 1.5, f: 1.5 },
  { name: '翹鼻', m: 0.5, f: 2 },
]

const MOUTH: PartOption[] = [
  { name: '平和', m: 3, f: 2 },
  { name: '微笑', m: 2, f: 3 },
  { name: '薄唇', m: 2, f: 1 },
  { name: '豐唇', m: 0.6, f: 2.5 },
  { name: '撇嘴笑', m: 1.5, f: 1 },
  { name: '嚴肅', m: 2, f: 1 },
  { name: '咧嘴笑', m: 1, f: 1 },
]

export const HAIR_STYLES: PartOption[] = [
  { name: '光頭', m: 1, f: 0.05 },
  { name: '平頭', m: 2.5, f: 0.3 },
  { name: '短髮', m: 4, f: 0.5 },
  { name: '旁分', m: 3, f: 1.2 },
  { name: '油頭', m: 2, f: 0.3 },
  { name: '側剃', m: 2, f: 0.8 },
  { name: '短捲髮', m: 2, f: 1 },
  { name: '爆炸頭', m: 0.8, f: 0.8 },
  { name: '中長亂髮', m: 1.5, f: 1 },
  { name: '鮑伯頭', m: 0.1, f: 3 },
  { name: '長直髮', m: 0.2, f: 3 },
  { name: '長捲髮', m: 0.1, f: 2 },
  { name: '馬尾', m: 0.4, f: 3 },
  { name: '丸子頭', m: 0.3, f: 2.5 },
  { name: '精靈短髮', m: 0.2, f: 2.5 },
  { name: '雙辮', m: 0, f: 1.5 },
  { name: '頭巾', m: 0, f: 0.7 },
]

const HAIR_COLOR: PartOption[] = [
  { name: '黑', c: '#1f1a1b', m: 5, f: 5 },
  { name: '深棕', c: '#3d2618', m: 4, f: 4 },
  { name: '棕', c: '#6b4227', m: 3, f: 3 },
  { name: '赤褐', c: '#93401f', m: 1.2, f: 1.5 },
  { name: '金', c: '#d6ad5e', m: 1.2, f: 1.5 },
  { name: '淺金', c: '#ecd59c', m: 0.6, f: 0.8 },
  { name: '灰', c: '#8d9096', m: 0.3, f: 0.3 },
  { name: '銀白', c: '#e4e4e0', m: 0.2, f: 0.2 },
  { name: '青綠染', c: '#2aa6a1', m: 0.2, f: 0.4 },
  { name: '洋紅染', c: '#b23c7e', m: 0.1, f: 0.4 },
]

const FACIAL_HAIR: PartOption[] = [
  { name: '無', m: 6, f: 1 },
  { name: '鬍渣', m: 2.5, f: 0 },
  { name: '八字鬍', m: 1, f: 0 },
  { name: '山羊鬍', m: 1.2, f: 0 },
  { name: '落腮鬍', m: 1.5, f: 0 },
  { name: '絡腮短鬚', m: 1, f: 0 },
]

const SUIT: PartOption[] = [
  { name: '飛行服', m: 3, f: 3 },
  { name: 'EVA 頸環', m: 2, f: 2 },
  { name: '立領制服', m: 2.5, f: 2.5 },
  { name: '實驗袍', m: 1.5, f: 1.5 },
  { name: '工裝背心', m: 2, f: 1.5 },
  { name: '高領背帶', m: 1.5, f: 2 },
]

const SUIT_COLOR: PartOption[] = [
  { name: '救援橘', c: '#e0732f', m: 2, f: 2 },
  { name: '艦隊藍', c: '#2d4a73', m: 3, f: 3 },
  { name: '石板灰', c: '#56616d', m: 2, f: 2 },
  { name: '橄欖綠', c: '#66713f', m: 1.5, f: 1.5 },
  { name: '月白', c: '#d9dee4', m: 1.5, f: 1.5 },
  { name: '酒紅', c: '#7a2f3a', m: 1, f: 1 },
  { name: '深青', c: '#2b7275', m: 1.5, f: 1.5 },
]

const GEAR: PartOption[] = [
  { name: '無', m: 5, f: 5 },
  { name: '耳麥', m: 1.5, f: 1.5 },
  { name: '耳掛通訊器', m: 1.5, f: 1.5 },
  { name: 'HUD 眼鏡', m: 1.2, f: 1.2 },
  { name: '義眼', m: 0.6, f: 0.4 },
  { name: '額上護目鏡', m: 1, f: 1 },
  { name: '鼻氧管', m: 0.5, f: 0.5 },
  { name: '單邊戰術目鏡', m: 1.2, f: 1 },
]

const MARK: PartOption[] = [
  { name: '無', m: 6, f: 6 },
  { name: '臉頰疤痕', m: 1.2, f: 0.6 },
  { name: '斷眉疤', m: 1, f: 0.4 },
  { name: '雀斑', m: 1, f: 1.5 },
  { name: '痣', m: 0.8, f: 1.2 },
  { name: '識別刺青', m: 0.6, f: 0.6 },
  { name: '紅暈', m: 0.2, f: 1.5 },
]

/**
 * Cultural background: drives the name pool and nudges (never dictates) skin, hair and
 * eye colours. Colonists are a mixed crew, so every combination stays possible.
 */
export const CULTURES: PartOption[] = [
  { name: '華人', w: 2.2 }, { name: '日本', w: 1.2 }, { name: '韓國', w: 1 }, { name: '斯拉夫', w: 1.3 },
  { name: '拉丁', w: 1.4 }, { name: '南亞', w: 1.4 }, { name: '中東', w: 1.1 }, { name: '非洲', w: 1.3 }, { name: '歐美', w: 1.5 },
]

const SKIN_BIAS = [
  [1.5, 3, 3, 1.5, 0.5, 0.2, 0.05, 0.02], [2, 3, 2.5, 1.2, 0.4, 0.1, 0.05, 0.02], [2, 3, 2.5, 1.2, 0.4, 0.1, 0.05, 0.02],
  [3, 3, 1.5, 0.4, 0.1, 0.05, 0.02, 0.02], [0.8, 1.5, 2.5, 3, 2.5, 1.2, 0.5, 0.2], [0.05, 0.3, 1.2, 2.5, 3, 2.5, 1.2, 0.4],
  [0.3, 1, 2.5, 3, 2.5, 1, 0.3, 0.05], [0.02, 0.02, 0.1, 0.5, 1.5, 3, 3, 3], [2.5, 3, 2, 0.8, 0.3, 0.2, 0.1, 0.05],
]
const HAIR_BIAS = [
  [6, 3, 0.6, 0.1, 0.1, 0.05, 1, 1, 0.3, 0.3], [6, 3, 0.6, 0.1, 0.1, 0.05, 1, 1, 0.4, 0.4], [6, 3, 0.6, 0.1, 0.1, 0.05, 1, 1, 0.4, 0.4],
  [0.6, 2, 3, 0.8, 2, 1.5, 1, 1, 0.3, 0.3], [3, 4, 2, 0.5, 0.4, 0.2, 1, 1, 0.3, 0.3], [6, 3, 0.5, 0.1, 0.05, 0.02, 1, 1, 0.3, 0.3],
  [5, 4, 1, 0.2, 0.1, 0.05, 1, 1, 0.2, 0.2], [7, 2, 0.2, 0.05, 0.05, 0.02, 1, 1, 0.3, 0.3], [1, 2.5, 3, 1.2, 2.5, 1.5, 1, 1, 0.4, 0.4],
]
const EYE_BIAS = [
  [6, 3, 0.3, 0.05, 0.05, 0.1, 0.2], [6, 3, 0.3, 0.05, 0.05, 0.1, 0.2], [6, 3, 0.3, 0.05, 0.05, 0.1, 0.2],
  [0.6, 1, 1.2, 1.5, 3, 2.5, 0.3], [3, 3, 1.5, 0.6, 0.4, 0.3, 0.5], [6, 3, 0.5, 0.2, 0.05, 0.1, 0.4],
  [4, 3, 1.5, 0.6, 0.2, 0.2, 0.8], [6, 2, 0.3, 0.05, 0.05, 0.05, 0.3], [1, 1.5, 1.5, 1.5, 2.5, 1.5, 0.3],
]

/** Colony departments: colour shows on uniform stripes, robot paint and the card tag. */
export const DEPARTMENTS: PartOption[] = [
  { name: '指揮', c: '#e8c35a', w: 1 }, { name: '工程', c: '#ff9a3c', w: 2.2 }, { name: '生醫', c: '#5ee8c8', w: 1.3 },
  { name: '地質', c: '#c9a274', w: 1.5 }, { name: '維安', c: '#ff5f5f', w: 1.1 }, { name: '後勤', c: '#6fb6ff', w: 2 },
]

export const HUMAN_PARTS: PartDef[] = [
  { key: 'bg', label: '背景', options: BACKDROPS },
  { key: 'culture', label: '文化', options: CULTURES },
  { key: 'dept', label: '部門', options: DEPARTMENTS },
  { key: 'skin', label: '膚色', options: SKIN, bias: (_o, i, p) => SKIN_BIAS[p.culture ?? 0][i] },
  { key: 'face', label: '臉型', options: FACE },
  { key: 'age', label: '年齡', options: AGE },
  { key: 'eyes', label: '眼型', options: EYES },
  { key: 'eyeColor', label: '瞳色', options: EYE_COLOR, bias: (_o, i, p) => EYE_BIAS[p.culture ?? 0][i] },
  { key: 'brows', label: '眉毛', options: BROWS },
  { key: 'nose', label: '鼻子', options: NOSE },
  { key: 'mouth', label: '嘴巴', options: MOUTH },
  {
    key: 'hair', label: '髮型', options: HAIR_STYLES,
    bias: (_o, i, p) => (i === 7 ? (p.culture === 7 ? 3 : 0.3) : i === 16 ? (p.culture === 6 || p.culture === 5 ? 2.5 : 0.3) : 1),
  },
  {
    key: 'hairColor', label: '髮色', options: HAIR_COLOR,
    // Older people go grey much more often.
    bias: (_o, i, p) => HAIR_BIAS[p.culture ?? 0][i] * (p.age === 2 ? (i === 6 || i === 7 ? 12 : 1) : p.age === 1 && i === 6 ? 2 : 1),
  },
  { key: 'facialHair', label: '鬍子', options: FACIAL_HAIR },
  { key: 'suit', label: '服裝', options: SUIT },
  { key: 'suitColor', label: '服色', options: SUIT_COLOR },
  { key: 'gear', label: '配件', options: GEAR },
  { key: 'mark', label: '特徵', options: MARK },
  // Shoulder width: women average narrower than men (see shoulderScale in human.ts),
  // and each sex spreads across a range so builds vary.
  {
    key: 'build', label: '肩寬', options: [
      { name: '窄肩', m: 1, f: 1.5 }, { name: '偏窄', m: 2, f: 2.5 }, { name: '標準', m: 3, f: 3 }, { name: '偏寬', m: 2.5, f: 1.5 }, { name: '寬肩', m: 1.5, f: 0.6 },
    ],
  },
]

// ---------------------------------------------------------------- robots

/** Robot model code and type for each department (same order as DEPARTMENTS). */
export const ROBOT_MODELS: [string, string][] = [['CM', '通訊型'], ['CN', '建造型'], ['MD', '醫療型'], ['RG', '挖掘型'], ['SV', '巡邏型'], ['HL', '搬運型']]

export const ROBOT_PARTS: PartDef[] = [
  { key: 'bg', label: '背景', options: BACKDROPS },
  { key: 'dept', label: '部門', options: DEPARTMENTS },
  {
    key: 'shell', label: '頭殼', options: [
      { name: '方盒', w: 3 }, { name: '圓頂', w: 2.5 }, { name: '膠囊', w: 2 }, { name: '六角', w: 2 },
      { name: '梯形工業', w: 2 }, { name: '球形', w: 1.5 }, { name: '頭盔', w: 1.5 },
    ],
  },
  {
    key: 'shellColor', label: '塗裝', options: [
      { name: '潔白', c: '#d5dae0', w: 2 }, { name: '安全橘', c: '#c9743a', w: 2 }, { name: '槍灰', c: '#5d6773', w: 2.5 },
      { name: '工業黃', c: '#c4a145', w: 2 }, { name: '軍綠', c: '#6c7752', w: 1.5 }, { name: '鋼藍', c: '#4f7096', w: 2 },
      { name: '鏽紅', c: '#8e4b36', w: 1 }, { name: '霧黑', c: '#2d3238', w: 1 },
    ],
  },
  {
    key: 'sensor', label: '顯示面板', options: [
      { name: '圓角螢幕', w: 3 }, { name: '寬幅條屏', w: 2 }, { name: '八角面板', w: 2 }, { name: '圓形顯示器', w: 1.5 },
      { name: '弧形護目', w: 2 }, { name: '盾形面板', w: 1.5 }, { name: 'CRT 曲面', w: 1.5 },
    ],
  },
  {
    key: 'glow', label: '光色', options: [
      { name: '青', c: '#5fe1ff', w: 3 }, { name: '琥珀', c: '#ffb43c', w: 2 }, { name: '紅', c: '#ff4f4f', w: 1.2 },
      { name: '綠', c: '#5ef08a', w: 1.5 }, { name: '紫', c: '#c58cff', w: 1 }, { name: '白', c: '#eef6ff', w: 1 },
    ],
  },
  {
    key: 'voice', label: '表情', options: [
      { name: '微笑 (^‿^)', w: 3 }, { name: '平靜 (•_•)', w: 3 }, { name: '開心 (≧▽≦)', w: 2 }, { name: '得意 (￣ー￣)', w: 1.5 },
      { name: '驚訝 (⊙_⊙)', w: 1.5 }, { name: '用力 (>_<)', w: 1.5 }, { name: '溫和 (◕‿◕)', w: 2 }, { name: '方框 [o_o]', w: 2 },
      { name: '愛心 (♥‿♥)', w: 1 }, { name: '困惑 (・へ・)', w: 1.5 },
    ],
  },
  {
    key: 'antenna', label: '天線', options: [
      { name: '無', w: 3 }, { name: '鞭狀', w: 2 }, { name: '雙天線', w: 1.5 }, { name: '碟形', w: 1.2 },
      { name: '信號燈', w: 1.5 }, { name: '側鰭', w: 1.2 },
    ],
  },
  {
    key: 'ears', label: '側模組', options: [
      { name: '無', w: 1.5 }, { name: '圓柱', w: 3 }, { name: '風扇', w: 1.5 }, { name: '方形模組', w: 2 },
    ],
  },
  {
    key: 'panel', label: '額板', options: [
      { name: '素面', w: 1.5 }, { name: '螺栓', w: 2.5 }, { name: '警示條紋', w: 1.5 }, { name: '編號', w: 2.5 },
      { name: '散熱槽', w: 2 },
    ],
  },
  {
    key: 'wear', label: '磨損', options: [
      { name: '全新', w: 2 }, { name: '刮痕', w: 2.5 }, { name: '油污', w: 2 }, { name: '鏽斑', w: 1.2 }, { name: '凹痕膠帶', w: 1 },
    ],
  },
  {
    key: 'body', label: '機身', options: [
      { name: '裝甲肩', w: 3 }, { name: '骨架', w: 1.5 }, { name: '工程背架', w: 2 },
    ],
  },
  {
    key: 'serial', label: '序號',
    options: Array.from({ length: 1000 }, (_, i) => ({ name: String(i).padStart(3, '0'), w: 1 })),
  },
]

export function partsFor(kind: PortraitKind): PartDef[] {
  return kind === 'robot' ? ROBOT_PARTS : HUMAN_PARTS
}

export function optionWeight(def: PartDef, i: number, kind: PortraitKind, parts: Record<string, number>): number {
  const o = def.options[i]
  const base = kind === 'robot' ? o.w ?? 1 : kind === 'male' ? o.m ?? o.w ?? 1 : o.f ?? o.w ?? 1
  return def.bias ? base * def.bias(o, i, parts, kind) : base
}
