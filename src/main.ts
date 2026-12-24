import './ui/styles.css'
import './ui/fonts.css'
import './ui/dawn.css'
import './ui/starchart.css'
import { THEMES, parseTheme, setTheme, theme } from './ui/theme'
import { Game, type UnitReport } from './sim/game'
import * as net from './sim/network'
import { unlocked, type FeatureId } from './sim/unlock'
import { SceneView } from './render/scene'
import { Briefing } from './ui/briefing'
import { Hud, SPEEDS, type Controller } from './ui/hud'
import { DEFAULT_PLANET, MISSION_PROFILES, PLANETS, getPlanet, getTier } from './data/registry'
import { MODULES, MODULE_MAP } from './data/modules'
import { blueprintOf, blueprintStats, type Blueprint } from './sim/blueprint'
import { icon } from './ui/icons'
import { showDepart } from './ui/yard'
import { ARK2_MODULES, ARK2_STOCK, boardArk, type DepartChoice } from './sim/shipyard'
import { saga } from './sim/saga'
import { MusicDirector } from './audio/music'
import { SfxPlayer, clickSound, type SfxId } from './audio/sfx'
import { Ambience, type AmbientScene } from './audio/ambient'
import { stageFor } from './audio/stages'
import { SaveStore, localBackend, manualId, archiveId, MANUAL_SLOTS, type SaveMeta, type SlotKind } from './save/slots'
import type { Quality, MapMode } from './render/scene'
import { weatherAt } from './sim/weather'
import { stageShowing } from './render/eventStage'

/** Settings live in the same storage as saves (localStorage in the browser). */
const store = { get: (k: string) => localBackend.get(k), set: (k: string, v: string) => localBackend.set(k, v) }

/** The HUD's look, picked in 設定. */
const THEME_KEY = 'orbital-dawn-theme'
setTheme(parseTheme(store.get(THEME_KEY)))

const esc = (t: string) => t.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))

// ── Saves ───────────────────────────────────────────────────────────────────

/** Saves found from builds before slots are labelled by starting them once, off-screen. */
const saves = new SaveStore(localBackend, st => {
  const g = new Game({ load: st })
  return { planet: g.planet.name, sol: g.sol, population: g.groundPopulation() }
})
/** The manual slot the top bar's 存檔 button writes to (the last one the player picked). */
const LAST_SLOT_KEY = 'orbital-dawn-last-slot'
/** Autosave every this many sols ('0' = off). */
const AUTOSAVE_KEY = 'orbital-dawn-autosave'
/** Autosaves at most this often in real time, however fast the clock runs. */
const AUTOSAVE_MIN_MS = 90_000

function autosaveEvery(): number {
  const v = Number(store.get(AUTOSAVE_KEY) ?? '1')
  return Number.isFinite(v) && v >= 0 ? v : 1
}

function slotName(m: Pick<SaveMeta, 'id' | 'kind' | 'gen'>): string {
  if (m.kind === 'auto') return '自動存檔'
  if (m.kind === 'archive') return `第 ${m.gen} 代留下的殖民地`
  return `存檔 ${m.id.replace('slot', '')}`
}

function whenText(ms: number): string {
  if (!ms) return '舊版存檔'
  const d = new Date(ms)
  const pad = (n: number) => String(n).padStart(2, '0')
  const day = `${pad(d.getMonth() + 1)}/${pad(d.getDate())}`
  return `${d.getFullYear() === new Date().getFullYear() ? day : `${d.getFullYear()}/${day}`} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function metaLine(m: SaveMeta): string {
  return `${m.planet} · Sol ${m.sol} · 基地 ${m.bases} 座 · ${whenText(m.savedAt)}`
}

/** Write the running game to a slot. Returns false if storage refused it. */
function writeSave(g: Game, id: string, kind: SlotKind): boolean {
  const thumb = view?.snapshot() || undefined
  return saves.write(id, kind, g.state, g.serialize(), { planet: g.planet.name, sol: g.sol, population: g.groundPopulation(), thumb })
}

let lastAutoSol = 0
let lastAutoMs = 0
/** A milestone asked for an autosave; taken after the sim step that raised it, not inside it. */
let autoPending = false
/** Autosave now (forced: leaving the page, a milestone) or when the interval has passed. */
function autosave(force = false): void {
  const g = game
  if (!g || g.state.outcome) return
  const every = autosaveEvery()
  if (!every) return
  const now = performance.now()
  if (!force && (g.sol - lastAutoSol < every || now - lastAutoMs < AUTOSAVE_MIN_MS)) return
  lastAutoSol = g.sol
  lastAutoMs = now
  const thumb = view?.snapshot() || undefined
  saves.autosave(g.state, g.serialize(), { planet: g.planet.name, sol: g.sol, population: g.groundPopulation(), thumb })
}
// Closing the tab or switching away on a phone: keep the latest state.
window.addEventListener('pagehide', () => autosave(true))
document.addEventListener('visibilitychange', () => { if (document.hidden) autosave(true) })

/** Open a save. A broken one falls back to the newest readable save of the same game. */
function openSave(id: string): boolean {
  const r = saves.load(id, st => { new Game({ load: st }) })
  if (!r.ok) {
    alertBox(r.reason === 'newer' ? '這個存檔來自較新版本的遊戲，請更新後再讀取。' : '存檔損毀，也找不到可用的備份。')
    return false
  }
  modalRoot.innerHTML = ''
  music.fadeOut()
  void startGame(new Game({ load: r.state })).then(() => {
    if (r.fellBackFrom) hud?.toast(`「${slotName(r.fellBackFrom)}」已損毀，改為讀取「${slotName(r.meta)}」（Sol ${r.meta.sol}）。`, 'bad')
  })
  return true
}

/** A small confirm modal over everything (PR 9 dialog rules: 取消 backs out, verb+object confirms). */
function confirmBox(title: string, text: string, yes: string, onYes: () => void): void {
  const el = document.createElement('div')
  el.className = 'modal-bg'
  el.innerHTML = `<div class="modal panel sm">
    <h1 class="modal-title warn">${title}</h1>
    <p class="lead">${text}</p>
    <div class="foot"><button id="cno">取消</button><button class="primary" id="cyes">${yes}</button></div>
  </div>`
  document.body.appendChild(el)
  el.querySelector<HTMLButtonElement>('#cno')!.onclick = () => el.remove()
  el.querySelector<HTMLButtonElement>('#cyes')!.onclick = () => { el.remove(); onYes() }
}

// ── Graphics quality ────────────────────────────────────────────────────────

const QUALITY_KEY = 'orbital-dawn-quality'
/** 'off' keeps time running at full speed while crew reports show. */
const REPORT_SLOW_KEY = 'orbital-dawn-report-slow'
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
let hudRoot = document.getElementById('hud')!
const modalRoot = document.getElementById('modal-root')!

let game: Game | null = null
let view: SceneView | null = null
let hud: Hud | null = null
let raf = 0

const ctl: Controller = {
  speedIndex: 3,
  autoSlow: store.get(REPORT_SLOW_KEY) !== 'off',
  setSpeed(i: number) {
    this.speedIndex = Math.max(0, Math.min(SPEEDS.length - 1, i))
    hud?.render()
  },
  save() {
    if (!game) return
    const n = Math.min(MANUAL_SLOTS, Math.max(1, Number(store.get(LAST_SLOT_KEY)) || 1))
    if (writeSave(game, manualId(n), 'manual')) hud?.toast(`已存到存檔 ${n}。`, 'good')
    else hud?.toast('存檔失敗：儲存空間不足或這個環境不允許存檔。', 'bad')
  },
  openMenu() {
    showMainMenu({ inGame: true })
  },
  openHelp() {
    showHelp()
  },
  get musicOn() { return music.volume > 0 },
  toggleMusic() {
    if (music.volume > 0) { music.setVolume(0); hud?.toast('背景音樂已關閉。') }
    else { music.setVolume(0.6); hud?.toast(`背景音樂：${score.current?.name ?? ''}`) }
    hud?.render(true)
  },
  sound(id: SfxId) {
    sfx.play(id)
  },
  depart() {
    if (!game?.state.yard?.complete) return
    const g = game
    const was = this.speedIndex
    this.setSpeed(0)
    showDepart(g, c => newRound(g, c), () => this.setSpeed(was))
  },
}

/** Any planet type, at random (a new star, or a player who wants a surprise). */
function randomPlanetId(): string {
  const ids = Object.keys(PLANETS)
  return ids[Math.floor(Math.random() * ids.length)] ?? DEFAULT_PLANET
}

/** The second ark leaves: this game ends, and the next one starts around a new star with the people aboard. */
function newRound(old: Game, c: DepartChoice): void {
  boardArk(old, c)
  const sg = saga(old.state)
  const history = [...(sg.history ?? []), {
    planet: old.planet.name, seed: old.state.seed, sols: old.sol, population: old.groundPopulation(), colonies: old.state.bases.map(b => b.name),
  }]
  const y = old.state.yard!
  const bp: Blueprint = {
    modules: [...ARK2_MODULES],
    stock: { ...ARK2_STOCK },
    crew: c.crew, stasis: c.colonists, embryos: c.embryos, robots: c.robots,
    probes: 8, outpostKits: 3,
    items: { reactorCore: 4, electronics: 3 + Math.max(0, y.items.electronics ?? 0) },
    sats: [],
  }
  // Save the colony left behind, then cross to the next star.
  saves.write(archiveId(sg.gen ?? 1), 'archive', old.state, old.serialize(), { planet: old.planet.name, sol: old.sol, population: old.groundPopulation(), thumb: view?.snapshot() || undefined })
  const g = new Game({ seed: Math.random().toString(36).slice(2, 8).toUpperCase(), missionId: 'hibernation', arrivalIncDeg: 25 + Math.round(Math.random() * 40), blueprint: bp, planetId: randomPlanetId() })
  g.state.saga = { done: {}, gen: (sg.gen ?? 1) + 1, history }
  // A new world, named by the people who reach it.
  const stars = ['凱倫', '薩爾', '米拉', '托勒', '維加', '伊歐', '赫蘭', '索拉']
  const taken = new Set(history.map(h => h.planet))
  const pick = stars.map(n => `${n} ${'bcde'[Math.floor(Math.random() * 4)]}`).filter(n => !taken.has(n))
  g.state.planetName = pick[Math.floor(Math.random() * pick.length)] ?? `新世界 ${(sg.gen ?? 1) + 1}`
  const g2 = new Game({ load: g.state })
  g2.state.log = g2.state.log.map(e => ({ ...e, text: e.text.split(old.planet.name).join(g2.planet.name).split('阿登 b').join(g2.planet.name) }))
  g.state.tutorial = { step: 0, enabled: false }
  g.state.briefing = 0
  g2.log('info', `第 ${(sg.gen ?? 1) + 1} 代方舟抵達新的星系。${old.planet.name}的殖民地留在身後，仍在繼續發展。`)
  void startGame(g2)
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
      score.setVolume(v)
      // In a game the menu track only plays while the pause menu is open.
      if (v > 0 && el.paused && (!game || document.querySelector('.title-screen'))) void el.play().catch(() => {})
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

/** The in-game soundtrack: one loop per story stage, crossfaded on milestones (src/audio). */
const score = new MusicDirector('./music/', music.volume, e => console.warn('music:', e))
// Any tap or key may be the first gesture that lets audio start (and resumes it on iOS after an interruption).
for (const ev of ['pointerdown', 'keydown'] as const) window.addEventListener(ev, () => { score.unlock(); sfx.unlock() }, { capture: true })

// ── Sound effects ───────────────────────────────────────────────────────────

const SFX_KEY = 'orbital-dawn-sfx-volume'
const sfx = new SfxPlayer('./sfx/', (() => {
  const v = Number(store.get(SFX_KEY) ?? '0.7')
  return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0.7
})(), e => console.warn('sfx:', e))
/** Anything you can press makes a console tick; a disabled control answers with a low buzz. */
const PRESSABLE = 'button, [data-action], [role="button"], select, input[type="checkbox"], .tab'
window.addEventListener('click', e => {
  const el = (e.target as Element | null)?.closest?.(PRESSABLE)
  if (!el || (el as HTMLButtonElement).disabled) return
  // The speed buttons: pausing and un-pausing sound different from changing speed.
  if ((el as HTMLElement).dataset.action === 'speed') {
    const to = Number((el as HTMLElement).dataset.arg)
    sfx.play(to === 0 ? 'pause' : ctl.speedIndex === 0 ? 'resume' : 'click')
    return
  }
  const id = clickSound(el)
  if (id) sfx.play(id)
}, { capture: true })
// A click on a disabled button never arrives as a click: catch the press instead.
window.addEventListener('pointerdown', e => {
  const el = (e.target as Element | null)?.closest?.('button')
  if (el?.disabled && el.dataset.sfx !== 'none') sfx.play('deny')
}, { capture: true })

// A mouse passing over a control makes the faintest tick. The panels are redrawn under a still
// mouse all the time, so only a pointer that moved onto a different control counts.
let hoverAt = { x: -1, y: -1, key: '' }
window.addEventListener('pointerover', e => {
  if (e.pointerType !== 'mouse' || e.buttons) return
  const el = (e.target as Element | null)?.closest?.<HTMLElement>(PRESSABLE)
  const key = el ? `${el.dataset.action ?? ''}|${el.dataset.arg ?? ''}|${el.id}|${el.textContent}` : ''
  const still = e.clientX === hoverAt.x && e.clientY === hoverAt.y
  const same = key === hoverAt.key
  hoverAt = { x: e.clientX, y: e.clientY, key }
  if (!el || still || same || (el as HTMLButtonElement).disabled || el.dataset.sfx === 'none') return
  sfx.play('hover')
}, { capture: true })

const AMBIENT_KEY = 'orbital-dawn-ambient-volume'
/** Ambient beds (ark hull, wind, storm, outpost machinery), on the effects' audio context. */
const ambience = new Ambience(() => sfx.context, (() => {
  const v = Number(store.get(AMBIENT_KEY) ?? '0.7')
  return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0.7
})())

/** What the camera is looking at, for the ambient mix. The title screen (menu or pause) is quiet. */
function ambientScene(g: Game, v: SceneView): AmbientScene | null {
  if (document.querySelector('.title-screen')) return null
  const f = v.currentFocus
  const s: AmbientScene = { focus: 'planet', altKm: v.cameraAltKm, pressureKPa: g.state.climate.pressureKPa, storm: false, buildings: 0 }
  let at: { col: number; row: number } | undefined
  if (f.kind === 'ship') s.focus = 'ship'
  else if (f.kind === 'tile') at = f
  else if (f.kind === 'unit') {
    const [k, id] = [f.key.slice(0, f.key.indexOf(':')), Number(f.key.slice(f.key.indexOf(':') + 1))]
    if (k === 'b') {
      const b = g.state.bases.find(x => x.id === id)
      if (b) { at = b; s.buildings = b.buildings.length }
    } else if (k === 'm') at = g.state.missions.find(x => x.id === id)
    else if (k === 'c') at = g.state.convoys?.find(x => x.id === id)
  }
  if (at) {
    s.focus = 'ground'
    s.storm = g.solarFactor(at).inStorm
    const wx = weatherAt(g, at.col, at.row)
    s.gust = wx.v
    s.rain = wx.kind.precip === 'rain' ? wx.kind.rate! * wx.k : wx.kind.precip === 'methane' ? 0.5 * wx.kind.rate! * wx.k : 0
  }
  return s
}

/** What the world sounds like: game events → sound effects. */
const WORLD_SOUND: Record<string, SfxId> = {
  launch: 'launch', landed: 'landing', built: 'built', facility: 'built', baseFounded: 'founded', surveyed: 'survey',
  find: 'find', levelUp: 'levelUp', module: 'module', unloaded: 'unload', annexDone: 'good',
}

/** Play the music of the stage the colony has reached. */
function followStage(g: Game): void {
  score.play(stageFor(saga(g.state).done))
}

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
  // The pause menu has its own music: the game's track steps aside until it closes.
  if (inGame) score.duck(true)
  const latest = saves.latest()
  const anySave = saves.list().length > 0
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
          ${!inGame && latest ? item('continue', '繼續任務', `${esc(slotName(latest))} · ${esc(metaLine(latest))}`, true) : ''}
          ${item('new', '新任務', '選擇方舟配置與星球', !inGame && !latest)}
          ${inGame ? item('save', '存檔', '選擇存檔位置') : ''}
          ${anySave ? item('load', '讀取存檔', `${saves.list().length} 個存檔`) : ''}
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
  const row = (m: SaveMeta | undefined, title: string, buttons: string) => `
    <div class="save-row ${m ? '' : 'empty'}">
      <div class="save-thumb">${m?.thumb ? `<img src="${m.thumb}" alt="">` : ''}</div>
      <div class="save-text"><b>${esc(title)}</b><small>${m ? esc(metaLine(m)) : '空的存檔位置'}</small></div>
      <div class="save-btns">${buttons}</div>
    </div>`
  const savePanel = () => `<h2>存檔</h2><div class="save-list">${Array.from({ length: MANUAL_SLOTS }, (_, i) => {
    const sid = manualId(i + 1)
    const m = saves.meta(sid)
    return row(m, `存檔 ${i + 1}`, `<button class="${m ? '' : 'primary'}" data-menu="saveto:${sid}">${m ? '覆蓋' : '存到這裡'}</button>`)
  }).join('')}</div><p class="hint">遊戲每 ${autosaveEvery() || '—'} Sol 與離開時自動存檔（輪替 3 個），可在設定調整。</p>`
  const loadPanel = () => {
    const group = (kind: SlotKind, head: string) => {
      const list = saves.list(kind)
      if (!list.length) return ''
      return `<h3>${head}</h3>${list.map(m => row(m, slotName(m),
        `<button class="primary" data-menu="loadfrom:${m.id}">讀取</button>${kind === 'auto' ? '' : `<button data-menu="delete:${m.id}" aria-label="刪除">刪除</button>`}`)).join('')}`
    }
    return `<h2>讀取存檔</h2><div class="save-list">${group('manual', '手動存檔')}${group('auto', '自動存檔')}${group('archive', '留下的殖民地')}</div>`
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
      score.duck(false)
      ctl.setSpeed(prevSpeed)
    } else if (id === 'new') {
      showStart(inGame, prevSpeed)
    } else if (id === 'save') {
      showPanel(savePanel())
    } else if (id === 'continue') {
      if (latest) openSave(latest.id)
    } else if (id === 'load') {
      showPanel(loadPanel())
    } else if (id.startsWith('saveto:')) {
      const sid = id.slice(7)
      const doIt = () => {
        if (!game) return
        if (writeSave(game, sid, 'manual')) {
          store.set(LAST_SLOT_KEY, sid.replace('slot', ''))
          hud?.toast(`已存到${slotName({ id: sid, kind: 'manual', gen: 1 })}。`, 'good')
        } else hud?.toast('存檔失敗：儲存空間不足或這個環境不允許存檔。', 'bad')
        showPanel(savePanel())
      }
      const prev = saves.meta(sid)
      if (prev) confirmBox('覆蓋存檔？', `${esc(slotName(prev))}（${esc(metaLine(prev))}）會被目前的進度取代。`, '覆蓋存檔', doIt)
      else doIt()
    } else if (id.startsWith('loadfrom:')) {
      const sid = id.slice(9)
      if (inGame) confirmBox('讀取存檔？', '目前這一局從上次存檔之後的進度會遺失。', '讀取存檔', () => openSave(sid))
      else openSave(sid)
    } else if (id.startsWith('delete:')) {
      const sid = id.slice(7)
      const m = saves.meta(sid)
      if (m) confirmBox('刪除存檔？', `${esc(slotName(m))}（${esc(metaLine(m))}）會永久刪除。`, '刪除存檔', () => { saves.remove(sid); showPanel(loadPanel()) })
    } else if (id === 'help') {
      showHelp(true)
    } else if (id === 'settings') {
      showPanel(`<h2>設定</h2>
        <label class="ts-row"><span>介面風格</span><select id="ts-theme">${THEMES.map(t => `<option value="${t.id}">${t.name}</option>`).join('')}</select></label>
        <label class="ts-row"><span>畫質</span><select id="ts-quality">
          <option value="auto">自動（${autoQuality() === 'low' ? '省電' : '高'}）</option>
          <option value="high">高</option>
          <option value="low">省電（低解析度、30 fps）</option>
        </select></label>
        <label class="ts-row"><span>自動存檔</span><select id="ts-auto">
          <option value="1">每 1 Sol</option>
          <option value="5">每 5 Sol</option>
          <option value="0">關閉</option>
        </select></label>
        <label class="ts-row"><span>角色報告時放慢到 1 分/秒</span><input id="ts-slow" type="checkbox" ${ctl.autoSlow ? 'checked' : ''}></label>
        <label class="ts-row"><span>背景音樂音量</span><input id="ts-vol" type="range" min="0" max="100" value="${Math.round(music.volume * 100)}"><b id="ts-volv">${Math.round(music.volume * 100)}%</b></label>
        <label class="ts-row"><span>音效音量</span><input id="ts-sfx" type="range" min="0" max="100" value="${Math.round(sfx.volume * 100)}"><b id="ts-sfxv">${Math.round(sfx.volume * 100)}%</b></label>
        <label class="ts-row"><span>環境音音量</span><input id="ts-amb" type="range" min="0" max="100" value="${Math.round(ambience.volume * 100)}"><b id="ts-ambv">${Math.round(ambience.volume * 100)}%</b></label>`)
      const th = panel.querySelector<HTMLSelectElement>('#ts-theme')!
      th.value = theme()
      th.onchange = () => { const t = parseTheme(th.value); store.set(THEME_KEY, t); setTheme(t); view?.applyLook() }
      const qs = panel.querySelector<HTMLSelectElement>('#ts-quality')!
      qs.value = qualityPref()
      qs.onchange = () => { store.set(QUALITY_KEY, qs.value); applyQuality() }
      const as = panel.querySelector<HTMLSelectElement>('#ts-auto')!
      as.value = String(autosaveEvery())
      as.onchange = () => store.set(AUTOSAVE_KEY, as.value)
      const sl = panel.querySelector<HTMLInputElement>('#ts-slow')!
      sl.onchange = () => { ctl.autoSlow = sl.checked; store.set(REPORT_SLOW_KEY, sl.checked ? 'on' : 'off') }
      const vs = panel.querySelector<HTMLInputElement>('#ts-vol')!
      vs.oninput = () => {
        const v = Number(vs.value) / 100
        music.setVolume(v)
        panel.querySelector('#ts-volv')!.textContent = `${vs.value}%`
        syncMusicBtn()
      }
      const fs = panel.querySelector<HTMLInputElement>('#ts-sfx')!
      fs.oninput = () => {
        sfx.setVolume(Number(fs.value) / 100)
        store.set(SFX_KEY, String(Number(fs.value) / 100))
        panel.querySelector('#ts-sfxv')!.textContent = `${fs.value}%`
      }
      // Let go of the slider: hear the new level.
      fs.onchange = () => sfx.play('confirm')
      const am = panel.querySelector<HTMLInputElement>('#ts-amb')!
      am.oninput = () => {
        ambience.setVolume(Number(am.value) / 100)
        store.set(AMBIENT_KEY, String(Number(am.value) / 100))
        panel.querySelector('#ts-ambv')!.textContent = `${am.value}%`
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
  let profile = MISSION_PROFILES[0].id
  let custom: Blueprint | null = null
  let planetPick = DEFAULT_PLANET
  const randomSeed = () => Math.random().toString(36).slice(2, 8).toUpperCase()
  const planets = Object.values(PLANETS)
  const lead = (id: string) => id === 'random'
    ? '方舟號在數十年的航行後抵達一顆還不知道長什麼樣子的星球。'
    : `方舟號在數十年的航行後抵達 <b>${getPlanet(id).name}</b> 的停泊軌道。${getPlanet(id).description}`
  modalRoot.innerHTML = `
    <div class="modal-bg"><div class="modal panel">
      <h1>ORBITAL DAWN</h1>
      <p class="lead"><span id="plead">${lead(planetPick)}</span><br>
      船上的反應爐燃料、推進劑與休眠中的人類都有限。在資源耗盡前，讓殖民地在地表自給自足。</p>
      <h3>目的地</h3>
      <div class="profiles planets">${planets.map(p => `
        <div class="profile planet-pick ${p.id === planetPick ? 'sel' : ''}" data-planet="${p.id}">
          <b>${p.name}</b>
          <p>${p.tagline ?? p.description}</p>
          <div class="meta">重力 ${(p.gravity / 9.81).toFixed(2)} g · 均溫 ${Math.round(p.temperatureK - 273.15)} °C<br>日照 ${Math.round(p.insolation * 100)}% · ${p.pressureKPa < 0.001 ? '無大氣' : `大氣 ${p.pressureKPa} kPa`}</div>
        </div>`).join('')}
        <div class="profile planet-pick" data-planet="random"><b>隨機</b><p>抵達前不知道是哪一種星球。</p></div>
      </div>
      <h3>任務配置</h3>
      <div class="profiles">${MISSION_PROFILES.map((m, i) => `
        <div class="profile ${i === 0 ? 'sel' : ''}" data-profile="${m.id}">
          <b>${m.name}</b><span class="custom-tag">已自訂</span>
          <p>${m.description}</p>
          <div class="meta">休眠人類 ${m.stasis.toLocaleString()} · 胚胎 ${m.embryos.toLocaleString()}<br>
          機器人 ${m.robots} · 船員 ${m.crew}<br>
          金屬 ${m.stock.metals} t · 零件 ${m.stock.parts} t</div>
          <div class="pmods">${m.modules.map(id => { const d = MODULE_MAP.get(id); return d ? `<i title="${d.name}">${icon(d.icon)}</i>` : '' }).join('')}</div>
        </div>`).join('')}</div>
      <div class="row mt-2"><span class="hint grow">每種配置都是一份方舟藍圖：選好後可以再調整模組與運載。</span><button id="arkedit">${icon('ship')} 組裝方舟…</button></div>
      <div class="setup">
        <div>
          <h3>星球種子</h3>
          <div class="row"><input id="seed" type="text" value="${randomSeed()}" class="grow"><button id="reseed">隨機</button></div>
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
  modalRoot.querySelectorAll<HTMLElement>('.planet-pick').forEach(el => el.addEventListener('click', () => {
    modalRoot.querySelectorAll('.planet-pick').forEach(p => p.classList.remove('sel'))
    el.classList.add('sel')
    planetPick = el.dataset.planet!
    q('#plead').innerHTML = lead(planetPick)
    showSize()
  }))
  modalRoot.querySelectorAll<HTMLElement>('.profile:not(.planet-pick)').forEach(el => el.addEventListener('click', () => {
    modalRoot.querySelectorAll('.profile:not(.planet-pick)').forEach(p => p.classList.remove('sel', 'custom'))
    el.classList.add('sel')
    profile = el.dataset.profile!
    custom = null
  }))
  const showSize = () => {
    if (planetPick === 'random') { q('#psize').textContent = '星球類型和大小都在抵達時揭曉。'; return }
    const p = Game.previewPlanet(q<HTMLInputElement>('#seed').value.trim() || 'x', planetPick)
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
    if (custom) {
      const errs = blueprintStats(custom, getTier('tier1')).errors
      if (errs.length) { showArkEditor(profile, custom, bp => { custom = bp }); return }
    }
    const planetId = planetPick === 'random' ? randomPlanetId() : planetPick
    const g = new Game({ seed, missionId: profile, arrivalIncDeg: inc, blueprint: custom ?? undefined, planetId })
    g.state.tutorial = { step: 0, enabled: tut }
    g.state.briefing = 0
    void startGame(g)
  }
  q<HTMLButtonElement>('#back').onclick = () => showMainMenu({ inGame, prevSpeed })
  q<HTMLButtonElement>('#arkedit').onclick = () => {
    const base = custom ?? blueprintOf(MISSION_PROFILES.find(m => m.id === profile)!)
    showArkEditor(profile, base, bp => {
      custom = bp
      modalRoot.querySelector('.profile.sel')?.classList.add('custom')
    })
  }
}

/** Refit the ark before departure: modules in the slots, what goes in the holds. */
function showArkEditor(presetId: string, start: Blueprint, done: (bp: Blueprint) => void): void {
  const tier = getTier('tier1')
  const preset = MISSION_PROFILES.find(m => m.id === presetId)!
  let bp: Blueprint = JSON.parse(JSON.stringify(start))
  const el = document.createElement('div')
  el.className = 'modal-bg arkedit-bg'
  document.body.appendChild(el)
  const n = (v: number) => Math.round(v).toLocaleString()
  const fields: [string, string, string, () => number, (v: number) => void, (st: ReturnType<typeof blueprintStats>) => string][] = [
    ['person', '船員', 'crew', () => bp.crew, v => (bp.crew = v), () => '最多 16'],
    ['stasis', '休眠者', 'stasis', () => bp.stasis, v => (bp.stasis = v), st => `容量 ${n(st.caps.stasisCap)}`],
    ['embryo', '胚胎', 'embryos', () => bp.embryos, v => (bp.embryos = v), st => `容量 ${n(st.caps.embryoCap)}`],
    ['robot', '機器人', 'robots', () => bp.robots, v => (bp.robots = v), () => '每台 1.5 t'],
    ['probe', '探測器', 'probes', () => bp.probes, v => (bp.probes = v), () => '每個 0.5 t'],
    ['kit', '前哨套件', 'kits', () => bp.outpostKits, v => (bp.outpostKits = v), () => `每套 ${tier.outpostKit.massT} t`],
    ['core', '反應爐芯', 'core', () => bp.items.reactorCore ?? 0, v => (bp.items.reactorCore = v), () => '每個 2 t'],
    ['parts', '精密電子模組', 'elec', () => bp.items.electronics ?? 0, v => (bp.items.electronics = v), () => '每組 0.2 t'],
    ['metals', '金屬', 'metals', () => bp.stock.metals, v => (bp.stock.metals = v), () => '貨艙'],
    ['polymers', '聚合物', 'polymers', () => bp.stock.polymers, v => (bp.stock.polymers = v), () => '貨艙'],
    ['parts', '零件', 'parts', () => bp.stock.parts, v => (bp.stock.parts = v), () => '貨艙'],
    ['water', '水', 'water', () => bp.stock.water, v => (bp.stock.water = v), () => '貨艙'],
    ['food', '食物', 'food', () => bp.stock.food, v => (bp.stock.food = v), () => '貨艙'],
    ['oxygen', '氧氣', 'oxygen', () => bp.stock.oxygen, v => (bp.stock.oxygen = v), () => '貨艙'],
    ['methalox', '甲烷液氧', 'methalox', () => bp.stock.methalox, v => (bp.stock.methalox = v), st => `容量 ${n(st.caps.methaloxT)}`],
    ['hydrogen', '液氫', 'hydrogen', () => bp.stock.hydrogen, v => (bp.stock.hydrogen = v), st => `容量 ${n(st.caps.hydrogenT)}`],
  ]
  const summary = () => {
    const st = blueprintStats(bp, tier)
    const meter = (label: string, v: number, cap: number, unit: string) =>
      `<div class="ae-m ${v > cap ? 'bad' : ''}"><span>${label}</span><b class="num">${n(v)} / ${n(cap)} ${unit}</b><div class="bar ${v > cap ? 'bad' : v / cap > 0.9 ? 'warn' : ''}"><i style="width:${Math.min(100, (v / cap) * 100)}%"></i></div></div>`
    return `<div class="ae-sum">
        ${meter('模組槽', st.caps.slotsUsed, st.caps.slots, '格')}
        ${meter('出發質量', st.massT, 12000, 't')}
        ${meter('待機耗電', st.standbyKw, st.reactorKw, 'kW')}
        ${meter('散裝貨物', st.bulkT, st.caps.cargoT, 't')}
      </div>
      <div class="ae-facts">Δv <b class="num">${n(st.deltaV)} m/s</b> · 反應爐 <b class="num">${st.reactorYears} 年</b> · 機庫 <b class="num">${st.landers}</b> 艘登陸艇＋<b class="num">${bp.sats?.length ?? 0}</b> 顆衛星 / ${st.caps.bays} 艙位· 列印線 ×${st.caps.print} · 組裝線 ×${st.caps.assembly}</div>
      ${st.errors.length ? `<div class="card warnlist">${st.errors.map(e => `<div>${icon('risk')}${e}</div>`).join('')}</div>` : '<div class="hint good">這艘方舟可以出發。</div>'}`
  }
  const render = () => {
    // Two-slot modules first so the diagram packs cleanly.
    const order = bp.modules.map((id, i) => ({ id, i })).sort((a, b) => (MODULE_MAP.get(b.id)?.slots ?? 1) - (MODULE_MAP.get(a.id)?.slots ?? 1))
    const used = order.reduce((a, m) => a + (MODULE_MAP.get(m.id)?.slots ?? 1), 0)
    el.innerHTML = `<div class="modal panel arkedit">
      <h1 class="modal-title">組裝方舟 <span class="muted modal-sub">藍圖：${preset.name}</span></h1>
      <div data-sum>${summary()}</div>
      <div class="ae-grid">
        <div>
          <h3>模組槽 <span class="muted">（點一下拆掉）</span></h3>
          <div class="ae-slots">${order.map(({ id, i }) => { const d = MODULE_MAP.get(id)!; return `<button class="ae-slot s${d.slots}" data-rm="${i}" title="${d.name}：${d.description}">${icon(d.icon)}<span>${d.name}</span></button>` }).join('')}${Array(Math.max(0, 16 - used)).fill('<i class="ae-slot empty"></i>').join('')}</div>
          <h3>可用模組</h3>
          <div class="ae-pal">${MODULES.map(d => `<button class="ae-mod" data-add="${d.id}" title="${d.description}">${icon(d.icon)}<span><b>${d.name}</b><small>${d.short}</small><small class="num">${d.slots} 格 · ${d.massT} t · ${d.kw} kW</small></span></button>`).join('')}</div>
        </div>
        <div>
          <h3 class="first">機庫衛星 <span class="muted">（佔艙位，抵達即部署，每顆 30 t）</span></h3>
          <div class="chips pick">${tier.orbital.map(o => `<button class="chip ${bp.sats?.includes(o.id) ? 'on' : ''}" data-sat="${o.id}" title="${o.description}">${icon('orbit')}${o.name}</button>`).join('')}</div>
          <h3>運載</h3>
          <div class="ae-load">${fields.map(([ic, label, key, get]) => `<label><span>${icon(ic)} ${label}</span><input type="number" min="0" value="${get()}" data-k="${key}"><small data-cap="${key}"></small></label>`).join('')}</div>
        </div>
      </div>
      <div class="foot"><button data-reset>回到「${preset.name}」藍圖</button><span class="grow"></span><button data-cancel>取消</button><button class="primary" data-done>完成</button></div>
    </div>`
    caps()
  }
  const caps = () => {
    const st = blueprintStats(bp, tier)
    for (const [, , key, , , cap] of fields) {
      const c = el.querySelector(`[data-cap="${key}"]`)
      if (c) c.textContent = cap(st)
    }
  }
  el.addEventListener('click', e => {
    const t = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null
    if (!t) return
    if (t.dataset.add) { bp.modules.push(t.dataset.add); render() }
    else if (t.dataset.sat) { const l = (bp.sats ??= []); const i = l.indexOf(t.dataset.sat); if (i >= 0) l.splice(i, 1); else l.push(t.dataset.sat); render() }
    else if (t.dataset.rm !== undefined) { bp.modules.splice(Number(t.dataset.rm), 1); render() }
    else if (t.hasAttribute('data-reset')) { bp = blueprintOf(preset); render() }
    else if (t.hasAttribute('data-cancel')) el.remove()
    else if (t.hasAttribute('data-done')) { done(bp); el.remove() }
  })
  el.addEventListener('input', e => {
    const inp = e.target as HTMLInputElement
    const f = fields.find(x => x[2] === inp.dataset.k)
    if (!f) return
    f[4](Math.max(0, Math.floor(Number(inp.value) || 0)))
    el.querySelector('[data-sum]')!.innerHTML = summary()
    caps()
  })
  render()
}

function alertBox(text: string): void {
  hud?.toast(text, 'bad')
}

function showHelp(fromStart = false): void {
  const prev = modalRoot.innerHTML
  const wasSpeed = ctl.speedIndex
  const has = (id: FeatureId) => !!game && unlocked(game, id)
  if (!fromStart) ctl.setSpeed(0)
  const el = document.createElement('div')
  el.className = 'modal-bg'
  el.innerHTML = `<div class="modal panel help">
    <h1 class="modal-title">說明</h1>
    <h3>操作</h3>
    左鍵拖曳旋轉視角，滾輪縮放；點一下星球選取地區，雙擊拉近到那個區域；點飛船或按「飛船」鏡頭可跟隨方舟號。<br>
    <kbd>空白鍵</kbd> 暫停／繼續 · <kbd>1</kbd>–<kbd>6</kbd> 時間倍率 · <kbd>M</kbd> 切換地圖模式 · <kbd>F</kbd> 切換鏡頭 · <kbd>Esc</kbd> 取消選取
    <h3>起手建議</h3>
    不確定怎麼開始？按右上角 ☰ 裡的「引導」會一步步帶你玩。<br>
    1. 先用 1 sol/秒讓飛船繞幾圈，把星球掃描出來（「方舟」面板的「軌道」可以降低高度提高解析度）。<br>
    2. 切到「登陸適性」地圖模式：金色編號是依飛船科技自動推薦的地點。好地點通常是冰多、中低緯度、平坦、有金屬礦。<br>
    3. 對候選地點投放探測器或派偵查隊，確認地基承載力與毒性——未確認的地面登陸風險高。<br>
    4. 建立前哨，接著運下建材、反應爐芯、機器人，蓋冰層開採機、大氣處理機、溫室。基地「概況」頁的「下一步建議」會告訴你目前最缺什麼。<br>
    5. 盡早蓋 Sabatier 燃料廠與登陸墊：地面加注回程燃料能讓登陸艇燃料消耗大減，盈餘還能隨返航的登陸艇送回方舟號。<br>
    基地預設自治，會自己蓋設施；缺東西時跳出請求，發生意外時跳出事件，讓你決定怎麼處理。<br>
    哨站越蓋越大會升格（前哨 → 聚落 → 基地 → 殖民鎮），解鎖更高級的設施（例如機器人組裝廠、無塵電子廠），也能把鄰近區域納入腹地，在那裡採冰採礦運回哨站。見基地的「發展」分頁。<br>
    6. 用覆土屏蔽保護居民不受輻射；在軌道上建造通訊中繼、微波輸電衛星與反射鏡支援地面。<br>
    7. 遊戲沒有結束畫面，可以一直玩下去。主線目標是在軌道上建造第二艘方舟（見「方舟」面板的「主線」分頁）：先建軌道船塢，從地面把材料送上去組裝，完工後可以出發開新一局，也可以留下。一路上有里程碑，例如第一個自給哨站、第一個在星球出生的孩子。<br>
    8. 方舟會老化：船況一年年下降，維修材料越來越要靠地面。也可以讓方舟降落成為地面基地，但會失去軌道能力（不可逆）。<br>
    9. 每顆星球都有自己的週期性危機（例如阿登 b 的全球沙塵季），每隔幾百個 sol 來一次，開始前幾十個 sol 就會預警。趁這段時間加固設施、從方舟補足存量，或把養不起的人送回休眠；危機中可以照常生產，也可以停工避險。<br>
    10. 每座哨站對指揮部有自己的看法：答應請求、在事件中伸出援手會讓他們更信任你；拒絕、見死不救會讓他們不滿，甚至怠工、要求自治。他們也會記得你過去的決定。<br>
    ${[
      has('policy') ? '「方舟」面板的「方針」分頁可以決定全殖民地的工時、配給、檢修與機器人管理方式，每一種都有好處和代價，會一直生效到你再改。事件裡標示【長期影響】的選擇也會留下永久效果。' : '',
      has('lift') ? '殖民地變大後要分配運力（「方舟」面板的「運力」分頁）：把方舟每 30 sol 能送貨的運力分給各哨站、第二艘方舟和安全儲備。份額內的請求會自動出發，超出的才來問你。' : '',
      has('sharing') ? '哨站一開始都是任務配給。人多了、存糧夠了，會依處境提議改成共同配給、薪資制，自治後則可能改成交易。薪資制要有生活物資可買（生活工坊生產）才有幹勁。空氣、水、基本糧食和床位在哪裡都有保障。' : '',
    ].filter(Boolean).map((x, i) => `${i + 11}. ${x}<br>`).join('')}
    ${has('policy') && has('lift') && has('sharing') && has('network') ? '' : '其他功能會隨著殖民地成長陸續開放，到時會有人向你介紹。<br>'}
    失敗條件：所有人類死亡，而且沒有還能培育的胚胎。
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

/** A milestone reached: a short card, time paused until it is closed. */
const milestoneQueue: { id?: string; name: string; text: string }[] = []
/** Modals that wait until no dialog, menu or other modal is up, so two never stack. */
const waiting: (() => void)[] = []
function waitTurn(show: () => void): void {
  if (overlayBusy()) waiting.push(show)
  else show()
}
function overlayBusy(): boolean {
  return !!hud?.dialogOpen || !!document.querySelector('.modal-bg, .title-screen')
}
function showMilestone(m: { id?: string; name: string; text: string }): void {
  if (document.querySelector('.milestone-bg')) { milestoneQueue.push(m); return }
  const was = ctl.speedIndex
  ctl.setSpeed(0)
  const el = document.createElement('div')
  el.className = 'modal-bg milestone-bg'
  el.innerHTML = `<div class="modal panel milestone-card sm">
    <div class="flag">${icon('flag')}</div>
    <div class="eyebrow">里程碑</div>
    <h1 class="modal-title good">${m.name}</h1>
    <p class="lead">${m.text}</p>
    <div class="foot center">${m.id === 'ark2' ? '<button id="msgo">準備出發…</button>' : ''}<button class="primary" id="msok">${m.id === 'ark2' ? '先留下' : '繼續'}</button></div>
  </div>`
  document.body.appendChild(el)
  const go = el.querySelector<HTMLButtonElement>('#msgo')
  if (go) go.onclick = () => { el.remove(); ctl.speedIndex = was; ctl.depart() }
  el.querySelector<HTMLButtonElement>('#msok')!.onclick = () => {
    el.remove()
    const next = milestoneQueue.shift()
    if (next) showMilestone(next)
    else if (!document.querySelector('.modal-bg')) ctl.setSpeed(was)
  }
}

function showOutcome(): void {
  if (!game?.state.outcome) return
  const won = game.state.outcome === 'won'
  const el = document.createElement('div')
  el.className = 'modal-bg'
  el.innerHTML = `<div class="modal panel sm">
    <h1 class="modal-title ${won ? 'good' : 'bad'}">${won ? '殖民成功' : '任務失敗'}</h1>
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
  waiting.length = 0
  lastAutoSol = g.sol
  lastAutoMs = performance.now()
  autoPending = false
  view = new SceneView(canvas, g, effectiveQuality())
  applyQuality()
  await view.init((f, text) => {
    ;(loading.querySelector('#lb') as HTMLElement).style.width = `${f * 100}%`
    loading.querySelector('#lt')!.textContent = text
  })
  loading.remove()
  // A fresh HUD root for each game, so the last game's HUD stops listening to clicks.
  if (hud) {
    const fresh = hudRoot.cloneNode(false) as HTMLElement
    hudRoot.replaceWith(fresh)
    hudRoot = fresh
    hudRoot.hidden = false
  }
  hud = new Hud(hudRoot, g, view, ctl)
  g.stopOnDecisions = true
  const v = view
  const h = hud
  v.onPick = (tile, kind) => {
    // Double-clicking an outpost looks at it from an angle, like picking it from the unit list.
    const base = tile && kind === 'dbl' ? g.baseAt(tile.col, tile.row) : undefined
    if (base) { h.focusUnit(`b:${base.id}`); return }
    if (tile && kind === 'click') sfx.play('select')
    v.select(tile)
    if (tile && kind === 'dbl') v.setFocus({ kind: 'tile', ...tile })
    // On a phone the region panel is a drawer: open it when a region is tapped.
    if (tile && kind === 'click') h.showDrawer('right')
    // Desktop: a click off the planet puts away the drawers that aren't pinned.
    if (!tile && kind === 'click' && !h.phone) h.showDrawer(null)
    h.render(true)
  }
  v.onPickUnit = key => { sfx.play('select'); h.focusUnit(key) }
  v.onPickShip = () => { sfx.play('select'); h.focusUnit('ship') }
  v.onHover = (tile, x, y) => h.hover(tile, x, y)
  // The ark landing scene times its own sounds (burn, then the rumble that ends in touchdown).
  // Thunder comes after its flash.
  v.onCue = id => { if (id === 'thunder') setTimeout(() => sfx.play(id), 1100); else sfx.play(id) }
  // Handle for debugging and automated play-testing from the console.
  ;(window as unknown as { __op: unknown }).__op = { game: g, view: v, hud: h, ctl, net, music: score, sfx, ambience }
  let outcomeShown = !!g.state.outcome
  g.onEvent = (kind, data) => {
    const snd = WORLD_SOUND[kind]
    if (snd) sfx.play(snd)
    // Something went wrong somewhere: an amber beep, even if no one is reporting it on the radio.
    if (kind === 'log' && (data as { level: string }).level === 'bad') sfx.play('warn')
    if (kind === 'report') { h.onReport(data as UnitReport); return }
    if (kind === 'milestone') {
      followStage(g)
      autoPending = true
      const m = data as { id: string; name: string; text: string }
      // The second ark asks a question (leave now or stay), so it stays a modal; it waits its turn.
      // Every other milestone is a notice on the card slot and doesn't stop time.
      if (m.id === 'ark2') waitTurn(() => showMilestone(m))
      else h.queueMilestone(m)
      return
    }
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
    // Under an event dialog the map is mostly covered and time is paused: about 20 frames a second leaves the GPU to the event scene.
    if (stageShowing() && now - last < 48) return
    // The first frame's timestamp can be older than `last` (setup ran in between): never step backwards.
    const dt = Math.max(0, Math.min(0.1, (now - last) / 1000))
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
    if (uiTimer === 0) {
      const amb = ambientScene(g, v)
      if (amb) ambience.update(amb)
      else ambience.silence()
      autosave(autoPending)
      autoPending = false
    }
    if (uiTimer === 0 && waiting.length && !overlayBusy()) waiting.shift()!()
    if (g.state.outcome && !outcomeShown && !overlayBusy()) {
      outcomeShown = true
      ctl.setSpeed(0)
      showOutcome()
    }
  }
  raf = requestAnimationFrame(frame)
  score.duck(false)
  followStage(g)
  // A new game opens with the captain's briefing (time paused); the tutorial, if on, follows it.
  if (g.state.briefing !== undefined) {
    const speed = ctl.speedIndex || 3
    ctl.setSpeed(0)
    new Briefing(g, () => { ctl.setSpeed(speed); h.render(true) }).show()
  }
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
    hud.cancelReportSlow()
    sfx.play(ctl.speedIndex === 0 ? 'resume' : 'pause')
    ctl.setSpeed(ctl.speedIndex === 0 ? hud.resumeSpeed : 0)
  } else if (/^Digit[1-6]$/.test(e.code)) {
    hud.cancelReportSlow()
    ctl.setSpeed(Number(e.code.slice(5)))
  } else if (e.key === 'm' || e.key === 'M') {
    const modes: MapMode[] = game.terrain.iceShell
      ? ['terrain', 'site', 'shell', 'carbon', 'weather', 'metal', 'temperature', 'survey']
      : game.terrain.methaneSea
        ? ['terrain', 'site', 'flow', 'carbon', 'ice', 'weather', 'metal', 'temperature', 'survey']
        : game.terrain.tidal
        ? ['terrain', 'site', 'sun', 'wind', 'ice', 'weather', 'metal', 'temperature', 'survey']
        : ['terrain', 'site', 'ice', 'weather', 'metal', 'temperature', 'survey']
    const i = modes.indexOf(view.currentMapMode)
    view.setMapMode(modes[(i + 1) % modes.length])
    hud.render(true)
  } else if (e.key === 'f' || e.key === 'F') {
    const k = view.currentFocus.kind
    if (k === 'planet') view.setFocus({ kind: 'ship' })
    else if (k === 'ship' && view.selected) {
      const b = game.baseAt(view.selected.col, view.selected.row)
      if (b) hud.focusUnit(`b:${b.id}`)
      else view.setFocus({ kind: 'tile', ...view.selected })
    }
    else view.setFocus({ kind: 'planet' })
    hud.render(true)
  } else if (e.key === 'Escape') {
    if (hud.closeDialog()) return
    view.select(null)
    hud.hover(null)
    hud.showDrawer(null)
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
