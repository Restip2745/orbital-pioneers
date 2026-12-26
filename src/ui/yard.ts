/**
 * The shipyard and the second ark in the 主線 panel, and the departure dialog.
 */
import { AGI_NAME } from '../data/agi'
import type { StudyId } from '../data/studies'
import { RAW_SOLS, nextName } from '../sim/nextgen'
import { studyDef } from '../sim/research'
import { agiIcon } from './agi'
import type { Game } from '../sim/game'
import { STOCK_NAMES } from '../sim/game'
import type { Stock } from '../sim/state'
import {
  studiesToTake, ARK2_CAPS, YARD_FULL_CREW, YARD_MIN_CREW, departPool, launchCapacity, segmentDone, segments, yardNeed, yardProgress, type DepartChoice,
} from '../sim/shipyard'
import { yardBusy } from '../sim/shipyard'
import { icon } from './icons'
import { minerJob } from './mining'

const pct = (v: number) => `${Math.round(v * 100)}%`
const t0 = (v: number) => Math.round(v).toLocaleString()
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))
const ITEM_NAME: Record<string, string> = { electronics: '精密電子', reactorCore: '反應爐芯' }

export function yardPanel(g: Game): string {
  const s = g.state
  const y = s.yard
  const def = g.tier.orbital.find(f => f.shipyard)
  if (!y) {
    if (!def) return ''
    const job = s.ship.fabQueue.find(j => j.kind === 'facility' && j.id === def.id)
    const cost = Object.entries(def.cost).map(([k, v]) => `${STOCK_NAMES[k as keyof Stock]} ${v}`).join('、')
    return `<h3>第二艘方舟</h3>
      <div class="card"><div class="title"><b>${icon('yard')} ${def.name}</b>${job ? `<span class="muted num">${pct(job.progress)}</span>` : s.ship.landed ? '<span class="muted">方舟已降落</span>' : `<button data-action="fab" data-arg="facility:${def.id}">建造</button>`}</div>
        <div class="desc">${def.description}</div><div class="meta">${cost} · ${def.buildSols} sol · 組裝線</div></div>
      <div class="hint">船塢完工後，第二艘方舟要用約 ${t0(segments(g).reduce((a, d) => a + Object.values(d.cost).reduce((x, v) => x + (v ?? 0), 0), 0))} t 材料分段組裝，幾乎全部要從地面送上來。</div>`
  }
  const need = yardNeed(g)
  const needT = Object.values(need.stock).reduce((a, v) => a + (v ?? 0), 0)
  const segs = segments(g).map(d => {
    const p = y.segments[d.id]
    const done = segmentDone(y, d.id)
    const blocked = !(d.after ?? []).every(id => segmentDone(y, id))
    const mats = [
      ...Object.entries(d.cost).map(([k, v]) => `${STOCK_NAMES[k as keyof Stock]} ${t0(v ?? 0)}`),
      ...Object.entries(d.items ?? {}).map(([k, v]) => `${ITEM_NAME[k] ?? k} ${v}`),
    ].join('、')
    const state = done ? '<span class="good">完成</span>' : p !== undefined ? `<span class="num">${pct(p)}</span>` : blocked ? `<span class="muted">等${(d.after ?? []).filter(id => !segmentDone(y, id)).map(id => segments(g).find(x => x.id === id)?.name).join('、')}</span>` : '<span class="muted">等材料</span>'
    return `<div class="seg ${done ? 'done' : ''}" data-tip="${esc(d.name)}|${esc(d.description)}"><div class="title"><b>${d.name}</b>${state}</div>
      ${p !== undefined && !done ? `<div class="bar"><i style="width:${p * 100}%"></i></div>` : ''}
      ${p === undefined ? `<div class="need">${mats} · ${d.sols} sol</div>` : ''}</div>`
  }).join('')
  const sites = s.bases.map(b => ({ b, cap: launchCapacity(g, b) })).filter(x => x.cap > 0)
  const stockLine = (['metals', 'polymers', 'parts', 'water'] as (keyof Stock)[]).filter(k => y.stock[k] > 0.05).map(k => `${STOCK_NAMES[k]} ${t0(y.stock[k])}`)
  const itemLine = Object.entries(y.items).filter(([, v]) => v > 0).map(([k, v]) => `${ITEM_NAME[k] ?? k} ${v}`)
  return `<h3>第二艘方舟 <span class="muted num">${pct(yardProgress(g))}</span></h3>
    <div class="bar ${y.complete ? 'good' : ''}"><i style="width:${yardProgress(g) * 100}%"></i></div>
    ${y.complete ? `<div class="card"><div class="title"><b>${icon('ship')} 第二艘方舟停泊在船塢</b><button class="primary" data-action="depart">出發…</button></div>
      <div class="desc">隨時可以帶人出發，到下一顆星球開始新的殖民（開新一局）。留下也沒關係，它會一直在這裡等。</div></div>` : ''}
    ${minerJob(g)}
    ${!yardBusy(y) ? '' : `<div class="autorow ${y.crew >= YARD_MIN_CREW ? 'on' : ''}" data-tip="船塢人手|至少 ${YARD_MIN_CREW} 人才能組裝，${YARD_FULL_CREW} 人全速。船員從方舟調過去。">
      <span>${icon('person')}<span class="one">船塢人手：<b>${y.crew}</b> 人${y.crew < YARD_MIN_CREW ? '<small class="warn">人手不足，停工</small>' : y.crew < YARD_FULL_CREW ? `<small>速度 ${pct(y.crew / YARD_FULL_CREW)}</small>` : ''}</span></span>
      <span class="row tight"><button data-action="yardcrew" data-arg="-2" ${y.crew <= 0 ? 'disabled' : ''}>−2</button><button data-action="yardcrew" data-arg="2" ${s.ship.landed || s.ship.crew <= 2 ? 'disabled' : ''}>+2</button></span>
    </div>
    <div class="card compact"><div class="title"><span>${icon('mass')} 船塢存料</span>${s.ship.landed ? '' : '<button data-action="yardxfer" title="把方舟貨艙裡船塢需要的材料用拖船送過去（方舟保留維修用量）">從方舟移交</button>'}</div>
      <div class="meta">${[...stockLine, ...itemLine].join('、') || '空的'} · 累計送上 ${t0(y.lifted)} t</div>
      <div class="meta">還要送上：${needT > 0.5 ? Object.entries(need.stock).filter(([, v]) => (v ?? 0) > 0.5).map(([k, v]) => `${STOCK_NAMES[k as keyof Stock]} ${t0(v ?? 0)}`).join('、') : '散裝材料已備齊'}${Object.entries(need.items).filter(([, v]) => v > 0).map(([k, v]) => `、${ITEM_NAME[k] ?? k} ${v}`).join('')}</div>
    </div>`}
    <div class="segs">${segs}</div>
    ${!yardBusy(y) ? '' : `<h3>上行運輸</h3>
    ${sites.length ? sites.map(x => `<div class="mission"><span>${icon('house')} ${esc(x.b.name)}</span><span class="muted num">每 sol ${x.cap.toFixed(1)} t${x.b.launch === false ? ' · 暫停' : ''}</span></div>`).join('') : ''}
    <div class="hint">${sites.length ? '' : '還沒有哨站能直接發射。'}Lv3 哨站可以蓋「重型發射場」（燒甲烷液氧），Lv4 殖民鎮可以蓋「質量投射器」（只送金屬和水、很耗電）。登陸艇的「送物資上方舟」也行，再從方舟移交給船塢。哨站只送自己用不到的盈餘，但被抽走物資的人不會太高興。</div>`}`
}

/** The departure dialog: who boards the second ark. Resolves with the choice, or null if cancelled. */
export function showDepart(g: Game, onGo: (c: DepartChoice) => void, onCancel: () => void): void {
  const pool = departPool(g)
  const max: DepartChoice = {
    crew: Math.min(ARK2_CAPS.crew, pool.crew),
    colonists: Math.min(ARK2_CAPS.colonists, pool.colonists),
    embryos: Math.min(ARK2_CAPS.embryos, pool.embryos),
    robots: Math.min(ARK2_CAPS.robots, pool.robots),
  }
  const c: DepartChoice = { crew: max.crew, colonists: Math.min(max.colonists, Math.round(pool.colonists / 3)), embryos: Math.min(max.embryos, Math.round(pool.embryos / 2)), robots: Math.min(max.robots, Math.round(pool.robots / 3)) }
  const carry = studiesToTake(g)
  const next = nextName(g)
  const ready = g.state.next?.stage === 'done'
  const rows: ['crew' | 'colonists' | 'embryos' | 'robots', string, string][] = [['crew', '船員', 'person'], ['colonists', '殖民者（休眠）', 'stasis'], ['embryos', '胚胎', 'embryo'], ['robots', '機器人', 'robot']]
  c.study = carry[0]
  const el = document.createElement('div')
  el.className = 'modal-bg'
  const draw = () => {
    el.innerHTML = `<div class="modal panel depart sm">
      <h1 class="modal-title">第二艘方舟出發</h1>
      <p class="lead">選擇誰要上船。殖民者會在出發前搭船塢的接駁艇上去，進入休眠。留下的人會繼續經營 ${esc(g.planet.name)} 的殖民地，但這一局會在這裡結束，下一局從新的星球開始。</p>
      ${rows.map(([k, label, ic]) => `<div class="row"><label>${icon(ic)} ${label}</label><span class="num"><b data-v="${k}">${c[k].toLocaleString()}</b> / ${max[k].toLocaleString()}</span></div>
        <input type="range" min="0" max="${max[k]}" step="${k === 'embryos' ? 100 : 1}" value="${c[k]}" data-k="${k}" ${max[k] === 0 ? 'disabled' : ''}>`).join('')}
      <div class="agi-note">${agiIcon(true)}<div><div class="agi-h"><b>這艘方舟的 AGI：${next}</b></div><p>${ready ? `${next}已經試行過，可以直接接手。${g.loc(AGI_NAME)}會留下來陪這裡的殖民地。` : `${next}還沒有完成試行，會在航程中完成訓練。抵達後的前 ${RAW_SOLS} sol，推估的把握度會低一級。`}</p>
        ${carry.length ? `<label class="row"><span>帶走一項研究成果</span><select id="dstudy">${carry.map(id => `<option value="${id}" ${c.study === id ? 'selected' : ''}>${studyDef(g, id).name}</option>`).join('')}</select></label>` : ''}</div></div>
      <p class="hint">船上空間：船員 ${ARK2_CAPS.crew}、休眠 ${ARK2_CAPS.colonists}、胚胎 ${ARK2_CAPS.embryos.toLocaleString()}、機器人 ${ARK2_CAPS.robots}。<span class="bad" id="dwarn" ${c.crew < 2 ? '' : 'hidden'}>至少要 2 名船員才能開船。</span></p>
      <div class="foot"><button id="dcancel">取消</button><button class="primary" id="dgo" ${c.crew < 2 ? 'disabled' : ''}>開船出發</button></div>
    </div>`
    el.querySelectorAll<HTMLInputElement>('input[data-k]').forEach(inp => {
      inp.oninput = () => {
        const k = inp.dataset.k as 'crew' | 'colonists' | 'embryos' | 'robots'
        c[k] = Number(inp.value)
        el.querySelector(`[data-v="${k}"]`)!.textContent = c[k].toLocaleString()
        el.querySelector<HTMLButtonElement>('#dgo')!.disabled = c.crew < 2
        el.querySelector<HTMLElement>('#dwarn')!.hidden = c.crew >= 2
      }
    })
    const pick = el.querySelector<HTMLSelectElement>('#dstudy')
    if (pick) pick.onchange = () => { c.study = pick.value as StudyId }
    el.querySelector<HTMLButtonElement>('#dcancel')!.onclick = () => { el.remove(); onCancel() }
    el.querySelector<HTMLButtonElement>('#dgo')!.onclick = () => { el.remove(); onGo({ ...c }) }
  }
  draw()
  document.body.appendChild(el)
}

/** Base overview: this outpost's launches to the shipyard, on or off. */
export function launchRow(g: Game, b: import('../sim/state').BaseState): string {
  const cap = launchCapacity(g, b)
  if (!cap || !g.state.yard || !yardBusy(g.state.yard)) return ''
  const on = b.launch !== false
  return `<div class="autorow ${on ? 'on' : ''}" data-tip="上行運輸|用這裡的發射設施，把船塢還缺、這座哨站又用不到的盈餘送上軌道。每 sol 最多 ${cap.toFixed(1)} t。被抽走物資，居民對指揮部會有點意見。">
    <span>${icon('ship')}<span class="one">送貨上船塢：<b>${on ? '開' : '暫停'}</b><small>每 sol ${cap.toFixed(1)} t${b.charter ? '，自治哨站自行決定' : ''}</small></span></span>
    <button data-action="launchtoggle">${on ? '暫停' : '恢復'}</button></div>`
}
