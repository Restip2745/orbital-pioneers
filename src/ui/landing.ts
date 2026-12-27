/**
 * The ark landing in the 主線 panel: what it takes, a check of the selected
 * region, and the confirmation (it cannot be undone).
 */
import type { Game } from '../sim/game'
import { ARK_MAX_SLOPE, LAND_MIN_CONDITION, arkLandingCheck } from '../sim/landing'
import { icon } from './icons'
import { forecastArkLanding } from '../sim/forecast'
import { agiNote } from './agi'

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))

export function landingPanel(g: Game, sel?: { col: number; row: number } | null): string {
  const sh = g.state.ship
  if (sh.landed) {
    const b = g.state.bases.find(x => x.id === sh.landed!.baseId)
    return `<h3>方舟</h3><div class="card"><div class="title"><b>${icon('house')} 已降落，成為「${esc(b?.name ?? '方舟基地')}」</b>${b ? `<button data-action="gotobase" data-arg="${b.id}">前往</button>` : ''}</div>
      <div class="desc">反應爐還剩 ${sh.reactorYears.toFixed(1)} 滿功率年。軌道上的衛星${g.state.yard ? '和船塢' : ''}還在，但不能再從軌道派登陸艇、測繪或製造衛星。要調查周圍，可以從哨站派偵查隊開探測車過去。</div></div>`
  }
  const c = sel ? arkLandingCheck(g, sel.col, sel.row) : null
  return `<h3>方舟登陸 <span class="muted">不可逆</span></h3>
    <div class="card">
      <div class="desc">讓方舟降落，變成你直接指揮的大型${g.terrain.ocean ? '海上' : '地面'}基地：反應爐供電、艙段當住所、製造線在地面做零件和精密電子，休眠者全部喚醒。代價是失去所有軌道能力：測繪、過境通訊、登陸艇、製造衛星；之後的偵查隊改從哨站開車出發。降落前先備好中繼衛星、地面中繼塔${g.tier.orbital.some(f => f.shipyard) ? '和船塢' : ''}。</div>
      <div class="meta">條件：${g.terrain.ocean ? '裝有海上降落模組、實地勘查過的空海域、' : `實地勘查過的空區域、坡度 ${ARK_MAX_SLOPE}° 以下、地面夠硬、`}船況 ${Math.round(LAND_MIN_CONDITION * 100)}% 以上、所有登陸艇都在機庫、液氫夠下降。</div>
      ${sel && c ? `<div class="estimate">${esc(g.tileName(sel.col, sel.row))}：方舟總質量 ${Math.round(c.massT).toLocaleString()} t，Δv ${Math.round(c.dv)} m/s，需要液氫 ${Math.ceil(c.prop).toLocaleString()} t（現有 ${Math.floor(sh.hydrogen).toLocaleString()} t）。${c.ok ? `著陸風險約 ${Math.round(c.risk * 100)}%。` : `<br><span class="bad">${esc(c.why)}</span>`}${c.warn.map(w => `<br><span class="warn">${esc(w)}</span>`).join('')}</div>
        <div class="row mt-1"><button class="primary" data-action="arkland" ${c.ok ? '' : 'disabled'}>降落到這個區域…</button></div>`
        : '<div class="hint">在地圖上選一個區域，這裡會算出能不能降落。</div>'}
    </div>`
}

/** Ask once more before the irreversible step. */
export function confirmLanding(g: Game, col: number, row: number, onYes: () => void, onNo: () => void): void {
  const c = arkLandingCheck(g, col, row)
  const el = document.createElement('div')
  el.className = 'modal-bg'
  el.innerHTML = `<div class="modal panel sm">
    <h1 class="modal-title warn">讓方舟降落？</h1>
    <p class="lead">${esc(g.tier.ship.name)}會降落在 ${esc(g.tileName(col, row))}，用掉 ${Math.ceil(c.prop).toLocaleString()} t 液氫。這是單程：之後再也回不到軌道。</p>
    ${c.warn.map(w => `<p class="warn">${esc(w)}</p>`).join('')}
    <p class="hint">失去：軌道測繪、過境通訊（改靠中繼衛星與地面中繼塔）、登陸艇任務（偵查隊改走陸路，單趟最遠 1,200 km）、在軌道製造衛星與模組、方舟補給請求。<br>得到：一座由你直接指揮的大城：反應爐電力、300 人的住所與屏蔽、地面的零件與精密電子產線。</p>
    ${g.loc(agiNote(forecastArkLanding(g, c)))}
    <div class="foot"><button id="lno">取消</button><button class="primary" id="lyes">讓方舟降落</button></div>
  </div>`
  document.body.appendChild(el)
  el.querySelector<HTMLButtonElement>('#lno')!.onclick = () => { el.remove(); onNo() }
  el.querySelector<HTMLButtonElement>('#lyes')!.onclick = () => { el.remove(); onYes() }
}
