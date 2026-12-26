/**
 * The opening story of a new game. The commander (the player) picks a world and fits out the ark in
 * its yard; the ark leaves, sleeps through the decades, wakes up near its goal, and the commander
 * sets the arrival orbit. Every picture is drawn live from the game's own models
 * (src/render/prologue). Hands over to the game's scene, which plays the arrival (playArrival).
 */
import './prologue.css'
import { MISSION_PROFILES, PLANETS, getPlanet, getTier } from '../data/registry'
import { difficultyFactors, difficultyLine, difficultyPips } from './difficulty'
import { MODULE_MAP } from '../data/modules'
import { INTRO, UNKNOWN_WORLD, voyageOf } from '../data/prologue'
import type { PlanetArchetype } from '../data/types'
import { Game } from '../sim/game'
import { blueprintOf, blueprintStats, type Blueprint } from '../sim/blueprint'
import { circularSpeed, period, planeChangeDv, swathHalfWidth } from '../sim/orbit'
import { DEG } from '../sim/geo'
import type { Person } from '../sim/roster'
import type { SfxId } from '../audio/sfx'
import { loadModels } from '../render/assets'
import { arrivalSpot } from '../render/arrival'
import type { SceneView } from '../render/scene'
import { PrologueStage } from '../render/prologue/stage'
import { SpaceSet } from '../render/prologue/spaceSet'
import { SeaSet } from '../render/prologue/seaSet'
import { WorldsSet } from '../render/prologue/worldsSet'
import { CryoSet } from '../render/prologue/cryoSet'
import { BridgeSet } from '../render/prologue/bridgeSet'
import { castOf, type Cast } from '../render/prologue/hero/cast'
import { DeckSet } from '../render/prologue/hero/deckSet'
import { HullSet } from '../render/prologue/hero/hullSet'
import { HeroKit } from '../render/prologue/hero/load'
import type { WorldGlobe } from '../render/prologue/globe'
import { animatePortrait, type PortraitAnimator } from '../portrait/animate'
import { showArkEditor } from './arkEditor'
import { captainOf } from './briefing'
import { characterOf, talkingFace } from './faces'
import { AGI, AGI_NAME } from '../data/agi'
import { icon } from './icons'
import { mapLook } from './theme'

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const n0 = (v: number) => Math.round(v).toLocaleString()
const randomSeed = () => Math.random().toString(36).slice(2, 8).toUpperCase()

export interface Departure {
  seed: string
  planetId: string
  missionId: string
  blueprint?: Blueprint
}

export interface PrologueHost {
  low: boolean
  sound(id: SfxId): void
  /** The one-page form instead of the story. */
  quick(): void
  back(): void
  /** The ark has left: make the game, and build its world behind the story. */
  depart(d: Departure): Game
  /** Settles when the game's scene can be shown. */
  ready(): Promise<void>
  /** The picture is black for a moment: do work that would make it stutter. */
  warm(): void
  /** Take over with the arrival shot. */
  arrive(tutorial: boolean): void
}

type SetId = 'space' | 'cryo' | 'bridge'
type Speaker = Pick<Person, 'name' | 'role' | 'kind' | 'face'>
interface Line { at: number; text: string; who?: Speaker }
interface Shot {
  set: SetId
  shot: string
  dur: number
  lines: Line[]
  /** Runs once the shot is on screen; `frame` with every picture. */
  enter?: () => void
  frame?: (t: number) => void
}

/** Someone who stays behind on Earth: a face and the name that goes with it. */
function earthling(role: string, face: string): Speaker {
  const p = { name: '', role, kind: 'human' as const, face }
  return { ...p, name: characterOf(p).name }
}

export class Prologue {
  private el = document.createElement('div')
  private stage!: PrologueStage
  private space!: SpaceSet
  private worlds!: WorldsSet
  private cryo?: CryoSet | DeckSet
  private hull?: HullSet
  /** The fine models for the scenes inside, fetched while the ark is leaving; null when they are not there. */
  private hero: Promise<HeroKit | null> | null = null
  private cast!: Cast
  private sea?: SeaSet
  private bridge?: BridgeSet
  private planets: (PlanetArchetype | null)[] = [...Object.values(PLANETS), null]
  private pick = 0
  private seed = randomSeed()
  private mission = MISSION_PROFILES[0].id
  private custom: Blueprint | null = null
  private game: Game | null = null
  private globe: Promise<WorldGlobe> | null = null
  private inc = 55
  private tutorial = true
  /** The film running now. */
  private film: { shots: Shot[]; i: number; said: number; cutting: boolean; done: () => void } | null = null
  private anim: PortraitAnimator | null = null
  /** Skip was pressed while the first scene was still loading. */
  private skipNext = false
  private closed = false
  private warmed = false
  private editor: HTMLElement | null = null

  constructor(private host: PrologueHost) {
    this.el.className = 'prologue waiting'
    this.el.innerHTML = `
      <div class="pl-bar top"></div><div class="pl-bar bot"></div>
      <div class="pl-title" aria-hidden="true">${INTRO.title}</div>
      <div class="pl-year" hidden></div>
      <div class="pl-side" hidden></div>
      <div class="pl-cap" aria-live="polite"></div>
      <div class="pl-fade on"></div>
      <div class="pl-wait">準備中…</div>
      <div class="pl-top">
        <button class="pl-back" data-pl="back">返回主選單</button>
        <span></span>
        <button data-pl="quick">快速設定</button>
        <button data-pl="skip">跳過動畫 ›</button>
      </div>
      <section class="pl-panel panel" hidden></section>`
    this.el.addEventListener('click', this.onClick)
    this.el.addEventListener('input', this.onInput)
    window.addEventListener('keydown', this.onKey, true)
    window.addEventListener('resize', this.fit)
  }

  private q<T extends HTMLElement>(s: string): T { return this.el.querySelector(s) as T }

  // ── The story ─────────────────────────────────────────────────────────────

  async start(): Promise<void> {
    document.body.appendChild(this.el)
    try {
      await new Promise(r => setTimeout(r, 30))
      await loadModels()
      if (this.closed) return
      const low = this.host.low
      this.stage = new PrologueStage(low)
      this.el.prepend(this.stage.canvas)
      this.space = new SpaceSet(low)
      this.space.onCue = id => this.host.sound(id === 'ignite' ? 'launch' : 'module')
      this.space.ark.onDock = () => this.host.sound('module')
      this.space.ark.setModules(this.blueprint().modules, false)
      this.worlds = new WorldsSet(this.planets, mapLook().orbit, low)
      this.stage.onFrame = this.onFrame
      // Without a picture there is no point in waiting for the film: go on to the next decision.
      this.stage.onLost = () => { if (this.film) this.endFilm() }
    } catch (e) {
      // No picture to tell the story with (WebGL refused): the plain form still works.
      console.warn('prologue:', e)
      this.close()
      this.host.quick()
      return
    }
    void this.worlds.load(this.seed, id => Game.previewPlanet(this.seed, id))
    await this.play([
      { set: 'space', shot: 'sunrise', dur: 9, lines: [{ at: 0.8, text: INTRO.sunrise }], frame: t => this.el.classList.toggle('titled', t > 3.6 && t < 8) },
      { set: 'space', shot: 'yard', dur: 10.5, lines: [{ at: 0.6, text: INTRO.yard[0] }, { at: 5.4, text: INTRO.yard[1] }], enter: () => this.el.classList.remove('titled') },
    ])
    if (!this.closed) void this.chooseWorld()
  }

  /** Decision 1: where to. */
  private async chooseWorld(): Promise<void> {
    await this.cut(() => { this.stage.show(this.worlds, 'pick'); this.stage.free = true })
    if (this.closed) return
    this.worlds.select(this.pick)
    const who = earthling('天文官', 'f|prologue-astronomer')
    this.panel(`
      ${this.speaker(who)}
      <div class="pl-nav"><button data-pl="prev" aria-label="上一顆">‹</button><div class="pl-dots">${this.planets.map((p, i) => `<button data-world="${i}" data-planet="${p?.id ?? 'random'}">${p ? p.name : '未知'}${difficultyPips(p?.difficulty ?? null)}</button>`).join('')}</div><button data-pl="next" aria-label="下一顆">›</button></div>
      <div data-world-info></div>
      <details class="pl-adv"><summary>進階：星球種子</summary>
        <div class="row"><input data-seed type="text" class="grow" value="${esc(this.seed)}" aria-label="星球種子"><button data-pl="reseed">隨機</button></div>
        <div class="hint">同一個種子會產生同一顆星球的地貌與大小。</div></details>
      <div class="pl-foot"><button class="primary" data-pl="toDock">前往這裡</button></div>`)
    this.showWorld()
  }

  private showWorld(): void {
    const p = this.planets[this.pick]
    this.worlds.select(this.pick)
    this.el.querySelectorAll<HTMLElement>('[data-world]').forEach((b, i) => b.classList.toggle('active', i === this.pick))
    this.el.querySelector('[data-world].active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    this.say(p ? voyageOf(p.id).survey : UNKNOWN_WORLD.survey)
    const cell = (ic: string, label: string, v: string) => `<div class="pl-cell">${icon(ic)}<span><small>${label}</small><b>${v}</b></span></div>`
    const box = this.q('[data-world-info]')
    if (!p) {
      box.innerHTML = `<h2>${UNKNOWN_WORLD.name}</h2>${difficultyLine(null)}<p class="lead">${UNKNOWN_WORLD.tagline}</p>`
      this.fit()
      return
    }
    const s = Game.previewPlanet(this.seed || 'x', p.id)
    const y = voyageOf(p.id).years
    box.innerHTML = `<h2>${esc(p.name)}</h2>${difficultyLine(p.difficulty)}<p class="lead">${esc(p.difficulty.note)}</p>
      ${difficultyFactors(p.difficulty)}
      <div class="pl-cells">
        ${cell('mass', '表面重力', `${(s.gravity / 9.81).toFixed(2)} g`)}
        ${cell('planet', '半徑', `${n0(s.radiusKm)} km`)}
        ${cell('temp', '平均氣溫', `${Math.round(p.temperatureK - 273.15)} °C`)}
        ${cell('sun', '日照', `地球的 ${Math.round(p.insolation * 100)}%`)}
        ${cell('oxygen', '大氣', p.pressureKPa < 0.001 ? '幾乎真空' : `${p.pressureKPa} kPa`)}
        ${cell('clock', '航程', `${y} 年 · ${(y / 10).toFixed(1)} 光年`)}
      </div>`
    this.fit()
  }

  /** Decision 2: what the ark carries. */
  private async fitOut(): Promise<void> {
    await this.cut(() => { this.stage.show(this.space, 'dock'); this.stage.free = true })
    if (this.closed) return
    const who = earthling('總工程師', 'm|prologue-engineer')
    const p = this.planets[this.pick]
    this.panel(`
      ${this.speaker(who)}
      <div class="pl-to">目的地 <b>${p ? esc(p.name) : UNKNOWN_WORLD.name}</b></div>
      <div class="pl-kits">${MISSION_PROFILES.map(m => `<button data-kit="${m.id}">${m.name}</button>`).join('')}</div>
      <div data-kit-info></div>
      <div class="pl-foot"><button data-pl="toWorlds">重選目的地</button><button data-pl="refit">${icon('ship')} 調整模組…</button><button class="primary" data-pl="depart">出發</button></div>`)
    this.showKit()
  }

  private profile() { return MISSION_PROFILES.find(m => m.id === this.mission)! }
  private blueprint(): Blueprint { return this.custom ?? blueprintOf(this.profile()) }

  private showKit(): void {
    const m = this.profile(), bp = this.blueprint()
    const st = blueprintStats(bp, getTier('tier1'))
    this.el.querySelectorAll<HTMLElement>('[data-kit]').forEach(b => b.classList.toggle('active', b.dataset.kit === this.mission))
    this.say(m.description)
    const counts = new Map<string, number>()
    for (const id of bp.modules) counts.set(id, (counts.get(id) ?? 0) + 1)
    const fact = (ic: string, label: string, v: string) => `<div class="pl-cell">${icon(ic)}<span><small>${label}</small><b>${v}</b></span></div>`
    this.q('[data-kit-info]').innerHTML = `<h2>${m.name}${this.custom ? ' <small>已自訂</small>' : ''}</h2>
      <div class="pl-cells">
        ${fact('stasis', '休眠者', n0(bp.stasis))}
        ${fact('embryo', '胚胎', n0(bp.embryos))}
        ${fact('person', '清醒船員', `${bp.crew}`)}
        ${fact('robot', '機器人', `${bp.robots}`)}
        ${fact('dv', '抵達後的 Δv', `${n0(st.deltaV)} m/s`)}
        ${fact('mass', '質量', `${n0(st.massT)} / 12,000 t`)}
      </div>
      <div class="pl-mods">${[...counts].map(([id, n]) => { const d = MODULE_MAP.get(id); return d ? `<span title="${d.description}">${icon(d.icon)}${d.name}${n > 1 ? ` ×${n}` : ''}</span>` : '' }).join('')}</div>
      ${st.errors.map(e => `<div class="warn">${icon('risk')} ${e}</div>`).join('')}`
    this.q<HTMLButtonElement>('[data-pl="depart"]').disabled = st.errors.length > 0
    this.fit()
  }

  private refit(): void {
    const panel = this.q('.pl-panel')
    panel.hidden = true
    this.editor = showArkEditor(this.mission, this.blueprint(), bp => { this.custom = bp }, {
      docked: true,
      sea: this.planets[this.pick]?.style === 'ocean',
      onChange: bp => { if (blueprintStats(bp, getTier('tier1')).caps.slotsUsed <= 16) this.space.ark.setModules(bp.modules, true) },
      onClose: () => {
        this.editor = null
        panel.hidden = false
        this.space.ark.setModules(this.blueprint().modules, true)
        this.showKit()
      },
    })
    this.fit()
  }

  /** The ark leaves, and wakes up decades later. */
  private async voyage(): Promise<void> {
    const p = this.planets[this.pick]
    const planetId = p?.id ?? Object.keys(PLANETS)[Math.floor(Math.random() * Object.keys(PLANETS).length)]
    this.q('.pl-back').hidden = true
    this.q('[data-pl="quick"]').hidden = true
    this.panel('')
    this.stage.free = false
    await this.cut(() => { this.stage.show(this.space, 'undock') })
    if (this.closed) return
    const g = this.host.depart({ seed: this.seed || randomSeed(), planetId, missionId: this.mission, blueprint: this.custom ?? undefined })
    this.game = g
    const text = voyageOf(planetId)
    const goal = getPlanet(planetId)
    if (goal.palette.sunColor) this.space.starColor.setRGB(...goal.palette.sunColor)
    this.globe = this.space.setTarget(g.planet, g.state.seed, this.host.low ? 768 : 1280)
    this.inc = text.inclination

    const aboard = g.peopleAt('ship')
    const cap: Speaker = captainOf(g) ?? AGI
    const bot: Speaker = aboard.find(x => x.kind === 'robot') ?? { name: 'MT-01', role: '維修型', kind: 'robot', face: 'r|mt01-243' }
    const watch = aboard.filter(x => x.kind === 'human' && x.name !== cap.name).slice(0, 3)
    // Suits marked by department for the captain and the watch; the robot as its portrait has it.
    const band = (x: Speaker) => characterOf(x).deptColor
    this.cast = castOf([cap.kind === 'robot' ? '' : band(cap), ...[0, 1, 2].map(i => (watch[i] ? band(watch[i]) : ''))], characterOf(bot).look)
    this.worlds.dispose()
    this.hero = HeroKit.load()
    const Y = text.years
    const asleep = [g.state.ship.stasis ? `${n0(g.state.ship.stasis)} 名休眠者` : '', g.state.ship.embryos ? `${n0(g.state.ship.embryos)} 個胚胎` : ''].filter(Boolean).join('和')
    const tower: Speaker = earthling('船塢管制', 'f|prologue-tower')
    const years = (a: number, b: number, dur: number) => (t: number) => this.year(a + (b - a) * Math.min(1, t / dur), Y, p?.name)
    const clear = () => { this.q('.pl-year').hidden = true; this.q('.pl-side').hidden = true }
    const warm = () => { if (!this.warmed) { this.warmed = true; void this.host.ready().then(() => { this.warmed = false }) } }
    warm()
    await this.play([
      { set: 'space', shot: 'undock', dur: 8.5, lines: [{ at: 0.4, who: tower, text: '繫留臂全部鬆開。方舟號，准許離塢。' }] },
      { set: 'space', shot: 'away', dur: 11.5, lines: [
        { at: 0.6, text: '巡航引擎點火。船員一個接一個躺進休眠艙。' },
        { at: 5, who: AGI, text: `我是方舟的 AGI，${AGI_NAME}。船交給我，各位安心睡。再睜開眼睛，會是 ${Y} 年後。` },
      ] },
      { set: 'space', shot: 'coast', dur: 8.5, frame: years(1, Y * 0.3, 8.5), lines: [{ at: 0.6, text: '燈一層一層熄滅。身後的太陽，慢慢變成一顆普通的星星。' }, { at: 4.6, who: AGI, text: '航行日誌：一切正常。今天也沒有人需要聽這句話。' }] },
      { set: 'cryo', shot: 'patrol', dur: 9, frame: years(Y * 0.3, Y * 0.6, 9), lines: [{ at: 0.8, text: `${asleep ? `${asleep}都睡著，` : ''}船上醒著的只有${AGI_NAME}，讓機器人替它一格一格巡過去。` }] },
      { set: 'space', shot: 'robot', dur: 7.5, frame: years(Y * 0.6, Y * 0.85, 7.5), lines: [{ at: 0.5, who: AGI, text: '外殼又被隕石塵打穿了，我派機器人出去補。這是第 213 次，每一次我都記著。' }] },
      { set: 'space', shot: 'brake', dur: 8.5, frame: years(Y * 0.95, Y - 0.2, 8.5), lines: [{ at: 0.6, text: '接近終點，方舟調頭，把引擎朝向前方，開始減速。' }] },
      { set: 'cryo', shot: 'power', dur: 9.5, enter: () => { clear(); this.boot(g) }, frame: t => this.bootTick(t), lines: [{ at: 0.5, who: AGI, text: '目標接近。反應爐升載，依序重啟各系統。' }] },
      { set: 'cryo', shot: 'open', dur: 8, enter: clear, lines: [{ at: 0.4, who: AGI, text: `喚醒程序開始。第一位：${cap.role}${cap.name}。` }] },
      { set: 'cryo', shot: 'talk', dur: 8.5, lines: [{ at: 0.4, who: cap, text: '……我們到了嗎？' }, { at: 3.6, who: bot, text: `到了，航行 ${Y} 年。先扶著我，${cap.role}，慢慢站。` }] },
      { set: 'cryo', shot: 'wake', dur: 14, lines: [
        { at: 0.5, who: AGI, text: '第二位：總指揮。體溫回升，心跳正常。早安，可以睜開眼睛了。' },
        { at: 6.2, who: cap, text: '總指揮，我們到了。慢慢來，先抓住它的手。' },
      ] },
      { set: 'cryo', shot: 'crew', dur: 8, enter: () => this.roll(watch), lines: [{ at: 0.6, text: '第一批值勤人員陸續醒來，扶著艙門，重新習慣自己的腳。' }] },
      { set: 'space', shot: 'stage', dur: 11.5, enter: clear, frame: t => { if (t > 4.5) this.reveal(g.planet) }, lines: [
        { at: 0.5, text: '巡航級燒完了最後的燃料，在這裡和方舟分開。' },
        { at: 5, who: cap, text: p ? `那就是 ${g.planet.name}。比望遠鏡裡大得多。` : `終於看清楚了。我們叫它 ${g.planet.name}。` },
      ] },
      // A world without land: the AGI shows what it has worked out so far.
      ...(g.terrain.ocean ? [{ set: 'space' as const, shot: 'sea', dur: 11, enter: () => { clear(); this.sea = new SeaSet(g.planet, this.host.low); this.stage.show(this.sea, 'sea') }, lines: [
        { at: 0.5, who: AGI, text: '還沒有人到過下面。這是我用光譜和雷達算出來的海面，不是照片。' },
        { at: 5.6, who: cap, text: '往哪個方向看都是水。那我們的家，就得浮在海上。' },
      ] }] : []),
      { set: 'bridge', shot: 'enter', dur: 7.5, enter: clear, lines: [{ at: 0.8, who: cap, text: '總指揮，軌道資料都在桌上。進入軌道之前，還有一件事要你決定。' + AGI_NAME + '算過了，先聽聽它的建議。' }] },
    ])
    if (this.closed) return
    clear()
    await this.cut(() => { this.stage.show(this.bridge ?? null, 'orbit'); this.stage.free = true; this.sea?.dispose() }, () => this.needSet('bridge'))
    if (this.closed) return
    this.setOrbit(g)
    this.showOrbit()
  }

  /** Decision 3: how steep the arrival orbit is. */
  private setOrbit(g: Game): void {
    this.panel(`
      ${this.speaker(AGI)}
      <h2>抵達軌道 · ${esc(g.planet.name)}</h2>
      <div class="pl-inc"><label for="pl-inc">軌道傾角</label><b class="num" data-incv></b></div>
      <input id="pl-inc" data-inc type="range" min="0" max="90" step="1" value="${this.inc}">
      <div class="pl-ends"><span>0° 沿赤道</span><span>90° 越過兩極</span></div>
      <div class="pl-cells" data-orbit-info></div>
      <label class="check"><input type="checkbox" data-tut ${this.tutorial ? 'checked' : ''}> 開始後顯示新手引導</label>
      <div class="hint">傾角越高，掃描得到的緯度越廣，但經過同一座哨站上空的次數越少。之後要再改很耗推進劑。</div>
      <div class="hint">把握度 中：軌道算得很準，但地表目前只有望遠鏡的資料。</div>
      <div class="pl-foot"><button class="primary" data-pl="burn">進入軌道</button></div>`)
    this.say(g.loc(voyageOf(g.planet.id).advice))
  }

  private showOrbit(): void {
    const g = this.game!, p = g.planet, alt = g.state.orbit.altKm
    this.bridge?.setInclination(this.inc)
    this.q('[data-incv]').textContent = `${this.inc}°`
    const reach = Math.min(90, this.inc + swathHalfWidth(g.tier.ship.scanSwathDeg, alt) / DEG)
    const cap = p.terrain.polarCapLat
    const cell = (ic: string, label: string, v: string, cls = '') => `<div class="pl-cell ${cls}">${icon(ic)}<span><small>${label}</small><b>${v}</b></span></div>`
    this.q('[data-orbit-info]').innerHTML = `
      ${cell('planet', '掃描得到的範圍', reach >= 89.5 ? '整顆星球' : `南北緯 ${Math.round(reach)}° 以內`)}
      ${cap < 90 ? cell('ice', `極冠（${cap}° 以上）`, reach >= cap + 4 ? '看得到' : reach > cap ? '只看得到邊緣' : '看不到', reach > cap ? '' : 'warn') : cell('ice', '極冠', '沒有')}
      ${cell('orbit', '高度與週期', `${n0(alt)} km · ${n0(period(p, alt) / 60)} 分`)}
      ${cell('dv', '之後每改 10°', `${n0(planeChangeDv(circularSpeed(p, alt), 10 * DEG))} m/s（船上 ${n0(g.shipDeltaV())}）`)}`
    this.fit()
  }

  /** The order is given: last look at the bridge, then the game's own scene takes over. */
  private async burn(): Promise<void> {
    const g = this.game!
    const cap: Speaker = captainOf(g) ?? AGI
    g.setArrivalInclination(this.inc, arrivalSpot(g))
    this.panel('')
    this.stage.free = false
    await this.play([{ set: 'bridge', shot: 'go', dur: 3.8, lines: [{ at: 0.2, who: cap, text: `傾角 ${this.inc}°，收到。全員就位，準備入軌點火。` }] }], true)
    if (this.closed) return
    await this.black()
    this.stage.stop()
    this.el.classList.add('waiting')
    await this.host.ready()
    this.close()
    this.host.arrive(this.tutorial)
  }

  // ── Film ──────────────────────────────────────────────────────────────────

  /** Run shots one after another; resolves after the last one, or when skipped. */
  private play(shots: Shot[], unskippable = false): Promise<void> {
    if ((this.skipNext || this.stage.lost) && !unskippable) {
      this.skipNext = false
      this.q('[data-pl="skip"]').hidden = true
      return Promise.resolve()
    }
    this.el.classList.add('film')
    this.q('[data-pl="skip"]').hidden = unskippable
    return new Promise(done => {
      this.film = { shots, i: -1, said: 0, cutting: false, done }
      void this.next()
    })
  }

  private async next(): Promise<void> {
    const f = this.film
    if (!f || f.cutting) return
    if (f.i + 1 >= f.shots.length) { this.endFilm(); return }
    f.cutting = true
    const first = f.i < 0
    const s = f.shots[f.i + 1]
    // Same shot already on screen (the last decision was made over it): no blink.
    const same = first && this.stage.showing === s.shot
    const go = () => {
      if (this.film !== f) return
      f.i++
      f.said = 0
      this.caption(null)
      if (!same) this.stage.show(this.setOf(s.set, s.shot), s.shot)
      s.enter?.()
    }
    try {
      if (same) go()
      else await this.cut(go, () => this.needSet(s.set, s.shot))
    } catch (e) {
      console.warn('prologue shot:', s.shot, e)
    }
    f.cutting = false
  }

  private endFilm(): void {
    const f = this.film
    if (!f) return
    this.film = null
    this.caption(null)
    this.el.classList.remove('film', 'titled')
    this.q('[data-pl="skip"]').hidden = true
    f.done()
  }

  private setOf(id: SetId, shot: string) { return shot === 'robot' && this.hull ? this.hull : id === 'space' ? this.space : id === 'cryo' ? this.cryo ?? null : this.bridge ?? null }

  /**
   * The fine models, or null when they are missing or take too long: the story then goes on, to its
   * end, with the ordinary ones.
   */
  private async models(): Promise<HeroKit | null> {
    let timer = 0
    const late = new Promise<null>(r => { timer = window.setTimeout(() => { console.warn('prologue models are late: going on without'); r(null) }, 10000) })
    const kit = await Promise.race([this.hero!, late])
    clearTimeout(timer)
    if (!kit) this.hero = Promise.resolve(null)
    return kit
  }

  /** Build what a shot needs, while the picture is black. */
  private async needSet(id: SetId, shot = ''): Promise<void> {
    if (id === 'space' && shot !== 'robot' && shot !== 'stage') return
    const kit = shot === 'stage' ? null : await this.models()
    if (id === 'cryo' && !this.cryo) {
      this.cryo = kit ? new DeckSet(kit, this.cast, this.host.low) : new CryoSet(this.host.low)
      this.cryo.onCue = c => this.host.sound(c === 'pod' ? 'unload' : 'module')
    }
    if (shot === 'robot' && !this.hull && kit?.hull && kit.robotModel) {
      this.hull = new HullSet(kit, this.cast.robot, this.host.low)
      this.hull.ark.setModules(this.blueprint().modules, false)
    }
    if (id === 'space' && shot !== 'stage') return
    if (id === 'cryo') return
    const w = await this.globe!
    if (id === 'bridge' && !this.bridge) {
      this.bridge = new BridgeSet(mapLook().orbit, kit ? { kit, cast: this.cast, low: this.host.low } : undefined)
      this.bridge.setWorld(this.game!.planet, w, this.space.sunDir, this.space.starColor)
      this.bridge.setInclination(this.inc)
    }
  }

  private black(): Promise<void> {
    this.q('.pl-fade').classList.add('on')
    return new Promise(r => setTimeout(r, 360))
  }

  /** Dip to black, change the picture, come back once it has been drawn. */
  private async cut(change: () => void, need?: () => Promise<void>): Promise<void> {
    await this.black()
    if (this.closed) return
    const slow = setTimeout(() => this.el.classList.add('waiting'), 500)
    if (need) {
      // Nothing to see: leave the whole machine to the work.
      this.stage.stop()
      await need().catch(e => console.warn('prologue set:', e))
    }
    if (this.closed) return
    try { change() } catch (e) { console.warn('prologue:', e) }
    if (this.game) this.host.warm()
    this.stage.start()
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))
    clearTimeout(slow)
    this.el.classList.remove('waiting')
    this.q('.pl-fade').classList.remove('on')
  }

  private onFrame = (t: number): void => {
    const f = this.film
    if (!f || f.i < 0 || f.cutting) return
    const s = f.shots[f.i]
    s.frame?.(t)
    while (f.said < s.lines.length && t >= s.lines[f.said].at) this.caption(s.lines[f.said++])
    if (t >= s.dur) void this.next()
  }

  private caption(l: Line | null): void {
    const box = this.q('.pl-cap')
    box.innerHTML = !l ? '' : l.who
      ? `<div class="pl-say"><div class="pl-face">${talkingFace(l.who)}</div><div><small><b>${esc(l.who.name)}</b> ${esc(l.who.role)}</small><p>${esc(l.text)}</p></div></div>`
      : `<p>${esc(l.text)}</p>`
    this.talk(box.querySelector('.pl-face'), l?.text ?? '')
    if (l?.who) this.host.sound('radio')
  }

  private talk(face: Element | null, text: string): void {
    this.anim?.destroy()
    this.anim = face ? animatePortrait(face) : null
    this.anim?.speakFor(Math.min(6000, 500 + text.length * 90))
  }

  /** The voyage's clock and how far along it is. */
  private year(y: number, total: number, name?: string): void {
    const el = this.q('.pl-year')
    if (!el.firstChild) el.innerHTML = '<div>航行第 <b class="num"></b> 年</div><div class="pl-way"><span>地球</span><i><em></em></i><span class="to"></span></div>'
    el.hidden = false
    el.querySelector('b')!.textContent = String(Math.max(1, Math.floor(y)))
    el.querySelector<HTMLElement>('em')!.style.width = `${Math.min(100, (y / total) * 100)}%`
    el.querySelector('.to')!.textContent = name ?? '目標'
  }

  private systems: { el: HTMLElement; at: number }[] = []
  /** What comes back on: this ark's own systems, in the order power reaches them. */
  private boot(g: Game): void {
    const sh = g.state.ship, c = g.caps()
    const has = (id: string) => (sh.modules ?? []).includes(id)
    const rows: [string, string][] = [
      ['主反應爐', `燃料 ${sh.reactorYears.toFixed(0)} 年`],
      ['離心環', '開始轉動'],
      ['生命維持', '艙壓恢復中'],
      ['休眠艙監控', `${n0(sh.stasis)} 名`],
      ...(sh.embryos ? [['胚胎庫', `${n0(sh.embryos)} 個`] as [string, string]] : []),
      ...(has('farm') ? [['水耕農場', '補光'] as [string, string]] : []),
      ...(c.print ? [['列印線', `×${c.print}`] as [string, string]] : []),
      ...(c.assembly ? [['機器人組裝線', `×${c.assembly}`] as [string, string]] : []),
      ['登陸艇', `${sh.landers} 艘`],
      ['導航與測繪', '鎖定目標'],
    ]
    const box = this.q('.pl-side')
    box.hidden = false
    box.innerHTML = `<h3>系統重啟</h3>${rows.map(([a, b]) => `<div class="pl-sys"><i></i><span>${a}</span><b>${b}</b></div>`).join('')}`
    this.systems = [...box.querySelectorAll<HTMLElement>('.pl-sys')].map((el, i) => ({ el, at: 1 + (i * 6.4) / rows.length }))
  }

  private bootTick(t: number): void {
    for (const s of this.systems) {
      s.el.classList.toggle('busy', t >= s.at - 0.9 && t < s.at)
      s.el.classList.toggle('on', t >= s.at)
    }
  }

  private roll(list: Speaker[]): void {
    const box = this.q('.pl-side')
    box.hidden = !list.length
    box.innerHTML = `<h3>已喚醒</h3>${list.map((p, i) => `<div class="pl-crew" style="animation-delay:${1.2 + i * 0.7}s"><div class="pl-face">${talkingFace(p)}</div><span><b>${esc(p.name)}</b><small>${esc(p.role)}</small></span></div>`).join('')}`
  }

  private reveal(p: PlanetArchetype): void {
    const box = this.q('.pl-side')
    if (!box.hidden && box.dataset.world === p.id) return
    box.hidden = false
    box.dataset.world = p.id
    box.innerHTML = `<div class="pl-name"><h2>${esc(p.name)}</h2><p>${esc(p.tagline ?? '')}</p></div>`
  }

  // ── Panels ────────────────────────────────────────────────────────────────

  private speaker(p: Speaker): string {
    return `<div class="pl-say"><div class="pl-face">${talkingFace(p)}</div><div><small><b>${esc(p.name)}</b> ${esc(p.role)}</small><p data-say></p></div></div>`
  }

  private say(text: string): void {
    const p = this.el.querySelector('[data-say]')
    if (!p) return
    p.textContent = text
    this.talk(this.el.querySelector('.pl-panel .pl-face'), text)
    this.fit()
  }

  private panel(html: string): void {
    const el = this.q('.pl-panel')
    el.innerHTML = html
    el.hidden = !html
    el.scrollTop = 0
    this.q('[data-pl="skip"]').hidden = !!html
    if (!html) this.talk(null, '')
    this.fit()
  }

  /** Centre the picture in what the panel leaves free. */
  private fit = (): void => {
    if (!this.stage) return
    const el = this.editor?.querySelector<HTMLElement>('.arkedit') ?? this.q('.pl-panel')
    const open = !!this.editor || !el.hidden
    const wide = matchMedia('(min-width: 821px)').matches
    const r = el.getBoundingClientRect()
    this.stage.setInset(open && wide ? innerWidth - r.left : 0, open && !wide ? innerHeight - r.top : 0)
  }

  private step(d: number): void {
    this.pick = (this.pick + d + this.planets.length) % this.planets.length
    this.showWorld()
  }

  private onClick = (e: MouseEvent): void => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button')
    if (!b) {
      // A tap on the film moves on to the next shot.
      if (this.film && !(e.target as HTMLElement).closest('.pl-panel')) void this.next()
      return
    }
    if (b.dataset.world) { this.pick = Number(b.dataset.world); this.showWorld(); return }
    if (b.dataset.kit) {
      this.mission = b.dataset.kit
      this.custom = null
      this.space.ark.setModules(this.blueprint().modules, true)
      this.showKit()
      return
    }
    switch (b.dataset.pl) {
      case 'back': this.close(); this.host.back(); break
      case 'quick': this.close(); this.host.quick(); break
      case 'skip': if (this.film) this.endFilm(); else this.skipNext = true; break
      case 'prev': this.step(-1); break
      case 'next': this.step(1); break
      case 'reseed': this.q<HTMLInputElement>('[data-seed]').value = randomSeed(); this.reseed(); break
      case 'toDock': void this.fitOut(); this.panel(''); break
      case 'toWorlds': this.panel(''); void this.chooseWorld(); break
      case 'refit': this.refit(); break
      case 'depart': void this.voyage(); break
      case 'burn': void this.burn(); break
    }
  }

  private seedTimer = 0
  private reseed(): void {
    this.seed = this.q<HTMLInputElement>('[data-seed]').value.trim()
    this.showWorld()
    clearTimeout(this.seedTimer)
    this.seedTimer = window.setTimeout(() => { void this.worlds.load(this.seed || 'x', id => Game.previewPlanet(this.seed || 'x', id)) }, 350)
  }

  private onInput = (e: Event): void => {
    const t = e.target as HTMLInputElement
    if (t.hasAttribute('data-seed')) this.reseed()
    else if (t.hasAttribute('data-inc')) { this.inc = Number(t.value); this.showOrbit() }
    else if (t.hasAttribute('data-tut')) this.tutorial = t.checked
  }

  private onKey = (e: KeyboardEvent): void => {
    if (this.editor || document.querySelector('.modal-bg')) return
    const typing = (e.target as HTMLElement).tagName === 'INPUT'
    if (this.film && !typing) {
      if (e.key === 'Escape') { e.preventDefault(); if (!this.q('[data-pl="skip"]').hidden) this.endFilm() }
      else if ((e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowRight') && (e.target as HTMLElement).tagName !== 'BUTTON') { e.preventDefault(); void this.next() }
    } else if (!typing && this.el.querySelector('[data-world]')) {
      if (e.key === 'ArrowLeft') this.step(-1)
      else if (e.key === 'ArrowRight') this.step(1)
    }
  }

  private close(): void {
    if (this.closed) return
    this.closed = true
    this.film = null
    this.editor?.remove()
    this.anim?.destroy()
    clearTimeout(this.seedTimer)
    this.el.removeEventListener('click', this.onClick)
    window.removeEventListener('keydown', this.onKey, true)
    window.removeEventListener('resize', this.fit)
    this.stage?.dispose()
    this.el.remove()
  }
}

/**
 * Captions over the arrival shot in the game's scene. The HUD stays away until the camera has
 * reached the view the game starts in, then fades in.
 */
export function playArrivalCine(view: SceneView, g: Game, onPull: () => void, onDone: () => void): void {
  const el = document.createElement('div')
  el.className = 'cine arrival'
  el.innerHTML = `<div class="cine-bar top"></div><div class="cine-bar bot"></div><div class="cine-fade" style="opacity:1"></div>
    <div class="cine-cap"><div class="cine-ship">${esc(g.tier.ship.name)}</div><div class="cine-phase">入軌點火</div><div class="cine-tele num">${n0(g.state.orbit.altKm)} km 停泊軌道 · 傾角 ${Math.round(g.state.orbit.inc / DEG)}°</div></div>
    <button class="cine-skip" type="button">跳過 ›</button>`
  const fade = el.querySelector<HTMLElement>('.cine-fade')!
  const skip = () => view.skipArrival()
  el.querySelector('button')!.addEventListener('click', skip)
  const keys = (e: KeyboardEvent) => {
    e.stopPropagation()
    e.preventDefault()
    if (e.type === 'keydown' && (e.key === 'Escape' || e.key === 'Enter')) skip()
  }
  window.addEventListener('keydown', keys, true)
  window.addEventListener('keyup', keys, true)
  document.body.appendChild(el)
  document.body.classList.add('cine-on')
  let raf = 0
  const tick = () => {
    const i = view.arrivalInfo
    if (!i) return
    fade.style.opacity = String(i.fade)
    raf = requestAnimationFrame(tick)
  }
  view.playArrival(() => { el.classList.add('pull'); onPull() }, () => {
    cancelAnimationFrame(raf)
    window.removeEventListener('keydown', keys, true)
    window.removeEventListener('keyup', keys, true)
    el.remove()
    document.body.classList.add('cine-in')
    document.body.classList.remove('cine-on')
    setTimeout(() => { document.body.classList.remove('cine-in'); onDone() }, 1300)
  })
  tick()
}
