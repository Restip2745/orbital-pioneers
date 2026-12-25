/**
 * Research directions: what the colony can study once the basics are worked out (sim/research.ts).
 * One at a time, each finished once, none leading to another. Texts are written for Arden and
 * put into each world's words by Game.loc.
 */
export type StudyId = 'weather' | 'health' | 'wear' | 'loop' | 'fab' | 'local'

export interface StudyDef { id: StudyId; name: string; points: number; effect: string; icon: string }

export const STUDIES: StudyDef[] = [
  { id: 'weather', name: '天氣模式', points: 200, icon: 'cloud', effect: '各地的天氣預報多看 3 sol，誤差減半' },
  { id: 'health', name: '居民健康', points: 200, icon: 'dose', effect: '哨站居民的輻射劑量 −20%，病人就地治療更容易康復' },
  { id: 'wear', name: '設備壽命', points: 250, icon: 'wrench', effect: '哨站設施故障 −30%，方舟老化 −15%' },
  { id: 'loop', name: '水氧循環', points: 250, icon: 'water', effect: '哨站每人消耗的水和氧氣 −15%' },
  { id: 'fab', name: '電子製程', points: 300, icon: 'parts', effect: '無塵電子廠的產量 +40%' },
]

export const LOCAL_POINTS = 250
/** What each world's own subject improves. */
export type LocalGain = 'ice' | 'ocean' | 'chem' | 'wind' | 'liftoff' | 'life' | 'hold'
export interface LocalStudy { gain: LocalGain; mul: number; name: string; icon: string; effect: string; why: string }

/** The subject only this world offers, by planet archetype. */
export const LOCAL_STUDIES: Record<string, LocalStudy> = {
  'cold-arid-rocky': { gain: 'ice', mul: 1.2, name: '深層水文', icon: 'water', effect: '所有採冰設施的產量 +20%', why: '採冰設施已經送回夠多的鑽探紀錄，看得出冰層怎麼分布。' },
  'ice-shell-ocean': { gain: 'ocean', mul: 1.2, name: '冰下海洋', icon: 'water', effect: '海水提取廠的產量 +20%，並進一步了解海洋裡的訊號', why: '鑽孔已經通到海洋，樣本裡還有很多沒解開的問題。' },
  'methane-sea': { gain: 'chem', mul: 1.25, name: '有機化學', icon: 'polymers', effect: '化工廠的產量 +25%', why: '這裡的砂和海都是有機物，化工廠還沒有充分利用。' },
  'tidally-locked': { gain: 'wind', mul: 1.15, name: '晨昏風場', icon: 'wind', effect: '風力機的發電 +15%', why: '晨昏帶的風很穩定，風力機的紀錄夠多，可以重新調整葉片。' },
  'super-earth': { gain: 'liftoff', mul: 0.9, name: '輕量火箭結構', icon: 'lander', effect: '突破重力井所需的液氫 −10%', why: '在這裡，火箭每減一公斤，都能省下很多燃料。' },
  'global-ocean': { gain: 'hold', mul: 0.75, name: '海流模式', icon: 'water', effect: '漂浮哨站的定位用電 −25%', why: '漂浮的哨站每天都在記錄海流，看得出什麼時候可以順著水流省力。' },
  'moon-like': { gain: 'life', mul: 0.85, name: '長夜運作', icon: 'power', effect: '哨站維生用電 −15%，長夜更好撐', why: '哨站已經撐過長夜，保溫和用電的紀錄夠多，看得出哪裡還能省。' },
}
