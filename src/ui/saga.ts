/**
 * The 主線 panel (milestones, the ark's condition, the second ark) and the
 * outpost's relations card. Plain HTML strings for the HUD to drop in.
 */
import type { Game } from '../sim/game'
import type { BaseState } from '../sim/state'
import { milestonesFor, optionalMilestone, CITY, OVERHAUL, MAINT_PARTS, condition, conditionWord, fabFactor, reactorFactor, recall, saga, trustWord, yearSols } from '../sim/saga'
import { cityProgress } from '../sim/ocean'
import { icon } from './icons'
import { yardPanel } from './yard'
import { liftoffPanel } from './liftoff'
import { landingPanel } from './landing'

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))
const pct = (v: number) => `${Math.round(v * 100)}%`

export function sagaPanel(g: Game, sel?: { col: number; row: number } | null): string {
  const s = g.state
  const sg = saga(s)
  const sol = (t: number) => `第 ${Math.floor(t / g.solSeconds)} sol`
  const ms = milestonesFor(g)
  const rows = ms.filter(m => !optionalMilestone(g, m.id) || sg.done[m.id] !== undefined).map(m => {
    const at = sg.done[m.id]
    return `<div class="milestone ${at !== undefined ? 'done' : ''}">${icon('flag')}<span><b>${m.name}</b><small>${at !== undefined ? sol(at) : esc(m.goal)}</small></span></div>`
  }).join('')
  const doneN = ms.filter(m => sg.done[m.id] !== undefined).length
  const optional = ms.filter(m => optionalMilestone(g, m.id) && sg.done[m.id] === undefined).length
  return `
    <div class="hint">殖民可以一直經營下去。${g.terrain.ocean ? '這裡沒有陸地，金屬又少，主線目標是一片能自給的浮動城市群。第二艘方舟仍然可以造，但不是必要的。' : g.planet.liftoff ? `在 ${esc(g.planet.name)} 這口重力井裡，第二艘方舟造不起來：光是把它送上軌道就要上萬噸液氫。主線目標是早點讓方舟降落、在地面擴張，最後用殖民地自己造的核熱火箭重新回到軌道。` : '主線目標是在軌道上建造第二艘方舟：完工後可以帶人出發開新一局，也可以留下繼續經營。'}${sg.gen && sg.gen > 1 ? `<br>這是第 <b>${sg.gen}</b> 代方舟。` : ''}</div>
    <h3>里程碑 <span class="muted num">${doneN} / ${ms.length - optional}</span></h3>
    <div class="milestones">${rows}</div>
    ${g.terrain.ocean ? cityCard(g) : ''}
    ${arkCare(g)}
    ${g.planet.liftoff && !s.yard ? liftoffPanel(g) : yardPanel(g)}
    ${landingPanel(g, sel)}
    ${sg.history?.length ? `<h3>前幾代</h3>${sg.history.map((h, i) => `<div class="card compact"><div class="title"><b>第 ${i + 1} 代 · ${esc(h.planet)}</b><span class="muted num">${Math.round(h.sols)} sol</span></div><div class="meta">出發時地面 ${h.population} 人 · ${h.colonies.map(esc).join('、')}</div></div>`).join('')}` : ''}`
}

/** How far the floating city has come. */
function cityCard(g: Game): string {
  if (g.state.saga?.done.floatingCity !== undefined || !g.state.bases.length) return ''
  const c = cityProgress(g)
  const row = (label: string, have: number, need: number) => `<div class="bar-row"><span>${label}</span><div class="bar"><i style="width:${Math.min(1, have / need) * 100}%"></i></div><b class="num">${Math.floor(have)} / ${need}</b></div>`
  return `
    <h3>浮動城市群</h3>
    <div class="card">
      ${row('以航線相連的漂浮哨站', c.outposts, CITY.outposts)}
      ${row('居民', c.people, CITY.people)}
      ${row('連續自給 sol', c.sols, CITY.sols)}
      <div class="desc">${c.selfOk ? '這些哨站目前都能養活自己。' : '還有哨站的食物、水、氧氣或電力不夠自給，或正在漂流。'}錨定在海底的哨站可以連進來一起供應，但不算漂浮的哨站。</div>
    </div>`
}

function arkCare(g: Game): string {
  const sh = g.state.ship
  if (sh.landed) return ''
  const c = condition(g)
  const queued = sh.fabQueue.find(j => j.kind === 'overhaul')
  const yearsLeft = c / (0.04 * 0.8 * (sh.maintain !== false ? 0.5 : 1))
  const partsYear = MAINT_PARTS * yearSols(g)
  return `
    <h3>方舟船況</h3>
    <div class="card">
      <div class="title"><b>${icon('wrench')} ${pct(c)} · ${conditionWord(c)}</b><span class="muted num">約 ${Math.round(yearsLeft)} 年後耗盡</span></div>
      <div class="bar ${c < 0.3 ? 'bad' : c < 0.5 ? 'warn' : ''}"><i style="width:${c * 100}%"></i></div>
      <div class="meta">反應爐可用 ${pct(reactorFactor(g))} · 製造速度 ${pct(fabFactor(g))}${c < 0.5 ? ' · 船員劑量上升' : ''}</div>
      <div class="desc">方舟不能採礦：金屬、聚合物與零件只能靠開局存量和地面送上來。船況會一年年往下掉，維修材料越來越要靠地面。</div>
    </div>
    <div class="autorow ${sh.maintain !== false ? 'on' : ''}" data-tip="日常維護|每年約用掉 ${partsYear.toFixed(0)} t 零件，老化速度減半。零件用完就停擺。">
      <span>${icon('parts')}<span class="one">日常維護：<b>${sh.maintain !== false ? '開' : '關'}</b></span></span>
      <button data-action="maintain">${sh.maintain !== false ? '暫停' : '恢復'}</button>
    </div>
    <div class="card"><div class="title"><b>${OVERHAUL.name}</b>${queued ? `<span class="muted num">${pct(queued.progress)}</span>` : `<button data-action="overhaul">排入組裝線</button>`}</div>
      <div class="meta">金屬 ${OVERHAUL.cost.metals}、零件 ${OVERHAUL.cost.parts}、精密電子 ${OVERHAUL.electronics} · ${OVERHAUL.buildSols} sol · 船況 +${pct(OVERHAUL.gain)}</div></div>`
}

/** How the outpost sees the command: a word, what moved it lately, and what people still bring up. */
export function relationsCard(g: Game, b: BaseState): string {
  if (b.ark) return ''
  const w = trustWord(b)
  const past = recall(g, b)
  const m = g.manager(b)
  const log = (b.trustLog ?? []).slice(0, 3)
  return `<div class="card compact relations" data-tip="與指揮部的關係|信任會隨你的決定起落：答應請求、在事件中派援會提高；拒絕、見死不救、有人死亡、把物資調上軌道會降低。信任越高大家工作越有勁，太低會抗議、怠工。">
    <div class="title"><span>${icon('handshake')} 對指揮部：<b class="${w.cls}">${w.word}</b>${b.charter ? ' · 自治' : ''}</span></div>
    ${past && m ? `<div class="desc">${esc(m.name)}：「${esc(past)}」</div>` : ''}
    ${log.length ? `<div class="meta">${log.map(x => `<span class="${x.d > 0 ? 'good' : 'bad'}">${x.d > 0 ? '▲' : '▼'}</span> ${esc(x.why)}`).join('<br>')}</div>` : ''}
  </div>`
}
