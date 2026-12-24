/**
 * Construction in the 進行中的任務 list (grouped by place), and the one-line
 * strip in the ark and outpost panels that leads there.
 */
import type { Work, WorkPlace } from '../sim/works'
import { icon } from './icons'

const pct = (v: number) => `${Math.floor(v * 100)}%`
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))
const left = (sols: number) => (sols >= 10 ? `${Math.round(sols)} sol` : `${Math.max(0.1, sols).toFixed(1)} sol`)
const running = (w: Work) => w.state === 'active' || w.state === 'stopped'

/** Sites at work (or stuck) across all places: the count on the list's header and the phone dock. */
export function runningCount(places: WorkPlace[]): number {
  return places.reduce((a, p) => a + p.works.filter(running).length, 0)
}

/** The construction part of the list. `open`: places showing their queue; `arm`: the item whose ✕ was pressed once. */
export function worksList(places: WorkPlace[], open: Set<string>, arm: string): string {
  return places.map(p => {
    const now = p.works.filter(running), later = p.works.filter(w => !running(w))
    const row = (w: Work) => {
      const id = `${p.key}|${w.key}`
      const state = w.state === 'queued' ? '排隊中' : w.state === 'plan' ? '等材料' : w.state === 'stopped' ? `${pct(w.progress)} · <span class="warn">${esc(w.why ?? '停工')}</span>` : `${pct(w.progress)}${w.sols !== undefined ? ` · 約 ${left(w.sols)}` : ''}`
      const armed = arm === id
      const x = w.uid === undefined && !w.plan ? '' : `<button class="wx${armed ? ' danger' : ''}" data-action="workx" data-arg="${esc(id)}" ${armed ? '' : `data-tip="取消|${w.plan ? '不再等材料開工' : '退回一半還沒用掉的材料'}"`} aria-label="取消${esc(w.name)}">${armed ? '確定取消' : '✕'}</button>`
      return `<div class="wk ${w.state}"><div class="wt"><span class="wn">${esc(w.name)}</span><span class="num ws">${state}</span>${x}</div>${running(w) ? `<div class="bar ${w.state === 'stopped' ? 'warn' : ''}"><i style="width:${Math.floor(w.progress * 100)}%"></i></div>` : ''}</div>`
    }
    const more = open.has(p.key)
    return `<div class="wp"><button class="wh" data-action="workgo" data-arg="${p.key}">${icon(p.key === 'ship' ? 'ship' : p.key === 'yard' ? 'yard' : 'house')}<b>${esc(p.name)}</b><span>${p.key.startsWith('b:') ? '建造' : p.key === 'ship' ? '製造' : '組裝'} ›</span></button>
      ${now.map(row).join('')}${later.length ? `<button class="wmore" data-action="workmore" data-arg="${p.key}" aria-expanded="${more}">${more ? '收起' : `還有 ${later.length} 項排隊或等材料`} ${more ? '▴' : '▾'}</button>${more ? later.map(row).join('') : ''}` : ''}</div>`
  }).join('')
}

/** One line in a panel: what is under way here, leading to the full list. `idle` shows when nothing is. */
export function worksStrip(works: Work[], idle: string): string {
  if (!works.length) return idle ? `<div class="wstrip idle">${icon('wrench')}<span><small>${idle}</small></span></div>` : ''
  const now = works.filter(running), later = works.length - now.length
  const sub = now.map(w => `${esc(w.name)} ${w.state === 'stopped' ? `<span class="warn">${esc(w.why ?? '停工')}</span>` : pct(w.progress)}`).join('、')
  return `<button class="wstrip" data-action="workslist" data-tip="建造進度|打開「進行中的任務」，看所有地方的建造進度">${icon('wrench')}<span><b>${now.length ? `施工中 ${now.length} 項` : '等待開工'}${later ? ` · 排隊 ${later} 項` : ''}</b>${sub ? `<small>${sub}</small>` : ''}</span><i>›</i></button>`
}
