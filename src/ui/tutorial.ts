import type { Game } from '../sim/game'
import type { SceneView } from '../render/scene'
import { assessSite } from '../sim/advisor'
import { AGI_NAME } from '../data/agi'
import { agiIcon } from './agi'

interface Step {
  title: string
  /** HTML body. */
  body: (g: Game, v: SceneView) => string
  /** When true the step is complete and the guide moves on. Omit for "read and press next". */
  done?: (g: Game, v: SceneView) => boolean
}

const anyBase = (g: Game, ids: string[]) => g.state.bases.some(b => ids.every(id => b.buildings.some(x => x.def === id)))

/** The long goal of this world, as the 主線 tab has it. */
const longGoal = (g: Game) => g.terrain.ocean ? '用海上航線連成一片自給的浮動城市群'
  : g.planet.liftoff ? '造出核熱火箭，突破重力井、重返軌道' : '在軌道上建造第二艘方舟'

export const STEPS: Step[] = [
  {
    title: '歡迎，指揮官',
    body: g => `我是方舟的 AGI，${AGI_NAME}。艦長已經報告完現況，操作的部分由我說明。第一個目標是在船上資源耗盡前，讓地面殖民地<b>自給自足</b>。
      遊戲沒有終點，可以一直經營下去；長期的主線是${longGoal(g)}（「方舟」面板的「主線」分頁）。<br><br>
      大致流程是：<b>從軌道掃描 → 找好地點 → 派探測器確認 → 建立前哨 → 運物資下去擴建</b>。
      我會一步步帶你做，完成條件達成時會自動進到下一步。按標題列可以收起成一行，「關閉引導」則完全關掉，之後從右上角 ☰ 的「引導」再打開。`,
    // Read-and-continue, but once the clock has run a while the player is already under way.
    done: g => g.sol >= 0.25 || g.state.missions.length > 0 || g.state.bases.length > 0,
  },
  {
    title: '1. 從軌道掃描星球',
    body: g => `一開始整顆星球幾乎是暗的，代表還沒有資料。用上方時間控制的 ▶ 把速度調到 <b>1 sol/秒</b>（或按 <kbd>4</kbd>），
      飛船每繞一圈，掃描帶就會照亮一條地表。<br><br>
      目前已測繪 <b>${Math.round(g.scannedFraction() * 100)}%</b>，目標 25%。<br>
      <span class="muted">小技巧：「方舟」面板的「軌道」頁可以降低軌道高度，看得更清楚但掃描帶更窄。</span>`,
    done: g => g.scannedFraction() >= 0.25,
  },
  {
    title: '2. 打開「登陸適性」地圖',
    body: () => `在畫面左下的浮動圖層按鈕選 <b>登陸適性</b>（或按 <kbd>M</kbd> 切換）。<br><br>
      這張圖依照<b>你這艘船的科技</b>替每個區域打分：越亮越適合，暗紅色是不能降落的地方。
      分數最高、彼此分散的 5 個地點會用<b>金色框和編號</b>標出來。`,
    done: (_g, v) => v.currentMapMode === 'site',
  },
  {
    title: '3. 選一個推薦地點',
    body: g => `點一下有金色編號的區域（「地表」面板也會列出推薦地點，可以直接按「查看」；滑鼠停在區域上會顯示小卡）。<br><br>
      每顆星球缺的東西不一樣，評分已經把當地條件算進去。好地點通常有：
      <ul class="steps">
        <li><b>水</b>：生命維持與燃料的源頭</li>
        <li><b>電力來源</b>：陽光、風、地熱或水力，看當地有什麼</li>
        <li><b>金屬礦</b>：日後自產建材</li>
        <li>${g.terrain.ocean ? '<b>夠淺的海底或平緩的海流</b>：淺的地方可以下錨，其他地方要一直用電定位' : `<b>平坦的地形</b>：坡度 ${g.tier.siting.maxSlopeDeg}° 以上登陸艇無法降落`}</li>
      </ul>
      選取區域後，「地表」面板會列出它在這顆星球上的優缺點。`,
    done: (g, v) => {
      const s = v.selected
      if (!s) return false
      const a = assessSite(g, s.col, s.row)
      return !!a && (a.grade === 'A' || a.grade === 'B')
    },
  },
  {
    title: '4. 先確認地面狀況',
    body: g => `${g.terrain.ocean
        ? '軌道只能估計，<b>確切的水深和熱泉</b>要到現場才知道。水太深的地方錨抓不到底，也採不到熱泉礦。'
        : '軌道只能估計，<b>地基承載力、土壤毒性、冰層深度</b>要到地面才知道。地基太軟的地方基地會下陷。'}<br><br>
      在右側「行動」按 <b>投放探測器</b>（便宜、一次性），或派 <b>偵查隊</b>（由著陸點往外調查，人越多、停越久範圍越大，最多 25 個區域；還會累積研究點數，也可能有意外的實地發現）。
      把時間加速，等任務完成。<br><br>
      <span class="muted">如果確認後評等掉到「不可」，就換下一個推薦地點。</span>`,
    done: g => g.state.surveyed.some(x => x === 1) || g.state.bases.length > 0,
  },
  {
    title: '5. 建立前哨',
    body: () => `回到評等 A 或 B、地面已確認的地點，按右側的 <b>建立前哨</b>，在對話框裡取名、選擇要喚醒幾位殖民者（最多 8 人）與機器人。<br><br>
      登陸艇降落需要時間，到達後組員住在艇上施工，搭好 <b>核心艙</b> 與 <b>太陽能陣列</b> 才算完工，滿編約要 4～5 sol。進度在「進行中的任務」裡。`,
    done: g => g.state.bases.some(b => !b.setup),
  },
  {
    title: '6. 先求活下去：氧氣與水',
    body: () => `前哨只有一頂充氣艙和少量物資，<b>氧氣會最先用完</b>。<br><br>
      基地預設是 <b>自治模式</b>：居民會依需求自己安排建造；缺材料或人手時，會跳出 <b>請求對話框</b>，由你決定要從飛船送多少下去。<br><br>
      選取基地，在「概況」頁看 <b>下一步建議</b>，它會根據目前的庫存與缺口告訴你該做什麼，並附上按鈕。<br>
      現在要做的是：<b>大氣處理機</b>（製氧）與 <b>冰層開採機</b>（取水）。材料不夠時，建議會叫你按 <b>安排運輸</b>，用「建材」組合運下來。`,
    done: g => anyBase(g, ['atmo', 'icemine']),
  },
  {
    title: '7. 穩定電力',
    body: () => `太陽能晚上和沙塵暴時都會掉。按基地的 <b>安排運輸</b>，選 <b>反應爐芯</b> 組合送一顆爐芯下去，
      然後在「建造」頁蓋 <b>小型核分裂堆</b>，就有日夜不停的 100 kW 基載電力。`,
    done: g => anyBase(g, ['reactor']),
  },
  {
    title: '8. 食物與輻射防護',
    body: g => g.planet.surfaceRadiation < 0.05
      ? `蓋 <b>加壓溫室</b> 自產食物。這裡濃厚的大氣擋掉了幾乎所有輻射，不必蓋屏蔽。`
      : `蓋 <b>加壓溫室</b> 自產食物。這裡的地表輻射很強，居民每天都在吸收，
      蓋 <b>覆土屏蔽</b> 把居住區埋在風化層下面，劑量會大幅降低。`,
    done: g => anyBase(g, g.planet.surfaceRadiation < 0.05 ? ['greenhouse'] : ['greenhouse', 'berm']),
  },
  {
    title: '9. 地面燃料：省下飛船的推進劑',
    body: () => `每趟登陸艇回到軌道都要燒掉大量甲烷液氧。蓋 <b>登陸墊</b>（消除登陸風險）和 <b>Sabatier 燃料廠</b>（用水和二氧化碳製造燃料），
      之後的運輸就能在地面加注回程燃料。`,
    done: g => anyBase(g, ['pad', 'sabatier']),
  },
  {
    title: '10. 擴大人口',
    body: g => `人越多建造越快。每蓋一座 <b>居住艙</b> 就用「殖民者」組合把休眠的人送下去${g.tier.buildings.some(b => b.id === 'berm') ? '，記得同時加蓋覆土屏蔽' : ''}。<br><br>
      目前地面人口 <b>${g.groundPopulation()}</b>，目標 30。<br>
      <span class="muted">機器人不吃不喝，是早期最划算的勞力。</span>`,
    done: g => g.groundPopulation() >= 30,
  },
  {
    title: '11. 工業自給',
    body: () => `飛船上的金屬與零件總有用完的一天。蓋 <b>礦場與冶煉爐</b>、<b>化工廠</b>、<b>製造廠</b>，
      讓基地自己生產金屬、聚合物與零件。`,
    done: g => anyBase(g, ['mine', 'chem', 'fab']),
  },
  {
    title: '接下來就靠你了',
    body: g => `基礎已經打好。接下來：
      <ul class="steps">
        <li>持續擴建居住艙，讓人口成長；「主線」分頁列出接下來的里程碑</li>
        <li>方舟會老化，維修材料越來越要靠地面送上去；長期目標是${longGoal(g)}</li>
        <li>有胚胎的話蓋人工子宮實驗室</li>
        <li>在「方舟」面板的「製造」建軌道設施支援地面（${g.tier.orbital.some(o => o.id === 'mirror') ? '微波輸電、反射鏡' : '例如微波輸電'}）</li>
        <li>在其他推薦地點開第二座基地分散風險</li>
        ${g.tier.buildings.some(b => b.id === 'pfc') ? '<li>長期可以蓋溫室氣體工廠，開始地球化</li>' : ''}
      </ul>
      右下角的「下一步」是我當下的建議，做不做由你決定。有危險時我會先提醒你。`,
  },
]

/** Floating, closable step-by-step guide. State lives in the save. */
export class Tutorial {
  private el: HTMLElement
  private last = ''

  constructor(root: HTMLElement, private game: Game, private view: SceneView, private onChange: () => void) {
    this.el = document.createElement('div')
    this.el.id = 'tutorial'
    this.el.className = 'panel'
    root.appendChild(this.el)
    this.el.addEventListener('click', e => {
      const a = (e.target as HTMLElement).closest('[data-tut]') as HTMLElement | null
      if (!a) return
      const t = this.state
      if (a.dataset.tut === 'next') t.step = Math.min(STEPS.length - 1, t.step + 1)
      if (a.dataset.tut === 'prev') t.step = Math.max(0, t.step - 1)
      if (a.dataset.tut === 'close') t.enabled = false
      if (a.dataset.tut === 'min') t.min = !t.min
      this.render()
      this.onChange()
    })
  }

  private get state(): { step: number; enabled: boolean; min?: boolean } {
    const s = this.game.state
    if (!s.tutorial) s.tutorial = { step: 0, enabled: false }
    return s.tutorial
  }

  get enabled(): boolean {
    return this.state.enabled
  }

  open(): void {
    this.state.enabled = true
    this.render()
  }

  render(): void {
    const t = this.state
    // Auto-advance past every step that is already done; a new step unfolds the card again.
    const was = t.step
    while (t.enabled && t.step < STEPS.length - 1 && STEPS[t.step].done?.(this.game, this.view)) t.step++
    if (t.step !== was) t.min = false
    let html = ''
    // The captain's briefing comes first; the guide waits until it is over.
    const show = t.enabled && this.game.state.briefing === undefined
    if (show) {
      const st = STEPS[t.step]
      const auto = !!st.done
      // The header row folds the card to one line (and back); it also stays folded while a side panel is open (CSS).
      html = `<button class="tut-head" data-tut="min" aria-expanded="${!t.min}" aria-label="${t.min ? '展開引導' : '收起引導'}">
          ${agiIcon()}<b>${AGI_NAME} · 新手引導</b><span class="tut-t">${st.title}</span><span class="muted num">${t.step + 1} / ${STEPS.length}</span><i>${t.min ? '▸' : '▾'}</i></button>
        <div class="tut-full"><h3>${st.title}</h3>
        <div class="tut-body">${st.body(this.game, this.view)}</div>
        <div class="tut-foot">
          ${t.step === STEPS.length - 1 ? '' : '<button data-tut="close">關閉引導</button>'}
          <span class="grow muted">${auto ? '完成後自動繼續' : ''}</span>
          <button data-tut="prev" ${t.step === 0 ? 'disabled' : ''}>上一步</button>
          ${t.step < STEPS.length - 1 ? `<button data-tut="next" class="${auto ? '' : 'primary'}">${auto ? '跳過這步' : '下一步'}</button>` : '<button data-tut="close" class="primary">完成</button>'}
        </div></div>`
    }
    this.el.hidden = !show
    this.el.classList.toggle('min', !!t.min)
    if (html === this.last) return
    this.last = html
    this.el.innerHTML = this.game.loc(html)
  }
}
