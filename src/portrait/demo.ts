/** Stand-alone test page for the portrait generator (portrait.html). Not part of the game build. */
import './demo.css'
import { animatePortrait, PortraitAnimator, setPortraitFx } from './animate'
import { CharacterProfile, PortraitView, decodeSpec, encodeSpec, FX, generatePortrait, KindRequest, partsFor, PortraitKind, PortraitSpec, profileFromSpec, renderPortrait, resolveKind } from './index'

const KIND_NAME: Record<PortraitKind, string> = { male: '男', female: '女', robot: '機器人' }
const FILTERS: [KindRequest, string][] = [['any', '全部'], ['male', '男性'], ['female', '女性'], ['robot', '機器人']]

const HUMAN_LINES = [
  '指揮官，北脊前哨的濾水器又堵了，再撐兩天沒問題，但我需要一批新的濾芯。',
  '風暴邊緣離我們只剩四十公里，建議把登陸艇先收進機庫。',
  '偵察隊回報：東邊峽谷底下可能有熔岩管，溫度穩定，很適合蓋基地。',
  '醫療艙報告，三號冷凍艙的甦醒程序順利完成，他問我們到了沒。',
  '說真的，我已經三個禮拜沒吃到不是藻類做的東西了。',
  '通訊窗口還有十二分鐘，要上傳的補給清單我已經排好優先順序了。',
]
const ROBOT_LINES = [
  '任務回報：挖掘進度 87%。偵測到高濃度冰層。請求下一步指令。',
  '電池剩餘 14%。建議返回充電站。重複：建議返回充電站。',
  '警告：左側履帶磨損超出容許值。已自動降速至 60%。',
  '貨物已卸載完成。順帶一提，指揮官，今天的日出很漂亮。',
  '偵測到不明訊號，頻率 1420 MHz。正在記錄並轉發至方舟。',
]

interface Card { seed: string; spec: PortraitSpec; el: HTMLElement; anim: PortraitAnimator }

const state = {
  filter: 'any' as KindRequest,
  base: randomSeed(),
  count: 24,
  locksInBatch: true,
  allTalk: false,
  // editor
  seed: '',
  spec: null as unknown as PortraitSpec,
  edited: false,
  locks: {} as Record<string, number>,
  locksKind: 'male' as PortraitKind,
  fx: {} as Record<string, boolean>,
  view: 'front' as PortraitView,
}

let cards: Card[] = []
let bigAnim: PortraitAnimator | null = null
let dlgAnim: PortraitAnimator | null = null
let typeTimer = 0

function randomSeed(): string {
  const a = 'abcdefghjkmnpqrstuvwxyz23456789'
  let s = ''
  for (let i = 0; i < 6; i++) s += a[Math.floor(Math.random() * a.length)]
  return s
}

/** Visual width of a name: CJK glyphs count 1, Latin letters about 0.56. */
function nameWidth(s: string): number {
  let w = 0
  for (const ch of s) w += /[\u2e80-\u9fff\uac00-\ud7af\u3040-\u30ff]/.test(ch) ? 1 : ch === '·' ? 0.4 : 0.56
  return w
}

/** Name that always fits its box: shrink the font, then fall back to the short form. Never "...". */
function fitName(who: CharacterProfile, room: number, base: number, min: number): string {
  let name = who.name
  let size = Math.min(base, (base * room) / nameWidth(name))
  if (size < min && who.shortName !== who.name) {
    name = who.shortName
    size = Math.min(base, (base * room) / nameWidth(name))
  }
  size = Math.max(min, size)
  return `<span class="name" style="font-size:${size.toFixed(1)}px" title="${who.name}">${name}</span>`
}

function tags(who: CharacterProfile): string {
  const sex = who.kind === 'robot' ? who.model! : who.sexLabel
  return `<span class="tag">${sex}</span><span class="tag dept" style="--d:${who.deptColor}">${who.dept}</span>`
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v)
  if (html) e.innerHTML = html
  return e
}

const app = document.getElementById('app')!
app.innerHTML = `
<header><h1>ORBITAL DAWN · 人物頭像產生器</h1><span class="muted">測試頁：分部位隨機組合、可鎖定部位、種子重現、說話動畫</span></header>
<div class="toolbar panel">
  <div class="seg" id="filter"></div>
  <label>種子 <input class="seed" id="base" spellcheck="false"></label>
  <button id="dice" title="換一組隨機種子">🎲</button>
  <label>數量 <select id="count"><option>12</option><option selected>24</option><option>48</option><option>96</option></select></label>
  <button class="primary" id="regen">重新生成</button>
  <div class="seg" id="view"><button data-v="front">正面</button><button data-v="three-quarter">3/4 側面</button></div>
  <span class="sp"></span>
  <label title="批量生成時，同類型的頭像也套用右邊鎖定的部位"><input type="checkbox" id="lockbatch" checked> 批量套用鎖定</label>
  <button id="alltalk">全部說話</button>
</div>
<main>
  <div class="grid" id="grid"></div>
  <aside class="editor panel" id="editor"></aside>
</main>`

const $ = (id: string) => document.getElementById(id)!
const baseInput = $('base') as HTMLInputElement
baseInput.value = state.base

const viewBox = $('view')
function renderView() {
  for (const b of Array.from(viewBox.children)) b.classList.toggle('on', b.getAttribute('data-v') === state.view)
}
for (const b of Array.from(viewBox.children) as HTMLButtonElement[]) {
  b.onclick = () => { state.view = b.getAttribute('data-v') as PortraitView; renderView(); buildGrid(); renderEditor() }
}
renderView()

const filterBox = $('filter')
for (const [k, label] of FILTERS) {
  const b = el('button', { 'data-k': k }, label)
  b.onclick = () => { state.filter = k; renderFilter(); buildGrid() }
  filterBox.append(b)
}
function renderFilter() {
  for (const b of Array.from(filterBox.children)) b.classList.toggle('on', b.getAttribute('data-k') === state.filter)
}

$('dice').onclick = () => { state.base = randomSeed(); baseInput.value = state.base; buildGrid() }
$('regen').onclick = () => { state.base = baseInput.value.trim() || randomSeed(); if (state.base === baseInput.value.trim()) state.base = randomSeed(); baseInput.value = state.base; buildGrid() }
baseInput.onchange = () => { state.base = baseInput.value.trim() || randomSeed(); buildGrid() }
;($('count') as HTMLSelectElement).onchange = (e) => { state.count = Number((e.target as HTMLSelectElement).value); buildGrid() }
;($('lockbatch') as HTMLInputElement).onchange = (e) => { state.locksInBatch = (e.target as HTMLInputElement).checked; buildGrid() }
$('alltalk').onclick = () => {
  state.allTalk = !state.allTalk
  $('alltalk').classList.toggle('on', state.allTalk)
  for (const c of cards) c.anim.talk(state.allTalk)
}

function specFor(seed: string, kind: KindRequest): PortraitSpec {
  const k = resolveKind(seed, kind)
  const locks = state.locksInBatch && k === state.locksKind ? state.locks : {}
  return generatePortrait(seed, k, locks)
}

function buildGrid() {
  for (const c of cards) c.anim.destroy()
  cards = []
  const grid = $('grid')
  grid.innerHTML = ''
  for (let i = 0; i < state.count; i++) {
    const seed = `${state.base}-${i + 1}`
    const spec = specFor(seed, state.filter)
    const who = profileFromSpec(seed, spec)
    const card = el('div', { class: 'card panel', title: `${who.name} · ${who.role} · 種子 ${seed}` })
    card.innerHTML = renderPortrait(spec, { title: who.name, view: state.view }) + `<div class="meta">${fitName(who, 8.5, 13, 9.5)}<div class="tags">${tags(who)}</div><div class="role">${who.role}${who.culture ? ` · ${who.culture}` : ''}</div></div>`
    const anim = animatePortrait(card)
    if (state.allTalk) anim.talk(true)
    card.onmouseenter = () => !state.allTalk && anim.talk(true)
    card.onmouseleave = () => !state.allTalk && anim.talk(false)
    card.onclick = () => { select(seed, spec, false); window.innerWidth <= 860 && $('editor').scrollIntoView({ behavior: 'smooth' }) }
    grid.append(card)
    cards.push({ seed, spec, el: card, anim })
  }
  markSelected()
  if (!state.spec) select(cards[0].seed, cards[0].spec, false)
}

function markSelected() {
  for (const c of cards) c.el.classList.toggle('sel', !state.edited && c.seed === state.seed)
}

function select(seed: string, spec: PortraitSpec, edited: boolean) {
  state.seed = seed
  state.spec = { kind: spec.kind, parts: { ...spec.parts } }
  state.edited = edited
  if (spec.kind !== state.locksKind) { state.locks = {}; state.locksKind = spec.kind }
  renderEditor()
  markSelected()
}

function renderEditor() {
  bigAnim?.destroy()
  dlgAnim?.destroy()
  window.clearTimeout(typeTimer)
  const spec = state.spec
  const who = profileFromSpec(state.seed, spec)
  const ed = $('editor')
  const defs = partsFor(spec.kind)
  ed.innerHTML = `
    <h2>頭像編輯</h2>
    <div class="big">
      <div class="pic">${renderPortrait(spec, { title: who.name, view: state.view })}</div>
      <div class="side">
        <div class="who">${fitName(who, 11, 20, 13)}</div>
        <div class="tags">${tags(who)}</div>
        <div class="muted">${who.role}${who.culture ? ` · ${who.culture}背景` : ''}</div>
        <div class="muted mono" style="font-size:12px">種子 ${state.seed}${state.edited ? '（已手動調整）' : ''}</div>
        <div class="row" id="kinds"></div>
        <div class="row"><button id="talk">說話</button><button id="reroll" title="未鎖定的部位重新隨機">🎲 其他部位</button></div>
        <div class="row"><button id="unlock">全部解鎖</button></div>
      </div>
    </div>
    <div class="dialog" id="dlg">
      <div class="face">${renderPortrait(spec, { view: state.view })}</div>
      <div class="txt"><div class="hdr">事件通訊 · 示範</div><div class="nm">${who.name} <span class="tag dept" style="--d:${who.deptColor}">${who.dept}</span> <span class="muted" style="font-weight:400">${who.role}</span></div><div class="line" id="dlgline"></div>
      <div style="margin-top:6px"><button id="play">▶ 播放對話</button></div></div>
    </div>
    <div><div class="muted" style="font-size:12px;margin-bottom:4px">狀態特效（layer-fx）</div><div class="row fx" id="fx"></div></div>
    <div class="parts" id="parts"></div>
    <div>
      <div class="muted" style="font-size:12px;margin-bottom:4px">外觀代碼（可複製保存，貼回來就能重現同一張臉）</div>
      <div class="code"><input id="code" spellcheck="false"><button id="copy">複製</button><button id="load">載入</button></div>
    </div>
    <details class="json"><summary>CharacterProfile JSON <button id="copyjson">複製</button></summary><pre id="json"></pre></details>`

  const kinds = $('kinds')
  for (const k of ['male', 'female', 'robot'] as PortraitKind[]) {
    const b = el('button', {}, KIND_NAME[k])
    if (k === spec.kind) b.classList.add('on')
    b.onclick = () => { if (k !== spec.kind) select(state.seed, generatePortrait(state.seed, k), false) }
    kinds.append(b)
  }

  const pic = ed.querySelector('.pic')!
  bigAnim = animatePortrait(pic)
  dlgAnim = animatePortrait(ed.querySelector('.dialog .face')!)
  const talkBtn = $('talk')
  talkBtn.onclick = () => { bigAnim!.talk(!bigAnim!.talking); talkBtn.classList.toggle('on', bigAnim!.talking) }
  $('play').onclick = () => playLine()
  $('reroll').onclick = () => {
    const seed = randomSeed()
    select(seed, generatePortrait(seed, spec.kind, state.locks), Object.keys(state.locks).length > 0)
  }
  $('unlock').onclick = () => { state.locks = {}; renderEditor(); if (state.locksInBatch) buildGrid() }

  const fxBox = $('fx')
  for (const [key, label] of FX) {
    const b = el('button', {}, label)
    b.classList.toggle('on', !!state.fx[key])
    b.onclick = () => {
      state.fx[key] = !state.fx[key]
      b.classList.toggle('on', state.fx[key])
      for (const root of [pic, ed.querySelector('.dialog .face')!]) setPortraitFx(root, key, state.fx[key])
    }
    fxBox.append(b)
  }
  for (const root of [pic, ed.querySelector('.dialog .face')!]) for (const [key] of FX) setPortraitFx(root, key, !!state.fx[key])
  const json = JSON.stringify(who, null, 2)
  $('json').textContent = json
  $('copyjson').onclick = (e) => { e.preventDefault(); navigator.clipboard?.writeText(json).catch(() => {}) }

  const parts = $('parts')
  for (const d of defs) {
    const idx = spec.parts[d.key]
    const locked = state.locks[d.key] !== undefined
    const lab = el('div', { class: 'lab' }, d.label)
    const prev = el('button', { title: '上一個' }, '◀')
    const val = el('div', { class: 'val' }, d.options[idx].name)
    if (d.options[idx].c) val.innerHTML = `<span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${d.options[idx].c};margin-right:5px;vertical-align:-1px;border:1px solid #0006"></span>${d.options[idx].name}`
    val.title = `${idx + 1} / ${d.options.length}`
    const next = el('button', { title: '下一個' }, '▶')
    const lock = el('button', { class: `lock${locked ? ' on' : ''}`, title: '鎖定：重新隨機時保留這個部位' }, locked ? '🔒' : '🔓')
    const step = (dir: number) => {
      const n = (spec.parts[d.key] + dir + d.options.length) % d.options.length
      spec.parts[d.key] = n
      if (state.locks[d.key] !== undefined) state.locks[d.key] = n
      state.edited = true
      renderEditor()
      markSelected()
    }
    prev.onclick = () => step(-1)
    next.onclick = () => step(1)
    lock.onclick = () => {
      if (state.locks[d.key] !== undefined) delete state.locks[d.key]
      else state.locks[d.key] = spec.parts[d.key]
      state.locksKind = spec.kind
      renderEditor()
      if (state.locksInBatch) buildGrid()
    }
    parts.append(lab, prev, val, next, lock)
  }

  const code = $('code') as HTMLInputElement
  code.value = encodeSpec(spec)
  $('copy').onclick = () => { code.select(); navigator.clipboard?.writeText(code.value).catch(() => document.execCommand('copy')) }
  $('load').onclick = () => {
    const s = decodeSpec(code.value)
    if (!s) { code.style.borderColor = '#ff6b6b'; return }
    select(state.seed, s, true)
  }
  playLine()
}

/** Typewriter line with the mouth chattering while characters appear, pausing on punctuation. */
function playLine() {
  window.clearTimeout(typeTimer)
  const lines = state.spec.kind === 'robot' ? ROBOT_LINES : HUMAN_LINES
  const text = lines[Math.floor(Math.random() * lines.length)]
  const out = $('dlgline')
  const dlg = $('dlg')
  dlg.classList.remove('done')
  out.textContent = ''
  let i = 0
  const tick = () => {
    if (i >= text.length) { dlgAnim?.talk(false); dlg.classList.add('done'); return }
    const ch = text[i++]
    out.textContent += ch
    const pause = /[，。：！？、]/.test(ch)
    dlgAnim?.talk(!pause)
    typeTimer = window.setTimeout(tick, pause ? 320 : 55)
  }
  tick()
}

renderFilter()
buildGrid()
