/**
 * Words of the opening story (src/ui/prologue.ts). Voyage lengths and dates are fiction; everything
 * said about a world has to agree with its planet file.
 */
export interface VoyageText {
  /** Years from Earth at a tenth of light speed. */
  years: number
  /** The astronomer on what the telescopes show. */
  survey: string
  /** What the captain would pick for the arrival orbit, and why. */
  inclination: number
  advice: string
}

export const VOYAGES: Record<string, VoyageText> = {
  'cold-arid-rocky': {
    years: 62,
    survey: '光譜裡有水冰，陽光也夠。它又冷又乾，沙塵很多，但它的脾氣我們摸得最清楚。',
    inclination: 55,
    advice: '我建議 55°。大部分能住人的緯度都看得到，經過赤道附近的次數也不會太少。',
  },
  'ice-shell-ocean': {
    years: 71,
    survey: '整顆星球包在冰殼裡，底下是海。水用不完，可是金屬、碳和電力都要省著用。',
    inclination: 40,
    advice: '到處都是冰，不必為了找水飛到極區。我建議 40°，多繞中低緯度，早點找到金屬。',
  },
  'methane-sea': {
    years: 78,
    survey: '橘色的濃霧底下有甲烷的海。燃料撿得到，陽光幾乎沒有，最先要解決的是保暖。',
    inclination: 50,
    advice: '濃霧擋住視線，只能靠雷達一條一條掃。我建議 50°，陸地和海岸都能照顧到。',
  },
  'tidally-locked': {
    years: 48,
    survey: '它離我們最近。一面永遠是白天，一面永遠是黑夜，人只能住在中間那一圈黃昏裡。',
    inclination: 65,
    advice: '能住人的晨昏帶從赤道一路通到兩極。我建議 65°，才看得到這一圈的大半。',
  },
  'super-earth': {
    years: 85,
    survey: '空氣濃，也不缺水，但重力很大。東西下得去，要再上來就非常貴。',
    inclination: 45,
    advice: '在這裡改變軌道和升空都很貴。我建議 45°，先看清楚中低緯度，替方舟找個降落的地方。',
  },
  'moon-like': {
    years: 55,
    survey: '一顆沒有空氣的岩石小星球，很像地球的月亮。金屬和陽光都不缺，起降也省力；水只藏在極區的陰影裡，一夜長達兩個星期。',
    inclination: 85,
    advice: '水在兩極，曬得到太陽最久的山脊也在兩極。我建議 85°，每一圈都從極區上空飛過。',
  },
  'global-ocean': {
    years: 74,
    survey: '光譜裡全是水氣，找不到任何陸地。整顆星球是一片溫暖的海，空氣裡沒有氧氣，很像三十億年前的地球。沒有人在這種地方建過家，這是最難的一個選擇。',
    inclination: 40,
    advice: '沒有陸地，就要找海底的高處和溫暖的海面。我建議 40°，暖海和平靜的海域大多在這個範圍裡。',
  },
}

const FALLBACK: VoyageText = {
  years: 60,
  survey: '資料還不多，只知道它在適合的距離上，繞著一顆穩定的恆星。',
  inclination: 55,
  advice: '我建議 55°，大部分能住人的緯度都看得到。',
}

export const voyageOf = (planetId: string): VoyageText => VOYAGES[planetId] ?? FALLBACK

/** For a player who lets chance decide. */
export const UNKNOWN_WORLD = {
  name: '未知的世界',
  tagline: '只看得見它讓恆星的光變暗了一點。是什麼樣的星球，到了才知道。',
  survey: '有一個目標，除了軌道以外我們什麼都不確定。要賭一把的話，就是它了。',
}

export const INTRO = {
  title: 'ORBITAL DAWN',
  sunrise: '二十二世紀末，地球軌道。',
  yard: ['方舟號在船塢裡造了十九年。它只會出發一次。', '要去哪裡、帶上什麼，由你決定，總指揮。'],
}
