/** Research on screen: the ark panel's section, and the dialog where the player picks a direction. */
import { AGI_NAME } from '../data/agi'
import type { StudyId } from '../data/studies'
import type { Game } from '../sim/game'
import { PICK_SOLS, choices, researchRate, studyCase, studyDef, studyList, studySols } from '../sim/research'
import { nextFeeding } from '../sim/nextgen'
import { icon } from './icons'
import { nextCard } from './nextgen'

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))
const time = (v: number) => (v === Infinity ? '目前沒有新的點數' : v < 1 ? '不到 1 sol 就能完成' : `約 ${Math.round(v)} sol 後完成`)
const bar = (have: number, need: number) => `<div class="bar spaced"><i style="width:${Math.min(100, (have / need) * 100)}%"></i></div>`

function basics(g: Game): string {
  return g.researchList().map(r => {
    const got = g.state.unlocked.includes(r.id)
    return `<div class="card compact" data-tip="${esc(r.name)}|${esc(r.effect)}"><div class="title"><b>${r.name}</b><span class="badge ${got ? 'good' : ''}">${got ? '已解鎖' : `${r.at} 點`}</span></div></div>`
  }).join('')
}

export function studySection(g: Game): string {
  const st = g.state.study
  if (!st) return `<h3>環境研究 <span class="num muted">${g.state.research.toFixed(1)} 點</span></h3>
    <div class="hint">偵查隊與地面人員會持續累積研究點數。</div>${basics(g)}`
  const head = `<h3>研究 <span class="num muted">每 sol ${researchRate(g).toFixed(1)} 點</span></h3>`
  let now: string
  if (st.cur) {
    const d = studyDef(g, st.cur)
    const have = st.pts[st.cur] ?? 0
    now = `<div class="card"><div class="title"><b>${icon(d.icon)} ${d.name}</b><span class="num muted">${Math.floor(have)} / ${d.points}</span></div>
      ${bar(have, d.points)}<div class="meta">${d.effect}。${nextFeeding(g) ? '研究點數正投入下一代 AGI，這一項先暫停。' : `${time(studySols(g, st.cur))}。`}</div>
      <button data-action="studypick">換研究方向</button></div>`
  } else if (st.offer) now = `<div class="card"><div class="meta">${AGI_NAME}提出了新的研究方向，等你選擇。</div><button class="primary" data-action="studypick">選擇研究方向</button></div>`
  else now = `<div class="hint">${st.done.length >= studyList(g).length ? '所有研究方向都完成了。' : '其他方向要等相關設施開工後才能研究。'}</div>`
  const done = st.done.map(id => studyDef(g, id)).map(d => `<div class="card compact" data-tip="${esc(d.name)}|${esc(d.effect)}"><div class="title"><b>${d.name}</b><span class="badge good">已完成</span></div></div>`).join('')
  return `${head}${now}${nextCard(g)}${done}<div class="meta">基礎研究</div><div class="chips">${g.researchList().map(r => `<span class="chip good" data-tip="${esc(r.name)}|${esc(r.effect)}">${r.name}</span>`).join('')}</div>`
}

export function studyDialog(g: Game): { title: string; say: string; body: string; buttons: string } {
  const st = g.state.study
  const cur = st?.cur
  const first = !cur && !st?.done.length
  const card = (id: StudyId, i: number) => {
    const d = studyDef(g, id)
    const have = st?.pts[id] ?? 0
    return `<button class="act ${id === cur || (!cur && i === 0) ? 'primary' : ''}" data-action="studygo" data-arg="${id}">${icon(d.icon)}<span><b>${d.name}${id === cur ? '（研究中）' : ''}</b>
      <small>${d.effect}。</small><small>${id === cur ? '' : `${esc(studyCase(g, id).why)} `}${have > 0 ? `已投入 ${Math.floor(have)} / ${d.points} 點，` : `需要 ${d.points} 點，`}${time(studySols(g, id))}。</small></span></button>`
  }
  return {
    title: cur ? '換研究方向' : '選擇研究方向',
    say: cur ? '可以隨時換方向，已經投入的進度會保留。'
      : first ? '指揮官，基礎研究都完成了。接下來的研究點數可以集中在一個方向，我依目前的狀況整理了幾個提案。'
        : '上一項研究完成了，接下來可以往這幾個方向走。',
    body: `<div class="evopts">${choices(g).map(card).join('')}</div>
      <div class="hint">一次研究一項。多蓋地面研究站可以加快進度。${cur ? '' : `${PICK_SOLS} sol 內沒有決定的話，我會先從第一項開始。`}${first ? '之後在「方舟」面板的「狀態」分頁可以查看進度或換方向。' : ''}</div>`,
    buttons: `<button data-action="dlgclose">${cur ? '維持現在的方向' : '晚點再決定'}</button>`,
  }
}
