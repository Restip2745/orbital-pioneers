/** Stand-alone test page for the pre-drawn (bitmap) portraits (portrait-bitmap.html). */
import '../portrait/demo.css'
import './demo.css'
import { animatePortrait, PortraitAnimator, setPortraitFx } from '../portrait/animate'
import { CULTURES, DEPARTMENTS, FX, PortraitKind } from '../portrait/index'
import { ArtEntry, ArtFilter, ART_POOL, BitmapCharacter, characterFor, poolFor, renderBitmapPortrait } from './index'
import report from './art/report.json'

const ISSUES: Record<string, string[]> = Object.fromEntries((report as { stem: string; issues: string[] }[]).map((r) => [r.stem, r.issues]))
const KINDS: [PortraitKind | '', string][] = [['', '全部'], ['male', '男性'], ['female', '女性'], ['robot', '機器人']]
const HUMAN_LINES = [
  '指揮官，北脊前哨的濾水器又堵了，再撐兩天沒問題，但我需要一批新的濾芯。',
  '風暴邊緣離我們只剩四十公里，建議把登陸艇先收進機庫。',
  '偵察隊回報：東邊峽谷底下可能有熔岩管，溫度穩定，很適合蓋基地。',
  '醫療艙報告，三號冷凍艙的甦醒程序順利完成，他問我們到了沒。',
  '通訊窗口還有十二分鐘，要上傳的補給清單我已經排好優先順序了。',
]
const ROBOT_LINES = [
  '任務回報：挖掘進度 87%。偵測到高濃度冰層。請求下一步指令。',
  '貨物已卸載完成。順帶一提，指揮官，今天的日出很漂亮。',
]

const state = { filter: {} as ArtFilter, base: randomSeed(), allTalk: false, sel: '' as string, fx: {} as Record<string, boolean> }
interface Card { art: ArtEntry; who: BitmapCharacter; el: HTMLElement; anim: PortraitAnimator }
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
const $ = (id: string) => document.getElementById(id)!
function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v)
  if (html) e.innerHTML = html
  return e
}
const tags = (w: BitmapCharacter) => `<span class="tag">${w.kind === 'robot' ? w.model : w.sexLabel}</span><span class="tag dept" style="--d:${w.deptColor}">${w.dept}</span>`

const app = $('app')
app.innerHTML = `
<header><h1>ORBITAL DAWN · 點陣圖頭像</h1><span class="muted">測試頁：預畫圖庫 ${ART_POOL.length} 個角色，依性別、文化、部門挑圖，名字和職稱由種子產生</span></header>
<div class="toolbar panel">
  <div class="seg" id="kind"></div>
  <label>文化 <select id="culture"><option value="">全部</option>${CULTURES.map((c, i) => `<option value="${i}">${c.name}</option>`).join('')}</select></label>
  <label>部門 <select id="dept"><option value="">全部</option>${DEPARTMENTS.map((d, i) => `<option value="${i}">${d.name}</option>`).join('')}</select></label>
  <label>種子 <input class="seed" id="base" spellcheck="false"></label>
  <button id="dice" title="換一組名字">🎲</button>
  <span class="sp"></span>
  <button id="alltalk">全部說話</button>
</div>
<main>
  <div class="grid" id="grid"></div>
  <aside class="editor panel" id="editor"></aside>
</main>`

const kindBox = $('kind')
for (const [k, label] of KINDS) {
  const b = el('button', { 'data-k': k }, label)
  b.onclick = () => { state.filter.kind = (k || undefined) as PortraitKind | undefined; renderKinds(); buildGrid() }
  kindBox.append(b)
}
function renderKinds() { for (const b of Array.from(kindBox.children)) b.classList.toggle('on', (b.getAttribute('data-k') || undefined) === state.filter.kind) }
const sel = (id: string, key: 'culture' | 'dept') => {
  ;($(id) as HTMLSelectElement).onchange = (e) => { const v = (e.target as HTMLSelectElement).value; state.filter[key] = v === '' ? undefined : Number(v); buildGrid() }
}
sel('culture', 'culture')
sel('dept', 'dept')
const baseInput = $('base') as HTMLInputElement
baseInput.value = state.base
baseInput.onchange = () => { state.base = baseInput.value.trim() || randomSeed(); buildGrid() }
$('dice').onclick = () => { state.base = randomSeed(); baseInput.value = state.base; buildGrid() }
$('alltalk').onclick = () => { state.allTalk = !state.allTalk; $('alltalk').classList.toggle('on', state.allTalk); for (const c of cards) c.anim.talk(state.allTalk) }

function buildGrid() {
  for (const c of cards) c.anim.destroy()
  cards = []
  const grid = $('grid')
  grid.innerHTML = ''
  const list = poolFor(state.filter)
  if (!list.length) grid.innerHTML = '<div class="muted" style="padding:20px">圖庫裡沒有符合條件的角色。</div>'
  list.forEach((art, i) => {
    const who = characterFor(`${state.base}-${i + 1}`, art)
    const issues = ISSUES[art.stem] ?? []
    const card = el('div', { class: 'card panel', title: `${who.name} · ${who.role} · ${art.stem}` })
    card.innerHTML = renderBitmapPortrait(who, art, { title: who.name }) + `<div class="meta"><span class="name">${who.name}</span><div class="tags">${tags(who)}</div><div class="role">${who.role}${who.culture ? ` · ${who.culture}` : ''}</div><div class="chk ${issues.length ? 'bad' : 'ok'}">${art.id} · ${issues.length ? '⚠ ' + issues.length + ' 項待查' : '✓ 檢查通過'}</div></div>`
    const anim = animatePortrait(card)
    if (state.allTalk) anim.talk(true)
    card.onmouseenter = () => !state.allTalk && anim.talk(true)
    card.onmouseleave = () => !state.allTalk && anim.talk(false)
    card.onclick = () => { state.sel = art.stem; renderEditor(); markSel(); window.innerWidth <= 860 && $('editor').scrollIntoView({ behavior: 'smooth' }) }
    grid.append(card)
    cards.push({ art, who, el: card, anim })
  })
  if (!cards.some((c) => c.art.stem === state.sel) && cards.length) state.sel = cards[0].art.stem
  markSel()
  renderEditor()
}
function markSel() { for (const c of cards) c.el.classList.toggle('sel', c.art.stem === state.sel) }

function renderEditor() {
  bigAnim?.destroy()
  dlgAnim?.destroy()
  window.clearTimeout(typeTimer)
  const ed = $('editor')
  const card = cards.find((c) => c.art.stem === state.sel)
  if (!card) { ed.innerHTML = ''; return }
  const { art, who } = card
  const issues = ISSUES[art.stem] ?? []
  ed.innerHTML = `
    <h2>角色</h2>
    <div class="big">
      <div class="pic">${renderBitmapPortrait(who, art, { title: who.name })}</div>
      <div class="side">
        <div class="who"><span class="name">${who.name}</span></div>
        <div class="tags">${tags(who)}</div>
        <div class="muted">${who.role}${who.culture ? ` · ${who.culture}背景` : ''}</div>
        <div class="muted mono" style="font-size:12px">圖 ${art.stem} · 種子 ${who.seed}</div>
        <div class="row"><button id="talk">說話</button><button id="blink">眨眼</button></div>
      </div>
    </div>
    <div class="dialog" id="dlg">
      <div class="face">${renderBitmapPortrait(who, art)}</div>
      <div class="txt"><div class="hdr">事件通訊 · 示範</div><div class="nm">${who.name} <span class="tag dept" style="--d:${who.deptColor}">${who.dept}</span> <span class="muted" style="font-weight:400">${who.role}</span></div><div class="line" id="dlgline"></div>
      <div style="margin-top:6px"><button id="play">▶ 播放對話</button></div></div>
    </div>
    <div><div class="muted" style="font-size:12px;margin-bottom:4px">狀態特效（layer-fx）</div><div class="row fx" id="fx"></div></div>
    <div><div class="muted" style="font-size:12px;margin-bottom:4px">影格（基本、閉眼、說話 1～3）</div><div class="frames" id="frames"></div></div>
    <div class="report ${issues.length ? 'bad' : 'ok'}">${issues.length ? '<b>需要注意</b><ul>' + issues.map((i) => `<li>${i}</li>`).join('') + '</ul>' : '自動檢查通過：閉眼和說話圖只改到眼睛和嘴巴。'}<div class="muted" style="font-size:11px;margin-top:4px">${art.sex === 'r' ? '機器人保留原圖構圖，只縮小尺寸。' : `原圖頭部大小約為模板的 ${(1 / art.scale).toFixed(2)} 倍，已縮放對齊。`}</div></div>
    <details class="json"><summary>CharacterProfile JSON <button id="copyjson">複製</button></summary><pre id="json"></pre></details>`
  const pic = ed.querySelector('.pic')!
  const face = ed.querySelector('.dialog .face')!
  bigAnim = animatePortrait(pic)
  dlgAnim = animatePortrait(face)
  $('talk').onclick = () => { bigAnim!.talk(!bigAnim!.talking); $('talk').classList.toggle('on', bigAnim!.talking) }
  $('blink').onclick = () => {
    const eyes = pic.querySelector('.op-eyes')!
    const [o, c] = Array.from(eyes.children)
    o.setAttribute('display', 'none'); c.removeAttribute('display')
    setTimeout(() => { c.setAttribute('display', 'none'); o.removeAttribute('display') }, 400)
  }
  $('play').onclick = () => playLine(who)
  const fxBox = $('fx')
  for (const [key, label] of FX) {
    const b = el('button', {}, label)
    b.classList.toggle('on', !!state.fx[key])
    b.onclick = () => { state.fx[key] = !state.fx[key]; b.classList.toggle('on', state.fx[key]); for (const r of [pic, face]) setPortraitFx(r, key, state.fx[key]) }
    fxBox.append(b)
  }
  for (const r of [pic, face]) for (const [key] of FX) setPortraitFx(r, key, !!state.fx[key])
  // frame strip: force each frame on a static copy
  const frames = $('frames')
  for (const f of ['base', 'blink', 'talk1', 'talk2', 'talk3']) {
    const box = el('div', { class: 'fr' }, renderBitmapPortrait(who, art) + `<div class="muted">${f}</div>`)
    const svg = box.querySelector('svg')!
    if (f === 'blink') { svg.querySelector('[data-f="open"]')!.setAttribute('display', 'none'); svg.querySelector('[data-f="closed"]')!.removeAttribute('display') }
    if (f.startsWith('talk')) { svg.querySelector('.op-mouth [data-f="0"]')!.setAttribute('display', 'none'); svg.querySelector(`.op-mouth [data-f="${f.slice(4)}"]`)!.removeAttribute('display') }
    frames.append(box)
  }
  const json = JSON.stringify(who, null, 2)
  $('json').textContent = json
  $('copyjson').onclick = (e) => { e.preventDefault(); navigator.clipboard?.writeText(json).catch(() => {}) }
  playLine(who)
}

function playLine(who: BitmapCharacter) {
  window.clearTimeout(typeTimer)
  const lines = who.kind === 'robot' ? ROBOT_LINES : HUMAN_LINES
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

renderKinds()
buildGrid()
