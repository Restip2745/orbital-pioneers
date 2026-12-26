/**
 * The commander's lift allocation (`budget` in code, 運力分配 on screen) and each outpost's own way of sharing things out, on
 * screen: the 運力 tab, the allocation dialog, and the outpost panel's card.
 * Plain HTML strings for the HUD to drop in.
 */
import type { Game } from '../sim/game'
import type { BaseState } from '../sim/state'
import { PERIOD_SOLS, POINTS, PROJECT_FULL, lifeKeepSols, periodLeft, projectRate, quota, recipients, shareOf } from '../sim/budget'
import { REGIMES, buyWord, goodsDemand, goodsMade, reformSteps, regimeLean, regimeOf } from '../sim/regime'
import { movePull } from '../sim/moving'
import { unlocked } from '../sim/unlock'
import { icon } from './icons'

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))
const f0 = (v: number) => Math.round(v).toLocaleString('en-US')

/** One recipient: name, stepper, and what the share means right now. */
function shareRow(g: Game, id: string): string {
  const bu = g.state.budget!
  const n = shareOf(g, id)
  const b = g.state.bases.find(x => String(x.id) === id)
  const landed = !!g.state.ship.landed
  const name = b ? esc(b.name) : id === 'project' ? (g.state.yard?.complete ? '軌道船塢' : '第二艘方舟') : '安全儲備'
  const ic = b ? 'house' : id === 'project' ? 'yard' : 'shield'
  let note = '', used = 0
  if (b) {
    const q = quota(g, b.id), spent = bu.spent[b.id] ?? 0
    used = q > 0 ? Math.min(1, spent / q) : spent > 0 ? 1 : 0
    note = landed ? `${regimeOf(b).name} · 車隊送建材的優先程度` : `${regimeOf(b).name} · 運力 ${f0(q)} t，已用 <b class="${spent > q + 0.5 ? 'warn' : ''}">${f0(spent)} t</b>`
  } else if (id === 'project') {
    note = `各哨站以 ${Math.round(projectRate(g) * 100)}% 的發射能力送貨（${PROJECT_FULL} 份全速）`
  } else note = `哨站先留足 ${f0(lifeKeepSols(g))} sol 的維生物資，才支援別人${landed ? '' : '；缺維生物資時可動用'}`
  const rest = shareOf(g, 'reserve')
  return `<div class="bshare"><div class="bs-name">${icon(ic)} <b>${name}</b></div>
    <div class="bs-step"><button data-action="bushare" data-arg="${id}:-1" aria-label="${name}減一份" ${n < 1 ? 'disabled' : ''}>−</button><b class="num">${n}</b><button data-action="bushare" data-arg="${id}:1" aria-label="${name}加一份" ${id !== 'reserve' && rest < 1 ? 'disabled' : ''}>＋</button></div>
    <div class="bs-bar"><i style="width:${n / POINTS * 100}%"></i>${b && !landed ? `<em style="width:${n / POINTS * used * 100}%"></em>` : ''}</div>
    <div class="bs-note">${note}</div></div>`
}

export function shareRows(g: Game): string {
  return `<div class="bshares">${recipients(g).map(id => shareRow(g, id)).join('')}</div>`
}

/** The top of the 運力 tab. */
export function budgetPanel(g: Game): string {
  const bu = g.state.budget
  const landed = !!g.state.ship.landed
  if (!bu) return ''
  return `<h3>第 ${bu.n} 期運力分配 <span class="muted">還有 ${Math.ceil(periodLeft(g))} sol</span></h3>
    <div class="hint">${landed
      ? `共 ${POINTS} 份。份額越多，車隊越先把建材送到那裡。`
      : `本期可用運力約 <b>${f0(bu.pool)} t</b> 登陸艇燃料，分成 ${POINTS} 份。份額內的請求會自動出發，超出的才來問你。`}</div>
    ${shareRows(g)}
    <div class="crbtns mt-1"><button data-action="bureset" data-tip="重新平均|哨站平分，安全儲備與第二艘方舟回到預設份額">重新平均</button></div>`
}

export interface BudgetView { first: boolean; title: string; desc: string; body: string }

/** The allocation dialog: the first one explains itself, later ones say what ran out. */
export function budgetView(g: Game): BudgetView | null {
  const bu = g.state.budget
  if (!bu) return null
  const first = bu.n === 1 && !bu.last
  const names = (ids: number[]) => ids.map(id => g.state.bases.find(b => b.id === id)?.name).filter(Boolean).map(n => `「${esc(n!)}」`).join('、')
  const over = bu.last ? names(bu.last.over) : ''
  const landed = !!g.state.ship.landed
  return {
    first,
    title: first ? '第一期運力分配' : `第 ${bu.n} 期運力分配`,
    desc: first
      ? landed
        ? '指揮官，殖民地越來越大，不能再一件一件處理。請決定各哨站的優先順序，車隊會照著份額送建材。'
        : '指揮官，殖民地越來越大，每一趟補給都來問你會忙不過來。請把方舟的運力分給各哨站：份額內的請求會自動出發，超出的才需要你決定。'
      : over ? `上一期${over}的請求超出了份額。要調整嗎？` : '有新的哨站加入，份額已經重新分配。要調整嗎？',
    body: `${!landed && bu.last ? `<div class="card compact"><div class="meta">上一期：可用 ${f0(bu.last.pool)} t，用了 ${f0(Object.values(bu.last.spent).reduce((a, v) => a + v, 0))} t，自動送出 ${bu.last.flown} 趟</div></div>` : ''}
      ${landed ? '' : `<div class="hint">本期可用運力約 <b>${f0(bu.pool)} t</b> 登陸艇燃料，分成 ${POINTS} 份。</div>`}
      ${shareRows(g)}
      <div class="hint">每 ${PERIOD_SOLS} sol 一期，沒改就沿用。隨時可以在「方舟」面板的「運力」分頁調整。</div>`,
  }
}

/** Outpost panel: how things are shared out here, and what is changing. */
export function regimeCard(g: Game, b: BaseState): string {
  if (!unlocked(g, 'sharing') || g.basePopulation(b) <= 0) return ''
  const r = regimeOf(b)
  const steps = reformSteps(g, b)
  const lean = steps.length ? regimeLean(g, b) : null
  const drift = b.drift ?? 0
  const need = goodsDemand(b), made = goodsMade(b), have = b.goods ?? 0
  const buy = buyWord(b)
  const paid = r.paid ? `
    <ul class="checks">
      <li class="mode"><span>▶</span>購買力<em><b class="${buy.cls}">${buy.word}</b></em></li>
      <li class="mode"><span>▶</span>生活物資存量<em>${have.toFixed(1)} t · ${have > 0 ? `約 ${f0(have / Math.max(1e-6, need))} sol` : '沒有存貨'}</em></li>
      <li class="${made >= need ? 'done' : 'todo'}"><span>${made >= need ? '✓' : '✕'}</span>每 sol 產量 / 需求<em>${made.toFixed(3)} / ${need.toFixed(3)} t</em></li>
    </ul>` : ''
  const ready = steps.every(s => s.ok)
  const next = lean ? `<div class="meta">${ready
    ? `私下交換${drift < 0 ? '暫時平息' : drift < 0.5 ? '開始出現' : '越來越普遍'}，傾向<b>${REGIMES[lean.id].name}</b>：${esc(lean.reasons[0])}`
    : `下一步可能走向<b>${REGIMES[lean.id].name}</b>，還差：${steps.filter(s => !s.ok).map(s => `${s.label} ${s.prog}`).join('、')}`}</div>` : ''
  const pull = (b.pull ?? 0) > 0.3 ? movePull(g, b) : null
  const leave = pull ? `<div class="meta warn">有人想搬去「${esc(pull.to.name)}」：${esc(pull.why.join('；'))}</div>` : ''
  return `<div class="card compact regime" data-tip="${esc(r.name)}|${esc(r.pro)}；${esc(r.con)}。">
    <div class="title"><span>${icon('handshake')} 分配方式：<b>${r.name}</b>${b.levy ? ' · 照舊支援' : ''}</span></div>
    <div class="desc">${r.desc}</div>${paid}${next}${leave}</div>`
}
