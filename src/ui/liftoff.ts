/**
 * Breaking out of the gravity well, in the 主線 panel (worlds with
 * PlanetArchetype.liftoff): what the first flight needs and where it stands.
 */
import type { Game } from '../sim/game'
import { liftoffFuel, liftoffNeeds, liftoffSite } from '../sim/liftoff'
import { icon } from './icons'

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))

export function liftoffPanel(g: Game): string {
  const s = g.state
  const lo = g.planet.liftoff
  if (!lo) return ''
  const pad = g.tier.buildings.find(d => d.launch)
  if (s.liftoff) {
    return `<h3>突破重力井</h3><div class="card"><div class="title"><b>${icon('ship')} 第 ${Math.floor(s.liftoff.t / g.solSeconds)} sol，從「${esc(s.liftoff.base)}」升空</b><span class="good">完成</span></div>
      <div class="desc">${s.liftoff.crew} 名殖民者搭殖民地自己造的核熱火箭進入軌道${s.liftoff.relay ? '，同時送上一顆通訊中繼衛星' : ''}。這顆星球不再是一口出不去的井。</div></div>`
  }
  const b = liftoffSite(g)
  const need = b ? liftoffNeeds(g, b) : []
  const chain = [pad?.minLevel ? `Lv${pad.minLevel} 殖民鎮` : '', ...(pad?.requires ?? []).map(id => g.buildingDef(id).name), pad?.requiresItem === 'reactorCore' ? '1 個反應爐芯' : ''].filter(Boolean)
  return `<h3>突破重力井</h3>
    <div class="card">
      <div class="title"><b>${icon('ship')} ${esc(pad?.name ?? '發射場')}</b>${b ? `<span class="muted">${esc(b.name)}</span>` : ''}</div>
      <div class="desc">低軌道速度超過 11 km/s，化學火箭爬不出去。殖民地要自己造一枚核熱火箭，把 ${lo.adults} 個人送回軌道。</div>
      <div class="meta">發射場需要：${chain.map(esc).join('、')}。首飛要燒 ${liftoffFuel(g)} t 液氫：電解製氫廠很耗電，要先有足夠的地熱、核能或風力。</div>
      ${b ? `<div class="meta">${need.length ? `還差：${need.map(esc).join('；')}` : '<span class="good">條件都齊了，下一個好天氣就發射。</span>'}</div>` : '<div class="hint">先建立哨站，讓方舟降落。</div>'}
    </div>`
}
