/** Stand-alone random character page built from part layers (portrait-parts.html). */
import '../portrait/demo.css'
import './demo.css'
import { animatePortrait, PortraitAnimator, setPortraitFx } from '../portrait/animate'
import { CULTURES, DEPARTMENTS, FX } from '../portrait/index'
import { EMOTES } from '../portrait/robot'
import { HAIR_COLORS, LookLocks, partOptions, PartsCharacter, partsCharacter, PartsLook, renderPartsPortrait, ROBOT_GLOWS, ROBOT_PAINTS, Sex, SKIN_TONES } from './index'

const COUNT = 24
const LABEL: Record<string, string> = {
  bob: '鮑伯頭', ponytail: '馬尾', pixie: '精靈短髮', bun: '包頭', crop: '平頭短髮', sidepart: '旁分', undercut: '削邊', shaggy: '蓬亂中長髮',
  soft: '柔和', sharp: '銳利', calm: '沉穩', stern: '嚴肅', cmd: '指揮制服', eng: '工程服', glasses: '眼鏡', headset: '通訊耳機', '': '—',
  long: '黑長直', braid: '側編辮', wavy: '中長捲髮', short: '極短削邊', slick: '油頭後梳', tied: '長髮低馬尾', buzz: '寸頭', curly: '短捲髮',
  round: '圓眼', hooded: '慵懶', med: '醫療外套', geo: '野外夾克', log: '飛行夾克', goggles: '護目鏡', hud: 'HUD 單眼鏡',
  boxy: '方盒裝甲', trapezoid: '梯形工業', hex: '六角', cab: '寬扁駕駛艙', dome: '圓頂頭盔', pod: '蛋形', heavy: '重裝甲', worker: '工作骨架', sleek: '流線外殼',
  headlamp: '頭燈', antenna: '通訊天線', toolarm: '肩載工具臂', beacon: '警示燈',
  square: '方下巴', lean: '瘦削', angular: '瘦尖臉', broad: '寬肩', scar: '疤痕', freckles: '雀斑', stubble: '鬍渣', beard: '絡腮鬍',
}
const HUMAN_LINES = [
  '指揮官，北脊前哨的濾水器又堵了，再撐兩天沒問題，但我需要一批新的濾芯。',
  '風暴邊緣離我們只剩四十公里，建議把登陸艇先收進機庫。',
  '偵察隊回報：東邊峽谷底下可能有熔岩管，溫度穩定，很適合蓋基地。',
  '醫療艙報告，三號冷凍艙的甦醒程序順利完成，他問我們到了沒。',
  '通訊窗口還有十二分鐘，要上傳的補給清單我已經排好優先順序了。',
]
const ROBOT_LINES = [
  '報告：二號輸送帶已修復，產能回到百分之九十七。',
  '偵測到地表震動，規模輕微，建議暫停鑽探十五分鐘。',
  '貨艙盤點完成。聚合物庫存低於警戒線，已列入補給請求。',
  '電池剩餘百分之十二，請求返回充電座。我會想念大家的。',
]

interface Card { who: PartsCharacter; el: HTMLElement; anim: PortraitAnimator }
const state = {
  sex: undefined as Sex | undefined, culture: undefined as number | undefined, dept: undefined as number | undefined,
  base: randomSeed(), allTalk: false, sel: 0, fx: {} as Record<string, boolean>,
  /** Parts the user pinned: kept when the page re-rolls. */
  locks: {} as Partial<PartsLook>,
  /** Per-card edits made in the side panel. */
  edits: {} as Record<number, Partial<PartsLook>>,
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
const $ = (id: string) => document.getElementById(id)!
function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v)
  if (html) e.innerHTML = html
  return e
}
const tags = (w: PartsCharacter) => `<span class="tag">${w.sexLabel}</span><span class="tag dept" style="--d:${w.deptColor}">${w.dept}</span>`

function makeCharacter(i: number): PartsCharacter {
  const locks: LookLocks = { ...state.locks, ...state.edits[i] }
  if (state.sex) locks.sex = state.sex
  if (state.culture !== undefined) locks.culture = state.culture
  if (state.dept !== undefined) locks.dept = state.dept
  return partsCharacter(`${state.base}-${i + 1}`, locks)
}

const app = $('app')
app.innerHTML = `
<header><h1>ORBITAL DAWN · 隨機人物（部件分層）</h1><span class="muted">每張臉由 Gemini 畫的母版和部件圖層疊出來：人類可換臉型、體型、髮型、髮色、眼型、皺紋、疤痕雀斑、鬍子、膚色、制服、配件；機器人可換頭殼、機身、塗裝、螢幕光色、表情、配件</span></header>
<div class="toolbar panel">
  <div class="seg" id="sex"></div>
  <label>文化 <select id="culture"><option value="">隨機</option>${CULTURES.map((c, i) => `<option value="${i}">${c.name}</option>`).join('')}</select></label>
  <label>部門 <select id="dept"><option value="">隨機</option>${DEPARTMENTS.map((d, i) => `<option value="${i}">${d.name}</option>`).join('')}</select></label>
  <label>種子 <input class="seed" id="base" spellcheck="false"></label>
  <button id="dice" class="primary" title="重新隨機一批">🎲 重新產生</button>
  <span class="sp"></span>
  <button id="alltalk">全部說話</button>
</div>
<main>
  <div class="grid" id="grid"></div>
  <aside class="editor panel" id="editor"></aside>
</main>`

const sexBox = $('sex')
for (const [k, label] of [['', '隨機'], ['f', '女性'], ['m', '男性'], ['r', '機器人']] as [string, string][]) {
  const b = el('button', { 'data-k': k }, label)
  b.onclick = () => { state.sex = (k || undefined) as Sex | undefined; state.edits = {}; renderSex(); buildGrid() }
  sexBox.append(b)
}
function renderSex() { for (const b of Array.from(sexBox.children)) b.classList.toggle('on', (b.getAttribute('data-k') || undefined) === state.sex) }
const sel = (id: string, key: 'culture' | 'dept') => {
  ;($(id) as HTMLSelectElement).onchange = (e) => { const v = (e.target as HTMLSelectElement).value; state[key] = v === '' ? undefined : Number(v); state.edits = {}; buildGrid() }
}
sel('culture', 'culture')
sel('dept', 'dept')
const baseInput = $('base') as HTMLInputElement
baseInput.value = state.base
baseInput.onchange = () => { state.base = baseInput.value.trim() || randomSeed(); state.edits = {}; buildGrid() }
$('dice').onclick = () => { state.base = randomSeed(); baseInput.value = state.base; state.edits = {}; buildGrid() }
$('alltalk').onclick = () => { state.allTalk = !state.allTalk; $('alltalk').classList.toggle('on', state.allTalk); for (const c of cards) c.anim.talk(state.allTalk) }

function cardHtml(who: PartsCharacter): string {
  return renderPartsPortrait(who, { title: who.name }) + `<div class="meta"><span class="name">${who.name}</span><div class="tags">${tags(who)}</div><div class="role">${who.role}${who.culture ? ` · ${who.culture}` : ''}</div></div>`
}

function buildGrid() {
  for (const c of cards) c.anim.destroy()
  cards = []
  const grid = $('grid')
  grid.innerHTML = ''
  for (let i = 0; i < COUNT; i++) {
    const who = makeCharacter(i)
    const card = el('div', { class: 'card panel', title: `${who.name} · ${who.role}` }, cardHtml(who))
    const c: Card = { who, el: card, anim: animatePortrait(card) }
    if (state.allTalk) c.anim.talk(true)
    card.onmouseenter = () => !state.allTalk && c.anim.talk(true)
    card.onmouseleave = () => !state.allTalk && c.anim.talk(false)
    card.onclick = () => { state.sel = i; renderEditor(); markSel(); window.innerWidth <= 860 && $('editor').scrollIntoView({ behavior: 'smooth' }) }
    grid.append(card)
    cards.push(c)
  }
  state.sel = Math.min(state.sel, cards.length - 1)
  markSel()
  renderEditor()
}
function markSel() { cards.forEach((c, i) => c.el.classList.toggle('sel', i === state.sel)) }

/** Re-render one card after an edit. */
function refreshCard(i: number) {
  const c = cards[i]
  c.anim.destroy()
  c.who = makeCharacter(i)
  c.el.innerHTML = cardHtml(c.who)
  c.anim = animatePortrait(c.el)
  if (state.allTalk) c.anim.talk(true)
}

type Row = { key: keyof PartsLook; label: string; list: (string | number | boolean)[]; show: (v: string | number | boolean) => string }

function rows(look: PartsLook): Row[] {
  const o = partOptions(look.sex)
  const name = (none: string) => (v: string | number | boolean) => (v === '' ? none : LABEL[v as string] ?? String(v))
  if (look.sex === 'r') {
    return [
      { key: 'shell', label: '頭殼', list: ['', ...o.shell], show: name('標準') },
      { key: 'chassis', label: '機身', list: ['', ...o.chassis], show: name('標準骨架') },
      { key: 'paint', label: '塗裝', list: ROBOT_PAINTS.map((_, i) => i), show: (v) => `<i class="sw" style="background:${ROBOT_PAINTS[v as number].c || '#9aa0a6'}"></i>${ROBOT_PAINTS[v as number].name}` },
      { key: 'glow', label: '螢幕光色', list: ROBOT_GLOWS.map((_, i) => i), show: (v) => `<i class="sw" style="background:${ROBOT_GLOWS[v as number].c}"></i>${ROBOT_GLOWS[v as number].name}` },
      { key: 'emote', label: '表情', list: EMOTES.map((_, i) => i), show: (v) => { const e = EMOTES[v as number]; return `${e.b[0]}${e.e[0]}${e.m[0]}${e.e[1]}${e.b[1]}` } },
      { key: 'acc', label: '配件', list: ['', ...o.acc], show: name('無') },
    ]
  }
  return [
    { key: 'shape', label: '臉型', list: ['', ...o.shape], show: (v) => (v === '' ? '標準' : v === 'round' ? '圓臉' : LABEL[v as string] ?? String(v)) },
    ...(o.build.length ? [{ key: 'build' as const, label: '體型', list: ['', ...o.build], show: (v: string | number | boolean) => (v === '' ? '修長' : LABEL[v as string] ?? String(v)) }] : []),
    { key: 'hair', label: '髮型', list: look.sex === 'm' ? [...o.hair, ''] : o.hair, show: (v) => (v === '' ? '光頭' : LABEL[v as string] ?? String(v)) },
    { key: 'hairColor', label: '髮色', list: HAIR_COLORS.map((_, i) => i), show: (v) => `<i class="sw" style="background:linear-gradient(90deg,${HAIR_COLORS[v as number].lo},${HAIR_COLORS[v as number].hi})"></i>${HAIR_COLORS[v as number].name}` },
    { key: 'eyes', label: '眼型', list: ['', ...o.eyes], show: (v) => (v === '' ? '標準' : LABEL[v as string] ?? String(v)) },
    { key: 'skin', label: '膚色', list: SKIN_TONES.map((_, i) => i), show: (v) => { const k = SKIN_TONES[v as number].k; return `<i class="sw" style="background:rgb(${Math.round(244 * k[0])},${Math.round(214 * k[1])},${Math.round(190 * k[2])})"></i>${SKIN_TONES[v as number].name}` } },
    { key: 'lines', label: '皺紋', list: [false, true], show: (v) => (v ? '有（年長）' : '無') },
    { key: 'mark', label: '臉部', list: ['', ...o.marks], show: (v) => (v === '' ? '無' : LABEL[v as string] ?? String(v)) },
    ...(o.beard.length ? [{ key: 'beard' as const, label: '鬍子', list: ['', ...o.beard], show: (v: string | number | boolean) => (v === '' ? '無' : LABEL[v as string] ?? String(v)) }] : []),
    { key: 'outfit', label: '服裝', list: ['', ...o.outfit], show: (v) => (v === '' ? '基本內襯服' : LABEL[v as string] ?? String(v)) },
    { key: 'acc', label: '配件', list: ['', ...o.acc], show: (v) => (v === '' ? '無' : LABEL[v as string] ?? String(v)) },
  ]
}

function renderEditor() {
  bigAnim?.destroy()
  dlgAnim?.destroy()
  window.clearTimeout(typeTimer)
  const ed = $('editor')
  const card = cards[state.sel]
  if (!card) { ed.innerHTML = ''; return }
  const who = card.who
  const L = who.look
  ed.innerHTML = `
    <h2>角色</h2>
    <div class="big">
      <div class="pic">${renderPartsPortrait(who, { title: who.name })}</div>
      <div class="side">
        <div class="who"><span class="name">${who.name}</span></div>
        <div class="tags">${tags(who)}</div>
        <div class="muted">${who.role}${who.culture ? ` · ${who.culture}背景` : ''}</div>
        <div class="muted mono" style="font-size:12px">種子 ${who.seed}</div>
        <div class="row"><button id="talk">說話</button><button id="blink">眨眼</button><button id="reroll" title="只換這一張臉（鎖住的部件不變）">🎲 換臉</button></div>
      </div>
    </div>
    <div><div class="muted" style="font-size:12px;margin-bottom:4px">部件（🔒 鎖住後，重新產生時所有角色都沿用）</div><div class="parts" id="parts"></div></div>
    <div class="dialog" id="dlg">
      <div class="face">${renderPartsPortrait(who)}</div>
      <div class="txt"><div class="hdr">事件通訊 · 示範</div><div class="nm">${who.name} <span class="tag dept" style="--d:${who.deptColor}">${who.dept}</span> <span class="muted" style="font-weight:400">${who.role}</span></div><div class="line" id="dlgline"></div>
      <div style="margin-top:6px"><button id="play">▶ 播放對話</button></div></div>
    </div>
    <div><div class="muted" style="font-size:12px;margin-bottom:4px">狀態特效（layer-fx）</div><div class="row fx" id="fx"></div></div>
    <div><div class="muted" style="font-size:12px;margin-bottom:4px">圖層拆解</div><div class="frames" id="layers"></div></div>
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
  $('reroll').onclick = () => {
    // new face for this card only; pinned parts stay
    const i = state.sel
    const salt = randomSeed()
    const fresh = partsCharacter(`${state.base}-${i + 1}-${salt}`, { ...state.locks, sex: state.sex, culture: state.culture, dept: state.dept })
    state.edits[i] = { ...fresh.look }
    refreshCard(i)
    renderEditor()
  }
  $('play').onclick = () => playLine(who)

  const parts = $('parts')
  for (const r of rows(L)) {
    const idx = Math.max(0, r.list.indexOf(L[r.key] as never))
    const step = (d: number) => {
      const v = r.list[(idx + d + r.list.length) % r.list.length]
      state.edits[state.sel] = { ...L, ...state.edits[state.sel], [r.key]: v, sex: L.sex }
      if (state.locks[r.key] !== undefined) (state.locks as Record<string, unknown>)[r.key] = v
      refreshCard(state.sel)
      renderEditor()
    }
    const prev = el('button', { title: '上一個' }, '‹')
    const next = el('button', { title: '下一個' }, '›')
    const lock = el('button', { class: 'lock', title: '鎖住' }, '🔒')
    lock.classList.toggle('on', state.locks[r.key] !== undefined)
    prev.onclick = () => step(-1)
    next.onclick = () => step(1)
    lock.onclick = () => {
      if (state.locks[r.key] !== undefined) delete state.locks[r.key]
      else (state.locks as Record<string, unknown>)[r.key] = L[r.key]
      lock.classList.toggle('on', state.locks[r.key] !== undefined)
    }
    parts.append(el('span', { class: 'lab' }, r.label), prev, el('span', { class: 'val' }, r.show(L[r.key])), next, lock)
  }

  const fxBox = $('fx')
  for (const [key, label] of FX) {
    const b = el('button', {}, label)
    b.classList.toggle('on', !!state.fx[key])
    b.onclick = () => { state.fx[key] = !state.fx[key]; b.classList.toggle('on', state.fx[key]); for (const r of [pic, face]) setPortraitFx(r, key, state.fx[key]) }
    fxBox.append(b)
  }
  for (const r of [pic, face]) for (const [key] of FX) setPortraitFx(r, key, !!state.fx[key])

  // layer breakdown: master alone, then each layer added in order
  const steps: [string, Partial<PartsLook>][] = L.sex === 'r' ? [
    ['母版', { shell: '', chassis: '', acc: '', paint: 0 }],
    ['+機身', { shell: '', acc: '', paint: 0 }],
    ['+頭殼', { acc: '', paint: 0 }],
    ['+塗裝', { acc: '' }],
    ['完成', {}],
  ] : [
    ['母版', { shape: '', build: '', hair: '', eyes: '', lines: false, mark: '', beard: '', outfit: '', acc: '', skin: 0 }],
    ['+膚色臉部', { hair: '', outfit: '', acc: '' }],
    ['+服裝', { hair: '', acc: '' }],
    ['+頭髮', { acc: '' }],
    ['完成', {}],
  ]
  const layersBox = $('layers')
  for (const [name, over] of steps) {
    layersBox.append(el('div', { class: 'fr' }, renderPartsPortrait({ ...who, look: { ...L, ...over } }) + `<div class="muted">${name}</div>`))
  }
  const json = JSON.stringify({ ...who, spec: undefined }, null, 2)
  $('json').textContent = json
  $('copyjson').onclick = (e) => { e.preventDefault(); navigator.clipboard?.writeText(json).catch(() => {}) }
  playLine(who)
}

function playLine(who: PartsCharacter) {
  window.clearTimeout(typeTimer)
  const pool = who.look.sex === 'r' ? ROBOT_LINES : HUMAN_LINES
  const text = pool[Math.floor(Math.random() * pool.length)]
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

renderSex()
buildGrid()
