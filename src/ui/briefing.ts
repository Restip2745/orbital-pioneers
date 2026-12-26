/**
 * The ark captain's opening briefing: a few pages, spoken by the captain, shown once when a
 * new game starts (before the tutorial, if that is on). Where the briefing is up to lives in
 * the save (`state.briefing`), so a reload mid-briefing picks it up again.
 */
import type { Game } from '../sim/game'
import type { Person } from '../sim/roster'
import { DEG } from '../sim/geo'
import { circularSpeed } from '../sim/orbit'
import { turnSols } from '../sim/longnight'
import { tempSpan } from '../sim/weather'
import { icon } from './icons'
import { talkingFace } from './faces'
import { AGI, AGI_NAME } from '../data/agi'
import { animatePortrait, type PortraitAnimator } from '../portrait/animate'

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const n0 = (v: number) => Math.round(v).toLocaleString()

export interface BriefingPage {
  title: string
  /** Given by the ark's AGI instead of the captain: what the instruments know. */
  agi?: boolean
  /** What the speaker says (HTML). */
  say: string
  /** Facts shown under the speech (HTML). */
  body: string
}

const cell = (ic: string, label: string, value: string, cls = '') =>
  `<div class="bf-cell ${cls}">${icon(ic)}<span><small>${label}</small><b>${value}</b></span></div>`
const meter = (label: string, v: number, text: string) =>
  `<div class="bf-meter"><span>${label}</span><div class="bar"><i style="width:${Math.max(2, Math.min(100, v * 100))}%"></i></div><b>${text}</b></div>`

/** The captain, or whoever leads the awake crew. */
export function captainOf(g: Game): Person | undefined {
  const crew = g.peopleAt('ship')
  return crew.find(p => /船長/.test(p.role)) ?? crew.find(p => /大副/.test(p.role)) ?? crew[0]
}

/** The briefing's pages, from the game as it stands (normally t = 0). */
export function briefingPages(g: Game): BriefingPage[] {
  const s = g.state
  const sh = s.ship
  const p = g.planet
  const ship = g.tier.ship.name
  const inc = Math.round(s.orbit.inc / DEG)
  const sats = sh.facilities.map(id => g.tier.orbital.find(o => o.id === id)?.name ?? id)
  const scanned = g.scannedFraction()
  const surveyed = s.surveyed.filter(x => x === 1).length
  const g0 = p.gravity / 9.81
  const tempC = Math.round(p.temperatureK - 273.15)
  const air = Object.entries(p.atmosphere).sort((a, b) => b[1] - a[1])[0]
  const airName: Record<string, string> = { co2: 'CO₂', n2: '氮氣', o2: '氧氣', ar: '氬氣' }
  const iceHint = p.terrain.polarCapLat < 90 ? `極區（緯度 ${p.terrain.polarCapLat}° 以上）看得到冰冠` : '沒看到明顯的冰冠'
  const ice = g.terrain.iceShell
  const methane = g.terrain.methaneSea
  const tidal = p.tidalLock
  const well = p.liftoff
  const moon = g.terrain.lunar
  const sea = g.terrain.ocean
  const turn = turnSols(g)
  const [cold, hot] = tempSpan(g).map(k => Math.round(k - 273.15))
  const [shellMin, shellMax] = p.terrain.shellKm ?? [5, 30]
  const airCell = p.pressureKPa < 0.001 ? '幾乎是真空' : `${p.pressureKPa} kPa · ${airName[air[0]] ?? air[0]} ${Math.round(air[1] * 100)}%`

  return [
    {
      title: '抵達報告',
      say: `指揮官，${esc(ship)}已經完成入軌點火，進入 ${esc(p.name)} 的 ${n0(s.orbit.altKm)} km 停泊軌道，傾角 ${inc}°。
        航程結束，全船系統正常；這一路是 ${AGI_NAME} 把船帶過來的。${n0(sh.stasis)} 名休眠者${sh.embryos ? `和 ${n0(sh.embryos)} 個胚胎` : ''}都還在艙裡等著，
        我和 ${sh.crew - 1} 名清醒船員聽候你的指揮。`,
      body: `<div class="bf-grid">
          ${cell('person', '清醒船員', `${sh.crew}`)}
          ${cell('stasis', '休眠者', n0(sh.stasis))}
          ${cell('embryo', '胚胎', n0(sh.embryos))}
          ${cell('robot', '機器人', `${sh.robots}`)}
          ${cell('lander', '登陸艇', `${sh.landers} 艘`)}
          ${cell('probe', '探測器', `${sh.probes} 個`)}
          ${cell('kit', '前哨套件', `${sh.outpostKits} 套`)}
          ${cell('methalox', g.loc('甲烷液氧'), `${n0(sh.stock.methalox)} t`)}
          ${cell('dv', '剩餘 Δv', `${n0(g.shipDeltaV())} m/s`)}
          ${cell('reactor', '反應爐燃料', `約 ${sh.reactorYears.toFixed(0)} 年`)}
          ${cell('food', '船上食物', `${n0(sh.stock.food)} t`)}
          ${cell('orbit', '已部署衛星', sats.length ? `${sats.length} 顆` : '無')}
        </div>
        ${sats.length ? `<div class="hint">機庫裡的${sats.map(esc).join('、')}已經釋放到軌道上。</div>` : ''}
        <div class="hint">${well
          ? `這裡的重力是 ${(p.gravity / 9.81).toFixed(2)} g，登陸艇每爬回軌道一次要燒掉好幾十噸液氫，艇用液氫只夠來回幾趟。方舟主槽的液氫要留著讓方舟自己降落：繞軌道改傾角也很貴，能不動就不動。`
          : '推進劑和物資都是從地球帶來的，用一點少一點。我們得趁還有餘裕的時候在地面站穩。'}</div>`,
    },
    {
      title: `我們對 ${esc(p.name)} 的了解`,
      agi: true,
      say: `你們還在睡的時候，我用望遠鏡看了它好幾個月，大的輪廓已經清楚：${esc(p.description)}
        但是${sea ? '海面以下幾乎還是空白。哪裡夠淺、哪裡有熱泉、海流有多快' : '地表細節幾乎還是空白。哪裡有冰、哪裡平坦、地面撐不撐得住基地'}，現在都只是推測。之後我每次估算，都會告訴你把握有多大。`,
      body: `<h3>已經確定</h3>
        <div class="bf-grid">
          ${cell('planet', '半徑', `${n0(p.radiusKm)} km`)}
          ${cell('mass', '表面重力', `${g0.toFixed(2)} g`)}
          ${tidal ? cell('clock', '公轉一圈（sol）', `${p.dayHours.toFixed(1)} 小時，恆星不動`) : moon ? cell('clock', '太陽繞一圈', `${Math.round(turn)} sol（各約 ${Math.round(turn / 2)} sol 日夜）`) : cell('clock', '一天（sol）', `${p.dayHours.toFixed(1)} 小時`)}
          ${tidal ? cell('temp', '氣溫', `日面 ${Math.round(tidal.substellarK - 273.15)} °C · 夜面 ${Math.round(tidal.nightK - 273.15)} °C`) : moon ? cell('temp', '地表溫度', `白天最高約 ${hot} °C · 夜裡最低約 ${cold} °C`) : cell('temp', '平均氣溫', `${tempC} °C`)}
          ${cell('oxygen', '大氣', airCell)}
          ${cell('radiation', '地表輻射', `${p.surfaceRadiation} mSv/日`, p.surfaceRadiation > 0.1 ? 'warn' : undefined)}
          ${cell('sun', '日照', `地球的 ${Math.round(p.insolation * 100)}%`)}
          ${sea ? cell('depth', '海洋', '覆蓋全球，平均深 4 到 5 km，沒有陸地') : well ? cell('ice', '水', `地下處處有水，極區（緯度 ${p.terrain.polarCapLat}° 以上）有冰冠`) : tidal ? cell('ice', '水冰', '夜面整片冰川，日面幾乎沒有') : ice ? cell('depth', '冰殼', `${shellMin}–${shellMax} km，底下是海洋`) : methane ? cell('fuel', '液體', '極區有甲烷海，赤道有沙丘') : moon ? cell('ice', '水冰', '只在極區照不到太陽的坑底') : cell('ice', '水冰', iceHint)}
        </div>
        <h3>目前的了解程度</h3>
        ${meter('軌道測繪', scanned, `${Math.round(scanned * 100)}%`)}
        ${meter('地面確認', surveyed ? Math.min(1, surveyed / 25) : 0, surveyed ? `${surveyed} 個區域` : '尚無')}
        ${meter('天氣觀測', g.hasWeatherSat ? 0.6 : 0.05, g.hasWeatherSat ? '氣象衛星運作中' : '只能從軌道上看')}
        <div class="hint">${sea
          ? `濃厚的大氣擋掉了幾乎所有輻射粒子，外面的氣壓也和地球差不多。但是空氣裡沒有氧氣，也沒有臭氧層，紫外線很強，出門要戴呼吸器、穿防護衣。水和溫暖到處都有，難的是金屬、甲板空間和電：哨站浮在海上，停電就會跟著海流漂走。暖海上空的氣旋沒有陸地可以消耗，會持續好幾週。`
          : well
          ? `強磁場加上濃厚的大氣，地表輻射幾乎只剩背景值；不必穿加壓衣，戴呼吸器就能出門，居住艙和外面同壓。麻煩的是重力：人在 ${(p.gravity / 9.81).toFixed(2)} g 下做事慢、容易勞損，機器人不受影響。低軌道速度約 ${n0(circularSpeed(p, s.orbit.altKm) / 1000)} km/s，化學火箭根本爬不出去，只有核熱引擎做得到，而且非常貴。濕重的空氣常常形成雷暴，地函很熱，地震頻繁，地熱很淺。`
          : tidal
          ? `它潮汐鎖定在紅矮星旁，一面永遠白天、一面永遠黑夜。日面恆星永不落下，地表約 ${Math.round(tidal.substellarK - 273.15)} °C，還有閃焰直射；夜面永遠照不到光，冰封在 ${Math.round(tidal.nightK - 273.15)} °C 的冰川下。只有中間寬約 ${tidal.bandDeg * 2}° 的晨昏帶住得了人：靠日面那側有陽光、缺水，靠夜面那側有冰、沒有陽光。夜面的冷空氣不停越過晨昏線吹向日面，風勢一強就成了暴風，會擋住登陸和車隊、吹斷輸電線。`
          : methane
          ? `濃厚的大氣擋掉了幾乎所有輻射，地面上不用加壓衣，只要保暖服和氧氣面罩。但橘色霧霾吃掉了大半陽光，太陽能派不上用場；−179 °C 的冷空氣會一直帶走居住艙的熱，保溫很耗電。極區常下甲烷暴雨，河流會漲水、車隊會受阻。`
          : moon
          ? `沒有大氣也沒有磁場，地表輻射約是地球平均的 ${n0(p.surfaceRadiation / 0.0066)} 倍，出門要防太陽風暴。好處是重力只有 ${g0.toFixed(2)} g，起降省燃料；陽光毫無遮擋，每一鏟土都含有金屬和氧。難處有兩個：太陽一下山就是兩週，太陽能板完全沒有電；水、碳和氮只凍在極區的坑底，那裡從來沒有曬過太陽。`
          : ice
          ? `沒有大氣也沒有磁場，地表輻射約是地球平均的 ${n0(p.surfaceRadiation / 0.0066)} 倍。冰殼薄的地方會從裂縫噴出冰羽，落下的冰晶會蓋住太陽能板、擋住車隊；伴月的潮汐也會引發冰震。`
          : `沒有全球磁場，地表輻射約是地球平均的 ${n0(p.surfaceRadiation / 0.0066)} 倍；稀薄的大氣仍會颳起區域性沙塵暴。`}</div>`,
    },
    {
      title: '建議的第一步',
      say: well
        ? `我的建議是：在這裡，方舟本身就是最好的登陸艇。先繞幾圈把星球測繪出來，用探測器確認一塊夠平、夠硬的地，
        然後趁液氫還夠，讓整艘方舟降落。之後的擴張都從地面來。最後怎麼做，由你決定。`
        : `我的建議是先別急著下去。讓方舟繞幾圈把星球測繪出來，挑幾個有希望的區域，
        先派探測器或偵查隊確認地面，再決定在哪裡建第一座前哨。最後怎麼做，由你決定。`,
      body: `<ol class="bf-steps">
          <li>${icon('scan')}<span><b>從軌道測繪</b><small>把時間加快，方舟每繞一圈就照亮一條地表。</small></span></li>
          ${sea
            ? `<li>${icon('target')}<span><b>找候選海域</b><small>打開「深度」和「海流」地圖：水深 3 km 以內的地方可以下錨，不會漂走，也採得到熱泉礦；其他地方要選海流慢、海面暖的，用溫差發電。</small></span></li>
          <li>${icon('probe')}<span><b>確認水深</b><small>從軌道估的深度會差半公里左右。投放探測器或派偵查隊，才知道錨抓不抓得到底、有沒有熱泉。</small></span></li>
          <li>${icon('power')}<span><b>電先留給定位</b><small>停電的哨站會漂走。漂浮的哨站也可以主動搬遷，避開氣旋或換到更好的海域。</small></span></li>`
            : well
            ? `<li>${icon('target')}<span><b>找方舟的落腳處</b><small>打開「登陸適性」地圖：方舟需要 6° 以下的平地和堅硬的地基，附近最好有水和金屬。</small></span></li>
          <li>${icon('probe')}<span><b>確認地面，然後讓方舟降落</b><small>探測器不用燃料，先用它確認地面。登陸艇只夠跑幾趟，與其來回運補，不如早點讓方舟整艘落地，所有休眠者在地面醒來。</small></span></li>
          <li>${icon('house')}<span><b>從地面擴張</b><small>落地後用拓荒隊和車隊路線往外開新哨站；地熱、風力和核能撐起電力，最後在殖民鎮造核熱火箭，重新回到軌道。</small></span></li>`
            : tidal
            ? `<li>${icon('target')}<span><b>找候選區域</b><small>打開「晨昏帶」地圖：只有綠色的晨昏帶能建站。靠日面那側適合發電，靠夜面那側適合採冰；之後用車隊路線和輸電線把兩邊連起來，再把日面、夜面納入腹地。</small></span></li>
          <li>${icon('probe')}<span><b>確認地面</b><small>投放探測器或派偵查隊，查清楚地基、冰層深度和常年風力。日面和夜面可以偵查，但不能建站。</small></span></li>`
            : methane
            ? `<li>${icon('target')}<span><b>找候選區域</b><small>這裡燃料遍地，缺的是電和金屬。打開「河流」和「金屬」地圖：逕流大的河谷能蓋甲烷水力站，撞擊坑附近有隕鐵；靠海的區域之後還能蓋浮動平台。</small></span></li>
          <li>${icon('probe')}<span><b>確認地面</b><small>投放探測器或派偵查隊，查清楚沙層厚度、地基和氰化物毒性。甲烷海上不能降落。</small></span></li>`
            : moon
            ? `<li>${icon('target')}<span><b>找候選區域</b><small>打開「日照」和「水冰」地圖：極區的高脊幾乎整天曬得到太陽，旁邊的坑底有冰，兩樣靠在一起的地方最好。低緯度的暗色平原金屬最多，可以留給第二座哨站。</small></span></li>
          <li>${icon('probe')}<span><b>確認地面</b><small>投放探測器或派偵查隊，查清楚地基和冰層深度。</small></span></li>
          <li>${icon('power')}<span><b>先為長夜準備</b><small>前哨自己的電源只夠第一批人過夜。人多起來之前，先蓋反應爐，或太陽能板配再生燃料電池站。</small></span></li>`
            : ice
            ? `<li>${icon('target')}<span><b>找候選區域</b><small>這裡到處都是水，缺的是電、金屬和碳。打開「冰殼」和「金屬」地圖：冰殼薄的暖區能用溫差發電，混沌地形和撞擊坑有金屬。</small></span></li>
          <li>${icon('probe')}<span><b>確認地面</b><small>投放探測器或派偵查隊，查清楚冰殼厚度、碳含量與地基。</small></span></li>`
            : `<li>${icon('target')}<span><b>找候選區域</b><small>打開「登陸適性」地圖：冰多、平坦、中低緯度的區域最好。</small></span></li>
          <li>${icon('probe')}<span><b>確認地面</b><small>投放探測器或派偵查隊，查清楚地基、毒性與冰層深度。</small></span></li>`}
          ${well ? '' : `<li>${icon('house')}<span><b>建立前哨</b><small>選好區域後喚醒殖民者，派登陸艇建立第一座前哨。</small></span></li>`}
        </ol>`,
    },
  ]
}

/** The briefing overlay. Time stays paused while it is up. */
export class Briefing {
  private el: HTMLElement | null = null
  private anim: PortraitAnimator | null = null

  constructor(private game: Game, private onDone: () => void) {}

  get open(): boolean {
    return !!this.el
  }

  show(): void {
    const g = this.game
    if (g.state.briefing === undefined) { this.onDone(); return }
    this.el = document.createElement('div')
    this.el.className = 'modal-bg briefing-bg'
    document.body.appendChild(this.el)
    this.el.addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest('[data-bf]') as HTMLElement | null
      if (!b) return
      const pages = briefingPages(g)
      const i = g.state.briefing ?? 0
      if (b.dataset.bf === 'prev') g.state.briefing = Math.max(0, i - 1)
      else if (b.dataset.bf === 'next' && i < pages.length - 1) g.state.briefing = i + 1
      else { this.close(); return }
      this.render()
    })
    this.render()
  }

  private render(): void {
    const g = this.game
    const el = this.el
    if (!el) return
    const pages = briefingPages(g)
    const i = Math.min(pages.length - 1, g.state.briefing ?? 0)
    const pg = pages[i]
    const cap = pg.agi ? AGI : captainOf(g) ?? AGI
    const last = i === pages.length - 1
    const tut = !!g.state.tutorial?.enabled
    el.innerHTML = g.loc(`<div class="modal panel briefing">
      <div class="bf-head"><span class="bf-tag num">艦長簡報 · ${i + 1} / ${pages.length}</span><h2>${pg.title}</h2></div>
      <div class="bf-say">
        <div class="bf-face">${talkingFace(cap)}</div>
        <div class="bf-speech">
          <div class="bf-who"><b>${esc(cap.name)}</b> <span class="muted">${esc(cap.role)} · ${esc(g.tier.ship.name)}</span></div>
          <p>${pg.say}</p>
        </div>
      </div>
      <div class="bf-body">${pg.body}</div>
      <div class="foot">
        ${last ? '' : '<button data-bf="skip" class="bf-skip">跳過簡報</button>'}
        <span class="grow"></span>
        <button data-bf="prev" ${i === 0 ? 'disabled' : ''}>上一步</button>
        <button data-bf="next" class="primary">${last ? (tut ? '開始引導' : '開始指揮') : '下一步'}</button>
      </div>
    </div>`)
    this.anim?.destroy()
    this.anim = null
    const f = el.querySelector('.bf-face')
    if (f) {
      this.anim = animatePortrait(f)
      this.anim.speakFor(Math.min(7000, 600 + pg.say.replace(/<[^>]*>/g, '').length * 45))
    }
  }

  close(): void {
    this.anim?.destroy()
    this.anim = null
    this.el?.remove()
    this.el = null
    delete this.game.state.briefing
    this.onDone()
  }
}
