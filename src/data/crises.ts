/**
 * Each world's great recurring crisis: something its own physics makes, that
 * can be seen coming, that every outpost feels at once, and that comes back.
 */
export interface CrisisDef {
  /** Planet archetype it belongs to. */
  planet: string
  name: string
  /** Why it happens, for the warning. */
  cause: string
  /** What it does, one line each. */
  effects: string[]
  /** What gave it away. */
  sign: string
  /** Length, sols (before severity). */
  sols: number
  /** Sols from one to the next. */
  every: number
  /** One storm covers the planet for the whole crisis: no landings, roads cut, solar at storm level. */
  globalStorm?: boolean
  /** Multiplies the chance of ordinary storms. */
  stormMul?: number
  solar?: number
  /** Life-support power per person. */
  lifePower?: number
  /** Breakdown rate at severity 1. */
  wear: number
  /** Output of power plants by what they scale with (heat engines, turbines). */
  power?: Record<string, number>
  art: string
  /** It comes from space, where a telescope sees it sooner. */
  sky?: boolean
  /** The decision that comes up part-way through. */
  mid: { title: string; text: string; act: string; actDone: string; cut: string }
}

export const CRISES: CrisisDef[] = [
  {
    planet: 'cold-arid-rocky', name: '全球沙塵季',
    cause: '阿登 b 正接近近日點，地表受熱增強，南半球的塵捲風和區域沙塵暴開始連成一片，最後會包住整顆星球。',
    sign: '高層大氣的溫度和含塵量同時上升，和近日點的時間吻合',
    effects: ['沙塵籠罩全球：太陽能大減，登陸艇不能起降，車隊停駛', '細塵卡住軸承和濾網，設施更容易故障'],
    sols: 30, every: 380, globalStorm: true, wear: 14, art: 'storm',
    mid: {
      title: '散熱板被沙塵埋住了',
      text: '細塵蓋滿了散熱板，反應爐和電池組的溫度一直往上爬。外面能見度不到五公尺，要清就得派人出去。',
      act: '派人出去清理', actDone: '帶隊沿著安全繩摸黑清了六個小時，散熱板重新露出來，之後每天輪流清一次。', cut: '降載運轉，等沙塵過去',
    },
  },
  {
    planet: 'ice-shell-ocean', name: '潮汐高峰',
    cause: '塔利斯 c 的大衛星和外側衛星進入軌道共振，軌道被拉得更扁。每次經過近點，潮汐都會把整片冰殼多抬起幾公尺。',
    sign: '衛星軌道離心率的實測值和共振計算完全吻合',
    effects: ['冰殼不斷錯動，設施更容易故障', '冰羽噴發頻繁，一座接一座', '摩擦生熱讓冰殼下更暖：溫差熱機發電 +35%'],
    sols: 24, every: 360, stormMul: 5, wear: 18, power: { heat: 1.35 }, art: 'impact',
    mid: {
      title: '裂紋穿過基地',
      text: '一道新裂紋從基地底下穿過，每次近點都張開一點。主管線已經被拉長，再錯動幾次就會斷。',
      act: '派人出去跨縫重接管線', actDone: '帶隊趕在兩次近點之間把主管線換成可伸縮的接頭，裂紋再張開也拉不斷。', cut: '關掉跨縫的管線，降載運轉',
    },
  },
  {
    planet: 'methane-sea', name: '至點季風',
    cause: '瑟蘭 d 接近夏至，極區甲烷海蒸發加快，濕氣被帶往全球。乾季積在大氣裡的甲烷，會在幾個星期內全部下完。',
    sign: '極區海面的蒸發量升高，高空的甲烷雲一天比一天厚',
    effects: ['全球暴雨：登陸艇不能起降，車隊停駛', '濕冷的風帶走更多熱，每人保溫多耗 30% 的電', '泥流和浸泡讓設施更容易故障', '河水暴漲：甲烷水力站發電 +50%'],
    sols: 20, every: 340, globalStorm: true, lifePower: 1.3, wear: 16, art: 'storm',
    mid: {
      title: '上游的冰壩快撐不住',
      text: '上游的冰岩碎塊堵住了河谷，後面積了一整座甲烷湖。冰壩一垮，洪水會直接沖進基地。',
      act: '派人去炸開缺口洩洪', actDone: '帶隊在冰壩側邊炸出一道缺口，湖水花了兩天慢慢流光，基地只濕了外圍。', cut: '關閉低處設施，撤到高處',
    },
  },
  {
    planet: 'tidally-locked', name: '星斑變暗期',
    cause: '洛溫 e 的紅矮星正在長出覆蓋好幾成表面的巨大星斑。星光變弱，夜面的冷空氣會大舉越過晨昏線。',
    sign: '恆星亮度連續下降，光譜顯示冷斑正在擴大',
    effects: ['恆星變暗：太陽能 −40%', '氣溫下降，每人保溫多耗 50% 的電', '暴風一場接一場，發生機率變成三倍', '低溫和強風讓設施更容易故障'],
    sols: 32, every: 380, stormMul: 3, solar: 0.6, lifePower: 1.5, wear: 11, art: 'storm',
    mid: {
      title: '保溫迴路結冰了',
      text: '氣溫比往年低了二十度，居住區外側的保溫迴路開始結冰。整條管路凍住的話，暖氣會全停。',
      act: '派人出去融冰、加裝伴熱線', actDone: '帶隊頂著風在管路上纏好伴熱線，迴路恢復循環，居住區又暖了起來。', cut: '全員集中到內側艙室，降載運轉',
    },
  },
  {
    planet: 'super-earth', name: '火山冬季',
    cause: '葛瑞文 f 的熱點火山正在甦醒，山體幾個月來持續隆起。它一旦噴發，火山灰和硫酸鹽會遮住全球的天空。',
    sign: '軌道雷達量到山體持續隆起，火山氣體裡的二氧化硫也在增加',
    effects: ['火山灰遮天：太陽能只剩四分之一', '氣溫下降，每人保溫多耗 30% 的電', '灰粒磨損葉片：風力機發電剩六成', '火山灰堵住濾網，設施更容易故障'],
    sols: 30, every: 400, solar: 0.25, lifePower: 1.3, wear: 15, power: { windmill: 0.6 }, art: 'flare',
    mid: {
      title: '屋頂快被火山灰壓垮',
      text: '火山灰吸飽了雨水，像水泥一樣糊在艙頂。在 1.65 g 的重力下，結構應變計已經亮起紅燈。',
      act: '派人上艙頂除灰', actDone: '帶隊一鏟一鏟把灰鏟掉，再搭起斜板讓灰自己滑落，紅燈一盞盞熄了。', cut: '清空受壓的艙室，降載運轉',
    },
  },
  {
    planet: 'moon-like', name: '彗星塵流',
    cause: '米倫 g 每年會穿過一顆老彗星沿路留下的碎屑帶。別的星球有大氣把碎屑燒成流星，這裡的每一顆都會打到地面。',
    sign: '望遠鏡看到前方軌道上的碎屑反射出一條微光，軌道和那顆彗星完全吻合',
    effects: ['碎屑不停撞擊地表：管線、散熱板和艙殼更容易故障', '面板被打出坑洞、蓋上岩塵：太陽能 −15%', '在戶外工作的人更容易出意外，覆土底下則很安全'],
    sols: 20, every: 365, solar: 0.85, wear: 17, art: 'impact', sky: true,
    mid: {
      title: '主散熱板被打穿了',
      text: '一顆不到一公分的碎屑貫穿了主散熱板，冷卻液正噴向真空。真空裡只有散熱板能把熱排掉，再漏下去，電源就得降載。',
      act: '派人出去封住管路', actDone: '帶隊推著一片備用鋼板當盾牌走到散熱板旁，封掉破管、換上備用迴路，溫度一點一點降了回來。', cut: '關掉半邊迴路，降載運轉',
    },
  },
  {
    planet: 'global-ocean', name: '巨浪季',
    cause: '奈琳 h 的南北兩圈暴風帶同時增強。這裡沒有任何海岸能讓浪停下來，湧浪繞著整顆星球跑，一圈疊上一圈，越來越高。',
    sign: '浮標量到的湧浪週期越來越長，暖海的水溫也比往年高',
    effects: ['湧浪時強時弱，高峰時最大的單一巨浪可能高過 30 公尺，會打上甲板，打壞設施、捲走人', '登陸艇不能起降，船隊停駛', '風和浪把平台往外推，定位要用更多電，停電漂得更遠', '浮式風力機收起來停機，溫差電廠的冷水管也要降載', '劇烈搖晃讓設施更容易故障'],
    sols: 24, every: 370, globalStorm: true, wear: 16, power: { windmill: 0.15, heat: 0.75 }, art: 'storm',
    mid: {
      title: '連接棧橋快被扯斷',
      text: '兩座浮台被浪推得一高一低，中間的棧橋扭曲變形，螺栓一顆接一顆迸開。棧橋一斷，管線和電纜會跟著全部扯掉。',
      act: '派人去加裝纜繩和緩衝', actDone: '帶隊抓著安全繩，趁兩道浪之間的空檔繫上六條粗纜。棧橋還在呻吟，但不再裂開了。', cut: '收回棧橋，讓兩座浮台各自漂浮',
    },
  },
]

export function crisisFor(planetId: string): CrisisDef | undefined {
  return CRISES.find(c => c.planet === planetId)
}
