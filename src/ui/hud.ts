import { eventStage } from '../render/eventStage'
import { meteorView, orderMeteor, spreadStores } from '../sim/meteor'
import { answerTrouble, cancelJob, fillTank, hasRefinery, miningOpen, orderJob, pushRock, sendMiner, sendProbe, troubleNow } from '../sim/mining'
import { crisisCargo, crisisDef, evacuees, harden, sheltering } from '../sim/crisis'
import { policy, policyFx, policyOption, setPolicy, type PolicyAxis } from '../sim/policy'
import { defaultShares, leftOf, moveShare, release } from '../sim/budget'
import { budgetPanel, budgetView, regimeCard } from './economy'
import { introBody, introView } from './intro'
import { nightOk, turnSols } from '../sim/longnight'
import { introducer, unlocked, type FeatureId } from '../sim/unlock'
import { meteorCard, meteorDialog } from './meteor'
import { miningPanel, miningWaits, troubleDialog } from './mining'
import { crisisCard, crisisRow, crisisSols, crisisView, policyPanel, unprepared } from './crisis'
import { MODULES, MODULE_MAP, LINE_NAMES, fabLine } from '../data/modules'
import { BULK_KEYS } from '../sim/blueprint'
import { ROLE_INFO, FIND_INFO, reconRole, reconPreview, findAt } from '../sim/recon'
import { ROAD_RECON, launchRoadRecon, reconOrigins, roadReconPlan, solsHome } from '../sim/roadRecon'
import type { Game, UnitReport } from '../sim/game'
import { FUEL_RUN_MIN_GAIN, ITEMS, STOCK_NAMES, PERSON, fmtLatLon } from '../sim/game'
import type { SceneView, MapMode } from '../render/scene'
import { STOCK_KEYS, type BaseState, type Mission, type Stock, type TransportPayload, type SupplyRequest } from '../sim/state'
import { DEG } from '../sim/geo'
import { Terrain } from '../sim/terrain'
import { AIR_GAP_M, bigWave, forecastsWaves, seaHs, waveWindow, windowWords } from '../sim/waves'
import { MOOR_KM, currentAt, deckOf, driftPath, holdKw, moored, movePlan, seaPos, startMove, stopMove, warmth } from '../sim/ocean'
import { SITE_CLASS, fmtSlope, type SitePlan } from '../sim/localTerrain'
import { circularSpeed, scanQuality, swathHalfWidth } from '../sim/orbit'
import { assessSite, baseAdvice, type SiteAssessment } from '../sim/advisor'
import { Tutorial } from './tutorial'
import { eventDef, eventReporter, resolveEvent } from '../sim/events'
import type { Person } from '../sim/roster'
import { icon } from './icons'
import { relationsCard, sagaPanel } from './saga'
import { milestonesFor, optionalMilestone, STANDING_POPULATION, condition, conditionWord, saga, yearSols } from '../sim/saga'
import { moveYardCrew, transferToYard } from '../sim/shipyard'
import { launchRow } from './yard'
import { allWorks, arkWorks, baseWorks } from '../sim/works'
import { SHELTER_NAME, setupLeft, setupProgress, setupSols, waitsFor } from '../sim/setup'
import { runningCount, worksList, worksStrip } from './works'
import { launchWeather, outpostWeather, weatherCard, heatLegend, weatherPill } from './weather'
import { cleanPanels, surfaceTemp } from '../sim/weather'
import type { StudyId } from '../data/studies'
import { chooseStudy, studyDef } from '../sim/research'
import { nextDialog } from './nextgen'
import { answerNext, toggleScope, type NextScope } from '../sim/nextgen'
import { studyDialog, studyInPolicy, studyRow, studyWaits } from './study'
import { playArkCine } from './arkCine'
import { confirmLanding } from './landing'
import { landArk } from '../sim/landing'
import { face, talkingFace } from './faces'
import { AGI, AGI_NAME } from '../data/agi'
import { agiIcon, agiLook, agiNote } from './agi'
import { forecastDelivery, forecastOutpost, forecastProbe, forecastRecon, forecastRescue, forecastRoadRecon, forecastStores, forecastStorm } from '../sim/forecast'
import { forecastReserve } from '../sim/stormreserve'
import { animatePortrait, type PortraitAnimator } from '../portrait/animate'
import { COMM_ELEV, LAND_ELEV, OFFLINE_ROBOT_EFF, agiCut, contactVia, hasRelaySat, hasTower, nextPass } from '../sim/comms'
import {
  OVERLAND, ROUTE, baseSpecialty, buildRoute, canBuildRoute, fmtBag, launchPioneers, migrate, pioneerOrigins, pioneerPlan,
  lineEfficiency, routeBetween, routeCost, routesOf, tileKm, tileSpecialty,
} from '../sim/network'
import {
  ANNEX_SLOTS, CATEGORIES, LEVELS, abandonAnnex, annexAt, annexBuildings, annexCandidates, annexName, annexPlan, annexTitle, canAnnex,
  findAnnex, haulLoss, levelDef, levelOf, lockReason, nextLevelNeeds, startAnnex, unlockedAt,
} from '../sim/hinterland'
import type { BuildCategory, BuildingDef } from '../data/types'
import type { SfxId } from '../audio/sfx'

export interface Controller {
  speedIndex: number
  setSpeed(i: number): void
  save(): void
  openMenu(): void
  openHelp(): void
  /** Open the second ark's departure dialog. */
  depart(): void
  /** Background music on (volume above zero) / toggle it. */
  readonly musicOn: boolean
  toggleMusic(): void
  /** Drop to 1 min/s while a crew report is on screen (restored when it closes). */
  autoSlow: boolean
  /** Play a sound effect (src/audio/sfx.ts). */
  sound(id: SfxId): void
}

/** Speed used while a crew report is showing. */
const REPORT_SPEED = 1
/** How long a notice stays in the map feed before it has faded out, ms. */
const FEED_LIFE_MS = 9000
/** A queued report waiting for the comm card. */
interface QueuedReport { p: Person; lines: string[]; level: UnitReport['level']; merge?: string }

export const SPEEDS: { label: string; secPerSec: (solSec: number) => number }[] = [
  { label: '暫停', secPerSec: () => 0 },
  { label: '1 分/秒', secPerSec: () => 60 },
  { label: '10 分/秒', secPerSec: () => 600 },
  { label: '1 時/秒', secPerSec: () => 3600 },
  { label: '1 sol/秒', secPerSec: s => s },
  { label: '10 sol/秒', secPerSec: s => s * 10 },
  { label: '100 sol/秒', secPerSec: s => s * 100 },
]

type LeftTab = 'status' | 'orbit' | 'fab' | 'requests' | 'policy' | 'mining' | 'saga'
type BaseTab = 'overview' | 'build' | 'grow' | 'network'
/** The ark's 製造 tab shows one of these at a time. */
type FabView = 'make' | 'sat' | 'module'
type Drawer = 'left' | 'right' | 'log' | 'missions'
/** Narrow screens (phones, small tablets in portrait) use the dock + drawer layout. */
const PHONE_QUERY = '(max-width: 820px), (max-height: 500px)'
type DialogKind = 'probe' | 'recon' | 'outpost' | 'transport' | 'build' | 'request' | 'event' | 'rescue' | 'storm' | 'stormnew' | 'pioneer' | 'migrate' | 'airlift' | 'uplift' | 'crisis' | 'meteor' | 'mining' | 'budget' | 'intro' | 'study' | 'next'

/** Dialogs the game opens on its own announce themselves; the rest just open. */
const DIALOG_SOUND: Partial<Record<DialogKind, SfxId>> = { event: 'event', request: 'request', rescue: 'alarm', storm: 'alarm', stormnew: 'storm', crisis: 'alarm', meteor: 'alarm', mining: 'event', intro: 'event', study: 'event', next: 'event' }

/** How long the player watches a meteorite strike before the report comes up. */
const STRIKE_MS = 3200

/** Trades in the order they are most use to a recon team. */
const RECON_RANK = (role: string): number => ['geo', 'pilot', 'med', 'chem', 'eng'].indexOf(reconRole(role) ?? '') + 1 || 9

const f1 = (v: number) => v.toFixed(1)
const f0 = (v: number) => Math.round(v).toLocaleString('en-US')
const f2 = (v: number) => v.toFixed(2)
const t = (v: number) => (v >= 100 ? f0(v) : v >= 10 ? f1(v) : f2(v))
const pct = (v: number) => `${Math.round(v * 100)}%`
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

/**
 * One cell of a compact stat grid: icon, a small name label and the value. An optional
 * explanation shows in a popover (hover, or tap on touch).
 */
function st(ic: string, name: string, value: string, o: { cls?: string; tip?: string; sub?: string; wide?: boolean } = {}): string {
  return `<div class="st${o.wide ? ' wide' : ''}" data-tip="${esc(name)}${o.tip ? '|' + esc(o.tip) : ''}">${icon(ic)}<span><i class="lbl">${esc(name)}</i><b class="${o.cls ?? ''}">${value}</b>${o.sub ? `<small>${o.sub}</small>` : ''}</span></div>`
}
/** Where a side panel shows a region's weather, or every outpost's (filled in by setPanel). */
const weatherSlot = (at?: { col: number; row: number }) => `<div class="wxslot"${at ? ` data-at="${at.col},${at.row}"` : ''}></div>`
/** What a waiting lander is waiting out. */
/** Can this recon team be called back now? One on the road can turn round at any time. */
const canRecall = (m: Mission) => m.kind === 'recon' && (m.road ? m.phase !== 'return' : m.phase === 'surface' && !m.stormHold)
const holdName = (m: { wxHold?: string }) => m.wxHold ?? '沙塵暴'
const grid = (cells: string[]) => `<div class="sg">${cells.join('')}</div>`
const STOCK_ICON: Record<string, string> = { metals: 'metals', polymers: 'polymers', parts: 'parts', water: 'water', food: 'food', oxygen: 'oxygen', methalox: 'methalox' }

/**
 * The DOM heads-up display. Panels re-render a few times a second from game
 * state; clicks and inputs are handled by delegation via data-action and
 * data-field attributes, so re-rendering never loses a listener. Form values
 * live in this object, not in the DOM, so they survive re-renders.
 */
export class Hud {
  private leftTab: LeftTab = 'status'
  /** The mining trouble already put to the player (closing the dialog leaves it in the 採礦 tab). */
  private snagShown?: object
  private navOpen = false
  private baseTab: BaseTab = 'overview'
  private buildCat: BuildCategory = 'living'
  /** Hinterland region waiting for a second tap to confirm giving it up. */
  private dropArm = -1
  /** The relocation waiting for a second tap, `base:col,row`. */
  private moveArm = ''
  private fabView: FabView = 'make'
  /** Panel sections the player unfolded (they start folded). */
  private unfolded = new Set<string>()
  /** The mission list on the desktop map is unfolded (remembered per browser). */
  private listOpen = true
  /** Places whose waiting construction is listed too, and the item whose ✕ was pressed once. */
  private queueOpen = new Set<string>()
  private workArm = ''
  private orbitForm = { alt: 450, inc: 55 }
  private reconForm = { robots: 4, crew: 2, sols: 5, ids: [] as number[], origin: 0 }
  private outpostForm = { name: '', colonists: 8, robots: 2 }
  private transportForm: Record<string, number> = {}
  private pioneerForm = { origin: 0, adults: 4, robots: 1, name: '' }
  /** Migration and airlift between bases: people, robots and cargo. */
  private moveForm: Record<string, number> = {}
  private upForm: Record<string, number> = {}
  private lastLogLen = -1
  private logSeenInit = false
  private rightKey = ''
  private dlgFace: PortraitAnimator | null = null
  private dlgSaid = ''
  /** Floating "comm" card over the main view: the reporting crew member, big, talking. */
  private commEl!: HTMLElement
  private commFace: PortraitAnimator | null = null
  private commTimer = 0
  private lastReport: { p: Person; text: string } | null = null
  /** Crew reports from the focused unit waiting their turn on the comm card. */
  private reportQueue: QueuedReport[] = []
  /** Speed to go back to when the reports are over (null: we didn't slow time). */
  private slowPrev: number | null = null
  private reportFocus = ''
  /** The card on screen is the status line shown on focus: a fresh report replaces it. */
  private commIsStatus = false
  /** Milestones waiting for the notice slot (the comm card), shown one at a time, never over a dialog. */
  private msQueue: { id?: string; name: string; text: string }[] = []
  private commMs: { id?: string; name: string; text: string } | null = null
  private commShownAt = 0
  private dialog: { kind: DialogKind; col: number; row: number; prevSpeed: number; defId?: string; reqId?: number; evId?: number; outcome?: string } | null = null
  private dlgEl!: HTMLElement
  /** Pointer held down inside the HUD: hold re-renders so the click lands. */
  private pressing = false
  /** Phone layout: which panel is open as a bottom drawer. */
  private drawer: Drawer | null = null
  private topMenu = false
  /** Desktop: which side drawers are open, and which are pinned to stay open (remembered per browser). */
  private open = { left: false, right: false }
  private pin = { left: false, right: false }
  private hoverEl!: HTMLElement
  private hoverKey = ''
  private nextCache: { t: number; html: string } = { t: -1, html: '' }
  private root: HTMLElement
  private dock!: HTMLElement
  private cache = new WeakMap<HTMLElement, string>()

  private topbar: HTMLElement
  private left: HTMLElement
  private right: HTMLElement
  private mapbar: HTMLElement
  private logEl: HTMLElement
  private missionsEl: HTMLElement
  private unitsEl: HTMLElement
  private wxEl: HTMLElement
  private goalEl: HTMLElement
  private crisisEl: HTMLElement
  /** The countdown card, recomputed at most twice a second (readiness is not free). */
  private crisisAt = -1
  /** When a meteorite struck, real time; 0 = none being shown. */
  private strikeAt = 0
  private feedEl: HTMLElement
  /** The goal card is expanded (remembered per browser). */
  private goalOpen = true
  /** Desktop: the full event log is open (otherwise only the recent-notice feed shows). */
  private logOpen = false
  /** When each log entry was first seen (real time, ms), for the fading feed; entries present at load count as old. */
  private logSeen = new WeakMap<object, number>()
  private lastLogEntry: object | null = null
  readonly tutorial: Tutorial

  constructor(root: HTMLElement, private game: Game, private view: SceneView, private ctl: Controller) {
    agiLook.gen = game.state.agi?.gen ?? 1
    root.innerHTML = `
      <div id="topbar" class="panel"></div>
      <div id="left" class="panel"><div class="dctl"></div><div class="pc"></div></div>
      <div id="right" class="panel"><div class="dctl"></div><div class="pc"></div></div>
      <div id="dtabs"></div>
      <div id="hovercard" class="panel" hidden></div>
      <div id="mapnav"></div>
      <div id="units" class="panel"></div>
      <div id="wxpill" hidden></div>
      <div id="log" class="panel collapsed"><div class="panel-head"><h2>事件日誌</h2><button class="logclose" data-action="logtoggle" data-tip="收起日誌|只在地圖上留下最新的幾則通知">收起</button></div><div class="entries"></div>
        <div class="feed" data-action="logtoggle"></div><button class="logbtn" data-action="logtoggle" data-tip="事件日誌|打開完整的事件紀錄">${icon('clock')}<span>日誌</span></button></div>
      <div id="tl"><div id="goal" class="panel"></div><div id="crisis" class="panel" hidden></div>
      <div id="missions" class="panel"><div class="panel-head" data-action="listtoggle"></div><div class="list"></div></div></div>
      <nav id="dock"></nav>`
    this.root = root
    this.dock = root.querySelector('#dock')!
    this.topbar = root.querySelector('#topbar')!
    this.left = root.querySelector('#left .pc')!
    this.right = root.querySelector('#right .pc')!
    this.hoverEl = root.querySelector('#hovercard')!
    try { const p = JSON.parse(localStorage.getItem('op-pin') ?? '{}'); this.pin = { left: !!p.left, right: !!p.right } } catch { /* storage off */ }
    this.open = { ...this.pin }
    this.mapbar = root.querySelector('#mapnav')!
    this.logEl = root.querySelector('#log .entries')!
    this.missionsEl = root.querySelector('#missions .list')!
    this.unitsEl = root.querySelector('#units')!
    this.wxEl = root.querySelector('#wxpill')!
    this.goalEl = root.querySelector('#goal')!
    this.crisisEl = root.querySelector('#crisis')!
    this.feedEl = root.querySelector('#log .feed')!
    try { this.goalOpen = localStorage.getItem('op-goal-open') !== '0'; this.listOpen = localStorage.getItem('op-list-open') !== '0' } catch { /* storage off */ }
    this.orbitForm.alt = Math.round(game.state.orbit.altKm)
    this.orbitForm.inc = Math.round(game.state.orbit.inc / DEG)
    this.outpostForm.name = '新曙光'
    root.addEventListener('pointerdown', () => { this.pressing = true })
    window.addEventListener('pointerup', () => setTimeout(() => { this.pressing = false }, 0))
    root.addEventListener('click', e => this.onClick(e))
    root.addEventListener('input', e => this.onInput(e))
    root.addEventListener('change', e => this.onInput(e))
    this.tutorial = new Tutorial(root, game, view, () => this.render(true))
    // Desktop: the guide, the goal card and the mission list stack in the map's top-left corner.
    root.querySelector('#tl')!.prepend(root.querySelector('#tutorial')!)
    this.dlgEl = document.createElement('div')
    this.dlgEl.className = 'dlg-bg'
    this.dlgEl.hidden = true
    root.appendChild(this.dlgEl)
    this.dlgEl.addEventListener('click', e => { if (e.target === this.dlgEl) this.closeDialog() })
    this.commEl = document.createElement('div')
    this.commEl.className = 'comm'
    this.commEl.hidden = true
    root.appendChild(this.commEl)
    this.commEl.addEventListener('click', e => {
      e.stopPropagation()
      // A milestone card links to the long-arc tab.
      if ((e.target as HTMLElement).closest('[data-ms="saga"]')) { this.leftTab = 'saga'; this.renderLeft(); this.showDrawer('left') }
      this.hideComm()
      this.pumpReports()
    })
    this.installTooltip(root)
    root.hidden = false
    this.render()
    if (!this.phone) this.applyDesk()
  }

  /** True when the phone layout (bottom dock and drawers) is in use. */
  get phone(): boolean {
    return matchMedia(PHONE_QUERY).matches
  }

  /** Open one panel as a drawer on the phone layout (no-op on desktop). */
  showDrawer(d: Drawer | null): void {
    if (!this.phone) {
      // Desktop: the side panels are drawers over the map. Null closes the ones not pinned.
      if (d === null) { this.open.left = this.pin.left; this.open.right = this.pin.right }
      else if (d === 'left' || d === 'right') this.open[d] = true
      else return
      this.applyDesk()
      return
    }
    this.drawer = d
    if (d) this.root.dataset.drawer = d
    else delete this.root.dataset.drawer
    if (d === 'log') this.lastLogLen = -1
    this.renderDock()
    if (d === 'right') this.renderRight(true)
    this.shiftView()
  }

  /** Desktop drawer state onto the page: classes for CSS, the tabs, the pin buttons and the camera shift. */
  private applyDesk(): void {
    const c = this.root.classList
    c.toggle('lo', this.open.left)
    c.toggle('ro', this.open.right)
    this.renderDeskCtl()
    if (this.open.right) this.renderRight(true)
    if (this.open.left) this.renderLeft()
    this.shiftView()
  }

  /** The pin and close buttons on each drawer, and the tabs that reopen closed ones. */
  private renderDeskCtl(): void {
    for (const side of ['left', 'right'] as const) {
      const el = this.root.querySelector<HTMLElement>(`#${side} .dctl`)!
      const pinned = this.pin[side]
      this.set(el, `<button class="${pinned ? 'active' : ''}" data-action="dpin" data-arg="${side}" data-tip="${pinned ? '取消釘選' : '釘選'}|${pinned ? '點地圖空白處或按 Esc 時會收起' : '一直開著，不會自動收起'}" aria-label="釘選">${icon('pin')}</button><button data-action="dclose" data-arg="${side}" data-tip="收起|按 Esc 或點地圖空白處也會收起" aria-label="收起">✕</button>`)
    }
    const g = this.game
    const nReq = g.state.requests?.length ?? 0
    const sel = this.view.selected
    const base = sel && g.baseAt(sel.col, sel.row)
    this.set(this.root.querySelector<HTMLElement>('#dtabs')!, `
      ${this.open.left ? '' : `<button class="lt" data-action="dopen" data-arg="left" data-tip="${esc(g.tier.ship.name)}|狀態、軌道、製造、請求、方針、主線">${icon('ship')}<span>方舟</span>${nReq ? `<i>${nReq}</i>` : ''}</button>`}
      ${this.open.right ? '' : `<button class="rt" data-action="dopen" data-arg="right" data-tip="${base ? '基地' : sel ? '地區' : '地表'}|${base ? esc(base.name) : sel ? g.tileName(sel.col, sel.row) : '推薦登陸地點與基地列表'}">${icon(base ? 'house' : 'target')}<span>${base ? '基地' : sel ? '地區' : '地表'}</span></button>`}`)
  }

  /** Phone: keep what the camera looks at in the strip of map left above (or beside) an open drawer. */
  private shiftView(): void {
    requestAnimationFrame(() => {
      if (!this.phone) {
        // Desktop: centre the planet in the map left between open drawers.
        const w = (side: 'left' | 'right') => (this.open[side] ? this.root.querySelector<HTMLElement>(`#${side}`)!.offsetWidth + 10 : 0)
        this.view.setViewShift(Math.round((w('right') - w('left')) / 2), 0)
        return
      }
      const el = this.drawer ? this.root.querySelector<HTMLElement>(`#${this.drawer}`) : null
      const r = el?.getBoundingClientRect()
      if (!r || !r.width) { this.view.setViewShift(0, 0); return }
      const W = window.innerWidth, H = window.innerHeight
      // A drawer along the bottom covers the lower part; in landscape it sits on the right.
      if (r.top > H * 0.25) this.view.setViewShift(0, Math.round((H - r.top) / 2))
      else this.view.setViewShift(Math.round((W - r.left) / 2), 0)
    })
  }

  private renderDock(): void {
    const g = this.game
    const sel = this.view.selected
    const base = sel && g.baseAt(sel.col, sel.row)
    const pending = (g.state.requests?.length ?? 0) + (g.state.events?.length ?? 0)
    const item = (k: Drawer, ic: string, label: string, badge = '') =>
      `<button data-action="drawer" data-arg="${k}" class="${this.drawer === k ? 'active' : ''}">${icon(ic)}<span>${label}</span>${badge ? `<i>${badge}</i>` : ''}</button>`
    this.set(this.dock, [
      item('left', 'ship', '方舟號'),
      item('right', base ? 'house' : 'target', base ? '基地' : sel ? '地區' : '地表'),
      item('missions', 'lander', '任務', String(g.state.missions.length + runningCount(allWorks(g)) || '')),
      item('log', 'clock', '日誌', pending ? '!' : ''),
    ].join(''))
  }

  toast(text: string, kind: 'good' | 'bad' | '' = ''): void {
    const el = document.createElement('div')
    el.className = `toast ${kind}`
    el.textContent = text
    if (kind === 'bad') this.ctl.sound('deny')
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
    if (form === 'recon') (this.reconForm as unknown as Record<string, number>)[key] = v as number
    if (form === 'outpost') (this.outpostForm as Record<string, number | string>)[key] = v
    if (form === 'tr') this.transportForm[key] = Math.max(0, (v as number) || 0)
    if (form === 'pio') (this.pioneerForm as Record<string, number | string>)[key] = key === 'name' ? v : Math.max(0, (v as number) || 0)
    if (form === 'mv') this.moveForm[key] = Math.max(0, (v as number) || 0)
    if (form === 'up') { this.upForm[key] = Math.max(0, (v as number) || 0); const e = this.dlgEl.querySelector('[data-est="uplift"]'); if (e) e.innerHTML = this.upliftEst() }
    if (form === 'pio' || form === 'mv') this.refreshNetEst()
    if (form === 'orbit' && el.type === 'range') this.renderLeft()
    // Another outpost has other people and robots: pick a new team there.
    if (field === 'recon.origin') { this.pickRecon(); this.renderDialog(); return }
    if (form === 'tr' || form === 'recon' || form === 'outpost') this.refreshEstimates()
  }

  private onClick(e: Event): void {
    const el = (e.target as HTMLElement).closest('[data-action]') as HTMLElement | null
    if (!el) return
    const a = el.dataset.action!
    const arg = el.dataset.arg ?? ''
    const g = this.game
    const sel = this.view.selected
    if (this.topMenu && a !== 'topmenu' && a !== 'speed') { this.topMenu = false; this.renderTop() }
    switch (a) {
      case 'speed': this.cancelReportSlow(); this.ctl.setSpeed(Number(arg)); break
      case 'drawer': this.showDrawer(this.drawer === arg ? null : (arg as Drawer)); break
      case 'dopen': this.showDrawer(arg as Drawer); break
      case 'dclose': { const k = arg as 'left' | 'right'; this.open[k] = false; this.pin[k] = false; this.savePins(); this.applyDesk(); break }
      case 'dpin': { const k = arg as 'left' | 'right'; this.pin[k] = !this.pin[k]; this.open[k] = true; this.savePins(); this.applyDesk(); break }
      case 'next': this.doNext(arg); break
      case 'topmenu': this.topMenu = !this.topMenu; this.renderTop(); break
      case 'save': this.ctl.save(); break
      case 'menu': this.ctl.openMenu(); break
      case 'help': this.ctl.openHelp(); break
      case 'music': this.ctl.toggleMusic(); break
      case 'tutorial': this.tutorial.open(); break
      case 'lefttab': this.leftTab = arg as LeftTab; this.renderLeft(); this.left.querySelector('.panel-body')?.scrollTo(0, 0); if (!this.phone && !this.open.left) this.showDrawer('left'); break
      case 'logtoggle':
        if (this.phone) { this.showDrawer(this.drawer === 'log' ? null : 'log'); break }
        this.logOpen = !this.logOpen
        this.root.querySelector('#log')!.classList.toggle('collapsed', !this.logOpen)
        this.lastLogEntry = null
        this.renderLog()
        break
      case 'goaltoggle':
        this.goalOpen = !this.goalOpen
        try { localStorage.setItem('op-goal-open', this.goalOpen ? '1' : '0') } catch { /* storage off */ }
        this.renderGoal()
        break
      case 'listtoggle': if (!this.phone) this.openList(!this.listOpen); break
      case 'workslist':
        if (this.phone) { this.showDrawer('missions'); break }
        this.openList(true)
        this.missionsEl.parentElement!.animate([{ filter: 'brightness(1.8)' }, { filter: 'none' }], 700)
        break
      case 'workmore': if (!this.queueOpen.delete(arg)) this.queueOpen.add(arg); this.renderMissions(); break
      case 'workgo':
        if (arg.startsWith('b:')) { this.baseTab = 'build'; this.focusUnit(arg); break }
        this.leftTab = arg === 'ship' ? 'fab' : 'saga'
        this.renderLeft()
        this.showDrawer('left')
        break
      case 'workx': {
        // Two presses: calling off a site costs half its materials.
        if (this.workArm !== arg) { this.workArm = arg; this.renderMissions(); break }
        this.workArm = ''
        const [place, key] = arg.split('|')
        const b = g.state.bases.find(x => `b:${x.id}` === place)
        const w = b && baseWorks(g, b).find(x => x.key === key)
        if (b && w?.plan) { g.unplanBuilding(b.id, w.plan); this.render(true) }
        else if (b && w?.uid !== undefined) this.run(g.cancelBuilding(b.id, w.uid), `已取消${w.name}`)
        else this.renderMissions()
        break
      }
      case 'fabview': this.fabView = arg as FabView; this.renderLeft(); break
      case 'fold':
        if (!this.unfolded.delete(arg)) this.unfolded.add(arg)
        this.renderRight(true)
        break
      case 'basetab': this.baseTab = arg as BaseTab; this.renderRight(true); break
      case 'map': this.view.setMapMode(arg as MapMode); this.navOpen = false; this.renderMapbar(); break
      case 'layers': this.navOpen = !this.navOpen; this.renderMapbar(); break
      case 'focus':
        if (arg === 'planet') this.view.setFocus({ kind: 'planet' })
        else if (arg === 'ship') { this.focusUnit('ship'); break }
        else if (arg === 'topdown') this.view.toggleTopDown()
        else if (sel) {
          // An outpost is looked at from an angle; any other region from straight above.
          const b = g.baseAt(sel.col, sel.row)
          if (b) { this.focusUnit(`b:${b.id}`); break }
          this.view.setFocus({ kind: 'tile', ...sel })
        }
        this.renderMapbar()
        break

      case 'orbit': this.run(g.setOrbit(this.orbitForm.alt, this.orbitForm.inc), '軌道機動已執行'); break
      case 'dlg': if (sel) this.openDialog(arg as DialogKind, sel.col, sel.row); break
      case 'dlgclose': this.closeDialog(); break
      case 'probe': { const d = this.dialog; if (d) this.launch(g.launchProbe(d.col, d.row)); break }
      case 'rescue': { const d = this.dialog; if (d?.reqId !== undefined) this.launch(g.launchRescue(d.reqId)); break }
      case 'recall': {
        const id = this.dialog?.kind === 'storm' ? this.dialog.reqId : Number(arg)
        if (id !== undefined) this.launch(g.recallRecon(id))
        break
      }
      case 'stormnotify':
        g.state.stormNotify = arg as 'all' | 'near' | 'off'
        if (this.dialog?.kind === 'stormnew') this.closeDialog()
        this.renderLeft()
        break
      case 'stormlook': {
        const d = this.dialog
        if (d) {
          // Back off far enough to frame the whole storm.
          const o = g.state.stormObs?.find(x => x.id === d.reqId)
          const height = o?.global ? 2.4 : Math.max(0.35, Math.min(2.4, (o?.radius ?? 0.3) * 2.6))
          this.closeDialog()
          this.view.select({ col: d.col, row: d.row })
          this.view.setFocus({ kind: 'tile', col: d.col, row: d.row, height })
        }
        break
      }
      case 'buildroute': {
        const base = sel && g.baseAt(sel.col, sel.row)
        if (base) this.run(buildRoute(g, base.id, Number(arg)))
        this.renderRight(true)
        break
      }
      case 'routeauto': {
        const r = g.state.routes?.find(x => x.id === Number(arg))
        if (r) { r.auto = r.auto === false; this.renderRight(true) }
        break
      }
      case 'movedlg': case 'liftdlg': {
        if (sel) this.openDialog(a === 'movedlg' ? 'migrate' : 'airlift', sel.col, sel.row, { reqId: Number(arg) })
        break
      }
      case 'pioneer': {
        const d = this.dialog
        const f = this.pioneerForm
        if (d) this.launch(launchPioneers(g, f.origin, d.col, d.row, f.name, f.adults, f.robots))
        break
      }
      case 'migrate': {
        const d = this.dialog
        const from = d && g.baseAt(d.col, d.row)
        if (from && d.reqId !== undefined) this.launch(migrate(g, from.id, d.reqId, this.moveForm.colonists ?? 0, this.moveForm.robots ?? 0))
        break
      }
      case 'airlift': {
        const d = this.dialog
        const from = d && g.baseAt(d.col, d.row)
        if (from && d.reqId !== undefined) this.launch(g.launchAirlift(from.id, d.reqId, this.movePayload()))
        break
      }
      case 'requp': case 'reqdown': g.moveRequest(Number(arg), a === 'requp' ? -1 : 1); this.renderLeft(); break
      case 'reqopen': {
        const r = g.state.requests?.find(x => x.id === Number(arg))
        const b = r && g.state.bases.find(x => x.id === r.baseId)
        if (r && b) { this.view.select({ col: b.col, row: b.row }); this.openDialog('request', b.col, b.row, { reqId: r.id }) }
        break
      }
      case 'reqpopups': g.state.requestPopups = g.state.requestPopups === false; this.renderLeft(); break
      case 'rescuedlg': {
        const st = g.state.stranded?.find(x => x.id === Number(arg))
        if (st) { this.view.select({ col: st.col, row: st.row }); this.openDialog('rescue', st.col, st.row, { reqId: st.id }) }
        break
      }
      case 'recon': { const d = this.dialog, f = this.reconForm; if (d) this.launch(g.state.ship.landed ? launchRoadRecon(g, f.origin, d.col, d.row, f.robots, f.ids, f.sols) : g.launchRecon(d.col, d.row, this.reconForm.robots, this.reconForm.ids.length, this.reconForm.sols, this.reconForm.ids)); break }
      case 'reconcrew': {
        const id = Number(arg), ids = this.reconForm.ids
        const i = ids.indexOf(id)
        if (i >= 0) ids.splice(i, 1)
        else if (ids.length < this.reconSeats()) ids.push(id)
        this.renderDialog()
        break
      }
      case 'outpost': { const d = this.dialog; if (d) this.launch(g.foundOutpost(d.col, d.row, this.outpostForm.name, this.outpostForm.colonists, this.outpostForm.robots)); break }
      case 'dlgbuild': if (sel) this.openDialog('build', sel.col, sel.row, { defId: arg }); break
      case 'buildgo': {
        const d = this.dialog
        const base = d && g.baseAt(d.col, d.row)
        if (base && d.defId) this.launch(g.queueBuilding(base.id, d.defId))
        break
      }
      case 'buildplan': {
        const d = this.dialog
        const base = d && g.baseAt(d.col, d.row)
        if (base && d.defId) { g.planBuilding(base.id, d.defId); this.launch({ ok: true, msg: '' }); this.toast('已排入計畫，材料到齊就會開工。', 'good') }
        break
      }
      case 'buildship': {
        const d = this.dialog
        const base = d && g.baseAt(d.col, d.row)
        if (base && d.defId) {
          const r = g.transport(base.id, this.payload())
          if (r.ok) { g.planBuilding(base.id, d.defId); this.transportForm = {} }
          this.launch(r)
        }
        break
      }
      case 'reqsend': case 'reqlater': case 'reqno': {
        const d = this.dialog
        const base = d && g.baseAt(d.col, d.row)
        if (!d || d.reqId === undefined || !base) break
        const id = d.reqId
        if (a === 'reqsend') {
          const req = g.state.requests?.find(x => x.id === id)
          const r = req?.kind === 'fuel' ? g.fuelRun(base.id) : g.transport(base.id, this.payload())
          if (r.ok) { g.resolveRequest(id, 'sent'); this.transportForm = {}; d.reqId = undefined }
          this.launch(r)
        } else {
          g.resolveRequest(id, a === 'reqlater' ? 'later' : 'no')
          d.reqId = undefined
          this.closeDialog()
        }
        break
      }
      case 'evopt': {
        const d = this.dialog
        if (!d || d.evId === undefined) break
        d.outcome = resolveEvent(g, d.evId, Number(arg)) || '（沒有發生任何事。）'
        this.renderDialog()
        this.render(true)
        break
      }
      case 'evdone': {
        const d = this.dialog
        if (d) d.outcome = d.outcome ?? ''
        this.closeDialog()
        break
      }
      case 'fuelrun': {
        const base = sel && g.baseAt(sel.col, sel.row)
        if (base) this.run(g.fuelRun(base.id), '空載登陸艇出發回收燃料')
        break
      }
      case 'fuelexp': {
        const base = sel && g.baseAt(sel.col, sel.row)
        if (base) { base.fuelExport = base.fuelExport === false; this.render(true) }
        break
      }
      case 'auto': {
        const base = sel && g.baseAt(sel.col, sel.row)
        if (base) { g.setAuto(base.id, !g.isAuto(base)); this.render(true) }
        break
      }
      case 'wakepause': { const base = sel && g.baseAt(sel.col, sel.row); if (base) { base.wakePaused = !base.wakePaused; this.render(true) } break }
      case 'askbuild': {
        const base = sel && g.baseAt(sel.col, sel.row)
        if (base) { base.askBuild = base.askBuild === false; this.render(true) }
        break
      }
      case 'transport': {
        const d = this.dialog
        const base = d && g.baseAt(d.col, d.row)
        if (base) {
          const r = g.transport(base.id, this.payload())
          if (r.ok) this.transportForm = {}
          this.launch(r)
        }
        break
      }
      case 'trpreset': this.transportPreset(arg); break
      case 'advtr': if (sel) { this.openDialog('transport', sel.col, sel.row); this.transportPreset(arg) } break
      case 'gotosite': {
        const [col, row] = arg.split(',').map(Number)
        this.view.select({ col, row })
        this.view.setFocus({ kind: 'tile', col, row })
        this.render(true)
        break
      }
      case 'fab': { const [k, id] = arg.split(':'); this.run(g.queueFab(k as 'product' | 'facility', id), '已加入製造佇列'); break }
      case 'focusunit': this.focusUnit(arg); break
      case 'unitsite': { const [c, r] = arg.split(',').map(Number); this.view.select({ col: c, row: r }); this.view.setFocus({ kind: 'tile', col: c, row: r }); this.render(true); break }
      case 'yardcrew': { const m = moveYardCrew(g, Number(arg)); if (m) this.toast(m, 'bad'); this.renderLeft(); break }
      case 'yardxfer': { const r = transferToYard(g); this.toast(r.msg || `移交 ${r.moved.toFixed(1)} t 材料給船塢。`, r.msg ? 'bad' : 'good'); this.renderLeft(); break }
      case 'launchtoggle': { const base = sel && g.baseAt(sel.col, sel.row); if (base) { base.launch = base.launch === false; this.render(true) } break }
      case 'arkland': {
        if (!sel) break
        const was = this.ctl.speedIndex
        this.ctl.setSpeed(0)
        confirmLanding(g, sel.col, sel.row, () => {
          const why = landArk(g, sel.col, sel.row)
          this.view.markOverlayDirty()
          if (why) {
            this.toast(why, 'bad')
            this.ctl.setSpeed(was)
            this.render(true)
            return
          }
          // The descent plays with time stopped; then the view goes to the new base.
          const id = g.state.ship.landed!.baseId
          playArkCine(this.view, g.tier.ship.name, () => {
            this.focusUnit(`b:${id}`)
            this.ctl.setSpeed(was)
            this.render(true)
          })
        }, () => this.ctl.setSpeed(was))
        break
      }
      case 'depart': this.ctl.depart(); break
      case 'maintain': g.state.ship.maintain = g.state.ship.maintain === false; this.renderLeft(); break
      case 'overhaul': this.run(g.queueOverhaul(), '方舟大修已排入組裝線'); break
      case 'modadd': this.run(g.queueModule(arg), '已加入組裝佇列'); break
      case 'modrm': this.run(g.removeModule(arg), '模組已拆除'); break
      case 'uplift': {
        const d = this.dialog
        const b = d && g.baseAt(d.col, d.row)
        if (b) this.launch(g.launchUplift(b.id, this.upForm))
        break
      }
      case 'buildcat': this.buildCat = arg as BuildCategory; this.renderRight(true); break
      case 'annex': {
        const [bid, c, r] = arg.split(',').map(Number)
        const b = g.state.bases.find(x => x.id === bid)
        if (b) this.run(startAnnex(g, b.id, c, r), '腹地道路開工')
        this.renderRight(true)
        break
      }
      case 'annexbuild': {
        const [aid, defId] = arg.split(':')
        const b = g.state.bases.find(x => findAnnex(x, Number(aid)))
        if (b) this.run(g.queueBuilding(b.id, defId, false, Number(aid)), '已開始建造')
        this.renderRight(true)
        break
      }
      case 'seamove': {
        const [id, to] = arg.split(':'), [col, row] = to.split(',').map(Number)
        if (this.moveArm !== arg) this.moveArm = arg
        else { this.moveArm = ''; this.run(startMove(g, Number(id), col, row), '哨站啟程了') }
        this.renderRight(true)
        break
      }
      case 'seastop': {
        const at = this.view.selected, b = at && g.baseAt(at.col, at.row)
        if (b) this.run(stopMove(g, b.id), '哨站就地定位')
        this.renderRight(true)
        break
      }
      case 'annexdrop': {
        const b = g.state.bases.find(x => findAnnex(x, Number(arg)))
        if (b && this.dropArm !== Number(arg)) this.dropArm = Number(arg)
        else if (b) { this.dropArm = -1; this.run(abandonAnnex(g, b.id, Number(arg)), '已放棄這個腹地') }
        this.renderRight(true)
        break
      }
      case 'crisis': this.openCrisis(false); break
      case 'meteor': this.openMeteor(false); break
      case 'minetrouble': this.openTrouble(); break
      case 'mineanswer': { const why = answerTrouble(g, Number(arg)); if (why) this.toast(why, 'bad'); else this.closeDialog(); this.render(true); break }
      case 'mineorder': this.mine(orderJob(g, arg as 'miner' | 'refinery'), arg === 'miner' ? '採礦船已排進船塢。' : '高軌加工站已排進船塢。'); break
      case 'minecancel': this.mine(cancelJob(g), '已取消，船塢繼續組裝方舟。'); break
      case 'mineprobe': this.mine(sendProbe(g, Number(arg)), '探測器出發。'); break
      case 'minetank': this.mine(fillTank(g), '拖船的燃料槽已加注。'); break
      case 'minego': { const [v, a] = arg.split(':'); this.mine(sendMiner(g, Number(v), a ? Number(a) : undefined), a ? '採礦船出發。' : '採礦船返航。'); break }
      case 'meteordo': this.meteorAction(arg); break
      case 'crharden': case 'crship': case 'crevac': case 'crshelter': case 'crwindow': case 'crpower': {
        const b = g.state.bases.find(x => x.id === Number(arg))
        if (b) this.crisisAction(a, b)
        break
      }
      case 'bushare': {
        const [id, n] = arg.split(':')
        const why = moveShare(g, id, Number(n) > 0 ? 1 : -1)
        if (why) this.toast(why, 'bad')
        if (this.dialog?.kind === 'budget') this.renderDialog()
        this.renderLeft()
        break
      }
      case 'bureset': if (g.state.budget) { g.state.budget.shares = defaultShares(g); this.renderLeft() } break
      case 'studypick': this.openStudy(); break
      case 'studygo': {
        const id = arg as StudyId
        const change = g.state.study?.cur !== id
        const ok = change && chooseStudy(g, id)
        this.closeDialog()
        if (ok) this.toast(`開始研究「${studyDef(g, id).name}」`, 'good')
        this.render(true)
        break
      }
      case 'nextopen': this.openStudy('next'); break
      case 'nextgo': {
        if (answerNext(g, arg)) { this.closeDialog(); this.render(true) }
        break
      }
      case 'nexthold': if (g.state.next) { g.state.next.hold = !g.state.next.hold; this.renderLeft() } break
      case 'nextscope': toggleScope(g, arg as keyof NextScope); this.render(true); break
      case 'introopen': {
        const d = this.dialog
        this.closeDialog()
        if (arg === 'requests' || arg === 'policy' || arg === 'telescope' || arg === 'mining') {
          this.leftTab = arg === 'telescope' ? 'fab' : arg
          if (arg === 'telescope') this.fabView = 'sat'
          this.renderLeft()
          this.showDrawer('left')
        } else if (d) {
          this.baseTab = arg === 'network' ? 'network' : 'overview'
          this.view.select({ col: d.col, row: d.row })
          this.renderRight(true)
          this.showDrawer('right')
        }
        break
      }
      case 'reqtake': {
        const r = g.state.requests?.find(x => x.id === Number(arg))
        if (r) release(g, r)
        this.renderLeft()
        break
      }
      case 'policy': {
        const [axis, id] = arg.split(':')
        const o = policyOption(axis as PolicyAxis, id)
        if (!o || policy(g, axis as PolicyAxis).id === id) break
        const why = setPolicy(g, axis as PolicyAxis, id)
        this.toast(why || `方針改為「${o.name}」，所有哨站開始執行。`, why ? 'bad' : 'good')
        this.render(true)
        break
      }
      case 'gotogrow': {
        const b = g.state.bases.find(x => x.id === Number(arg))
        if (b) {
          this.baseTab = 'grow'
          this.focusUnit(`b:${b.id}`)
        }
        break
      }
      case 'wxclean': {
        const b = g.state.bases.find(x => x.id === Number(arg))
        if (b) { const why = cleanPanels(g, b); this.toast(why || '面板清乾淨了，接下來 2 sol 建造會慢一點。', why ? 'bad' : 'good'); this.renderRight(true) }
        break
      }
      case 'wxopen': {
        const [col, row] = arg.split(',').map(Number)
        if (g.baseAt(col, row)) this.baseTab = 'overview'
        if (this.view.currentFocus.kind !== 'unit' || g.baseAt(col, row)) this.view.select({ col, row })
        this.showDrawer('right')
        this.renderRight(true)
        this.right.querySelector('.card.wx')?.scrollIntoView({ block: 'center' })
        break
      }
      case 'gotobase': {
        const b = g.state.bases.find(x => x.id === Number(arg))
        if (b) this.focusUnit(`b:${b.id}`)
        break
      }
    }
  }

  /** Run a launch command from a dialog; close it on success. */
  private launch(r: { ok: boolean; msg: string }): void {
    if (r.ok) this.closeDialog()
    this.run(r)
  }

  // ── Dialogs ─────────────────────────────────────────────────────────────

  get dialogOpen(): boolean {
    return !!this.dialog
  }

  /** Open a dialog; time stops until it closes, then resumes at the previous speed. */
  openDialog(kind: DialogKind, col: number, row: number, extra: { defId?: string; reqId?: number; evId?: number } = {}): void {
    const prevSpeed = this.dialog ? this.dialog.prevSpeed : this.ctl.speedIndex
    this.dialog = { kind, col, row, prevSpeed, ...extra }
    const g = this.game
    const base = g.baseAt(col, row)
    if (kind === 'outpost') this.outpostForm.name = g.suggestBaseName()
    if (kind === 'recon') {
      this.reconForm.origin = reconOrigins(g, col, row)[0]?.base.id ?? 0
      this.pickRecon()
    }
    if (kind === 'pioneer') {
      const o = pioneerOrigins(g, col, row)[0]
      this.pioneerForm = { origin: o?.base.id ?? 0, adults: Math.min(4, Math.max(2, (o?.base.adults ?? 4) - 2)), robots: Math.min(1, o?.base.robots ?? 0), name: g.suggestBaseName() }
    }
    if (kind === 'migrate' || kind === 'airlift') this.moveForm = { colonists: 2, robots: 0 }
    if (kind === 'uplift') this.upForm = {}
    if (kind === 'build' && base && extra.defId) this.transportForm = toForm(g.suggestTransport(base, 'build', [extra.defId]))
    if (kind === 'request' && base) {
      const r = g.state.requests?.find(x => x.id === extra.reqId)
      if (r) this.transportForm = toForm(g.suggestTransport(base, r.kind, r.forBuildings))
    }
    this.ctl.setSpeed(0)
    // The notice slot steps aside for the dialog; a milestone that had barely shown comes back afterwards.
    if (!this.commEl.hidden) {
      if (this.commMs && performance.now() - this.commShownAt < 2500) this.msQueue.unshift(this.commMs)
      this.hideComm()
    }
    this.dlgEl.hidden = true // a fresh dialog starts scrolled to the top
    this.ctl.sound(DIALOG_SOUND[kind] ?? 'open')
    this.renderDialog()
  }

  /** The crisis dialog: what is coming (or here) and how ready every outpost is, or the tally of the last one. */
  private openCrisis(end: boolean): void {
    const g = this.game
    if (!crisisView(g, end)) return
    // It is about the whole planet; the dialog just needs a place to hang on to.
    const b = g.state.bases[0]
    const at = b ?? this.view.selected ?? { col: 0, row: 0 }
    this.openDialog('crisis', at.col, at.row, { reqId: end ? 1 : 0 })
  }

  /** The meteorite dialog: the one coming and what to do about it, or what the last one did. */
  private openMeteor(hit: boolean): void {
    const s = this.game.state
    const b = s.bases.find(x => x.id === (hit ? s.meteorLast : s.meteor)?.baseId)
    if (!b || !meteorDialog(this.game, hit)) return
    this.view.select({ col: b.col, row: b.row })
    this.openDialog('meteor', b.col, b.row, { reqId: hit ? 1 : 0 })
  }

  /** An order for the mining ships: '' = done, or why not. */
  private mine(why: string, done: string): void {
    this.toast(why || done, why ? 'bad' : 'good')
    this.renderLeft()
  }

  /** Something went wrong at a mine or with a string of boxes. */
  private openTrouble(): void {
    if (!troubleNow(this.game)) return
    const b = this.game.state.bases[0]
    this.openDialog('mining', b?.col ?? 0, b?.row ?? 0)
  }

  private meteorAction(a: string): void {
    const g = this.game
    const why = a === 'push' ? pushRock(g) : a === 'spread' ? spreadStores(g) : orderMeteor(g, a === 'cover' || a === 'evac' ? a : undefined)
    if (why) this.toast(why, 'bad')
    else this.ctl.sound('good')
    if (this.dialog) this.renderDialog()
    this.crisisAt = -1
    this.render(true)
  }

  private crisisAction(a: string, b: BaseState): void {
    const g = this.game
    if (a === 'crharden') {
      const why = harden(g, b)
      this.toast(why || `「${b.name}」開始加固設施。`, why ? 'bad' : 'good')
    } else if (a === 'crship') {
      const load = crisisCargo(g, b)
      if (load) this.run(g.transport(b.id, load), `補給登陸艇出發前往「${b.name}」。`)
    } else if (a === 'crevac') {
      const n = evacuees(g, b)
      if (n > 0) this.run(g.sendToStasis(b.id, n), `${n} 人回到方舟休眠。`)
    } else if (a === 'crwindow') {
      b.shelterWarned = b.shelterWarned ? undefined : true
      this.ctl.sound('good')
    } else if (a === 'crshelter') {
      b.shelter = b.shelter ? undefined : true
      this.ctl.sound('good')
    } else {
      this.closeDialog()
      this.baseTab = 'build'
      this.buildCat = 'energy'
      this.focusUnit(`b:${b.id}`)
      this.showDrawer('right')
    }
    if (this.dialog) this.renderDialog()
    this.crisisAt = -1
    this.render(true)
  }

  get watchingStrike(): boolean {
    return this.strikeAt > 0
  }

  /** Show the oldest open supply request, if nothing else is open. */
  private checkRequests(): void {
    if (this.dialog || overlayUp()) return
    const g = this.game
    // People stranded after a crash: lives are at stake, ask first.
    const st = g.state.stranded?.find(x => !x.asked && !g.state.missions.some(m => m.rescueId === x.id))
    if (st) {
      st.asked = true
      this.view.select({ col: st.col, row: st.row })
      this.openDialog('rescue', st.col, st.row, { reqId: st.id })
      return
    }
    // The planet's crisis: seen coming, begun, or over.
    const news = g.state.crisisNews
    if (news) {
      g.state.crisisNews = undefined
      this.openCrisis(news === 'end')
      if (this.dialog) return
    }
    // A meteorite: seen coming, likelier than before, or come down.
    const rock = g.state.meteorNews
    if (rock) {
      // The fall itself is seen first, then the report comes in.
      if (rock === 'hit') {
        this.strikeAt ||= performance.now()
        if (performance.now() - this.strikeAt < STRIKE_MS) return
        this.strikeAt = 0
      }
      g.state.meteorNews = undefined
      this.openMeteor(rock === 'hit')
      if (this.dialog) return
    }
    const snag = g.state.mining?.trouble
    if (snag && this.snagShown !== snag) {
      this.snagShown = snag
      this.openTrouble()
      if (this.dialog) return
    }
    // A storm bearing down on a recon team: pull out or stay?
    const alert = g.state.stormAlerts?.shift()
    if (alert !== undefined) {
      const m = g.state.missions.find(x => x.id === alert)
      if (m && (m.phase === 'surface' || m.phase === 'drive')) {
        this.view.select({ col: m.col, row: m.row })
        this.openDialog('storm', m.col, m.row, { reqId: m.id })
        return
      }
    }
    // A newly sighted storm: tell the player where it is and what's in its path.
    const seen = g.state.stormNews?.shift()
    if (seen !== undefined) {
      const o = g.state.stormObs?.find(x => x.id === seen)
      if (o) {
        const t = Terrain.tileAt(o.lat, o.lon)
        this.openDialog('stormnew', t.col, t.row, { reqId: o.id })
        return
      }
    }
    // Outpost events first: they need a decision.
    const ev = g.state.events?.[0]
    if (ev) {
      const b = g.state.bases.find(x => x.id === ev.baseId)
      if (!b) { g.state.events = g.state.events!.filter(e => e !== ev); return }
      this.view.select({ col: b.col, row: b.row })
      this.openDialog('event', b.col, b.row, { evId: ev.id })
      return
    }
    // The lift allocation (budget): the first one, or one that ran out somewhere.
    const bu = g.state.budget
    if (bu?.news) {
      const b = g.state.bases[0]
      if (b) { this.openDialog('budget', b.col, b.row); return }
      bu.news = undefined
    }
    // Something new to use: someone introduces it.
    const feature = g.state.featureNews
    if (feature) {
      const b = introducer(g, feature).base
      if (b) { this.openDialog('intro', b.col, b.row, { defId: feature }); return }
      g.state.featureNews = undefined
    }
    // The AGI's proposals for what to study next.
    if (g.state.study?.news) { this.openStudy(); return }
    if (g.state.next?.news) { this.openStudy('next'); return }
    // Supply requests: the top of the player's queue, unless they handle them from the list.
    // What an outpost's budget covers goes out by itself.
    const r = g.requestQueue().find(x => !x.auto)
    if (!r || (g.state.requestPopups === false && r.kind !== 'life')) return
    const b = g.state.bases.find(x => x.id === r.baseId)
    if (!b) { g.resolveRequest(r.id, 'no'); return }
    this.view.select({ col: b.col, row: b.row })
    this.openDialog('request', b.col, b.row, { reqId: r.id })
  }

  private openStudy(kind: 'study' | 'next' = 'study'): void {
    const b = this.game.state.bases[0]
    this.openDialog(kind, b?.col ?? 0, b?.row ?? 0)
  }

  closeDialog(): boolean {
    if (!this.dialog) return false
    // An event has to be answered; Esc doesn't dismiss it.
    if (this.dialog.kind === 'event' && this.dialog.outcome === undefined) return true
    // Dismissing a request without answering means "ask me again later".
    if (this.dialog.kind === 'request' && this.dialog.reqId !== undefined) this.game.resolveRequest(this.dialog.reqId, 'later')
    // News counts as told only now, so a save made while it was up tells it again.
    if (this.dialog.kind === 'intro') this.game.state.featureNews = undefined
    if (this.dialog.kind === 'study' && this.game.state.study) this.game.state.study.news = undefined
    if (this.dialog.kind === 'next' && this.game.state.next) this.game.state.next.news = undefined
    if (this.dialog.kind === 'budget' && this.game.state.budget) this.game.state.budget.news = undefined
    const prev = this.dialog.prevSpeed
    this.dialog = null
    this.ctl.sound('close')
    this.dlgFace?.destroy()
    this.dlgFace = null
    this.dlgSaid = ''
    document.getElementById('tip')!.hidden = true
    this.dlgEl.hidden = true
    this.dlgEl.innerHTML = ''
    this.ctl.setSpeed(prev)
    this.pumpReports()
    return true
  }

  private renderDialog(): void {
    const d = this.dialog
    if (!d) return
    const g = this.game
    const sh = g.state.ship
    const v = g.tileView(d.col, d.row)
    const base = g.baseAt(d.col, d.row)
    const crisis = d.kind === 'crisis' ? crisisView(g, d.reqId === 1) : d.kind === 'meteor' ? meteorDialog(g, d.reqId === 1) : d.kind === 'mining' ? troubleDialog(g) : null
    const place = d.kind === 'crisis' || d.kind === 'mining' || d.kind === 'budget' || d.kind === 'study' || d.kind === 'next' ? esc(g.planet.name) : base ? `${esc(base.name)} · ${g.tileName(d.col, d.row)}` : `區域 ${g.tileName(d.col, d.row)}`
    let title = '', desc = '', body = '', confirm = '', disabled = false, buttons = ''
    /** Button labels follow one rule: the main action names verb + object, backing out is 取消, putting off is 稍後再說, and a dialog with nothing to decide just says 知道了. */
    const gotIt = '<button class="primary" data-action="dlgclose">知道了</button>'
    let speaker: Person | undefined
    if (d.kind === 'budget') {
      const v = budgetView(g)
      title = v?.title ?? '運力分配'
      desc = v?.desc ?? ''
      body = v?.body ?? ''
      speaker = introducer(g, 'lift').who
      buttons = '<button class="primary" data-action="dlgclose">就這樣分配</button>'
    } else if (d.kind === 'intro') {
      const v = introView(g, d.defId as Exclude<FeatureId, 'lift'>)
      title = v.title
      desc = v.say
      body = introBody(v)
      speaker = v.who
      buttons = `<button data-action="introopen" data-arg="${d.defId}">現在去看</button>${gotIt}`
    } else if (d.kind === 'study') {
      const v = studyDialog(g)
      title = v.title
      desc = v.say
      body = v.body
      speaker = AGI
      buttons = v.buttons
    } else if (d.kind === 'next') {
      const v = nextDialog(g)
      title = v.title
      desc = v.say
      body = v.body
      speaker = v.speaker
      buttons = v.buttons || ' '
    } else if (d.kind === 'meteor') {
      title = crisis?.title ?? '隕石警報已經解除'
      desc = crisis?.desc ?? ''
      speaker = d.reqId === 1 && base ? g.peopleAt(base.id).find(p => /技師|維修|工程/.test(p.role)) ?? g.manager(base) : AGI
      body = crisis?.body ?? ''
      buttons = d.reqId === 1 || !crisis ? gotIt : '<button class="primary" data-action="dlgclose">繼續</button>'
    } else if (d.kind === 'mining') {
      title = crisis?.title ?? '已經處理好了'
      desc = crisis?.desc ?? ''
      speaker = AGI
      body = crisis?.body ?? ''
      buttons = crisis ? '<button data-action="dlgclose">稍後再說</button>' : gotIt
    } else if (d.kind === 'crisis') {
      title = crisis?.title ?? '危機已經過去'
      desc = crisis?.desc ?? ''
      speaker = AGI
      body = crisis?.body ?? ''
      buttons = d.reqId === 1 || !crisis ? gotIt : `<button class="primary" data-action="dlgclose">${g.state.crisis?.phase === 'on' ? '繼續' : '先這樣，繼續'}</button>`
    } else if (d.kind === 'probe') {
      title = '投放穿透式探測器'
      desc = '探測器從軌道直接撞入地表，貫穿風化層取得冰層深度、地基承載力與土壤毒性。一次性使用，約 10% 失效。'
      body = grid([
        st('probe', '探測器庫存', `${sh.probes}`),
        st('scan', '目前資料', v.surveyed ? '已確認' : `軌道 ${pct(v.scan)}`),
        st('clock', '預計抵達', '約 1 小時'),
      ]) + agiNote(forecastProbe(g, d.col, d.row))
      confirm = '投放探測器'
      disabled = sh.probes < 1 || v.surveyed
    } else if (d.kind === 'pioneer') {
      const f = this.pioneerForm
      const origins = pioneerOrigins(g, d.col, d.row)
      const sp = tileSpecialty(g, d.col, d.row)
      title = '派遣拓荒隊'
      desc = `從既有的哨站派人走陸路過來，就地展開前哨核心艙（材料 ${fmtBag(OVERLAND.kit)}，由出發的哨站提供）。不需要登陸艇和方舟的燃料，但路上走得慢（約 ${OVERLAND.speedKm} km/sol），遇到沙塵暴要停下來等。${sp ? `這裡${sp.sure ? '' : '推估'}的專長是「${sp.sp.name}」：${sp.sp.desc}` : ''}`
      if (!origins.length) {
        body = `<div class="hint warn">${OVERLAND.maxKm} km 內沒有至少 4 人的哨站可以派出拓荒隊。</div>`
        buttons = gotIt
      } else {
        const ob = g.state.bases.find(b => b.id === f.origin) ?? origins[0].base
        body = `<div class="frm">
            <label class="full"><span>新基地名稱</span><input type="text" value="${esc(f.name)}" data-field="pio.name"></label>
            <label class="full"><span>${icon('house')} 出發哨站</span><select data-field="pio.origin">${origins.map(o => `<option value="${o.base.id}" ${o.base.id === ob.id ? 'selected' : ''}>${esc(o.base.name)}（${f0(o.km)} km，${o.base.adults} 人）</option>`).join('')}</select></label>
            <label><span>${icon('person')} 隊員 <span class="muted">（${ob.adults} 人）</span></span><input type="number" min="2" max="${Math.max(2, ob.adults - 2)}" value="${f.adults}" data-field="pio.adults"></label>
            <label><span>${icon('robot')} 機器人 <span class="muted">（${ob.robots}）</span></span><input type="number" min="0" max="${ob.robots}" value="${f.robots}" data-field="pio.robots"></label>
          </div>
          <div class="estimate" data-est="pioneer">${this.pioneerEst()}</div>`
        confirm = '派出拓荒隊'
      }
    } else if (d.kind === 'migrate' || d.kind === 'airlift') {
      const to = g.state.bases.find(b => b.id === d.reqId)
      const from = base
      const f = this.moveForm
      const field = (key: string, ic: string, label: string, max: number, step = 1) =>
        `<label><span>${icon(ic)} ${label} <span class="muted num">(${step < 1 ? t(max) : f0(max)})</span></span><input type="number" min="0" step="${step}" max="${max}" value="${f[key] ?? 0}" data-field="mv.${key}"></label>`
      if (!from || !to) {
        title = '找不到基地'
        buttons = gotIt
      } else if (d.kind === 'migrate') {
        const r = routeBetween(g, from.id, to.id)
        title = `遷移到「${esc(to.name)}」`
        desc = `人員搭乘地面車隊沿路線前往（${f0(r?.km ?? 0)} km，約 ${f1((r?.km ?? 0) / ROUTE.speedKm)} sol），路上的補給由「${esc(from.name)}」提供。沙塵暴切斷路線時車隊會停下等待。物資會沿路線自動調度，不需要另外運送。`
        body = `<div class="frm">${field('colonists', 'person', '人員', Math.max(0, from.adults - 1))}${field('robots', 'robot', '機器人', from.robots)}</div>
          <div class="estimate" data-est="move">${this.moveEst()}</div>`
        confirm = '開始遷移'
      } else {
        const L = g.tier.lander
        title = `登陸艇空運到「${esc(to.name)}」`
        desc = `方舟派一艘登陸艇降落「${esc(from.name)}」裝載，再跳躍飛行到「${esc(to.name)}」卸貨後返回軌道。不需要路線、速度快，但耗燃料，而且任一端被沙塵暴籠罩時無法起降。`
        body = `<div class="frm three">${field('colonists', 'person', '人員', Math.min(L.passengers, Math.max(0, from.adults - 1)))}${field('robots', 'robot', '機器人', from.robots)}
            ${STOCK_KEYS.map(k => field(k, STOCK_ICON[k], STOCK_NAMES[k], from.stock[k], 0.5)).join('')}</div>
          <div class="estimate" data-est="move">${this.moveEst()}</div>`
        confirm = '派出登陸艇'
      }
    } else if (d.kind === 'stormnew') {
      const o = g.state.stormObs?.find(x => x.id === d.reqId)
      title = '偵測到新的沙塵暴'
      speaker = AGI
      if (!o) {
        desc = '這場沙塵暴已經消散了。'
        buttons = gotIt
      } else {
        const p = g.predictStorm(o, g.state.t)
        const ahead = g.hasWeatherSat ? g.stormLead : 5
        const tg = g.stormTargets(o, ahead)
        const now = { bases: g.state.bases.filter(b => g.tileInStorm(b.col, b.row, p)) }
        const speed = Math.hypot(o.vLat, o.vLon) * g.planet.radiusKm
        const dir = `${o.vLon >= 0 ? '東' : '西'}${o.vLat > 0.004 ? '北' : o.vLat < -0.004 ? '南' : ''}`
        desc = `${g.hasWeatherSat ? '氣象衛星' : `${esc(g.tier.ship.name)}的軌道相機`}在 ${o.global ? '全球各地' : fmtLatLon(p.lat, p.lon)} 發現${o.global ? '一場全球性沙塵暴，整顆星球都籠罩在塵埃中' : '一場正在形成的沙塵暴'}。
          沙塵暴中太陽能發電大幅下降，登陸艇無法降落或起飛。${g.hasWeatherSat ? '' : '地圖上的位置只在方舟號經過或地面看到時更新，之後以推算顯示（虛線）。'}`
        const list = [
          ...tg.bases.map(b => `「${esc(b.name)}」${now.bases.includes(b) ? '（已籠罩）' : ''}`),
          ...tg.teams.map(m => `${m.kind === 'recon' ? '偵查隊' : '建站隊'} ${g.tileName(m.col, m.row)}`),
        ]
        body = `${grid([
            st('target', '中心', o.global ? '全球' : fmtLatLon(p.lat, p.lon)),
            st('scan', '半徑', o.global ? '覆蓋全球' : `約 ${f0(o.radius * g.planet.radiusKm)} km`),
            st('orbit', '移動', o.global ? '—' : `向${dir} ${f0(speed)} km/sol`),
          ])}
          ${list.length
            ? `<div class="card warnlist">${icon('risk')}預計 ${ahead} sol 內受影響：${list.join('、')}</div>`
            : `<div class="hint">目前推算的路徑上沒有我方哨站或地面隊伍。</div>`}
          <div class="hint">之後的提醒：
            <button class="${(g.state.stormNotify ?? 'all') === 'all' ? 'active' : ''}" data-action="stormnotify" data-arg="all">全部</button>
            <button data-action="stormnotify" data-arg="near">只提醒會影響我方的</button>
            <button data-action="stormnotify" data-arg="off">只記在日誌</button></div>`
        buttons = `<button data-action="stormlook">前往查看</button>
          <button class="primary" data-action="dlgclose">知道了</button>`
      }
    } else if (d.kind === 'storm') {
      const m = g.state.missions.find(x => x.id === d.reqId)
      title = '沙塵暴逼近偵查隊'
      if (!m || (m.phase !== 'surface' && m.phase !== 'drive')) {
        desc = '偵查隊已經不在地面上了。'
        buttons = gotIt
      } else {
        const coming = g.stormComing(m.col, m.row)
        const o = coming?.storm
        const left = m.phase === 'drive' ? m.staySols ?? 0 : (m.phaseEnd - g.state.t) / g.solSeconds
        const sup = m.supplyUntil ? (m.supplyUntil - g.state.t) / g.solSeconds : 0
        const ppl = g.peopleAt(`m${m.id}`)
        desc = `${g.hasWeatherSat ? '氣象衛星' : esc(g.tier.ship.name)}預報${g.state.crisis?.phase === 'warn' && !o ? `「${crisisDef(g)?.name}」` : '沙塵暴'}將在 ${g.state.crisis?.phase === 'warn' && !o ? 2 : Math.ceil(coming?.sols ?? 1)} sol 內抵達偵查隊${m.phase === 'drive' ? '要去' : '所在'}的 ${g.tileName(m.col, m.row)}。
          ${m.road ? `沙塵暴中探測車只能慢慢開。平常從那裡開回哨站約要 ${f1(solsHome(g, m))} sol。` : '沙塵暴中登陸艇無法起飛，隊員只能靠避難補給撐到它離開。'}${o && !o.global ? `這場沙塵暴半徑約 ${f0(o.radius * g.planet.radiusKm)} km。` : ''}`
        body = `${ppl.length ? `<div class="chips">${ppl.map(p => chip(p)).join('')}</div>` : ''}
          ${grid([
            st('clock', '原定調查剩餘', `${f1(Math.max(0, left))} sol`),
            st('food', '補給可撐', `${f1(Math.max(0, sup))} sol`, { cls: sup < 4 ? 'warn' : '' }),
            st('person', '隊員', `${m.payload.crew} 人`),
            st('robot', '機器人', `${m.payload.robots}`),
          ])}
          <div class="hint">${m.road ? '現在撤退，已經查完的區域仍然算數；留下來的話，補給只夠回程時他們會自己折返。' : '現在撤退只會完成著陸點這個區域的調查（停留超過一半則照常完成 9 個區域）；留下來則要賭沙塵暴在補給耗盡前過去。'}</div>${agiNote(forecastStorm(g, m))}`
        buttons = `<button data-action="dlgclose">繼續調查</button>
          <button class="primary" data-action="recall">立即撤退回${m.road ? '哨站' : '方舟'}</button>`
      }
    } else if (d.kind === 'rescue') {
      const sd = g.state.stranded?.find(x => x.id === d.reqId)
      title = '救援受困人員'
      if (!sd) {
        desc = '這裡已經沒有人在等待救援。'
        buttons = gotIt
      } else {
        const n = sd.crew + sd.colonists
        const e = g.rescueEstimate(sd)
        const walk = e.site.col !== sd.col || e.site.row !== sd.row
        const left = (sd.until - g.state.t) / g.solSeconds
        const ppl = g.peopleAt(`s${sd.id}`)
        desc = `墜毀的登陸艇無法升空，${n ? `${n} 名倖存者躲在緊急避難艙裡，空氣與食物只能再撐 <b class="${left < 3 ? 'bad' : 'warn'}">${f1(Math.max(0, left))} sol</b>。` : ''}${sd.robots ? `${sd.robots} 台機器人在原地待命。` : ''}
          派一艘空的登陸艇從軌道自動降落接人，再一起返回${esc(g.tier.ship.name)}。`
        body = `${ppl.length ? `<div class="chips">${ppl.map(p => chip(p)).join('')}</div>` : ''}
          ${grid([
            st('person', '受困人數', `${n} 人`),
            st('robot', '機器人', `${sd.robots}`),
            st('lander', '可用登陸艇', `${g.landersFree()}`, { cls: g.landersFree() < 1 ? 'bad' : '' }),
            st('flame', '燃料（下降＋返航）', `${f1(e.descentProp + e.ascentProp)} t`, { cls: g.state.ship.stock.methalox < e.descentProp + e.ascentProp ? 'bad' : '' }),
            st('risk', '登陸風險', pct(e.site.risk), { cls: e.site.risk > 0.15 ? 'bad' : e.site.risk > 0.05 ? 'warn' : 'good', tip: '救援艇本身也可能在不良地面墜毀' }),
            st('target', '會合地點', g.tileName(e.site.col, e.site.row), { wide: true }),
          ])}
          ${walk ? '<div class="hint">墜毀地點地面太差，倖存者會步行到鄰近較安全的地區與救援艇會合。</div>' : ''}${agiNote(forecastRescue(g, sd))}`
        buttons = `<button data-action="dlgclose">稍後再說</button>
          <button class="primary" data-action="rescue" ${g.landersFree() < 1 ? 'disabled' : ''}>派出救援登陸艇</button>`
      }
    } else if (d.kind === 'recon' && sh.landed) {
      const rf = this.reconForm
      const origins = reconOrigins(g, d.col, d.row)
      title = '派遣偵查隊'
      desc = `方舟落地後沒有登陸艇可用，偵查隊改從哨站開探測車出發，每 sol 約走 ${ROAD_RECON.speedKm} km。到了之後從停車的區域開始，由近而遠調查，最多 5×5 共 25 個區域，然後開回哨站。`
      const b = g.state.bases.find(x => x.id === rf.origin)
      if (!origins.length || !b) {
        body = `<div class="hint warn">${ROAD_RECON.maxKm} km 內沒有可以派出偵查隊的哨站。先往那個方向建立新的哨站，就能走得更遠。</div>`
        buttons = gotIt
      } else {
        const people = this.reconPeople()
        rf.ids = rf.ids.filter(id => people.some(p => p.id === id))
        const seats = this.reconSeats()
        body = `
        <div class="frm">
          <label class="full"><span>${icon('house')} 出發哨站</span><select data-field="recon.origin">${origins.map(o => `<option value="${o.base.id}" ${o.base.id === b.id ? 'selected' : ''}>${esc(o.base.name)}（${f0(o.km)} km，${o.base.adults} 人）</option>`).join('')}</select></label>
          <label><span>${icon('robot')} 機器人 <span class="muted">（哨站有 ${b.robots}，車上可載 ${ROAD_RECON.robots}）</span></span><input type="number" min="0" max="${Math.min(ROAD_RECON.robots, b.robots)}" value="${rf.robots}" data-field="recon.robots"></label>
          <label><span>${icon('clock')} 停留</span><select data-field="recon.sols">${[3, 5, 10, 20].map(n => `<option value="${n}" ${n === rf.sols ? 'selected' : ''}>${n} sol</option>`).join('')}</select></label>
        </div>
        <div class="sub-h">${icon('person')} 隊員 <span class="muted">（已選 ${rf.ids.length} / ${seats}）</span></div>
        <div class="chips pick">${people.map(p => this.reconChip(p)).join('')}</div>
        <div class="estimate" data-est="recon">${this.reconEst()}</div>
        <div data-est="agi">${this.agiEst()}</div>`
        confirm = '派出偵查隊'
        disabled = !!this.roadPlan()?.why
      }
    } else if (d.kind === 'recon') {
      const rf = this.reconForm
      const aboard = this.shipCrew()
      rf.ids = rf.ids.filter(id => aboard.some(p => p.id === id))
      title = '派遣偵查隊'
      desc = '偵查隊從著陸點開始，由近而遠調查：先是著陸點這個區域，再擴到周圍 8 個區域，人手夠、停得夠久還能擴到 5×5 共 25 個區域。隊員的專業會影響速度與風險，也可能找到值得建站的地點。'
      body = `
        <div class="frm">
          <label><span>${icon('robot')} 機器人 <span class="muted">（船上 ${sh.robots}）</span></span><input type="number" min="0" max="${sh.robots}" value="${rf.robots}" data-field="recon.robots"></label>
          <label><span>${icon('clock')} 停留</span><select data-field="recon.sols">${[3, 5, 10, 20].map(n => `<option value="${n}" ${n === rf.sols ? 'selected' : ''}>${n} sol</option>`).join('')}</select></label>
        </div>
        <div class="sub-h">${icon('person')} 隨隊船員 <span class="muted">（已選 ${rf.ids.length} / ${Math.min(g.tier.lander.passengers, Math.max(0, aboard.length - 1))}，至少留一人在船上）</span></div>
        <div class="chips pick">${aboard.map(p => this.reconChip(p)).join('')}</div>
        <div class="estimate" data-est="recon">${this.reconEst()}</div>
        <div data-est="agi">${this.agiEst()}</div>`
      confirm = '派出偵查隊'
      disabled = g.landersFree() < 1 || rf.ids.length + rf.robots < 1
    } else if (d.kind === 'outpost') {
      const of = this.outpostForm
      const kit = g.tier.outpostKit
      const mass = kit.massT + of.robots * g.cargoMass('robot')
      title = '建立前哨'
      desc = `送下一套前哨登陸套件（${kit.massT} t）：可容納 ${kit.housing} 人的充氣居住艙與太陽能陣列。殖民者在出發時從休眠中喚醒，著陸後先住在登陸艇裡施工，完工後登陸艇才返航。`
      body = `
        <div class="frm">
          <label class="full"><span>基地名稱</span><input type="text" value="${esc(of.name)}" data-field="outpost.name"></label>
          <label><span>${icon('stasis')} 喚醒殖民者 <span class="muted">（最多 ${kit.housing}）</span></span><input type="number" min="0" max="${kit.housing}" value="${of.colonists}" data-field="outpost.colonists"></label>
          <label><span>${icon('robot')} 機器人 <span class="muted">（船上 ${sh.robots}）</span></span><input type="number" min="0" max="4" value="${of.robots}" data-field="outpost.robots"></label>
        </div>
        <div class="estimate" data-est="outpost">${this.estText(g.landerEstimate(d.col, d.row, mass), mass)}${setupEst(g, d, of.colonists, of.robots)}</div>
        ${!v.surveyed ? '<div class="hint warn">這個區域的地面狀況還沒確認，登陸風險包含未知的軟土與陡坡。</div>' : ''}
        <div data-est="agi">${this.agiEst()}</div>`
      confirm = '建立前哨'
      disabled = sh.outpostKits < 1 || g.landersFree() < 1 || !!v.polarCap
    } else if (d.kind === 'build' && base && d.defId) {
      const def = g.buildingDef(d.defId)
      const plan = def.onSea ? undefined : g.sitePlan(base, d.defId)
      const cost = g.buildingCost(def, plan?.metalMul)
      const work = def.labor * (plan?.laborMul ?? 1)
      const why = g.canBuild(base, d.defId)
      const sf = g.shortfall(base, [d.defId])
      const short = Object.keys(sf.stock).length > 0 || Object.keys(sf.items).length > 0
      const envBlock = why && !short
      title = `建造${def.name}`
      desc = def.description
      const cells = (Object.keys(cost) as (keyof Stock)[]).map(k => {
        const miss = sf.stock[k]
        return st(STOCK_ICON[k], STOCK_NAMES[k], `${t(cost[k] ?? 0)} t`, { cls: miss ? 'bad' : 'good', sub: miss ? `缺 ${t(miss)} t` : `庫存 ${t(base.stock[k])}` })
      })
      if (def.requiresItem) cells.push(st(ITEMS[def.requiresItem]?.icon ?? 'core', ITEMS[def.requiresItem]?.name ?? def.requiresItem, '1', { cls: sf.items[def.requiresItem] ? 'bad' : 'good', sub: sf.items[def.requiresItem] ? '在方舟上' : '基地已有', tip: ITEMS[def.requiresItem]?.tip }))
      cells.push(st('labor', '工作量', `${f0(work)} 工`, { sub: `約 ${f1(work / Math.max(0.1, base.rates.labor))} sol`, tip: `目前建造人力 ${f1(base.rates.labor)} 工/sol` }))
      if (g.terrain.ocean) { const k = deckOf(g, base); const need = def.deck ?? 1, left = k.slots - k.used; if (def.deckSlots) cells.push(st('house', '甲板位置', `多 ${def.deckSlots} 個`, { cls: 'good', sub: `${k.slots} → ${k.slots + def.deckSlots}`, tip: DECK_TIP })); else cells.push(st('house', '佔甲板位置', need ? `${need} 個` : '不佔', { cls: need > left ? 'bad' : 'good', sub: need ? `空位 ${Math.max(0, left)} 個` : undefined, tip: DECK_TIP })) }
      else if (plan) cells.push(st('slope', '地基', `${SITE_CLASS[plan.cls].name} ${fmtSlope(plan.slopeDeg)}`, { cls: plan.cls >= 2 ? 'bad' : plan.cls === 1 ? '' : 'good', sub: groundSub(plan), tip: plan.note }))
      body = `<h3>所需材料</h3>${grid(cells)}
        <div class="hint">${buildingEffects(def)}</div>
        ${envBlock ? `<div class="hint bad">${why}</div>` : ''}
        ${short ? `<h3>從飛船補運</h3><div class="hint">基地材料不夠。下面已經依缺口填好一趟運輸（順便補滿登陸艇），可以調整；送達後會自動開工。</div>${this.transportForm_(base)}` : ''}`
      if (envBlock) buttons = ''
      else if (short) buttons = `<button data-action="buildplan" title="不派船，等其他運輸送到材料後自動開工">只排入計畫</button>
        <button class="primary" data-action="buildship" ${g.landersFree() < 1 ? 'disabled' : ''}>運送並在到貨後開工</button>`
      else buttons = `<button class="primary" data-action="buildgo">開始建造</button>`
    } else if (d.kind === 'request' && base) {
      const r = g.state.requests?.find(x => x.id === d.reqId)
      title = `「${esc(base.name)}」的請求`
      const mgr = g.manager(base)
      speaker = mgr
      desc = r ? `${mgr ? `${esc(mgr.name)}（${esc(mgr.role)}）回報：` : ''}<b>${esc(r.title)}</b>：${esc(r.why)}` : ''
      const over = r && r.kind !== 'fuel' && g.state.budget ? leftOf(g, base.id) : undefined
      const overNote = over === undefined ? '' : `<div class="hint warn">這筆請求沒有自動出發：${over < 1 ? '這一期的份額已經用完' : `份額只剩約 ${f0(over)} t 燃料，或人員下來後電力可能不夠`}。你仍然可以派，會算進它的份額。</div>`
      const names = r ? g.coverable(base, r.forBuildings).map(id => g.buildingDef(id).name) : []
      if (r?.kind === 'fuel') {
        const est = g.landerEstimate(base.col, base.row, 0)
        body = grid([
          st('methalox', '方舟號甲烷液氧', `${f0(sh.stock.methalox)} t`, { cls: sh.stock.methalox < 300 ? 'warn' : '' }),
          st('methalox', '基地甲烷液氧', `${f0(base.stock.methalox)} t`),
          st('lander', '可回送', `約 ${f1(g.fuelExportable(base))} t`, { tip: '扣掉登陸艇自己的回程燃料與基地保留量後，能載上去的燃料' }),
          st('flame', '下降耗用', `${f1(est.descentProp)} t`, { tip: '空載下降，由方舟號支付' }),
          st('methalox', '淨得', `${f1(g.fuelRunGain(base))} t`, { cls: g.fuelRunGain(base) < FUEL_RUN_MIN_GAIN ? 'bad' : 'good', tip: '可回送扣掉下降耗用，方舟號實際多出的燃料' }),
        ]) + '<div class="hint">空載登陸艇下降後，在基地加注回程燃料並裝滿盈餘，返航時交給方舟號。每載 1 t 上去，基地要多燒約 2 t 讓它離開地面。</div>'
        buttons = `<button data-action="reqno">不需要</button><button data-action="reqlater">稍後再說</button>
          <button class="primary" data-action="reqsend" ${g.landersFree() < 1 ? 'disabled' : ''}>派出空載登陸艇</button>`
      } else {
      body = `${overNote}${this.baseSnapshot(base)}${names.length ? `<div class="hint">這一趟的材料夠開工：${names.join('、')}${g.isAuto(base) ? '（居民會依優先順序自行開工）' : '（送達後自動開工）'}</div>` : ''}
        <h3>要送什麼？</h3>${this.transportForm_(base)}`
      buttons = `<button data-action="reqno" title="這陣子不要再問">不需要</button>
        <button data-action="reqlater" title="幾個 sol 後再提醒">稍後再說</button>
        <button class="primary" data-action="reqsend" ${g.landersFree() < 1 ? 'disabled' : ''}>派出登陸艇</button>`
      }
    } else if (d.kind === 'event' && base) {
      const ev = g.state.events?.find(x => x.id === d.evId)
      const def = ev && eventDef(ev.defId)
      speaker = ev ? eventReporter(g, ev, base) : g.manager(base)
      if (d.outcome !== undefined || !ev || !def) {
        title = '結果'
        desc = esc(d.outcome ?? '')
        buttons = '<button class="primary" data-action="evdone">繼續</button>'
      } else {
        title = esc(def.title(g, ev, base))
        desc = esc(def.text(g, ev, base))
        const people = ev.people.map(id => g.person(id)).filter((p): p is Person => !!p)
        const mgr = g.manager(base)
        // The one whose job this is reports it, not always the manager (see EventDef.reporter).
        speaker = eventReporter(g, ev, base, def) ?? people[0]
        body = `${people.length ? `<div class="chips">${people.map(p => chip(p, p.id === mgr?.id ? '管理者' : '')).join('')}</div>` : ''}
          ${this.baseSnapshot(base)}${speaker === AGI ? '' : agiNote(forecastStores(g, base))}
          <div class="evopts">${def.options(g, ev, base).map((o, i) => `<button class="act ${i === 0 ? 'primary' : ''}" data-action="evopt" data-arg="${i}" ${o.blocked ? `disabled title="${esc(o.blocked)}"` : ''}>
            <span><b>${esc(o.label)}</b><small>${esc(o.blocked || o.detail)}</small></span></button>`).join('')}</div>`
        buttons = ' '
      }
    } else if (d.kind === 'uplift' && base) {
      title = `從「${esc(base.name)}」送物資上方舟`
      desc = '方舟派一艘登陸艇降落裝貨，再飛回軌道。基地有登陸墊和足夠燃料時，升空燃料由地面負擔；否則全部從方舟出。上來的材料可以拿去製造、加裝模組。'
      body = `<div class="frm three">${BULK_KEYS.map(k => `<label><span>${icon(STOCK_ICON[k])} ${STOCK_NAMES[k]} <span class="muted num">(${t(base.stock[k])})</span></span><input type="number" min="0" step="0.5" max="${f1(base.stock[k])}" value="${this.upForm[k] ?? 0}" data-field="up.${k}"></label>`).join('')}</div>
        <div class="estimate" data-est="uplift">${this.upliftEst()}</div>`
      confirm = '派出登陸艇'
      disabled = g.landersFree() < 1
    } else if (base) {
      title = '安排運輸'
      desc = '用登陸艇從飛船送人員與物資下去。殖民者在出發前喚醒（成功率約 97%）。基地有登陸墊和足夠甲烷液氧時，回程燃料由地面加注。'
      body = this.transportForm_(base)
      confirm = '派出登陸艇'
      disabled = g.landersFree() < 1
    }
    // Landers can't fly through dust: warn before sending one into a known storm.
    // Landers leave only while the ark passes within reach of the site.
    if (['probe', 'recon', 'outpost', 'transport', 'request', 'build', 'rescue', 'airlift', 'uplift'].includes(d.kind)) {
      const pass = nextPass(g, d.col, d.row, LAND_ELEV)
      const wait = pass === null ? -1 : (pass - g.state.t) / 3600
      body += `<div class="hint ${pass === null ? 'bad' : ''}">${icon('orbit')} ${pass === null ? '方舟目前的軌道到不了這裡，登陸艇無法出發。請到「軌道」調整傾角。' : wait < 0.05 ? '方舟正經過上空，登陸艇可以立刻出發。' : `降落窗口：方舟約 ${f1(wait)} 小時後經過上空，登陸艇會先在船上待命，到時自動出發。`}</div>`
    }
    if (['recon', 'outpost', 'transport', 'request', 'build'].includes(d.kind)) {
      const now = g.knownStormAt(d.col, d.row)
      const soon = now ? undefined : g.stormComing(d.col, d.row)
      if (now || soon) body = `<div class="card warnlist">${icon('risk')}${now ? '這裡目前被沙塵暴籠罩，登陸艇會在軌道上等到能見度恢復才降落。' : '預報沙塵暴即將抵達這裡，降落或停留期間可能被困。'}</div>` + body
    }
    if (['probe', 'recon', 'outpost', 'transport', 'request', 'build', 'uplift', 'airlift'].includes(d.kind) && !sh.landed) body += launchWeather(g, d.col, d.row)
    // Dead ends (nothing left to decide) offer only 知道了; dialogs that must be answered have no 取消.
    const mustAnswer = ['request', 'event', 'rescue', 'storm', 'stormnew', 'crisis', 'meteor', 'mining', 'budget', 'intro', 'study', 'next'].includes(d.kind)
    const cancel = mustAnswer || buttons === gotIt ? '' : '<button data-action="dlgclose">取消</button>'
    const action = buttons || (confirm ? `<button class="primary" data-action="${d.kind}" ${disabled ? 'disabled' : ''}>${confirm}</button>` : '')
    const kits = d.kind === 'outpost' ? ` · 前哨套件 ${sh.outpostKits}` : d.kind === 'probe' ? ` · 探測器 ${sh.probes}` : ''
    // Re-rendering the same dialog (a crew pick, a field change) keeps the body where the player scrolled it.
    const keep = this.dlgEl.hidden ? 0 : this.dlgEl.querySelector('.dlg-main')?.scrollTop ?? 0
    this.dlgEl.innerHTML = g.loc(`<div class="dlg panel">
      <div class="dlg-art"></div>
      <div class="dlg-main">
        <div class="dlg-head"><h2>${title}</h2><span class="muted">${place}</span></div>
        ${speaker ? `<div class="sayrow"><div class="sayface">${talkingFace(speaker)}</div><div><div class="saywho"><b>${esc(speaker.name)}</b> <span class="muted">${esc(speaker.role)}</span></div><p class="hint">${desc}</p></div></div>` : `<p class="hint">${desc}</p>`}
        ${body}
      </div>
      <div class="dlg-foot">
        <div class="status muted">${sh.landed ? '' : `${icon('lander')} 登陸艇 ${g.landersFree()} / ${sh.landers} 待命 · 甲烷液氧 ${f0(sh.stock.methalox)} t${kits} · `}時間已暫停</div>
        ${cancel || action.trim() ? `<div class="foot-btns">${cancel}${action}</div>` : ''}
      </div></div>`)
    this.dlgEl.hidden = false
    // The picture strip: the game's own models act the event out.
    const art = this.dlgEl.querySelector<HTMLElement>('.dlg-art')!
    const stage = eventStage()
    if (stage) {
      const kind = d.kind === 'event' ? eventArt(g.state.events?.find(x => x.id === d.evId)?.defId) : crisis ? crisis.art : d.kind === 'intro' && d.defId === 'mining' ? 'mining' : d.kind === 'recon' && sh.landed ? (g.terrain.ocean ? 'robot' : 'roadrecon') : d.kind
      stage.mount(art, kind, { ...g.planet, pressureKPa: g.planet.airless ? 0 : g.state.climate.pressureKPa }, {
        low: document.body.classList.contains('lowfx'),
        still: matchMedia('(prefers-reduced-motion: reduce)').matches,
      })
    }
    if (keep) this.dlgEl.querySelector('.dlg-main')!.scrollTop = keep
    // The speaker blinks, and talks while their report would take to read (once per new line).
    this.dlgFace?.destroy()
    this.dlgFace = null
    const faceEl = this.dlgEl.querySelector('.sayface')
    if (faceEl && speaker) {
      this.dlgFace = animatePortrait(faceEl)
      const key = `${speaker.id}|${desc}`
      if (key !== this.dlgSaid) {
        this.dlgSaid = key
        const chars = desc.replace(/<[^>]*>/g, '').length
        this.dlgFace.speakFor(Math.min(5000, 600 + chars * 45))
      }
    }
  }

  /** Surplus ground fuel going up to the ark. Nothing flies up to orbit once the ark has landed, so it goes away then. */
  private fuelCard(b: BaseState): string {
    const g = this.game
    if (g.state.ship.landed || !g.hasBuilding(b, 'pad')) return ''
    const ark = g.tier.ship.name
    const on = b.fuelExport !== false
    const can = g.fuelExportable(b)
    const gain = g.fuelRunGain(b)
    const worth = gain >= FUEL_RUN_MIN_GAIN
    const free = g.landersFree() > 0
    // The reason a run can't go is written out: touch screens have no hover tips.
    const note = can <= 0 ? '目前沒有盈餘燃料可以回送'
      : !worth ? `可回送 ${f1(can)} t，空載下降就要耗 ${f1(can - gain)} t，還划不來`
        : !free ? `可淨得 ${f1(gain)} t，等登陸艇有空`
          : `可回送 ${f1(can)} t，扣掉下降耗用淨得 ${f1(gain)} t`
    return `<div class="card fuelcard" data-tip="燃料回送|基地會先保留 10 t 和登陸艇的回程燃料，剩下的才算盈餘。">
        <div class="title"><b>${icon('methalox')}燃料回送<span class="badge ${on ? 'good' : ''}">${on ? '開' : '關'}</span></b><button data-action="fuelexp">${on ? '關閉' : '開啟'}</button></div>
        <div class="desc">${on ? `登陸艇從這裡返航時，會順便把盈餘燃料帶回${ark}。` : '返航的登陸艇不會帶走這裡的燃料，仍可派專程回收。'}</div>
        <button class="act" data-action="fuelrun" ${worth && free ? '' : 'disabled'}>${icon('lander')}<span><b>派空艇專程回收</b><small>${note}</small></span></button>
      </div>`
  }

  private installTooltip(root: HTMLElement): void {
    const tip = document.createElement('div')
    tip.id = 'tip'
    tip.hidden = true
    document.body.appendChild(tip)
    let cur: HTMLElement | null = null
    let touch = false
    let hideTimer = 0
    const show = (el: HTMLElement | null) => {
      cur = el
      if (!el) { tip.hidden = true; return }
      const [name, desc] = el.dataset.tip!.split('|')
      tip.innerHTML = this.game.loc(`<b>${esc(name)}</b>${desc ? `<div>${esc(desc)}</div>` : ''}`)
      tip.hidden = false
      const r = el.getBoundingClientRect()
      const w = tip.offsetWidth, h = tip.offsetHeight
      let x = r.left + r.width / 2 - w / 2
      x = Math.max(6, Math.min(window.innerWidth - w - 6, x))
      let y = r.bottom + 6
      if (y + h > window.innerHeight - 6) y = r.top - h - 6
      // Phone: the layers open right above their button, so its tip goes beside them.
      if (this.phone && el.matches('.lyr.main')) x = r.right + 14
      tip.style.left = `${x}px`
      tip.style.top = `${Math.max(6, y)}px`
    }
    root.addEventListener('mouseover', e => {
      if (touch) return // touch shows tips on tap instead (below)
      const el = (e.target as HTMLElement).closest('[data-tip]') as HTMLElement | null
      if (el !== cur) show(el)
    })
    // Touch has no hover: a tap on a stat shows its name for a few seconds.
    document.addEventListener('pointerdown', e => {
      touch = e.pointerType === 'touch'
      if (!touch) return
      clearTimeout(hideTimer)
      const el = (e.target as HTMLElement).closest('[data-tip]') as HTMLElement | null
      // A tap on a button acts at once; its tip would only linger over whatever the tap opens.
      if (!el || !root.contains(el) || el.matches('button, [data-action]')) { show(null); return }
      show(el)
      hideTimer = window.setTimeout(() => show(null), 2600)
    }, true)
    // A tip is pinned to where its element was: scrolling the panel leaves it behind, so drop it.
    document.addEventListener('scroll', () => { if (cur) show(null) }, true)
    root.addEventListener('mouseleave', () => { cur = null; tip.hidden = true })
  }

  private payload(): TransportPayload {
    const f = this.transportForm
    const stock: Partial<Stock> = {}
    for (const k of STOCK_KEYS) if (f[k]) stock[k] = f[k]
    const items: Record<string, number> = {}
    for (const k of Object.keys(ITEMS)) if (f[k]) items[k] = Math.floor(f[k])
    return {
      colonists: Math.floor(f.colonists ?? 0), crew: Math.floor(f.crew ?? 0), robots: Math.floor(f.robots ?? 0),
      embryos: Math.floor(f.embryos ?? 0), stock, items,
    }
  }

  private transportPreset(kind: string): void {
    const g = this.game
    const d = this.dialog
    const base = d && g.baseAt(d.col, d.row)
    if (!base) return
    this.transportForm = kind === 'clear' ? {} : toForm(g.suggestTransport(base, kind as SupplyRequest['kind']))
    this.renderDialog()
  }


  // ── Render ──────────────────────────────────────────────────────────────

  /** Replace an element's HTML only when it changed. */
  private set(el: HTMLElement, html: string): boolean {
    if (this.cache.get(el) === html) return false
    this.cache.set(el, html)
    el.innerHTML = this.game.loc(html)
    return true
  }

  /**
   * A side panel. The weather in it changes with every hour of game time, so it
   * has a box of its own: the buttons round it are not redrawn under the
   * player's finger each time the temperature moves a degree.
   */
  private setPanel(el: HTMLElement, html: string): boolean {
    const redrawn = this.set(el, html)
    el.querySelectorAll<HTMLElement>('.wxslot').forEach(box => {
      if (!box.dataset.at) { this.set(box, outpostWeather(this.game)); return }
      const [col, row] = box.dataset.at.split(',').map(Number)
      this.set(box, weatherCard(this.game, col, row, this.game.baseAt(col, row)))
    })
    return redrawn
  }

  render(force = false): void {
    if (this.pressing && !force) return
    this.pumpReports()
    this.renderTop()
    if (force || !this.left.contains(document.activeElement)) this.renderLeft()
    this.renderRight(force)
    this.renderMapbar()
    this.renderLog()
    this.renderFeed()
    this.renderGoal()
    this.renderCrisis()
    this.renderWeather()
    this.renderMissions()
    this.renderUnits()
    this.renderDock()
    if (!this.phone) this.renderDeskCtl()
    this.tutorial.render()
    this.checkRequests()
  }

  /** The last running speed, so 繼續 (and Space) return to it after a pause. */
  private lastRun = 3
  /** Recent resource readings for the top bar's per-sol change. */
  private resLog: { t: number; v: number[] }[] = []

  /** The speed that un-pausing goes back to. */
  get resumeSpeed(): number { return this.lastRun }

  /** Top-bar resources: [icon, name, value, tip]. Order matches resLog's values. */
  private topRes(): { ic: string; name: string; v: number; unit: string; tip: string; low?: boolean }[] {
    const g = this.game
    const s = g.state
    const sh = s.ship
    const sum = (k: keyof Stock) => sh.stock[k] + s.bases.reduce((a, b) => a + b.stock[k], 0)
    const wp = g.winProgress()
    return [
      { ic: 'person', name: '存活人類', v: g.totalHumans(), unit: '', tip: `清醒船員、休眠者與地面居民的總和（不含胚胎）· 地面人口 ${f0(wp.population)}` },
      { ic: 'food', name: '食物', v: sum('food'), unit: 't', tip: '方舟號加上所有基地的存糧' },
      { ic: 'methalox', name: '甲烷液氧', v: sh.stock.methalox, unit: 't', tip: '方舟號的推進劑：登陸艇下降、返航和變軌都靠它', low: sh.stock.methalox < 300 },
      { ic: 'parts', name: '零件', v: sum('parts'), unit: 't', tip: '方舟號加上所有基地的零件：維修、建造和保養都會用到' },
    ]
  }

  /** Change over the last sol for each top-bar resource (null until a sol of history exists). */
  private resDeltas(vals: number[]): (number | null)[] {
    const t = this.game.state.t
    const sol = this.game.solSeconds
    const log = this.resLog
    if (log.length && t < log[log.length - 1].t) log.length = 0 // loaded an older save
    if (!log.length || t - log[log.length - 1].t >= sol / 24) log.push({ t, v: vals })
    while (log.length > 2 && log[1].t <= t - sol) log.shift()
    const old = log[0]
    if (!old || t - old.t < sol * 0.95) return vals.map(() => null)
    const k = sol / (t - old.t)
    return vals.map((v, i) => (v - old.v[i]) * k)
  }

  private renderTop(): void {
    const g = this.game
    const s = g.state
    const sol = g.sol
    const hours = (sol % 1) * g.planet.dayHours
    const years = (s.t / 86400 / 365.25)
    const c = s.climate
    const wp = g.winProgress()
    const done = saga(s).done
    const next = milestonesFor(g).find(m => !optionalMilestone(g, m.id) && done[m.id] === undefined)
    const cur = this.ctl.speedIndex
    if (cur > 0 && this.slowPrev === null) this.lastRun = cur
    const run = cur || this.lastRun
    const slowed = this.slowPrev !== null && cur === REPORT_SPEED
    const res = this.topRes()
    const deltas = this.resDeltas(res.map(r => r.v))
    const resHtml = `<div class="res">${res.map((r, i) => {
      const d = deltas[i]
      const dTxt = d === null ? '' : Math.abs(d) < 0.05 ? '±0' : `${d > 0 ? '+' : '−'}${Math.abs(d) >= 100 ? f0(Math.abs(d)) : f1(Math.abs(d))}`
      const left = d !== null && d < -0.05 && r.v > 0 ? ` · 照目前速度約 ${f0(r.v / -d)} sol 後用完` : ''
      const val = r.unit ? (r.v >= 100 ? f0(r.v) : f1(r.v)) : f0(r.v)
      return `<div class="r" data-tip="${esc(r.name)}|${esc(r.tip)}${d === null ? '' : ` · 過去一個 sol ${dTxt}${r.unit ? ' ' + r.unit : ''}`}${left}">${icon(r.ic)}<span class="nm">${esc(r.name)}</span><b class="${r.low ? 'warn' : ''}">${val}${r.unit ? `<small> ${r.unit}</small>` : ''}</b>${d === null ? '' : `<i class="${d < -0.05 ? 'down' : d > 0.05 ? 'up' : ''}">${dTxt}/sol</i>`}</div>`
    }).join('')}</div>`
    const slowTip = slowed ? ` data-tip="報告中|有人在報告，暫時放慢到 ${SPEEDS[REPORT_SPEED].label}；報告結束後回到 ${SPEEDS[this.slowPrev!].label}。"` : ''
    this.set(this.topbar, `
      <div class="brand">ORBITAL DAWN<small data-tip="${esc(g.planet.name)}|半徑 ${g.planet.radiusKm.toLocaleString()} km · 表面重力 ${(g.planet.gravity / 9.81).toFixed(2)} g · 全球均溫 ${f1(c.temperatureK - 273.15)} °C · 大氣壓 ${f2(c.pressureKPa)} kPa">${esc(g.planet.name)}</small></div>
      <div class="clock">Sol ${Math.floor(sol)} · ${String(Math.floor(hours)).padStart(2, '0')}:${String(Math.floor((hours % 1) * 60)).padStart(2, '0')}
        <span class="muted">（地球 ${years.toFixed(2)} 年）</span></div>
      <div class="timectl${cur === 0 ? ' paused' : ''}">
        <button class="pp${cur === 0 ? ' active' : ''}" data-action="speed" data-arg="${cur === 0 ? run : 0}" data-tip="${cur === 0 ? '繼續|回到 ' + SPEEDS[run].label + '（空白鍵）' : '暫停|空白鍵也可以暫停'}" aria-label="${cur === 0 ? '繼續' : '暫停'}">${cur === 0 ? '▶' : '❚❚'}</button>
        <button class="step" data-action="speed" data-arg="${Math.max(1, run - 1)}" ${run <= 1 ? 'disabled' : ''} data-tip="放慢|數字鍵 1–6 可以直接選速度" aria-label="放慢">◀</button>
        <span class="now${slowed ? ' resume' : ''}"${slowTip}>${cur === 0 ? `<em>已暫停</em>` : SPEEDS[cur].label}</span>
        <button class="step" data-action="speed" data-arg="${Math.min(SPEEDS.length - 1, run + 1)}" ${run >= SPEEDS.length - 1 ? 'disabled' : ''} data-tip="加快|數字鍵 1–6 可以直接選速度" aria-label="加快">▶</button>
      </div>
      ${resHtml}
      <button class="topmore ${this.topMenu ? 'active' : ''}" data-action="topmenu" aria-label="更多" data-tip="更多|存檔、引導、說明、音樂、選單與星球環境">☰</button>
      <div class="tmenu ${this.topMenu ? 'open' : ''}">
        ${resHtml}
        <div class="stats">
          <div class="stat"><b>${f1(c.temperatureK - 273.15)} °C</b><span>全球均溫</span></div>
          <div class="stat"><b>${f2(c.pressureKPa)} kPa</b><span>大氣壓</span></div>
          <div class="stat"><b>${f0(wp.population)}</b><span>地面人口</span></div>
          ${next ? `<div class="stat link menu-goal" data-action="lefttab" data-arg="saga"><b>${esc(next.name)}</b><span>下一個里程碑</span></div>` : ''}
        </div>
        <div class="actions">
          <button data-action="save" title="快速存檔到最近用過的存檔位置（選單可選其他位置）">存檔</button>
          <button data-action="tutorial" class="${this.tutorial.enabled ? 'active' : ''}">引導</button>
          <button data-action="help">說明</button>
          <button data-action="music" class="${this.ctl.musicOn ? 'active' : ''}" title="背景音樂開關" aria-label="背景音樂">♪ 音樂</button>
          <button data-action="menu">選單</button>
        </div>
      </div>`)
  }

  /** Known dust storms, with where the data came from and how old it is. */
  private weatherSection(): string {
    const g = this.game
    const s = g.state
    const obs = s.stormObs ?? []
    const sat = g.hasWeatherSat
    if (!g.hasStorms) return `<h3>天氣</h3>${weatherSlot()}${sat ? '' : '<div class="hint">在「製造」建造氣象衛星，各地的天氣預報會從 3 sol 延長到 6 sol、更準。</div>'}`
    const src = sat ? `氣象衛星即時追蹤，風暴預警 ${g.stormLead} sol` : `${esc(g.tier.ship.name)}經過時更新，風暴預警 ${g.stormLead} sol`
    const rows = obs.map(o => {
      const p = g.predictStorm(o, s.t)
      const age = (s.t - o.t) / g.solSeconds
      const hits = [
        ...s.bases.filter(b => g.tileInStorm(b.col, b.row, p)).map(b => `「${esc(b.name)}」`),
        ...s.missions.filter(m => m.kind === 'recon' && m.phase === 'surface' && g.tileInStorm(m.col, m.row, p)).map(() => '偵查隊'),
      ]
      return `<div class="card compact storm"><div class="title"><b>${o.global ? '全球性沙塵暴' : `沙塵暴 · ${fmtLatLon(p.lat, p.lon)}`}</b>
        <span class="badge ${age > 1 ? 'warn' : ''}">${age < 0.05 ? '即時' : `${f1(age)} sol 前`}</span></div>
        <div class="meta">${o.global ? '覆蓋全球' : `半徑約 ${f0(o.radius * g.planet.radiusKm)} km · 向${o.vLon >= 0 ? '東' : '西'}${o.vLat > 0.004 ? '北' : o.vLat < -0.004 ? '南' : ''}移動 ${f0(Math.hypot(o.vLat, o.vLon) * g.planet.radiusKm)} km/sol`}${hits.length ? ` · <span class="warn">籠罩 ${hits.join('、')}</span>` : ''}</div></div>`
    }).join('')
    return `<h3>天氣 <span class="muted">${src}</span></h3>
      ${weatherSlot()}
      ${rows || '<div class="hint">目前沒有觀測到沙塵暴。</div>'}
      <div class="hint">新沙塵暴提醒：${([['all', '全部'], ['near', '只限影響我方'], ['off', '只記日誌']] as const).map(([k, l]) =>
        `<button class="${(s.stormNotify ?? 'all') === k ? 'active' : ''}" data-action="stormnotify" data-arg="${k}">${l}</button>`).join(' ')}</div>
      ${sat ? '' : '<div class="hint">在「製造」建造氣象衛星，可以即時掌握全球沙塵暴並提早預警，各地的天氣預報也從 3 sol 延長到 6 sol、更準。</div>'}`
  }

  private renderLeft(): void {
    const nReq = this.game.state.requests?.filter(r => !r.auto).length ?? 0
    const g = this.game
    // Tabs with nothing to use them on yet stay away until someone introduces them (sim/unlock.ts).
    const lift = unlocked(g, 'lift')
    const tabs: [LeftTab, string][] = [['status', '狀態'], ['orbit', '軌道'], ['fab', '製造']]
    if (lift || unlocked(g, 'requests')) tabs.push(['requests', `${lift ? '運力' : '請求'}${nReq ? ` <span class="badge warn">${nReq}</span>` : ''}`])
    if (unlocked(g, 'policy') || studyInPolicy(g)) tabs.push(['policy', `方針${g.state.crisis || studyWaits(g) ? ' <span class="badge warn">!</span>' : ''}`])
    if (miningOpen(g)) tabs.push(['mining', `採礦${miningWaits(g) ? ' <span class="badge warn">!</span>' : ''}`])
    tabs.push(['saga', '主線'])
    if (!tabs.some(([k]) => k === this.leftTab)) this.leftTab = 'status'
    let body = ''
    if (this.leftTab === 'status') body = this.shipStatus()
    else if (this.leftTab === 'orbit') body = this.orbitPanel()
    else if (this.leftTab === 'requests') body = this.requestsPanel()
    else if (this.leftTab === 'policy') body = policyPanel(this.game)
    else if (this.leftTab === 'mining') body = miningPanel(this.game)
    else if (this.leftTab === 'saga') body = sagaPanel(this.game, this.view.selected)
    else body = this.fabPanel()
    const scrollEl = this.left.querySelector('.panel-body')
    const scroll = scrollEl?.scrollTop ?? 0
    if (this.setPanel(this.left, `
      <div class="panel-head"><h2>${esc(this.game.tier.ship.name)} · ${esc(this.game.profile.name)}</h2></div>
      <div class="tabs${tabs.length > 6 ? ' many' : ''}">${tabs.map(([k, l]) => `<button data-action="lefttab" data-arg="${k}" class="${k === this.leftTab ? 'active' : ''}">${l}</button>`).join('')}</div>
      <div class="panel-body">${body}</div>`)) this.left.querySelector('.panel-body')!.scrollTop = scroll
  }

  private shipStatus(): string {
    const g = this.game
    const sh = g.state.ship
    const T = g.tier
    const powerOk = sh.powerGen >= sh.powerUse
    const loadFrac = sh.powerUse / Math.max(1, sh.powerGen || T.ship.reactorKw)
    const cond = condition(g)
    const crewFoodSols = sh.crew > 0 ? sh.stock.food / (sh.crew * PERSON.food) : Infinity
    if (sh.landed) return `<div class="hint">${esc(g.tier.ship.name)}已經降落，成為「${esc(g.state.bases.find(b => b.id === sh.landed!.baseId)?.name ?? '')}」。</div>
      ${grid([
        st('fuel', '反應爐燃料', `${f1(sh.reactorYears)} 年`, { cls: sh.reactorYears < 3 ? 'bad' : '' }),
        st('wrench', '船況', pct(cond), { sub: conditionWord(cond) }),
      ])}
      ${this.weatherSection()}
      ${studyRow(g)}`
    return `
      <h3>反應爐與推進</h3>
      ${grid([
        st('reactor', '反應爐負載', `${f0(sh.powerUse)} / ${f0(sh.powerGen)} kW`, { cls: powerOk ? '' : 'bad', wide: true, tip: '目前用電 / 反應爐可輸出功率' }),
        st('wrench', '船況', pct(cond), { cls: cond < 0.3 ? 'bad' : cond < 0.5 ? 'warn' : '', sub: conditionWord(cond), tip: '方舟船況|船體與系統的老化程度。船況下降會讓反應爐輸出、製造速度變差，船員劑量上升。日常維護消耗零件，大修需要地面送上來的材料。詳見「主線」分頁。' }),
        st('fuel', '反應爐燃料', `${f1(sh.reactorYears)} 年`, { cls: sh.reactorYears < 3 ? 'bad' : sh.reactorYears < 8 ? 'warn' : '', sub: `目前負載可撐 ${f0(sh.reactorYears / Math.max(0.2, loadFrac))} 年`, tip: '以滿功率計算的剩餘燃料年數' }),
      ])}
      <div class="bar ${loadFrac > 0.9 ? 'bad' : loadFrac > 0.7 ? 'warn' : ''} spaced"><i style="width:${Math.min(100, loadFrac * 100)}%"></i></div>
      ${grid([
        st('hydrogen', '氫推進劑', `${t(sh.hydrogen)} t`, { sub: `容量 ${t(g.caps().hydrogenT)}`, tip: '主引擎（核熱火箭）用，變軌時消耗' }),
        st('dv', '剩餘 Δv', `${f0(g.shipDeltaV())} m/s`, { tip: '以目前質量與剩餘氫計算的速度變化量' }),
        st('mass', '飛船總質量', `${f0(g.shipMass())} t`),
        st('methalox', '甲烷液氧', `${t(sh.stock.methalox)} t`, { sub: `容量 ${t(g.caps().methaloxT)}`, tip: '登陸艇燃料，每趟下降與回程都要消耗' }),
        st('lander', '登陸艇待命', `${g.landersFree()} / ${sh.landers}`, { sub: `艙位 ${g.caps().bays}` }),
        st('probe', '探測器', `${sh.probes}`),
      ])}
      <h3>人員與貨艙</h3>
      ${grid([
        st('person', '清醒船員', `${sh.crew}`, { sub: `劑量 ${f0(sh.crewDose)} mSv`, tip: '操作飛船、可參加偵查隊；在軌道上會累積輻射劑量' }),
        st('stasis', '休眠人類', f0(sh.stasis)),
        st('embryo', '胚胎', f0(sh.embryos)),
        st('robot', '機器人', f0(sh.robots)),
        st('kit', '前哨登陸套件', `${sh.outpostKits}`),
        ...Object.entries(ITEMS).map(([k, it]) => st(it.icon, it.name, `${sh.items[k] ?? 0}`, { tip: it.tip })),
      ])}
      <h3>船員</h3>
      ${rosterChips(g.peopleAt('ship'), [])}
      ${g.state.fallen?.length ? `<div class="hint" data-tip="殉職者|${esc(g.state.fallen.slice(-12).reverse().map(f => `${f.name}（${f.role}，${f.where}）`).join('、'))}">已有 ${g.state.fallen.length} 人在這次任務中失去生命。</div>` : ''}
      <h3>物資（t）</h3>
      ${grid((['metals', 'polymers', 'parts', 'water', 'food', 'oxygen'] as (keyof Stock)[]).map(k =>
        st(STOCK_ICON[k], STOCK_NAMES[k], t(sh.stock[k]), k === 'food' && crewFoodSols !== Infinity ? { sub: `船員 ${f0(crewFoodSols)} sol` } : {})))}
      ${this.weatherSection()}
      ${studyRow(g)}
    `
  }

  private orbitPanel(): string {
    const g = this.game
    if (g.state.ship.landed) return `<div class="hint">${esc(g.tier.ship.name)}已經降落，成為「${esc(g.state.bases.find(b => b.id === g.state.ship.landed!.baseId)?.name ?? '')}」。軌道上的工作都停了，地面基地的狀況請在地圖上選它查看。</div>`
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

  /** Every outpost's open requests to the ark, in the order the player wants them handled, plus who is in contact. */
  private requestsPanel(): string {
    const g = this.game
    const s = g.state
    const q = g.requestQueue()
    const relay = hasRelaySat(g)
    const rows = q.map((r, i) => {
      const b = s.bases.find(x => x.id === r.baseId)
      return `<div class="card compact"><div class="title"><b>${i + 1}. 「${esc(b?.name ?? '?')}」${esc(r.title)}</b>
          <span class="row tight"><button data-action="requp" data-arg="${r.id}" ${i === 0 ? 'disabled' : ''} title="提前">▲</button><button data-action="reqdown" data-arg="${r.id}" ${i === q.length - 1 ? 'disabled' : ''} title="延後">▼</button></span></div>
        <div class="meta">${esc(r.why)} · ${f1((s.t - r.t) / g.solSeconds)} sol 前</div>
        ${r.auto ? `<div class="row tight mt-1"><span class="good">在份額內，等登陸艇</span><button data-action="reqtake" data-arg="${r.id}">改由我決定</button></div>` : `<div class="row mt-1"><button class="primary" data-action="reqopen" data-arg="${r.id}">處理</button></div>`}</div>`
    }).join('')
    const contacts = s.bases.map(b => {
      const via = contactVia(g, b)
      const next = via === 'none' ? nextPass(g, b.col, b.row, COMM_ELEV) : null
      const cut = agiCut(g, b)
      const label = cut ? `<span class="warn">斷網</span> · ${esc(cut)}，改用本地模型` : via === 'relay' ? '<span class="good">中繼衛星</span>' : via === 'tower' ? '<span class="good">經中繼塔</span>' : via === 'pass' ? '<span class="good">方舟過頂中</span>' : `<span class="warn">失聯</span>${next !== null ? ` · ${f1((next - s.t) / 3600)} 小時後過頂` : ''}`
      return `<div class="mission"><span>${icon('house')} ${esc(b.name)}${hasTower(g, b) ? ' · 中繼塔' : ''}</span><span class="muted">${label}</span></div>`
    }).join('')
    return `${budgetPanel(g)}
      <div class="autorow ${s.requestPopups !== false ? 'on' : ''}" data-tip="自動彈出請求|開啟時，排在最前面的請求會直接跳出對話框；關閉後只有維生物資的緊急請求會跳出，其餘在這裡依順序處理。">
        <span>${icon('lander')}<span class="one">自動彈出請求：<b>${s.requestPopups !== false ? '開' : '關'}</b></span></span>
        <button data-action="reqpopups">${s.requestPopups !== false ? '改在清單處理' : '開啟'}</button>
      </div>
      <h3>哨站請求 <span class="muted">方舟一次只能照顧一部分，用 ▲▼ 排定先後</span></h3>
      ${rows || '<div class="hint">目前沒有待處理的請求。</div>'}
      <h3>通訊 <span class="muted">${relay ? '中繼衛星全天候連線' : '方舟只在過頂的幾分鐘內和哨站通聯'}</span></h3>
      ${contacts || '<div class="hint">還沒有哨站。</div>'}
      <div class="hint">${relay ? `哨站在線時，機器人由${AGI_NAME}協助判斷。遇到沙塵暴之類的天災，當地會暫時斷網，機器人改用本地模型，效率降到 ${pct(OFFLINE_ROBOT_EFF)}，中繼衛星的加成也暫停。鄰近的地面中繼塔可以把線路接回來。` : `失聯的哨站照常運作，但機器人連不上${AGI_NAME}，改用本地模型，效率降到 ${pct(OFFLINE_ROBOT_EFF)}，回報與請求要等下次過頂。在「製造」建造通訊中繼衛星，或在哨站蓋地面中繼塔互相轉發，可以減少失聯。`}</div>`
  }

  private fabPanel(): string {
    const g = this.game
    if (g.state.ship.landed) return `<div class="hint">${esc(g.tier.ship.name)}已經降落，成為「${esc(g.state.bases.find(b => b.id === g.state.ship.landed!.baseId)?.name ?? '')}」。軌道上的工作都停了，地面基地的狀況請在地圖上選它查看。</div>`
    const sh = g.state.ship
    const caps = g.caps()
    // One chip per material, the ones the hold is short of in amber.
    const chips = (c: Partial<Stock>, el = 0, ...rest: string[]) => `<div class="bcs">${[
      ...Object.entries(c).map(([k, v]) => `<span class="bc${sh.stock[k as keyof Stock] < v! ? ' lack' : ''}">${STOCK_NAMES[k as keyof Stock]} ${v}</span>`),
      ...(el ? [`<span class="bc${(sh.items.electronics ?? 0) < el ? ' lack' : ''}">精密電子 ${el}</span>`] : []),
      ...rest.map(x => `<span class="bc">${x}</span>`)].join('')}</div>`
    const lineBtn = (kind: string, id: string, line: 'print' | 'assembly', label: string) =>
      caps[line] < 1 ? `<span class="muted" title="需要${LINE_NAMES[line]}模組">缺${LINE_NAMES[line]}</span>` : `<button data-action="fab" data-arg="${kind}:${id}">${label}</button>`
    const views: [FabView, string, string][] = [['make', '生產', 'kit'], ['sat', '衛星', 'orbit'], ['module', '模組', 'wrench']]
    let body = ''
    if (this.fabView === 'make') {
      const made = (p: { yields: { probes?: number; robots?: number; outpostKits?: number; landers?: number; items?: Record<string, number>; stock?: Partial<Stock> } }) => {
        const y = p.yields
        return y.probes ? sh.probes : y.robots ? f0(sh.robots) : y.outpostKits ? sh.outpostKits : y.landers ? sh.landers
          : y.items ? sh.items[Object.keys(y.items)[0]] ?? 0 : y.stock ? `${t(sh.stock[Object.keys(y.stock)[0] as keyof Stock])} t` : 0
      }
      body = g.tier.products.map(p => {
        const line = fabLine('product', p.id)
        return `<div class="card build"><div class="title"><b>${p.name} <small class="muted">現有 ${made(p)}</small></b>${lineBtn('product', p.id, line, '生產')}</div>${chips(p.cost, 0, `${p.buildSols} sol`)}</div>`
      }).join('')
    } else if (this.fabView === 'sat') {
      const up = g.tier.orbital.filter(f => sh.facilities.includes(f.id))
      body = `${up.length ? `<div class="hint">運作中：${up.map(f => `<a class="unitlink" data-action="focusunit" data-arg="sat:${f.id}" title="鏡頭跟隨" data-tip="${esc(f.name)}|${esc(f.description)}">${icon('orbit')} ${f.name}</a>`).join('、')}</div>` : ''}
        ${g.tier.orbital.filter(f => !up.includes(f) && (!f.telescope || unlocked(g, 'telescope')) && !f.refinery).map(f => {
          const queued = sh.fabQueue.some(j => j.kind === 'facility' && j.id === f.id)
          return `<div class="card build"><div class="title"><b>${f.name}</b>${queued ? '<span class="muted">已排入</span>' : lineBtn('facility', f.id, 'assembly', '建造')}</div><div class="desc">${f.description}</div>${chips(f.cost, f.electronics, `${f.buildSols} sol`, `耗電 ${f.shipPower} kW`)}</div>`
        }).join('')}`
    } else {
      const bulk = BULK_KEYS.reduce((a, k) => a + sh.stock[k], 0)
      const capRow = (ic: string, label: string, used: number, cap: number) =>
        `<div class="caprow"><span>${icon(ic)} ${label}</span><span class="num ${used > cap ? 'bad' : ''}">${t(used)} / ${t(cap)}</span><div class="bar ${used / Math.max(1, cap) > 0.95 ? 'warn' : ''}"><i style="width:${Math.min(100, (used / Math.max(1, cap)) * 100)}%"></i></div></div>`
      const counts = new Map<string, number>()
      for (const id of sh.modules) counts.set(id, (counts.get(id) ?? 0) + 1)
      body = `
      <h3>已裝模組 <span class="muted num">${caps.slotsUsed} / ${caps.slots} 格</span></h3>
      <div class="slotbar">${sh.modules.flatMap(id => { const d = MODULE_MAP.get(id); return d ? Array(d.slots).fill(`<i title="${d.name}">${icon(d.icon)}</i>`) : [] }).join('')}${Array(Math.max(0, caps.slots - caps.slotsUsed)).fill('<i class="empty"></i>').join('')}</div>
      <div class="modlist">${[...counts].map(([id, n]) => { const d = MODULE_MAP.get(id)!; return `<div class="mod" data-tip="${esc(d.name)}|${esc(d.description)}">${icon(d.icon)}<span><b>${d.name}${n > 1 ? ` ×${n}` : ''}</b><small>${d.short}</small></span><button data-action="modrm" data-arg="${id}" title="拆除一個，回收一半材料">拆除</button></div>` }).join('')}</div>
      <h3>容量</h3>
      <div class="caps">
        ${capRow('mass', '貨艙', bulk, caps.cargoT)}
        ${capRow('methalox', '甲烷液氧', sh.stock.methalox, caps.methaloxT)}
        ${capRow('hydrogen', '液氫', sh.hydrogen, caps.hydrogenT)}
        ${caps.stasisCap || sh.stasis ? capRow('stasis', '休眠艙', sh.stasis, caps.stasisCap) : ''}
        ${caps.embryoCap || sh.embryos ? capRow('embryo', '胚胎庫', sh.embryos, caps.embryoCap) : ''}
        ${capRow('lander', '機庫（登陸艇＋組裝中衛星）', sh.landers + sh.fabQueue.filter(j => j.kind === 'facility' || j.id === 'lander').length, caps.bays)}
      </div>
      <h3>加裝模組</h3>
      ${MODULES.filter(d => d.cost && (!d.seaLanding || g.terrain.ocean)).map(d => `<div class="card build"><div class="title"><b data-tip="${esc(d.name)}|${esc(d.description)}">${icon(d.icon)} ${d.name}</b>${caps.assembly < 1 ? '<span class="muted">缺機械組裝</span>' : `<button data-action="modadd" data-arg="${d.id}">加裝</button>`}</div><div class="bfx"><span>${d.short}</span></div>${chips(d.cost!, d.electronics, `${d.slots} 格`, `${d.buildSols} sol`)}</div>`).join('')}`
    }
    return `
      ${worksStrip(arkWorks(g), '生產線閒置中')}
      <div class="cats">${views.map(([k, l, ic]) => `<button data-action="fabview" data-arg="${k}" class="${k === this.fabView ? 'active' : ''}">${icon(ic)}<span>${l}</span></button>`).join('')}</div>
      ${body}`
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
    const f = this.view.currentFocus
    if (!sel && (f.kind === 'ship' || f.kind === 'unit')) {
      const panel = this.unitPanel(f.kind === 'ship' ? 'ship' : f.key)
      if (panel) { this.setPanel(this.right, panel); return }
    }
    if (!sel) {
      this.setPanel(this.right, `<div class="panel-head"><h2>地表</h2></div><div class="panel-body">
        <div class="empty">點選星球表面的一個區域來查看資料、投放探測器、派遣偵查隊或建立前哨。<br><br>
        雙擊可以把鏡頭拉近到那個區域。</div>
        ${this.recommendedList()}
        ${g.state.bases.length ? '<h3>基地</h3>' + g.state.bases.map(b => `<div class="card"><div class="title"><b>${esc(b.name)}</b><button data-action="gotobase" data-arg="${b.id}">前往</button></div><div class="meta">${baseSpecialty(g, b).name} · ${g.basePopulation(b)} 人 · ${b.robots} 機器人 · ${b.buildings.filter(x => x.done).length} 建築 · ${routesOf(g, b.id).filter(r => r.done).length} 條路線</div></div>`).join('') : ''}
      </div>`)
      return
    }
    const base = g.baseAt(sel.col, sel.row)
    const head = this.tileHeader(sel.col, sel.row, !!base)
    let body = ''
    if (base) {
      const tabs: [BaseTab, string][] = [['overview', '概況'], ['build', '建造'], ['grow', '發展']]
      if (unlocked(g, 'network')) tabs.push(['network', '網路'])
      else if (this.baseTab === 'network') this.baseTab = 'overview'
      body = `<div class="tabs inset">${tabs.map(([k, l]) => `<button data-action="basetab" data-arg="${k}" class="${k === this.baseTab ? 'active' : ''}">${l}</button>`).join('')}</div>`
      if (this.baseTab === 'overview') body += this.baseOverview(base)
      else if (this.baseTab === 'network') body += this.baseNetwork(base)
      else if (this.baseTab === 'grow') body += this.baseGrow(base)
      else body += this.baseBuild(base)
    } else {
      const known = g.tileView(sel.col, sel.row)
      body = this.siteSection(sel.col, sel.row) + this.tileInfo(sel.col, sel.row)
        + this.tileActions(sel.col, sel.row) + (known.scan > 0 || known.surveyed ? weatherSlot(sel) : '')
    }
    if (this.setPanel(this.right, `${head}<div class="panel-body">${body}</div>`)) this.right.querySelector('.panel-body')!.scrollTop = scroll
  }

  /**
   * Follow a unit with the camera and show its panel ('ship', 'sat:x', 'm:id',
   * 'c:id', 'b:id'). An outpost's panel is its region's (tabs and all); the
   * camera looks at it from an angle.
   */
  focusUnit(key: string): void {
    // The landed ark is a base on the ground now: "the ark" means that base.
    const landed = this.game.state.ship.landed
    if (key === 'ship' && landed) key = `b:${landed.baseId}`
    const b = key.startsWith('b:') ? this.game.state.bases.find(x => x.id === Number(key.slice(2))) : undefined
    if (key.startsWith('b:') && !b) return
    this.view.select(b ? { col: b.col, row: b.row } : null)
    this.view.setFocus(key === 'ship' ? { kind: 'ship' } : { kind: 'unit', key })
    this.showDrawer('right')
    this.reportQueue = []
    this.lastReport = null
    this.render(true)
    const said = this.lastReport as { p: Person; text: string } | null
    if (said) { this.showComm(said.p, said.text); this.commIsStatus = !this.commEl.hidden }
    else this.hideComm()
  }

  /** Someone on the unit speaking up: who, and what they say. The big face floats over the map. */
  private report(p: { name: string; role: string; kind?: Person['kind']; id?: number; art?: string } | undefined, text: string): string {
    const who = p ?? { name: '自動遙測', role: '無人系統' }
    const initial = p ? [...p.name][0] : '⌁'
    const pic = p?.kind ? face(p as Person, 'face') : ''
    // A crew member with a face reports only on the floating card over the main view.
    if (pic) { this.lastReport = { p: p as Person, text }; return '' }
    const avatar = `<div class="avatar">${esc(initial)}</div>`
    return `<div class="report">${avatar}<div><div class="who"><b>${esc(who.name)}</b> <span class="muted">${esc(who.role)}</span></div><div class="say">${text}</div></div></div>`
  }

  /** The unit the camera is on, as report keys use it ('ship', 'm:3', 'c:2', 'b:7'), or ''. */
  private focusKey(): string {
    const f = this.view.currentFocus
    if (f.kind === 'ship') return 'ship'
    if (f.kind === 'unit') return f.key
    const sel = this.view.selected ?? (f.kind === 'tile' ? f : null)
    const b = sel && this.game.baseAt(sel.col, sel.row)
    return b ? `b:${b.id}` : ''
  }

  /** Who on this unit speaks for it (a role pattern picks among them). */
  private reporter(unit: string, who?: string): Person | undefined {
    const g = this.game
    const re = who ? new RegExp(who) : null
    const pick = (ppl: Person[]) => (re && ppl.find(p => re.test(p.role))) || ppl[0]
    const [k, id] = unit.split(':')
    if (k === 'ship' && re?.test(AGI.role)) return AGI
    if (k === 'ship') return pick(g.peopleAt('ship')) ?? pick(g.peopleAt('ship', 'robot'))
    if (k === 'm') {
      const m = g.state.missions.find(x => x.id === Number(id))
      return pick(g.peopleAt(`m${id}`)) ?? pick(g.peopleAt(`m${id}`, 'robot'))
        ?? (m?.baseId !== undefined && m.kind === 'transport' ? undefined : pick(g.peopleAt('ship').filter(p => /駕駛|領航|通訊/.test(p.role))) ?? g.peopleAt('ship')[0])
    }
    if (k === 'b') {
      // A base line with a role pattern comes from whoever does that job there (builders on
      // construction, the doctor on births), else from the manager.
      const b = g.state.bases.find(x => x.id === Number(id))
      if (!b) return undefined
      const hit = re && (g.peopleAt(b.id).find(p => re.test(p.role)) ?? g.peopleAt(b.id, 'robot').find(p => re.test(p.role)))
      return hit || g.manager(b) || g.peopleAt(b.id, 'robot')[0]
    }
    if (k === 'c') {
      const c = g.state.convoys?.find(x => x.id === Number(id))
      const from = c && g.state.bases.find(x => x.id === c.from)
      return g.peopleAt(`c${id}`)[0] ?? g.peopleAt(`c${id}`, 'robot')[0] ?? (from ? g.manager(from) : undefined)
    }
    return undefined
  }

  /** A unit reported something: if the camera is on it, queue it for the comm card. */
  onReport(r: UnitReport): void {
    const key = this.focusKey()
    if (!key || !r.units.includes(key)) return
    if (key !== this.reportFocus) { this.reportQueue = []; this.reportFocus = key }
    const p = this.reporter(key, r.who)
    if (!p || !talkingFace(p)) return
    const q = this.reportQueue
    // The same running count (survey steps...) replaces its older line instead of piling up.
    const same = r.merge ? q.find(x => x.merge === r.merge && x.lines.length === 1) : undefined
    if (same) { same.lines = [r.text]; same.p = p; if (r.level !== 'info') same.level = r.level; return }
    // A burst: fold into the last waiting card from the same person (a few lines at most).
    const last = q[q.length - 1]
    if (q.length >= 2 && last && last.p.id === p.id && last.lines.length < 3 && !r.merge && !last.merge) {
      last.lines.push(r.text)
      if (r.level === 'bad' || (r.level === 'warn' && last.level !== 'bad')) last.level = r.level
      return
    }
    q.push({ p, lines: [r.text], level: r.level, merge: r.merge })
    if (q.length > 6) q.splice(0, q.length - 6)
    this.pumpReports()
  }

  /** Show the next queued report if the card is free; put the speed back once they are all done. */
  pumpReports(): void {
    const key = this.focusKey()
    if (key !== this.reportFocus) { this.reportQueue = []; this.reportFocus = key }
    if (this.commIsStatus && (this.reportQueue.length || this.msQueue.length) && !this.commEl.hidden) this.hideComm()
    const busy = !this.commEl.hidden
    const free = !this.dialogOpen && !overlayUp()
    if (!busy && free && this.msQueue.length) {
      this.showMilestone(this.msQueue.shift()!)
      return
    }
    if (!busy && this.reportQueue.length && free) {
      const r = this.reportQueue.shift()!
      const text = r.lines.length > 1 ? r.lines.map(l => `<div class="comm-line">${l}</div>`).join('') : r.lines[0]
      this.showComm(r.p, text, this.reportQueue.length ? 1500 : 3500, r.level)
      if (!this.commEl.hidden) {
        if (this.ctl.autoSlow && this.ctl.speedIndex > REPORT_SPEED) {
          this.slowPrev ??= this.ctl.speedIndex
          this.ctl.setSpeed(REPORT_SPEED)
        }
      }
      return
    }
    if (!busy && !this.reportQueue.length && this.slowPrev !== null && !this.dialogOpen) {
      // Only undo our own slow-down: the player may have picked a speed meanwhile.
      if (this.ctl.speedIndex === REPORT_SPEED) this.ctl.setSpeed(this.slowPrev)
      if (this.ctl.speedIndex !== 0) this.slowPrev = null
    }
  }

  /** The player picked a speed: that wins over the report slow-down. */
  cancelReportSlow(): void {
    this.slowPrev = null
  }

  /** Time is slowed for a report (shown on the speed bar). */
  get reportSlowed(): boolean {
    return this.slowPrev !== null
  }

  /** Show the floating comm card; it goes away on click, or a while after they stop talking. */
  private showComm(p: Person, text: string, linger = 4000, level: UnitReport['level'] = 'info'): void {
    this.hideComm()
    const art = talkingFace(p)
    if (!art) return
    this.commEl.innerHTML = `<div class="comm-face">${art}</div><div class="comm-body"><div class="comm-who"><b>${esc(p.kind === 'robot' ? this.game.loc(p.name) : p.name)}</b> <span class="muted">${esc(p.role)}</span></div><div class="comm-say">${this.game.loc(text)}</div><div class="comm-hint muted">${this.reportQueue.length ? `還有 ${this.reportQueue.length} 則報告 · ` : ''}點一下關閉</div></div>`
    this.commEl.classList.toggle('lv-warn', level === 'warn')
    this.commEl.classList.toggle('lv-bad', level === 'bad')
    this.commEl.classList.toggle('lv-good', level === 'good')
    this.commEl.hidden = false
    this.commEl.classList.remove('out')
    this.commFace = animatePortrait(this.commEl.querySelector('.comm-face')!)
    this.ctl.sound('radio')
    const talk = Math.min(6000, 600 + text.replace(/<[^>]*>/g, '').length * 45)
    this.commFace.speakFor(talk)
    this.commTimer = window.setTimeout(() => {
      this.commEl.classList.add('out')
      this.commTimer = window.setTimeout(() => { this.hideComm(); this.pumpReports() }, 400)
    }, talk + linger)
  }

  /** Queue a milestone for the notice slot. It does not stop time: nothing needs deciding. */
  queueMilestone(m: { id?: string; name: string; text: string }): void {
    this.msQueue.push(m)
    this.pumpReports()
  }

  private showMilestone(m: { id?: string; name: string; text: string }): void {
    this.hideComm()
    this.commEl.innerHTML = `<div class="comm-flag">${icon('flag')}</div><div class="comm-body"><div class="comm-who eyebrow">里程碑</div><div class="comm-title">${m.name}</div><div class="comm-say">${m.text}</div><div class="comm-hint muted"><button data-ms="saga">${icon('flag')} 查看主線</button>${this.msQueue.length ? `還有 ${this.msQueue.length} 個里程碑 · ` : ''}點一下關閉</div></div>`
    this.commEl.classList.remove('lv-warn', 'lv-bad')
    this.commEl.classList.add('lv-good', 'ms-notice')
    this.commEl.hidden = false
    this.commEl.classList.remove('out')
    this.commMs = m
    this.commShownAt = performance.now()
    this.ctl.sound('milestone')
    const read = Math.min(9000, 4000 + m.text.replace(/<[^>]*>/g, '').length * 60)
    this.commTimer = window.setTimeout(() => {
      this.commEl.classList.add('out')
      this.commTimer = window.setTimeout(() => { this.hideComm(); this.pumpReports() }, 400)
    }, read)
  }

  private hideComm(): void {
    clearTimeout(this.commTimer)
    this.commMs = null
    this.commEl.classList.remove('ms-notice')
    this.commFace?.destroy()
    this.commFace = null
    this.commEl.hidden = true
    this.commEl.classList.remove('out')
    this.commEl.innerHTML = ''
    this.commIsStatus = false
  }

  private unitPanel(key: string): string | null {
    const g = this.game
    const s = g.state
    const sh = s.ship
    const crew = g.peopleAt('ship')
    const byRole = (re: RegExp) => crew.find(p => re.test(p.role)) ?? crew[0]
    const back = `<button data-action="focus" data-arg="ship">${icon('ship')} 回到方舟</button>`
    const head = (title: string, sub: string) => `<div class="panel-head"><h2>${title}</h2><div class="muted mt-1">${sub}</div></div>`
    const hrs = (sec: number) => sec > 2 * 3600 ? `${f1(sec / g.solSeconds)} sol` : sec > 3600 ? `${f1(sec / 3600)} 小時` : `${f0(sec / 60)} 分鐘`
    if (key === 'ship') {
      const caps = g.caps()
      const load = sh.powerUse / Math.max(1, sh.powerGen)
      const job = sh.fabQueue[0]
      const jobName = job ? (job.kind === 'product' ? g.tier.products.find(x => x.id === job.id)?.name : job.kind === 'facility' ? g.tier.orbital.find(x => x.id === job.id)?.name : MODULE_MAP.get(job.id)?.name) : ''
      const foodSols = sh.crew ? sh.stock.food / (sh.crew * PERSON.food) : Infinity
      const warn = [sh.powerGen < sh.powerUse ? '電力不足，休眠艙有危險' : '', foodSols < 30 ? `船員食物只剩 ${f0(foodSols)} sol` : '', sh.reactorYears < 5 ? '反應爐燃料快用完了' : ''].filter(Boolean)
      const say = `反應爐負載 ${pct(load)}，燃料還能撐 ${f1(sh.reactorYears / Math.max(0.2, load))} 年。${g.landersFree()} / ${sh.landers} 艘登陸艇待命${job ? `，生產線正在做${jobName}（${pct(job.progress)}）` : '，生產線閒置'}。${warn.length ? `<span class="warn">注意：${warn.join('；')}。</span>` : '全船狀況正常。'}`
      return `${head(`${g.tier.ship.name}`, `軌道 ${f0(s.orbit.altKm)} km · 傾角 ${f0(s.orbit.inc / DEG)}°`)}<div class="panel-body">
        ${this.report(byRole(/船長/), say)}
        ${grid([
          st('reactor', '反應爐負載', `${f0(sh.powerUse)} / ${f0(sh.powerGen)} kW`, { wide: true, cls: load > 1 ? 'bad' : '' }),
          st('dv', '剩餘 Δv', `${f0(g.shipDeltaV())} m/s`),
          st('lander', '登陸艇', `${g.landersFree()} / ${sh.landers}`, { sub: `艙位 ${caps.bays}` }),
          st('person', '清醒船員', `${sh.crew}`, { sub: `劑量 ${f0(sh.crewDose)} mSv` }),
          st('stasis', '休眠人類', f0(sh.stasis)),
          st('mass', '模組槽', `${caps.slotsUsed} / ${caps.slots}`),
          st('orbit', '衛星', `${sh.facilities.length}`),
        ])}
        <div class="acts mt-2">
          <button class="act" data-action="lefttab" data-arg="fab">${icon('parts')}<span><b>製造</b><small>加裝模組、生產、衛星</small></span></button>
          <button class="act" data-action="lefttab" data-arg="orbit">${icon('orbit')}<span><b>軌道</b><small>調整高度與傾角</small></span></button>
        </div>
        ${sh.facilities.length ? `<h3>運作中的衛星</h3>${sh.facilities.map(id => `<div class="card compact"><div class="title"><a class="unitlink" data-action="focusunit" data-arg="sat:${id}">${icon('orbit')} ${g.tier.orbital.find(o => o.id === id)?.name ?? id}</a></div></div>`).join('')}` : ''}
      </div>`
    }
    const [k, id] = key.split(':')
    if (k === 'sat') {
      const def = g.tier.orbital.find(o => o.id === id)
      if (!def || !sh.facilities.includes(id)) return null
      const obs = s.stormObs?.length ?? 0
      const linked = s.bases.length
      const cutOff = s.bases.filter(b => agiCut(g, b))
      const say = id === 'relay' ? `中繼鏈路正常，${linked > cutOff.length ? `${linked - cutOff.length} 座哨站在線，` : ''}地面機器人隨時都有${AGI_NAME}協助。${cutOff.length ? `${cutOff.map(b => `「${b.name}」`).join('、')}因為天災暫時斷網，機器人先用本地模型工作。` : ''}`
        : id === 'weathersat' && !g.hasStorms ? '太陽活動監看中，各地天氣和太陽粒子事件能預報 6 sol。'
        : id === 'weathersat' ? `全球雲圖更新中，${obs ? `目前追蹤 ${obs} 場沙塵暴` : '目前沒有看到沙塵暴'}，沙塵暴可提前 ${g.stormLead} sol 預警，各地天氣能預報 6 sol。`
        : def.telescope ? `巡天進行中，${meteorView(g) ? '正在追蹤一顆靠近的隕石。' : g.state.craters?.length ? `已記錄 ${g.state.craters.length} 個新隕石坑，沒有隕石會落在哨站附近。` : '沒有隕石會落在哨站附近。'}`
        : def.refinery ? `${Object.values(s.mining?.pile ?? {}).some(v => v > 0) ? '正在煉小行星來的礦石。' : '拖船待命中，等待礦箱。'}`
        : id === 'powersat' ? `微波輸電運作中，總功率 ${f0(def.beamedPowerKw ?? 0)} kW，分給有整流天線的哨站。`
        : `${def.name}運作正常。`
      return `${head(def.name, '運作中的軌道設施')}<div class="panel-body">
        ${this.report(byRole(id === 'relay' ? /通訊/ : /系統|領航/), say)}
        <div class="card"><div class="desc">${def.description}</div><div class="meta">耗電 ${def.shipPower} kW（由方舟供應）</div></div>
        <div class="uacts">${back}</div>
      </div>`
    }
    if (k === 'c') {
      const c = s.convoys?.find(x => x.id === Number(id))
      if (!c) return null
      const to = s.bases.find(b => b.id === c.to)
      const from = s.bases.find(b => b.id === c.from)
      const left = Math.max(0, c.km - c.done) / c.speedKm
      const dest = c.kind === 'pioneer' ? `新據點「${esc(c.name ?? '')}」` : `「${esc(to?.name ?? '?')}」`
      const say = c.held ? `沙塵暴擋住了去路，我們停車等待。已走 ${f0(c.done)} / ${f0(c.km)} km。` : `往${dest}前進中，已走 ${f0(c.done)} / ${f0(c.km)} km，大約 ${f1(left)} sol 後抵達。`
      return `${head(c.kind === 'pioneer' ? '拓荒隊' : '遷移車隊', `從「${esc(from?.name ?? '?')}」出發`)}<div class="panel-body">
        ${this.report(g.peopleAt(`c${c.id}`)[0], say)}
        <div class="bar spaced"><i style="width:${Math.min(100, (c.done / Math.max(1, c.km)) * 100)}%"></i></div>
        ${grid([st('person', '人員', `${c.adults}`), st('robot', '機器人', `${c.robots}`), st('target', '剩餘', `${f0(c.km - c.done)} km`)])}
        <div class="uacts">${c.kind !== 'pioneer' && to ? `<button data-action="gotobase" data-arg="${to.id}">${icon('house')} 查看目的地</button>` : ''}${back}</div>
      </div>`
    }
    if (k === 'm') {
      const m = s.missions.find(x => x.id === Number(id))
      if (!m) return null
      const kinds: Record<string, string> = { probe: '探測器', recon: '偵查隊', outpost: '建站隊', transport: '運輸登陸艇', rescue: '救援登陸艇', airlift: '空運登陸艇' }
      const where = g.tileName(m.col, m.row)
      const left = Math.max(0, m.phaseEnd - s.t)
      const team = g.peopleAt(`m${m.id}`)
      const speaker = team[0] ?? (m.kind === 'probe' ? undefined : byRole(/駕駛|領航/))
      const p = m.payload
      let say = ''
      let extra = ''
      if (m.phase === 'scheduled') say = `我們在船上待命，方舟約 ${hrs(left)}後經過 ${where} 上空就出發。`
      else if (m.phase === 'descent') say = m.stormHold ? `${where} 有${holdName(m)}，我們在軌道上盤旋等待。` : `下降中，約 ${hrs(left)}後在 ${where} 著陸。`
      else if (m.phase === 'ascent') say = `任務完成，正在返回${g.tier.ship.name}，約 ${hrs(left)}後對接。`
      else if (m.phase === 'drive') say = m.stormHold ? '前面是沙塵暴，我們停車等待。' : `開往 ${where}，已走 ${f0(m.road!.done)} / ${f0(m.road!.km)} km，約 ${hrs(left)}後抵達。`
      else if (m.phase === 'return') say = `任務完成，正在開回「${esc(s.bases.find(b => b.id === m.road!.home)?.name ?? '哨站')}」，還有 ${f0(Math.max(0, m.road!.km - m.road!.done))} km，約 ${hrs(left)}後抵達。`
      else if (m.phase === 'hop') say = `跳躍飛行中，約 ${hrs(left)}後抵達。`
      if (m.road && m.phase !== 'surface') {
        const supply = m.supplyUntil ? (m.supplyUntil - s.t) / g.solSeconds : 0
        extra = `<div class="bar spaced"><i style="width:${Math.min(100, (m.road.done / Math.max(1, m.road.km)) * 100)}%"></i></div>
          ${grid([
            st('person', '隊員', `${p.crew}`, { sub: m.injured ? `${m.injured} 傷` : '' }),
            st('robot', '機器人', `${p.robots}`, { sub: m.robotsDown ? `${m.robotsDown} 故障` : '' }),
            ...(p.crew ? [st('food', '補給', `${f1(Math.max(0, supply))} sol`, { cls: supply < 2 ? 'bad' : supply < 4 ? 'warn' : '' })] : []),
            st('research', '已調查', `${m.surveyedN ?? 0} 區域`),
          ])}`
      }
      if (m.kind === 'recon' && m.phase === 'surface') {
        const n = m.surveyedN ?? 0
        const finds = (s.finds ?? []).filter(x => x.t >= (m.landT ?? 0) && Math.abs(x.row - m.row) <= 2)
        const supply = m.supplyUntil ? (m.supplyUntil - s.t) / g.solSeconds : 0
        const stay = m.stormHold ? '' : `預定還要停留 ${hrs(left)}。`
        say = `${m.stormHold ? `${holdName(m)}中${m.road ? '先不上路，大家待在車裡' : '無法起飛，大家待在登陸艇裡'}。` : ''}目前調查了 ${n} 個區域${finds.length ? `，找到${finds.map(x => FIND_INFO[x.kind].name).join('、')}` : '，還沒有特別的發現'}。${stay}補給還能撐 ${f1(Math.max(0, supply))} sol。${m.injured ? `有 ${m.injured} 人受傷。` : ''}${m.robotsDown ? `${m.robotsDown} 台機器人故障。` : ''}`
        extra = `
          <div class="title mt-1"><span>調查進度</span><span class="num">${n} / 25 個區域</span></div>
          <div class="bar"><i style="width:${(n / 25) * 100}%"></i></div>
          ${grid([
            st('person', '隊員', `${p.crew}`, { sub: m.injured ? `${m.injured} 傷` : '' }),
            st('robot', '機器人', `${p.robots}`, { sub: m.robotsDown ? `${m.robotsDown} 故障` : '' }),
            st('food', '補給', `${f1(Math.max(0, supply))} sol`, { cls: supply < 2 ? 'bad' : supply < 4 ? 'warn' : '' }),
            st('dose', '地表劑量', `${f0(m.dose ?? 0)} mSv`),
          ])}
          ${weatherSlot(m)}
          ${team.length ? `<div class="chips">${team.map(x => { const r = reconRole(x.role); return `<span class="chip human" data-tip="${esc(x.name)}|${esc(x.role)}${r ? ' · ' + esc(ROLE_INFO[r].effect) : ''}">${icon('person')}${esc(x.name)}${r ? `<i style="font-style:normal;color:#ffd36b;margin-left:3px">${ROLE_INFO[r].label}</i>` : ''}</span>` }).join('')}</div>` : ''}
          ${finds.length ? finds.map(x => `<div class="card find">${icon(FIND_INFO[x.kind].icon)}<div><b>${FIND_INFO[x.kind].name} · ${g.tileName(x.col, x.row)}</b><small>${FIND_INFO[x.kind].effect}</small></div></div>`).join('') : ''}`
      } else if (m.phase === 'surface') {
        const site = waitsFor(g, m), sols = site ? setupLeft(g, site) : 0
        say = site ? `組員還住在艇上，等「${esc(site.name)}」完工我們才起飛${Number.isFinite(sols) ? `，大約還要 ${f1(sols)} sol` : ''}。` : `已在 ${where} 著陸，地面作業中，約 ${hrs(left)}後起飛。`
      }
      if (m.kind !== 'recon' && (p.colonists || p.crew || p.robots)) extra += grid([st('person', '乘員', `${p.colonists + p.crew}`), st('robot', '機器人', `${p.robots}`)])
      const recall = canRecall(m) ? `<button class="primary" data-action="recall" data-arg="${m.id}">${m.road ? `${icon('house')} 撤退回哨站` : `${icon('lander')} 撤退回方舟`}</button>` : ''
      return `${head(kinds[m.kind] ?? '任務', where)}<div class="panel-body">
        ${this.report(speaker, say || `${kinds[m.kind]}任務進行中。`)}
        ${extra}
        <div class="uacts">${recall}<button data-action="unitsite" data-arg="${m.col},${m.row}">${icon('target')} 查看目標地區</button>${back}</div>
      </div>`
    }
    return null
  }

  private tileHeader(col: number, row: number, isBase: boolean): string {
    const g = this.game
    const v = g.tileView(col, row)
    const base = g.baseAt(col, row)
    return `<div class="panel-head"><h2>${base ? esc(base.name) : '地區 ' + g.tileName(col, row)}</h2>
      <div class="mt-1">${isBase ? `<span class="muted">${g.tileName(col, row)}</span> ` : ''}
      ${v.surveyed ? '<span class="badge good">地面已確認</span>' : v.scan > 0 ? `<span class="badge">軌道掃描 ${pct(v.scan)}</span>` : '<span class="badge warn">未測繪</span>'}
      ${v.polarCap ? '<span class="badge">極冠</span>' : ''}
      ${(g.state.craters ?? []).filter(c => { const t = Terrain.tileAt(c.lat, c.lon); return t.col === col && t.row === row }).slice(-1).map(c => `<span class="badge" data-tip="新隕石坑|${Math.round((g.state.t - c.t) / g.solSeconds)} sol 前砸出來的，直徑約 ${c.d} 公尺。">新隕石坑</span>`).join('')}
      ${base?.setup ? '<span class="badge warn">建站中</span>' : base ? `<span class="badge lvl" data-tip="哨站等級|${esc(levelTip(base))}">Lv${levelOf(base)} ${levelDef(base).name}</span>` : ''}
      ${!base && annexAt(g, col, row) ? `<span class="badge good">${esc(annexTitle(annexAt(g, col, row)!.base, annexAt(g, col, row)!.annex))}</span>` : ''}
      ${base ? (() => {
        const via = contactVia(g, base)
        const cut = agiCut(g, base)
        if (cut) return `<span class="badge warn" data-tip="斷網|${esc(cut)}切斷了連線，機器人改用本地模型，效率較低。緊急頻道還能傳文字，回報和請求不受影響。">斷網</span>`
        return via === 'none' ? `<span class="badge warn" data-tip="失聯|方舟不在上空，機器人連不上${AGI_NAME}，改用本地模型，回報要等下次過頂。">失聯</span>` : `<span class="badge good" data-tip="在線|${via === 'relay' ? '透過中繼衛星' : via === 'tower' ? '透過地面中繼塔' : '方舟正經過上空'}">在線</span>`
      })() : ''}</div></div>`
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
      <div class="row"><span class="badge grade ${gradeClass(a)}">${a.grade}</span>
        <div class="bar ${a.blockers.length ? 'bad' : ''} grow"><i style="width:${a.blockers.length ? 100 : Math.round(a.score * 100)}%"></i></div>
        <span class="num muted">${a.blockers.length ? '—' : Math.round(a.score * 100)}</span></div>
      <div class="hint">${a.summary}</div>
      ${grid(a.factors.map(f => st(FACTOR_ICON[f.label] ?? 'scan', f.label, f.value >= 0.6 ? '佳' : f.value < 0.3 ? '差' : '普通', { cls: f.value >= 0.6 ? 'good' : f.value < 0.3 ? 'warn' : '', tip: f.text })))}
      ${a.blockers.map(b => `<div class="bad small">✕ ${b}</div>`).join('')}
      ${(() => {
        const sp = tileSpecialty(this.game, col, row)
        return sp ? `<div class="card compact spec" data-tip="${esc(sp.sp.name)}|${esc(sp.sp.desc)}"><div class="title"><b>${icon(sp.sp.icon)} 地區專長：${sp.sp.name}</b><span class="muted">${sp.sure ? '地面確認' : '軌道推估'}</span></div></div>` : ''
      })()}`
  }

  private tileInfo(col: number, row: number): string {
    const g = this.game
    const v = g.tileView(col, row)
    if (v.scan <= 0 && !v.surveyed) return `<div class="empty">這個區域還沒有被軌道掃描過。<br>${g.state.ship.landed ? '方舟已經降落，要派偵查隊過去才知道這裡的狀況。' : '調整軌道讓星下點軌跡經過這裡，或直接投放探測器。'}</div>`
    const e = v.error
    const val = (x: number | undefined, fmt: (n: number) => string) => (x === undefined ? '<span class="muted">?</span>' : fmt(x))
    const err = (x: number | undefined, s: string) => (x === undefined || v.surveyed ? undefined : `±${s}`)
    const unk = '<span class="muted">待確認</span>'
    const risk = g.landingRisk(col, row)
    if (g.terrain.ocean) {
      const moor = v.shallowKm !== undefined && v.shallowKm <= MOOR_KM
      return `<h3>海域資料 <span class="muted">${v.surveyed ? '實測' : '軌道估計'}</span></h3>
      ${grid([
        st('depth', '平均水深', val(v.depthKm, n => f1(n) + ' km'), { sub: err(v.depthKm, '0.5 km'), tip: '軌道從海面的高低推估海底地形，探測器或偵查隊的聲納才量得準' }),
        st('elevation', '最淺處', val(v.shallowKm, n => f1(n) + ' km'), { sub: err(v.shallowKm, '0.5 km'), cls: moor ? 'good' : '', tip: moor ? '3 km 以內：可以下錨，不會漂走' : '超過 3 km：錨抓不到底，要靠推進器定位' }),
        st('scan', '海底', v.bed ? { plain: '深海平原', ridge: '火山脊', seamount: '海山', trench: '海溝' }[v.bed] : '?', { tip: '火山脊和年輕的海山才有熱泉' }),
        st('metal', '熱泉礦', val(v.vent, pct), { sub: err(v.vent, '35%'), tip: '熱泉堆出的硫化礦，決定熱泉採礦平台的產量。只有 3 km 以內採得到' }),
        st('power', '海流', val(v.curMs, n => f2(n) + ' m/s'), { sub: v.curDeg === undefined ? undefined : `往${compass(v.curDeg)}`, cls: (v.curMs ?? 0) > 0.35 ? 'warn' : (v.curMs ?? 1) < 0.15 ? 'good' : '', tip: `定位用電隨流速的三次方增加。蓋滿的哨站在這裡約要 ${f0(moor ? 0 : holdKw(v.curMs ?? 0))} kW` }),
        st('temp', '海面溫度', val(v.temperatureK, n => f0(n - 273.15) + ' °C'), { cls: (v.heat ?? 0) >= 0.5 ? 'good' : '', tip: (v.heat ?? 0) >= 0.05 ? `和深層冷水的溫差夠大，溫差電廠約有 ${pct(warmth(g, { col, row }))} 出力` : '海面太冷，溫差電廠沒有用' }),
        st('water', '平常浪高', val(v.waveM, n => f1(n) + ' m'), { cls: (v.waveM ?? 0) > 3.5 ? 'warn' : '', tip: '浪越高，設施越容易損壞，登陸也越危險' }),
        st('risk', '預估登陸風險', pct(risk), { cls: risk > 0.15 ? 'bad' : risk > 0.05 ? 'warn' : 'good' }),
        ...(v.whirl ? [st('risk', '漩渦', '潮汐強', { cls: 'warn', wide: true, tip: '大潮的水流翻過淺海山會捲出漩渦，對浮台沒有危險，但工作艇可能被捲進去' })] : []),
      ])}`
    }
    return `<h3>地區資料 <span class="muted">${v.surveyed ? '地面實測' : '軌道估計'}</span></h3>
      ${grid([
        st('elevation', '平均高程', val(v.elevationKm, n => f1(n) + ' km'), { sub: err(v.elevationKm, f1(e * 2)) }),
        st('slope', '坡度', val(v.slopeDeg, n => f1(n) + '°'), { sub: err(v.slopeDeg, f1(e * 6) + '°'), tip: `超過 ${g.tier.siting.maxSlopeDeg}° 登陸艇無法降落` }),
        st('temp', '平均地表溫度', val(v.temperatureK, n => f0(n - 273.15) + ' °C'), { sub: err(v.temperatureK, f0(e * 8) + ' °C') }),
        ...(v.shellKm !== undefined || (g.terrain.iceShell && !v.surveyed) ? [
          st('depth', '冰殼厚度', val(v.shellKm, n => f1(n) + ' km'), { sub: err(v.shellKm, f0(e * 8) + ' km'), cls: v.shellKm !== undefined && v.shellKm <= 12 ? 'good' : '', tip: '軌道雷達測深。越薄越暖：12 km 內能蓋溫差熱機，15 km 內能鑽到海洋' }),
          st('polymers', '碳含量', val(v.carbon, pct), { sub: err(v.carbon, pct(e * 0.3)), tip: '鹽斑裡的有機物與 CO₂ 霜，決定化工廠產量' }),
        ] : v.sun !== undefined ? [
          st('sun', '恆星高度', `${f0(Math.asin(Math.max(-1, Math.min(1, v.sun))) * 57.3)}°`, {
            cls: v.habitable ? 'good' : 'warn',
            tip: v.habitable ? '晨昏帶：恆星永遠貼著地平線，住得了人' : v.sun > 0 ? '日面：恆星永不落下，太熱、閃焰直射，只能從晨昏帶納入腹地' : '夜面：永遠照不到恆星，只能從晨昏帶納入腹地',
          }),
          st('power', '常年風力', val(v.wind, pct), { sub: err(v.wind, pct(e * 0.3)), cls: (v.wind ?? 0) >= 0.6 ? 'good' : '', tip: '夜面冷空氣越過晨昏線的常年風，決定風力機的發電量' }),
          st('ice', '水冰訊號', val(v.ice, pct), { sub: err(v.ice, pct(e * 0.35)), tip: '中子能譜儀量到的地下水冰含量。夜面整片是冰川' }),
          st('depth', '冰層深度', v.iceDepthM === undefined ? unk : f1(v.iceDepthM) + ' m', { tip: '越淺越容易開採，需地面確認' }),
        ] : g.terrain.methaneSea ? [
          ...(v.liquid ? [st('water', '甲烷海', `${pct(v.sea ?? 1)} 海面`, { cls: 'warn', tip: '不能降落或建站。岸邊的哨站升格後，可以把海面納入腹地蓋浮動平台' })] : []),
          st('power', '河流逕流', val(v.flow, pct), { sub: err(v.flow, pct(e * 0.3)), cls: (v.flow ?? 0) >= 0.35 ? 'good' : '', tip: '甲烷雨匯成的河流，決定甲烷水力站的發電量' }),
          st('polymers', '有機物', val(v.carbon, pct), { sub: err(v.carbon, pct(e * 0.3)), tip: '沙丘的有機砂與霧霾落下的托林，決定化工廠產量' }),
          st('ice', '裸露冰岩', val(v.ice, pct), { sub: err(v.ice, pct(e * 0.35)), tip: '水冰基岩露在地表的程度，決定冰岩採掘機產量' }),
          st('depth', '砂層厚度', v.iceDepthM === undefined ? unk : f1(v.iceDepthM) + ' m', { tip: '冰岩上覆蓋的有機砂，越薄越好採，需地面確認' }),
        ] : v.lit !== undefined ? [
          st('sun', '日照比例', pct(v.lit), {
            cls: v.lit >= 0.6 ? 'good' : v.lit < 0.35 ? 'warn' : '', sub: `每圈黑夜 ${f1((1 - v.lit) * turnSols(g))} sol`,
            tip: `太陽 ${f0(turnSols(g))} sol 才繞一圈。多數地方一半時間是黑夜；極區的高脊幾乎整天曬得到，坑底可能永遠照不到`,
          }),
          st('ice', '水冰訊號', val(v.ice, pct), { sub: err(v.ice, pct(e * 0.35)), tip: '中子能譜儀量到的水冰含量。冰只留在極區永遠照不到太陽的冷阱裡' }),
          st('depth', '冰層深度', v.iceDepthM === undefined ? unk : f1(v.iceDepthM) + ' m', { tip: '越淺越容易開採，需地面確認' }),
          st('polymers', '碳含量', val(v.carbon, pct), { sub: err(v.carbon, pct(e * 0.3)), tip: '和水冰一起凍在冷阱裡的碳、氮化合物，決定聚合物廠的產量' }),
        ] : [
          st('ice', '水冰訊號', val(v.ice, pct), { sub: err(v.ice, pct(e * 0.35)), tip: '中子能譜儀量到的地下水冰含量' }),
          st('depth', '冰層深度', v.iceDepthM === undefined ? unk : f1(v.iceDepthM) + ' m', { tip: '越淺越容易開採，需地面確認' }),
        ]),
        st('metal', '金屬礦豐度', val(v.metal, pct), { sub: err(v.metal, pct(e * 0.35)) }),
        st('bearing', '地基承載力', v.bearing === undefined ? unk : pct(v.bearing), { cls: v.bearing !== undefined && v.bearing < g.tier.siting.minBearing ? 'bad' : '', tip: '地面能不能撐住基地，需地面確認' }),
        st('toxic', '過氯酸鹽毒性', v.toxicity === undefined ? unk : pct(v.toxicity), { cls: v.toxicity === undefined ? '' : v.toxicity > 0.75 ? 'bad' : v.toxicity > 0.5 ? 'warn' : '', tip: '影響溫室產量與居民健康，需地面確認' }),
        st('radiation', '地表輻射', `${f2(v.radiation ?? 0)} mSv`, { tip: '每 sol 的地表劑量，未屏蔽的居民會持續累積' }),
        st('risk', '預估登陸風險', pct(risk), { cls: risk > 0.15 ? 'bad' : risk > 0.05 ? 'warn' : 'good' }),
      ])}`
  }

  private tileActions(col: number, row: number): string {
    const g = this.game
    const sh = g.state.ship
    const v = g.tileView(col, row)
    const free = g.landersFree()
    const act = (kind: DialogKind, ic: string, label: string, note: string, disabled: boolean, primary = false) =>
      `<button class="act ${primary ? 'primary' : ''}" data-action="dlg" data-arg="${kind}" ${disabled ? 'disabled' : ''}>${icon(ic)}<span><b>${label}</b><small>${note}</small></span></button>`
    const sos = g.state.stranded?.find(x => x.col === col && x.row === row)
    const sosCard = sos ? `<div class="card warnlist sos"><div>${icon('risk')}受困 ${sos.crew + sos.colonists} 人${sos.robots ? `、${sos.robots} 台機器人` : ''}，避難艙還能撐 ${f1(Math.max(0, (sos.until - g.state.t) / g.solSeconds))} sol。</div>
      ${g.state.missions.some(m => m.rescueId === sos.id) ? '<div class="hint">救援登陸艇已在路上。</div>' : sh.landed ? '' : `<button class="primary" data-action="rescuedlg" data-arg="${sos.id}">派出救援登陸艇</button>`}</div>` : ''
    const fd = findAt(g, col, row)
    const findCard = fd ? `<div class="card find">${icon(FIND_INFO[fd.kind].icon)}<div><b>實地發現：${FIND_INFO[fd.kind].name}</b><small>${FIND_INFO[fd.kind].effect}</small></div></div>` : ''
    return `${sosCard}${findCard}${this.annexTileCard(col, row)}${g.terrain.ocean ? this.moveHereCard(col, row) : ''}<h3>行動</h3>
      <div class="acts">
        ${sh.landed ? (() => {
          const o = reconOrigins(g, col, row)[0]
          return act('recon', 'robot', '派遣偵查隊', v.liquid ? '甲烷海上開不了車' : o ? `從「${esc(o.base.name)}」開車 ${f0(o.km)} km` : `${ROAD_RECON.maxKm} km 內沒有可派隊的哨站`, !o || !!v.liquid, !v.surveyed)
        })() : `${act('probe', 'probe', '投放探測器', `庫存 ${sh.probes} · 取得地面真相`, v.surveyed || sh.probes < 1)}
        ${act('recon', 'robot', '派遣偵查隊', `由近而遠調查 · 可能有實地發現`, free < 1)}
        ${act('outpost', 'kit', '建立前哨', `套件 ${sh.outpostKits} · 8 人居住艙`, sh.outpostKits < 1 || free < 1 || !!v.polarCap, true)}`}
        ${g.state.bases.length ? (() => {
          const o = pioneerOrigins(g, col, row)[0]
          return act('pioneer', 'person', '派遣拓荒隊', o ? `從「${esc(o.base.name)}」陸路 ${f0(o.km)} km` : `${OVERLAND.maxKm} km 內沒有可派人的哨站`, !o || !!v.polarCap, !!o)
        })() : ''}
      </div>
      ${!v.surveyed ? `<div class="hint warn">地面狀況還沒確認，建議先${sh.landed ? '派偵查隊' : '投放探測器'}。</div>` : ''}`
  }

  /** Ocean worlds: bring a floating outpost here. */
  private moveHereCard(col: number, row: number): string {
    const g = this.game
    if (!unlocked(g, 'afloat')) return ''
    const list = g.state.bases.filter(b => !moored(g, b))
      .map(b => ({ b, p: movePlan(g, b, col, row) })).sort((x, y) => x.p.km - y.p.km).slice(0, 3)
    if (!list.length) return ''
    return `<h3>把哨站搬到這裡</h3>${list.map(({ b, p }) => {
      const arm = this.moveArm === `${b.id}:${col},${row}`
      const notes = [
        p.holdThere > 0 ? `到了之後，停在原地約要 ${f0(p.holdThere)} kW` : '這裡可以下錨，之後就不能再搬',
        p.cut.length ? `會離開${p.cut.map(x => `「${esc(x.name)}」`).join('、')}的航程，航線暫停` : '',
        p.lost.length ? `${p.lost.length} 片腹地會停機或移交給附近的哨站` : '',
      ].filter(Boolean)
      return `<div class="card"><div class="title"><b>${esc(b.name)}</b>
        <button data-action="seamove" data-arg="${b.id}:${col},${row}" class="${arm ? 'primary' : ''}" ${p.why ? 'disabled' : ''}>${arm ? '確定啟程' : '搬遷'}</button></div>
        <div class="meta num">${f0(p.km)} km · 約 ${f0(p.sols)} sol · 路上推進器用 ${f0(p.kw)} kW</div>
        ${p.why ? `<div class="meta warn">${esc(p.why)}</div>` : `<div class="desc">${notes.join('；')}。路上工廠停工，登陸艇也不能降落。</div>`}</div>`
    }).join('')}`
  }

  /** People awake on the ship. */
  private shipCrew() {
    return (this.game.state.roster ?? []).filter(p => p.loc === 'ship' && p.kind === 'human')
  }

  /** Who a recon team can be picked from: the ark's crew, or once it has landed the best few of each trade at the outpost it leaves from. */
  private reconPeople(): Person[] {
    const g = this.game
    if (!g.state.ship.landed) return this.shipCrew()
    const n = new Map<string, number>()
    return g.peopleAt(this.reconForm.origin).filter(p => {
      const r = reconRole(p.role) ?? ''
      n.set(r, (n.get(r) ?? 0) + 1)
      return n.get(r)! <= 4
    }).sort((a, b) => RECON_RANK(a.role) - RECON_RANK(b.role))
  }

  private reconSeats(): number {
    const g = this.game
    if (!g.state.ship.landed) return Math.min(g.tier.lander.passengers, this.shipCrew().length - 1)
    const b = g.state.bases.find(x => x.id === this.reconForm.origin)
    return Math.max(0, Math.min(ROAD_RECON.seats, (b?.adults ?? 0) - ROAD_RECON.stay))
  }

  /** Default team: a geologist and a pilot if there are any, else whoever is free. */
  private pickRecon(): void {
    const g = this.game, f = this.reconForm
    const ranked = [...this.reconPeople()].sort((a, b) => RECON_RANK(a.role) - RECON_RANK(b.role))
    // One of each trade before a second of any.
    const first = ranked.filter((p, i) => ranked.findIndex(q => reconRole(q.role) === reconRole(p.role)) === i)
    f.ids = [...first, ...ranked.filter(p => !first.includes(p))].slice(0, Math.max(0, Math.min(2, this.reconSeats()))).map(p => p.id)
    if (g.state.ship.landed) f.robots = Math.min(4, g.state.bases.find(b => b.id === f.origin)?.robots ?? 0)
  }

  private reconChip(p: Person): string {
    const r = reconRole(p.role)
    const tip = r ? `${ROLE_INFO[r].label}：${ROLE_INFO[r].effect}` : '沒有特別專長'
    return `<button class="chip human ${this.reconForm.ids.includes(p.id) ? 'on' : ''}" data-action="reconcrew" data-arg="${p.id}" data-tip="${esc(p.name)}|${esc(p.role)} · ${esc(tip)}">${icon('person')}${esc(p.name)}<small>${esc(p.role)}</small>${r ? `<i>${ROLE_INFO[r].label}</i>` : ''}</button>`
  }

  private reconRoles(): string[] {
    return this.reconPeople().filter(p => this.reconForm.ids.includes(p.id)).map(p => p.role)
  }

  private roadPlan() {
    const d = this.dialog, f = this.reconForm
    return d ? roadReconPlan(this.game, f.origin, d.col, d.row, f.robots, this.reconRoles(), f.sols) : null
  }

  private roadEst(): string {
    const p = this.roadPlan()
    if (!p) return ''
    const rf = this.reconForm, n = rf.ids.length, pv = p.pv
    const eff = [...new Set(pv.traits.roles)].map(r => `<div>${icon('research')} <b>${ROLE_INFO[r].label}</b>：${ROLE_INFO[r].effect}</div>`).join('')
    return `路程 ${f0(p.km)} km，單程約 ${f1(p.sols)} sol · 來回加停留約 <b>${f1(p.sols * 2 + rf.sols)}</b> sol<br>
      預計調查 <b>${pv.tiles}</b> / ${pv.total} 個區域 · 每 sol 調查量 ${f1(pv.rate)}<br>
      ${n ? `從哨站帶走補給 ${(pv.supplies.food + pv.supplies.oxygen + pv.supplies.water).toFixed(2)} t（可撐 ${f1(pv.supplySols)} sol）· 每人地表劑量約 ${f0(pv.dose)} mSv<br>` : '只派機器人：不消耗補給，但找到實地發現的機會減半<br>'}
      ${p.why ? `<span class="bad">${esc(p.why)}</span>` : ''}
      ${eff ? `<div class="effects">${eff}</div>` : ''}`
  }

  private reconEst(): string {
    const g = this.game
    const d = this.dialog
    if (!d) return ''
    if (g.state.ship.landed) return this.roadEst()
    const rf = this.reconForm
    const roles = this.shipCrew().filter(p => rf.ids.includes(p.id)).map(p => p.role)
    const mass = rf.robots * g.cargoMass('robot') + roles.length * 0.1
    const e = g.landerEstimate(d.col, d.row, mass)
    const pv = reconPreview(g, d.col, d.row, rf.robots, roles, rf.sols)
    const eff = [...new Set(pv.traits.roles)].map(r => `<div>${icon('research')} <b>${ROLE_INFO[r].label}</b>：${ROLE_INFO[r].effect}</div>`).join('')
    const sup = pv.supplies.food + pv.supplies.oxygen + pv.supplies.water
    return `${this.estText({ ...e, risk: e.risk * pv.traits.landingMul }, mass)}<br>
      預計調查 <b>${pv.tiles}</b> / ${pv.total} 個區域 · 每 sol 調查量 ${f1(pv.rate)}<br>
      ${roles.length ? `從方舟帶走補給 ${sup.toFixed(2)} t（可撐 ${pv.supplySols} sol）· 每人地表劑量約 ${f0(pv.dose)} mSv<br>` : '只派機器人：不消耗補給，但找到實地發現的機會減半<br>'}
      ${eff ? `<div class="effects">${eff}</div>` : ''}`
  }

  private estText(e: ReturnType<Game['landerEstimate']>, mass: number): string {
    return `酬載 ${f1(mass)} / ${this.game.tier.lander.payloadT} t<br>
      下降燃料 ${f1(e.descentProp)} t ＋ 回程燃料 ${f1(e.ascentProp)} t${e.groundRefuel ? '（地面加注）' : ''}<br>
      登陸風險 ${pct(e.risk)}`
  }

  private refreshEstimates(): void {
    const g = this.game
    const d = this.dialog
    if (!d) return
    const r = this.dlgEl.querySelector('[data-est="recon"]')
    if (r) {
      r.innerHTML = this.reconEst()
      const go = this.dlgEl.querySelector<HTMLButtonElement>('.foot-btns [data-action="recon"]')
      if (go && g.state.ship.landed) go.disabled = !!this.roadPlan()?.why
    }
    const o = this.dlgEl.querySelector('[data-est="outpost"]')
    if (o) {
      const m = g.tier.outpostKit.massT + this.outpostForm.robots * g.cargoMass('robot')
      o.innerHTML = this.estText(g.landerEstimate(d.col, d.row, m), m) + setupEst(g, d, this.outpostForm.colonists, this.outpostForm.robots)
    }
    const tr = this.dlgEl.querySelector('[data-est="transport"]')
    const base = g.baseAt(d.col, d.row)
    if (tr && base) tr.innerHTML = this.transportEst(base)
    const agi = this.dlgEl.querySelector('[data-est="agi"]')
    if (agi) agi.innerHTML = g.loc(tr && base ? agiNote(forecastDelivery(g, base, this.payload())) : this.agiEst())
  }

  /** The AGI's forecast for the team or outpost being set up in the dialog. */
  private agiEst(): string {
    const g = this.game
    const d = this.dialog
    if (!d) return ''
    if (d.kind === 'outpost') return agiNote(forecastOutpost(g, d.col, d.row, this.outpostForm.colonists))
    const f = this.reconForm
    if (g.state.ship.landed) return agiNote(forecastRoadRecon(g, f.origin, d.col, d.row, f.robots, this.reconRoles(), f.sols))
    return agiNote(forecastRecon(g, d.col, d.row, f.robots, this.shipCrew().filter(p => f.ids.includes(p.id)).map(p => p.role), f.sols))
  }

  private movePayload(): TransportPayload {
    const f = this.moveForm
    const stock: Partial<Stock> = {}
    for (const k of STOCK_KEYS) if ((f[k] ?? 0) > 0) stock[k] = f[k]
    return { colonists: Math.floor(f.colonists ?? 0), crew: 0, robots: Math.floor(f.robots ?? 0), embryos: 0, stock, items: {} }
  }

  private pioneerEst(): string {
    const g = this.game
    const d = this.dialog
    if (!d) return ''
    const f = this.pioneerForm
    const p = pioneerPlan(g, f.origin, d.col, d.row, f.adults)
    return `距離 ${f0(p.km)} km · 約 ${f1(p.sols)} sol 抵達${setupEst(g, d, f.adults, f.robots)}<br>
      帶走：核心艙材料 ${fmtBag(p.kit)}；路上補給 ${fmtBag(p.life)}<br>
      ${p.why ? `<span class="bad">${esc(p.why)}</span>` : '<span class="good">可以出發</span>'}`
  }

  private moveEst(): string {
    const g = this.game
    const d = this.dialog
    const from = d && g.baseAt(d.col, d.row)
    const to = d && g.state.bases.find(b => b.id === d.reqId)
    if (!d || !from || !to) return ''
    if (d.kind === 'migrate') {
      const r = routeBetween(g, from.id, to.id)
      const n = this.moveForm.colonists ?? 0
      const after = g.basePopulation(to) + n
      return `${r?.cut ? '<span class="bad">路線目前被沙塵暴切斷</span><br>' : ''}抵達後「${esc(to.name)}」${after} 人 / 居住 ${to.rates.housing}${after > to.rates.housing ? '<span class="warn">（會擁擠）</span>' : ''}`
    }
    const e = g.airliftEstimate(from.id, to.id, this.movePayload())
    const mass = g.payloadMass(this.movePayload())
    return `酬載 ${f1(mass)} / ${g.tier.lander.payloadT} t · 跳躍 ${f0(e.km)} km · 約 ${f1(e.hours)} 小時<br>
      方舟燃料 ${f1(e.shipFuel)} t（下降 ${f1(e.descentProp)}${e.hopFromGround ? '' : `＋跳躍 ${f1(e.hopProp)}`}${e.ascentFromGround ? '' : `＋回程 ${f1(e.ascentProp)}`}）${e.hopFromGround ? `；跳躍燃料由「${esc(from.name)}」地面加注` : ''}<br>
      「${esc(to.name)}」降落風險 ${pct(e.risk)}<br>
      ${e.why ? `<span class="bad">${esc(e.why)}</span>` : ''}`
  }

  private upliftEst(): string {
    const g = this.game
    const d = this.dialog
    const b = d && g.baseAt(d.col, d.row)
    if (!b) return ''
    const e = g.upliftEstimate(b.id, this.upForm)
    return `載重 ${f1(e.massT)} / ${g.tier.lander.payloadT} t · 方舟貨艙剩 ${f1(Math.max(0, g.cargoRoom()))} t<br>
      方舟出燃料 ${f1(e.shipFuel)} t${e.groundRefuel ? ` · 地面加注 ${f1(e.groundFuel)} t` : ''}
      ${e.why && e.massT > 0 ? `<div class="warn">${e.why}</div>` : ''}`
  }

  private refreshNetEst(): void {
    const p = this.dlgEl.querySelector('[data-est="pioneer"]')
    if (p) p.innerHTML = this.pioneerEst()
    const m = this.dlgEl.querySelector('[data-est="move"]')
    if (m) m.innerHTML = this.moveEst()
    // A different origin changes the limits on the form: redraw it.
    if (p && document.activeElement?.tagName === 'SELECT') this.renderDialog()
  }

  /** Speciality, routes, convoys and transfers for one base. */
  private baseNetwork(b: BaseState): string {
    const g = this.game
    const s = g.state
    const sp = baseSpecialty(g, b)
    const others = s.bases.filter(x => x !== b).map(x => ({ x, km: tileKm(g, b.col, b.row, x.col, x.row) })).sort((p, q) => p.km - q.km)
    const routes = routesOf(g, b.id).map(r => {
      const other = s.bases.find(x => x.id === (r.a === b.id ? r.b : r.a))
      const sign = r.a === b.id ? 1 : -1
      const flows = Object.entries(r.flow ?? {}).filter(([, v]) => Math.abs(v ?? 0) > 0.01)
        .map(([k, v]) => `${(v ?? 0) * sign > 0 ? '送出' : '收到'} ${STOCK_NAMES[k as keyof Stock]} ${f2(Math.abs(v ?? 0))}`).join('、')
      const state = !r.done ? `施工中 ${pct(r.progress)}` : r.far ? '<span class="warn">距離太遠，暫停</span>' : r.cut ? '<span class="warn">沙塵暴中斷</span>' : '<span class="good">通車</span>'
      return `<div class="card compact"><div class="title"><b>${icon('target')} 往「${esc(other?.name ?? '?')}」</b><span class="muted">${f0(r.km)} km · ${state}</span></div>
        ${!r.done ? `<div class="bar"><i style="width:${r.progress * 100}%"></i></div><div class="meta">兩端各派一支施工隊，共 ${r.labor} 工</div>` : `
        <div class="meta">${r.auto === false ? '自動調度已關閉' : flows ? `每 sol ${flows} t` : '兩端庫存平衡，目前沒有調度'}</div>
        ${g.planet.powerLines ? `<div class="meta">${icon('power')} 輸電線：${r.cut ? '<span class="warn">跳脫</span>' : r.kw ? `${(r.kw ?? 0) * sign > 0 ? '送出' : '收到'} ${f0(Math.abs(r.kw) * ((r.kw ?? 0) * sign > 0 ? 1 : lineEfficiency(g, r)))} kW` : `待命（上限 ${g.planet.powerLines.kw} kW，損耗 ${pct(1 - lineEfficiency(g, r))}）`}</div>` : ''}
        <div class="row tight mt-1">
          <button data-action="routeauto" data-arg="${r.id}">${r.auto === false ? '開啟自動調度' : '暫停自動調度'}</button>
          ${other ? `<button data-action="movedlg" data-arg="${other.id}" ${r.cut ? 'disabled' : ''}>遷移人員</button>` : ''}
        </div>`}</div>`
    }).join('')
    const candidates = others.filter(o => !routeBetween(g, b.id, o.x.id)).map(o => {
      const { cost, labor } = routeCost(o.km, g.terrain.ocean)
      const why = canBuildRoute(g, b.id, o.x.id)
      const far = o.km > ROUTE.maxKm
      return `<div class="card compact"><div class="title"><b>「${esc(o.x.name)}」</b><span class="muted">${f0(o.km)} km · ${baseSpecialty(g, o.x).name}</span></div>
        <div class="meta">${far ? `超過路線上限 ${ROUTE.maxKm} km，只能空運` : g.terrain.ocean ? '不需要建材，馬上就能通航' : `路線：${fmtBag(cost)} · ${labor} 工`}</div>
        ${why && !far ? `<div class="meta warn">${esc(why)}</div>` : ''}
        <div class="row tight mt-1">
          ${far ? '' : `<button data-action="buildroute" data-arg="${o.x.id}" ${why ? 'disabled' : ''}>修建路線</button>`}
          ${g.state.ship.landed ? '' : `<button data-action="liftdlg" data-arg="${o.x.id}" ${g.landersFree() < 1 ? 'disabled' : ''}>登陸艇空運</button>`}
        </div></div>`
    }).join('')
    const convoys = (s.convoys ?? []).filter(c => c.from === b.id || c.to === b.id).map(c =>
      `<div class="mission"><span>${c.kind === 'pioneer' ? `拓荒隊 → ${esc(c.name ?? '')}` : c.from === b.id ? `遷出 → ${esc(s.bases.find(x => x.id === c.to)?.name ?? '')}` : `遷入 ← ${esc(s.bases.find(x => x.id === c.from)?.name ?? '')}`}</span>
        <span class="muted">${c.held ? '<span class="warn">沙塵暴中等待</span>' : `${pct(c.done / Math.max(1, c.km))}`}</span></div>`).join('')
    const via = contactVia(g, b)
    const cut = agiCut(g, b)
    const next = via === 'none' ? nextPass(g, b.col, b.row, COMM_ELEV) : null
    return `
      <h3>通訊</h3>
      <div class="card compact"><div class="title"><b>${icon('orbit')} ${b.ark ? '指揮部就在這裡' : cut ? `${esc(cut)}，暫時斷網` : via === 'relay' ? '中繼衛星連線' : via === 'tower' ? (s.ship.landed ? '經地面中繼塔連上方舟基地' : '經地面中繼塔連上方舟') : via === 'pass' ? '方舟正經過上空' : '失聯'}</b>
        <span class="muted">${next !== null ? `約 ${f1((next - s.t) / 3600)} 小時後過頂` : ''}</span></div>
        <div class="meta">${hasTower(g, b) ? '這裡有地面中繼塔。' : '蓋一座地面中繼塔（建造分頁），就能和附近有中繼塔的哨站互相轉發。'}${cut || via === 'none' ? `機器人連不上${AGI_NAME}，正在用本地模型工作，效率 ${pct(policyFx(g, b).offline ?? OFFLINE_ROBOT_EFF)}。` : `機器人由${AGI_NAME}協助判斷。`}</div></div>
      <h3>專長</h3>
      <div class="card spec"><div class="title"><b>${icon(sp.icon)} ${sp.name}</b></div><div class="desc">${sp.desc}</div></div>
      <h3>路線 <span class="muted">車隊每 sol 可運 ${ROUTE.capacityT} t，自動把物資送到缺的一端</span></h3>
      ${routes || '<div class="hint">還沒有路線。和鄰近的哨站修一條路，就能互相補給、讓人員遷移。</div>'}
      ${convoys ? `<h3>車隊</h3>${convoys}` : ''}
      ${candidates ? `<h3>其他哨站</h3>${candidates}` : s.bases.length === 1 ? `<div class="hint">目前只有一座哨站。選一塊 ${OVERLAND.maxKm.toLocaleString()} km 內的空地，就能從這裡派出拓荒隊建立新哨站。</div>` : ''}
      <div class="hint">建立新哨站：點選一塊空地，選「派遣拓荒隊」，由附近的哨站派人走陸路過去。</div>`
  }

  /** Local stock and how the residents are doing, for dialogs about a base. */
  private baseSnapshot(b: BaseState): string {
    const g = this.game
    const r = b.rates
    const pop = g.basePopulation(b)
    const crowd = g.crowding(b)
    const days = (k: keyof Stock) => (r.net[k] < 0 ? `${f0(b.stock[k] / -r.net[k])} sol` : '')
    return `<div class="snap">${grid([
      st('house', '居住', `${pop} / ${r.housing}`, { cls: crowd > 0.2 ? 'bad' : crowd > 0 ? 'warn' : '', tip: crowd > 0 ? `超出 ${pct(crowd)}，效率下降、衝突增加` : '居住容量內' }),
      st('power', '發電 / 用電', `${f0(r.powerGen)} / ${f0(r.powerUse)}`, { cls: enoughPower(b) ? '' : 'bad' }),
      st('labor', '建造人力', f1(r.labor), { sub: '工/sol' }),
      st('dose', '平均劑量', `${f0(b.dose)} mSv`, { cls: b.dose > 500 ? 'bad' : b.dose > 250 ? 'warn' : '' }),
      ...STOCK_KEYS.map(k => st(STOCK_ICON[k], STOCK_NAMES[k], t(b.stock[k]), { cls: r.net[k] < 0 ? 'warn' : '', sub: days(k) })),
    ])}</div>`
  }

  private baseOverview(b: BaseState): string {
    const g = this.game
    const r = b.rates
    const pop = g.basePopulation(b)
    const kids = b.children.reduce((a, c) => a + c.count, 0)
    const gest = b.gestating.reduce((a, c) => a + c.count, 0)
    const powerOk = enoughPower(b)
    const warnings: string[] = []
    if (r.night && !nightOk(b)) warnings.push(`過夜的電不夠：維生要 ${f0(r.lifePower ?? 0)} kW，夜裡只有 ${f0(Math.min(r.night.gen, r.night.ready))} kW。`)
    else if (!powerOk) warnings.push('電力不足：工業降載，生命維持也可能失效。')
    if (pop > g.crowdLimit(b)) warnings.push(`嚴重超收（上限 ${g.crowdLimit(b)} 人），超出的人沒有維生空間，會有人死亡。`)
    else if (pop > r.housing) warnings.push(`居住艙超收 ${pop - r.housing} 人：效率下降、衝突變多，應該加蓋居住艙。`)
    if (pop > r.shielding && pop > 0 && g.tile(b.col, b.row).radiation > 0.05) warnings.push(`${pop - Math.min(pop, r.shielding)} 人沒有覆土屏蔽。`)
    if (r.inStorm) warnings.push('沙塵暴中，太陽能大幅下降。')
    for (const k of ['oxygen', 'food', 'water'] as (keyof Stock)[]) {
      if (r.net[k] < 0) warnings.push(`${STOCK_NAMES[k]}淨消耗中，約可撐 ${f0(b.stock[k] / -r.net[k])} sol。`)
    }
    const reserve = forecastReserve(g, b)
    if (reserve) warnings.push(reserve.text)
    if (r.staffRatio < 1) warnings.push(`人手不足，設施以 ${pct(r.staffRatio)} 運轉。`)
    const broken = b.buildings.filter(x => x.broken).length
    if (broken) warnings.push(`${broken} 座設施故障，需要零件修復。`)
    const advice = baseAdvice(g, b).slice(0, 3)
    const left = setupLeft(g, b)
    const net = (k: keyof Stock) => {
      const v = r.net[k]
      if (Math.abs(v) < 1e-6) return '<span class="muted">±0</span>'
      return `<span class="${v < 0 ? 'bad' : 'good'}">${v > 0 ? '+' : '−'}${Math.abs(v) < 0.01 ? Math.abs(v).toFixed(4) : Math.abs(v).toFixed(2)}/sol</span>`
    }
    return `
      ${b.charter ? `<div class="autorow on" data-tip="自治哨站|你同意了他們的自治請願：這裡永久自治，工作效率較高，指揮部不能再改回直接指揮。">
        <span>${icon('staff')}<span class="one"><b>自治哨站</b><small>自行決定建設與人手</small></span></span></div>` : b.ark ? '' : `<div class="autorow ${g.isAuto(b) ? 'on' : ''}" data-tip="自治模式|開啟時居民會依需求自行安排建造，工作也比較有勁；缺材料或人手時，會跳出請求讓你決定要送什麼下去。">
        <span>${icon('staff')}<span class="one">自治模式：<b>${g.isAuto(b) ? '開' : '關'}</b></span></span>
        <button data-action="auto">${g.isAuto(b) ? '改為手動' : '開啟自治'}</button>
      </div>`}
      ${b.setup ? `<div class="card"><div class="title"><b>建站中</b><span class="num">${pct(setupProgress(g, b))}</span></div><div class="bar spaced"><i style="width:${Math.floor(setupProgress(g, b) * 100)}%"></i></div><div class="hint">${b.adults ? `組員暫時住在${SHELTER_NAME[b.setup.shelter]}。` : ''}核心艙與太陽能陣列都完工後，前哨才啟用${Number.isFinite(left) ? `，約 ${f1(left)} sol` : ''}。</div></div>` : ''}
      ${crisisRow(g, b)}
      ${relationsCard(g, b)}
      ${regimeCard(g, b)}
      ${launchRow(g, b)}
      ${g.isAuto(b) ? `<div class="autorow ${b.askBuild !== false ? 'on' : ''}" data-tip="建設提案|開啟時，管理者每次要開工都會先跳出提案讓你核准或改選；關閉則由管理者自行決定。">
        <span>${face(g.manager(b), 'mgr') || icon('person')}<span class="one">管理者：<b>${esc(g.manager(b)?.name ?? '—')}</b><small>${b.askBuild !== false ? '開工前先提案' : '自行決定建設'}</small></span></span>
        <button data-action="askbuild">${b.askBuild !== false ? '交給管理者' : '改回提案'}</button>
      </div>` : ''}
      ${worksStrip(baseWorks(g, b), '')}
${g.state.ship.landed ? '' : `      <div class="acts mt-2">
        <button class="act primary" data-action="dlg" data-arg="transport" ${g.landersFree() < 1 ? 'disabled' : ''}>${icon('lander')}<span><b>安排運輸</b><small>從飛船送人員與物資下來</small></span></button>
        <button class="act" data-action="dlg" data-arg="uplift" ${g.landersFree() < 1 ? 'disabled' : ''}>${icon('ship')}<span><b>送物資上方舟</b><small>地面材料補給軌道製造與加裝</small></span></button>
      </div>`}
      ${this.fuelCard(b)}
      ${warnings.length ? `<div class="card warnlist">${warnings.map(w => `<div>${icon('risk')}${w}</div>`).join('')}</div>` : ''}
      ${advice.length ? '<h3>下一步建議</h3>' : ''}
      ${advice.map(a => `<div class="card advice ${a.urgent ? 'urgent' : ''}"><div class="title"><b>${a.text}</b>
        ${a.build ? `<button class="primary" data-action="dlgbuild" data-arg="${a.build}">建造</button>` : a.transport ? `<button class="primary" data-action="advtr" data-arg="${a.transport}">安排運輸</button>` : ''}</div>
        <div class="desc">${a.why}</div></div>`).join('')}
      ${weatherSlot(b)}
      <h3>成員 <span class="muted">${b.adults} 人 · ${b.robots} 台機器人</span></h3>
      ${rosterChips(g.peopleAt(b.id), g.peopleAt(b.id, 'robot'), g.manager(b)?.id)}
      <h3>人口與防護</h3>
      ${grid([
        st('person', '成年人', `${b.adults}`),
        st('child', '孩童', `${kids}`),
        st('robot', '機器人', `${b.robots}`),
        st('house', '居住容量', `${pop} / ${r.housing}`, { cls: pop > g.crowdLimit(b) ? 'bad' : pop > r.housing ? 'warn' : '', tip: `超收時效率下降、衝突增加；最多可擠 ${g.crowdLimit(b)} 人` }),
        st('shield', '屏蔽容量', `${Math.min(pop, r.shielding)} / ${r.shielding}`, { cls: pop > r.shielding ? 'warn' : '', tip: '住在覆土屏蔽下的人數' }),
        st('dose', '平均劑量', `${f0(b.dose)} mSv`, { cls: b.dose > 500 ? 'bad' : b.dose > 250 ? 'warn' : '', tip: '每人在這裡累積的平均輻射劑量' }),
        ...(gest || b.embryos ? [st('embryo', '培育中 / 庫存胚胎', `${gest} / ${f0(b.embryos)}`, { wide: true })] : []),
      ])}
      ${b.stasis ? `<div class="autorow ${b.wakePaused ? '' : 'on'}" data-tip="喚醒程序|每半 sol 依空床位、氧氣、水、食物與電力的餘裕喚醒最多 8 人。暫停時休眠者留在艙裡（休眠艙仍要耗電），等基地自給後再繼續。">
        <span>${icon('stasis')}<span class="one">喚醒程序：<b>${b.wakePaused ? '暫停中' : '進行中'}</b><small>休眠艙還有 ${f0(b.stasis)} 人</small></span></span>
        <button data-action="wakepause">${b.wakePaused ? '繼續喚醒' : '暫停喚醒'}</button></div>` : ''}
      ${nightCard(g, b)}
      ${seaCard(g, b)}
      <h3>電力與人力</h3>
      ${grid([
        st('power', '發電 / 用電', `${f0(r.powerGen)} / ${f0(r.powerUse)} kW`, { cls: powerOk ? 'good' : 'bad', wide: true, tip: r.night ? '這一刻的發電與全力運轉的用電。夜裡只供應維生，工廠用剩下的電' : '會隨天氣起伏。平常的壞天氣，電池會補上一半的缺口；大型風暴與面板髒汙不算在內' }),
        ...(r.powerLink ? [st('power', '輸電線', `${r.powerLink > 0 ? '收到' : '送出'} ${f0(Math.abs(r.powerLink))} kW`, { tip: '沿車隊路線架設的輸電線：電力有餘的哨站自動送電給不足的一方（已算進發電）' })] : []),
        st('sun', '太陽能係數', pct(r.solarFactor), { tip: r.night ? '太陽出來時的係數。這裡沒有空氣擋光，只隨太陽風暴與面板上的岩塵變化' : '隨緯度、晝夜、天氣、沙塵暴與面板髒汙變化' }),
        st('staff', '設施人手', pct(r.staffRatio)),
        st('labor', '建造人力', f1(r.labor), { sub: '工/sol' }),
        st('kit', '施工隊', `${g.buildCrews(b)} 隊`, { tip: '每約 4 人份的人力組成一隊，可同時施工的項目數（最多 6）。人越多、機器人越多，越能並行建設。' }),
      ])}
      <h3>庫存（t）</h3>
      ${grid([
        ...STOCK_KEYS.map(k => st(STOCK_ICON[k], STOCK_NAMES[k], t(b.stock[k]), { sub: net(k) })),
        ...Object.entries(ITEMS).filter(([k]) => b.items[k]).map(([k, it]) => st(it.icon, it.name, `${b.items[k]}`, { tip: it.tip })),
      ])}`
  }

  private baseBuild(b: BaseState): string {
    const g = this.game
    const done = new Map<string, number>()
    for (const x of b.buildings) if (x.done) {
      const a = findAnnex(b, x.annex)
      const k = `${g.buildingDef(x.def).name}${a ? `（${annexName(b, a)}）` : ''}`
      done.set(k, (done.get(k) ?? 0) + 1)
    }
    const defs = g.buildableDefs()
    const open = (d: BuildingDef) => !lockReason(g, b, d)
    const cats = CATEGORIES.map(c => {
      const list = defs.filter(d => (d.category ?? 'living') === c.id)
      return { ...c, list, open: list.filter(open).length, ready: list.filter(d => !g.canBuild(b, d.id)).length }
    }).filter(c => c.list.length)
    if (!cats.some(c => c.id === this.buildCat)) this.buildCat = cats[0].id
    const cat = cats.find(c => c.id === this.buildCat)!
    const avail = cat.list.filter(open), locked = cat.list.filter(d => !open(d))
    const crews = g.buildCrews(b)
    return `
      ${worksStrip(baseWorks(g, b), `沒有施工中的設施 · ${crews} 支施工隊待命`)}
      ${deckMeter(g, b)}
      <div class="cats">${cats.map(c => `<button data-action="buildcat" data-arg="${c.id}" class="${c.id === this.buildCat ? 'active' : ''}" data-tip="${c.name}|${c.open} 項已解鎖，${c.ready} 項材料齊全">${icon(c.icon)}<span>${c.name}</span><i>${c.open}</i></button>`).join('')}</div>
      ${avail.map(d => this.buildCard(b, d)).join('') || '<div class="hint">這一類還沒有解鎖的設施。</div>'}
      ${this.fold('locked', `尚未解鎖 ${locked.length} 項`, locked.length ? `${locked.map(d => `<div class="lockrow" data-tip="${esc(d.name)}|${esc(d.description)}"><b>${d.name}</b><small>${esc(lockReason(g, b, d))}</small></div>`).join('')}
        <button class="link" data-action="basetab" data-arg="grow">看升級條件</button>` : '')}
      ${this.fold('built', `已完成 ${[...done.values()].reduce((a, n) => a + n, 0)} 座`, done.size ? `<div class="hint">${[...done.entries()].map(([d, n]) => `${d}${n > 1 ? ' ×' + n : ''}`).join('、')}</div>` : '')}`
  }

  /** A section that starts folded; nothing at all when it has no content. */
  private fold(id: string, title: string, body: string): string {
    if (!body) return ''
    const on = this.unfolded.has(id)
    return `<button class="foldh" data-action="fold" data-arg="${id}" aria-expanded="${on}">${title}<i>${on ? '▴' : '▾'}</i></button>${on ? `<div class="foldb">${body}</div>` : ''}`
  }

  private buildCard(b: BaseState, d: BuildingDef, annexId?: number): string {
    const g = this.game
    const why = g.canBuild(b, d.id, annexId)
    const plan = d.onSea ? undefined : g.sitePlan(b, d.id, annexId)
    const num = (v: number) => (+v).toFixed(1).replace(/\.0$/, '')
    // What it takes: one chip per material, the ones this base is short of in amber.
    const costs = Object.entries(g.buildingCost(d, plan?.metalMul)).map(([k, v]) =>
      `<span class="bc${b.stock[k as keyof Stock] < v! ? ' lack' : ''}">${STOCK_NAMES[k as keyof Stock]} ${num(v!)}</span>`)
    if (d.requiresItem) costs.push(`<span class="bc${(b.items[d.requiresItem] ?? 0) < 1 ? ' lack' : ''}">${g.itemName(d.requiresItem)} 1</span>`)
    costs.push(`<span class="bc">${Math.round(d.labor * (plan?.laborMul ?? 1))} 工</span>`)
    // What it gives (green) and what it draws (plain).
    const fx = [
      d.power ? `<span class="${d.power > 0 ? 'good' : ''}">${d.power > 0 ? '+' : '−'}${Math.abs(d.power)} kW</span>` : '',
      d.solarPeakKw ? `<span class="good">峰值 ${d.solarPeakKw} kW</span>` : '',
      d.storage ? `<span class="good">儲電 ${d.storage.mwh} MWh</span>` : '',
      d.housing ? `<span class="good">居住 ${d.housing}</span>` : '',
      d.makesGoods ? `<span class="good">+${d.makesGoods} 生活物資</span>` : '',
      d.shielding ? `<span class="good">屏蔽 ${d.shielding}</span>` : '',
      ...Object.entries(d.produces ?? {}).map(([k, v]) => `<span class="good">+${v} ${STOCK_NAMES[k as keyof Stock]}</span>`),
      ...Object.entries(d.consumes ?? {}).map(([k, v]) => `<span>−${v} ${STOCK_NAMES[k as keyof Stock]}</span>`),
      d.staff ? `<span>人手 ${d.staff}</span>` : '',
      d.annex && annexId === undefined ? '<span>可蓋在腹地</span>' : '',
    ].filter(Boolean).join('')
    // Ground that needs work: a short badge by the name, the whole note in its tip.
    const deck = g.terrain.ocean && annexId === undefined ? `<span class="${d.deckSlots ? 'good' : ''}" data-tip="甲板位置|${DECK_TIP}">${d.deckSlots ? `多 ${d.deckSlots} 個甲板位置` : (d.deck ?? 1) > 0 ? `佔 ${d.deck ?? 1} 個甲板位置` : '不佔甲板'}</span>` : ''
    // Afloat, the figures above are for the best water: say what they come to here.
    const here = g.terrain.ocean && annexId === undefined && d.scalesWith ? `<span>在這裡約 ${pct(g.groundFactor(d, b))} 產出</span>` : ''
    const slope = plan && plan.cls > 0 ? `<span class="badge ${plan.cls > 1 ? 'warn' : ''} slope" data-tip="${esc(plan.note.split(' · ')[0])}|${esc(plan.note)}">${esc(plan.note.split(' · ')[0])}</span>` : ''
    const btn = annexId === undefined
      ? `<button data-action="dlgbuild" data-arg="${d.id}" ${why && !why.includes('不足') && !why.includes('需要從方舟') ? 'disabled' : ''}>建造</button>`
      : `<button data-action="annexbuild" data-arg="${annexId}:${d.id}" ${why ? 'disabled' : ''}>建造</button>`
    // What it does in one line; the description is in the tip and in the dialog, and stands in when there are no figures.
    // Short materials already show in amber, so only other obstacles are spelled out.
    return `<div class="card build"><div class="title"><b><span data-tip="${esc(d.name)}|${esc(d.description)}">${d.name}</span>${slope}</b>${btn}</div>
      ${fx || deck ? `<div class="bfx">${fx}${here}${deck}</div>` : `<div class="desc">${d.description}</div>`}
      <div class="bcs">${costs.join('')}</div>
      ${why && !why.includes('不足') ? `<div class="meta warn">${esc(why)}</div>` : ''}</div>`
  }

  /** Outpost level, what the next one needs and unlocks, and the hinterland regions it works. */
  private baseGrow(b: BaseState): string {
    const g = this.game
    const lv = levelDef(b)
    const next = nextLevelNeeds(g, b)
    const ladder = LEVELS.map(l => {
      const opens = unlockedAt(g, l.level).map(d => d.name)
      const cls = l.level < lv.level ? 'past' : l.level === lv.level ? 'now' : ''
      return `<div class="lvstep ${cls}"><b>Lv${l.level} ${l.name}</b>
        <small>${l.level === 1 ? '登陸時的起點' : `${l.people} 人員與機器人 · ${l.buildings} 座設施${l.needs.length ? ` · ${l.needs.map(id => g.buildingDef(id).name).join('、')}` : ''}`}</small>
        <small>${[l.level === 1 ? '基本設施：居住、能源、採冰採礦、溫室、化工、製造廠、登陸墊' : opens.length ? `解鎖 ${opens.join('、')}` : '', l.annexes ? `腹地 ${l.annexes} 區（${l.range + (g.planet.annexRangeBonus ?? 0)} 區域內）` : ''].filter(Boolean).join(' · ') || '—'}</small></div>`
    }).join('')
    const nextCard = next ? `<div class="card"><div class="title"><b>升格為「${next.def.name}」</b><span class="muted">${next.missing.length ? '' : '條件已達成'}</span></div>
      ${next.progress.map(p => `<div class="meta">${p.label} ${Math.min(p.have, p.need)} / ${p.need}</div><div class="bar"><i style="width:${Math.min(100, p.have / Math.max(1, p.need) * 100)}%"></i></div>`).join('')}
      ${next.def.needs.map(id => `<div class="meta ${g.hasBuilding(b, id) ? 'good' : 'warn'}">${g.hasBuilding(b, id) ? '✓' : '✕'} ${g.buildingDef(id).name}</div>`).join('')}</div>` : '<div class="hint">已是最高等級。</div>'
    const annexes = (b.annexes ?? []).map(a => {
      const tv = g.tileView(a.col, a.row)
      const here = annexBuildings(b, a)
      const options = g.buildableDefs().filter(d => d.annex && !lockReason(g, b, d))
      const state = !a.done ? `道路施工中 ${pct(a.progress)}` : a.far ? '<span class="warn">離哨站太遠，停機等候</span>' : a.cut ? '<span class="warn">沙塵暴中，停止運輸</span>' : '<span class="good">運作中</span>'
      return `<div class="card annex"><div class="title"><b>${icon('target')} ${annexName(b, a)}</b><span class="muted">${a.km} km · ${state}</span></div>
        <div class="meta">${resLine(tv)}${tileSpecialty(g, a.col, a.row) ? ` · ${tileSpecialty(g, a.col, a.row)!.sp.name}` : ''}</div>
        ${!a.done ? `<div class="bar"><i style="width:${a.progress * 100}%"></i></div><div class="meta">一支施工隊修路與集散站，共 ${a.labor} 工</div>` : `
          <div class="meta">設施 ${here.length} / ${ANNEX_SLOTS}：${here.map(x => `${g.buildingDef(x.def).name}${x.done ? '' : ` ${pct(x.progress)}`}`).join('、') || '還沒有'}</div>
          ${here.length < ANNEX_SLOTS ? `<details class="annexbuild"><summary>在這裡建造…</summary>${options.map(d => this.buildCard(b, d, a.id)).join('')}</details>` : ''}`}
        <div class="row tight mt-1">
          <button data-action="unitsite" data-arg="${a.col},${a.row}">在地圖上查看</button>
          <button data-action="annexdrop" data-arg="${a.id}" class="${this.dropArm === a.id ? 'danger' : ''}">${this.dropArm === a.id ? '確定放棄？設施會拆除' : '放棄'}</button>
        </div></div>`
    }).join('')
    const cands = lv.annexes > 0 ? annexCandidates(g, b) : []
    const score = (c: { col: number; row: number }) => { const v = g.tileView(c.col, c.row); return g.terrain.ocean ? (v.vent ?? 0) + ((v.shallowKm ?? 9) <= MOOR_KM ? 1 : 0) : Math.max(v.ice ?? 0, v.metal ?? 0) }
    const best = [...cands].sort((p, q) => score(q) - score(p)).slice(0, 8)
    const full = (b.annexes?.length ?? 0) >= lv.annexes
    const candHtml = best.map(c => {
      const plan = annexPlan(g, b, c.col, c.row)
      const tv = g.tileView(c.col, c.row)
      const sp = tileSpecialty(g, c.col, c.row)
      return `<div class="card compact"><div class="title"><b>${annexName(b, c)}</b><span class="muted">${f0(c.km)} km${sp ? ` · ${sp.sp.name}${sp.sure ? '' : '?'}` : ''}</span></div>
        <div class="meta">${resLine(tv)}</div>
        <div class="meta">道路與集散站：${fmtBag(plan.cost)} · ${plan.labor} 工</div>
        ${c.why ? `<div class="meta warn">${esc(c.why)}</div>` : ''}
        <div class="row tight mt-1">
          <button data-action="unitsite" data-arg="${c.col},${c.row}">查看</button>
          <button class="primary" data-action="annex" data-arg="${b.id},${c.col},${c.row}" ${c.why ? 'disabled' : ''}>納入腹地</button>
        </div></div>`
    }).join('')
    return `
      <h3>哨站等級 <span class="badge lvl">Lv${lv.level} ${lv.name}</span></h3>
      ${nextCard}
      <div class="lvladder">${ladder}</div>
      <h3>腹地 <span class="muted">${b.annexes?.length ?? 0} / ${lv.annexes} 區 · 運回損耗 ${pct(haulLoss(g, b))}</span></h3>
      <div class="hint">把鄰近區域納入腹地：修一條運輸道路和集散站，就能在那裡蓋冰層開採機、礦場或太陽能陣列，用那個區域自己的冰和礦，產出由車隊與管線運回哨站。人手和電力由哨站支援。${g.hasBuilding(b, 'depot') ? '' : '蓋一座物流調度站可以把損耗從 15% 降到 5%。'}</div>
      ${annexes}
      ${lv.annexes < 1 ? `<div class="hint warn">升格為「${LEVELS[1].name}」後就能開始擴展腹地。</div>` : full ? '' : `<h3>可納入的鄰近區域 <span class="muted">依資源排序</span></h3>${candHtml || '<div class="hint">附近沒有空的區域。</div>'}`}`
  }

  /** On a region's own panel: whose hinterland it is, or which outpost could take it in. */
  private annexTileCard(col: number, row: number): string {
    const g = this.game
    const at = annexAt(g, col, row)
    if (at) {
      const here = annexBuildings(at.base, at.annex)
      return `<div class="card annex"><div class="title"><b>${icon('target')} ${esc(annexTitle(at.base, at.annex))}</b>
        <button data-action="gotogrow" data-arg="${at.base.id}">管理</button></div>
        <div class="meta">${!at.annex.done ? `道路施工中 ${pct(at.annex.progress)}` : at.annex.cut ? '沙塵暴中，停止運輸' : `設施：${here.map(x => g.buildingDef(x.def).name).join('、') || '還沒有'}`}</div></div>`
    }
    const near = g.state.bases.filter(b => {
      const why = canAnnex(g, b, col, row)
      return !why || why.includes('不足')
    })
    return near.map(b => {
      const why = canAnnex(g, b, col, row)
      const plan = annexPlan(g, b, col, row)
      return `<div class="card annex"><div class="title"><b>${icon('target')} 納入「${esc(b.name)}」腹地</b>
        <button class="primary" data-action="annex" data-arg="${b.id},${col},${row}" ${why ? 'disabled' : ''}>納入</button></div>
        <div class="meta">${annexName(b, { col, row })} · ${f0(plan.km)} km · ${fmtBag(plan.cost)} · ${plan.labor} 工</div>
        ${why ? `<div class="meta warn">${esc(why)}</div>` : ''}</div>`
    }).join('')
  }

  private transportEst(b: BaseState): string {
    const g = this.game
    const p = this.payload()
    const mass = g.payloadMass(p)
    const e = g.landerEstimate(b.col, b.row, mass)
    const people = p.colonists + p.crew
    return `酬載 <span class="${mass > g.tier.lander.payloadT ? 'bad' : ''}">${f1(mass)} / ${g.tier.lander.payloadT} t</span> · 座位 ${people} / ${g.tier.lander.passengers}<br>
      下降燃料 ${f1(e.descentProp)} t ＋ 回程 ${f1(e.ascentProp)} t${e.groundRefuel ? '（基地加注）' : ''}<br>
      ${(() => {
        const after = g.basePopulation(b) + g.incomingPeople(b.id) + people
        if (after <= b.rates.housing) return `居住空間尚餘 ${b.rates.housing - after} 人`
        if (after <= g.crowdLimit(b)) return `<span class="warn">送達後超收 ${after - b.rates.housing} 人（容量 ${b.rates.housing}）：會擁擠、易起衝突</span>`
        return `<span class="bad">超過可擠的上限 ${g.crowdLimit(b)} 人</span>`
      })()}`
  }

  private transportForm_(b: BaseState): string {
    const g = this.game
    const sh = g.state.ship
    const f = this.transportForm
    const field = (key: string, ic: string, label: string, max: number, step = 1) =>
      `<label><span>${icon(ic)} ${label} <span class="muted num">(${step < 1 ? t(max) : f0(max)})</span></span><input type="number" min="0" step="${step}" max="${max}" value="${f[key] ?? 0}" data-field="tr.${key}"></label>`
    const presets: [string, string, string][] = [['people', 'stasis', '殖民者'], ['build', 'metals', '建材'], ['robots', 'robot', '機器人'], ['life', 'oxygen', '生命物資'], ['reactor', 'core', '反應爐芯'], ['embryos', 'embryo', '胚胎'], ['clear', 'risk', '清空']]
    void b
    return `
      <div class="presets">${presets.map(([k, ic, l]) => `<button data-action="trpreset" data-arg="${k}">${icon(ic)}${l}</button>`).join('')}</div>
      <div class="frm three">
        ${field('colonists', 'stasis', '殖民者', sh.stasis)}
        ${field('crew', 'person', '船員', Math.max(0, sh.crew - 1))}
        ${field('robots', 'robot', '機器人', sh.robots)}
        ${field('embryos', 'embryo', '胚胎', sh.embryos)}
        ${STOCK_KEYS.map(k => field(k, STOCK_ICON[k], STOCK_NAMES[k], sh.stock[k], 0.5)).join('')}
        ${Object.entries(ITEMS).map(([k, it]) => field(k, it.icon, it.name, sh.items[k] ?? 0)).join('')}
      </div>
      <div class="estimate" data-est="transport">${this.transportEst(b)}</div>
      <div data-est="agi">${agiNote(forecastDelivery(this.game, b, this.payload()))}</div>`
  }

  /**
   * Floating map navigation over the main view (like a web map's layer
   * switcher): a thumbnail of the current layer that opens a row of the
   * others, and a small stack of camera buttons.
   */
  private savePins(): void {
    try { localStorage.setItem('op-pin', JSON.stringify(this.pin)) } catch { /* storage off */ }
  }

  /**
   * The one thing most worth doing now, for the button in the map's bottom-right
   * corner: answer requests, rescue, fix an outpost in trouble, then the next
   * step toward the current milestone.
   */
  private nextAction(): { ic: string; label: string; sub: string; arg: string; cls?: string } | null {
    const g = this.game
    const s = g.state
    const nReq = s.requests?.filter(r => !r.auto).length ?? 0
    if (nReq) return { ic: 'handshake', label: '回應請求', sub: `${nReq} 件等你決定`, arg: 'requests', cls: 'warn' }
    const sos = (s.stranded ?? []).find(st => st.crew + st.colonists > 0 && !s.missions.some(m => m.rescueId === st.id))
    if (sos) return { ic: 'risk', label: '救援受困人員', sub: `${sos.crew + sos.colonists} 人在 ${g.tileName(sos.col, sos.row)}`, arg: `rescue:${sos.id}`, cls: 'bad' }
    const rock = meteorView(g)
    if (rock && !rock.m.order) return { ic: 'risk', label: '應對隕石', sub: `「${rock.b.name}」可能被擊中`, arg: 'meteor', cls: 'warn' }
    const snag = troubleNow(g)
    if (snag) return { ic: 'risk', label: snag.def.title, sub: '小行星採礦 · 等你決定', arg: 'snag', cls: 'warn' }
    const boxes = s.mining?.batches.length && !hasRefinery(g) && s.yard && !s.yard.job
    if (boxes) return { ic: 'orbit', label: '建造高軌加工站', sub: '礦箱已經在路上，沒有它接不下來', arg: 'mining', cls: 'warn' }
    // A crisis in sight: get every outpost ready first.
    if (s.crisis) {
      const n = unprepared(g).length
      const name = crisisDef(g)?.name ?? ''
      if (n && s.crisis.phase === 'warn') return { ic: 'shield', label: `準備${name}`, sub: `還有 ${crisisSols(g)} sol · ${n} 座哨站沒準備好`, arg: 'crisis', cls: 'warn' }
    }
    for (const b of s.bases) {
      const a = baseAdvice(g, b).find(x => x.urgent)
      if (a) return { ic: 'house', label: `${b.name}：${a.text}`, sub: '打開哨站處理', arg: `base:${b.id}`, cls: 'warn' }
    }
    const done = saga(s).done
    const next = milestonesFor(g).filter(m => !optionalMilestone(g, m.id)).find(m => done[m.id] === undefined)
    if (next?.id === 'outpost' && s.bases.length) {
      const b = s.bases[0], left = setupLeft(g, b)
      return { ic: 'wrench', label: `「${b.name}」施工中`, sub: `${pct(setupProgress(g, b))}${Number.isFinite(left) ? ` · 約 ${f1(left)} sol 後完工` : ' · 沒有人手'}`, arg: `base:${b.id}` }
    }
    if (next?.id === 'outpost') {
      const steps = goalSteps(g, 'outpost')
      const rec = this.view.recommended
      if (!steps[0].done) return { ic: 'scan', label: '從軌道掃描地表', sub: `已掃描 ${steps[0].prog} · 加快時間或調整軌道`, arg: 'orbit' }
      const site = rec[0]
      if (!steps[1].done && site) return { ic: 'probe', label: '確認登陸地點', sub: `推薦 #1 ${g.tileName(site.col, site.row)} · 派探測器或偵查隊`, arg: `site:${site.col},${site.row}` }
      const best = rec.find(r => !r.unknowns.length && !r.blockers.length) ?? site
      if (best) return { ic: 'lander', label: '建立第一座前哨', sub: `${g.tileName(best.col, best.row)} · 登陸適性 ${best.grade}`, arg: `site:${best.col},${best.row}` }
    }
    if (next) return { ic: 'flag', label: next.name, sub: '下一個里程碑 · 查看主線', arg: 'saga' }
    return null
  }

  private doNext(arg: string): void {
    const [k, v] = arg.split(':')
    if (k === 'meteor') {
      this.openMeteor(false)
    } else if (k === 'crisis') {
      this.openCrisis(false)
    } else if (k === 'snag') {
      this.openTrouble()
    } else if (k === 'requests' || k === 'orbit' || k === 'saga' || k === 'mining') {
      this.leftTab = k
      this.renderLeft()
      this.showDrawer('left')
    } else if (k === 'rescue') {
      const st = (this.game.state.stranded ?? []).find(x => x.id === Number(v))
      if (st) { this.view.select({ col: st.col, row: st.row }); this.view.setFocus({ kind: 'tile', col: st.col, row: st.row }); this.showDrawer('right') }
    } else if (k === 'base') {
      this.baseTab = 'overview'
      this.focusUnit(`b:${v}`)
    } else if (k === 'site') {
      const [col, row] = v.split(',').map(Number)
      this.view.select({ col, row })
      this.view.setFocus({ kind: 'tile', col, row })
      this.showDrawer('right')
    }
    this.render(true)
  }

  /** The next-step button: recomputed at most twice a second (base advice is not free). */
  private nextButton(): string {
    const now = performance.now()
    if (now - this.nextCache.t < 500) return this.nextCache.html
    const a = this.nextAction()
    const html = a ? `<button class="nextact ${a.cls ?? ''}" data-action="next" data-arg="${a.arg}" data-tip="${AGI_NAME}建議的下一步|依目前狀況建議最值得做的事：先處理請求與危機，再推進主線里程碑。">${agiIcon()}<span><b>${esc(a.label)}</b><small>${esc(a.sub)}</small></span>${icon(a.ic)}</button>` : ''
    this.nextCache = { t: now, html }
    return html
  }

  /** Mouse over a region of the planet: a small card beside the pointer. Null hides it. */
  hover(tile: { col: number; row: number } | null, x = 0, y = 0): void {
    const el = this.hoverEl
    if (!tile || this.dialog || this.phone) { el.hidden = true; this.hoverKey = ''; return }
    const g = this.game
    const v = g.tileView(tile.col, tile.row)
    const base = g.baseAt(tile.col, tile.row)
    // On the temperature map the card reads the map: the same figure, for the region under the pointer.
    const heat = this.view.currentMapMode === 'temperature' && (v.scan > 0 || g.hasWeatherSat)
      ? `${Math.round(surfaceTemp(g, tile.col, tile.row, this.view.hourly ? 1 : 0) - 273.15)} °C`.replace('-', '−') : ''
    const key = `${tile.col},${tile.row},${v.scan.toFixed(2)},${v.surveyed},${base?.id ?? ''},${heat}`
    if (key !== this.hoverKey) {
      this.hoverKey = key
      const a = v.scan > 0 || v.surveyed ? assessSite(g, tile.col, tile.row) : null
      const sp = a ? tileSpecialty(g, tile.col, tile.row) : null
      const status = v.surveyed ? '<span class="badge good">地面已確認</span>' : v.scan > 0 ? `<span class="badge">軌道掃描 ${pct(v.scan)}</span>` : '<span class="badge warn">未測繪</span>'
      const rank = this.view.recommended.findIndex(r => r.col === tile.col && r.row === tile.row)
      el.innerHTML = g.loc(`<div class="hh"><b>${base ? esc(base.name) : g.tileName(tile.col, tile.row)}</b>${a ? `<span class="badge grade ${gradeClass(a)}" title="登陸適性">${a.grade}</span>` : ''}</div>
        <div class="hb">${status}${rank >= 0 ? ` <span class="badge good">推薦 #${rank + 1}</span>` : ''}${base ? ` <span class="badge">Lv${levelOf(base)} ${levelDef(base).name} · ${g.basePopulation(base)} 人</span>` : ''}</div>
        ${a ? `<div class="hl">${a.blockers.length ? `<span class="bad">✕ ${esc(a.blockers[0])}</span>` : esc(a.factors.filter(f => f.value >= 0.6).map(f => f.label).join('、') || '條件普通')}</div>` : '<div class="hl muted">還沒有掃描資料</div>'}
        ${sp ? `<div class="hl">${icon(sp.sp.icon)} ${esc(sp.sp.name)}${sp.sure ? '' : '（推估）'}</div>` : ''}
        ${heat ? `<div class="hl">${icon('temp')} ${this.view.hourly ? '現在' : '全天平均'} ${heat}</div>` : ''}
        <div class="hf">點一下看詳情 · 雙擊拉近</div>`)
    }
    el.hidden = false
    const W = window.innerWidth, H = window.innerHeight
    const w = el.offsetWidth, h = el.offsetHeight
    el.style.left = `${Math.min(W - w - 8, x + 16)}px`
    el.style.top = `${Math.min(H - h - 8, y + 18)}px`
  }

  private renderMapbar(): void {
    const m = this.view.currentMapMode
    const f = this.view.currentFocus.kind
    const modes: [MapMode, string, string][] = [
      ['terrain', '地形', '暗色區域尚未被軌道掃描。黃框是任務目標，綠框是基地，橘色斑塊是沙塵暴。'],
      ['site', '登陸適性', '依飛船科技評估的建基地適合度：越亮越好，暗紅不可降落，金色編號是推薦地點。'],
      ...(this.game.terrain.iceShell ? [
        ['shell', '冰殼', '軌道雷達測到的冰殼厚度：越亮越薄、越接近海洋。12 km 內能蓋溫差熱機。'],
        ['carbon', '碳', '光譜推估的鹽斑碳含量：越亮越多有機物和 CO₂ 霜。'],
      ] as [MapMode, string, string][] : this.game.terrain.tidal ? [
        ['sun', '晨昏帶', '恆星高度：綠色是住得了人的晨昏帶，橘黃是日面（越亮恆星越高），深藍是夜面。虛線是晨昏帶的邊界。'],
        ['wind', '風', '夜面冷空氣越過晨昏線的常年風：越亮越強，能蓋風力機。'],
        ['ice', '水冰', '中子能譜儀的水冰訊號：越亮越多冰。夜面是冰川，日面幾乎沒有水。'],
      ] as [MapMode, string, string][] : this.game.terrain.methaneSea ? [
        ['flow', '河流', '雷達與紅外線推估的甲烷河逕流：越亮越多，能蓋甲烷水力站。深藍是甲烷海。'],
        ['carbon', '有機物', '沙丘與托林的有機物含量：越亮越多，決定化工廠產量。'],
        ['ice', '冰岩', '裸露的水冰基岩：越亮越多。沙丘區的冰埋在砂下。'],
      ] as [MapMode, string, string][] : this.game.terrain.ocean ? [
        ['depth', '深度', '每個區域最淺的地方有多深：越亮越淺。金框裡不到 3 km，可以下錨，也採得到海底。軌道推估會差半公里左右。'],
        ['current', '海流', '海面水流的方向和快慢：越紅越快，漂浮的哨站定位越耗電。圖上也會標出大渦旋、漂流路徑和搬遷航線。'],
      ] as [MapMode, string, string][] : this.game.terrain.lunar ? [
        ['light', '日照', '一圈裡曬得到太陽的時間比例：灰色是一半，越黃越久（極區高脊），越黑越少（坑底）。'],
        ['ice', '水冰', '中子能譜儀的水冰訊號：越亮越多冰。只有極區照不到太陽的坑底有冰。'],
        ['carbon', '碳', '和水冰一起凍在冷阱裡的碳、氮化合物：越亮越多，決定聚合物廠產量。'],
      ] as [MapMode, string, string][] : [
        ['ice', '水冰', '中子能譜儀的水冰訊號：越亮越多冰。未經地面確認的數值有誤差。'],
      ] as [MapMode, string, string][]),
      ['weather', '天氣', '現在各地的天氣：綠色適合戶外工作，黃色不方便，紅色登陸艇飛不了。沒有氣象衛星時，只看得到掃描過的區域。'],
      ['metal', '金屬', '光譜推估的金屬礦豐度：越亮越豐富。'],
      ['temperature', '溫度', '現在的地表溫度，隨日夜、季節、冷暖氣團和風暴變化：藍冷紅暖。時間快轉時改看全天平均。有氣象衛星就看得到整顆星球。'],
      ['survey', '探勘', '綠色是已取得地面真相的區域，其餘是軌道掃描品質。'],
    ]
    const cur = modes.find(x => x[0] === m)!
    const tile = ([k, l, tip]: [MapMode, string, string], cls = '') =>
      `<button class="lyr ${cls} ${k === m ? 'active' : ''}" data-action="map" data-arg="${k}" data-tip="${l}|${tip}"><i class="sw sw-${k === 'terrain' && this.game.terrain.ocean ? 'sea' : k}"></i><span>${l}</span></button>`
    const cam = (k: string, ic: string, l: string, dis = false) =>
      `<button class="${f === k ? 'active' : ''}" data-action="focus" data-arg="${k}" data-tip="鏡頭|${l}" ${dis ? 'disabled' : ''}>${icon(ic)}</button>`
    const tilt = this.view.oblique
      ? `<button class="${this.view.topDown ? '' : 'active'}" data-action="focus" data-arg="topdown" data-tip="鏡頭|${this.view.topDown ? '改回斜角鏡頭' : '改成從正上方俯視'}（拖曳也可以調整角度）">${icon(this.view.topDown ? 'tilt' : 'topdown')}</button>`
      : ''
    // The next-step text can change while the layer list is open: keep its scroll position.
    const scroll = this.mapbar.querySelector('.more')?.scrollTop ?? 0
    const redrawn = this.set(this.mapbar, `
      <div class="layers ${this.navOpen ? 'open' : ''}">
        <button class="lyr main" data-action="layers" data-tip="圖層|${cur[2]}（M 鍵切換）"><i class="sw sw-${m === 'terrain' && this.game.terrain.ocean ? 'sea' : m}"></i>${icon('layers')}<span>${cur[1]}</span></button>
        <div class="more">${modes.map(x => tile(x)).join('')}</div>
      </div>
      <div class="rcol">
      <div class="cams">
        ${cam('planet', 'planet', '看整顆星球')}
        ${cam('ship', 'ship', '跟隨方舟號')}
        ${cam('tile', 'target', '拉近到選取的地區', !this.view.selected)}
        ${tilt}
      </div>
      ${this.nextButton()}</div>`)
    if (redrawn && scroll) this.mapbar.querySelector('.more')!.scrollTop = scroll
  }

  /**
   * Every unit the player can pick: the ark, satellites, outposts, landers in
   * flight or on the ground, recon teams and convoys. Picking one focuses the
   * camera on it and shows it in the right-hand panel.
   */
  private unitRows(): { title: string; rows: { key: string; ic: string; name: string; sub: string; cls?: string }[] }[] {
    const g = this.game
    const s = g.state
    const sh = s.ship
    const phases: Record<string, string> = { descent: '下降中', surface: '地面作業', hop: '跳躍飛行', ascent: '返航中', drive: '前往途中', return: '開回哨站' }
    const kinds: Record<string, string> = { outpost: '建站隊', transport: '運輸', rescue: '救援', airlift: '空運' }
    const flying = s.missions.filter(m => m.phase !== 'scheduled')
    const held = (m: { stormHold?: boolean; wxHold?: string }) => (m.stormHold ? `${holdName(m)}中等待` : '')
    return [
      { title: '方舟', rows: sh.landed ? [] : [{ key: 'ship', ic: 'ship', name: g.tier.ship.name, sub: `軌道 ${f0(s.orbit.altKm)} km` }] },
      { title: '衛星', rows: sh.facilities.map(id => ({ key: `sat:${id}`, ic: 'orbit', name: g.tier.orbital.find(o => o.id === id)?.name ?? id, sub: '運作中' })) },
      { title: '哨站', rows: s.bases.map(b => ({
        key: `b:${b.id}`, ic: 'house', name: b.name,
        sub: `${b.setup ? `建站中 ${pct(setupProgress(g, b))}` : levelDef(b).name} · ${g.basePopulation(b)} 人`,
        cls: b.buildings.some(x => x.broken) ? 'warn' : '',
      })) },
      { title: '登陸艇', rows: flying.filter(m => m.kind !== 'recon' && m.kind !== 'probe').map(m => ({
        key: `m:${m.id}`, ic: 'lander', name: `${kinds[m.kind] ?? '登陸艇'} → ${m.kind === 'outpost' && m.name ? m.name : g.tileName(m.col, m.row)}`,
        sub: held(m) || (waitsFor(g, m) ? '組員暫住，等前哨完工' : phases[m.phase]), cls: m.stormHold ? 'warn' : '',
      })) },
      { title: '偵查隊', rows: flying.filter(m => m.kind === 'recon').map(m => ({
        key: `m:${m.id}`, ic: 'scan', name: `偵查隊 · ${g.tileName(m.col, m.row)}`,
        sub: held(m) || (m.phase === 'surface' ? `已調查 ${m.surveyedN ?? 0} 區域${m.injured ? ` · ${m.injured} 傷` : ''}` : phases[m.phase]),
        cls: m.stormHold || m.injured ? 'warn' : '',
      })) },
      { title: '車隊', rows: (s.convoys ?? []).map(c => ({
        key: `c:${c.id}`, ic: 'person', name: c.kind === 'pioneer' ? `拓荒隊 → ${c.name ?? ''}` : `遷移 → ${s.bases.find(b => b.id === c.to)?.name ?? ''}`,
        sub: c.held ? '沙塵暴中等待' : `${f0(c.done)} / ${f0(c.km)} km`, cls: c.held ? 'warn' : '',
      })) },
    ].filter(gr => gr.rows.length)
  }

  /**
   * The unit picker: a column of icon buttons over the map, like the camera
   * buttons, one per unit and grouped by kind. Name and status are in the
   * tooltip; a small number tells apart several units of one kind.
   */
  private renderUnits(): void {
    const groups = this.unitRows()
    const cur = this.focusKey()
    this.set(this.unitsEl, groups.map(gr => `<div class="ugroup">${gr.rows.map((r, i) => `<button class="${r.key === cur ? 'active' : ''} ${r.cls ?? ''}" data-action="focusunit" data-arg="${r.key}" data-tip="${esc(r.name)}|${gr.title} · ${esc(r.sub)}" aria-label="${esc(r.name)}">${icon(r.ic)}${gr.rows.length > 1 ? `<i>${i + 1}</i>` : ''}</button>`).join('')}</div>`).join(''))
    this.unitsEl.hidden = !groups.length
  }

  private renderLog(): void {
    const log = this.game.state.log
    const lastEntry = log[log.length - 1] ?? null
    // The log is capped (old entries drop off the front), so watch the newest entry, not the length.
    if (lastEntry === this.lastLogEntry && this.lastLogLen !== -1) return
    const first = this.lastLogLen === -1 && this.lastLogEntry === null && !this.logSeenInit
    this.lastLogEntry = lastEntry
    this.lastLogLen = log.length
    const now = performance.now()
    for (let i = log.length - 1; i >= 0 && !this.logSeen.has(log[i]); i--) this.logSeen.set(log[i], first ? 0 : now)
    this.logSeenInit = true
    const solS = this.game.solSeconds
    this.logEl.innerHTML = log.slice(-120).map(e => `<div class="${e.level === 'info' ? '' : e.level}"><span class="t">Sol ${Math.floor(e.t / solS)}</span>${esc(e.text)}</div>`).join('')
    this.logEl.scrollTop = this.logEl.scrollHeight
  }

  /** Desktop, log closed: the newest notices float over the map for a few seconds, then fade. */
  private renderFeed(): void {
    if (this.logOpen || this.phone) { this.set(this.feedEl, ''); return }
    const log = this.game.state.log
    const now = performance.now()
    const solS = this.game.solSeconds
    const recent: { e: typeof log[number]; age: number }[] = []
    for (let i = log.length - 1; i >= 0 && recent.length < 4; i--) {
      const seen = this.logSeen.get(log[i]) ?? 0
      // Warnings stay a little longer than routine notices.
      const life = log[i].level === 'bad' || log[i].level === 'warn' ? FEED_LIFE_MS * 1.6 : FEED_LIFE_MS
      const age = (now - seen) / life
      if (!seen || age >= 1) break
      recent.unshift({ e: log[i], age })
    }
    this.set(this.feedEl, recent.map(({ e, age }) => `<div class="fe ${e.level === 'info' ? '' : e.level}${age > 0.8 ? ' old' : ''}"><span class="t">Sol ${Math.floor(e.t / solS)}</span>${esc(e.text)}</div>`).join(''))
  }

  /** Near the ground, the weather there in one line at the top of the map. */
  private renderWeather(): void {
    const at = this.view.groundTile
    const heat = !at && this.view.currentMapMode === 'temperature'
    this.wxEl.hidden = !at && !heat
    if (at) this.set(this.wxEl, weatherPill(this.game, at.col, at.row))
    else if (heat) this.set(this.wxEl, heatLegend(this.game, this.view.hourly))
  }

  /** The crisis countdown under the goal card. */
  private renderCrisis(): void {
    const now = performance.now()
    if (this.crisisAt >= 0 && now - this.crisisAt < 500) return
    this.crisisAt = now
    const html = meteorCard(this.game) + crisisCard(this.game)
    this.crisisEl.hidden = !html
    this.set(this.crisisEl, html)
  }

  /** The pinned goal card: the next milestone, how far along it is, and how many are done. */
  private renderGoal(): void {
    const g = this.game
    const done = saga(g.state).done
    const list = milestonesFor(g).filter(m => !optionalMilestone(g, m.id))
    const next = list.find(m => done[m.id] === undefined)
    const n = list.filter(m => done[m.id] !== undefined).length
    if (!next) { this.set(this.goalEl, ''); this.goalEl.hidden = true; return }
    this.goalEl.hidden = false
    const steps = goalSteps(g, next.id)
    this.set(this.goalEl, `
      <div class="gh" data-action="goaltoggle" role="button" aria-expanded="${this.goalOpen}" data-tip="${this.goalOpen ? '收起' : '展開'}|主線目標卡；完整的里程碑在「方舟」的「主線」分頁">
        ${icon('flag')}<span class="gl"><small>下一個里程碑 · ${n}/${list.length}</small><b>${esc(next.name)}</b></span><i>${this.goalOpen ? '▴' : '▾'}</i></div>
      ${this.goalOpen ? `<div class="gb"><p>${esc(next.goal)}</p>
        ${steps.length ? `<ul>${steps.map(st => `<li class="${st.done ? 'done' : ''}"><span>${st.done ? '✓' : '○'}</span>${esc(st.label)}${st.prog ? `<em>${esc(st.prog)}</em>` : ''}</li>`).join('')}</ul>` : ''}
        <button class="link" data-action="lefttab" data-arg="saga">查看全部里程碑</button></div>` : ''}`)
  }

  private renderMissions(): void {
    const g = this.game
    const s = g.state
    const kinds = { probe: '探測器', recon: '偵查隊', outpost: '建站', transport: '運輸', rescue: '救援', airlift: '空運' }
    const phases = { scheduled: '等待過頂', descent: '下降中', surface: '地面作業', hop: '跳躍飛行', ascent: '返航中', drive: '前往途中', return: '開回哨站' }
    const convoys = (s.convoys ?? []).map(c => {
      const left = Math.max(0, c.km - c.done) / c.speedKm
      const what = c.kind === 'pioneer' ? `拓荒隊 → ${esc(c.name ?? '')}` : `遷移 → ${esc(s.bases.find(b => b.id === c.to)?.name ?? '')}`
      return `<div class="mission"><span><a class="unitlink" data-action="focusunit" data-arg="c:${c.id}" title="鏡頭跟隨">${icon('person')} ${what}</a> · ${c.adults} 人</span><span class="muted">${c.held ? '<span class="warn">沙塵暴中等待</span>' : `約 ${f1(left)} sol`}</span></div>`
    }).join('')
    const stranded = (s.stranded ?? []).map(st => {
      const n = st.crew + st.colonists
      const left = (st.until - s.t) / g.solSeconds
      const coming = s.missions.some(m => m.rescueId === st.id)
      return `<div class="mission sos"><span>${icon('risk')} 受困 ${n ? `${n} 人` : ''}${st.robots ? ` ${st.robots} 機器人` : ''} · ${g.tileName(st.col, st.row)}</span>
        <span>${n ? `<span class="${left < 3 ? 'bad' : 'warn'}">剩 ${f1(Math.max(0, left))} sol</span>` : ''}
        ${coming ? '<span class="muted">救援中</span>' : `<button data-action="rescuedlg" data-arg="${st.id}">救援</button>`}</span></div>`
    }).join('')
    const places = allWorks(g)
    const nMis = s.missions.length + (s.convoys?.length ?? 0) + (s.stranded?.length ?? 0), nWork = runningCount(places)
    const none = !nMis && !places.length
    const box = this.missionsEl.parentElement!
    box.classList.toggle('none', none)
    box.classList.toggle('folded', !this.listOpen)
    this.set(box.querySelector<HTMLElement>('.panel-head')!, `<h2>進行中的任務</h2><span class="muted">${[nMis ? `任務 ${nMis}` : '', nWork ? `建造 ${nWork}` : ''].filter(Boolean).join(' · ')}</span><i>${this.listOpen ? '▴' : '▾'}</i>`)
    if (none) {
      this.set(this.missionsEl, '<div class="hint mt-1">沒有進行中的任務或建造。</div>')
      return
    }
    this.set(this.missionsEl, stranded + convoys + s.missions.map(m => {
      const left = Math.max(0, m.phaseEnd - s.t)
      const lt = left > 2 * 3600 ? `${f1(left / g.solSeconds)} sol` : `${f0(left / 60)} 分`
      const held = m.stormHold ? `<span class="warn">${holdName(m)}中等待</span>` : waitsFor(g, m) ? '等前哨完工' : `${phases[m.phase]} · ${lt}`
      const recall = canRecall(m) ? ` <button data-action="recall" data-arg="${m.id}" title="提前撤退回${m.road ? '哨站' : '方舟'}">撤退</button>` : ''
      const prog = m.kind === 'recon' && m.phase === 'surface' ? ` · 已調查 ${m.surveyedN ?? 0} 個區域${m.injured ? ` · ${m.injured} 傷` : ''}${m.robotsDown ? ` · ${m.robotsDown} 台故障` : ''}` : ''
      const name = `${kinds[m.kind]} · ${g.tileName(m.col, m.row)}`
      return `<div class="mission"><span>${m.phase === 'scheduled' ? name : `<a class="unitlink" data-action="focusunit" data-arg="m:${m.id}" title="鏡頭跟隨">${name}</a>`}${prog}</span><span class="muted">${held}${recall}</span></div>`
    }).join('') + worksList(places, this.queueOpen, this.workArm))
  }

  /** Fold or unfold the mission list on the desktop map. */
  private openList(on: boolean): void {
    this.listOpen = on
    try { localStorage.setItem('op-list-open', on ? '1' : '0') } catch { /* storage off */ }
    this.renderMissions()
  }
}

/** How long the team will be building, for the outpost dialogs. */
function setupEst(g: Game, site: { col: number; row: number }, adults: number, robots: number): string {
  const sols = setupSols(g, site, adults, robots)
  return `<br>${Number.isFinite(sols) ? `<span class="${sols > 12 ? 'warn' : ''}">到達後施工約 ${f1(sols)} sol</span>` : '<span class="bad">沒有人手施工</span>'}`
}

/** Checkable steps toward a milestone, where the game can count them. */
function goalSteps(g: Game, id: string): { label: string; done: boolean; prog?: string }[] {
  const s = g.state
  const bases = s.bases
  switch (id) {
    case 'outpost': {
      const scan = g.scannedFraction()
      return [
        { label: '從軌道掃描地表', done: scan >= 0.25, prog: `${Math.round(scan * 100)}% / 25%` },
        { label: '投放探測器或派偵查隊確認地面', done: bases.length > 0 || s.surveyed.some(v => v > 0) },
        { label: '派登陸艇送下前哨套件', done: bases.length > 0 },
        { label: '搭好核心艙與太陽能陣列', done: bases.some(b => !b.setup), prog: bases[0]?.setup ? pct(setupProgress(g, bases[0])) : undefined },
      ]
    }
    case 'selfOutpost': {
      const best = Math.max(0, ...bases.map(b => b.okSols ?? 0))
      return [{ label: '一座哨站連續自給', done: best >= 30, prog: `${Math.floor(best)} / 30 sol` }]
    }
    case 'town': {
      const lv = Math.max(0, ...bases.map(b => levelOf(b)))
      return [{ label: '最高的哨站等級', done: lv >= 4, prog: `Lv${lv} / Lv4` }]
    }
    case 'standing': {
      const pop = g.groundPopulation()
      const ys = yearSols(g)
      return [
        { label: '地面人口', done: pop >= STANDING_POPULATION, prog: `${f0(pop)} / ${STANDING_POPULATION}` },
        { label: '連續不靠方舟維生', done: s.selfSufficientSols >= ys, prog: `${f0(s.selfSufficientSols)} / ${f0(ys)} sol` },
      ]
    }
    default: return []
  }
}

function gradeClass(a: SiteAssessment): string {
  return a.blockers.length ? 'bad' : a.grade === 'A' || a.grade === 'B' ? 'good' : a.grade === 'C' ? '' : 'warn'
}

const FACTOR_ICON: Record<string, string> = { 水源: 'ice', 日照: 'sun', 金屬礦: 'metal', 平坦度: 'slope', 溫度: 'temp', 土壤毒性: 'toxic', 冰殼: 'depth', 碳: 'polymers', 河流: 'power', 海岸: 'fuel', 有機物: 'polymers', 冰岩: 'ice', 海面溫度: 'temp', 水深: 'depth', 海流: 'power', 熱泉礦: 'metal', 海浪: 'water', 漩渦: 'risk' }

function toForm(p: TransportPayload): Record<string, number> {
  const f: Record<string, number> = {}
  if (p.colonists) f.colonists = p.colonists
  if (p.crew) f.crew = p.crew
  if (p.robots) f.robots = p.robots
  if (p.embryos) f.embryos = p.embryos
  for (const k of STOCK_KEYS) if (p.stock[k]) f[k] = p.stock[k]!
  for (const k in p.items) if (p.items[k]) f[k] = p.items[k]
  return f
}

/** Enough power? Where nights last for weeks: life support through the night, and everything by day. */
function enoughPower(b: BaseState): boolean {
  const r = b.rates
  return r.night ? nightOk(b) && (!r.night.up || r.powerGen + 0.5 >= (r.lifePower ?? 0)) : r.powerGen >= r.powerUse
}

/** Where the outpost stands in its day or night, and whether it has the power to reach the next sunrise. */
const compass = (deg: number) => ['北', '東北', '東', '東南', '南', '西南', '西', '西北'][Math.round(deg / 45) % 8]

/** What a deck place is, wherever the number shows. */
const DECK_TIP = '海上沒有地，設施要站在甲板上，每座佔幾個位置。位置用完就不能再蓋，要先加蓋甲板模組。用超過四分之三，暴風來時更容易故障'

/** Ocean worlds: deck places in use, with the rule spelled out (a phone has no hover). */
function deckMeter(g: Game, b: BaseState): string {
  if (!g.terrain.ocean) return ''
  const k = deckOf(g, b), left = k.slots - k.used, more = g.buildingDef('deck').deckSlots ?? 0
  return `<div class="deckm"><div class="title"><b>甲板位置</b><span class="num ${left < 1 ? 'warn' : ''}">用了 ${k.used} / ${k.slots}，${left > 0 ? `還有 ${left} 個空位` : '滿了'}${k.coming ? `（施工中，再多 ${k.coming} 個）` : ''}</span></div>
    <div class="bar"><i style="width:${Math.min(100, k.used / Math.max(1, k.slots) * 100)}%"></i></div>
    <div class="hint">海上沒有地，設施要站在甲板上。${left < 1 ? '位置用完了，要先' : '位置用完就不能再蓋。'}加蓋「${g.buildingDef('deck').name}」${left < 1 ? '才能再蓋別的' : ''}，每座多 ${more} 個位置。</div></div>`
}

/** Ocean worlds: how the outpost keeps its place, where it would drift, how far a relocation has come, deck space. */
function seaCard(g: Game, b: BaseState): string {
  if (!g.terrain.ocean) return ''
  const t = g.tile(b.col, b.row), p = seaPos(b), c = currentAt(g, p.lat, p.lon), r = b.rates.sea
  const deck = deckOf(g, b), m = b.sea?.move, fixed = moored(g, b)
  const next = fixed || m ? undefined : driftPath(g, b)[0]
  const state = m ? `搬遷中${m.held ? '（避風浪）' : ''}` : b.sea?.adrift ? '漂流中' : fixed ? '已下錨' : '推進器定位'
  const left = m ? Math.max(0, m.km - m.done) : 0
  const only = !!b.shelter && !!b.shelterWarned && forecastsWaves(g)
  const hs = seaHs(g, b.col, b.row), big = bigWave(hs), win = waveWindow(g), safe = sheltering(g, b)
  return `<h3>海況 <span class="muted">${state}</span></h3>
    ${m ? `<div class="card"><div class="title"><b>前往 ${g.tileName(m.col, m.row)}</b><button data-action="seastop">就地停下</button></div>
      <div class="bar"><i style="width:${(m.done / Math.max(1, m.km)) * 100}%"></i></div><div class="meta num">還有 ${f0(left)} km</div></div>` : ''}
    ${b.sea?.adrift ? `<div class="card warnlist"><div>${icon('risk')}推進器電力不足，已經漂了 ${f0(b.sea.adrift.km)} km。${next ? `照這樣約 ${next.sol} sol 後漂進 ${g.tileName(next.col, next.row)}。` : ''}補足電力就會停住。</div></div>` : ''}
    ${grid([
      st('depth', '最淺水深', `${f1(t.shallowKm ?? 0)} km`, { cls: fixed ? 'good' : '', tip: fixed ? '錨抓住了海底，停電也不會漂走，但不能搬遷' : '太深，錨抓不到底' }),
      st('power', '海流', `${f2(c.ms)} m/s`, { sub: `往${compass(c.deg)}`, cls: c.eddy || c.storm ? 'warn' : '', tip: c.eddy ? '大渦旋正經過，水流比平常快' : c.storm ? '風暴推著水和平台走' : '平常的海流' }),
      st('water', '平均大浪', `${f1(hs)} m`, { cls: hs > 5 ? 'warn' : '', tip: '較高的那三分之一海浪的平均高度，也就是一般說的浪高。隨風和風暴變化' }),
      st('risk', '最大單一浪', `約 ${f0(big.m)} m`, { sub: big.over > 0 ? `高過甲板底 ${f1(big.over)} m` : `甲板底離浪頭 ${f1(-big.over)} m`, cls: big.over > 0 ? 'bad' : big.over > -4 ? 'warn' : '', tip: `幾千道浪裡最高的一道，大約是平均大浪的兩倍。浪頭只有六成高出靜止的水面，甲板底離水 ${AIR_GAP_M} m，所以超過 30 m 的浪才會打上甲板` }),
      st('target', '定位用電', fixed ? '不用電' : `${f0(r?.want ?? 0)} kW`, { sub: fixed ? undefined : r && r.got < r.want * 0.98 ? `只供到 ${f0(r.got)} kW` : '供電足夠', cls: r && r.got < r.want * 0.98 ? 'bad' : '', tip: fixed ? '已經下錨，不需要推進器' : '推進器頂住海流要用的電。電力先供維生，再供定位，最後給工廠。不夠時電池能撐約 10 小時，之後哨站會漂走' }),
      st('house', '甲板位置', `${deck.used} / ${deck.slots}`, { sub: deck.coming ? `施工中 ${deck.coming} 個` : deck.used >= deck.slots ? '滿了' : `空位 ${deck.slots - deck.used} 個`, cls: deck.used >= deck.slots ? 'warn' : '', tip: DECK_TIP }),
    ])}
    ${win ? `<div class="card warnlist"><div>${icon('risk')}<span>${g.loc(AGI_NAME)}預警：${windowWords(g, win)}可能出現極端巨浪。</span></div></div>` : ''}
    <div class="autorow ${b.shelter ? 'on' : ''}" data-tip="停工避難|風暴或巨浪季一到，除了維生和發電，其他設施自動停工，所有人退到水密門後。巨浪打上甲板時，死亡機會降到十分之一，也沒有戶外意外。代價是那段時間停止生產和建造。"><span>${icon('shield')}<span class="one">風浪來時停工避難：<b>${b.shelter ? (safe ? '避難中' : '開') : '關'}</b></span></span><button data-action="crshelter" data-arg="${b.id}">${b.shelter ? '照常工作' : '開啟'}</button></div>
    ${b.shelter && forecastsWaves(g) ? `<div class="autorow ${only ? 'on' : ''}" data-tip="巨浪季的避難時間|整季避難最安全，但整季停止生產。只在預警期間避難，其餘時間照常工作，仍有戶外意外的風險。"><span>${icon('clock')}<span class="one">巨浪季：<b>${only ? '只在預警期間避難' : '整季避難'}</b></span></span><button data-action="crwindow" data-arg="${b.id}">${only ? '改為整季' : '改為只在預警期間'}</button></div>` : ''}
    <div class="hint">設施要站在甲板上，甲板位置用完就不能再蓋，加蓋甲板模組可以增加。</div>
    ${fixed || m || b.sea?.adrift ? '' : `<div class="hint">想搬遷，就在地圖上點選目的地，再按「搬遷」。${next ? `如果停電，約 ${next.sol} sol 後會漂進 ${g.tileName(next.col, next.row)}。` : ''}</div>`}`
}

function nightCard(g: Game, b: BaseState): string {
  const n = b.rates.night
  if (!n || !unlocked(g, 'night')) return ''
  const need = b.rates.lifePower ?? 0, have = Math.min(n.gen, n.ready), ok = nightOk(b)
  const span = n.up ? n.daySols : n.nightSols
  const gone = Math.max(0, Math.min(1, 1 - n.left / Math.max(0.1, span)))
  const charge = b.charge ?? 0
  return `<h3>晝夜</h3><div class="card daynight ${n.up ? '' : 'dark'}">
      <div class="dn" data-tip="晝夜|這裡一圈有 ${f1(n.daySols)} sol 白天、${f1(n.nightSols)} sol 黑夜">${icon(n.up ? 'sun' : 'clock')}<b>${n.up ? '白天' : '黑夜'}</b>
        <div class="bar"><i style="width:${(gone * 100).toFixed(0)}%"></i></div><span>${n.up ? '日落' : '日出'}還有 <b class="num">${f1(n.left)}</b> sol</span></div>
      ${grid([
        st('power', '夜裡的電 / 維生用電', `${f0(have)} / ${f0(need)} kW`, { cls: ok ? 'good' : 'bad', wide: true, tip: '反應爐和前哨電源的出力，加上儲電平均分到整夜。夜裡優先供應維生，剩下的才給工廠' }),
        ...(n.cap > 0 ? [st('kit', '儲電', `${f1(charge)} / ${f1(n.cap)} MWh`, { cls: n.up || charge > 0.1 * n.cap ? '' : 'warn', wide: true, sub: Math.abs(n.flow) < 0.5 ? undefined : n.flow > 0 ? `充電 ${f0(n.flow)} kW` : `放電 ${f0(-n.flow)} kW`, tip: '再生燃料電池存的電。白天用多餘的電充，夜裡放電' })] : []),
      ])}
      <div class="hint">下面的庫存增減是一整圈晝夜的平均：白天多一些，夜裡少一些。</div></div>`
}

function buildingEffects(d: import('../data/types').BuildingDef): string {
  return [
    d.power ? `${d.power > 0 ? '發電' : '耗電'} ${Math.abs(d.power)} kW` : '',
    d.solarPeakKw ? `太陽能峰值 ${d.solarPeakKw} kW` : '',
    d.storage ? `儲電 ${d.storage.mwh} MWh，最多放電 ${d.storage.kw} kW` : '',
    d.housing ? `居住 ${d.housing} 人` : '',
    d.shielding ? `屏蔽 ${d.shielding} 人` : '',
    d.staff ? `需要人手 ${d.staff}` : '',
    d.makesGoods ? `產出 生活物資 ${d.makesGoods} /sol` : '',
    d.produces ? '產出 ' + Object.entries(d.produces).map(([k, v]) => `${STOCK_NAMES[k as keyof Stock]} ${v}`).join('、') + ' /sol' : '',
    d.consumes ? '消耗 ' + Object.entries(d.consumes).map(([k, v]) => `${STOCK_NAMES[k as keyof Stock]} ${v}`).join('、') + ' /sol' : '',
  ].filter(Boolean).join(' · ')
}

function chip(p: Person, badge = ''): string {
  return `<span class="chip ${p.kind}${badge ? ' lead' : ''}" data-tip="${esc(p.name)}|${esc(p.role)}${badge ? ' · ' + badge : ''}">${face(p) || icon(p.kind === 'robot' ? 'robot' : 'person')}${esc(p.name)}${badge ? `<i>${badge}</i>` : ''}</span>`
}

/** Compact roster: everyone as a chip, capped so a big base doesn't flood the panel. */
function rosterChips(humans: Person[], robots: Person[], leadId?: number): string {
  const cap = 24
  const all = [...humans.filter(p => p.id === leadId), ...humans.filter(p => p.id !== leadId), ...robots]
  if (!all.length) return '<div class="hint">—</div>'
  const more = all.length - cap
  return `<div class="chips">${all.slice(0, cap).map(p => chip(p, p.id === leadId ? '管理者' : '')).join('')}${more > 0 ? `<span class="chip more">＋${more}</span>` : ''}</div>`
}

function eventArt(defId: string | undefined): string {
  const art = (defId && eventDef(defId)?.art) || 'request'
  return art === 'crowd' ? 'people' : art
}

function resLine(v: { ice?: number; metal?: number; shallowKm?: number; vent?: number; surveyed: boolean }): string {
  if (v.shallowKm !== undefined) return `最淺 ${f1(v.shallowKm)} km · 熱泉礦 ${pct(v.vent ?? 0)}${v.surveyed ? '' : '（軌道推估）'}`
  if (v.ice === undefined && v.metal === undefined) return '還沒有掃描資料'
  return `含冰 ${v.ice === undefined ? '?' : pct(v.ice)} · 金屬 ${v.metal === undefined ? '?' : pct(v.metal)}${v.surveyed ? '' : '（軌道推估）'}`
}

function levelTip(b: BaseState): string {
  const l = levelDef(b)
  return `${l.name}：腹地 ${l.annexes} 區。在「發展」分頁查看升級條件。`
}

/** A full-screen panel (menu, briefing, confirm, help...) is up: notices and dialogs wait for it. */
function overlayUp(): boolean {
  return !!document.querySelector('.modal-bg, .title-screen')
}

/** Ground work in a few words: the extra labour and metal it costs. */
function groundSub(p: SitePlan): string {
  const bits: string[] = []
  if (p.laborMul !== 1) bits.push(`工作量 ${p.laborMul > 1 ? '+' : '−'}${Math.round(Math.abs(p.laborMul - 1) * 100)}%`)
  if (p.metalMul !== 1) bits.push(`金屬 +${Math.round((p.metalMul - 1) * 100)}%`)
  return bits.join('、') || '不需額外工程'
}
