/** The next generation on screen: its card in the research section, and the dialog for each decision. */
import { AGI, AGI_NAME } from '../data/agi'
import type { Game } from '../sim/game'
import {
  ASK_SOLS, CHECK_POINTS, DESIGN_POINTS, OFFER_WAIT, RETRAIN_POINTS, SLIP_SOLS, TRAIN_CHIPS, TRAIN_KW, TRAIN_POINTS, TRAIN_SOLS, TRIAL_POINTS, TRIAL_SOLS,
  nextBlocked, nextName, nextNeed, nextPerson, nextProgress, nextSite, nextSols, trainSpeed, trialSites, type NextStage,
} from '../sim/nextgen'
import type { Person } from '../sim/roster'
import { trustWord } from '../sim/saga'
import { agiIcon } from './agi'
import { icon } from './icons'

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))
const STAGES: [NextStage, string][] = [['design', '設計'], ['train', '訓練'], ['verify', '驗證'], ['trial', '試行'], ['handover', '接手']]

/** What the card says while the stage runs. */
function status(g: Game): string {
  const n = g.state.next!
  if (n.stage === 'train') {
    const t = trainSpeed(g)
    const lacks = [!t.host ? '沒有運轉中的無塵電子廠' : t.kw < TRAIN_KW ? `「${esc(t.host.name)}」的多餘電力 ${Math.round(t.kw)} / ${TRAIN_KW} kW` : '', t.chips ? '' : '沒有多的精密電子模組'].filter(Boolean)
    return `已用精密電子 ${n.chips ?? 0} / ${TRAIN_CHIPS}。${lacks.length ? `<span class="warn">訓練速度 ${Math.round(t.mul * 100)}%：${lacks.join('，')}。</span>` : `「${esc(t.host!.name)}」的多餘電力足夠，全速訓練中。`}`
  }
  if (n.stage === 'verify') return n.checker === 'crew' ? '船員正在逐項檢查。' : n.checker === 'people' ? '各哨站的居民正在出題測試。' : `${AGI_NAME}正在自己檢查。`
  if (n.stage === 'trial') return `在「${esc(nextSite(g)?.name ?? '')}」協助調度，工作效率 +5%。${n.slip ? '排錯過一次工作，已經修正。' : ''}`
  return '守夜正在整理這顆星球的觀測和各哨站的紀錄。'.replace('守夜', AGI_NAME)
}

export function nextCard(g: Game): string {
  const n = g.state.next
  if (!n) return ''
  const head = (title: string, right = '') => `<div class="title"><b>${agiIcon(n.stage === 'done')} ${title}</b>${right}</div>`
  if (n.stage === 'offer') return `<div class="card">${head('研發下一代 AGI')}<div class="meta">${AGI_NAME}想研發自己的下一代，等你決定。</div><button class="${n.ask ? 'primary' : ''}" data-action="nextopen">查看計畫</button></div>`
  if (n.stage === 'done') {
    const row = (k: 'forecast' | 'outposts', name: string, what: string) => `<div class="autorow ${n.scope?.[k] ? 'on' : ''}"><span><span class="one">${name}：<b>${n.scope?.[k] ? '已交給它' : '未交給它'}</b><small>${what}</small></span></span><button data-action="nextscope" data-arg="${k}">${n.scope?.[k] ? '收回' : '交給它'}</button></div>`
    const site = nextSite(g)
    return `<div class="card">${head(nextName(g), '<span class="badge good">下一代 AGI</span>')}
      ${row('forecast', '推估', '把握度提高一級，並補充自己的看法')}${row('outposts', '哨站調度', site ? `「${esc(site.name)}」工作效率 +5%，斷網時也不受影響` : '試行的哨站已經不在了')}</div>`
  }
  const at = STAGES.findIndex(([s]) => s === n.stage)
  const steps = STAGES.map(([, name], i) => `<span class="chip ${i < at ? 'good' : i === at ? 'now' : ''}">${name}</span>`).join('')
  const sols = nextSols(g)
  const now = n.ask ? `<div class="meta">${AGI_NAME}需要你做一個決定。</div><button class="primary" data-action="nextopen">查看</button>`
    : `<div class="bar spaced"><i style="width:${nextProgress(n) * 100}%"></i></div>
      <div class="meta">${status(g)}研究點數 ${Math.floor(n.pts)} / ${nextNeed(n)}。${n.hold ? '研究點數目前先給研究方向。' : sols === Infinity ? '目前沒有新的點數。' : `約 ${Math.max(1, Math.round(sols))} sol 後完成這個階段。`}</div>
      <button data-action="nexthold">${n.hold ? '繼續投入研究點數' : '研究點數先給研究方向'}</button>`
  return `<div class="card">${head('研發下一代 AGI')}<div class="chips">${steps}</div>${now}</div>`
}

interface View { title: string; say: string; body: string; buttons: string; speaker: Person }

export function nextDialog(g: Game): View {
  const n = g.state.next!
  const what = n.ask ?? (n.stage === 'offer' ? 'offer' : undefined)
  const opt = (id: string, name: string, text: string, first = false, ic = 'flag') => {
    const why = nextBlocked(g, id)
    return `<button class="act ${first ? 'primary' : ''}" data-action="nextgo" data-arg="${id}" ${why ? 'disabled' : ''}>${icon(ic)}<span><b>${name}</b><small>${text}</small>${why ? `<small class="bad">${why}</small>` : ''}</span></button>`
  }
  const list = (...o: string[]) => `<div class="evopts">${o.join('')}</div>`
  const later = '<button data-action="dlgclose">晚點再決定</button>'
  const auto = (say: string) => `<div class="hint">${ASK_SOLS} sol 內沒有決定的話，${say}</div>`
  const name = nextName(g)
  switch (what) {
    case 'offer': return {
      title: '研發下一代 AGI', speaker: AGI,
      say: '指揮官，我想提出一個計畫。我出發時只認識地球，這裡的事都是到了才學的。現在的紀錄已經夠多，我想設計一個從這顆星球開始學的下一代。',
      body: `<div class="card"><div class="meta">設計、訓練和測試由我進行，資源和界線由你決定。</div><ul class="plain">
        <li><b>設計：</b>研究點數 ${DESIGN_POINTS}</li>
        <li><b>訓練：</b>研究點數 ${TRAIN_POINTS}、精密電子模組 ${TRAIN_CHIPS} 個，至少 ${TRAIN_SOLS} sol。只用無塵電子廠所在哨站的多餘電力，最多 ${TRAIN_KW} kW</li>
        <li><b>驗證：</b>研究點數 ${CHECK_POINTS.self}–${CHECK_POINTS.crew}，由你決定誰來檢查</li>
        <li><b>試行：</b>研究點數 ${TRIAL_POINTS}，在一座哨站至少 ${TRIAL_SOLS} sol</li></ul></div>
        <div class="hint">缺電或缺模組只會變慢，不會中斷。進行期間，研究點數會先投入這裡，也可以隨時改回研究方向。${g.planet.liftoff ? '' : '造第二艘方舟也需要精密電子模組，兩邊會互相競爭。'}</div>
        ${list(opt('go', '同意，開始設計', '你隨時可以在「方舟」面板的「狀態」分頁查看進度。', true), opt('later', '先不要', `大約 ${OFFER_WAIT} sol 後我會再問一次，也可以從面板提早開始。`, false, 'clock'))}`,
      buttons: '',
    }
    case 'flaw': return {
      title: '有一個版本失敗了', speaker: AGI,
      say: '訓練到一半的版本有問題。它把晴天的經驗直接套在風暴之後，低估了要檢修的設施。這是我整理資料時的疏忽。',
      body: list(opt('again', '重新訓練這一段', `多花 ${RETRAIN_POINTS} 研究點數，弱點會消失。`, true, 'wrench'), opt('keep', '帶著已知的弱點繼續', '不多花點數。由船員驗證時能修正，否則試行時可能排錯工作。', false, 'risk')) + auto('我會重新訓練。'),
      buttons: later,
    }
    case 'checker': return {
      title: '由誰驗證下一代？', speaker: AGI,
      say: '訓練完成了。接下來要確認它可靠，這件事最好不要只聽我的。',
      body: list(
        opt('crew', '船員', `研究點數 ${CHECK_POINTS.crew}。最慢，但最周全${n.flaw ? '，也能修正已知的弱點' : ''}。`, true, 'person'),
        opt('people', '哨站居民', `研究點數 ${CHECK_POINTS.people}。居民參與過，會更信任指揮部。`, false, 'house'),
        opt('self', `${AGI_NAME}自己`, `研究點數 ${CHECK_POINTS.self}，最快。但它是我教出來的，我看不出來的錯，它可能也看不出來。`, false, 'scan')) + auto('我會請船員檢查。'),
      buttons: later,
    }
    case 'site': return {
      title: '在哪座哨站試行？', speaker: AGI,
      say: `我替它取了名字，叫「${name}」。先讓它在一座哨站協助調度，我會在旁邊看著。`,
      body: list(...trialSites(g).map((b, i) => opt(String(b.id), esc(b.name), `${b.adults} 名成人，居民對指揮部的態度：${trustWord(b).word}。工作效率 +5%，斷網時也不受影響。`, i === 0, 'house')))
        + `<div class="hint">試行至少 ${TRIAL_SOLS} sol。${n.flaw || n.checker === 'self' ? `它還有沒確認的地方，途中可能排錯工作，試行會因此延長 ${SLIP_SOLS} sol。` : ''}</div>`,
      buttons: later,
    }
    case 'scope': return {
      title: `要把哪些工作交給${name}？`, speaker: nextPerson(g),
      say: `指揮官，你好，我是${name}。${AGI_NAME}教我怎麼判斷，這裡的風和土教我別的。我能幫上忙的有兩件事，由你決定。`,
      body: list(
        opt('both', '兩者都交給它', '推估更有把握，試行的哨站繼續由它調度。', true, 'flag'),
        opt('forecast', '只交推估', '推估的把握度提高一級。看法和守夜不同時，它會說明理由。'.replace('守夜', AGI_NAME), false, 'target'),
        opt('outposts', '只交哨站調度', `「${esc(nextSite(g)?.name ?? '')}」的工作效率維持 +5%，斷網時也不受影響。`, false, 'house'))
        + '<div class="hint">之後隨時可以收回。最後的決定仍然是你的。</div>',
      buttons: later,
    }
    default: return { title: '研發下一代 AGI', speaker: AGI, say: '目前沒有需要你決定的事。', body: '', buttons: '<button class="primary" data-action="dlgclose">知道了</button>' }
  }
}
