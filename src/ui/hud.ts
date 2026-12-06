import type { Game } from '../sim/game'
import { RESEARCH, STOCK_NAMES, PERSON } from '../sim/game'
import type { SceneView, MapMode } from '../render/scene'
import { STOCK_KEYS, type BaseState, type Stock, type TransportPayload } from '../sim/state'
import { DEG } from '../sim/geo'
import { circularSpeed, scanQuality, swathHalfWidth } from '../sim/orbit'
import { assessSite, baseAdvice, type SiteAssessment } from '../sim/advisor'
import { Tutorial } from './tutorial'

export interface Controller {
  speedIndex: number
  setSpeed(i: number): void
  save(): void
  openMenu(): void
  openHelp(): void
  autoSlow: boolean
}

export const SPEEDS: { label: string; secPerSec: (solSec: number) => number }[] = [
  { label: '暫停', secPerSec: () => 0 },
  { label: '1 分/秒', secPerSec: () => 60 },
  { label: '10 分/秒', secPerSec: () => 600 },
  { label: '1 時/秒', secPerSec: () => 3600 },
  { label: '1 sol/秒', secPerSec: s => s },
  { label: '10 sol/秒', secPerSec: s => s * 10 },
  { label: '100 sol/秒', secPerSec: s => s * 100 },
]

type LeftTab = 'status' | 'orbit' | 'fab'
type BaseTab = 'overview' | 'build' | 'transport'

const f1 = (v: number) => v.toFixed(1)
const f0 = (v: number) => Math.round(v).toLocaleString('en-US')
const f2 = (v: number) => v.toFixed(2)
const t = (v: number) => (v >= 100 ? f0(v) : v >= 10 ? f1(v) : f2(v))
const pct = (v: number) => `${Math.round(v * 100)}%`
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

/**
 * The DOM heads-up display. Panels re-render a few times a second from game
 * state; clicks and inputs are handled by delegation via data-action and
 * data-field attributes, so re-rendering never loses a listener. Form values
 * live in this object, not in the DOM, so they survive re-renders.
 */
export class Hud {
  private leftTab: LeftTab = 'status'
  private baseTab: BaseTab = 'overview'
  private orbitForm = { alt: 450, inc: 55 }
  private reconForm = { robots: 4, crew: 2, sols: 5 }
  private outpostForm = { name: '', colonists: 8, robots: 2 }
  private transportForm: Record<string, number> = {}
  private lastLogLen = -1
  private rightKey = ''
  /** Pointer held down inside the HUD: hold re-renders so the click lands. */
  private pressing = false
  private cache = new WeakMap<HTMLElement, string>()

  private topbar: HTMLElement
  private left: HTMLElement
  private right: HTMLElement
  private mapbar: HTMLElement
  private logEl: HTMLElement
  private missionsEl: HTMLElement
  readonly tutorial: Tutorial

  constructor(root: HTMLElement, private game: Game, private view: SceneView, private ctl: Controller) {
    root.innerHTML = `
      <div id="topbar" class="panel"></div>
      <div id="left" class="panel"></div>
      <div id="right" class="panel"></div>
      <div id="mapbar" class="panel"></div>
      <div id="log" class="panel"><div class="panel-head"><h2>事件日誌</h2></div><div class="entries"></div></div>
      <div id="missions" class="panel"><div class="panel-head"><h2>進行中的任務</h2></div><div class="list"></div></div>`
    this.topbar = root.querySelector('#topbar')!
    this.left = root.querySelector('#left')!
    this.right = root.querySelector('#right')!
    this.mapbar = root.querySelector('#mapbar')!
    this.logEl = root.querySelector('#log .entries')!
    this.missionsEl = root.querySelector('#missions .list')!
    this.orbitForm.alt = Math.round(game.state.orbit.altKm)
    this.orbitForm.inc = Math.round(game.state.orbit.inc / DEG)
    this.outpostForm.name = '新曙光'
    root.addEventListener('pointerdown', () => { this.pressing = true })
    window.addEventListener('pointerup', () => setTimeout(() => { this.pressing = false }, 0))
    root.addEventListener('click', e => this.onClick(e))
    root.addEventListener('input', e => this.onInput(e))
    root.addEventListener('change', e => this.onInput(e))
    this.tutorial = new Tutorial(root, game, view, () => this.render(true))
    root.hidden = false
    this.render()
  }

  toast(text: string, kind: 'good' | 'bad' | '' = ''): void {
    const el = document.createElement('div')
    el.className = `toast ${kind}`
    el.textContent = text
    document.getElementById('toasts')!.appendChild(el)
    setTimeout(() => el.remove(), 3600)
  }

  private run(r: { ok: boolean; msg: string }, okText?: string): void {
    if (!r.ok) this.toast(r.msg, 'bad')
    else if (okText) this.toast(okText, 'good')
    this.view.markOverlayDirty()
    this.render(true)
  }

  // ── Events ──────────────────────────────────────────────────────────────

  private onInput(e: Event): void {
    const el = e.target as HTMLInputElement
    const field = el.dataset.field
    if (!field) return
    const [form, key] = field.split('.')
    const v = el.type === 'text' ? el.value : Number(el.value)
    if (form === 'orbit') (this.orbitForm as Record<string, number>)[key] = v as number
    if (form === 'recon') (this.reconForm as Record<string, number>)[key] = v as number
    if (form === 'outpost') (this.outpostForm as Record<string, number | string>)[key] = v
    if (form === 'tr') this.transportForm[key] = Math.max(0, (v as number) || 0)
    if (form === 'orbit' && el.type === 'range') this.renderLeft()
    if (form === 'tr' || form === 'recon' || form === 'outpost') this.refreshEstimates()
  }

  private onClick(e: Event): void {
    const el = (e.target as HTMLElement).closest('[data-action]') as HTMLElement | null
    if (!el) return
    const a = el.dataset.action!
    const arg = el.dataset.arg ?? ''
    const g = this.game
    const sel = this.view.selected
    switch (a) {
      case 'speed': this.ctl.setSpeed(Number(arg)); break
      case 'save': this.ctl.save(); break
      case 'menu': this.ctl.openMenu(); break
      case 'help': this.ctl.openHelp(); break
      case 'tutorial': this.tutorial.open(); break
      case 'lefttab': this.leftTab = arg as LeftTab; this.renderLeft(); break
      case 'basetab': this.baseTab = arg as BaseTab; this.renderRight(true); break
      case 'map': this.view.setMapMode(arg as MapMode); this.renderMapbar(); break
      case 'focus':
        if (arg === 'planet') this.view.setFocus({ kind: 'planet' })
        else if (arg === 'ship') this.view.setFocus({ kind: 'ship' })
        else if (sel) this.view.setFocus({ kind: 'tile', ...sel })
        this.renderMapbar()
        break
      case 'orbit': this.run(g.setOrbit(this.orbitForm.alt, this.orbitForm.inc), '軌道機動已執行'); break
      case 'probe': if (sel) this.afterLaunch(g.launchProbe(sel.col, sel.row)); break
      case 'recon': if (sel) this.afterLaunch(g.launchRecon(sel.col, sel.row, this.reconForm.robots, this.reconForm.crew, this.reconForm.sols)); break
      case 'outpost': if (sel) this.afterLaunch(g.foundOutpost(sel.col, sel.row, this.outpostForm.name || '新前哨', this.outpostForm.colonists, this.outpostForm.robots)); break
      case 'build': {
        const base = sel && g.baseAt(sel.col, sel.row)
        if (base) this.run(g.queueBuilding(base.id, arg))
        break
      }
      case 'cancel': {
        const base = sel && g.baseAt(sel.col, sel.row)
        if (base) this.run(g.cancelBuilding(base.id, Number(arg)))
        break
      }
      case 'transport': {
        const base = sel && g.baseAt(sel.col, sel.row)
        if (base) {
          const r = g.transport(base.id, this.payload())
          if (r.ok) this.transportForm = {}
          this.afterLaunch(r)
        }
        break
      }
      case 'trpreset': this.transportPreset(arg); break
      case 'advtr': this.baseTab = 'transport'; this.transportPreset(arg); break
      case 'gotosite': {
        const [col, row] = arg.split(',').map(Number)
        this.view.select({ col, row })
        this.view.setFocus({ kind: 'tile', col, row })
        this.render(true)
        break
      }
      case 'fab': { const [k, id] = arg.split(':'); this.run(g.queueFab(k as 'product' | 'facility', id), '已加入製造佇列'); break }
      case 'gotobase': {
        const b = g.state.bases.find(x => x.id === Number(arg))
        if (b) {
          this.view.select({ col: b.col, row: b.row })
          this.view.setFocus({ kind: 'tile', col: b.col, row: b.row })
          this.render(true)
        }
        break
      }
    }
  }

  private afterLaunch(r: { ok: boolean; msg: string }): void {
    this.run(r)
    if (r.ok && this.ctl.autoSlow && this.ctl.speedIndex > 2) this.ctl.setSpeed(2)
  }

  private payload(): TransportPayload {
    const f = this.transportForm
    const stock: Partial<Stock> = {}
    for (const k of STOCK_KEYS) if (f[k]) stock[k] = f[k]
    const items: Record<string, number> = {}
    if (f.reactorCore) items.reactorCore = Math.floor(f.reactorCore)
    return {
      colonists: Math.floor(f.colonists ?? 0), crew: Math.floor(f.crew ?? 0), robots: Math.floor(f.robots ?? 0),
      embryos: Math.floor(f.embryos ?? 0), stock, items,
    }
  }

  private transportPreset(kind: string): void {
    const g = this.game
    const sel = this.view.selected
    const base = sel && g.baseAt(sel.col, sel.row)
    if (!base) return
    const sh = g.state.ship
    const room = Math.max(0, base.rates.housing - g.basePopulation(base) - g.incomingPeople(base.id))
    if (kind === 'people') this.transportForm = { colonists: Math.min(room, sh.stasis, g.tier.lander.passengers), food: 0.5, oxygen: 0.5 }
    if (kind === 'build') this.transportForm = { metals: 10, polymers: 5, parts: 4, robots: 0 }
    if (kind === 'robots') this.transportForm = { robots: Math.min(sh.robots, 12), parts: 1.5 }
    if (kind === 'life') this.transportForm = { food: 3, oxygen: 3, water: 8, parts: 2 }
    if (kind === 'reactor') this.transportForm = { reactorCore: 1, metals: 4, parts: 3, polymers: 2 }
    if (kind === 'embryos') this.transportForm = { embryos: Math.min(sh.embryos, 2000), robots: 4, parts: 3 }
    if (kind === 'clear') this.transportForm = {}
    this.renderRight(true)
  }

  // ── Render ──────────────────────────────────────────────────────────────

  /** Replace an element's HTML only when it changed. */
  private set(el: HTMLElement, html: string): boolean {
    if (this.cache.get(el) === html) return false
    this.cache.set(el, html)
    el.innerHTML = html
    return true
  }

  render(force = false): void {
    if (this.pressing && !force) return
    this.renderTop()
    if (force || !this.left.contains(document.activeElement)) this.renderLeft()
    this.renderRight(force)
    this.renderMapbar(false)
    this.renderLog()
    this.renderMissions()
    this.tutorial.render()
  }

  private renderTop(): void {
    const g = this.game
    const s = g.state
    const sol = g.sol
    const hours = (sol % 1) * g.planet.dayHours
    const years = (s.t / 86400 / 365.25)
    const c = s.climate
    const wp = g.winProgress()
    const humans = g.totalHumans()
    this.set(this.topbar, `
      <div class="brand">ORBITAL PIONEERS<small>${esc(g.planet.name)}</small></div>
      <div class="clock">Sol ${Math.floor(sol)} · ${String(Math.floor(hours)).padStart(2, '0')}:${String(Math.floor((hours % 1) * 60)).padStart(2, '0')}
        <span class="muted">（地球 ${years.toFixed(2)} 年）</span></div>
      <div class="speeds">${SPEEDS.map((sp, i) => `<button data-action="speed" data-arg="${i}" class="${i === this.ctl.speedIndex ? 'active' : ''}">${sp.label}</button>`).join('')}</div>
      <div class="stats">
        <div class="stat"><b>${f1(c.temperatureK - 273.15)} °C</b><span>全球均溫</span></div>
        <div class="stat"><b>${f2(c.pressureKPa)} kPa</b><span>大氣壓</span></div>
        <div class="stat"><b>${f0(humans)}</b><span>存活人類（含休眠）</span></div>
        <div class="stat"><b class="${wp.population >= wp.target ? 'good' : ''}">${f0(wp.population)} / ${wp.target}</b><span>地面人口目標</span></div>
        <div class="stat"><b class="${wp.selfSols > 0 ? 'good' : ''}">${f0(wp.selfSols)} / ${f0(wp.targetSols)}</b><span>連續自給 sol</span></div>
      </div>
      <div class="actions">
        <button data-action="save" title="存檔到瀏覽器">存檔</button>
        <button data-action="tutorial" class="${this.tutorial.enabled ? 'active' : ''}">引導</button>
        <button data-action="help">說明</button>
        <button data-action="menu">選單</button>
      </div>`)
  }

  private renderLeft(): void {
    const tabs: [LeftTab, string][] = [['status', '飛船狀態'], ['orbit', '軌道'], ['fab', '製造與設施']]
    let body = ''
    if (this.leftTab === 'status') body = this.shipStatus()
    else if (this.leftTab === 'orbit') body = this.orbitPanel()
    else body = this.fabPanel()
    const scrollEl = this.left.querySelector('.panel-body')
    const scroll = scrollEl?.scrollTop ?? 0
    if (this.set(this.left, `
      <div class="panel-head"><h2>${esc(this.game.tier.ship.name)} · ${esc(this.game.profile.name)}</h2></div>
      <div class="tabs">${tabs.map(([k, l]) => `<button data-action="lefttab" data-arg="${k}" class="${k === this.leftTab ? 'active' : ''}">${l}</button>`).join('')}</div>
      <div class="panel-body">${body}</div>`)) this.left.querySelector('.panel-body')!.scrollTop = scroll
  }

  private shipStatus(): string {
    const g = this.game
    const sh = g.state.ship
    const T = g.tier
    const powerOk = sh.powerGen >= sh.powerUse
    const loadFrac = sh.powerUse / T.ship.reactorKw
    const crewFoodSols = sh.crew > 0 ? sh.stock.food / (sh.crew * PERSON.food) : Infinity
    return `
      <h3>反應爐與電力</h3>
      <table class="kv">
        <tr><td>反應爐輸出</td><td class="${powerOk ? '' : 'bad'}">${f0(sh.powerUse)} / ${f0(sh.powerGen)} kW</td></tr>
        <tr><td colspan="2"><div class="bar ${loadFrac > 0.9 ? 'bad' : loadFrac > 0.7 ? 'warn' : ''}"><i style="width:${Math.min(100, loadFrac * 100)}%"></i></div></td></tr>
        <tr><td>剩餘燃料</td><td class="${sh.reactorYears < 3 ? 'bad' : sh.reactorYears < 8 ? 'warn' : ''}">${f1(sh.reactorYears)} 滿功率年</td></tr>
        <tr class="sub"><td>以目前負載估計</td><td>約 ${f1(sh.reactorYears / Math.max(0.2, loadFrac))} 地球年</td></tr>
      </table>
      <h3>推進</h3>
      <table class="kv">
        <tr><td>氫推進劑（主引擎）</td><td>${t(sh.hydrogen)} t</td></tr>
        <tr><td>剩餘 Δv</td><td>${f0(g.shipDeltaV())} m/s</td></tr>
        <tr><td>甲烷液氧（登陸艇）</td><td>${t(sh.stock.methalox)} t</td></tr>
        <tr><td>總質量</td><td>${f0(g.shipMass())} t</td></tr>
      </table>
      <h3>人員與貨艙</h3>
      <table class="kv">
        <tr><td>清醒船員</td><td>${sh.crew} 人</td></tr>
        <tr class="sub"><td>累積輻射劑量</td><td>${f0(sh.crewDose)} mSv</td></tr>
        <tr><td>休眠人類</td><td>${f0(sh.stasis)}</td></tr>
        <tr><td>胚胎</td><td>${f0(sh.embryos)}</td></tr>
        <tr><td>機器人</td><td>${f0(sh.robots)}</td></tr>
        <tr><td>登陸艇</td><td>${g.landersFree()} / ${sh.landers} 待命</td></tr>
        <tr><td>探測器</td><td>${sh.probes}</td></tr>
        <tr><td>前哨登陸套件</td><td>${sh.outpostKits}</td></tr>
        <tr><td>反應爐芯</td><td>${sh.items.reactorCore ?? 0}</td></tr>
      </table>
      <h3>物資</h3>
      <table class="kv">
        ${(['metals', 'polymers', 'parts', 'water', 'food', 'oxygen'] as (keyof Stock)[]).map(k => `<tr><td>${STOCK_NAMES[k]}</td><td>${t(sh.stock[k])} t</td></tr>`).join('')}
        <tr class="sub"><td>船員食物可撐</td><td>${crewFoodSols === Infinity ? '—' : f0(crewFoodSols) + ' sol'}</td></tr>
      </table>
      <h3>環境研究</h3>
      <div class="hint">累積 <b class="num">${f1(g.state.research)}</b> 點。偵查隊與地面人員會持續累積。</div>
      ${RESEARCH.map(r => `<div class="card"><div class="title"><b>${r.name}</b><span class="badge ${g.state.unlocked.includes(r.id) ? 'good' : ''}">${g.state.unlocked.includes(r.id) ? '已解鎖' : r.at + ' 點'}</span></div><div class="desc">${r.effect}</div></div>`).join('')}
    `
  }

  private orbitPanel(): string {
    const g = this.game
    const s = g.state
    const o = s.orbit
    const v = circularSpeed(g.planet, o.altKm)
    const pv = g.previewOrbit(this.orbitForm.alt, this.orbitForm.inc)
    const changed = Math.abs(this.orbitForm.alt - o.altKm) > 0.5 || Math.abs(this.orbitForm.inc - o.inc / DEG) > 0.05
    return `
      <h3>目前軌道</h3>
      <table class="kv">
        <tr><td>高度</td><td>${f0(o.altKm)} km</td></tr>
        <tr><td>傾角</td><td>${f1(o.inc / DEG)}°</td></tr>
        <tr><td>週期</td><td>${f0(g.orbitPeriod / 60)} 分</td></tr>
        <tr><td>軌道速度</td><td>${f0(v)} m/s</td></tr>
        <tr><td>掃描帶寬</td><td>${f0(swathHalfWidth(g.tier.ship.scanSwathDeg, o.altKm) * 2 * g.planet.radiusKm)} km</td></tr>
        <tr><td>掃描解析品質</td><td>${pct(scanQuality(o.altKm))}</td></tr>
        <tr><td>已測繪地表</td><td>${pct(g.scannedFraction())}</td></tr>
        ${s.pendingPlane ? `<tr><td colspan="2" class="warn">等待通過交點執行平面變更 → ${f1(s.pendingPlane.inc / DEG)}°</td></tr>` : ''}
      </table>
      <h3>軌道機動</h3>
      <div class="row"><label>目標高度</label><span class="num">${this.orbitForm.alt} km</span></div>
      <input type="range" min="${g.planet.minOrbitKm}" max="2000" step="10" value="${this.orbitForm.alt}" data-field="orbit.alt">
      <div class="row"><label>目標傾角</label><span class="num">${this.orbitForm.inc}°</span></div>
      <input type="range" min="0" max="90" step="1" value="${this.orbitForm.inc}" data-field="orbit.inc">
      <div class="estimate">
        高度轉移 Δv ${f0(pv.dvAlt)} m/s（Hohmann）<br>
        平面變更 Δv ${f0(pv.dvInc)} m/s<br>
        需要氫 ${t(pv.prop)} t，剩 ${t(s.ship.hydrogen)} t
        ${pv.reason ? `<br><span class="bad">${pv.reason}</span>` : ''}
      </div>
      <button class="primary" data-action="orbit" ${!changed || !pv.ok ? 'disabled' : ''}>執行機動</button>
      <p class="hint">低軌道看得清楚但掃描帶窄；高軌道一次看得廣但模糊。傾角決定能看到的最高緯度：要測繪極區冰層就需要高傾角。平面變更非常昂貴，在高軌道做比較省。</p>`
  }

  private fabPanel(): string {
    const g = this.game
    const sh = g.state.ship
    const cost = (c: Partial<Stock>) => Object.entries(c).map(([k, v]) => `${STOCK_NAMES[k as keyof Stock]} ${v}`).join('、')
    const q = sh.fabQueue
    return `
      <h3>製造佇列</h3>
      ${q.length ? q.map((j, i) => {
        const d = j.kind === 'product' ? g.tier.products.find(p => p.id === j.id) : g.tier.orbital.find(f => f.id === j.id)
        return `<div class="card"><div class="title"><b>${d?.name}</b><span class="num muted">${i === 0 ? pct(j.progress) : '排隊中'}</span></div>${i === 0 ? `<div class="bar"><i style="width:${j.progress * 100}%"></i></div>` : ''}</div>`
      }).join('') : '<div class="hint">製造廠閒置中。</div>'}
      <h3>生產（放入飛船庫存）</h3>
      ${g.tier.products.map(p => `<div class="card"><div class="title"><b>${p.name}</b><button data-action="fab" data-arg="product:${p.id}">生產</button></div><div class="meta">${cost(p.cost)} · ${p.buildSols} sol</div></div>`).join('')}
      <h3>軌道設施（軌道支援路線）</h3>
      ${g.tier.orbital.map(f => {
        const have = sh.facilities.includes(f.id)
        return `<div class="card"><div class="title"><b>${f.name}</b>${have ? '<span class="badge good">運作中</span>' : `<button data-action="fab" data-arg="facility:${f.id}">建造</button>`}</div><div class="desc">${f.description}</div><div class="meta">${cost(f.cost)} · ${f.buildSols} sol · 耗電 ${f.shipPower} kW</div></div>`
      }).join('')}`
  }

  private renderRight(force = false): void {
    if (!force && this.right.contains(document.activeElement)) return
    const g = this.game
    const sel = this.view.selected
    const scrollEl = this.right.querySelector('.panel-body')
    // Keep the scroll position while looking at the same place; start at the top for a new one.
    const key = sel ? `${sel.col},${sel.row},${g.baseAt(sel.col, sel.row) ? this.baseTab : ''}` : ''
    const scroll = key === this.rightKey ? scrollEl?.scrollTop ?? 0 : 0
    this.rightKey = key
    if (!sel) {
      this.set(this.right, `<div class="panel-head"><h2>地表</h2></div><div class="panel-body">
        <div class="empty">點選星球表面的一格來查看資料、投放探測器、派遣偵查隊或建立前哨。<br><br>
        雙擊可以把鏡頭拉近到那一格。</div>
        ${this.recommendedList()}
        ${g.state.bases.length ? '<h3>基地</h3>' + g.state.bases.map(b => `<div class="card"><div class="title"><b>${esc(b.name)}</b><button data-action="gotobase" data-arg="${b.id}">前往</button></div><div class="meta">${g.basePopulation(b)} 人 · ${b.robots} 機器人 · ${b.buildings.filter(x => x.done).length} 建築</div></div>`).join('') : ''}
      </div>`)
      return
    }
    const base = g.baseAt(sel.col, sel.row)
    const head = this.tileHeader(sel.col, sel.row, !!base)
    let body = ''
    if (base) {
      const tabs: [BaseTab, string][] = [['overview', '概況'], ['build', '建造'], ['transport', '運輸']]
      body = `<div class="tabs" style="padding-left:0;margin:0 -12px 6px;padding-left:12px">${tabs.map(([k, l]) => `<button data-action="basetab" data-arg="${k}" class="${k === this.baseTab ? 'active' : ''}">${l}</button>`).join('')}</div>`
      if (this.baseTab === 'overview') body += this.baseOverview(base)
      else if (this.baseTab === 'build') body += this.baseBuild(base)
      else body += this.baseTransport(base)
    } else {
      body = this.siteSection(sel.col, sel.row) + this.tileInfo(sel.col, sel.row) + this.tileActions(sel.col, sel.row)
    }
    if (this.set(this.right, `${head}<div class="panel-body">${body}</div>`)) this.right.querySelector('.panel-body')!.scrollTop = scroll
  }

  private tileHeader(col: number, row: number, isBase: boolean): string {
    const g = this.game
    const v = g.tileView(col, row)
    const base = g.baseAt(col, row)
    return `<div class="panel-head"><h2>${base ? esc(base.name) : '地區 ' + g.tileName(col, row)}</h2>
      <div style="margin-top:4px">${isBase ? `<span class="muted">${g.tileName(col, row)}</span> ` : ''}
      ${v.surveyed ? '<span class="badge good">地面已確認</span>' : v.scan > 0 ? `<span class="badge">軌道掃描 ${pct(v.scan)}</span>` : '<span class="badge warn">未測繪</span>'}
      ${v.polarCap ? '<span class="badge">極冠</span>' : ''}</div></div>`
  }

  private recommendedList(): string {
    const rec = this.view.recommended
    if (!rec.length) return '<h3>推薦登陸地點</h3><div class="hint">先掃描一部分地表，這裡會依照飛船科技列出最適合建立基地的地點。</div>'
    return `<h3>推薦登陸地點</h3>
      <div class="hint">依目前掃描資料與第一代方舟號的需求評分，切到「登陸適性」地圖可看到金色編號。</div>
      ${rec.map((r, i) => `<div class="card"><div class="title"><b>#${i + 1} ${this.game.tileName(r.col, r.row)}</b>
        <span><span class="badge ${gradeClass(r)}">${r.grade}</span> <button data-action="gotosite" data-arg="${r.col},${r.row}">查看</button></span></div>
        <div class="meta">${r.factors.filter(f => f.value >= 0.6).map(f => f.label).join('、') || '條件普通'}${r.unknowns.length ? ' · 地面未確認' : ''}</div></div>`).join('')}`
  }

  private siteSection(col: number, row: number): string {
    const a = assessSite(this.game, col, row)
    if (!a) return ''
    const rank = this.view.recommended.findIndex(r => r.col === col && r.row === row)
    return `<h3>登陸適性 ${rank >= 0 ? `<span class="badge good">推薦 #${rank + 1}</span>` : ''}</h3>
      <div class="row" style="align-items:center"><span class="badge ${gradeClass(a)}" style="font-size:14px;padding:2px 10px">${a.grade}</span>
        <div class="bar ${a.blockers.length ? 'bad' : ''}" style="flex:1;margin-left:8px"><i style="width:${a.blockers.length ? 100 : Math.round(a.score * 100)}%"></i></div>
        <span class="num muted" style="margin-left:6px">${a.blockers.length ? '—' : Math.round(a.score * 100)}</span></div>
      <div class="hint">${a.summary}</div>
      <div class="factors">${a.factors.map(f => `<div><b>${f.label}</b> <span class="${f.value >= 0.6 ? 'good' : f.value < 0.3 ? 'warn' : ''}">${f.value >= 0.6 ? '佳' : f.value < 0.3 ? '差' : '普通'}</span><span class="muted"> · ${f.text}</span></div>`).join('')}
      ${a.blockers.map(b => `<div class="bad">✕ ${b}</div>`).join('')}</div>`
  }

  private tileInfo(col: number, row: number): string {
    const g = this.game
    const v = g.tileView(col, row)
    if (v.scan <= 0 && !v.surveyed) return '<div class="empty">這一格還沒有被軌道掃描過。<br>調整軌道讓星下點軌跡經過這裡，或直接投放探測器。</div>'
    const pm = (x: number | undefined, fmt: (n: number) => string, err: number, efmt = fmt) =>
      x === undefined ? '<span class="muted">?</span>' : v.surveyed ? fmt(x) : `${fmt(x)} <span class="muted">±${efmt(err)}</span>`
    const e = v.error
    return `<table class="kv">
      <tr><td>平均高程</td><td>${pm(v.elevationKm, n => f1(n) + ' km', e * 2)}</td></tr>
      <tr><td>坡度</td><td>${pm(v.slopeDeg, n => f1(n) + '°', e * 6)}</td></tr>
      <tr><td>水冰訊號</td><td>${pm(v.ice, pct, e * 0.35)}</td></tr>
      <tr><td>冰層深度</td><td>${v.iceDepthM === undefined ? '<span class="muted">需地面確認</span>' : f1(v.iceDepthM) + ' m'}</td></tr>
      <tr><td>金屬礦豐度</td><td>${pm(v.metal, pct, e * 0.35)}</td></tr>
      <tr><td>地表溫度</td><td>${pm(v.temperatureK, n => f0(n - 273.15) + ' °C', e * 8, n => f0(n) + ' °C')}</td></tr>
      <tr><td>地表輻射</td><td>${f2(v.radiation ?? 0)} mSv/sol</td></tr>
      <tr><td>地基承載力</td><td>${v.bearing === undefined ? '<span class="muted">需地面確認</span>' : `<span class="${v.bearing < 0.25 ? 'bad' : ''}">${pct(v.bearing)}</span>`}</td></tr>
      <tr><td>過氯酸鹽毒性</td><td>${v.toxicity === undefined ? '<span class="muted">需地面確認</span>' : `<span class="${v.toxicity > 0.75 ? 'bad' : v.toxicity > 0.5 ? 'warn' : ''}">${pct(v.toxicity)}</span>`}</td></tr>
      <tr><td>預估登陸風險</td><td class="${g.landingRisk(col, row) > 0.15 ? 'bad' : g.landingRisk(col, row) > 0.05 ? 'warn' : 'good'}">${pct(g.landingRisk(col, row))}</td></tr>
    </table>`
  }

  private tileActions(col: number, row: number): string {
    const g = this.game
    const sh = g.state.ship
    const v = g.tileView(col, row)
    const rf = this.reconForm, of = this.outpostForm
    const reconMass = rf.robots * g.cargoMass('robot') + rf.crew * 0.1
    const re = g.landerEstimate(col, row, reconMass)
    const kitMass = g.tier.outpostKit.massT + of.robots * g.cargoMass('robot')
    const oe = g.landerEstimate(col, row, kitMass)
    const sols = [3, 5, 10, 20]
    return `
      <h3>穿透式探測器</h3>
      <div class="hint">一次性，約 10% 失效。成功即取得這一格的地面真相。庫存 ${sh.probes}。</div>
      <div class="row"><button data-action="probe" ${v.surveyed || sh.probes < 1 ? 'disabled' : ''}>投放探測器</button></div>
      <h3>偵查隊</h3>
      <div class="hint">登陸艇送偵查隊下去，調查這一格與周圍 8 格並累積環境研究。船員研究較快，但會累積輻射劑量。</div>
      <div class="row"><label>機器人</label><input type="number" min="0" max="${sh.robots}" value="${rf.robots}" data-field="recon.robots"></div>
      <div class="row"><label>船員（現有 ${sh.crew}）</label><input type="number" min="0" max="${Math.max(0, sh.crew - 1)}" value="${rf.crew}" data-field="recon.crew"></div>
      <div class="row"><label>停留</label><select data-field="recon.sols">${sols.map(s => `<option value="${s}" ${s === rf.sols ? 'selected' : ''}>${s} sol</option>`).join('')}</select></div>
      <div class="estimate" data-est="recon">${this.estText(re, reconMass, false)}</div>
      <div class="row"><button data-action="recon" ${g.landersFree() < 1 ? 'disabled' : ''}>派遣偵查隊</button></div>
      <h3>建立前哨</h3>
      <div class="hint">送下一套前哨登陸套件（${g.tier.outpostKit.massT} t）：充氣居住艙（容納 ${g.tier.outpostKit.housing} 人）＋太陽能陣列。殖民者在出發時從休眠中喚醒。</div>
      <div class="row"><label>基地名稱</label><input type="text" value="${esc(of.name)}" data-field="outpost.name" style="width:120px"></div>
      <div class="row"><label>喚醒殖民者（休眠 ${f0(sh.stasis)}）</label><input type="number" min="0" max="${g.tier.outpostKit.housing}" value="${of.colonists}" data-field="outpost.colonists"></div>
      <div class="row"><label>機器人</label><input type="number" min="0" max="4" value="${of.robots}" data-field="outpost.robots"></div>
      <div class="estimate" data-est="outpost">${this.estText(oe, kitMass, false)}</div>
      <div class="row"><button class="primary" data-action="outpost" ${sh.outpostKits < 1 || g.landersFree() < 1 || v.polarCap ? 'disabled' : ''}>建立前哨（套件 ${sh.outpostKits}）</button></div>
      ${!v.surveyed ? '<div class="hint warn">這一格的地面狀況還沒確認，登陸風險包含未知的軟土與陡坡。</div>' : ''}`
  }

  private estText(e: ReturnType<Game['landerEstimate']>, mass: number, refuel: boolean): string {
    void refuel
    return `酬載 ${f1(mass)} / ${this.game.tier.lander.payloadT} t<br>
      下降燃料 ${f1(e.descentProp)} t ＋ 回程燃料 ${f1(e.ascentProp)} t${e.groundRefuel ? '（地面加注）' : ''}<br>
      登陸風險 ${pct(e.risk)}`
  }

  private refreshEstimates(): void {
    const g = this.game
    const sel = this.view.selected
    if (!sel) return
    const r = this.right.querySelector('[data-est="recon"]')
    if (r) {
      const m = this.reconForm.robots * g.cargoMass('robot') + this.reconForm.crew * 0.1
      r.innerHTML = this.estText(g.landerEstimate(sel.col, sel.row, m), m, false)
    }
    const o = this.right.querySelector('[data-est="outpost"]')
    if (o) {
      const m = g.tier.outpostKit.massT + this.outpostForm.robots * g.cargoMass('robot')
      o.innerHTML = this.estText(g.landerEstimate(sel.col, sel.row, m), m, false)
    }
    const tr = this.right.querySelector('[data-est="transport"]')
    const base = g.baseAt(sel.col, sel.row)
    if (tr && base) tr.innerHTML = this.transportEst(base)
  }

  private baseOverview(b: BaseState): string {
    const g = this.game
    const r = b.rates
    const pop = g.basePopulation(b)
    const kids = b.children.reduce((a, c) => a + c.count, 0)
    const gest = b.gestating.reduce((a, c) => a + c.count, 0)
    const powerOk = r.powerGen >= r.powerUse
    const warnings: string[] = []
    if (!powerOk) warnings.push('電力不足：工業設施降載，若連生命維持都不夠會有人凍死。')
    if (pop > r.housing) warnings.push('居住空間不足，暴露在外的人會死亡。')
    if (pop > r.shielding && pop > 0) warnings.push(`${pop - Math.min(pop, r.shielding)} 人沒有覆土屏蔽，輻射劑量偏高。`)
    if (r.inStorm) warnings.push('沙塵暴中，太陽能輸出大幅下降。')
    for (const k of ['oxygen', 'food', 'water'] as (keyof Stock)[]) {
      if (r.net[k] < 0) {
        const sols = b.stock[k] / -r.net[k]
        warnings.push(`${STOCK_NAMES[k]}淨消耗中，庫存約可撐 ${f0(sols)} sol。`)
      }
    }
    if (r.staffRatio < 1) warnings.push(`人手不足，設施只能以 ${pct(r.staffRatio)} 運轉。`)
    const broken = b.buildings.filter(x => x.broken).length
    if (broken) warnings.push(`${broken} 座設施故障，需要零件修復。`)
    const advice = baseAdvice(g, b).slice(0, 3)
    return `
      ${warnings.map(w => `<div class="card" style="border-color:var(--warn)"><span class="warn">${w}</span></div>`).join('')}
      <h3>下一步建議</h3>
      ${advice.map(a => `<div class="card advice ${a.urgent ? 'urgent' : ''}"><div class="title"><b>${a.text}</b>
        ${a.build ? `<button class="primary" data-action="build" data-arg="${a.build}">建造</button>` : a.transport ? `<button class="primary" data-action="advtr" data-arg="${a.transport}">安排運輸</button>` : ''}</div>
        <div class="desc">${a.why}</div></div>`).join('')}
      <h3>人口</h3>
      <table class="kv">
        <tr><td>成年人</td><td>${b.adults}</td></tr>
        <tr><td>孩童</td><td>${kids}</td></tr>
        <tr><td>培育中胚胎</td><td>${gest}</td></tr>
        <tr><td>庫存胚胎</td><td>${f0(b.embryos)}</td></tr>
        <tr><td>機器人</td><td>${b.robots}</td></tr>
        <tr><td>居住容量</td><td class="${pop > r.housing ? 'bad' : ''}">${pop} / ${r.housing}</td></tr>
        <tr><td>屏蔽容量</td><td>${Math.min(pop, r.shielding)} / ${r.shielding}</td></tr>
        <tr><td>平均累積劑量</td><td class="${b.dose > 500 ? 'bad' : b.dose > 250 ? 'warn' : ''}">${f0(b.dose)} mSv</td></tr>
      </table>
      <h3>電力與人力</h3>
      <table class="kv">
        <tr><td>發電 / 用電</td><td class="${powerOk ? 'good' : 'bad'}">${f0(r.powerGen)} / ${f0(r.powerUse)} kW</td></tr>
        <tr class="sub"><td>太陽能係數</td><td>${pct(r.solarFactor)}</td></tr>
        <tr><td>設施人手</td><td>${pct(r.staffRatio)}</td></tr>
        <tr><td>可用建造人力</td><td>${f1(r.labor)} 工/sol</td></tr>
      </table>
      <h3>庫存（每 sol 淨變化）</h3>
      <table class="kv">
        ${STOCK_KEYS.map(k => `<tr><td>${STOCK_NAMES[k]}</td><td>${t(b.stock[k])} t <span class="${r.net[k] < -1e-6 ? 'bad' : r.net[k] > 1e-6 ? 'good' : 'muted'}">${r.net[k] >= 0 ? '+' : ''}${r.net[k] === 0 ? '0' : Math.abs(r.net[k]) < 0.01 ? r.net[k].toFixed(4) : r.net[k].toFixed(2)}</span></td></tr>`).join('')}
        ${b.items.reactorCore ? `<tr><td>反應爐芯</td><td>${b.items.reactorCore}</td></tr>` : ''}
      </table>`
  }

  private baseBuild(b: BaseState): string {
    const g = this.game
    const cost = (c: Partial<Stock>) => Object.entries(c).map(([k, v]) => `${STOCK_NAMES[k as keyof Stock]} ${(+v!).toFixed(1).replace(/\.0$/, '')}`).join('、') || '免費'
    const queue = b.buildings.filter(x => !x.done)
    const done = new Map<string, number>()
    for (const x of b.buildings) if (x.done) done.set(x.def, (done.get(x.def) ?? 0) + 1)
    return `
      <h3>建造中</h3>
      ${queue.length ? queue.map(x => `<div class="card"><div class="title"><b>${g.buildingDef(x.def).name}</b><span><span class="num muted">${pct(x.progress)}</span> <button data-action="cancel" data-arg="${x.uid}">取消</button></span></div><div class="bar"><i style="width:${x.progress * 100}%"></i></div></div>`).join('') : '<div class="hint">沒有建造中的設施。</div>'}
      <h3>已完成</h3>
      <div class="hint">${[...done.entries()].map(([d, n]) => `${g.buildingDef(d).name}${n > 1 ? ' ×' + n : ''}`).join('、') || '—'}</div>
      <h3>可建造（材料取自基地庫存）</h3>
      ${g.buildableDefs().map(d => {
        const why = g.canBuild(b, d.id)
        const out = [
          d.power ? `${d.power > 0 ? '+' : ''}${d.power} kW` : '',
          d.solarPeakKw ? `峰值 ${d.solarPeakKw} kW` : '',
          d.housing ? `居住 ${d.housing}` : '',
          d.shielding ? `屏蔽 ${d.shielding}` : '',
          d.staff ? `人手 ${d.staff}` : '',
          d.produces ? Object.entries(d.produces).map(([k, v]) => `+${v} ${STOCK_NAMES[k as keyof Stock]}`).join(' ') : '',
          d.consumes ? Object.entries(d.consumes).map(([k, v]) => `−${v} ${STOCK_NAMES[k as keyof Stock]}`).join(' ') : '',
        ].filter(Boolean).join(' · ')
        return `<div class="card"><div class="title"><b>${d.name}</b><button data-action="build" data-arg="${d.id}" ${why ? 'disabled' : ''} title="${why}">建造</button></div>
          <div class="desc">${d.description}</div>
          <div class="meta">${cost(g.buildingCost(d))} · ${d.labor} 工</div>
          <div class="meta">${out}</div>
          ${why ? `<div class="meta warn">${why}</div>` : ''}</div>`
      }).join('')}`
  }

  private transportEst(b: BaseState): string {
    const g = this.game
    const p = this.payload()
    const mass = g.payloadMass(p)
    const e = g.landerEstimate(b.col, b.row, mass)
    const people = p.colonists + p.crew
    return `酬載 <span class="${mass > g.tier.lander.payloadT ? 'bad' : ''}">${f1(mass)} / ${g.tier.lander.payloadT} t</span> · 座位 ${people} / ${g.tier.lander.passengers}<br>
      下降燃料 ${f1(e.descentProp)} t ＋ 回程 ${f1(e.ascentProp)} t${e.groundRefuel ? '（基地加注）' : ''}<br>
      居住空間尚餘 ${Math.max(0, b.rates.housing - g.basePopulation(b) - g.incomingPeople(b.id))} 人`
  }

  private baseTransport(b: BaseState): string {
    const g = this.game
    const sh = g.state.ship
    const f = this.transportForm
    const field = (key: string, label: string, max: number, step = 1) =>
      `<div class="row"><label>${label} <span class="muted num">(${step < 1 ? t(max) : f0(max)})</span></label><input type="number" min="0" step="${step}" max="${max}" value="${f[key] ?? 0}" data-field="tr.${key}"></div>`
    return `
      <div class="hint">從飛船用登陸艇送東西下來。殖民者在出發前喚醒（成功率約 97%）。有登陸墊且基地有足夠甲烷液氧時，回程燃料由地面加注。</div>
      <h3>快速組合</h3>
      <div class="row" style="flex-wrap:wrap">
        <button data-action="trpreset" data-arg="people">殖民者</button>
        <button data-action="trpreset" data-arg="build">建材</button>
        <button data-action="trpreset" data-arg="robots">機器人</button>
        <button data-action="trpreset" data-arg="life">生命物資</button>
        <button data-action="trpreset" data-arg="reactor">反應爐芯</button>
        <button data-action="trpreset" data-arg="embryos">胚胎</button>
        <button data-action="trpreset" data-arg="clear">清空</button>
      </div>
      <h3>人員</h3>
      ${field('colonists', '喚醒殖民者', sh.stasis)}
      ${field('crew', '船員', Math.max(0, sh.crew - 1))}
      ${field('robots', '機器人', sh.robots)}
      ${field('embryos', '胚胎', sh.embryos)}
      <h3>物資（t）</h3>
      ${STOCK_KEYS.map(k => field(k, STOCK_NAMES[k], sh.stock[k], 0.5)).join('')}
      ${field('reactorCore', '反應爐芯（每個 2 t）', sh.items.reactorCore ?? 0)}
      <div class="estimate" data-est="transport">${this.transportEst(b)}</div>
      <button class="primary" data-action="transport" ${g.landersFree() < 1 ? 'disabled' : ''}>派出登陸艇</button>`
  }

  private renderMapbar(force = true): void {
    if (!force && this.mapbar.childElementCount) return
    const m = this.view.currentMapMode
    const f = this.view.currentFocus.kind
    const modes: [MapMode, string][] = [['terrain', '地形'], ['site', '登陸適性'], ['ice', '水冰'], ['metal', '金屬'], ['temperature', '溫度'], ['survey', '探勘狀態']]
    const legends: Record<MapMode, string> = {
      terrain: '暗色區域尚未被軌道掃描。黃框是任務目標，綠框是基地，橘色斑塊是沙塵暴。',
      site: '依飛船科技評估的建基地適合度：越亮越好，暗紅不可降落，金色編號是推薦地點。',
      ice: '中子能譜儀的水冰訊號：越亮越多冰。未經地面確認的數值有誤差。',
      metal: '光譜推估的金屬礦豐度：越亮越豐富。',
      temperature: '地表平均溫度：藍冷紅暖。',
      survey: '綠色是已取得地面真相的格子，其餘是軌道掃描品質。',
    }
    this.set(this.mapbar, `
      <h2>地圖模式</h2>
      <div class="btns" style="margin-top:8px">${modes.map(([k, l]) => `<button data-action="map" data-arg="${k}" class="${k === m ? 'active' : ''}">${l}</button>`).join('')}</div>
      <div class="legend">${legends[m]}</div>
      <h2 style="margin-top:10px">鏡頭</h2>
      <div class="btns" style="margin-top:8px">
        <button data-action="focus" data-arg="planet" class="${f === 'planet' ? 'active' : ''}">星球</button>
        <button data-action="focus" data-arg="ship" class="${f === 'ship' ? 'active' : ''}">飛船</button>
        <button data-action="focus" data-arg="tile" class="${f === 'tile' ? 'active' : ''}" ${this.view.selected ? '' : 'disabled'}>選取地區</button>
      </div>`)
  }

  private renderLog(): void {
    const log = this.game.state.log
    if (log.length === this.lastLogLen) return
    this.lastLogLen = log.length
    const solS = this.game.solSeconds
    this.logEl.innerHTML = log.slice(-120).map(e => `<div class="${e.level === 'info' ? '' : e.level}"><span class="t">Sol ${Math.floor(e.t / solS)}</span>${esc(e.text)}</div>`).join('')
    this.logEl.scrollTop = this.logEl.scrollHeight
  }

  private renderMissions(): void {
    const g = this.game
    const s = g.state
    const kinds = { probe: '探測器', recon: '偵查隊', outpost: '建站', transport: '運輸' }
    const phases = { descent: '下降中', surface: '地面作業', ascent: '返航中' }
    if (!s.missions.length) {
      this.set(this.missionsEl, '<div class="hint" style="padding-top:6px">沒有進行中的任務。</div>')
      return
    }
    this.set(this.missionsEl, s.missions.map(m => {
      const left = Math.max(0, m.phaseEnd - s.t)
      const lt = left > 2 * 3600 ? `${f1(left / g.solSeconds)} sol` : `${f0(left / 60)} 分`
      return `<div class="mission"><span>${kinds[m.kind]} · ${g.tileName(m.col, m.row)}</span><span class="muted">${phases[m.phase]} · ${lt}</span></div>`
    }).join(''))
  }
}

function gradeClass(a: SiteAssessment): string {
  return a.blockers.length ? 'bad' : a.grade === 'A' || a.grade === 'B' ? 'good' : a.grade === 'C' ? '' : 'warn'
}
