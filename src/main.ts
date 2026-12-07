import './ui/styles.css'
import { Game } from './sim/game'
import * as net from './sim/network'
import { SceneView } from './render/scene'
import { Hud, SPEEDS, type Controller } from './ui/hud'
import { MISSION_PROFILES } from './data/registry'
import type { GameState } from './sim/state'
import type { Quality } from './render/scene'

const SAVE_KEY = 'orbital-pioneers-save-v1'

/** localStorage can be missing or throw (sandboxed frames, private mode). */
const store = {
  get(k: string): string | null {
    try { return localStorage.getItem(k) } catch { return null }
  },
  set(k: string, v: string): boolean {
    try { localStorage.setItem(k, v); return true } catch { return false }
  },
}

// ── Graphics quality ────────────────────────────────────────────────────────

const QUALITY_KEY = 'orbital-dawn-quality'
type QualityPref = 'auto' | Quality
/** Phones and small touch tablets get the battery-friendly mode by default. */
function autoQuality(): Quality {
  const touch = matchMedia('(pointer: coarse)').matches
  const small = Math.min(screen.width, screen.height) < 900
  return touch && small ? 'low' : 'high'
}
function qualityPref(): QualityPref {
  const v = store.get(QUALITY_KEY)
  return v === 'high' || v === 'low' ? v : 'auto'
}
function effectiveQuality(): Quality {
  const p = qualityPref()
  return p === 'auto' ? autoQuality() : p
}
function applyQuality(): void {
  const q = effectiveQuality()
  document.body.classList.toggle('lowfx', q === 'low')
  view?.setQuality(q)
}

const canvas = document.getElementById('view') as HTMLCanvasElement
const hudRoot = document.getElementById('hud')!
const modalRoot = document.getElementById('modal-root')!

let game: Game | null = null
let view: SceneView | null = null
let hud: Hud | null = null
let raf = 0

const ctl: Controller = {
  speedIndex: 3,
  autoSlow: true,
  setSpeed(i: number) {
    this.speedIndex = Math.max(0, Math.min(SPEEDS.length - 1, i))
    hud?.render()
  },
  save() {
    if (!game) return
    if (store.set(SAVE_KEY, game.serialize())) hud?.toast('已存檔到這個瀏覽器。', 'good')
    else hud?.toast('這個環境不允許存檔。', 'bad')
  },
  openMenu() {
    showMainMenu({ inGame: true })
  },
  openHelp() {
    showHelp()
  },
}

// ── Menu music ──────────────────────────────────────────────────────────────

const MUSIC_KEY = 'orbital-dawn-music-volume'
/** "Under a New Sun": loops behind the main menu, fades out when a mission starts. */
const music = (() => {
  const el = new Audio('./music/under-a-new-sun.mp3')
  el.loop = true
  el.preload = 'auto'
  let fade = 0
  const vol = () => {
    const v = Number(store.get(MUSIC_KEY) ?? '0.6')
    return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0.6
  }
  const ramp = (to: number, ms: number, done?: () => void) => {
    cancelAnimationFrame(fade)
    const from = el.volume, t0 = performance.now()
    const step = () => {
      const k = Math.min(1, (performance.now() - t0) / ms)
      el.volume = from + (to - from) * k
      if (k < 1) fade = requestAnimationFrame(step)
      else done?.()
    }
    step()
  }
  return {
    get volume() { return vol() },
    setVolume(v: number) {
      store.set(MUSIC_KEY, String(v))
      cancelAnimationFrame(fade)
      el.volume = v
      if (v > 0 && el.paused) void el.play().catch(() => {})
    },
    /** Start (or resume) with a short fade-in. Browsers only allow this after a click or key press. */
    play() {
      if (vol() <= 0) return
      if (el.paused) { el.volume = 0; void el.play().catch(() => {}) }
      ramp(vol(), 1500)
    },
    fadeOut() {
      if (el.paused) return
      ramp(0, 1800, () => el.pause())
    },
    get playing() { return !el.paused },
  }
})()

// ── Main menu ───────────────────────────────────────────────────────────────

/** Stars for the title backdrop, made once. */
let starField = ''
function titleStars(): string {
  if (starField) return starField
  let out = ''
  for (let i = 0; i < 140; i++) {
    const x = Math.random() * 100, y = Math.random() * 70, r = Math.random() < 0.08 ? 2 : 1
    out += `<i style="left:${x.toFixed(2)}%;top:${y.toFixed(2)}%;width:${r}px;height:${r}px;animation-delay:${(Math.random() * 6).toFixed(2)}s;opacity:${(0.3 + Math.random() * 0.7).toFixed(2)}"></i>`
  }
  starField = out
  return out
}

/**
 * The classic title screen the game opens on: a "press any key" splash
 * (browsers only play music after a gesture), then the menu. In a game it
 * doubles as the pause menu.
 */
function showMainMenu(o: { splash?: boolean; inGame?: boolean; prevSpeed?: number } = {}): void {
  const inGame = o.inGame && !!game
  const prevSpeed = o.prevSpeed ?? ctl.speedIndex
  if (inGame) ctl.setSpeed(0)
  const saved = store.get(SAVE_KEY)
  const savedInfo = (() => {
    if (!saved) return ''
    try {
      const st = JSON.parse(saved) as GameState
      return `種子 ${st.seed} · 基地 ${st.bases.length} 座`
    } catch { return '' }
  })()
  const item = (id: string, label: string, sub = '', primary = false) =>
    `<button class="ts-item ${primary ? 'primary' : ''}" data-menu="${id}"><span>${label}</span>${sub ? `<small>${sub}</small>` : ''}</button>`
  modalRoot.innerHTML = `
    <div class="title-screen ${inGame ? 'over' : ''} ${o.splash ? 'splash' : ''}">
      <div class="ts-sky"><div class="ts-stars">${titleStars()}</div><div class="ts-sun"></div><div class="ts-planet"></div><div class="ts-ship"></div></div>
      <div class="ts-content">
        <div class="ts-logo"><h1>ORBITAL DAWN</h1><div class="ts-sub">殖民方舟 · 硬科幻殖民策略</div></div>
        <div class="ts-press">點一下或按任意鍵開始</div>
        <nav class="ts-menu">
          ${inGame ? item('resume', '返回遊戲', '', true) : ''}
          ${!inGame && saved ? item('continue', '繼續任務', savedInfo, true) : ''}
          ${item('new', '新任務', '選擇方舟配置與星球', !inGame && !saved)}
          ${inGame ? item('save', '存檔') : ''}
          ${inGame && saved ? item('load', '讀取存檔', savedInfo) : ''}
          ${item('settings', '設定')}
          ${item('help', '說明')}
          ${item('credits', '關於')}
        </nav>
        <div class="ts-panel" hidden></div>
      </div>
      <div class="ts-foot"><span>v1 · 阿登 b</span><button class="ts-music" title="背景音樂">${music.volume > 0 ? '♪ 音樂開' : '♪ 音樂關'}</button></div>
    </div>`
  const root = modalRoot.querySelector<HTMLElement>('.title-screen')!
  const panel = root.querySelector<HTMLElement>('.ts-panel')!
  const musicBtn = root.querySelector<HTMLButtonElement>('.ts-music')!
  const syncMusicBtn = () => { musicBtn.textContent = music.volume > 0 ? '♪ 音樂開' : '♪ 音樂關' }
  musicBtn.onclick = e => {
    e.stopPropagation()
    if (music.volume > 0) { music.setVolume(0); music.fadeOut() } else { music.setVolume(0.6); music.play() }
    syncMusicBtn()
  }
  // First load: wait for a click or key, which also unlocks audio.
  if (o.splash) {
    const go = () => {
      window.removeEventListener('keydown', go)
      root.removeEventListener('pointerdown', go)
      root.classList.remove('splash')
      music.play()
    }
    window.addEventListener('keydown', go)
    root.addEventListener('pointerdown', go)
  } else if (!inGame) music.play()
  if (inGame) music.play()

  const showPanel = (html: string) => {
    panel.innerHTML = `${html}<div class="ts-back"><button data-menu="back">返回</button></div>`
    panel.hidden = false
    root.querySelector<HTMLElement>('.ts-menu')!.hidden = true
  }
  root.addEventListener('click', e => {
    const id = (e.target as HTMLElement).closest<HTMLElement>('[data-menu]')?.dataset.menu
    if (!id) return
    if (id === 'back') {
      panel.hidden = true
      root.querySelector<HTMLElement>('.ts-menu')!.hidden = false
    } else if (id === 'resume') {
      modalRoot.innerHTML = ''
      music.fadeOut()
      ctl.setSpeed(prevSpeed)
    } else if (id === 'new') {
      showStart(inGame, prevSpeed)
    } else if (id === 'save') {
      ctl.save()
    } else if (id === 'continue' || id === 'load') {
      try {
        const state = JSON.parse(saved!) as GameState
        modalRoot.innerHTML = ''
        music.fadeOut()
        void startGame(new Game({ load: state }))
      } catch {
        alertBox('存檔損毀，無法讀取。')
      }
    } else if (id === 'help') {
      showHelp(true)
    } else if (id === 'settings') {
      showPanel(`<h2>設定</h2>
        <label class="ts-row"><span>畫質</span><select id="ts-quality">
          <option value="auto">自動（${autoQuality() === 'low' ? '省電' : '高'}）</option>
          <option value="high">高</option>
          <option value="low">省電（低解析度、30 fps）</option>
        </select></label>
        <label class="ts-row"><span>背景音樂音量</span><input id="ts-vol" type="range" min="0" max="100" value="${Math.round(music.volume * 100)}"><b id="ts-volv">${Math.round(music.volume * 100)}%</b></label>`)
      const qs = panel.querySelector<HTMLSelectElement>('#ts-quality')!
      qs.value = qualityPref()
      qs.onchange = () => { store.set(QUALITY_KEY, qs.value); applyQuality() }
      const vs = panel.querySelector<HTMLInputElement>('#ts-vol')!
      vs.oninput = () => {
        const v = Number(vs.value) / 100
        music.setVolume(v)
        panel.querySelector('#ts-volv')!.textContent = `${vs.value}%`
        syncMusicBtn()
      }
    } else if (id === 'credits') {
      showPanel(`<h2>關於</h2>
        <p>一艘核分裂殖民方舟在數十年的航行後抵達阿登 b。你是方舟指揮官：測繪星球、選址登陸、建立彼此支援的哨站網路，讓殖民地在資源耗盡前自給自足。</p>
        <p class="muted">軌道力學、火箭方程式、輻射劑量與日照都依真實物理計算。</p>
        <p class="muted">主選單音樂：〈Under a New Sun〉</p>`)
    }
  })
}

// ── Title screen ────────────────────────────────────────────────────────────

function showStart(inGame = false, prevSpeed = ctl.speedIndex): void {
  if (inGame) ctl.setSpeed(0)
  const saved = store.get(SAVE_KEY)
  let profile = MISSION_PROFILES[0].id
  const randomSeed = () => Math.random().toString(36).slice(2, 8).toUpperCase()
  modalRoot.innerHTML = `
    <div class="modal-bg"><div class="modal panel">
      <h1>ORBITAL DAWN</h1>
      <p class="lead">方舟號在數十年的航行後抵達 <b>阿登 b</b> 的停泊軌道。這是一顆寒冷乾燥、大氣稀薄、沒有磁場保護的岩質行星。<br>
      船上的反應爐燃料、推進劑與休眠中的人類都有限。在資源耗盡前，讓殖民地在地表自給自足。</p>
      <h3>任務配置</h3>
      <div class="profiles">${MISSION_PROFILES.map((m, i) => `
        <div class="profile ${i === 0 ? 'sel' : ''}" data-profile="${m.id}">
          <b>${m.name}</b>
          <p>${m.description}</p>
          <div class="meta">休眠人類 ${m.stasis.toLocaleString()} · 胚胎 ${m.embryos.toLocaleString()}<br>
          機器人 ${m.robots} · 船員 ${m.crew}<br>
          金屬 ${m.stock.metals} t · 零件 ${m.stock.parts} t<br>
          反應爐燃料 ${m.reactorYears} 滿功率年</div>
        </div>`).join('')}</div>
      <div class="setup">
        <div>
          <h3>星球種子</h3>
          <div class="row"><input id="seed" type="text" value="${randomSeed()}" style="flex:1"><button id="reseed">隨機</button></div>
          <div class="hint">同一個種子會產生同一顆星球的地貌與大小。<br><span id="psize"></span></div>
        </div>
        <div>
          <h3>抵達軌道傾角 <span id="incv" class="num">55°</span></h3>
          <input id="inc" type="range" min="0" max="90" value="55">
          <div class="hint">捕獲時就決定了軌道傾角。之後改變傾角非常耗推進劑。傾角越高越能看到高緯度與極區冰層，但星下點經過赤道附近的次數越少。</div>
        </div>
      </div>
      <div class="foot">
        <button id="back">返回主選單</button>
        <label class="check"><input id="tut" type="checkbox" checked> 顯示新手引導</label>
        <label class="check q">畫質 <select id="quality">
          <option value="auto">自動（${autoQuality() === 'low' ? '省電' : '高'}）</option>
          <option value="high">高</option>
          <option value="low">省電</option>
        </select></label>
        <button id="help">說明</button>
        <button id="start" class="primary">開始任務</button>
      </div>
    </div></div>`
  const q = <T extends HTMLElement>(s: string) => modalRoot.querySelector(s) as T
  modalRoot.querySelectorAll<HTMLElement>('.profile').forEach(el => el.addEventListener('click', () => {
    modalRoot.querySelectorAll('.profile').forEach(p => p.classList.remove('sel'))
    el.classList.add('sel')
    profile = el.dataset.profile!
  }))
  const showSize = () => {
    const p = Game.previewPlanet(q<HTMLInputElement>('#seed').value.trim() || 'x')
    q('#psize').textContent = `這顆星球：半徑 ${p.radiusKm.toLocaleString()} km · 表面重力 ${(p.gravity / 9.81).toFixed(2)} g（越大越難離開地表）`
  }
  q<HTMLButtonElement>('#reseed').onclick = () => { q<HTMLInputElement>('#seed').value = randomSeed(); showSize() }
  q<HTMLInputElement>('#seed').oninput = showSize
  showSize()
  q<HTMLInputElement>('#inc').oninput = e => { q('#incv').textContent = `${(e.target as HTMLInputElement).value}°` }
  q<HTMLButtonElement>('#help').onclick = () => showHelp(true)
  const qs = q<HTMLSelectElement>('#quality')
  qs.value = qualityPref()
  qs.onchange = () => { store.set(QUALITY_KEY, qs.value); applyQuality() }
  q<HTMLButtonElement>('#start').onclick = () => {
    const seed = q<HTMLInputElement>('#seed').value.trim() || randomSeed()
    const inc = Number(q<HTMLInputElement>('#inc').value)
    const tut = q<HTMLInputElement>('#tut').checked
    modalRoot.innerHTML = ''
    music.fadeOut()
    const g = new Game({ seed, missionId: profile, arrivalIncDeg: inc })
    g.state.tutorial = { step: 0, enabled: tut }
    void startGame(g)
  }
  q<HTMLButtonElement>('#back').onclick = () => showMainMenu({ inGame, prevSpeed })
  void saved
}

function alertBox(text: string): void {
  hud?.toast(text, 'bad')
}

function showHelp(fromStart = false): void {
  const prev = modalRoot.innerHTML
  const wasSpeed = ctl.speedIndex
  if (!fromStart) ctl.setSpeed(0)
  const el = document.createElement('div')
  el.className = 'modal-bg'
  el.innerHTML = `<div class="modal panel help">
    <h1 style="font-size:22px">說明</h1>
    <h3>操作</h3>
    左鍵拖曳旋轉視角，滾輪縮放；點一下星球選取地區，雙擊拉近到那一格；點飛船或按「飛船」鏡頭可跟隨方舟號。<br>
    <kbd>空白鍵</kbd> 暫停／繼續 · <kbd>1</kbd>–<kbd>6</kbd> 時間倍率 · <kbd>M</kbd> 切換地圖模式 · <kbd>F</kbd> 切換鏡頭 · <kbd>Esc</kbd> 取消選取
    <h3>起手建議</h3>
    不確定怎麼開始？按上方「引導」會一步步帶你玩。<br>
    1. 先用 1 sol/秒讓飛船繞幾圈，把星球掃描出來（左側「軌道」可以降低高度提高解析度）。<br>
    2. 切到「登陸適性」地圖模式：金色編號是依飛船科技自動推薦的地點。好地點通常是冰多、中低緯度、平坦、有金屬礦。<br>
    3. 對候選地點投放探測器或派偵查隊，確認地基承載力與毒性——未確認的地面登陸風險高。<br>
    4. 建立前哨，接著運下建材、反應爐芯、機器人，蓋冰層開採機、大氣處理機、溫室。基地「概況」頁的「下一步建議」會告訴你目前最缺什麼。<br>
    5. 盡早蓋 Sabatier 燃料廠與登陸墊：地面加注回程燃料能讓登陸艇燃料消耗大減，盈餘還能隨返航的登陸艇送回方舟號。<br>
    基地預設自治，會自己蓋設施；缺東西時跳出請求，發生意外時跳出事件，讓你決定怎麼處理。<br>
    6. 用覆土屏蔽保護居民不受輻射；在軌道上建造通訊中繼、微波輸電衛星與反射鏡支援地面。<br>
    7. 勝利條件：地面人口 500 人，且食物、水、氧氣、電力連續一個地球年自給自足。
    <h3>硬科幻規則</h3>
    軌道週期依克卜勒定律計算；變軌 Δv 用 Hohmann 轉移與平面變更公式；所有推進劑消耗用火箭方程式。
    太陽能隨緯度、日夜與沙塵暴變化；輻射劑量以 mSv 累積；地球化以數十年到數百年的尺度緩慢進行。
    <div class="foot"><button class="primary" id="closehelp">關閉</button></div>
  </div>`
  document.body.appendChild(el)
  el.querySelector<HTMLButtonElement>('#closehelp')!.onclick = () => {
    el.remove()
    if (!fromStart) ctl.setSpeed(wasSpeed)
  }
  void prev
}

function showOutcome(): void {
  if (!game?.state.outcome) return
  const won = game.state.outcome === 'won'
  const el = document.createElement('div')
  el.className = 'modal-bg'
  el.innerHTML = `<div class="modal panel" style="width:min(560px,94vw)">
    <h1 style="font-size:24px;color:${won ? 'var(--good)' : 'var(--bad)'}">${won ? '殖民成功' : '任務失敗'}</h1>
    <p class="lead">${game.state.outcomeText}</p>
    <p class="hint">經過 ${Math.floor(game.sol)} 個 sol（地球 ${(game.state.t / 86400 / 365.25).toFixed(1)} 年）。</p>
    <div class="foot"><button id="cont">繼續觀看</button><button class="primary" id="again">新任務</button></div>
  </div>`
  document.body.appendChild(el)
  el.querySelector<HTMLButtonElement>('#cont')!.onclick = () => el.remove()
  el.querySelector<HTMLButtonElement>('#again')!.onclick = () => { el.remove(); showStart() }
}

// ── Game start & loop ──────────────────────────────────────────────────────

async function startGame(g: Game): Promise<void> {
  cancelAnimationFrame(raf)
  hudRoot.hidden = true
  const loading = document.createElement('div')
  loading.className = 'loading'
  loading.innerHTML = '<div class="num" style="letter-spacing:.2em;color:var(--accent)">ORBITAL DAWN</div><div id="lt" class="muted">準備中…</div><div class="bar"><i id="lb" style="width:0%"></i></div>'
  document.body.appendChild(loading)
  // Tear down the previous scene.
  view?.renderer.dispose()
  game = g
  view = new SceneView(canvas, g, effectiveQuality())
  applyQuality()
  await view.init((f, text) => {
    ;(loading.querySelector('#lb') as HTMLElement).style.width = `${f * 100}%`
    loading.querySelector('#lt')!.textContent = text
  })
  loading.remove()
  hud = new Hud(hudRoot, g, view, ctl)
  g.stopOnDecisions = true
  const v = view
  const h = hud
  v.onPick = (tile, kind) => {
    v.select(tile)
    if (tile && kind === 'dbl') v.setFocus({ kind: 'tile', ...tile })
    // On a phone the region panel is a drawer: open it when a region is tapped.
    if (tile && kind === 'click') h.showDrawer('right')
    h.render(true)
  }
  v.onPickShip = () => {
    v.setFocus({ kind: 'ship' })
    h.render(true)
  }
  // Handle for debugging and automated play-testing from the console.
  ;(window as unknown as { __op: unknown }).__op = { game: g, view: v, hud: h, ctl, net }
  let outcomeShown = !!g.state.outcome
  g.onEvent = (kind, data) => {
    if (kind === 'baseFounded' || kind === 'surveyed' || kind === 'launch') v.markOverlayDirty()
    if (kind === 'baseFounded') {
      const b = data as { col: number; row: number }
      v.select({ col: b.col, row: b.row })
    }
  }
  const resize = () => v.resize(window.innerWidth, window.innerHeight)
  window.onresize = resize
  resize()
  let last = performance.now()
  let uiTimer = 0
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame)
    // Battery mode draws at most ~30 frames a second.
    if (v.quality === 'low' && now - last < 30) return
    const dt = Math.min(0.1, (now - last) / 1000)
    last = now
    const rate = SPEEDS[ctl.speedIndex].secPerSec(g.solSeconds)
    if (rate > 0) g.advance(dt * rate)
    // An outpost event or supply request came up: show it now (the dialog pauses time).
    if (g.interrupted) {
      g.interrupted = false
      h.render(true)
    }
    v.update(dt)
    uiTimer += dt
    if (uiTimer > 0.25) {
      uiTimer = 0
      h.render()
    }
    if (g.state.outcome && !outcomeShown) {
      outcomeShown = true
      ctl.setSpeed(0)
      showOutcome()
    }
  }
  raf = requestAnimationFrame(frame)
  if (g.state.t === 0 && !g.state.tutorial?.enabled) showHelp()
}

window.addEventListener('keydown', e => {
  if (!game || !view || !hud) return
  // The menu (or another full-screen panel) is up: the game underneath ignores keys.
  if (document.querySelector('.title-screen, .modal-bg')) return
  if ((e.target as HTMLElement).tagName === 'INPUT' || (e.target as HTMLElement).tagName === 'SELECT') return
  // While a dialog is open time stays paused; only Esc (close) works.
  if (hud.dialogOpen && e.key !== 'Escape') return
  if (e.code === 'Space') {
    e.preventDefault()
    ctl.setSpeed(ctl.speedIndex === 0 ? 3 : 0)
  } else if (/^Digit[1-6]$/.test(e.code)) {
    ctl.setSpeed(Number(e.code.slice(5)))
  } else if (e.key === 'm' || e.key === 'M') {
    const modes = ['terrain', 'site', 'ice', 'metal', 'temperature', 'survey'] as const
    const i = modes.indexOf(view.currentMapMode)
    view.setMapMode(modes[(i + 1) % modes.length])
    hud.render(true)
  } else if (e.key === 'f' || e.key === 'F') {
    const k = view.currentFocus.kind
    if (k === 'planet') view.setFocus({ kind: 'ship' })
    else if (k === 'ship' && view.selected) view.setFocus({ kind: 'tile', ...view.selected })
    else view.setFocus({ kind: 'planet' })
    hud.render(true)
  } else if (e.key === 'Escape') {
    if (hud.closeDialog()) return
    view.select(null)
    hud.render(true)
  }
})

applyQuality()

// Installable app (PWA) when served over http(s); skipped for a file:// copy or an embedded frame.
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  let top = true
  try { top = window.top === window } catch { top = false }
  if (top && document.querySelector('link[rel="manifest"]')) {
    window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => {}) })
  }
}

showMainMenu({ splash: true })
