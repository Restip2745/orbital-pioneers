/**
 * The planet's crisis and the colony's standing policies on screen: the 方針
 * tab, the crisis dialog (warning, preparations, tally), the countdown card
 * and the outpost panel's rows. Plain HTML strings for the HUD to drop in.
 */
import { STOCK_NAMES, type Game } from '../sim/game'
import type { BaseState } from '../sim/state'
import { breakable, crisisCargo, crisisDef, evacuees, hardenCost, prepared, readiness, type Readiness } from '../sim/crisis'
import { POLICIES, policy, policyWait } from '../sim/policy'
import { unlocked } from '../sim/unlock'
import { icon } from './icons'
import { studyInPolicy, studySection } from './study'

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))
const f0 = (v: number) => Math.round(v).toLocaleString('en-US')
const f1 = (v: number) => v.toFixed(1)
/** Amounts to bring: rounded up, so doing what it says is enough. */
const up1 = (v: number) => (Math.ceil(v * 10) / 10).toFixed(1)

/** Whole sols until the crisis starts, or until it is over. */
export function crisisSols(g: Game): number {
  const c = g.state.crisis
  return c ? Math.max(0, Math.ceil(((c.phase === 'warn' ? c.start : c.end) - g.state.t) / g.solSeconds)) : 0
}

/** Outposts with people that aren't ready yet. */
export function unprepared(g: Game): BaseState[] {
  return g.state.bases.filter(b => { const r = g.basePopulation(b) > 0 ? readiness(g, b) : null; return r && !prepared(r) })
}

/** Is a supply lander already on its way here? */
const supplied = (g: Game, b: BaseState) => g.state.missions.some(m => m.kind === 'transport' && m.baseId === b.id && m.phase !== 'ascent')

function check(ok: boolean, name: string, value: string, tip: string): string {
  return `<li class="${ok ? 'done' : 'todo'}" data-tip="${esc(name)}|${esc(tip)}"><span>${ok ? '✓' : '!'}</span>${name}<em>${value}</em></li>`
}

function baseCard(g: Game, b: BaseState): string {
  const r = readiness(g, b)
  if (!r) return ''
  const on = g.state.crisis?.phase === 'on'
  const half = r.hard.done >= r.hard.total / 2
  const short = Object.entries(r.short).map(([k, v]) => `${STOCK_NAMES[k as 'food']} ${up1(v)} t`)
  const h = hardenCost(b)
  const load = crisisCargo(g, b)
  const n = evacuees(g, b)
  const flying = supplied(g, b)
  const btn = (act: string, label: string, tip: string, o: { off?: boolean; on?: boolean } = {}) =>
    `<button class="${o.on ? 'active' : ''}" data-action="${act}" data-arg="${b.id}" data-tip="${esc(label)}|${esc(tip)}" ${o.off ? 'disabled' : ''}>${label}</button>`
  return `<div class="card crbase">
    <div class="title"><b>${esc(b.name)}</b><span class="badge ${prepared(r) ? 'good' : r.ok ? 'warn' : 'bad'}">${prepared(r) ? '準備好了' : r.ok ? '設施多半沒加固' : '撐不過去'}</span></div>
    <ul class="checks">
      ${check(r.power.ok, '維生電力', `${f0(r.power.have)} / ${f0(r.power.need)} kW`, '危機期間預計的發電量，和讓所有人活下去需要的電力')}
      ${check(!short.length, '存量', short.length ? `還缺 ${short.join('、')}` : '夠用', '氧氣、水、食物，以及修理故障設施的零件，能不能用到危機結束')}
      ${check(half, '加固設施', `${r.hard.done} / ${r.hard.total}`, '加固過的設施，危機中的故障率只有四分之一；加固得越多，戶外意外也越少')}
      <li class="mode"><span>${b.shelter ? '■' : '▶'}</span>危機期間<em>${b.shelter ? '停工避險' : '照常運作'}</em></li>
    </ul>
    <div class="crbtns">
      ${h.n ? btn('crharden', h.can && h.can < h.n ? `加固 ${h.can} 座` : '加固設施', `全部 ${h.n} 座要金屬 ${f1(h.metals)} t、零件 ${f1(h.parts)} t，之後五天建造人力 −30%。材料不夠就先加固維生設施。效果永久。基地現有金屬 ${f1(b.stock.metals)} t、零件 ${f1(b.stock.parts)} t。`, { off: !h.can }) : ''}
      ${!g.state.ship.landed && (load || flying) ? btn('crship', flying ? '補給已在路上' : '從方舟補給', load ? `派一艘登陸艇送下 ${Object.entries(load.stock).map(([k, v]) => `${STOCK_NAMES[k as 'food']} ${f1(v ?? 0)} t`).join('、')}` : '登陸艇已經出發', { off: flying || !load || g.landersFree() < 1 }) : ''}
      ${!r.power.ok ? btn('crpower', '加蓋發電設施', '打開這座哨站的建造清單') : ''}
      ${n > 0 ? btn('crevac', `送 ${n} 人回休眠`, '派登陸艇接走這座哨站養不起的人，回方舟休眠，之後可以再喚醒', { off: g.landersFree() < 1 }) : ''}
      ${btn('crshelter', b.shelter ? '改為照常運作' : '改為停工避險', b.shelter ? `${on ? '現在' : '危機開始後'}只有維生和發電設施運轉，沒有人在外面冒險。按下後改為照常生產。` : `${on ? '立刻' : '危機開始後'}只留維生和發電設施運轉，不會有戶外意外，但停止生產。`, { on: b.shelter })}
    </div></div>`
}

export interface CrisisView { title: string; desc: string; body: string; art: string }

/** The crisis dialog: `end` = the tally of the last one, otherwise the one coming or under way. */
export function crisisView(g: Game, end: boolean): CrisisView | null {
  const def = crisisDef(g)
  if (!def) return null
  if (end) {
    const r = g.state.crisisLog?.[g.state.crisisLog.length - 1]
    if (!r) return null
    return {
      art: def.art, title: `「${def.name}」結束了`,
      desc: r.deaths
        ? `持續 ${Math.round((r.end - r.start) / g.solSeconds)} sol 的危機過去了，但不是每個人都等到這一天。`
        : `持續 ${Math.round((r.end - r.start) / g.solSeconds)} sol 的危機過去了，所有人都平安。各哨站會記得這次準備得很好。`,
      body: `<div class="sg">
          <div class="st">${icon('person')}<span><i class="lbl">罹難</i><b class="${r.deaths ? 'bad' : 'good'}">${r.deaths} 人</b></span></div>
          <div class="st">${icon('wrench')}<span><i class="lbl">設施故障</i><b>${r.broken} 次</b></span></div>
          <div class="st">${icon('clock')}<span><i class="lbl">下一次</i><b>${f0(((g.state.crisisNextT ?? g.state.t) - g.state.t) / g.solSeconds)} sol 後</b></span></div>
        </div>
        <div class="hint">這是週期性的現象，還會再來，而且可能更強。有了這次的紀錄，下次可以更早看出徵兆。加固過的設施會一直保有效果。</div>`,
    }
  }
  const c = g.state.crisis
  if (!c) return null
  const on = c.phase === 'on'
  const bases = g.state.bases.filter(b => g.basePopulation(b) > 0)
  return {
    art: def.art,
    title: on ? `${def.name}：還有 ${crisisSols(g)} sol 結束` : `預警：${crisisSols(g)} sol 後進入${def.name}`,
    desc: on ? '各哨站正在撐過危機。現在還可以調整：' : `${esc(def.cause)}（依據：${esc(def.sign)}。）`,
    body: `${on ? '' : `<div class="card warnlist">${[...def.effects, `預計持續 ${Math.round((c.end - c.start) / g.solSeconds)} sol`].map(e => `<div>${icon('risk')}<span>${esc(e)}</span></div>`).join('')}</div>`}
      ${bases.length ? bases.map(b => baseCard(g, b)).join('') : '<div class="hint">目前沒有哨站受影響。</div>'}
      <div class="hint">${on ? '' : '關掉這個視窗後，隨時可以從「方舟」面板的「方針」分頁再打開。'}從方舟送維生物資會讓「連續自給」重新計算。</div>`,
  }
}

/** The countdown card in the map's corner (desktop). '' = nothing coming. */
export function crisisCard(g: Game): string {
  const c = g.state.crisis
  const def = crisisDef(g)
  if (!c || !def) return ''
  const n = unprepared(g).length
  const on = c.phase === 'on'
  return `<button class="crcard ${n ? 'warn' : ''}" data-action="crisis" data-tip="${esc(def.name)}|查看各哨站的準備狀況">${icon('risk')}
    <span class="gl"><small>${on ? '危機進行中' : '危機預警'} · ${n ? `${n} 座哨站還沒準備好` : '哨站都準備好了'}</small><b>${esc(def.name)}：${on ? `還有 ${crisisSols(g)} sol 結束` : `${crisisSols(g)} sol 後`}</b></span>${icon('next')}</button>`
}

/** The 方針 tab: the crisis cycle, the research direction and the standing policies. */
export function policyPanel(g: Game): string {
  const s = g.state
  const def = crisisDef(g)
  const log = s.crisisLog ?? []
  const crisis = !def ? '' : s.crisis
    ? `<h3>行星危機</h3><div class="card warnlist"><div>${icon('risk')}<span><b>${esc(def.name)}</b>：${s.crisis.phase === 'on' ? `進行中，還有 ${crisisSols(g)} sol 結束` : `${crisisSols(g)} sol 後開始`}</span></div></div>
      <div class="acts"><button class="act primary" data-action="crisis">${icon('shield')}<span><b>${s.crisis.phase === 'on' ? '查看各哨站狀況' : '準備各哨站'}</b><small>加固設施、補足存量、送人回休眠或停工避險</small></span></button></div>`
    : log.length ? `<h3>行星危機</h3><div class="hint">${esc(def.name)}會週期性出現，下一次約在 ${f0(((s.crisisNextT ?? s.t) - s.t) / g.solSeconds)} sol 後。</div>` : ''
  const past = log.length ? `<div class="card compact">${log.map((r, i) => `<div class="title"><span>第 ${i + 1} 次 · 第 ${Math.floor(r.start / g.solSeconds)} sol</span><span class="${r.deaths ? 'bad' : 'good'}">${r.deaths ? `罹難 ${r.deaths} 人` : '無人罹難'}</span></div>`).join('')}</div>` : ''
  const research = studyInPolicy(g) ? studySection(g) : ''
  if (!unlocked(g, 'policy')) return `${crisis}${past}${research}`
  return `${crisis}${past}${research}
    <h3>長期方針</h3>
    <div class="hint">對所有哨站生效，直到你再改。同一項改過後要等 15 sol 才能再改；事件中的某些選擇也會直接改變方針。</div>
    ${POLICIES.map(d => {
      const cur = policy(g, d.id)
      const wait = policyWait(g, d.id)
      return `<div class="card policy">
        <div class="title"><b>${icon(d.icon)} ${d.name}</b>${wait > 0 ? `<span class="muted num">${Math.ceil(wait)} sol 後可再改</span>` : ''}</div>
        <div class="polseg">${d.options.map(o => `<button class="${o.id === cur.id ? 'active' : ''}" data-action="policy" data-arg="${d.id}:${o.id}" data-tip="${esc(o.name)}|${o.pro ? `${esc(o.pro)}；${esc(o.con)}。` : '沒有額外的好處或代價。'}" aria-pressed="${o.id === cur.id}" ${o.id !== cur.id && wait > 0 ? 'disabled' : ''}>${o.name}</button>`).join('')}</div>
        ${d.options.filter(o => o.pro).map(o => `<div class="polfx ${o.id === cur.id ? 'on' : ''}"><b>${o.name}</b><span class="good">${o.pro}</span><span class="warn">${o.con}</span></div>`).join('')}
      </div>`
    }).join('')}`
}

/** The outpost panel: crisis readiness and what earlier decisions left behind here. */
export function crisisRow(g: Game, b: BaseState): string {
  const c = g.state.crisis
  const def = crisisDef(g)
  const r: Readiness | null = c && g.basePopulation(b) > 0 ? readiness(g, b) : null
  const hard = breakable(b).filter(x => x.hard).length
  const worn = breakable(b).filter(x => x.worn)
  const marks = [
    ...(b.lasting ?? []).map(l => ({ cls: 'good', text: l.text })),
    ...(hard ? [{ cls: 'good', text: `${hard} 座設施已加固：平時故障 −30%，危機中 −75%` }] : []),
    ...(worn.length ? [{ cls: 'warn', text: `${worn.map(x => g.buildingDef(x.def).name).join('、')}用舊件撐著，容易故障，加固後恢復正常` }] : []),
  ]
  const h = hardenCost(b)
  return `${r && def ? `<div class="autorow ${prepared(r) ? 'on' : ''}"><span>${icon('risk')}<span class="one">${esc(def.name)}：<b>${prepared(r) ? '準備好了' : r.ok ? '未加固' : '撐不過去'}</b></span></span><button data-action="crisis">查看準備</button></div>` : ''}
    ${marks.length ? `<div class="card compact marks"><div class="meta">長期影響</div>${marks.map(m => `<div><span class="${m.cls}">${m.cls === 'good' ? '▲' : '▼'}</span> ${esc(m.text)}</div>`).join('')}
      ${worn.length ? `<div class="crbtns"><button data-action="crharden" data-arg="${b.id}" data-tip="加固設施|全部 ${h.n} 座要金屬 ${f1(h.metals)} t、零件 ${f1(h.parts)} t。材料不夠就先加固維生設施。" ${h.can ? '' : 'disabled'}>加固設施</button></div>` : ''}</div>` : ''}`
}
