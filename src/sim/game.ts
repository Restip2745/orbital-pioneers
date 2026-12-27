import type { BuildingDef, MissionProfile, PlanetArchetype, TechTier, ResourceBag } from '../data/types'
import { SAVE_VERSION, migrateState } from '../save/migrate'
import { DEFAULT_PLANET, PLANETS, getPlanet, getTier, localize, tierForPlanet, MISSION_PROFILES } from '../data/registry'
import { headHome, stepRoadRecon } from './roadRecon'
import { stepRecon, reconDock, reconPreview, missionTraits, findAt, findMul } from './recon'
import { MODULE_MAP, fabLine, shipCaps, LINE_NAMES, type ShipCaps } from '../data/modules'
import { BULK_KEYS, blueprintOf, blueprintStats, type Blueprint } from './blueprint'
import { Terrain, TILE_COLS, TILE_ROWS, TILE_DEG, type Seabed, type TileTruth } from './terrain'
import { LocalTerrain, planSite, type SitePlan } from './localTerrain'
import { Rng, hashSeed } from './rng'
import { baseAdvice } from './advisor'
import { makePerson, type Person } from './roster'
import { maybeStartEvent, startMoveout, startReform, proposeBuilding, startFollowup, startOceanEvent, startFuelWarning, startNightWarning, HUDDLE } from './events'
import { stepMining } from './mining'
import { createYard, stepYard } from './shipyard'
import { stepLiftoff } from './liftoff'
import { WEAR_PER_SOL, crisisLifePower, crisisLoss, crisisOvercast, crisisPower, crisisSolar, crisisStorms, runsInShelter, sheltering, stepCrisis, wearMul } from './crisis'
import { AGI_NAME, agiLineName } from '../data/agi'
import { SITE_GAIN, nextRuns, stepNext } from './nextgen'
import { stepReserve } from './stormreserve'
import { localGain, researchRate, stepStudy, studied } from './research'
import { AVERAGE, clearsIn, climateAt, flightHold, panelsSoil, soiling, stepWeather, weatherAt } from './weather'
import { MOOR_KM, holdPower, oceanBlock, seaHold, seaLoadKw, seaWork, stepOcean, warmth } from './ocean'
import { KIT_DEFS, LANDER_LEAVE_H, SHELTER_NAME, leaveAt, setupLeft, stepSetup, waitsFor, type SetupShelter, type SetupState } from './setup'
import { policyFx } from './policy'
import { charge, stepBudget, takeOn } from './budget'
import { reformDue, stepRegimes } from './regime'
import { moveDue, stepMoving } from './moving'
import { meteorHold, stepMeteors } from './meteor'
import { adoptFeatures, stepUnlocks, unlocked } from './unlock'
import { OVERHAUL, doseFactor, fabFactor, reactorFactor, remember, saga, shiftTrust, stepSaga, trustLaborMul } from './saga'
import {
  ANNEX_SLOTS, addAnnexLabor, annexAt, annexName, annexSites, buildingSite, findAnnex, haulLoss, lockReason, stepAnnexes, stepLevels, stepWorkshops,
} from './hinterland'
import { DEG, angularDistance, dirFromLatLon, type Vec3 } from './geo'
import { TRACKING, balancePower, hasLongNight, nightOk, nightRoom, sunPhase, type Balance } from './longnight'
import { LAND_ELEV, OFFLINE_ROBOT_EFF, agiFraction, inContact, landingWindowBlock, nextPass, stepLinks } from './comms'
import {
  addRouteLabor, baseSpecialty, hopDv, specialtyFor, keepTarget, linkedBases, networkLaborMul, powerLinkKw, routeBetween, routeSites, specialtyMul, stepNetwork, tileKm,
} from './network'
import {
  argLat, circularSpeed, deltaV, hohmannDv, inertialToFixed, orbitPosition, orbitPositionAtU, period,
  planeChangeDv, propellantFor, scanQuality, subSatellitePoint, swathHalfWidth,
} from './orbit'
import {
  STOCK_KEYS, emptyStock, type BaseState, type BuildingState, type GameState, type Mission,
  type MissionKind, type Stock, type TransportPayload, type LogEntry, type RequestKind, type SupplyRequest,
  type Stranded, type Storm, type StormObs,
} from './state'

export interface Result {
  ok: boolean
  msg: string
}

const ok = (msg = ''): Result => ({ ok: true, msg })
const fail = (msg: string): Result => ({ ok: false, msg })

/** Per-person life support needs per sol, tonnes; power kW. */
/** What a new outpost lands with, t. */
export const OUTPOST_STORES = { water: 2, food: 1, oxygen: 1, metals: 2, polymers: 1, parts: 1 }
export const PERSON = { food: 0.0006, oxygen: 0.00084, water: 0.0005, powerKw: 2 }
/** Repairing without spare parts: metal used up, and sols it takes on average for each facility. */
const HAND_REPAIR = { metals: 1.5, sols: 4 }
/** Robot upkeep. */
export const ROBOT = { parts: 0.0003, powerKw: 0.5, labor: 0.6 }
const HUMAN_LABOR = 1
const REVIVAL_SUCCESS = 0.97
const GESTATION_DAYS = 270
const ADULT_YEARS = 18
/** Natural births per adult per Earth year at a settled outpost (a young colony, ~25 per 1,000). */
export const BIRTHS_PER_ADULT_YEAR = 0.025
/** A family waits for this much calm (sols of air, water, food and power in balance) before having children. */
const BIRTH_SETTLED_SOLS = 60
const WIN_POPULATION = 500
/** Self-sufficient: every outpost's food, water and oxygen would last this long even if falling. */
export const SELF_RESERVE_SOLS = 60
const PASSENGER_MASS_T = 0.1

/** Research unlocks: threshold → id, name, effect text. */
export const RESEARCH = [
  { at: 10, id: 'stormWarning', name: '沙塵暴預警', effect: '沙塵暴警報由 1 sol 前提早到 2 sol 前；有氣象衛星時由 3 sol 前提早到 5 sol 前。哨站也會收到警報' },
  { at: 25, id: 'perchlorate', name: '過氯酸鹽處理', effect: '土壤毒性對溫室、化工廠和居民健康的影響 −80%' },
  { at: 35, id: 'dustShield', name: '電動除塵面板', effect: '太陽能板積塵速度 −80%。沙塵暴遮住的陽光無法補回' },
  { at: 45, id: 'waveForecast', name: '巨浪預報', effect: '巨浪季中，守夜會提前約 2 sol 指出哪段期間可能出現極端巨浪，但算不出準確時刻，浪也不會因此變小' },
  { at: 50, id: 'sintering', name: '風化層燒結', effect: '居住艙、覆土屏蔽、登陸墊和重型發射場的金屬成本 −40%' },
  { at: 100, id: 'agronomy', name: '在地農藝學', effect: '溫室產量 +40%' },
] as const
/** The same research where there is no air to blow up a storm: what there is to be warned of is the star. */
const NO_STORMS: Record<string, string> = {
  stormWarning: '太陽粒子事件來臨前，哨站人員會先進屏蔽，事件期間多受的劑量 −60%',
  dustShield: '太陽能板積塵速度 −80%',
}
/** Built largely from sintered ground; machinery still needs its metal. */
const SINTERED = ['habitat', 'berm', 'pad', 'launchpad']

export interface TileView {
  col: number
  row: number
  lat: number
  lon: number
  scan: number
  surveyed: boolean
  /** Values the player may see. Undefined = not known. Error = ± range. */
  elevationKm?: number
  ice?: number
  metal?: number
  temperatureK?: number
  radiation?: number
  slopeDeg?: number
  error: number
  iceDepthM?: number
  toxicity?: number
  bearing?: number
  polarCap?: boolean
  /** Ice-shell worlds: shell thickness (radar sounding from orbit, exact once surveyed), km. */
  shellKm?: number
  /** Ice-shell worlds: carbon in salt stains (spectra from orbit). Methane-sea worlds: organics. */
  carbon?: number
  /** Methane-sea worlds: open sea (radar sees the liquid from orbit, so this is always known once scanned). */
  liquid?: boolean
  /** Methane-sea worlds: share of the region under liquid, 0–1. */
  sea?: number
  /** Moon-like worlds: share of the time its high ground is sunlit (geometry: known once scanned). */
  lit?: number
  /** Moon-like worlds: cold traps, and dark basalt plain, 0–1. */
  trap?: number
  mare?: number
  /** Methane-sea worlds: land on the coast. */
  shore?: boolean
  /** Methane-sea worlds: river runoff 0–1. */
  flow?: number
  /** Methane-sea worlds: dune field 0–1 (radar shows the stripes from orbit). */
  dunes?: number
  /** Tidally locked worlds: sine of the star's elevation (geometry: known exactly once scanned). */
  sun?: number
  /** Tidally locked worlds: steady terminator wind 0–1. */
  wind?: number
  /** Tidally locked worlds: in the twilight band where people can live. */
  habitable?: boolean
  /** Ocean worlds: mean depth and shallowest point, km (sonar and gravity from orbit; exact once surveyed). */
  depthKm?: number
  shallowKm?: number
  bed?: Seabed
  /** Ocean worlds: likelihood (orbit) or richness (surveyed) of hot vents 0–1. */
  vent?: number
  /** Ocean worlds: warmth for thermal plants 0–1, surface current (m/s, heading), ordinary waves, m. */
  heat?: number
  curMs?: number
  curDeg?: number
  waveM?: number
  whirl?: boolean
}

export interface LanderEstimate {
  descentProp: number
  ascentProp: number
  total: number
  groundRefuel: boolean
  risk: number
}

/**
 * The whole simulation. Pure TypeScript, no rendering. The renderer and UI
 * read `state` and call the command methods; nothing else mutates it.
 */
const BASE_NAMES = ['新曙光', '遠望', '赤岩', '寒泉', '晨星', '鐵砧', '拓荒者', '霜谷', '長堤', '灰原', '北辰', '希望', '方舟灣', '風蝕台', '燈塔', '綠洲']

export class Game {
  readonly planet: PlanetArchetype
  readonly tier: TechTier
  readonly terrain: Terrain
  readonly profile: MissionProfile
  state: GameState
  readonly rng: Rng
  private buildingMap = new Map<string, BuildingDef>()
  /** Listeners for visual events (landing, base founded, ...). */
  onEvent: (kind: string, data: unknown) => void = () => {}
  /** Set when something needs the player's decision; advance() stops early so the UI can pause. */
  interrupted = false
  /** Start of the simulation step in progress (contact is judged over the whole step). */
  stepStart?: number
  /** Stop advance() as soon as something needs a decision (the UI turns this on; tests leave it off). */
  stopOnDecisions = false
  /** Rates are being worked out as if the coming crisis were here (see crisis.ts). */
  crisisPreview = false
  /** Set while working out how things would look under a storm (sim/stormreserve.ts). */
  stormPreview = false

  constructor(opts: { seed: string; missionId: string; arrivalIncDeg: number; blueprint?: Blueprint; planetId?: string } | { load: GameState }) {
    if ('load' in opts) {
      // Old saves are upgraded here, so every load path gets the same fixes.
      this.state = migrateState(opts.load)
    } else {
      const profile = MISSION_PROFILES.find(m => m.id === opts.missionId) ?? MISSION_PROFILES[0]
      this.state = Game.initialState(opts.seed, profile, opts.arrivalIncDeg, opts.blueprint, opts.planetId)
    }
    const s = this.state
    const sized = sizedPlanet(getPlanet(s.planetId), s.planetScale ?? 1)
    this.planet = s.planetName ? { ...sized, name: s.planetName } : sized
    this.tier = tierForPlanet(getTier(s.tierId), this.planet)
    this.profile = MISSION_PROFILES.find(m => m.id === s.missionId) ?? MISSION_PROFILES[0]
    this.terrain = new Terrain(this.planet, s.seed)
    this.rng = new Rng(s.rng)
    for (const b of this.tier.buildings) this.buildingMap.set(b.id, b)
    adoptFeatures(this)
  }

  /** Planet size factor for a seed (0.8–1.2). */
  static planetScaleFor(seed: string): number {
    return Math.round((0.8 + 0.4 * new Rng(hashSeed(seed + ':size')).next()) * 100) / 100
  }

  /** The planet a seed will produce, for previews before a game starts. */
  static previewPlanet(seed: string, planetId = DEFAULT_PLANET): PlanetArchetype {
    return sizedPlanet(getPlanet(planetId), Game.planetScaleFor(seed))
  }

  static initialState(seed: string, profile: MissionProfile, arrivalIncDeg: number, blueprint?: Blueprint, planetId = DEFAULT_PLANET): GameState {
    const planet = PLANETS[planetId] ? planetId : DEFAULT_PLANET
    const bp = blueprint ?? blueprintOf(profile)
    const stats = blueprintStats(bp, getTier(profile.tier))
    const tier = getTier(profile.tier)
    const tiles = TILE_COLS * TILE_ROWS
    // The planet's size comes from the seed too: radius ±20 %, gravity in step (same density).
    const planetScale = Game.planetScaleFor(seed)
    const p = sizedPlanet(getPlanet(planet), planetScale)
    const rng = new Rng(hashSeed(seed) ^ 0xabcdef)
    const s: GameState = {
      version: SAVE_VERSION,
      seed,
      planetId: planet,
      planetScale,
      tierId: profile.tier,
      missionId: profile.id,
      t: 0,
      rng: rng.state,
      // Above the drag line: a hazy world's air reaches far up.
      orbit: { altKm: Math.max(450, p.minOrbitKm + 300), inc: arrivalIncDeg * DEG, raan: rng.range(0, Math.PI * 2), u0: 0 },
      pendingPlane: null,
      ship: {
        hydrogen: bp.stock.hydrogen,
        stock: {
          metals: bp.stock.metals, polymers: bp.stock.polymers, parts: bp.stock.parts,
          water: bp.stock.water, food: bp.stock.food, oxygen: bp.stock.oxygen,
          // Tanks built for methalox hold less of a lighter propellant (liquid hydrogen on a gravity-well world).
          methalox: bp.stock.methalox * (p.landerFuelMul ?? 1),
        },
        reactorYears: stats.reactorYears,
        crew: bp.crew,
        crewDose: 0,
        stasis: bp.stasis,
        embryos: bp.embryos,
        robots: bp.robots,
        probes: bp.probes,
        outpostKits: bp.outpostKits,
        items: { ...bp.items },
        landers: stats.landers,
        fabQueue: [],
        // Satellites stowed in the hangar deploy on arrival.
        facilities: [...new Set(bp.sats ?? [])],
        modules: [...bp.modules],
        powerGen: 0,
        powerUse: 0,
      },
      scan: new Array(tiles).fill(0),
      surveyed: new Array(tiles).fill(0),
      bases: [],
      missions: [],
      storms: [],
      climate: { temperatureK: p.temperatureK, pressureKPa: p.pressureKPa, forcingK: 0 },
      research: 0,
      unlocked: [],
      log: [],
      selfSufficientSols: 0,
      outcome: null,
      outcomeText: '',
      nextId: 1,
    }
    s.log.push({ t: 0, level: 'info', text: `${p.name}：半徑 ${p.radiusKm.toLocaleString()} km、表面重力 ${(p.gravity / 9.81).toFixed(2)} g。` })
    s.log.push({ t: 0, level: 'info', text: `${tier.ship.name}已進入 ${p.name} 的 ${s.orbit.altKm} km 停泊軌道，傾角 ${arrivalIncDeg}°。開始軌道測繪。` })
    if (bp.sats?.length) s.log.push({ t: 0, level: 'good', text: `機庫裡的${bp.sats.map(id => tier.orbital.find(o => o.id === id)?.name ?? id).join('、')}已釋放部署。` })
    return s
  }

  // ── Time ────────────────────────────────────────────────────────────────

  get solSeconds(): number {
    return this.planet.dayHours * 3600
  }

  get sol(): number {
    return this.state.t / this.solSeconds
  }

  /** Advance the simulation by `seconds` of game time. */
  advance(seconds: number): void {
    if (this.state.outcome) return
    // Economy step: at most 1 hour of game time, at most 400 steps per call.
    const steps = Math.min(400, Math.max(1, Math.ceil(seconds / 3600)))
    const dt = seconds / steps
    for (let i = 0; i < steps; i++) {
      const t0 = this.state.t
      this.stepStart = t0
      this.state.t += dt
      this.stepOrbit(t0, this.state.t)
      this.stepMissions()
      this.stepEconomy(dt / this.solSeconds)
      this.stepGovernors()
      this.stepStranded()
      this.reconcileRoster()
      if (this.state.outcome || (this.stopOnDecisions && this.interrupted)) break
    }
    this.state.rng = this.rng.state
  }

  /**
   * The commander settles the capture orbit's inclination on arrival (the opening story asks for it
   * after the world is made). `toward` picks the plane and the ark's place on it so that it comes in
   * over that direction, as near as the inclination allows. Only before the clock has started.
   */
  setArrivalInclination(incDeg: number, toward?: Vec3): void {
    const s = this.state
    if (s.t > 0) return
    const inc = Math.max(0, Math.min(90, incDeg))
    s.orbit.inc = inc * DEG
    if (toward) {
      const o = { ...s.orbit }
      let best = -Infinity
      for (let node = 0; node < 360; node += 3) for (let u = 0; u < 360; u += 3) {
        o.raan = node * DEG
        const q = orbitPositionAtU(this.planet, o, u * DEG)
        const d = q[0] * toward[0] + q[1] * toward[1] + q[2] * toward[2]
        if (d > best + 1e-9) { best = d; s.orbit.raan = o.raan; s.orbit.u0 = u * DEG }
      }
    }
    for (const e of s.log) e.text = e.text.replace(/停泊軌道，傾角 [\d.]+°/, `停泊軌道，傾角 ${inc}°`)
  }

  // ── Orbit & scanning ────────────────────────────────────────────────────

  get orbitPeriod(): number {
    return period(this.planet, this.state.orbit.altKm)
  }

  /** Ship wet mass, tonnes. */
  shipMass(): number {
    const sh = this.state.ship
    const cargo = this.tier.cargo
    const m = (id: string) => cargo.find(c => c.id === id)?.massT ?? 0
    let stock = 0
    for (const k of STOCK_KEYS) stock += sh.stock[k]
    return this.caps().massT + sh.hydrogen + stock +
      sh.stasis * m('stasis') + sh.embryos * m('embryo') + sh.robots * m('robot') +
      sh.outpostKits * this.tier.outpostKit.massT
  }

  /** What the ark's modules add up to. */
  caps(): ShipCaps {
    return this.planetCaps(shipCaps(this.state.ship.modules ?? []))
  }

  /** Module capacities as they work around this planet (lander tanks holding a lighter propellant). */
  planetCaps(c: ShipCaps): ShipCaps {
    const mul = this.planet.landerFuelMul
    return mul ? { ...c, methaloxT: c.methaloxT * mul } : c
  }

  /**
   * How much a person gets done under this planet's gravity (1 up to Earth's).
   * Above 1 g every step and every lift costs more: about −40% of a day's work per extra g.
   */
  humanLaborMul(): number {
    return Math.max(0.5, Math.min(1, 1.4 - 0.4 * this.planet.gravity / 9.81))
  }

  shipDeltaV(): number {
    return deltaV(this.shipMass(), this.state.ship.hydrogen, this.tier.ship.isp)
  }

  previewOrbit(altKm: number, incDeg: number): { dvAlt: number; dvInc: number; prop: number; ok: boolean; reason: string } {
    const o = this.state.orbit
    const inc = incDeg * DEG
    const dvAlt = hohmannDv(this.planet, o.altKm, altKm)
    // Plane change done at the slower (higher) orbit — cheaper.
    const vPlane = circularSpeed(this.planet, Math.max(altKm, o.altKm))
    const dvInc = planeChangeDv(vPlane, inc - o.inc)
    const prop = propellantFor(this.shipMass(), dvAlt + dvInc, this.tier.ship.isp)
    let reason = ''
    if (altKm < this.planet.minOrbitKm) reason = `低於 ${this.planet.minOrbitKm} km 會被大氣拖曳`
    else if (altKm > 3000) reason = '超出掃描器有效距離'
    else if (prop > this.state.ship.hydrogen) reason = '推進劑不足'
    else if (this.state.pendingPlane) reason = '已有待執行的傾角變更'
    return { dvAlt, dvInc, prop, ok: reason === '', reason }
  }

  setOrbit(altKm: number, incDeg: number): Result {
    if (this.state.ship.landed) return fail(this.orbitBlock())
    const pv = this.previewOrbit(altKm, incDeg)
    if (!pv.ok) return fail(pv.reason)
    const s = this.state
    const o = s.orbit
    const propAlt = propellantFor(this.shipMass(), pv.dvAlt, this.tier.ship.isp)
    if (Math.abs(altKm - o.altKm) > 0.5) {
      // Keep the ship where it is: re-phase u0 for the new mean motion.
      const u = argLat(this.planet, o, s.t)
      o.altKm = altKm
      o.u0 = u - (2 * Math.PI / period(this.planet, altKm)) * s.t
      s.ship.hydrogen -= propAlt
      this.log('info', `Hohmann 轉移完成，新軌道高度 ${altKm.toFixed(0)} km，Δv ${pv.dvAlt.toFixed(0)} m/s，耗用氫推進劑 ${propAlt.toFixed(1)} t。`,
        { to: 'ship', who: WHO.nav, say: `軌道轉移完成，我們現在在 ${altKm.toFixed(0)} km 高度。這次用掉 ${propAlt.toFixed(1)} t 液氫。` })
    }
    if (Math.abs(incDeg * DEG - o.inc) > 0.001) {
      s.pendingPlane = { inc: incDeg * DEG, prop: pv.prop - propAlt }
      this.log('info', `傾角變更已排程，將在下一次通過交點時點火（Δv ${pv.dvInc.toFixed(0)} m/s）。`,
        { to: 'ship', who: WHO.nav, say: `傾角變更排好了，下次通過交點時點火，需要 Δv ${pv.dvInc.toFixed(0)} m/s。` })
    }
    return ok()
  }

  private stepOrbit(t0: number, t1: number): void {
    const s = this.state
    const o = s.orbit
    // Plane change at the next node crossing (u ≡ 0 mod π).
    if (s.pendingPlane) {
      const u0 = argLat(this.planet, o, t0), u1 = argLat(this.planet, o, t1)
      if (Math.floor(u0 / Math.PI) !== Math.floor(u1 / Math.PI)) {
        const pp = s.pendingPlane
        if (pp.prop <= s.ship.hydrogen) {
          // Rotating the plane about the node line keeps the ship's position.
          o.inc = pp.inc
          s.ship.hydrogen -= pp.prop
          this.log('info', `在交點完成平面變更，新傾角 ${(o.inc / DEG).toFixed(1)}°。`, { to: 'ship', who: WHO.nav, say: `點火結束，平面變更完成，新傾角 ${(o.inc / DEG).toFixed(1)}°。` })
        } else {
          this.log('warn', '推進劑不足，取消平面變更。', { to: 'ship', who: WHO.nav, say: '液氫不夠，我取消了這次平面變更。' })
        }
        s.pendingPlane = null
      }
    }
    if (!s.ship.landed) this.scanBetween(t0, t1)
  }

  private scanBetween(t0: number, t1: number): void {
    const s = this.state
    const T = this.orbitPeriod
    const q = scanQuality(s.orbit.altKm)
    const half = swathHalfWidth(this.tier.ship.scanSwathDeg * this.caps().scanMul, s.orbit.altKm)
    const n = Math.min(600, Math.max(1, Math.ceil((t1 - t0) / (T / 120))))
    for (let i = 0; i < n; i++) {
      const t = t0 + ((i + 0.5) / n) * (t1 - t0)
      const { lat, lon } = subSatellitePoint(this.planet, s.orbit, t)
      this.markScan(lat, lon, half, q)
    }
  }

  private markScan(lat: number, lon: number, half: number, q: number): void {
    const s = this.state
    const r0 = Math.max(0, Math.floor((90 - (lat + half) / DEG) / TILE_DEG))
    const r1 = Math.min(TILE_ROWS - 1, Math.floor((90 - (lat - half) / DEG) / TILE_DEG))
    for (let row = r0; row <= r1; row++) {
      const clat = (90 - (row + 0.5) * TILE_DEG) * DEG
      const cosl = Math.max(0.05, Math.cos(clat))
      const spanCols = Math.min(TILE_COLS / 2, Math.ceil(half / cosl / (TILE_DEG * DEG)) + 1)
      const c0 = Math.floor(lon / (TILE_DEG * DEG))
      for (let dc = -spanCols; dc <= spanCols; dc++) {
        const col = ((c0 + dc) % TILE_COLS + TILE_COLS) % TILE_COLS
        const clon = (col + 0.5) * TILE_DEG * DEG
        if (angularDistance(lat, lon, clat, clon) > half + TILE_DEG * DEG * 0.5) continue
        const i = row * TILE_COLS + col
        if (s.scan[i] < q) s.scan[i] = q
      }
    }
  }

  scannedFraction(): number {
    let sum = 0
    for (const v of this.state.scan) if (v > 0) sum++
    return sum / this.state.scan.length
  }

  // ── Tiles ───────────────────────────────────────────────────────────────

  tile(col: number, row: number): TileTruth {
    return this.terrain.tiles[row * TILE_COLS + col]
  }

  /** What the player knows about a tile: estimates with error, or ground truth. */
  tileView(col: number, row: number): TileView {
    const i = row * TILE_COLS + col
    const s = this.state
    const tr = this.terrain.tiles[i]
    const { lat, lon } = Terrain.center(col, row)
    const scan = s.scan[i]
    const surveyed = s.surveyed[i] === 1
    const v: TileView = { col, row, lat, lon, scan, surveyed, error: 0 }
    if (surveyed) {
      Object.assign(v, {
        elevationKm: tr.elevationKm, ice: tr.ice, metal: tr.metal, slopeDeg: tr.slopeDeg,
        temperatureK: this.localTemperature(col, row), radiation: tr.radiation,
        iceDepthM: tr.iceDepthM, toxicity: tr.toxicity, bearing: tr.bearing, polarCap: tr.polarCap,
        shellKm: tr.shellKm, carbon: tr.carbon, liquid: tr.liquid, sea: tr.sea, shore: tr.shore, flow: tr.flow, dunes: tr.dunes,
        sun: tr.sun, wind: tr.wind, habitable: tr.habitable,
        lit: tr.lit, trap: tr.trap, mare: tr.mare,
        ...(tr.depthKm !== undefined ? { depthKm: tr.depthKm, shallowKm: tr.shallowKm, bed: tr.bed, vent: tr.vent, heat: tr.heat, curMs: tr.curMs, curDeg: tr.curDeg, waveM: tr.waveM, whirl: tr.whirl } : {}),
      })
      return v
    }
    if (scan <= 0) return v
    const err = 1 - scan
    const jitter = (k: number) => (fractHash(this.terrain.seed + i * 7919 + k * 104729) * 2 - 1) * err
    v.error = err
    v.elevationKm = tr.elevationKm + jitter(1) * 2
    v.ice = clamp01(tr.ice + jitter(2) * 0.35)
    v.metal = clamp01(tr.metal + jitter(3) * 0.35)
    v.temperatureK = this.localTemperature(col, row) + jitter(4) * 8
    v.radiation = tr.radiation
    v.slopeDeg = Math.max(0, tr.slopeDeg + jitter(5) * 6)
    v.polarCap = tr.polarCap
    if (tr.shellKm !== undefined) v.shellKm = Math.max(1, tr.shellKm + jitter(6) * 8)
    if (tr.carbon !== undefined) v.carbon = clamp01(tr.carbon + jitter(7) * 0.3)
    if (tr.sea !== undefined) { v.liquid = tr.liquid; v.sea = tr.sea; v.shore = tr.shore; v.dunes = tr.dunes }
    if (tr.flow !== undefined) v.flow = clamp01(tr.flow + jitter(8) * 0.3)
    if (tr.sun !== undefined) { v.sun = tr.sun; v.habitable = tr.habitable }
    if (tr.wind !== undefined) v.wind = clamp01(tr.wind + jitter(9) * 0.3)
    // The laser altimeter gives the ridges and hollows, and so the light on them; what fills the hollows is a guess.
    if (tr.lit !== undefined) { v.lit = tr.lit; v.mare = tr.mare; v.trap = clamp01((tr.trap ?? 0) + jitter(10) * 0.2) }
    // The sea's surface gives away what lies under it: its height follows the floor's gravity, its temperature and slope the currents.
    if (tr.depthKm !== undefined) {
      v.depthKm = Math.max(0.2, tr.depthKm + jitter(11) * 0.5)
      v.shallowKm = Math.min(v.depthKm, Math.max(0.1, tr.shallowKm! + jitter(12) * 0.5))
      v.vent = v.metal = clamp01(tr.vent! + jitter(13) * 0.35)
      v.curMs = Math.max(0.02, tr.curMs! + jitter(14) * 0.06)
      Object.assign(v, { bed: tr.bed, heat: tr.heat, curDeg: tr.curDeg, waveM: tr.waveM })
    }
    return v
  }

  localTemperature(col: number, row: number): number {
    const tr = this.tile(col, row)
    const { lat, lon } = Terrain.center(col, row)
    return this.terrain.localTemperature(lat, tr.elevationKm, this.state.climate.temperatureK, lon)
  }

  /**
   * Why people can't live here, or ''. On a tidally locked world only the
   * twilight band will do: the day side bakes under a star that never sets,
   * the night side never thaws.
   */
  uninhabitable(col: number, row: number): string {
    const tr = this.tile(col, row)
    if (tr.sun === undefined || tr.habitable) return ''
    return this.terrain.zoneOf(tr.sun) === 'day'
      ? `這裡是日面，地表約 ${Math.round(this.localTemperature(col, row) - 273.15)} °C，恆星永遠高掛、閃焰直射，居住艙撐不住。只有晨昏帶住得了人`
      : `這裡是夜面，地表約 ${Math.round(this.localTemperature(col, row) - 273.15)} °C，永遠照不到恆星。只有晨昏帶住得了人`
  }

  /** Methane-sea worlds: open sea, where nothing lands and only floating platforms go. */
  liquid(col: number, row: number): boolean {
    return !!this.tile(col, row).liquid
  }

  baseAt(col: number, row: number): BaseState | undefined {
    return this.state.bases.find(b => b.col === col && b.row === row)
  }

  // ── Missions ────────────────────────────────────────────────────────────

  landersFree(): number {
    const busy = this.state.missions.filter(m => m.kind !== 'probe' && !m.road).length
    return this.state.ship.landers - busy
  }

  /** Methalox needed for a lander sortie to this tile with this payload mass. */
  landerEstimate(col: number, row: number, payloadT: number): LanderEstimate {
    const L = this.tier.lander
    const v = circularSpeed(this.planet, this.state.orbit.altKm)
    const base = this.baseAt(col, row)
    const hasPad = !!base && this.hasBuilding(base, 'pad')
    // Ascent: lift the empty lander from the ground back to the ship.
    const ascentProp = descentPropFor(L.dryMassT, v * L.ascentDvFactor, L.isp)
    const groundRefuel = hasPad && !!base && base.stock.methalox >= ascentProp
    const carried = groundRefuel ? 0 : ascentProp
    // Descent: everything that touches down, including ascent fuel carried along.
    const descentProp = descentPropFor(L.dryMassT + payloadT + carried, v * L.descentDvFactor, L.isp)
    return { descentProp, ascentProp, total: descentProp + carried, groundRefuel, risk: this.landingRisk(col, row) }
  }

  /** Probability that a landing goes wrong, as the player can know it. */
  landingRisk(col: number, row: number, truth = false): number {
    const base = this.baseAt(col, row)
    if (base && this.hasBuilding(base, 'pad')) return 0
    const i = row * TILE_COLS + col
    const tr = this.terrain.tiles[i]
    const surveyed = this.state.surveyed[i] === 1
    if (surveyed || truth) {
      // Open water is flat everywhere; the swell is what makes a touchdown go wrong.
      if (this.terrain.ocean) return 0.01 + 0.015 * Math.max(0, (tr.waveM ?? 0) - 2)
      return 0.01 + (tr.slopeDeg > 12 ? 0.12 : tr.slopeDeg > 8 ? 0.04 : 0) + (tr.bearing < 0.25 ? 0.15 : 0)
    }
    if (this.terrain.ocean) return 0.02 + 0.015 * Math.max(0, (tr.waveM ?? 0) - 2)
    // Unknown ground: the hidden hazards are what make it risky.
    return 0.05 + (tr.slopeDeg > 12 ? 0.2 : 0) + (tr.bearing < 0.25 ? 0.25 : 0) + (base ? 0 : 0.02)
  }

  launchProbe(col: number, row: number): Result {
    if (this.state.ship.landed) return fail(this.orbitBlock())
    const s = this.state
    if (s.ship.probes < 1) return fail('沒有探測器庫存，請在製造廠生產。')
    if (s.surveyed[row * TILE_COLS + col]) return fail('這個區域已經有地面資料。')
    const wb = landingWindowBlock(this, col, row)
    if (wb) return fail(wb)
    s.ship.probes--
    const m = this.newMission('probe', col, row, emptyPayload(), 0, 0.6)
    this.log('info', `穿透式探測器已投放，目標 ${this.tileName(col, row)}。`, { to: ['ship', `m:${m.id}`], who: WHO.comms, say: m.phase === 'scheduled' ? `探測器裝填完畢，等方舟經過 ${this.tileName(col, row)} 上空就投放。` : `探測器已投放，往 ${this.tileName(col, row)} 落下，我會盯著它的訊號。` })
    return ok()
  }

  launchRecon(col: number, row: number, robots: number, crew: number, staySols: number, crewIds?: number[]): Result {
    if (this.state.ship.landed) return fail(this.orbitBlock())
    const s = this.state
    const chosen = crewIds ? (s.roster ?? []).filter(p => crewIds.includes(p.id) && p.loc === 'ship' && p.kind === 'human') : undefined
    if (chosen) crew = chosen.length
    if (this.landersFree() < 1) return fail('沒有可用的登陸艇。')
    if (robots < 0 || crew < 0 || robots + crew < 1) return fail('偵查隊至少要一個成員。')
    if (this.liquid(col, row)) return fail('這裡是甲烷海，登陸艇不能降落在海上。')
    const wb = landingWindowBlock(this, col, row)
    if (wb) return fail(wb)
    if (robots > s.ship.robots) return fail('飛船上的機器人不夠。')
    if (crew > s.ship.crew - 1) return fail('至少要留一名船員在飛船上。')
    if (crew > this.tier.lander.passengers) return fail('超過登陸艇座位數。')
    const mass = robots * this.cargoMass('robot') + crew * PASSENGER_MASS_T
    if (mass > this.tier.lander.payloadT) return fail('超過登陸艇酬載。')
    const est = this.landerEstimate(col, row, mass)
    const roundTrip = est.descentProp + est.ascentProp
    if (s.ship.stock.methalox < roundTrip) return fail('甲烷液氧不足。')
    const roles = chosen ? chosen.map(p => p.role) : (s.roster ?? []).filter(p => p.loc === 'ship' && p.kind === 'human').slice(0, crew).map(p => p.role)
    const pv = reconPreview(this, col, row, robots, roles, staySols)
    for (const k of ['food', 'oxygen', 'water'] as const) {
      if (s.ship.stock[k] < pv.supplies[k]) return fail(`方舟上的${k === 'food' ? '食物' : k === 'oxygen' ? '氧氣' : '水'}不夠偵查隊帶下去。`)
    }
    for (const k of ['food', 'oxygen', 'water'] as const) s.ship.stock[k] -= pv.supplies[k]
    s.ship.stock.methalox -= est.descentProp
    s.ship.robots -= robots
    s.ship.crew -= crew
    const p = emptyPayload()
    p.robots = robots
    p.crew = crew
    const m = this.newMission('recon', col, row, p, est.ascentProp, this.tier.lander.descentHours)
    m.staySols = staySols
    m.carried = pv.supplies
    for (const p of chosen ?? []) { p.loc = `m${m.id}`; p.since = s.t }
    // The ascent propellant rides down with the lander.
    s.ship.stock.methalox -= est.ascentProp
    this.log('info', `偵查隊出發：${crew} 名船員、${robots} 台機器人，目標 ${this.tileName(col, row)}，停留 ${staySols} 個 sol。`,
      { to: ['ship', `m:${m.id}`], who: WHO.pilot, say: `偵查隊登艇完畢：${crew} 名隊員、${robots} 台機器人，目標 ${this.tileName(col, row)}，預定停留 ${staySols} sol。${m.phase === 'scheduled' ? '等方舟經過上空就出發。' : '登陸艇分離，開始下降。'}` })
    return ok()
  }

  /** Names already taken by bases and outposts on their way down. */
  private takenNames(): Set<string> {
    const s = this.state
    return new Set([...s.bases.map(b => b.name), ...s.missions.filter(m => m.name).map(m => m.name!)])
  }

  /** A fresh default name: the next unused one from the list, then numbered. */
  suggestBaseName(): string {
    const taken = this.takenNames()
    const free = BASE_NAMES.find(n => !taken.has(n))
    return free ?? this.uniqueBaseName(BASE_NAMES[0])
  }

  /** Append "-2", "-3"… if the name is already used. */
  uniqueBaseName(name: string): string {
    const taken = this.takenNames()
    const n = name.trim() || BASE_NAMES[0]
    if (!taken.has(n)) return n
    for (let i = 2; ; i++) if (!taken.has(`${n}-${i}`)) return `${n}-${i}`
  }

  foundOutpost(col: number, row: number, name: string, colonists: number, robots: number): Result {
    if (this.state.ship.landed) return fail(this.orbitBlock())
    const s = this.state
    const kit = this.tier.outpostKit
    if (this.baseAt(col, row)) return fail('這個區域已經有基地。')
    if (annexAt(this, col, row)) return fail('這個區域是別的哨站的腹地。')
    if (s.missions.some(m => m.kind === 'outpost' && m.col === col && m.row === row)) return fail('已有前往這個區域的建站任務。')
    if (s.ship.outpostKits < 1) return fail('沒有前哨登陸套件，請在製造廠生產。')
    if (this.landersFree() < 1) return fail('沒有可用的登陸艇。')
    if (this.terrain.tiles[row * TILE_COLS + col].polarCap) return fail('極冠冰層太軟，無法承載基地。')
    if (this.liquid(col, row)) return fail('這裡是甲烷海，登陸套件沒辦法在海上展開。先在岸邊建站，再把海面納入腹地。')
    const hab = this.uninhabitable(col, row)
    if (hab) return fail(`${hab}。日面和夜面可以在晨昏帶建站後納入腹地。`)
    const wb = landingWindowBlock(this, col, row)
    if (wb) return fail(wb)
    if (colonists > s.ship.stasis) return fail('休眠艙中的人數不夠。')
    if (robots > s.ship.robots) return fail('飛船上的機器人不夠。')
    if (colonists + robots < 1) return fail('建站要有人或機器人施工。')
    if (colonists > Math.min(kit.housing, this.tier.lander.passengers)) return fail(`前哨核心艙只容納 ${kit.housing} 人。`)
    const mass = kit.massT + robots * this.cargoMass('robot')
    if (mass > this.tier.lander.payloadT) return fail(`酬載超重：套件 ${kit.massT} t，最多再帶 ${Math.floor((this.tier.lander.payloadT - kit.massT) / this.cargoMass('robot'))} 台機器人。`)
    const est = this.landerEstimate(col, row, mass)
    if (s.ship.stock.methalox < est.descentProp + est.ascentProp) return fail('甲烷液氧不足。')
    s.ship.stock.methalox -= est.descentProp + est.ascentProp
    s.ship.outpostKits--
    s.ship.robots -= robots
    const awake = this.revive(colonists)
    const p = emptyPayload()
    p.colonists = awake
    p.robots = robots
    const m = this.newMission('outpost', col, row, p, est.ascentProp, this.tier.lander.descentHours)
    name = this.uniqueBaseName(name)
    m.name = name
    this.log('info', `建站任務「${name}」出發：${awake} 名殖民者、${robots} 台機器人，目標 ${this.tileName(col, row)}。`,
      { to: ['ship', `m:${m.id}`], who: WHO.pilot, say: `建站隊「${name}」登艇完畢：${awake} 名殖民者、${robots} 台機器人，目標 ${this.tileName(col, row)}。${m.phase === 'scheduled' ? '等方舟經過上空就出發。' : '登陸艇分離，開始下降。'}` })
    return ok()
  }

  /** Mass of a transport payload, tonnes. */
  payloadMass(p: TransportPayload): number {
    let m = p.robots * this.cargoMass('robot') + p.embryos * this.cargoMass('embryo') +
      (p.colonists + p.crew) * PASSENGER_MASS_T
    for (const k of STOCK_KEYS) m += p.stock[k] ?? 0
    for (const k in p.items) m += (p.items[k] ?? 0) * (ITEMS[k]?.massT ?? 2)
    return m
  }

  /** Why this load can't be sent to the base right now, or '' if it can. */
  transportCheck(baseId: number, p: TransportPayload): string {
    if (this.state.ship.landed) return this.orbitBlock()
    const s = this.state
    const base = s.bases.find(b => b.id === baseId)
    if (!base) return '找不到基地。'
    if (seaHold(base)) return seaHold(base)
    if (this.landersFree() < 1) return ('沒有可用的登陸艇。')
    const sh = s.ship
    if (p.colonists > sh.stasis) return ('休眠艙中的人數不夠。')
    if (p.robots > sh.robots) return ('機器人不夠。')
    if (p.embryos > sh.embryos) return ('胚胎不夠。')
    if (p.crew > sh.crew - 1) return ('至少要留一名船員在飛船上。')
    if (p.colonists + p.crew > this.tier.lander.passengers) return (`登陸艇只有 ${this.tier.lander.passengers} 個座位。`)
    for (const k of STOCK_KEYS) if ((p.stock[k] ?? 0) > sh.stock[k]) return ('飛船庫存不足。')
    for (const k in p.items) if ((p.items[k] ?? 0) > (sh.items[k] ?? 0)) return ('飛船庫存不足。')
    const rates = base.rates
    const pop = this.basePopulation(base) + this.incomingPeople(base.id)
    // Cargo always goes; people can squeeze in up to the crowding limit.
    if (p.colonists + p.crew > 0 && pop + p.colonists + p.crew > this.crowdLimit(base)) return (`太擠了：居住容量 ${rates.housing} 人，最多擠 ${this.crowdLimit(base)} 人，已有或在途 ${pop} 人。`)
    const mass = this.payloadMass(p)
    if (mass > this.tier.lander.payloadT + 1e-6) return (`酬載 ${mass.toFixed(1)} t 超過上限 ${this.tier.lander.payloadT} t。`)
    if (mass <= 0 && p.colonists + p.crew === 0) return ('酬載是空的。')
    const est = this.landerEstimate(base.col, base.row, mass)
    const metNeed = est.descentProp + (est.groundRefuel ? 0 : est.ascentProp) + (p.stock.methalox ?? 0)
    if (sh.stock.methalox < metNeed) return '甲烷液氧不足。'
    return ''
  }

  transport(baseId: number, p: TransportPayload): Result {
    if (this.state.ship.landed) return fail(this.orbitBlock())
    const why = this.transportCheck(baseId, p)
    if (why) return fail(why)
    const s = this.state
    if ((p.stock.food ?? 0) + (p.stock.water ?? 0) + (p.stock.oxygen ?? 0) > 0.5) s.lifeAidT = s.t
    const base = s.bases.find(b => b.id === baseId)!
    const sh = s.ship
    const mass = this.payloadMass(p)
    const est = this.landerEstimate(base.col, base.row, mass)
    const metNeed = est.descentProp + (est.groundRefuel ? 0 : est.ascentProp) + (p.stock.methalox ?? 0)
    if (sh.stock.methalox < metNeed) return fail('甲烷液氧不足。')
    sh.stock.methalox -= est.descentProp + (est.groundRefuel ? 0 : est.ascentProp)
    for (const k of STOCK_KEYS) sh.stock[k] -= p.stock[k] ?? 0
    for (const k in p.items) sh.items[k] = (sh.items[k] ?? 0) - (p.items[k] ?? 0)
    sh.robots -= p.robots
    sh.embryos -= p.embryos
    sh.crew -= p.crew
    charge(this, base.id, metNeed - (p.stock.methalox ?? 0))
    const payload: TransportPayload = { ...p, stock: { ...p.stock }, items: { ...p.items } }
    payload.colonists = this.revive(p.colonists)
    const m = this.newMission('transport', base.col, base.row, payload, est.groundRefuel ? 0 : est.ascentProp, this.tier.lander.descentHours)
    m.baseId = base.id
    this.log('info', `運輸任務前往「${base.name}」：${payload.colonists + p.crew} 人、${mass.toFixed(1)} t 貨物${est.groundRefuel ? '（回程燃料由地面加注）' : ''}。`,
      { to: ['ship', `m:${m.id}`, `b:${base.id}`], who: WHO.pilot, say: `運輸登陸艇裝載完成：${payload.colonists + p.crew} 人、${mass.toFixed(1)} t 貨物，送往「${base.name}」。${m.phase === 'scheduled' ? '等方舟經過上空就出發。' : '已經分離下降。'}` })
    return ok()
  }

  incomingPeople(baseId: number): number {
    let n = 0
    for (const m of this.state.missions) {
      if (m.baseId === baseId && m.phase === 'descent') n += m.payload.colonists + m.payload.crew
    }
    return n
  }

  private revive(n: number): number {
    const s = this.state
    let ok = 0
    const p = this.caps().medical ? 0.99 : REVIVAL_SUCCESS
    for (let i = 0; i < n; i++) if (this.rng.chance(p)) ok++
    s.ship.stasis -= n
    if (ok < n) this.log('bad', `喚醒程序：${n - ok} 名休眠者未能甦醒。`, { to: 'ship', who: WHO.med, say: `喚醒程序結束……很遺憾，有 ${n - ok} 名休眠者沒能醒過來。` })
    return ok
  }

  /**
   * Sleepers in a landed ark's pods: wake a few each step while the base has
   * a free bed, spare air, water, food and power for them. Returns how many
   * woke.
   */
  wakeGround(b: BaseState): number {
    const left = b.stasis ?? 0
    if (left <= 0) return 0
    const r = b.rates
    const beds = Math.floor(r.housing - b.adults - b.children.reduce((a, c) => a + c.count, 0))
    const useO = this.personUse('oxygen'), useW = this.personUse('water')
    const air = r.net.oxygen / useO, water = r.net.water / useW, food = r.net.food / PERSON.food
    // Stores count too, a few months' worth: the farm and the air plant catch up as people arrive.
    const stores = Math.min(b.stock.oxygen / useO, b.stock.water / useW, b.stock.food / PERSON.food) / 120
    const power = Math.min(((r.night ? r.powerMean ?? 0 : r.powerGen) - r.powerUse) / this.personKwAt(b), nightRoom(this, b))
    const n = Math.min(left, 8, beds, Math.floor(Math.min(air, water, food) + stores), Math.floor(power))
    if (n <= 0) return 0
    const p = this.caps().medical ? 0.99 : REVIVAL_SUCCESS
    let ok = 0
    for (let i = 0; i < n; i++) if (this.rng.chance(p)) ok++
    b.stasis = left - n
    b.adults += ok
    if (ok < n) this.log('bad', `「${b.name}」的喚醒程序：${n - ok} 名休眠者未能甦醒。`, { to: `b:${b.id}`, who: WHO.med })
    return ok
  }

  /** Wake every sleeper aboard (the ark is landing). Returns how many made it. */
  wakeAll(): number {
    return this.revive(this.state.ship.stasis)
  }

  /** Why nothing can be sent from orbit any more, or ''. */
  orbitBlock(): string {
    return this.state.ship.landed ? `${this.tier.ship.name}已經降落，不能再從軌道派遣。` : ''
  }

  private newMission(kind: MissionKind, col: number, row: number, payload: TransportPayload, ascentProp: number, descentHours: number): Mission {
    const s = this.state
    const from = inertialToFixed(this.planet, orbitPosition(this.planet, s.orbit, s.t), s.t)
    const m: Mission = {
      id: s.nextId++, kind, col, row, phase: 'descent', launchT: s.t, phaseStart: s.t,
      phaseEnd: s.t + descentHours * 3600, from, payload, ascentProp, descentH: descentHours,
    }
    // A lander can only leave while the ship passes within reach of the site; otherwise it waits aboard.
    const pass = nextPass(this, col, row, LAND_ELEV)
    if (pass !== null && pass > s.t + 60) {
      m.phase = 'scheduled'
      m.phaseEnd = pass
    }
    s.missions.push(m)
    this.onEvent('launch', m)
    return m
  }

  private stepMissions(): void {
    const s = this.state
    for (const m of [...s.missions]) {
      // Teams on the ground run on their own clock (sim/roadRecon.ts).
      if (m.road || s.t < m.phaseEnd) continue
      if (m.phase === 'scheduled') this.startDescent(m)
      else if (m.phase === 'descent') this.arrive(m)
      else if (m.phase === 'hop') this.airliftArrive(m)
      else if (m.phase === 'surface') this.departSurface(m)
      else if (m.phase === 'ascent') this.dock(m)
    }
  }

  /** The ship is overhead: the scheduled lander separates and starts down. */
  private startDescent(m: Mission): void {
    const s = this.state
    m.phase = 'descent'
    m.from = inertialToFixed(this.planet, orbitPosition(this.planet, s.orbit, s.t), s.t)
    m.launchT = s.t
    m.phaseStart = s.t
    m.phaseEnd = s.t + (m.descentH ?? this.tier.lander.descentHours) * 3600
    if (m.kind !== 'probe') this.log('info', `方舟號經過 ${this.tileName(m.col, m.row)} 上空，登陸艇分離下降。`, { to: ['ship', `m:${m.id}`], who: WHO.pilot, say: `到了 ${this.tileName(m.col, m.row)} 上空，登陸艇分離，開始下降。` })
    else this.say(['ship', `m:${m.id}`], `探測器已投放，往 ${this.tileName(m.col, m.row)} 落下。`, { who: WHO.comms })
  }

  private arrive(m: Mission): void {
    const s = this.state
    const i = m.row * TILE_COLS + m.col
    const where = this.tileName(m.col, m.row)
    if (m.kind === 'probe') {
      s.missions = s.missions.filter(x => x !== m)
      if (this.rng.chance(0.1)) {
        this.log('warn', `探測器在 ${where} 撞擊後失聯，沒有傳回資料。`, { to: ['ship', `m:${m.id}`], who: WHO.comms, say: `探測器在 ${where} 撞擊後就沒有訊號了，這次沒拿到資料。` })
        return
      }
      s.surveyed[i] = 1
      s.scan[i] = 1
      this.log('good', `探測器在 ${where} 傳回地面資料：${this.truthSummary(m.col, m.row)}`, { to: ['ship', `m:${m.id}`], who: WHO.comms, say: `探測器在 ${where} 打進地面，資料回來了：${this.truthSummary(m.col, m.row)}` })
      this.onEvent('surveyed', { col: m.col, row: m.row })
      return
    }

    // No landing through a dust storm: hold in orbit and try again later.
    if (this.heldByWeather(m, m.col, m.row)) return
    if (this.tileInStorm(m.col, m.row)) {
      if (!m.stormHold) this.log('warn', `${where} 正被沙塵暴籠罩，登陸艇在軌道上等待能見度恢復。`, { to: `m:${m.id}`, say: `${where} 被沙塵暴蓋住了，看不到地面。我們先在軌道上盤旋，等能見度恢復。` })
      m.stormHold = true
      m.phaseEnd = s.t + 0.25 * this.solSeconds
      return
    }
    m.stormHold = false
    // Landing risk is rolled against the real ground.
    const risk = this.landingRisk(m.col, m.row, true) * (m.kind === 'recon' ? missionTraits(this, m).landingMul : 1)
    let lostT: number | undefined
    if (this.rng.chance(risk)) {
      const lostLander = this.rng.chance(0.5)
      const p = m.payload
      const dead = Math.ceil((p.colonists + p.crew) * this.rng.range(0.2, 0.6))
      const deadRobots = Math.ceil(p.robots * this.rng.range(0.2, 0.6))
      const ded = Math.min(dead, p.colonists)
      p.colonists -= ded
      p.crew -= Math.min(p.crew, dead - ded)
      p.robots -= deadRobots
      lostT = this.spoilCargo(p)
      if (m.kind === 'outpost') m.failed = this.rng.chance(0.5)
      const tile = this.tile(m.col, m.row)
      const cause = this.terrain.ocean ? '觸水時被大浪打翻' : tile.bearing < 0.25 ? '地面承載力不足' : tile.slopeDeg > 8 ? '地面坡度過大' : '觸地時失去平衡'
      const toll = [dead ? `${dead} 人` : '', deadRobots ? `${deadRobots} 台機器人` : ''].filter(Boolean).join('與')
      this.log('bad', `${where} 登陸失敗！${cause}，${toll ? `${toll}罹難，` : ''}${lostLander ? '登陸艇全毀' : '登陸艇受損但仍可升空'}。`, { to: ['ship', `m:${m.id}`, ...(m.baseId !== undefined ? [`b:${m.baseId}`] : [])], who: WHO.pilot })
      s.surveyed[i] = 1
      if (lostLander) {
        s.ship.landers--
        if (m.kind === 'outpost' && !m.failed) this.establishBase(m, 'wreck')
        else if (m.kind === 'transport') this.unload(m, lostT)
        else if (m.kind === 'recon' || m.kind === 'rescue' || m.kind === 'airlift' || (m.kind === 'outpost' && m.failed)) this.strand(m)
        s.missions = s.missions.filter(x => x !== m)
        return
      }
    }

    s.surveyed[i] = 1
    s.scan[i] = 1
    if (m.kind === 'outpost') {
      const base = m.failed ? undefined : this.establishBase(m, 'lander')
      if (!base) this.log('bad', '前哨套件在硬著陸中損毀，倖存者隨登陸艇返回。', { to: `m:${m.id}`, say: '前哨套件在硬著陸時摔壞了，蓋不成基地。我們隨登陸艇回方舟。' })
      this.toAscentOrSurface(m, LANDER_LEAVE_H)
      // The team lives aboard until the outpost stands.
      if (base && waitsFor(this, m)) m.phaseEnd = leaveAt(this, base)
    } else if (m.kind === 'transport') {
      this.unload(m, lostT)
      const base = s.bases.find(b => b.id === m.baseId)
      if (base && m.ascentProp === 0) {
        // Refuel from the ground stock.
        const need = this.landerEstimate(base.col, base.row, 0).ascentProp
        base.stock.methalox = Math.max(0, base.stock.methalox - need)
        this.log('info', `登陸艇在「${base.name}」加注 ${need.toFixed(1)} t 地產甲烷液氧。`, { to: [`m:${m.id}`, `b:${base.id}`], who: WHO.fuel, say: `登陸艇加注了 ${need.toFixed(1)} t 地產甲烷液氧，回程燃料夠了。` })
      }
      this.toAscentOrSurface(m, this.tier.lander.surfaceHours)
    } else if (m.kind === 'airlift') {
      this.airliftLoad(m)
    } else if (m.kind === 'rescue') {
      const st = s.stranded?.find(x => x.id === m.rescueId)
      if (st) {
        m.payload.crew += st.crew
        m.payload.colonists += st.colonists
        m.payload.robots += st.robots
        s.stranded = s.stranded!.filter(x => x !== st)
        const n = st.crew + st.colonists
        this.log('good', `救援登陸艇在 ${where} 接到${n ? ` ${n} 名倖存者` : ''}${n && st.robots ? '與' : ''}${st.robots ? ` ${st.robots} 台機器人` : ''}，準備返航。`, { to: ['ship', `m:${m.id}`], who: WHO.pilot })
      } else {
        this.log('warn', `救援登陸艇抵達 ${where}，但已經沒有人在等待。`, { to: ['ship', `m:${m.id}`], who: WHO.pilot })
      }
      this.toAscentOrSurface(m, 2)
    } else if (m.kind === 'recon') {
      this.log('good', `偵查隊在 ${where} 著陸，開始環境研究。`, { to: ['ship', `m:${m.id}`], who: WHO.pilot, say: `${where} 著陸成功！先從著陸點這個區域開始調查。` })
      this.onEvent('landed', m)
      m.phase = 'surface'
      m.phaseStart = s.t
      m.phaseEnd = s.t + (m.staySols ?? 5) * this.solSeconds
      m.landT = s.t
      // The team carries food and air for the planned stay plus a few days' margin (more with a medic).
      m.supplyUntil = m.phaseEnd + (3 + missionTraits(this, m).graceSols) * this.solSeconds
    }
  }

  // ── Airlift: a lander from the ship picks up at one base and hops to another ──

  airliftEstimate(fromId: number, toId: number, p: TransportPayload): {
    km: number; descentProp: number; hopProp: number; hopFromGround: boolean; ascentProp: number; ascentFromGround: boolean
    shipFuel: number; hours: number; risk: number; why: string
  } {
    const s = this.state
    const L = this.tier.lander
    const a = s.bases.find(b => b.id === fromId), b = s.bases.find(x => x.id === toId)
    const v = circularSpeed(this.planet, s.orbit.altKm)
    const km = a && b ? tileKm(this, a.col, a.row, b.col, b.row) : 0
    const mass = this.payloadMass(p)
    const hopProp = descentPropFor(L.dryMassT + mass, hopDv(this, km), L.isp)
    const hopFromGround = !!a && this.hasBuilding(a, 'pad') && a.stock.methalox >= hopProp
    const ascentProp = descentPropFor(L.dryMassT, v * L.ascentDvFactor, L.isp)
    const ascentFromGround = !!b && this.hasBuilding(b, 'pad') && b.stock.methalox >= ascentProp
    const carried = (hopFromGround ? 0 : hopProp) + (ascentFromGround ? 0 : ascentProp)
    const descentProp = descentPropFor(L.dryMassT + carried, v * L.descentDvFactor, L.isp)
    const shipFuel = descentProp + carried
    const hours = L.descentHours + 3 + 1 + km / 800 + 3 + L.ascentHours
    const risk = b ? this.landingRisk(b.col, b.row) : 0
    let why = ''
    if (!a || !b || a === b) why = '請選擇兩座不同的基地。'
    else if (this.landersFree() < 1) why = '沒有可用的登陸艇。'
    else if (landingWindowBlock(this, a.col, a.row)) why = landingWindowBlock(this, a.col, a.row)
    else if (mass > L.payloadT + 1e-9) why = `酬載 ${mass.toFixed(1)} t 超過登陸艇上限 ${L.payloadT} t。`
    else if (p.colonists + p.crew > L.passengers) why = `座位只有 ${L.passengers} 個。`
    else if (p.colonists > a.adults - 1) why = `「${a.name}」至少要留 1 人。`
    else if (p.robots > a.robots) why = `「${a.name}」沒有那麼多機器人。`
    else if (STOCK_KEYS.some(k => (p.stock[k] ?? 0) > a.stock[k] + 1e-9)) why = `「${a.name}」的庫存不夠。`
    else if (p.colonists + p.robots + STOCK_KEYS.reduce((x, k) => x + (p.stock[k] ?? 0), 0) <= 0) why = '沒有要運送的東西。'
    else if (s.ship.stock.methalox < shipFuel) why = `${this.tier.ship.name}的甲烷液氧不足（需要 ${shipFuel.toFixed(1)} t）。`
    return { km, descentProp, hopProp, hopFromGround, ascentProp, ascentFromGround, shipFuel, hours, risk, why }
  }

  /** Send a lander down to one base to pick up people and cargo and hop them to another. */
  launchAirlift(fromId: number, toId: number, p: TransportPayload): Result {
    if (this.state.ship.landed) return fail(this.orbitBlock())
    const e = this.airliftEstimate(fromId, toId, p)
    if (e.why) return fail(e.why)
    const s = this.state
    const a = s.bases.find(b => b.id === fromId)!, b = s.bases.find(x => x.id === toId)!
    s.ship.stock.methalox -= e.shipFuel
    const m = this.newMission('airlift', a.col, a.row, emptyPayload(), e.ascentFromGround ? 0 : e.ascentProp, this.tier.lander.descentHours)
    m.fromBaseId = a.id
    m.baseId = b.id
    m.pickup = { ...p, stock: { ...p.stock }, items: {} }
    m.hopProp = e.hopFromGround ? -e.hopProp : e.hopProp
    this.log('info', `登陸艇出發空運：從「${a.name}」載運到「${b.name}」（${Math.round(e.km)} km 跳躍飛行）。`, { to: ['ship', `m:${m.id}`, `b:${a.id}`], who: WHO.pilot, say: `空運登陸艇出發：先到「${a.name}」裝載，再跳躍 ${Math.round(e.km)} km 到「${b.name}」。` })
    return ok()
  }

  /** Airlift: pick up at the origin. */
  private airliftLoad(m: Mission): void {
    const s = this.state
    const a = s.bases.find(b => b.id === m.fromBaseId)
    const p = m.pickup ?? emptyPayload()
    if (a) {
      const take = emptyPayload()
      take.colonists = Math.max(0, Math.min(p.colonists, a.adults - 1))
      take.robots = Math.min(p.robots, a.robots)
      for (const k of STOCK_KEYS) {
        const x = Math.min(p.stock[k] ?? 0, a.stock[k])
        if (x > 0) { take.stock[k] = x; a.stock[k] -= x }
      }
      a.adults -= take.colonists
      a.robots -= take.robots
      // Hop fuel from the ground (negative hopProp marks it).
      if ((m.hopProp ?? 0) < 0) a.stock.methalox = Math.max(0, a.stock.methalox + (m.hopProp ?? 0))
      m.payload = take
      this.log('info', `登陸艇在「${a.name}」裝載完成，準備跳躍飛行。`, { to: [`m:${m.id}`, `b:${a.id}`], say: `「${a.name}」的人員與貨物都上艇了，準備跳躍飛行。` })
    }
    m.loaded = true
    this.toAscentOrSurface(m, 3)
  }

  /**
   * Ordinary bad weather (fog, a gale, a particle storm) keeps a lander where
   * it is until it passes, hours rather than sols. Rescues fly anyway, and so
   * does a team about to run out of supplies.
   */
  private heldByWeather(m: Mission, col: number, row: number): boolean {
    const s = this.state
    const low = m.kind === 'recon' && m.phase === 'surface' && !!m.supplyUntil && m.supplyUntil - s.t < 1.2 * this.solSeconds
    const rock = meteorHold(this, col, row)
    const why = rock ? '隕石可能落在附近' : this.tileInStorm(col, row) || m.kind === 'rescue' || low ? '' : flightHold(this, col, row)
    if (!why) {
      if (m.wxHold && !this.tileInStorm(col, row)) {
        this.log('info', `${this.tileName(col, row)} 天氣好轉，登陸艇可以飛了。`, { to: `m:${m.id}`, say: '天氣好轉，可以飛了。' })
        m.stormHold = false
      }
      m.wxHold = undefined
      return false
    }
    if (!m.wxHold) {
      const eta = rock ? 0 : clearsIn(this, col, row)
      const wait = rock ? '等隕石落下再飛' : eta === undefined ? '預報看不出什麼時候會好轉' : `預報約 ${Math.max(0.1, eta).toFixed(1)} sol 後好轉`
      this.log('info', `${this.tileName(col, row)} ${rock ? '' : '天氣'}不適合飛行（${why}），登陸艇等待中，${wait}。`, { to: `m:${m.id}`, say: `${why}，現在飛太冒險。先等等，${wait}。` })
    }
    m.wxHold = why
    m.stormHold = true
    m.phaseEnd = s.t + 0.1 * this.solSeconds
    return true
  }

  /** Airlift: take off from the origin on the hop (unless either end is under a storm). */
  private airliftHop(m: Mission): boolean {
    const s = this.state
    const b = s.bases.find(x => x.id === m.baseId)
    if (!b) return false
    if (this.heldByWeather(m, b.col, b.row)) return true
    if (this.tileInStorm(b.col, b.row)) {
      if (!m.stormHold) this.log('warn', `「${b.name}」被沙塵暴籠罩，空運登陸艇留在原地等待。`, { to: `m:${m.id}`, say: `「${b.name}」那邊被沙塵暴蓋住了，我們留在原地等。` })
      m.stormHold = true
      m.phaseEnd = s.t + 0.25 * this.solSeconds
      return true
    }
    m.stormHold = false
    m.hopFrom = { col: m.col, row: m.row }
    const km = tileKm(this, m.col, m.row, b.col, b.row)
    m.col = b.col
    m.row = b.row
    m.phase = 'hop'
    m.phaseStart = s.t
    m.phaseEnd = s.t + (1 + km / 800) * 3600
    this.say([`m:${m.id}`], `起飛！跳躍飛行 ${Math.round(km)} km 前往「${b.name}」。`)
    return true
  }

  /** Airlift: set down at the destination and unload. */
  private airliftArrive(m: Mission): void {
    const s = this.state
    const b = s.bases.find(x => x.id === m.baseId)
    m.hopped = true
    let lostT: number | undefined
    if (this.rng.chance(this.landingRisk(m.col, m.row, true))) {
      const p = m.payload
      const dead = Math.ceil(p.colonists * this.rng.range(0.2, 0.6))
      p.colonists -= dead
      lostT = this.spoilCargo(p)
      this.log('bad', `空運登陸艇在 ${this.tileName(m.col, m.row)} 硬著陸${dead ? `，${dead} 人罹難` : ''}。`, { to: [`m:${m.id}`, ...(b ? [`b:${b.id}`] : [])] })
    }
    if (b) {
      this.unload(m, lostT)
      if (m.ascentProp === 0) {
        const need = this.landerEstimate(b.col, b.row, 0).ascentProp
        b.stock.methalox = Math.max(0, b.stock.methalox - need)
      }
    }
    m.payload = emptyPayload()
    this.toAscentOrSurface(m, 3)
  }

  /** Lander berths on the ship. */
  static readonly HANGAR = 6

  /** Survival time in a crashed lander's emergency shelter, sols. */
  static readonly SHELTER_SOLS = 8

  /** Crash survivors with no way home wait on the surface for a rescue lander. */
  private strand(m: Mission): void {
    const s = this.state
    const p = m.payload
    const where = this.tileName(m.col, m.row)
    if (m.kind === 'rescue') {
      // The rescue lander itself was lost on the way in; the survivors are still waiting.
      const st = s.stranded?.find(x => x.id === m.rescueId)
      if (st) st.asked = false
      this.log('bad', `救援登陸艇在 ${where} 墜毀。受困人員仍在等待，需要再派一艘。`, { to: ['ship', `m:${m.id}`], who: WHO.pilot })
      this.interrupted = true
      return
    }
    if (p.crew + p.colonists + p.robots <= 0) {
      this.log('bad', `${where} 的墜毀沒有倖存者。`)
      return
    }
    s.stranded ??= []
    s.stranded.push({
      id: s.nextId++, col: m.col, row: m.row, crew: p.crew, colonists: p.colonists, robots: p.robots,
      t: s.t, until: s.t + Game.SHELTER_SOLS * this.solSeconds,
    })
    const ppl = p.crew + p.colonists
    this.log('bad', `${ppl ? `${ppl} 名倖存者` : ''}${ppl && p.robots ? '與 ' : ''}${p.robots ? `${p.robots} 台機器人` : ''}受困在 ${where}。${ppl ? `緊急避難艙的空氣與食物約可撐 ${Game.SHELTER_SOLS} sol，` : ''}需要派救援登陸艇。`, { to: ['ship', `m:${m.id}`], who: WHO.pilot })
    this.interrupted = true
  }

  /** Where a rescue lander should set down: the safest known tile the survivors can walk to (this one or a neighbour). */
  rescueSite(st: Stranded): { col: number; row: number; risk: number } {
    let best = { col: st.col, row: st.row, risk: this.landingRisk(st.col, st.row) }
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      const r = st.row + dr
      if (r < 0 || r >= TILE_ROWS || (!dr && !dc)) continue
      const c = (st.col + dc + TILE_COLS) % TILE_COLS
      const risk = this.landingRisk(c, r)
      if (risk < best.risk - 0.005) best = { col: c, row: r, risk }
    }
    return best
  }

  /** Mass the rescue lander brings back up, tonnes. */
  private rescueMass(st: Stranded): number {
    return (st.crew + st.colonists) * PASSENGER_MASS_T + st.robots * this.cargoMass('robot')
  }

  rescueEstimate(st: Stranded): LanderEstimate & { site: { col: number; row: number; risk: number } } {
    const site = this.rescueSite(st)
    const e = this.landerEstimate(site.col, site.row, this.rescueMass(st))
    // The lander goes down empty; the survivors' mass only matters on the way up.
    const down = this.landerEstimate(site.col, site.row, 0)
    return { ...e, descentProp: down.descentProp, site }
  }

  /** Send an empty lander (flown from orbit) to pick the survivors up. */
  launchRescue(id: number): Result {
    if (this.state.ship.landed) return fail(this.orbitBlock())
    const s = this.state
    const st = s.stranded?.find(x => x.id === id)
    if (!st) return fail('找不到受困人員。')
    if (s.missions.some(m => m.rescueId === id)) return fail('救援登陸艇已經在路上。')
    if (this.landersFree() < 1) return fail('沒有可用的登陸艇。')
    const e = this.rescueEstimate(st)
    const wb = landingWindowBlock(this, e.site.col, e.site.row)
    if (wb) return fail(wb)
    if (s.ship.stock.methalox < e.descentProp + e.ascentProp) return fail('甲烷液氧不足。')
    s.ship.stock.methalox -= e.descentProp + e.ascentProp
    const m = this.newMission('rescue', e.site.col, e.site.row, emptyPayload(), e.ascentProp, this.tier.lander.descentHours)
    m.rescueId = id
    st.asked = true
    const walk = e.site.col !== st.col || e.site.row !== st.row
    this.log('info', `救援登陸艇出發，目標 ${this.tileName(e.site.col, e.site.row)}${walk ? '（倖存者步行到較安全的鄰近地區會合）' : ''}。`, { to: ['ship', `m:${m.id}`], who: WHO.pilot })
    return ok()
  }

  private stepStranded(): void {
    const s = this.state
    if (!s.stranded?.length) return
    for (const st of s.stranded) {
      if (s.t < st.until || st.crew + st.colonists === 0) continue
      const n = st.crew + st.colonists
      st.crew = 0
      st.colonists = 0
      this.log('bad', `${this.tileName(st.col, st.row)} 的避難艙耗盡，${n} 名受困者罹難。${st.robots ? `${st.robots} 台機器人仍在原地待命。` : ''}`)
    }
    s.stranded = s.stranded.filter(st => st.crew + st.colonists + st.robots > 0)
  }

  private toAscentOrSurface(m: Mission, hours: number): void {
    m.phase = 'surface'
    m.phaseStart = this.state.t
    m.phaseEnd = this.state.t + hours * 3600
    this.onEvent('landed', m)
  }

  private departSurface(m: Mission): void {
    const s = this.state
    const site = waitsFor(this, m)
    if (site) { m.phaseEnd = leaveAt(this, site); return }
    if (m.kind !== 'probe' && this.heldByWeather(m, m.col, m.row)) return
    // A lander can't lift off into a dust storm: wait it out.
    if (m.kind !== 'probe' && this.tileInStorm(m.col, m.row)) {
      if (!m.stormHold) {
        const who = m.kind === 'recon' ? '偵查隊' : '登陸艇'
        this.log('warn', `${this.tileName(m.col, m.row)} 沙塵暴中無法起飛，${who}留在地面等待。${m.kind === 'recon' && m.supplyUntil ? `避難補給還能撐 ${Math.max(0, (m.supplyUntil - s.t) / this.solSeconds).toFixed(1)} sol。` : ''}`,
          { to: [`m:${m.id}`, ...(m.baseId !== undefined ? [`b:${m.baseId}`] : [])], say: `沙塵暴來了，現在不能起飛，大家留在艇裡等。${m.kind === 'recon' && m.supplyUntil ? `補給還能撐 ${Math.max(0, (m.supplyUntil - s.t) / this.solSeconds).toFixed(1)} sol。` : ''}` })
        m.stormHold = true
      }
      m.phaseEnd = s.t + 0.25 * this.solSeconds
      return
    }
    if (m.kind === 'airlift' && m.loaded && !m.hopped) { this.airliftHop(m); return }
    if (m.stormHold) this.log('info', `${this.tileName(m.col, m.row)} 的沙塵暴減弱，登陸艇起飛。`, { to: `m:${m.id}`, say: '沙塵暴減弱了，可以起飛。' })
    m.stormHold = false
    if (m.kind === 'recon') {
      const n = m.surveyedN ?? 0
      const found = (s.finds ?? []).filter(f => f.t >= (m.landT ?? 0) && Math.abs(f.row - m.row) <= 2).length
      this.log(n ? 'good' : 'info', `偵查隊${m.recalled ? '提前撤離' : '結束停留'}，在 ${this.tileName(m.col, m.row)} 一帶完成 ${n} 個區域的地面調查${found ? `，有 ${found} 項實地發現` : ''}，啟程返回。`,
        { to: [`m:${m.id}`, 'ship'], who: WHO.pilot, say: `${m.recalled ? '撤退準備完成，' : '預定的停留時間到了，'}這趟一共調查了 ${n} 個區域${found ? `，有 ${found} 項實地發現` : ''}。全員登艇，起飛返回方舟。` })
    }
    if (m.kind === 'transport' && m.uplift) this.loadUplift(m)
    if (m.kind === 'transport') this.loadFuelUp(m)
    m.phase = 'ascent'
    m.phaseStart = s.t
    m.phaseEnd = s.t + this.tier.lander.ascentHours * 3600
    if (m.kind !== 'recon') this.say([`m:${m.id}`, ...(m.baseId !== undefined && m.kind !== 'airlift' ? [`b:${m.baseId}`] : [])], `${m.kind === 'outpost' && !m.failed ? '基地交給大家了。' : m.kind === 'transport' ? '卸貨完成。' : ''}登陸艇起飛，返回${this.tier.ship.name}，約 ${this.tier.lander.ascentHours.toFixed(0)} 小時後對接。`, { who: WHO.pilot })
  }

  /** Mass ratio minus one for the ascent: tonnes of fuel per tonne lifted to orbit. */
  private ascentFuelPerTonne(): number {
    const L = this.tier.lander
    const v = circularSpeed(this.planet, this.state.orbit.altKm)
    return descentPropFor(1, v * L.ascentDvFactor, L.isp)
  }

  /** Methalox a base keeps for itself: a couple of lander refuels plus a margin. */
  fuelReserve(base: BaseState): number {
    void base
    return 10
  }

  /**
   * How much ground fuel a lander could bring up. Before it lands, the base
   * also has to refuel the lander's own ascent; `landed` = that is already done.
   */
  fuelExportable(base: BaseState, landed = false): number {
    if (!this.hasBuilding(base, 'pad')) return 0
    const refuel = landed ? 0 : this.landerEstimate(base.col, base.row, 0).ascentProp
    const surplus = base.stock.methalox - refuel - this.fuelReserve(base)
    if (surplus <= 0) return 0
    // Each tonne carried up costs extra ascent fuel, also paid from the ground.
    return Math.min(this.tier.lander.payloadT, surplus / (1 + this.ascentFuelPerTonne()))
  }

  /**
   * What an empty fuel run would add to the ark's tanks: the load it brings up
   * minus the methalox the ark burns sending the empty lander down. Negative = a loss.
   */
  fuelRunGain(base: BaseState): number {
    return this.fuelExportable(base) - this.landerEstimate(base.col, base.row, 0).descentProp
  }

  private loadFuelUp(m: Mission): void {
    const base = this.state.bases.find(b => b.id === m.baseId)
    if (!base || (base.fuelExport === false && !m.fuelRun)) return
    const room = this.caps().methaloxT - this.state.ship.stock.methalox
    const c = Math.floor(Math.min(room, this.fuelExportable(base, true)) * 2) / 2
    if (c < 3) return
    base.stock.methalox -= c * (1 + this.ascentFuelPerTonne())
    m.fuelUp = c
    this.log('info', `登陸艇從「${base.name}」載 ${c.toFixed(1)} t 地產甲烷液氧返回${this.tier.ship.name}（升空另耗 ${(c * this.ascentFuelPerTonne()).toFixed(1)} t）。`, { to: [`m:${m.id}`, `b:${base.id}`], say: `我們從「${base.name}」裝了 ${c.toFixed(1)} t 地產甲烷液氧要送上方舟。` })
  }

  /** Room left in the ark's holds, t. */
  cargoRoom(): number {
    const sh = this.state.ship
    const pending = (b?: Partial<Stock>) => Object.values(b ?? {}).reduce((x: number, v) => x + (v ?? 0), 0)
    return this.caps().cargoT - BULK_KEYS.reduce((a, k) => a + sh.stock[k], 0) -
      this.state.missions.reduce((a, m) => a + pending(m.uplift) + pending(m.upCargo), 0)
  }

  /** Lander from the ark picks up base materials and brings them back to orbit. */
  upliftEstimate(baseId: number, bag: Partial<Stock>): { massT: number; shipFuel: number; groundFuel: number; groundRefuel: boolean; why: string } {
    const s = this.state
    const base = s.bases.find(b => b.id === baseId)
    const massT = BULK_KEYS.reduce((a, k) => a + (bag[k] ?? 0), 0)
    if (!base) return { massT, shipFuel: 0, groundFuel: 0, groundRefuel: false, why: '找不到基地。' }
    const est = this.landerEstimate(base.col, base.row, 0)
    const extra = massT * this.ascentFuelPerTonne()
    // With a pad and fuel the base fills the tanks; otherwise the lander carries it all down from the ship.
    const groundRefuel = est.groundRefuel && base.stock.methalox >= est.ascentProp + extra
    const shipFuel = groundRefuel ? est.descentProp : est.descentProp + est.ascentProp + extra * 1.3
    const groundFuel = groundRefuel ? est.ascentProp + extra : 0
    let why = ''
    if (massT <= 0) why = '沒有選任何物資。'
    else if (massT > this.tier.lander.payloadT) why = `超過登陸艇酬載 ${this.tier.lander.payloadT} t。`
    else if (BULK_KEYS.some(k => (bag[k] ?? 0) > base.stock[k])) why = `「${base.name}」的庫存不夠。`
    else if (massT > this.cargoRoom()) why = `方舟貨艙只剩 ${Math.max(0, this.cargoRoom()).toFixed(1)} t 空間。`
    else if (s.ship.stock.methalox < shipFuel) why = '方舟的甲烷液氧不足。'
    else if (this.landersFree() < 1) why = '沒有可用的登陸艇。'
    return { massT, shipFuel, groundFuel, groundRefuel, why }
  }

  launchUplift(baseId: number, bag: Partial<Stock>): Result {
    if (this.state.ship.landed) return fail(this.orbitBlock())
    const s = this.state
    const base = s.bases.find(b => b.id === baseId)
    if (!base) return fail('找不到基地。')
    const e = this.upliftEstimate(baseId, bag)
    if (e.why) return fail(e.why)
    const wb = landingWindowBlock(this, base.col, base.row)
    if (wb) return fail(wb)
    s.ship.stock.methalox -= e.shipFuel
    // Taking the outpost's goods away for the ark doesn't sit well, unless they had plenty to spare.
    if (e.massT > 5) shiftTrust(this, base, -Math.min(6, e.massT / 4), '物資被調上方舟')
    const m = this.newMission('transport', base.col, base.row, emptyPayload(), 0, this.tier.lander.descentHours)
    m.baseId = base.id
    m.uplift = Object.fromEntries(BULK_KEYS.filter(k => (bag[k] ?? 0) > 0).map(k => [k, bag[k]]))
    m.ascentProp = e.groundRefuel ? 0 : 1
    this.log('info', `登陸艇前往「${base.name}」載運 ${e.massT.toFixed(1)} t 物資回方舟。`, { to: ['ship', `m:${m.id}`, `b:${base.id}`], who: WHO.pilot, say: `登陸艇出發，到「${base.name}」載 ${e.massT.toFixed(1)} t 物資回方舟。` })
    return ok()
  }

  private loadUplift(m: Mission): void {
    const base = this.state.bases.find(b => b.id === m.baseId)
    if (!base || !m.uplift) return
    const got: Partial<Stock> = {}
    let mass = 0
    for (const k of BULK_KEYS) {
      const want = Math.min(m.uplift[k] ?? 0, base.stock[k])
      if (want <= 0) continue
      base.stock[k] -= want
      got[k] = want
      mass += want
    }
    // Extra ascent fuel for the load, from the ground tanks when the base refuels the lander.
    if (m.ascentProp === 0) base.stock.methalox = Math.max(0, base.stock.methalox - mass * this.ascentFuelPerTonne())
    m.upCargo = got
    m.uplift = undefined
  }

  /** Send an empty lander down to bring surplus ground fuel back to the ship. */
  fuelRun(baseId: number): Result {
    if (this.state.ship.landed) return fail(this.orbitBlock())
    const s = this.state
    const base = s.bases.find(b => b.id === baseId)
    if (!base) return fail('找不到基地。')
    if (this.landersFree() < 1) return fail('沒有可用的登陸艇。')
    const can = this.fuelExportable(base)
    const est = this.landerEstimate(base.col, base.row, 0)
    if (can - est.descentProp < FUEL_RUN_MIN_GAIN) return fail(`「${base.name}」只能回送 ${can.toFixed(1)} t，空載下降就要耗掉 ${est.descentProp.toFixed(1)} t，划不來。等盈餘多一點再派。`)
    if (!est.groundRefuel) return fail('基地沒有登陸墊或燃料不夠加注回程。')
    const wb = landingWindowBlock(this, base.col, base.row)
    if (wb) return fail(wb)
    if (s.ship.stock.methalox < est.descentProp) return fail('甲烷液氧不足。')
    s.ship.stock.methalox -= est.descentProp
    const m = this.newMission('transport', base.col, base.row, emptyPayload(), 0, this.tier.lander.descentHours)
    m.baseId = base.id
    m.fuelRun = true
    this.log('info', `空載登陸艇前往「${base.name}」回收燃料（下降耗 ${est.descentProp.toFixed(1)} t）。`, { to: ['ship', `m:${m.id}`, `b:${base.id}`], who: WHO.pilot, say: `空載登陸艇出發，到「${base.name}」把多的燃料載回來。` })
    return ok()
  }

  private dock(m: Mission): void {
    const s = this.state
    if (m.upCargo) {
      for (const [k, v] of Object.entries(m.upCargo)) s.ship.stock[k as keyof Stock] += v ?? 0
      this.log('good', `${this.tier.ship.name}收到地面送上來的物資：${Object.entries(m.upCargo).filter(([, v]) => (v ?? 0) > 0).map(([k, v]) => `${STOCK_NAMES[k as keyof Stock]} ${(v ?? 0).toFixed(1)} t`).join('、')}。`, { to: ['ship', `m:${m.id}`], who: WHO.supply })
    }
    if (m.fuelUp) {
      s.ship.stock.methalox += m.fuelUp
      this.log('good', `${this.tier.ship.name}收到 ${m.fuelUp.toFixed(1)} t 地產甲烷液氧。`, { to: ['ship', `m:${m.id}`], who: WHO.supply, say: `收到地面送上來的 ${m.fuelUp.toFixed(1)} t 甲烷液氧，已經灌進燃料槽。` })
    }
    if (m.kind === 'recon') reconDock(this, m)
    if (m.kind === 'recon' || m.kind === 'rescue') {
      s.ship.robots += m.payload.robots
      s.ship.crew += m.payload.crew
      // Rescued colonists go back into stasis.
      if (m.kind === 'rescue') s.ship.stasis += m.payload.colonists
      if (m.kind === 'rescue' && m.payload.crew + m.payload.colonists + m.payload.robots > 0) this.log('good', `受困人員平安回到${this.tier.ship.name}。`, { to: ['ship', `m:${m.id}`], who: WHO.med })
    }
    if (m.kind === 'outpost' && m.failed) {
      // Survivors come back and go back into stasis.
      s.ship.stasis += m.payload.colonists
      s.ship.robots += m.payload.robots
    }
    s.missions = s.missions.filter(x => x !== m)
    this.log('info', `登陸艇已返回${this.tier.ship.name}。`, { to: ['ship', `m:${m.id}`], who: WHO.pilot, say: `${m.kind === 'recon' ? '偵查隊' : '登陸艇'}已經對接，回到${this.tier.ship.name}了。` })
  }

  /** A crash ruins half of the bulk cargo (crated items survive). Returns the tonnes lost. */
  private spoilCargo(p: TransportPayload): number {
    let lost = 0
    for (const k of STOCK_KEYS) {
      const half = (p.stock[k] ?? 0) * 0.5
      if (half > 0) { p.stock[k] = half; lost += half }
    }
    return lost
  }

  /** Move the payload into the base. `lostT` is set after a crash: the tonnes that did not make it. */
  private unload(m: Mission, lostT?: number): void {
    const base = this.state.bases.find(b => b.id === m.baseId)
    if (!base) return
    const p = m.payload
    m.delivered = true
    base.adults += p.colonists + p.crew
    base.robots += p.robots
    base.embryos += p.embryos
    for (const k of STOCK_KEYS) base.stock[k] += p.stock[k] ?? 0
    for (const k in p.items) base.items[k] = (base.items[k] ?? 0) + (p.items[k] ?? 0)
    if (lostT !== undefined) {
      // After a crash this is a salvage report, never a normal delivery.
      const savedT = this.payloadMass({ ...emptyPayload(), stock: p.stock, items: p.items })
      const people = p.colonists + p.crew
      const saved = [people ? `${people} 名倖存者` : '', p.robots ? `${p.robots} 台機器人` : '', p.embryos ? `${p.embryos} 個胚胎` : '', savedT > 0 ? `${savedT.toFixed(1)} t 物資` : ''].filter(Boolean).join('、')
      const lost = lostT > 0 ? `，另外 ${lostT.toFixed(1)} t 物資損失` : ''
      if (saved) this.log('warn', `「${base.name}」從失事的登陸艇救回 ${saved}${lost}。`, { to: [`b:${base.id}`, `m:${m.id}`], who: WHO.cargo })
    } else if (this.payloadMass(p) > 0) this.log('good', `貨物已在「${base.name}」卸載。`, { to: [`b:${base.id}`, `m:${m.id}`], who: WHO.cargo, say: `運輸登陸艇到了，貨物已經卸進「${base.name}」。` })
    this.onEvent('unloaded', m)
  }

  /** The kit is on the ground: the team starts putting the outpost up. */
  private establishBase(m: Mission, shelter: SetupShelter): BaseState {
    const base = this.foundBase(m.col, m.row, m.name || `前哨 ${this.state.bases.length + 1}`, m.payload.colonists, m.payload.robots, OUTPOST_STORES, shelter)
    // Before anyone reports: the base and the lander must not both count the same people.
    m.baseId = base.id
    m.delivered = true
    this.log('good', `建站隊在 ${this.tileName(m.col, m.row)} 著陸，開始搭建「${base.name}」${this.setupNote(base)}。`, { to: ['ship', `m:${m.id}`, `b:${base.id}`], who: WHO.pilot, say: `我們到了，開始卸下前哨套件。${base.adults ? `核心艙完工前，大家先住在${SHELTER_NAME[shelter]}裡。` : ''}` })
    return base
  }

  /** How long the site will take and where its people live meanwhile, for the log. */
  setupNote(base: BaseState): string {
    const sols = setupLeft(this, base)
    return `${Number.isFinite(sols) ? `，約 ${sols.toFixed(1)} sol 完工` : '，但目前沒有人手施工'}${base.setup && base.adults ? `。這段期間組員住在${SHELTER_NAME[base.setup.shelter]}` : ''}`
  }

  /**
   * A new outpost: core habitat and a solar array, with the people and stock it arrived with.
   * With a `shelter` they still have to build it (sim/setup.ts); without, it stands at once (the landed ark).
   */
  foundBase(col: number, row: number, name: string, adults: number, robots: number, stock: Partial<Stock>, shelter?: SetupShelter): BaseState {
    const s = this.state
    const base: BaseState = {
      id: s.nextId++,
      name,
      col,
      row,
      founded: s.t,
      stock: { ...emptyStock(), ...stock },
      adults,
      children: [],
      gestating: [],
      embryos: 0,
      robots,
      items: {},
      dose: 0,
      buildings: [],
      rates: blankRates(),
    }
    for (const def of KIT_DEFS) base.buildings.push({ uid: s.nextId++, def, progress: shelter ? 0 : 1, done: !shelter, broken: false })
    if (shelter) base.setup = { t: s.t, shelter, kit: base.buildings.map(x => x.uid) }
    s.bases.push(base)
    this.computeRates(base, 0)
    this.onEvent('siteOpened', base)
    if (!shelter) this.onEvent('baseFounded', base)
    return base
  }

  /** The kit stands: the outpost is founded (called by stepSetup). */
  opened(base: BaseState, was: SetupState): void {
    const s = this.state
    base.founded = s.t
    this.computeRates(base, 0)
    const took = (s.t - was.t) / this.solSeconds
    this.log('good', `「${base.name}」完工啟用！施工 ${took.toFixed(1)} sol，專長：${baseSpecialty(this, base).name}。`, { to: ['ship', `b:${base.id}`], who: WHO.build, say: `「${base.name}」完工了！${base.adults ? `大家從${SHELTER_NAME[was.shelter]}搬進核心艙，` : ''}從今天起，這裡就是前哨。` })
    this.onEvent('baseFounded', base)
  }

  // ── Buildings ───────────────────────────────────────────────────────────

  buildingDef(id: string): BuildingDef {
    const d = this.buildingMap.get(id)
    if (!d) throw new Error(`Unknown building ${id}`)
    return d
  }

  /** Does this world have the facility at all? */
  hasBuildingDef(id: string): boolean {
    return this.buildingMap.has(id)
  }

  buildableDefs(): BuildingDef[] {
    return this.tier.buildings.filter(b => !b.hidden)
  }

  hasBuilding(base: BaseState, id: string): boolean {
    return base.buildings.some(b => b.def === id && b.done)
  }

  buildingCost(def: BuildingDef, metalMul = 1): ResourceBag {
    const c = { ...def.cost }
    if (this.state.unlocked.includes('sintering') && c.metals && SINTERED.includes(def.id)) c.metals = Math.round(c.metals * 6) / 10
    if (c.metals && metalMul !== 1) c.metals = Math.round(c.metals * metalMul * 10) / 10
    return c
  }

  // ── Local ground: where each building stands, and what the slope costs ──

  private localCache = new Map<string, LocalTerrain>()

  /** The ground of one region at base scale (deterministic from the seed). */
  localTerrain(col: number, row: number): LocalTerrain {
    const key = `${col},${row}`
    let lt = this.localCache.get(key)
    if (!lt) {
      lt = new LocalTerrain(this.planet, this.tile(col, row), `${this.state.seed}/site/${key}`)
      this.localCache.set(key, lt)
    }
    return lt
  }

  /** The buildings of one cluster: the base itself (annexId undefined) or one hinterland region. */
  private cluster(base: BaseState, annexId?: number): BuildingState[] {
    return base.buildings.filter(x => x.annex === annexId)
  }

  private clusterSite(base: BaseState, annexId?: number): { col: number; row: number } {
    const a = findAnnex(base, annexId)
    return a ?? base
  }

  /** Give every building of a base a spot on the ground (older saves had none). */
  layoutBase(base: BaseState): void {
    const ids = new Set<number | undefined>([undefined, ...(base.annexes ?? []).map(a => a.id)])
    for (const id of ids) {
      const list = this.cluster(base, id)
      if (list.every(x => x.x !== undefined)) continue
      const site = this.clusterSite(base, id)
      const lt = this.localTerrain(site.col, site.row)
      const ark = list.some(x => x.def === 'arkhull')
      for (const x of list) {
        if (x.x !== undefined) continue
        const taken = list.filter(y => y.x !== undefined) as { x: number; z: number }[]
        const plan = planSite(lt, this.buildingDef(x.def), taken, ark && x.def !== 'arkhull')
          ?? planSite(lt, { ...this.buildingDef(x.def), id: '_any' }, taken, false)
        if (!plan) continue
        // Already paid for: the spot is cosmetic, the ground work is not charged again.
        Object.assign(x, { x: plan.x, z: plan.z, cls: plan.cls, slopeDeg: plan.slopeDeg })
      }
    }
  }

  /** Where a new building of this type would go, and the ground work it needs; undefined if no spot is left that it can stand on. */
  sitePlan(base: BaseState, defId: string, annexId?: number): SitePlan | undefined {
    this.layoutBase(base)
    const list = this.cluster(base, annexId)
    const site = this.clusterSite(base, annexId)
    const taken = list.filter(y => y.x !== undefined) as { x: number; z: number }[]
    return planSite(this.localTerrain(site.col, site.row), this.buildingDef(defId), taken, list.some(x => x.def === 'arkhull'))
  }

  /** Why a building cannot be placed at this base (or in one of its hinterland regions), or '' if it can. */
  canBuild(base: BaseState, defId: string, annexId?: number): string {
    const def = this.buildingDef(defId)
    const lock = lockReason(this, base, def)
    if (lock) return lock
    let site = { col: base.col, row: base.row }
    if (annexId !== undefined) {
      const a = findAnnex(base, annexId)
      if (!a) return '找不到這個腹地區域'
      if (!def.annex) return '這種設施只能蓋在哨站本身'
      if (!a.done) return '腹地道路還在施工'
      if (base.buildings.filter(x => x.annex === a.id).length >= ANNEX_SLOTS) return `每個腹地區域最多 ${ANNEX_SLOTS} 座設施`
      site = a
    }
    const sea = oceanBlock(this, base, def, site, annexId)
    if (sea) return sea
    const plan = def.onSea ? undefined : this.sitePlan(base, defId, annexId)
    if (!plan && !def.onSea) return '附近已沒有夠平的空地（剩下的都是陡坡或懸崖）'
    const cost = this.buildingCost(def, plan?.metalMul)
    for (const k of Object.keys(cost) as (keyof Stock)[]) {
      if ((base.stock[k] ?? 0) < (cost[k] ?? 0) - 1e-9) return `基地${STOCK_NAMES[k]}不足`
    }
    if (def.requiresItem && (base.items[def.requiresItem] ?? 0) < 1) return `需要從方舟運下${ITEMS[def.requiresItem]?.name ?? def.requiresItem}`
    const env = def.envelope
    const tr = this.tile(site.col, site.row)
    if (env?.maxRadiation !== undefined && tr.radiation > env.maxRadiation) return '輻射超出耐受範圍'
    if (env?.maxSlope !== undefined && tr.slopeDeg > env.maxSlope) return '坡度過大'
    if (env?.surfaces && !env.surfaces.some(t => this.planet.surface.includes(t))) return '地表類型不符'
    if (def.maxShellKm !== undefined && (tr.shellKm ?? Infinity) > def.maxShellKm) return `冰殼太厚（${Math.round(tr.shellKm ?? 0)} km），需要 ${def.maxShellKm} km 以內`
    if (tr.liquid && !def.onSea) return '這裡是甲烷海，只能放浮動平台'
    if (def.onSea && !tr.liquid) return '只能蓋在納入腹地的甲烷海面上'
    if (def.needsOcean) {
      if (this.state.ocean?.choice === 'protect') return '已決定保護海洋，不開採海水'
      if (!base.ocean) return '鑽孔還沒觸及海洋'
    }
    if (def.drillKmPerSol && base.buildings.some(x => x.def === def.id)) return '每座哨站只需要一座鑽探站'
    return ''
  }


  /** Most people a base can squeeze in: half again its housing, plus a couple of cots. */
  crowdLimit(base: BaseState): number {
    return Math.floor(base.rates.housing * 1.5) + 2
  }

  /** How overcrowded a base is: 0 = fine, 0.5 = at the limit. */
  crowding(base: BaseState): number {
    const h = base.rates.housing
    return h > 0 ? Math.max(0, this.basePopulation(base) / h - 1) : 0
  }

  // ── Roster: named people and robots ─────────────────────────────────────

  private rosterSig = ''
  /** Why people or robots were lost at a place this step (roster key → cause), for the roster's loss note. */
  private lossCause = new Map<string, string>()

  /** Where people should be, by location key, from the head counts the simulation keeps. */
  private headcounts(): Map<string, { human: number; robot: number }> {
    const s = this.state
    const m = new Map<string, { human: number; robot: number }>()
    m.set('ship', { human: s.ship.crew, robot: s.ship.robots })
    if (s.yard) m.set('yard', { human: s.yard.crew, robot: 0 })
    for (const b of s.bases) m.set(`b${b.id}`, { human: b.adults, robot: b.robots })
    for (const x of s.stranded ?? []) m.set(`s${x.id}`, { human: x.crew + x.colonists, robot: x.robots })
    for (const x of s.convoys ?? []) m.set(`c${x.id}`, { human: x.adults, robot: x.robots })
    for (const x of s.missions) {
      // People ride the lander down; once it lands they belong to the base. Recon teams stay aboard.
      if (x.kind === 'probe') continue
      if (x.kind === 'airlift' && !(x.loaded && !x.hopped)) continue
      // Outposts and transports: aboard from launch (also while waiting for the ark's pass) until touchdown.
      if (x.kind !== 'recon' && x.kind !== 'rescue' && x.kind !== 'airlift' && x.phase !== 'descent' && x.phase !== 'scheduled') continue
      // Once delivered, the base counts the newcomers (outpost crews fly the lander back).
      if (x.delivered) m.set(`m${x.id}`, { human: x.kind === 'outpost' ? x.payload.crew : 0, robot: 0 })
      else m.set(`m${x.id}`, { human: x.payload.colonists + x.payload.crew, robot: x.payload.robots })
    }
    return m
  }

  /**
   * Keep the roster in step with the head counts. People who leave one place
   * and turn up in another in the same step are the same people (a lander
   * trip); anyone left over has died, anyone missing is new (woken from
   * stasis, built, or come of age).
   */
  private reconcileRoster(): void {
    const s = this.state
    const want = this.headcounts()
    let sig = ''
    for (const [k, v] of want) sig += `${k}:${v.human}/${v.robot};`
    if (sig === this.rosterSig && s.roster) return
    this.rosterSig = sig
    s.roster ??= []
    const firstFill = s.roster.length === 0
    const pool: Record<'human' | 'robot', { p: Person; from: string }[]> = { human: [], robot: [] }
    const at = new Map<string, Person[]>()
    for (const p of s.roster) {
      const k = `${p.loc}|${p.kind}`
      if (!at.has(k)) at.set(k, [])
      at.get(k)!.push(p)
    }
    const locs = new Set([...want.keys(), ...s.roster.map(p => p.loc)])
    for (const loc of locs) for (const kind of ['human', 'robot'] as const) {
      const have = at.get(`${loc}|${kind}`) ?? []
      const need = want.get(loc)?.[kind] ?? 0
      for (let i = have.length; i > need; i--) {
        const j = this.rng.int(0, have.length - 1)
        pool[kind].push({ p: have[j], from: loc })
        have.splice(j, 1)
      }
    }
    const taken = new Set<Person>()
    const names = new Set(s.roster.map(p => p.name))
    for (const loc of locs) for (const kind of ['human', 'robot'] as const) {
      const have = (at.get(`${loc}|${kind}`) ?? []).length
      const need = want.get(loc)?.[kind] ?? 0
      for (let i = have; i < need; i++) {
        const moved = pool[kind].shift()
        if (moved) { moved.p.loc = loc; moved.p.since = s.t; taken.add(moved.p); continue }
        const origin: Person['origin'] = kind === 'robot' ? 'built'
          : loc === 'ship' ? 'crew' : loc.startsWith('b') ? (firstFill ? 'awoken' : 'born') : 'awoken'
        const id = s.nextId++
        const crewIndex = s.roster.filter(p => p.origin === 'crew').length
        // Names stay unique among the living (after many tries, accept a repeat).
        let made = makePerson(s.seed, id, kind, origin, crewIndex, 0)
        for (let salt = 1; salt < 40 && names.has(made.name); salt++) made = makePerson(s.seed, id, kind, origin, crewIndex, salt)
        names.add(made.name)
        s.roster.push({ id, kind, loc, since: s.t, origin, ...made })
      }
    }
    // Leftovers died (or went back into stasis after a failed landing, which the log already tells).
    const dead = new Set<Person>()
    const notes = new Map<string, string[]>()
    for (const kind of ['human', 'robot'] as const) for (const { p, from } of pool[kind]) {
      if (taken.has(p)) continue
      dead.add(p)
      if (from.startsWith('m')) continue
      const where0 = from === 'ship' ? this.tier.ship.name : from.startsWith('s') ? '受困地點' : from.startsWith('c') ? '地面車隊' : s.bases.find(b => `b${b.id}` === from)?.name ?? '?'
      const why = this.lossCause.get(from)
      const where = why ? `${where0}|${why}` : where0
      if (kind === 'human') {
        s.fallen ??= []
        s.fallen.push({ name: p.name, role: p.role, t: s.t, where: where0 })
        if (s.fallen.length > 200) s.fallen.shift()
      }
      if (!notes.has(where)) notes.set(where, [])
      notes.get(where)!.push(kind === 'human' ? `${p.name}（${p.role}）` : p.name)
    }
    if (dead.size) s.roster = s.roster.filter(p => !dead.has(p))
    for (const [key, names] of notes) {
      const [where, why] = key.split('|')
      this.log('bad', `「${where}」失去了：${names.slice(0, 6).join('、')}${names.length > 6 ? ` 等 ${names.length} 名` : ''}${why ? `（${why}）` : ''}。`)
    }
    this.lossCause.clear()
  }

  /** The person running a base; picks a new one if the old one is gone. */
  manager(base: BaseState): Person | undefined {
    const ppl = this.peopleAt(base.id)
    const cur = ppl.find(p => p.id === base.managerId)
    if (cur) return cur
    const rank = (p: Person) => (/船長|大副|工程官/.test(p.role) ? 0 : /工程師|地質|醫師|醫/.test(p.role) ? 1 : 2)
    const pick = [...ppl].sort((a, c) => rank(a) - rank(c) || a.since - c.since || a.id - c.id)[0]
    base.managerId = pick?.id
    if (pick && cur === undefined && ppl.length > 1) this.log('info', `${pick.name}（${pick.role}）接任「${base.name}」的管理者。`, { to: `b:${base.id}`, say: `我是${pick.name}，從現在起接任「${base.name}」的管理者。` })
    return pick
  }

  /** Put people back to sleep on the ship (a lander picks them up). Costs the lander's descent fuel. */
  sendToStasis(baseId: number, n: number): Result {
    if (this.state.ship.landed) return fail(this.orbitBlock())
    const s = this.state
    const b = s.bases.find(x => x.id === baseId)
    if (!b) return fail('找不到基地。')
    if (this.landersFree() < 1) return fail('沒有可用的登陸艇。')
    const est = this.landerEstimate(b.col, b.row, 0)
    const need = est.descentProp + (est.groundRefuel ? 0 : est.ascentProp)
    if (s.ship.stock.methalox < need) return fail('甲烷液氧不足。')
    n = Math.min(n, b.adults - 1)
    if (n <= 0) return fail('沒有人可以送回。')
    s.ship.stock.methalox -= need
    if (est.groundRefuel) b.stock.methalox -= est.ascentProp
    const ppl = this.peopleAt(b.id).filter(p => p.id !== b.managerId).slice(-n)
    const ids = new Set(ppl.map(p => p.id))
    s.roster = s.roster!.filter(p => !ids.has(p.id))
    b.adults -= ppl.length
    s.ship.stasis += ppl.length
    this.rosterSig = ''
    this.log('info', `${ppl.map(p => p.name).join('、')} 搭登陸艇回到${this.tier.ship.name}，重新進入休眠。`, { to: [`b:${b.id}`, 'ship'], who: WHO.med })
    return ok()
  }

  /** People (or robots) at a place: 'ship' or a base id. */
  /** People (or robots) at 'ship', a base id, or a raw roster location such as `s12` (stranded). */
  peopleAt(where: 'ship' | number | string, kind: 'human' | 'robot' = 'human'): Person[] {
    this.reconcileRoster()
    const loc = typeof where === 'number' ? `b${where}` : where
    return (this.state.roster ?? []).filter(p => p.loc === loc && p.kind === kind)
  }

  person(id: number): Person | undefined {
    return this.state.roster?.find(p => p.id === id)
  }

  /** A named person dies or a robot is lost (from an event). Keeps head counts in step. */
  removePerson(id: number, cause: string): void {
    const s = this.state
    const p = this.person(id)
    if (!p) return
    const base = p.loc.startsWith('b') ? s.bases.find(b => `b${b.id}` === p.loc) : undefined
    if (p.loc === 'ship') { if (p.kind === 'human') s.ship.crew--; else s.ship.robots-- }
    else if (base) {
      if (p.kind === 'human') { base.adults--; crisisLoss(this, base, 'deaths'); shiftTrust(this, base, -3, `失去了${p.name}`) } else base.robots--
    }
    s.roster = s.roster!.filter(x => x !== p)
    if (p.kind === 'human') {
      s.fallen ??= []
      s.fallen.push({ name: p.name, role: p.role, t: s.t, where: base?.name ?? this.tier.ship.name })
    }
    this.log('bad', `${p.name}（${p.role}）${cause}。`)
    this.rosterSig = ''
  }

  /** Move a named crew member from the ship to a base (rides the next lander, arrives at once for simplicity). */
  movePerson(id: number, baseId: number): void {
    const p = this.person(id)
    const b = this.state.bases.find(x => x.id === baseId)
    if (!p || !b || p.loc !== 'ship') return
    if (p.kind === 'human') { this.state.ship.crew--; b.adults++ } else { this.state.ship.robots--; b.robots++ }
    p.loc = `b${b.id}`
    p.since = this.state.t
    this.rosterSig = ''
  }

  /** Uniform 0–1 from the game's seeded RNG (for event logic). */
  random(): number {
    return this.rng.next()
  }

  /** Random roll for event logic. */
  roll(p: number): boolean {
    return this.rng.chance(p)
  }

  pickOne<T>(list: T[]): T | undefined {
    return list.length ? list[this.rng.int(0, list.length - 1)] : undefined
  }

  /** Temporary labour change at a base. */
  /** How many buildings a base can work on at once: one crew per ~4 workers' labour, up to 6. */
  buildCrews(base: BaseState, labor = base.rates.labor): number {
    return Math.max(1, Math.min(6, Math.floor(labor / (4 * HUMAN_LABOR))))
  }

  addLaborMod(base: BaseState, laborMul: number, sols: number, why: string): void {
    base.mods ??= []
    base.mods.push({ laborMul, until: this.state.t + sols * this.solSeconds, why })
  }

  // ── Base autonomy ───────────────────────────────────────────────────────

  isAuto(base: BaseState): boolean {
    return base.auto !== false
  }

  setAuto(baseId: number, on: boolean): void {
    const b = this.state.bases.find(x => x.id === baseId)
    if (!b || (b.charter && !on) || (b.ark && on)) return
    b.auto = on
    this.log('info', `「${b.name}」${on ? '改為自治：居民會自行安排建造並向飛船提出需求' : '改為由你直接指揮建造'}。`)
  }

  /** Start this building at the base as soon as the materials are there. */
  planBuilding(baseId: number, defId: string): void {
    const b = this.state.bases.find(x => x.id === baseId)
    if (!b) return
    b.plan ??= []
    if (!b.plan.includes(defId)) b.plan.push(defId)
  }

  unplanBuilding(baseId: number, defId: string): void {
    const b = this.state.bases.find(x => x.id === baseId)
    if (b?.plan) b.plan = b.plan.filter(x => x !== defId)
  }

  /** What is missing at the base to start these buildings. */
  shortfall(base: BaseState, defIds: string[]): { stock: Partial<Stock>; items: Record<string, number> } {
    const need: Partial<Stock> = {}
    const items: Record<string, number> = {}
    for (const id of defIds) {
      const def = this.buildingDef(id)
      // One building: the spot it would get is known, so is the ground work.
      const cost = this.buildingCost(def, defIds.length === 1 && !def.onSea ? this.sitePlan(base, id)?.metalMul : undefined)
      for (const k of Object.keys(cost) as (keyof Stock)[]) need[k] = (need[k] ?? 0) + (cost[k] ?? 0)
      if (def.requiresItem) items[def.requiresItem] = (items[def.requiresItem] ?? 0) + 1
    }
    const stock: Partial<Stock> = {}
    for (const k of Object.keys(need) as (keyof Stock)[]) {
      const miss = (need[k] ?? 0) - base.stock[k]
      if (miss > 1e-6) stock[k] = Math.ceil(miss * 2) / 2
    }
    for (const k in items) {
      items[k] = Math.max(0, items[k] - (base.items[k] ?? 0))
      if (!items[k]) delete items[k]
    }
    return { stock, items }
  }

  /**
   * The waiting buildings (in priority order) whose missing materials fit in
   * one lander. A reactor core goes first if one is needed: it is small and
   * unlocks a lot.
   */
  coverable(base: BaseState, forBuildings: string[]): string[] {
    const sh = this.state.ship
    const cap = this.tier.lander.payloadT
    const core = forBuildings.find(id => {
      const d = this.buildingDef(id)
      return !!d.requiresItem && (base.items[d.requiresItem] ?? 0) < 1 && (sh.items[d.requiresItem] ?? 0) > 0
    })
    const order = core ? [core, ...forBuildings.filter(x => x !== core)] : forBuildings
    let used: string[] = []
    for (const id of order) {
      const sf = this.shortfall(base, [...used, id])
      let m = 0
      for (const k of Object.keys(sf.stock) as (keyof Stock)[]) m += (sf.stock[k] ?? 0) * 1.1
      for (const k in sf.items) m += sf.items[k] * 2
      if (used.length && m > cap) break
      used = [...used, id]
    }
    return used
  }

  /** A sensible lander load for a kind of need, limited by the ship's stock and the lander. */
  suggestTransport(base: BaseState, kind: RequestKind | 'clear', forBuildings: string[] = []): TransportPayload {
    const sh = this.state.ship
    const p = emptyPayload()
    const cap = this.tier.lander.payloadT
    const room = Math.max(0, base.rates.housing - this.basePopulation(base) - this.incomingPeople(base.id))
    const put = (k: keyof Stock, v: number) => { p.stock[k] = Math.min(sh.stock[k], Math.max(0, v)) }
    if (kind === 'build' || kind === 'reactor') {
      const used = this.coverable(base, forBuildings)
      const sf = this.shortfall(base, used)
      for (const k of Object.keys(sf.stock) as (keyof Stock)[]) put(k, (sf.stock[k] ?? 0) * 1.1)
      for (const k in sf.items) p.items[k] = Math.max(p.items[k] ?? 0, Math.min(sh.items[k] ?? 0, sf.items[k]))
      if (kind === 'reactor' && !p.items.reactorCore && (sh.items.reactorCore ?? 0) > 0) p.items.reactorCore = 1
      // A lander trip costs tens of tonnes of methalox: top up a light load with general building stock.
      const top = Math.max(0, cap * 0.8 - this.payloadMass(p))
      if (top > 1) {
        put('metals', (p.stock.metals ?? 0) + top * 0.5)
        put('polymers', (p.stock.polymers ?? 0) + top * 0.3)
        put('parts', (p.stock.parts ?? 0) + top * 0.2)
      }
    } else if (kind === 'people') {
      p.colonists = Math.min(room, sh.stasis, this.tier.lander.passengers, nightRoom(this, base))
      put('food', 0.5); put('oxygen', 0.5)
    } else if (kind === 'life') {
      const r = base.rates
      for (const k of ['oxygen', 'water', 'food'] as (keyof Stock)[]) if (r.net[k] < 0) put(k, Math.ceil(-r.net[k] * 60 * 2) / 2)
      if (!Object.keys(p.stock).length) { put('food', 3); put('oxygen', 3); put('water', 8) }
      put('parts', 1)
    } else if (kind === 'robots') {
      p.robots = Math.min(sh.robots, 8)
      put('parts', 1.5)
    } else if (kind === 'embryos') {
      p.embryos = Math.min(sh.embryos, 2000)
      p.robots = Math.min(sh.robots, 4)
      put('parts', 3)
    }
    // Round to half tonnes and keep within the lander's payload.
    for (const k of STOCK_KEYS) if (p.stock[k] !== undefined) {
      p.stock[k] = Math.round((p.stock[k] ?? 0) * 2) / 2
      if (!p.stock[k]) delete p.stock[k]
    }
    // Trim the biggest item half a tonne at a time until the lander can lift it.
    while (this.payloadMass(p) > cap + 1e-6) {
      let big: keyof Stock | null = null
      for (const k of STOCK_KEYS) if ((p.stock[k] ?? 0) > 0 && (!big || (p.stock[k] ?? 0) > (p.stock[big] ?? 0))) big = k
      if (big) { p.stock[big] = (p.stock[big] ?? 0) - 0.5; if (!p.stock[big]) delete p.stock[big] }
      else if (p.robots > 0) p.robots--
      else if (p.embryos > 0) p.embryos = Math.max(0, p.embryos - 500)
      else break
    }
    return p
  }

  /** Open requests in the player's order (life support first, then as ranked). */
  requestQueue(): SupplyRequest[] {
    return [...(this.state.requests ?? [])].sort((a, b) => (a.priority ?? a.t) - (b.priority ?? b.t))
  }

  /** Move a request up (-1) or down (+1) the queue. */
  moveRequest(id: number, dir: -1 | 1): void {
    const q = this.requestQueue()
    const i = q.findIndex(r => r.id === id)
    const j = i + dir
    if (i < 0 || j < 0 || j >= q.length) return
    q.forEach((r, k) => (r.priority = k))
    q[i].priority = j
    q[j].priority = i
  }

  /** Close a request: 'sent' (supplies on the way), 'later' (ask again soon) or 'no'. */
  resolveRequest(id: number, how: 'sent' | 'later' | 'no'): void {
    const s = this.state
    const r = s.requests?.find(x => x.id === id)
    if (!r) return
    s.requests = s.requests!.filter(x => x !== r)
    const quietSols = how === 'sent' ? 4 : how === 'later' ? 3 : 15
    s.requestQuiet ??= {}
    s.requestQuiet[`${r.baseId}:${r.kind}`] = s.t + quietSols * this.solSeconds
    // A hand-run base starts the delivered buildings when the cargo lands; an
    // autonomous one decides for itself.
    const base = s.bases.find(b => b.id === r.baseId)
    if (base) {
      // The outpost remembers how its requests were answered.
      if (how === 'sent') {
        shiftTrust(this, base, r.kind === 'life' ? 10 : 5, `方舟答應了「${r.title}」`)
        if (r.kind === 'life') remember(this, base, 1, `上次我們缺${r.title.replace(/^請求/, '')}，方舟馬上送了下來`)
      } else if (how === 'no') {
        shiftTrust(this, base, r.kind === 'life' ? -15 : -6, `方舟拒絕了「${r.title}」`)
        remember(this, base, -1, `上次我們請求${r.title}，方舟一口回絕`)
      } else shiftTrust(this, base, -1, `「${r.title}」被延後`)
    }
    if (how === 'sent' && base && !this.isAuto(base)) for (const b of this.coverable(base, r.forBuildings)) this.planBuilding(r.baseId, b)
  }

  /**
   * Ark fuel warning lines. `trip` is an empty lander round trip to the outpost
   * best placed to send fuel back up. `early` (a quarter of the tanks, at least
   * ten such trips) leaves time to set up fuel runs; under `last` (two trips) a
   * landing that is not a fuel run may leave every lander parked aboard with
   * nothing to fly on.
   */
  arkFuelLines(): { early: number; last: number; trip: number; base?: BaseState } {
    const s = this.state
    const pads = s.bases.filter(b => this.hasBuilding(b, 'pad'))
    const base = [...pads].sort((a, b) => b.stock.methalox - a.stock.methalox)[0] ?? s.bases[0]
    if (!base) return { early: 0, last: 0, trip: 0 }
    const trip = this.landerEstimate(base.col, base.row, 0).total
    const cap = this.caps().methaloxT
    // Small hydrogen tanks on a gravity-well world hold only a few trips: warn at a quarter, not from the start.
    const early = this.planet.landerFuelMul ? Math.max(0.25 * cap, Math.min(10 * trip, 0.4 * cap)) : Math.max(0.25 * cap, 10 * trip)
    return { early, last: 2 * trip, trip, base }
  }

  /** Warn when the ark's tanks drop under each line, once per line; re-arm as they recover. */
  private checkArkFuel(): void {
    const s = this.state
    if (s.ship.landed || !s.bases.length) return
    const { early, last, trip, base } = this.arkFuelLines()
    if (!base || trip <= 0) return
    const fuel = s.ship.stock.methalox
    let shown = s.fuelWarn ?? 0
    if (shown >= 2 && fuel > last * 1.5) shown = 1
    if (shown >= 1 && fuel > early * 1.2) shown = 0
    s.fuelWarn = shown
    const level = fuel < last ? 2 : fuel < early ? 1 : 0
    if (level <= shown || s.events?.some(e => e.defId === 'ark_fuel')) return
    s.fuelWarn = level
    startFuelWarning(this, base, level, trip)
  }

  private stepGovernors(): void {
    const s = this.state
    this.checkArkFuel()
    stepBudget(this)
    stepUnlocks(this)
    for (const b of s.bases) {
      // A landed ark wakes its sleepers as the base can take them, twice a sol.
      if (b.stasis && !b.wakePaused && s.t >= (b.nextWakeT ?? 0)) {
        b.nextWakeT = s.t + this.solSeconds * 0.5
        this.wakeGround(b)
      }
      // Planned buildings start as soon as their materials are on hand.
      if (b.plan?.length) {
        for (const id of [...b.plan]) {
          if (!this.canBuild(b, id)) {
            this.queueBuilding(b.id, id)
            b.plan = b.plan.filter(x => x !== id)
          }
        }
      }
      // Still putting the outpost up: no events, proposals or requests until it stands.
      if (b.setup || s.t < (b.nextAutoT ?? 0)) continue
      // Out of contact the base keeps working, but its reports and questions wait for the next pass.
      if (!inContact(this, b)) continue
      b.nextAutoT = s.t + this.solSeconds * 0.5
      if (startNightWarning(this, b)) { /* the sun is about to set on them */ } else if (reformDue(this, b) && startReform(this, b)) { /* they have a proposal to make */ } else if (moveDue(this, b) && startMoveout(this, b)) { /* some want to live elsewhere */ } else if (!startFollowup(this, b)) maybeStartEvent(this, b, b.lastReportT === undefined ? 1 : (s.t - b.lastReportT) / (this.solSeconds * 0.5))
      b.lastReportT = s.t
      if (!this.isAuto(b)) continue
      const advice = baseAdvice(this, b)
      const queued = b.buildings.filter(x => !x.done).length
      // Keep every crew busy, plus one job waiting.
      if (queued < this.buildCrews(b) + 1) {
        const buildable = advice.filter(a => a.build && !this.canBuild(b, a.build))
        const pick = buildable[0]
        if (pick?.build) {
          const def = this.buildingDef(pick.build)
          if (b.askBuild !== false && this.stopOnDecisions) {
            // The manager brings the plan to the player (with alternatives).
            proposeBuilding(this, b, pick.build, pick.why, buildable.slice(1, 3).map(a => a.build!))
          } else if (this.queueBuilding(b.id, pick.build, true).ok) {
            this.log('info', `「${b.name}」${this.manager(b)?.name ?? ''}決定建造${def.name}：${pick.why}`, { to: `b:${b.id}`, say: `我決定建造${def.name}：${pick.why}` })
          }
        }
      }
      for (const a of advice) if (a.transport && this.raiseRequest(b, a.transport, a.text, a.why, a.waitingIds ?? [])) break
    }
  }

  /** Returns true if the base has (or already had) this request open. */
  private raiseRequest(b: BaseState, kind: RequestKind, title: string, why: string, forBuildings: string[]): boolean {
    const s = this.state
    s.requests ??= []
    if (s.ship.landed) return false
    if (s.requests.some(r => r.baseId === b.id)) return true
    if ((s.requestQuiet?.[`${b.id}:${kind}`] ?? 0) > s.t) return false
    // Neighbours on the road network can cover building materials: wait for the convoys instead of the ship.
    if (kind === 'build' && forBuildings.length && this.networkCovers(b, forBuildings)) {
      b.plan ??= []
      const add = forBuildings.filter(id => !b.plan!.includes(id))
      if (add.length) {
        b.plan.push(...add)
        this.log('info', `「${b.name}」改從路線相連的哨站調度建材，等材料到齊後開工：${add.map(id => this.buildingDef(id).name).join('、')}。`, { to: `b:${b.id}`, say: `建材我改從路線相連的哨站調度，等材料到齊就開工：${add.map(id => this.buildingDef(id).name).join('、')}。` })
      }
      return true
    }
    // Something already on the way to this base: wait for it first.
    if (s.missions.some(m => m.kind === 'transport' && m.baseId === b.id && m.phase === 'descent')) return true
    // Can the ship even afford a landing? (A fuel run is cheap: the lander goes down empty.)
    const est = this.landerEstimate(b.col, b.row, kind === 'fuel' ? 0 : 10)
    if (s.ship.stock.methalox < est.descentProp + (est.groundRefuel ? 0 : est.ascentProp)) return false
    if (kind === 'fuel') {
      if (this.landersFree() < 1 || this.fuelRunGain(b) < FUEL_RUN_MIN_GAIN) return false
    } else if (s.ship.stock.methalox < 150 && kind !== 'life') return false // keep fuel for a fuel run
    const p = this.suggestTransport(b, kind, forBuildings)
    if (kind !== 'fuel' && this.payloadMass(p) <= 0 && p.colonists === 0) return false
    if (kind === 'people' && p.colonists < 6) return false
    const urgent = kind === 'life'
    const prio = s.requests.reduce((a, x) => Math.max(a, x.priority ?? 0), 0) + 1
    const r: SupplyRequest = { id: s.nextId++, baseId: b.id, kind, title, why, forBuildings, t: s.t, priority: urgent ? -prio : prio }
    s.requests.push(r)
    // Inside the outpost's share of the budget nobody needs to be asked.
    if (takeOn(this, b, r)) return true
    this.log('warn', `「${b.name}」向方舟號提出請求：${title}。`)
    if (s.requestPopups !== false || urgent) this.interrupted = true
    this.onEvent('request', r)
    return true
  }

  /** Can bases linked by working routes spare what these buildings still need? */
  networkCovers(b: BaseState, defIds: string[]): boolean {
    const links = linkedBases(this, b).filter(x => !routeBetween(this, b.id, x.id)?.cut)
    if (!links.length) return false
    const need = this.shortfall(b, [...(b.plan ?? []), ...defIds])
    if (Object.keys(need.items).some(k => (need.items[k] ?? 0) > 0)) return false
    for (const k of Object.keys(need.stock) as (keyof Stock)[]) {
      const spare = links.reduce((a, x) => a + Math.max(0, x.stock[k] - keepTarget(this, x, k)), 0)
      if (spare < (need.stock[k] ?? 0)) return false
    }
    return true
  }

  queueBuilding(baseId: number, defId: string, quiet = false, annexId?: number): Result {
    const base = this.state.bases.find(b => b.id === baseId)
    if (!base) return fail('找不到基地。')
    const why = this.canBuild(base, defId, annexId)
    if (why) return fail(why)
    const def = this.buildingDef(defId)
    const plan = def.onSea ? undefined : this.sitePlan(base, defId, annexId)
    const cost = this.buildingCost(def, plan?.metalMul)
    for (const k of Object.keys(cost) as (keyof Stock)[]) base.stock[k] -= cost[k] ?? 0
    if (def.requiresItem) base.items[def.requiresItem] -= 1
    const a = findAnnex(base, annexId)
    const ground = plan ? { x: plan.x, z: plan.z, cls: plan.cls, slopeDeg: plan.slopeDeg, laborMul: plan.laborMul, metalMul: plan.metalMul } : {}
    base.buildings.push({ uid: this.state.nextId++, def: defId, progress: 0, done: false, broken: false, ...(a ? { annex: a.id } : {}), ...ground })
    if (!quiet) this.log('info', `「${base.name}」開始建造${def.name}${a ? `（${annexName(base, a)}）` : ''}。`)
    return ok()
  }

  cancelBuilding(baseId: number, uid: number): Result {
    const base = this.state.bases.find(b => b.id === baseId)
    if (!base) return fail('找不到基地。')
    const b = base.buildings.find(x => x.uid === uid)
    if (!b || b.done) return fail('只能取消尚未完工的建築。')
    if (base.setup?.kit.includes(uid)) return fail('這是登陸套件的一部分，不能取消。')
    const def = this.buildingDef(b.def)
    const cost = this.buildingCost(def, b.metalMul)
    // Refund half of what has not been built.
    for (const k of Object.keys(cost) as (keyof Stock)[]) base.stock[k] += (cost[k] ?? 0) * (1 - b.progress) * 0.5
    if (def.requiresItem) base.items[def.requiresItem] = (base.items[def.requiresItem] ?? 0) + 1
    base.buildings = base.buildings.filter(x => x !== b)
    return ok()
  }

  // ── Ship fabricator ─────────────────────────────────────────────────────

  /** Build a new ark module in orbit (assembly line), or strip one out. */
  queueModule(id: string): Result {
    if (this.state.ship.landed) return fail(this.orbitBlock())
    const sh = this.state.ship
    const d = MODULE_MAP.get(id)
    if (!d || !d.cost) return fail('這種模組不能在軌道上建造。')
    const caps = this.caps()
    if (caps.assembly < 1) return fail('方舟上沒有機械組裝模組。')
    const queued = sh.fabQueue.filter(j => j.kind === 'module').reduce((a, j) => a + (MODULE_MAP.get(j.id)?.slots ?? 0), 0)
    if (caps.slotsUsed + queued + d.slots > caps.slots) return fail(`模組槽不夠（需要 ${d.slots} 格）。`)
    for (const k of Object.keys(d.cost) as (keyof Stock)[]) if (sh.stock[k] < (d.cost[k] ?? 0)) return fail(`飛船${STOCK_NAMES[k]}不足。`)
    if ((sh.items.electronics ?? 0) < (d.electronics ?? 0)) return fail(`需要 ${d.electronics} 組精密電子模組。`)
    for (const k of Object.keys(d.cost) as (keyof Stock)[]) sh.stock[k] -= d.cost[k] ?? 0
    if (d.electronics) sh.items.electronics -= d.electronics
    sh.fabQueue.push({ id, kind: 'module', progress: 0 })
    this.log('info', `開始在軌道上建造「${d.name}」模組。`)
    return ok()
  }

  removeModule(id: string): Result {
    const sh = this.state.ship
    const i = sh.modules.indexOf(id)
    const d = MODULE_MAP.get(id)
    if (i < 0 || !d) return fail('方舟上沒有這個模組。')
    const after = this.planetCaps(shipCaps(sh.modules.filter((_, j) => j !== i)))
    const bulk = BULK_KEYS.reduce((a, k) => a + sh.stock[k], 0)
    if (sh.stasis > after.stasisCap) return fail('拆掉後休眠艙放不下所有休眠者。')
    if (sh.embryos > after.embryoCap) return fail('拆掉後胚胎庫放不下所有胚胎。')
    if (bulk > after.cargoT) return fail(`拆掉後貨艙放不下現有物資（${Math.round(bulk)} / ${Math.round(after.cargoT)} t）。`)
    if (sh.stock.methalox > after.methaloxT) return fail('拆掉後燃料槽裝不下現有甲烷液氧。')
    if (sh.hydrogen > after.hydrogenT) return fail('拆掉後燃料槽裝不下現有液氫。')
    if (sh.landers > after.bays) return fail('拆掉後機庫停不下現有的登陸艇。')
    if (d.line && after[d.line] < 1 && sh.fabQueue.some(j => fabLine(j.kind, j.id) === d.line)) return fail('這條生產線還有工作在排隊。')
    sh.modules.splice(i, 1)
    // Half the materials come back as scrap.
    for (const k of Object.keys(d.cost ?? {}) as (keyof Stock)[]) sh.stock[k] += (d.cost![k] ?? 0) * 0.5
    this.log('info', `拆除「${d.name}」模組，回收一半材料。`, { to: 'ship', who: WHO.eng, say: `「${d.name}」模組拆下來了，回收了一半材料。` })
    return ok()
  }

  /** Queue an overhaul on the assembly line: materials up front, condition back up when it finishes. */
  queueOverhaul(): Result {
    const sh = this.state.ship
    if (sh.landed) return fail('方舟已經降落。')
    if (this.caps().assembly < 1) return fail('方舟上沒有機械組裝模組。')
    if (sh.fabQueue.some(j => j.kind === 'overhaul')) return fail('已經在大修了。')
    if ((sh.condition ?? 1) > 0.95) return fail('船況良好，不需要大修。')
    for (const [k, v] of Object.entries(OVERHAUL.cost) as [keyof Stock, number][]) if (sh.stock[k] < v) return fail(`飛船${STOCK_NAMES[k]}不足（需要 ${v} t）。`)
    if ((sh.items.electronics ?? 0) < OVERHAUL.electronics) return fail(`需要 ${OVERHAUL.electronics} 組精密電子模組。`)
    for (const [k, v] of Object.entries(OVERHAUL.cost) as [keyof Stock, number][]) sh.stock[k] -= v
    sh.items.electronics -= OVERHAUL.electronics
    sh.fabQueue.push({ id: 'overhaul', kind: 'overhaul', progress: 0 })
    this.log('info', '方舟大修排入組裝線。', { to: 'ship', who: WHO.eng, say: `大修排進組裝線了，大約 ${OVERHAUL.buildSols} sol。` })
    return ok()
  }

  queueFab(kind: 'product' | 'facility', id: string): Result {
    const sh = this.state.ship
    const def = kind === 'product' ? this.tier.products.find(p => p.id === id) : this.tier.orbital.find(f => f.id === id)
    if (!def) return fail('未知項目。')
    const el = kind === 'facility' ? this.tier.orbital.find(f => f.id === id)?.electronics ?? 0 : 0
    if ((id === 'telescope' && !unlocked(this, 'telescope'))) return fail('還沒有這項設施。')
    if (id === 'refinery') return fail('高軌加工站在軌道船塢建造。')
    if (kind === 'facility' && (sh.facilities.includes(id) || sh.fabQueue.some(j => j.id === id))) return fail('這項軌道設施已經有了。')
    const caps = this.caps()
    // Landers park in the hangar, and satellites are put together there before release.
    const big = kind === 'facility' && !!this.tier.orbital.find(f => f.id === id)?.shipyard
    if (sh.landed) return fail('方舟已經降落，不能再在軌道上製造。')
    const inHangar = sh.landers + sh.fabQueue.filter(j => j.id === 'lander' || (j.kind === 'facility' && !this.tier.orbital.find(f => f.id === j.id)?.shipyard)).length
    if ((id === 'lander' || (kind === 'facility' && !big)) && inHangar >= caps.bays) return fail(`機庫 ${caps.bays} 個艙位都滿了（登陸艇與組裝中的衛星）。加裝「機庫擴充」可以多兩格。`)
    const line = fabLine(kind, id)
    if (caps[line] < 1) return fail(`方舟上沒有${LINE_NAMES[line]}模組。`)
    for (const k of Object.keys(def.cost) as (keyof Stock)[]) {
      if (sh.stock[k] < (def.cost[k] ?? 0)) return fail(`飛船${STOCK_NAMES[k]}不足。`)
    }
    if ((sh.items.electronics ?? 0) < el) return fail(`需要 ${el} 組精密電子模組。`)
    for (const k of Object.keys(def.cost) as (keyof Stock)[]) sh.stock[k] -= def.cost[k] ?? 0
    if (el) sh.items.electronics -= el
    sh.fabQueue.push({ id, kind, progress: 0 })
    return ok()
  }

  // ── Economy ─────────────────────────────────────────────────────────────

  basePopulation(b: BaseState): number {
    return b.adults + b.children.reduce((a, c) => a + c.count, 0)
  }

  groundPopulation(): number {
    return this.state.bases.reduce((a, b) => a + this.basePopulation(b), 0)
  }

  /** Every living human, frozen or not. */
  totalHumans(): number {
    const s = this.state
    let n = s.ship.crew + s.ship.stasis + this.groundPopulation() + s.bases.reduce((a, b) => a + (b.stasis ?? 0), 0)
    for (const m of s.missions) n += m.payload.colonists + m.payload.crew
    for (const c of s.convoys ?? []) n += c.adults
    return n
  }

  robotEfficiency(): number {
    let e = 1
    for (const id of this.state.ship.facilities) {
      const f = this.tier.orbital.find(o => o.id === id)
      if (f?.robotEfficiency) e *= f.robotEfficiency
    }
    return e
  }

  private stepEconomy(dtSols: number): void {
    const s = this.state
    this.stepShip(dtSols)
    stepCrisis(this, dtSols)
    stepMeteors(this)
    this.stepStorms(dtSols)
    stepOcean(this, dtSols)
    stepWeather(this, dtSols)
    stepLinks(this)
    stepReserve(this)
    stepNetwork(this, dtSols)
    stepAnnexes(this)
    stepRegimes(this, dtSols)
    stepMoving(this, dtSols)
    // Self-sufficient means living without the ark: no life support shipped
    // down, every outpost's air, water and food stores safe for a good while
    // (a dip that the stores ride out doesn't count), and life support powered.
    let allGood = s.bases.length > 0 && !(s.lifeAidT !== undefined && s.t - s.lifeAidT <= dtSols * this.solSeconds)
    for (const b of s.bases) {
      this.computeRates(b, dtSols)
      if (!this.selfSupporting(b)) allGood = false
    }
    stepSetup(this)
    this.stepClimate(dtSols)
    stepRecon(this, dtSols)
    stepRoadRecon(this, dtSols)
    this.stepResearch(dtSols)
    stepLevels(this)
    if (allGood) s.selfSufficientSols += dtSols
    else s.selfSufficientSols = 0
    stepYard(this, dtSols)
    stepMining(this, dtSols)
    stepLiftoff(this)
    stepSaga(this, dtSols)
    this.checkOutcome()
  }

  private stepShip(dt: number): void {
    const s = this.state
    const sh = s.ship
    const T = this.tier
    const stasisKw = T.cargo.find(c => c.id === 'stasis')!.standbyKw
    const embryoKw = T.cargo.find(c => c.id === 'embryo')!.standbyKw
    let use = T.ship.baseLoadKw + sh.stasis * stasisKw + sh.embryos * embryoKw + sh.crew * 3
    const caps = this.caps()
    use += caps.kw
    for (const line of ['print', 'assembly'] as const) {
      if (sh.fabQueue.some(j => fabLine(j.kind, j.id) === line)) {
        for (const id of sh.modules) { const d = MODULE_MAP.get(id); if (d?.line === line) use += d.kwActive ?? 0 }
      }
    }
    for (const id of sh.facilities) use += T.orbital.find(o => o.id === id)?.shipPower ?? 0
    const gen = sh.reactorYears > 0 ? T.ship.reactorKw * reactorFactor(this) : 0
    sh.powerGen = gen
    sh.powerUse = use
    if (sh.landed) return
    if (sh.reactorYears > 0) {
      const load = Math.max(0.2, Math.min(1, use / T.ship.reactorKw))
      sh.reactorYears = Math.max(0, sh.reactorYears - load * dt * (this.planet.dayHours / 24) / 365.25)
      if (sh.reactorYears === 0) this.log('bad', '反應爐燃料耗盡！飛船全面斷電。', { to: 'ship', who: WHO.eng })
    }
    const powered = gen >= use
    // Crew life support (oxygen and water recycled at ~95%).
    if (sh.crew > 0) {
      const food = sh.crew * PERSON.food * dt
      if (sh.stock.food >= food) sh.stock.food -= food
      else {
        sh.stock.food = 0
        this.kill('ship', 0.05 * dt * (caps.medical ? 0.5 : 1), '方舟存糧耗盡')
      }
      sh.stock.oxygen = Math.max(0, sh.stock.oxygen - sh.crew * PERSON.oxygen * 0.05 * dt)
      sh.stock.water = Math.max(0, sh.stock.water - sh.crew * PERSON.water * 0.05 * dt)
      sh.crewDose += T.ship.crewDose * caps.doseMul * doseFactor(this) * dt
      if (!powered) this.kill('ship', 0.2 * dt * (caps.medical ? 0.5 : 1), '電力不足，生命維持失效')
    }
    // Farm modules grow food from water and light.
    if (powered && caps.food > 0 && sh.stock.water >= caps.water * dt) {
      sh.stock.water -= caps.water * dt
      sh.stock.food += caps.food * dt
    }
    if (!powered && sh.stasis > 0) {
      const lost = Math.ceil(sh.stasis * Math.min(1, 0.3 * dt))
      sh.stasis -= lost
      this.log('bad', `電力不足，${lost} 個休眠艙失效。`, { to: 'ship', who: WHO.med, merge: 'stasis-power' })
    }
    // Rare pod failures over a long wait.
    if (sh.stasis > 0 && this.rng.chance(0.002 * dt)) {
      sh.stasis--
      this.log('warn', '一個休眠艙發生故障，艙內人員死亡。', { to: 'ship', who: WHO.med, say: '一個休眠艙故障了，艙裡的人沒能救回來。' })
    }
    // Fab lines: each runs the first job queued for it; more modules, faster.
    if (powered) {
      for (const line of ['print', 'assembly'] as const) {
        const job = sh.fabQueue.find(j => fabLine(j.kind, j.id) === line)
        if (!job || caps[line] < 1) continue
        const def = job.kind === 'overhaul' ? OVERHAUL : job.kind === 'product' ? T.products.find(p => p.id === job.id) : job.kind === 'facility' ? T.orbital.find(f => f.id === job.id) : MODULE_MAP.get(job.id)
        const sols = def ? (def as { buildSols?: number }).buildSols ?? 10 : 0
        if (!def) { sh.fabQueue = sh.fabQueue.filter(j => j !== job); continue }
        const speed = caps[line] * fabFactor(this)
        if (job.progress === 0) this.say('ship', `${LINE_NAMES[line]}開工：${def.name}，大約 ${(sols / speed).toFixed(1)} sol。`, { who: WHO.eng })
        job.progress += dt * speed / sols
        if (job.progress < 1) continue
        sh.fabQueue = sh.fabQueue.filter(j => j !== job)
        if (job.kind === 'overhaul') {
          sh.condition = Math.min(1, (sh.condition ?? 1) + OVERHAUL.gain)
          this.log('good', `方舟大修完成，船況回到 ${Math.round(sh.condition * 100)}%。`, { to: 'ship', who: WHO.eng, say: `大修做完了，換掉了一批疲勞的管線和密封件。船況回到 ${Math.round(sh.condition * 100)}%。` })
        } else if (job.kind === 'product') {
          const y = (def as typeof T.products[number]).yields
          sh.probes += y.probes ?? 0
          sh.robots += y.robots ?? 0
          sh.outpostKits += y.outpostKits ?? 0
          sh.landers += y.landers ?? 0
          for (const [k, v] of Object.entries(y.items ?? {})) sh.items[k] = (sh.items[k] ?? 0) + v
          for (const [k, v] of Object.entries(y.stock ?? {})) sh.stock[k as keyof Stock] += v ?? 0
          if (!y.stock) this.log('good', `${LINE_NAMES[line]}完成：${def.name}。`, { to: 'ship', who: WHO.eng })
          else this.say('ship', `${LINE_NAMES[line]}完成：${def.name}。`, { who: WHO.eng })
        } else if (job.kind === 'facility') {
          sh.facilities.push(job.id)
          if ((def as { shipyard?: boolean }).shipyard) createYard(this)
          this.onEvent('facility', job.id)
          this.log('good', `${LINE_NAMES[line]}完成：${def.name}。`, { to: 'ship', who: WHO.eng, say: `${def.name}組裝完成，已經釋放到軌道上。` })
        } else {
          const d = MODULE_MAP.get(job.id)!
          sh.modules.push(job.id)
          sh.landers += d.landers ?? 0
          this.onEvent('module', job.id)
          this.log('good', `新模組「${d.name}」已裝上${T.ship.name}。`, { to: 'ship', who: WHO.eng, say: `「${d.name}」模組裝上去了，線路接通，可以使用。` })
        }
      }
    }
  }

  private kill(where: 'ship' | BaseState, rate: number, cause: string): void {
    if (where === 'ship') {
      const n = this.binomial(this.state.ship.crew, Math.min(1, rate))
      if (n > 0) {
        this.state.ship.crew -= n
        this.lossCause.set('ship', cause)
        this.log('bad', `${n} 名船員死亡，原因：${cause}。`, { to: 'ship', who: WHO.med, say: `${n} 名船員走了……原因是${cause}。` })
      }
      return
    }
    this.lose(where, this.binomial(where.adults, Math.min(1, rate)), cause)
    for (const c of where.children) {
      const k = this.binomial(c.count, Math.min(1, rate))
      c.count -= k
    }
    where.children = where.children.filter(c => c.count > 0)
  }

  /** `n` adults of an outpost die. */
  lose(where: BaseState, n: number, cause: string): void {
    if (n > 0) {
      where.adults -= n
      crisisLoss(this, where, 'deaths', n)
      this.lossCause.set(`b${where.id}`, cause)
      shiftTrust(this, where, -Math.min(10, 2 * n), `有人死於${cause}`)
      this.addLaborMod(where, 0.92, 3, '哀悼')
      this.log('bad', `「${where.name}」有 ${n} 人死亡，原因：${cause}。`, { to: `b:${where.id}`, say: `我們失去了 ${n} 個人……原因是${cause}。` })
    }
  }

  /** One adult at an outpost may die in an accident (`expected` = deaths to expect over this step, well below 1). */
  accident(b: BaseState, expected: number, cause: string): void {
    if (b.adults > 1 && this.rng.chance(Math.min(1, expected))) this.lose(b, 1, cause)
  }

  /** Sample a binomial count cheaply. */
  private binomial(n: number, p: number): number {
    if (n <= 0 || p <= 0) return 0
    const mean = n * p
    if (n < 40) {
      let k = 0
      for (let i = 0; i < n; i++) if (this.rng.chance(p)) k++
      return k
    }
    const sd = Math.sqrt(mean * (1 - p))
    return Math.max(0, Math.min(n, Math.round(mean + sd * this.rng.gauss())))
  }

  /** How much a building's site gives it: ice, metal, carbon or ocean heat under a thin shell (with finds there). `wx`: today's rivers and wind; without it, an average day. */
  groundFactor(d: BuildingDef, site: { col: number; row: number }, wx?: { river: number; turbine: number }): number {
    const st = this.tile(site.col, site.row)
    const dry = this.planet.dryFloor ?? 0.2
    switch (d.scalesWith) {
      case 'ice': return localGain(this, 'ice') * (dry + 1.3 * st.ice * (d.deep ? 1 : Math.min(1, 8 / Math.max(1, st.iceDepthM)))) * findMul(this, site.col, site.row, 'ice')
      case 'metal': return (0.2 + 1.3 * st.metal) * findMul(this, site.col, site.row, 'metal')
      case 'carbon': return (dry + 1.3 * (st.carbon ?? 0.5)) * findMul(this, site.col, site.row, 'carbon')
      case 'heat': return this.terrain.ocean ? warmth(this, site) : 0.2 + 1.3 * (st.heat ?? 0)
      // Rain swells the rivers: a storm overhead runs the turbines harder.
      case 'flow': return (0.15 + 1.3 * (st.flow ?? 0)) * (this.stormOver(site.col, site.row) ? 1.5 : wx ? wx.river : 1)
      // A gale is past the turbines' cut-out speed: most of them feather and stop.
      case 'wind': return localGain(this, 'wind') * (0.25 + 1.1 * (st.wind ?? 0)) * (this.stormOver(site.col, site.row) ? 0.4 : wx ? wx.turbine : 1)
      default: return 1
    }
  }

  /** The borehole melts its way down; when it breaks through, the ocean is open to this outpost. */
  private drill(b: BaseState, d: BuildingDef, work: number): void {
    if (b.ocean) return
    const shell = this.tile(b.col, b.row).shellKm ?? 20
    const was = b.boreKm ?? 0
    b.boreKm = Math.min(shell, was + (d.drillKmPerSol ?? 0) * work)
    const mark = (km: number) => Math.floor(km / 2)
    if (b.boreKm >= shell - 1e-9) {
      b.ocean = true
      const first = !this.state.ocean
      this.state.ocean ??= { t: this.state.t, baseId: b.id }
      this.log('good', `「${b.name}」的鑽孔在 ${shell.toFixed(1)} km 深處觸及海洋${first ? '，這是人類第一次碰到這顆星球的海水' : ''}。`, {
        to: `b:${b.id}`, who: WHO.drill, say: `熔冰頭突破了！${shell.toFixed(1)} km 下面是液態海水。${first ? '水樣正在送上來分析。' : ''}`,
      })
      if (first) startOceanEvent(this, b)
      this.onEvent('ocean', { base: b })
    } else if (mark(b.boreKm) > mark(was)) {
      this.say(`b:${b.id}`, `鑽孔已經熔到 ${b.boreKm.toFixed(1)} km，離海洋還有約 ${(shell - b.boreKm).toFixed(1)} km。`, { who: WHO.drill })
    }
  }

  /** What one adult at an outpost uses up a sol, t: water and air go round further once recycling is worked out. */
  personUse(k: 'food' | 'oxygen' | 'water'): number {
    return PERSON[k] * (k !== 'food' && studied(this, 'loop') ? 0.85 : 1)
  }

  /** Life-support power per person here, kW: more where cold air carries the heat off. */
  get personKw(): number {
    return PERSON.powerKw * (this.planet.lifePowerMul ?? 1)
  }

  /** Life-support power per person at a base: a cave (lava tube, karst) keeps the wind off, halving the extra heating. */
  personKwAt(b: BaseState): number {
    const extra = (this.planet.lifePowerMul ?? 1) - 1
    const cave = !this.terrain.ocean && findAt(this, b.col, b.row)?.kind === 'lavaTube'
    return PERSON.powerKw * (1 + (cave ? extra / 2 : extra)) * crisisLifePower(this) * localGain(this, 'life')
  }

  /** Text written for Arden, in this world's words. */
  loc(text: string): string {
    const said = localize(this.planet, text)
    const gen = this.state.agi?.gen ?? 1
    return gen > 1 ? said.replaceAll(AGI_NAME, agiLineName(gen)) : said
  }

  /** Research topics that mean something on this world, as named there. */
  researchList(): { at: number; id: string; name: string; effect: string }[] {
    return RESEARCH.filter(r => r.id === 'dustShield' ? panelsSoil(this) : r.id !== 'waveForecast' || this.terrain.ocean).map(r => {
      const effect = (!this.hasStorms && NO_STORMS[r.id]) || r.effect
      return { ...r, name: this.loc(r.name), effect: this.loc(effect) }
    })
  }

  /** Has this world air enough for dust storms (or their like)? */
  get hasStorms(): boolean {
    return this.planet.dustStormChance > 0
  }

  /** Is a region under a storm, or the whole world under the crisis's? */
  stormOver(col: number, row: number): boolean {
    return this.stormPreview || crisisOvercast(this) || this.tileInStorm(col, row)
  }

  /**
   * Share of the star's full light a panel gets here on an average day, storms and crisis included (everyday
   * weather comes on top: see computeRates). Where nights last many sols, it is the figure while the sun is up.
   */
  solarFactor(base: { col: number; row: number }): { factor: number; inStorm: boolean } {
    const { lat, lon } = Terrain.center(base.col, base.row)
    let boost = 0
    for (const id of this.state.ship.facilities) boost += this.tier.orbital.find(o => o.id === id)?.solarBoost ?? 0
    // A dimmed star or an ash-filled sky.
    const sky = crisisSolar(this)
    const inStorm = this.stormOver(base.col, base.row)
    const mul = this.planet.storms?.solarMul ?? 0.2
    const dust = inStorm ? mul : 1
    // Tidally locked: no night, the star always at the same height. Panels tilt to face it,
    // but near the horizon the long path through the air eats the light.
    if (this.planet.tidalLock) {
      const sun = this.terrain.sunAtLatLon(lat, lon)
      const f = this.planet.insolation * 0.75 * clamp01(sun + 0.03) ** 0.8 * Math.min(1, 0.4 + 3 * Math.max(0, sun)) * dust * (1 + boost) * sky
      return { factor: f, inStorm }
    }
    // No air to dim a low sun, and masts that follow it: full output from sunrise to sunset at any latitude.
    if (hasLongNight(this)) return { factor: this.planet.insolation * TRACKING * dust * (1 + boost) * sky, inStorm }
    // Day/night and sun-angle average ≈ 0.32·cos(lat).
    const f = this.planet.insolation * 0.32 * Math.max(0.05, Math.cos(lat)) * dust * (1 + boost) * sky
    return { factor: f, inStorm }
  }

  /** Recompute a base's rates and, when dtSols > 0, apply one step. */
  computeRates(b: BaseState, dtSols: number): void {
    const s = this.state
    const tr = this.tile(b.col, b.row)
    const pol = policyFx(this, b)
    const shelter = sheltering(this, b)
    // Facilities out in a storm-bound hinterland region stand idle with the hauling.
    const done = b.buildings.filter(x => x.done && !x.broken && !((x.downUntil ?? 0) > s.t) && !findAnnex(b, x.annex)?.cut && !((shelter || b.sea?.move) && !runsInShelter(this, x)))
    const defs = done.map(x => this.buildingDef(x.def))
    const loss = haulLoss(this, b)

    // Staffing.
    // Without the ark's AGI to think for them, robots fall back on their own local models (and a relay satellite is no help).
    const link = agiFraction(this, b)
    const offline = pol.offline ?? OFFLINE_ROBOT_EFF
    const robotEff = pol.robots * (offline + (this.robotEfficiency() - offline) * link)
    const staffNeed = defs.reduce((a, d) => a + d.staff, 0)
    const humanNeed = defs.filter(d => d.humanOnly).reduce((a, d) => a + d.staff, 0)
    const workers = b.adults + b.robots
    const staffRatio = staffNeed === 0 ? 1 : Math.min(1, workers / staffNeed, humanNeed > 0 ? b.adults / humanNeed : 1)
    const freeHumans = Math.max(0, b.adults - staffNeed * staffRatio)
    const freeRobots = Math.max(0, b.robots - Math.max(0, staffNeed * staffRatio - b.adults))
    b.mods = b.mods?.filter(m => m.until > s.t)
    // The landed ark's pod bays are pressurised living space too (those not still holding sleepers).
    const arkRoom = b.ark && defs.some(d => d.id === 'arkhull') ? Math.max(0, this.caps().stasisCap - (b.stasis ?? 0)) : 0
    // Until the core stands, the team sleeps in what it came in: room for as many as the core will hold.
    const housingNow = Math.max(b.setup ? this.tier.outpostKit.housing : 0, defs.reduce((a, d) => a + (d.housing ?? 0), 0) + arkRoom)
    const crowd = housingNow > 0 ? Math.max(0, (b.adults + b.children.reduce((a, c) => a + c.count, 0)) / housingNow - 1) : 0
    // Crowding wears people down: up to −30% work at the limit.
    const laborMul = (b.mods ?? []).reduce((a, m) => a * m.laborMul, 1) * (1 - Math.min(0.3, crowd * 0.6)) * networkLaborMul(this, b) * trustLaborMul(this, b)
      * pol.labor * (b.lasting ?? []).reduce((a, x) => a * (x.labor ?? 1), 1) * (shelter ? 0.4 : 1)
    // Sitting out a long night in one hab (sim/events.ts long_night).
    const huddled = (b.huddle ?? 0) > s.t
    // Today's weather. Judging how an outpost would get through a crisis goes by an average day.
    const wxAt = (site: { col: number; row: number }) => (this.crisisPreview || this.stormPreview ? AVERAGE : weatherAt(this, site.col, site.row))
    const wx = wxAt(b)
    const next = nextRuns(this, b) ? SITE_GAIN : 1
    const labor = next * (freeHumans * HUMAN_LABOR * this.humanLaborMul() + freeRobots * ROBOT.labor * robotEff) * laborMul * seaWork(this, b) * wx.work * (huddled ? HUDDLE.labor : 1)

    // Power.
    const { factor: open, inStorm } = this.solarFactor(b)
    const clean = 1 - soiling(b)
    const solar = open * wx.solar * clean
    // `avg`: the same plants on an average day, so nobody builds a power plant because of one cloudy afternoon.
    let gen = 0, avg = 0, soiled = 0, indUse = 0
    // Nights many sols long: panels follow the hour, and only what doesn't need the sun counts after dark.
    const phase = hasLongNight(this) ? sunPhase(this, b) : undefined
    const myLit = tr.lit ?? 0.5
    let sunny = 0
    const store = { kw: 0, mwh: 0, efficiency: 0.4, charge: b.charge ?? 0 }
    for (let i = 0; i < defs.length; i++) {
      const d = defs[i]
      const site = buildingSite(b, done[i])
      if (d.solarPeakKw) {
        const kw = site.annex
          ? d.solarPeakKw * this.solarFactor(site).factor * (specialtyFor(this.tile(site.col, site.row), Terrain.center(site.col, site.row).lat).bonus[d.id] ?? 1) * (1 - loss)
          : d.solarPeakKw * open * specialtyMul(this, b, d.id)
        const lit = kw * (site.annex ? wxAt(site).solar : wx.solar) * (phase ? (site.annex ? sunPhase(this, site) : phase).light : 1)
        gen += lit * clean
        soiled += lit * (1 - clean)
        const usual = kw * climateAt(this, site.col, site.row).solar
        avg += usual
        // A hinterland ridge that is lit longer than the outpost feeds it through part of the night.
        const late = site.annex ? clamp01(((this.tile(site.col, site.row).lit ?? 0.5) - myLit) / Math.max(0.05, 1 - myLit)) : 0
        sunny += usual * (1 - late)
      }
      if (d.power > 0) {
        const kw = d.power * (d.staff > 0 ? staffRatio : 1) * (scalesPower(d) && site.annex ? 1 - loss : 1) * crisisPower(this, d)
        const now = site.annex ? wxAt(site) : wx
        // Turbines without a site rating (dense, even air) still turn with today's wind.
        gen += kw * (scalesPower(d) ? this.groundFactor(d, site, now) : d.id === 'wind' ? now.turbine * localGain(this, 'wind') : 1)
        avg += kw * (scalesPower(d) ? this.groundFactor(d, site) : 1)
      }
      if (d.power < 0) indUse += -d.power
      if (d.storage) { store.kw += d.storage.kw; store.mwh += d.storage.mwh; store.efficiency = d.storage.efficiency }
    }
    if (defs.some(d => d.rectenna)) {
      let beam = 0
      if (!s.ship.landed) for (const id of s.ship.facilities) beam += this.tier.orbital.find(o => o.id === id)?.beamedPowerKw ?? 0
      const receivers = s.bases.filter(x => x.buildings.some(y => y.done && this.buildingDef(y.def).rectenna)).length
      if (s.ship.powerGen >= s.ship.powerUse) { gen += beam / Math.max(1, receivers); avg += beam / Math.max(1, receivers) }
    }
    // The landed ark's reactor: the colony's biggest power plant, burning the fuel it has left.
    if (b.ark && s.ship.landed?.baseId === b.id && s.ship.reactorYears > 0) {
      const kw = this.tier.ship.reactorKw * reactorFactor(this)
      gen += kw
      avg += kw
      const load = Math.max(0.2, Math.min(1, (indUse + this.basePopulation(b) * this.personKw) / kw))
      s.ship.reactorYears = Math.max(0, s.ship.reactorYears - load * dtSols * (this.planet.dayHours / 24) / 365.25)
      s.ship.powerGen = kw
      s.ship.powerUse = Math.min(kw, indUse + this.basePopulation(b) * this.personKw)
    }
    // Power lines along the convoy routes (tidally locked worlds): what came in, less what went out.
    const lineKw = powerLinkKw(this, b)
    gen = Math.max(0, gen + lineKw)
    avg = Math.max(0, avg + lineKw)
    // Batteries charged on good days carry an outpost through half of an ordinary bad one (not a storm, nor dirty panels).
    if (!inStorm && !phase) gen += BATTERY_SHARE * Math.max(0, avg - gen - soiled)
    const pop = this.basePopulation(b)
    // Sleepers in pods on the ground (a landed ark) draw standby power: their life support too.
    const podKw = (b.stasis ?? 0) * (this.tier.cargo.find(c => c.id === 'stasis')?.standbyKw ?? 0)
    const lifeUse = (pop * this.personKwAt(b) * wx.heat + b.robots * ROBOT.powerKw) * (huddled ? HUDDLE.power : 1) + podKw
    // ... and what it came in keeps them alive (and, at sea, in place).
    if (b.setup) { const kw = lifeUse + seaLoadKw(this, b); gen += kw; avg += kw }
    let power: Balance | undefined
    if (phase) {
      power = balancePower(phase, gen, Math.max(0, avg - sunny), sunny, { life: lifeUse, industry: indUse }, store, dtSols * this.planet.dayHours)
      // Getting ready for a crisis: it is long enough to bring a night with it.
      gen = this.crisisPreview ? Math.min(power.night, power.day) : power.gen
      if (dtSols > 0) b.charge = store.mwh > 0 ? power.charge : undefined
    }
    // A floating outpost holds its place before it works; its batteries bridge short gaps in both.
    const hold = holdPower(this, b, gen, lifeUse, dtSols)
    const lifeRatio = lifeUse === 0 ? 1 : Math.min(1, (gen + hold.bridge) / lifeUse)
    const industry = (kw: number) => (indUse === 0 ? 1 : clamp01((kw - lifeUse - hold.want) / indUse))
    const indRatio = industry(gen)
    const opRatio = indRatio * staffRatio
    // Over a whole day and night: what the outpost lives by, whatever the hour.
    const usualOp = power ? staffRatio * ((phase!.daySols * industry(power.day) + phase!.nightSols * industry(power.dark)) / (phase!.daySols + phase!.nightSols)) : opRatio

    // Production.
    const net = emptyStock()
    // The same over a whole day and night (the same thing where nights are short).
    const usual = power ? emptyStock() : net
    const tox = tr.toxicity * (s.unlocked.includes('perchlorate') ? 0.2 : 1)
    const works = new Map<string, number>()
    let goods = 0
    for (let i = 0; i < defs.length; i++) {
      const d = defs[i]
      // Hinterland facilities work their own region's ground, and lose a little on the haul back.
      const site = buildingSite(b, done[i])
      const st = site.annex ? this.tile(site.col, site.row) : tr
      const spMul = site.annex ? specialtyFor(st, Terrain.center(site.col, site.row).lat).bonus[d.id] ?? 1 : specialtyMul(this, b, d.id)
      const runs = d.staff > 0 || d.power < 0
      let m = spMul * (site.annex ? 1 - loss : 1)
      // Working rules: longer shifts or fewer safety stops get more out of staffed plants.
      if (d.staff > 0) m *= pol.output * next
      for (const l of b.lasting ?? []) m *= d.scalesWith === 'ice' ? l.water ?? 1 : d.scalesWith === 'metal' ? l.metals ?? 1 : 1
      if (d.scalesWith && !scalesPower(d)) m *= this.groundFactor(d, site)
      if (d.drillKmPerSol && dtSols > 0) this.drill(b, d, m * opRatio * dtSols)
      if (d.needsOcean) m *= !b.ocean || s.ocean?.choice === 'protect' ? 0 : s.ocean?.choice === 'study' ? 0.6 : 1
      if (d.id === 'chem') m *= localGain(this, 'chem')
      if (d.id === 'seawater') m *= localGain(this, 'ocean')
      if (d.id === 'greenhouse' || d.id === 'chem') m *= 1 - 0.4 * tox
      if (d.id === 'greenhouse' && s.unlocked.includes('agronomy')) m *= 1.4
      let f = m * (runs ? opRatio : 1)
      if (d.robotSols || d.makesItems) works.set(d.id, (works.get(d.id) ?? 0) + f)
      // Inputs limit outputs.
      if (d.consumes && dtSols > 0) {
        for (const k of Object.keys(d.consumes) as (keyof Stock)[]) {
          const need = (d.consumes[k] ?? 0) * f * dtSols
          if (need > 0 && b.stock[k] < need) { f *= b.stock[k] / need; m *= b.stock[k] / need }
        }
      }
      if (power) {
        const mean = m * (runs ? usualOp : 1)
        for (const k of Object.keys(d.consumes ?? {}) as (keyof Stock)[]) usual[k] -= (d.consumes![k] ?? 0) * mean
        for (const k of Object.keys(d.produces ?? {}) as (keyof Stock)[]) usual[k] += (d.produces![k] ?? 0) * mean
      }
      if (d.makesGoods) goods += d.makesGoods * f
      if (d.consumes) for (const k of Object.keys(d.consumes) as (keyof Stock)[]) net[k] -= (d.consumes[k] ?? 0) * f
      if (d.produces) for (const k of Object.keys(d.produces) as (keyof Stock)[]) net[k] += (d.produces[k] ?? 0) * f
    }
    // People and robots.
    const kids = b.children.reduce((a, c) => a + c.count, 0)
    const eaters = b.adults + kids * 0.5
    for (const n of power ? [net, usual] : [net]) {
      n.food -= eaters * PERSON.food * pol.food
      n.oxygen -= eaters * this.personUse('oxygen')
      n.water -= eaters * this.personUse('water')
      n.parts -= b.robots * ROBOT.parts
    }

    const housing = housingNow
    // A lava tube shelters everyone.
    const shielding = defs.reduce((a, d) => a + (d.shielding ?? 0), 0) + arkRoom + (!this.terrain.ocean && findAt(this, b.col, b.row)?.kind === 'lavaTube' ? pop : 0)

    b.rates = {
      powerGen: gen, powerUse: lifeUse + indUse + hold.want, lifePower: lifeUse, ...(this.terrain.ocean ? { sea: { want: hold.want, got: hold.got } } : {}), powerMean: power ? power.day : avg, net: usual, staffRatio, labor, solarFactor: solar * (phase?.light ?? 1), inStorm, housing, shielding,
      ...(lineKw ? { powerLink: lineKw } : {}),
      ...(power && phase ? { night: { up: phase.up, left: phase.left, daySols: phase.daySols, nightSols: phase.nightSols, gen: power.night, ready: power.ready, stored: power.stored, flow: power.flow, cap: store.mwh, now: net } } : {}),
    }
    b.goodsRate = goods
    if (dtSols <= 0) return
    if (goods > 0) b.goods = (b.goods ?? 0) + goods * dtSols
    stepWorkshops(this, b, works, dtSols)

    // Apply stock changes.
    const short: Partial<Record<keyof Stock, number>> = {}
    for (const k of STOCK_KEYS) {
      const v = b.stock[k] + net[k] * dtSols
      if (v < 0) {
        short[k] = -v / Math.max(1e-9, -net[k] * dtSols)
        b.stock[k] = 0
      } else b.stock[k] = v
    }
    if (pop > 0) {
      // Shortages kill. Oxygen fastest, then water, cold, food.
      if (short.oxygen) this.kill(b, 0.5 * short.oxygen * dtSols, '缺氧')
      if (short.water) this.kill(b, 0.1 * short.water * dtSols, '缺水')
      if (short.food) this.kill(b, 0.03 * short.food * dtSols, '斷糧')
      if (lifeRatio < 1) this.kill(b, 0.15 * (1 - lifeRatio) * dtSols, '電力不足，生命維持失效')
      // Up to the crowding limit people double up; beyond it, people are left without a pressurised bunk.
      const limit = this.crowdLimit(b)
      if (pop > limit) this.kill(b, 0.3 * ((pop - limit) / pop) * dtSols, '居住艙嚴重超收，沒有加壓床位')
      // Radiation: hab walls halve the dose, a regolith berm cuts 90%.
      const shielded = Math.min(pop, shielding)
      // Warned in time of a burst from the star, people are under cover when it hits.
      const burst = !this.hasStorms && wx.dose > 1 && s.unlocked.includes('stormWarning') ? 1 + (wx.dose - 1) * 0.4 : wx.dose
      const rate = (shielded * tr.radiation * 0.1 + (pop - shielded) * tr.radiation * 0.5 * burst) / pop * pol.dose * (studied(this, 'health') ? 0.8 : 1)
      b.dose += rate * dtSols
      if (b.dose > 500) this.kill(b, (b.dose - 500) * 2e-7 * dtSols, '長期輻射劑量過高')
      if (tox > 0.75) this.kill(b, 0.00005 * dtSols, '土壤過氯酸鹽中毒')
    }
    if (short.parts && b.robots > 0) {
      const lost = this.binomial(b.robots, 0.01 * dtSols)
      if (lost) {
        b.robots -= lost
        this.lossCause.set(`b${b.id}`, '缺零件報廢')
        this.log('warn', `「${b.name}」缺乏零件，${lost} 台機器人故障報廢。`, { to: `b:${b.id}`, who: WHO.fix, say: `零件不夠，${lost} 台機器人壞了修不回來，只能報廢。` })
      }
    }

    // Construction: the workforce splits into crews, one per site. A big base
    // builds several things at once; a small one works through them in order.
    let left = labor * dtSols
    // Routes the player ordered get a crew first (one at each end).
    const crews = this.buildCrews(b, labor)
    const roads = routeSites(this, b).slice(0, crews)
    const haul = annexSites(b).slice(0, Math.max(0, crews - roads.length))
    const sites = b.buildings.filter(x => !x.done).slice(0, Math.max(0, crews - roads.length - haul.length))
    const share = labor * dtSols / Math.max(1, roads.length + haul.length + sites.length)
    for (const r of roads) {
      const use = Math.min(share, (1 - r.progress) * r.labor)
      addRouteLabor(this, r, use)
      left -= use
    }
    for (const a of haul) {
      const use = Math.min(share, (1 - a.progress) * a.labor)
      addAnnexLabor(this, b, a, use)
      left -= use
    }
    for (let i = 0; i < sites.length && left > 1e-12; i++) {
      const x = sites[i]
      const d = this.buildingDef(x.def)
      const work = d.labor * (x.laborMul ?? 1)
      const need = (1 - x.progress) * work
      // An even share of what is left; whatever a nearly finished site doesn't need rolls on.
      const use = Math.min(need, left / (sites.length - i))
      const where = findAnnex(b, x.annex)
      const at = where ? `（${annexName(b, where)}）` : ''
      if (x.progress === 0 && use > 0) this.say(`b:${b.id}`, `${d.name}${at}開工了。`, { who: WHO.build })
      x.progress += use / Math.max(1e-9, work)
      left -= use
      if (x.progress >= 0.9999) {
        x.progress = 1
        x.done = true
        this.log('good', `「${b.name}」的${d.name}${at}完工。`, { to: `b:${b.id}`, who: WHO.build, say: `${d.name}${at}完工，已經開始運作。` })
        this.onEvent('built', { base: b, building: x })
      }
    }

    // Out of spare parts, the workshop itself may be down: then replacements are made by hand from metal, one
    // facility at a time and slowly, first whatever makes parts and then what keeps people alive. Without this a
    // run of breakdowns could leave an outpost with metal to spare and no way ever to repair anything again.
    if (b.stock.parts < 0.5 && b.stock.metals >= HAND_REPAIR.metals && b.adults > 0 && this.rng.chance(dtSols / HAND_REPAIR.sols)) {
      const rank = (x: BuildingState) => { const d = this.buildingDef(x.def); return d.category === 'energy' && !nightOk(b) ? -1 : d.produces?.parts ? 0 : d.category === 'living' ? 1 : d.category === 'energy' ? 2 : 3 }
      const x = b.buildings.filter(y => y.done && y.broken && (y.downUntil ?? 0) <= s.t).sort((p, q) => rank(p) - rank(q))[0]
      if (x) {
        b.stock.metals -= HAND_REPAIR.metals
        x.broken = false
        const name = this.buildingDef(x.def).name
        this.log('info', `「${b.name}」沒有零件，用 ${HAND_REPAIR.metals} t 金屬手工打造替代件，修好了${name}。`, { to: `b:${b.id}`, who: WHO.fix, say: `沒有零件了，我們用金屬一件一件手工磨出來，${name}總算修好了。` })
      }
    }
    // Breakdowns and repairs.
    for (const x of b.buildings) {
      if (!x.done) continue
      if (x.broken) {
        if ((x.downUntil ?? 0) > s.t) continue
        if (b.stock.parts >= 0.5) {
          b.stock.parts -= 0.5
          x.broken = false
          this.log('info', `「${b.name}」的${this.buildingDef(x.def).name}已用 0.5 t 零件修復。`, { to: `b:${b.id}`, who: WHO.fix, say: `${this.buildingDef(x.def).name}修好了，用掉 0.5 t 零件。` })
        }
      // The landed core and the landed ark's hull don't break down as a whole: everyone's beds are in them.
      } else if (x.def !== 'outpost' && x.def !== 'arkhull' && this.rng.chance(WEAR_PER_SOL * wearMul(this, b, x) * dtSols)) {
        x.broken = true
        crisisLoss(this, b, 'broken')
        this.log('warn', `「${b.name}」的${this.buildingDef(x.def).name}故障，等待零件修復。`, { to: `b:${b.id}`, who: WHO.fix, say: `${this.buildingDef(x.def).name}故障了，等零件來修。` })
      }
    }

    // Gestation and growing up.
    const solsPerYear = 365.25 * 24 / this.planet.dayHours
    const labs = defs.reduce((a, d) => a + (d.gestation ?? 0), 0) * opRatio
    const inLab = b.gestating.reduce((a, c) => a + c.count, 0)
    const free = Math.floor(labs - inLab)
    if (free > 0 && b.embryos > 0) {
      const n = Math.min(free, b.embryos)
      b.embryos -= n
      b.gestating.push({ t: s.t, count: n })
    }
    const gSec = GESTATION_DAYS * 86400
    for (const g of [...b.gestating]) {
      if (s.t - g.t >= gSec) {
        b.gestating = b.gestating.filter(x => x !== g)
        const born = this.binomial(g.count, 0.95)
        if (born > 0) {
          b.children.push({ t: s.t, count: born })
          saga(s).born = (saga(s).born ?? 0) + born
          this.log('good', `「${b.name}」有 ${born} 名嬰兒誕生。`, { to: `b:${b.id}`, who: WHO.med, say: `好消息，「${b.name}」有 ${born} 名嬰兒誕生了！` })
        }
      }
    }
    // Natural births: once an outpost is settled (a 聚落 or larger, life support
    // in balance for a while, a free bed), families start having children.
    // They eat and need beds from day one but only join the workforce as adults.
    if (b.adults >= 10 && (b.level ?? 1) >= 2 && (b.okSols ?? 0) >= BIRTH_SETTLED_SOLS && this.basePopulation(b) < b.rates.housing) {
      b.birthCarry = (b.birthCarry ?? 0) + b.adults * BIRTHS_PER_ADULT_YEAR * dtSols / solsPerYear
      const n = Math.min(Math.floor(b.birthCarry), b.rates.housing - this.basePopulation(b))
      if (n >= 1) {
        b.birthCarry -= n
        const last = b.children[b.children.length - 1]
        const first = !b.children.length && !b.adultsBorn
        // Births within a month share a cohort (they come of age together).
        if (last && s.t - last.t < 30 * this.solSeconds) last.count += n
        else b.children.push({ t: s.t, count: n })
        saga(s).born = (saga(s).born ?? 0) + n
        if (first) this.log('good', `「${b.name}」有了第一個自然出生的孩子。`, { to: `b:${b.id}`, who: WHO.med, say: `「${b.name}」有孩子出生了！大家都說，這裡終於像個家了。` })
      }
    }
    const adultSec = ADULT_YEARS * solsPerYear * this.solSeconds
    for (const c of [...b.children]) {
      if (s.t - c.t >= adultSec) {
        b.children = b.children.filter(x => x !== c)
        b.adults += c.count
        b.adultsBorn = (b.adultsBorn ?? 0) + c.count
        this.log('good', `「${b.name}」有 ${c.count} 名在這顆星球出生的孩子成年了。`, { to: `b:${b.id}` })
      }
    }
  }

  /**
   * Dust storms form at random, drift with the winds, grow to full size and
   * die down. Effects use the real storms; the map and warnings use what the
   * colony has actually seen (stormObs).
   */
  private stepStorms(dt: number): void {
    const s = this.state
    const solS = this.solSeconds
    s.storms = s.storms.filter(st => st.endT > s.t)
    for (const st of s.storms) {
      st.id ??= s.nextId++
      if (st.global) continue
      if (this.planet.storms?.cyclones) {
        // Cyclones live off warm water: they curve toward the pole and die once the sea turns cold (or on the equator, where nothing spins).
        const la = Math.abs(st.lat) / DEG
        if ((la > 33 || la < 3) && st.endT - s.t > 4 * solS) st.endT = s.t + 4 * solS
      }
      st.lat = Math.max(-1.3, Math.min(1.3, st.lat + (st.vLat ?? 0) * dt))
      st.lon = (((st.lon + (st.vLon ?? 0) * dt) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)
      // Grow over the first 20 % of its life, fade over the last 25 %.
      if (st.maxRadius && st.startT !== undefined) {
        const life = (s.t - st.startT) / Math.max(1, st.endT - st.startT)
        const k = life < 0.2 ? 0.35 + (0.65 * life) / 0.2 : life > 0.75 ? Math.max(0.2, 1 - (life - 0.75) / 0.25) : 1
        st.radius = st.maxRadius * k
      }
    }
    // The first storm of the game is scheduled a few sols in, so every player meets the weather early.
    // (-1 = done; Infinity wouldn't survive a JSON save.)
    if (this.planet.dustStormChance > 0 && s.nextStormT == null && !s.storms.length && !(s.stormObs ?? []).length) s.nextStormT = s.t + this.rng.range(3, 7) * solS
    const due = s.nextStormT != null && s.nextStormT >= 0 && s.t >= s.nextStormT
    if (due) s.nextStormT = -1
    if (due || this.rng.chance(this.planet.dustStormChance * crisisStorms(this) * dt)) {
      const P = this.planet.storms ?? {}
      const global = !due && this.rng.chance(P.globalChance ?? 0.06)
      // The scheduled first storm forms under the ship's ground track, so it's spotted at once.
      const sub = due ? subSatellitePoint(this.planet, s.orbit, s.t) : undefined
      // Plumes rise from vents where the shell is thin.
      const vent = !sub && P.atVents ? this.pickVent() : undefined
      let lat = sub ? P.cyclones ? (sub.lat < 0 ? -1 : 1) * Math.max(8, Math.min(20, Math.abs(sub.lat) / DEG)) * DEG : Math.max(-0.9, Math.min(0.9, sub.lat)) : vent ? vent.lat : P.cyclones ? (this.rng.chance(0.5) ? 1 : -1) * this.rng.range(6, 20) * DEG : Math.asin(this.rng.range(-0.8, 0.8))
      let lon = sub ? sub.lon + this.rng.range(-5, 5) * DEG : vent ? vent.lon : this.rng.range(0, Math.PI * 2)
      // Tidally locked: gales form where the night air spills over the terminator, and blow sunward.
      let sunward = 0
      const tl = this.planet.tidalLock
      if (P.atTerminator && tl) {
        const subLon = tl.substellarLonDeg * DEG
        sunward = sub ? (Math.sin(sub.lon - subLon) >= 0 ? 1 : -1) : this.rng.chance(0.5) ? 1 : -1
        if (!sub) lat = Math.asin(this.rng.range(-0.85, 0.85))
        lon = (((subLon + sunward * this.rng.range(88, 102) * DEG) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)
      }
      const [r0, r1] = P.radiusDeg ?? [20, 50]
      const maxRadius = global ? Math.PI : this.rng.range(r0, r1) * DEG
      const [s0, s1] = P.sols ?? [15, 60]
      const sols = this.rng.range(s0, global ? 120 : s1)
      const [d0, d1] = P.driftDeg ?? [1, 4]
      s.storms.push({
        id: s.nextId++, lat, lon, radius: global ? maxRadius : maxRadius * 0.35, maxRadius, global,
        startT: s.t, endT: s.t + sols * solS,
        // Prevailing winds carry storms east a few degrees a sol, with some north-south wander.
        // Cyclones ride the trade winds west and lean toward the pole.
        vLon: this.rng.range(d0, d1) * DEG * (sunward ? -sunward : P.cyclones ? -1 : 1), vLat: P.cyclones ? Math.sign(lat || 1) * this.rng.range(0.3, 1.3) * DEG : P.driftDeg ? 0 : this.rng.range(-1, 1) * DEG,
      })
    }
    this.observeStorms()
    this.stormEffects()
  }

  /** A random thin-shell region, likelier the thinner the ice (where plumes break through). */
  private pickVent(): { lat: number; lon: number } | undefined {
    const tiles = this.terrain.tiles
    let total = 0
    const w = tiles.map(t => { const v = Math.pow(t.heat ?? 0, 2); total += v; return v })
    if (!total) return undefined
    let r = this.rng.next() * total
    for (let i = 0; i < w.length; i++) {
      if ((r -= w[i]) > 0) continue
      return Terrain.center(i % TILE_COLS, Math.floor(i / TILE_COLS))
    }
    return undefined
  }

  /** Does the colony have a weather satellite? */
  get hasWeatherSat(): boolean {
    return this.state.ship.facilities.some(id => this.tier.orbital.find(o => o.id === id)?.weather)
  }

  /** How far from its ground track the ship's cameras can see storms, rad. */
  stormViewRadius(): number {
    const s = this.state
    const horizon = Math.acos(this.planet.radiusKm / (this.planet.radiusKm + s.orbit.altKm))
    return Math.min(horizon, swathHalfWidth(this.tier.ship.scanSwathDeg * this.caps().scanMul, s.orbit.altKm) * 3)
  }

  private observeStorms(): void {
    const s = this.state
    s.stormObs ??= []
    const sub = subSatellitePoint(this.planet, s.orbit, s.t)
    const view = this.stormViewRadius()
    const sat = this.hasWeatherSat
    const seenFromGround = (st: Storm) =>
      s.bases.some(b => { const c = Terrain.center(b.col, b.row); return angularDistance(c.lat, c.lon, st.lat, st.lon) < st.radius + (baseSpecialty(this, b).id === 'highland' ? 15 : 3) * DEG }) ||
      s.missions.some(m => m.phase === 'surface' && m.kind === 'recon' && (() => { const c = Terrain.center(m.col, m.row); return angularDistance(c.lat, c.lon, st.lat, st.lon) < st.radius + 3 * DEG })())
    for (const st of s.storms) {
      const seen = sat || st.global || angularDistance(sub.lat, sub.lon, st.lat, st.lon) < view + st.radius || seenFromGround(st)
      if (!seen) continue
      let o = s.stormObs.find(x => x.id === st.id)
      if (!o) {
        o = { id: st.id!, lat: st.lat, lon: st.lon, radius: st.radius, vLat: st.vLat ?? 0, vLon: st.vLon ?? 0, t: s.t, global: st.global }
        s.stormObs.push(o)
        if (st.crisis) continue
        const hits = s.bases.filter(b => this.tileInStorm(b.col, b.row, o))
        const mode = s.stormNotify ?? 'all'
        if (mode === 'all' || (mode === 'near' && this.stormThreatens(o))) {
          s.stormNews ??= []
          s.stormNews.push(o.id)
          this.interrupted = true
        }
        this.log(hits.length ? 'warn' : 'info', `${sat ? '氣象衛星' : this.tier.ship.name}偵測到${st.global ? '全球性' : '區域性'}沙塵暴，中心 ${fmtLatLon(st.lat, st.lon)}，半徑約 ${Math.round(st.radius * this.planet.radiusKm)} km${hits.length ? `，正籠罩 ${hits.map(b => `「${b.name}」`).join('、')}` : ''}。`, { to: ['ship', ...hits.map(b => `b:${b.id}`)], who: WHO.agi })
      }
      if (s.t > o.t) o.grow = (st.radius - o.radius) / (s.t - o.t)
      Object.assign(o, { lat: st.lat, lon: st.lon, radius: st.radius, vLat: st.vLat ?? 0, vLon: st.vLon ?? 0, t: s.t })
    }
    // Forget storms that have died: the ground sees clear sky, or the data is very old.
    const live = new Set(s.storms.map(x => x.id))
    s.stormObs = s.stormObs.filter(o => {
      if (live.has(o.id)) return s.t - o.t < 20 * this.solSeconds
      const p = this.predictStorm(o, s.t)
      const lookable = sat || angularDistance(sub.lat, sub.lon, p.lat, p.lon) < view + p.radius
      if (lookable) this.log('info', `${fmtLatLon(p.lat, p.lon)} 一帶的沙塵暴已經消散。`)
      return !lookable && s.t - o.t < 20 * this.solSeconds
    })
  }

  /** Bases and surface teams under an observed storm now or on its forecast track (5 sols ahead). */
  stormTargets(o: StormObs, aheadSols = 5): { bases: BaseState[]; teams: Mission[] } {
    const s = this.state
    const steps = Math.max(1, Math.ceil(aheadSols * 2))
    const hit = (col: number, row: number) => {
      for (let i = 0; i <= steps; i++) if (this.tileInStorm(col, row, this.predictStorm(o, s.t + (i / steps) * aheadSols * this.solSeconds))) return true
      return false
    }
    return {
      bases: s.bases.filter(b => hit(b.col, b.row)),
      teams: s.missions.filter(m => m.phase === 'surface' && (m.kind === 'recon' || (m.kind === 'outpost' && !m.delivered)) && hit(m.col, m.row)),
    }
  }

  stormThreatens(o: StormObs): boolean {
    const t = this.stormTargets(o)
    return t.bases.length + t.teams.length > 0
  }

  /** Where an observed storm should be at time t, by dead reckoning from its last sighting. */
  predictStorm(o: StormObs, t: number): { lat: number; lon: number; radius: number } {
    if (o.global) return o
    const dt = (t - o.t) / this.solSeconds
    return {
      lat: Math.max(-1.3, Math.min(1.3, o.lat + o.vLat * dt)),
      lon: (((o.lon + o.vLon * dt) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2),
      radius: o.radius,
    }
  }

  /** Is a tile inside a storm? With no storm given, checks the real ones. */
  tileInStorm(col: number, row: number, only?: { lat: number; lon: number; radius: number }): boolean {
    const c = Terrain.center(col, row)
    const list = only ? [only] : this.state.storms
    return list.some(st => angularDistance(c.lat, c.lon, st.lat, st.lon) < st.radius)
  }

  /** Is a tile under a storm as far as the colony knows (optionally `aheadSols` into the future)? */
  knownStormAt(col: number, row: number, aheadSols = 0): StormObs | undefined {
    const t = this.state.t + aheadSols * this.solSeconds
    return (this.state.stormObs ?? []).find(o => this.tileInStorm(col, row, this.predictStorm(o, t)))
  }

  /** How many sols ahead a storm warning comes. */
  get stormLead(): number {
    const early = this.state.unlocked.includes('stormWarning')
    return this.hasWeatherSat ? (early ? 5 : 3) : early ? 2 : 1
  }

  /** The first observed storm forecast over a tile within the warning time, and in how many sols. */
  stormComing(col: number, row: number): { storm: StormObs; sols: number } | undefined {
    for (let d = 0.5; d <= this.stormLead; d += 0.5) {
      const storm = this.knownStormAt(col, row, d) ?? this.plumeReaching(col, row, d)
      if (storm) return { storm, sols: d }
    }
    return undefined
  }

  /** Plumes stay over their vents, so what can be foreseen is how far a growing one will spread. */
  private plumeReaching(col: number, row: number, aheadSols: number): StormObs | undefined {
    const st = this.planet.storms
    if (!st?.atVents) return undefined
    const most = (st.radiusDeg?.[1] ?? 0) * DEG
    return (this.state.stormObs ?? []).find(o => (o.grow ?? 0) > 0 &&
      this.tileInStorm(col, row, { lat: o.lat, lon: o.lon, radius: Math.min(most, o.radius + o.grow! * aheadSols * this.solSeconds) }))
  }

  /** Storm warnings for teams, and for outposts once early warning is worked out. */
  private stormEffects(): void {
    const s = this.state
    this.warnOutposts()
    // Teams pinned down past their supplies.
    for (const m of s.missions) {
      if (m.kind !== 'recon' || m.road || m.phase !== 'surface' || !m.supplyUntil || s.t < m.supplyUntil || m.payload.crew === 0) continue
      const n = m.payload.crew
      m.payload.crew = 0
      this.log('bad', `${this.tileName(m.col, m.row)} 的偵查隊補給耗盡，${n} 名隊員罹難。${m.payload.robots ? '機器人仍在等待起飛。' : ''}`, { to: [`m:${m.id}`, 'ship'], who: WHO.pilot })
    }
    for (const m of s.missions) {
      if (m.kind !== 'recon' || m.phase !== 'surface' || m.stormWarned) continue
      if (this.tileInStorm(m.col, m.row)) continue
      const coming = this.stormComing(m.col, m.row)
      if (!coming) continue
      const ahead = Math.ceil(coming.sols)
      m.stormWarned = true
      s.stormAlerts ??= []
      s.stormAlerts.push(m.id)
      this.log('warn', `沙塵暴正朝 ${this.tileName(m.col, m.row)} 的偵查隊移動，預計 ${ahead} sol 內抵達。${m.road ? '風暴中車開得很慢。' : '被困住的話登陸艇無法起飛。'}`, { to: `m:${m.id}`, say: `氣象資料顯示沙塵暴正朝我們過來，大概 ${ahead} sol 內就到。${m.road ? '風暴中車開得很慢，要走就得趁早。' : '被困住的話登陸艇沒辦法起飛。'}` })
      this.interrupted = true
    }
  }

  /** Once early warning is worked out, outposts hear of each storm before it arrives. */
  private warnOutposts(): void {
    const s = this.state
    if (!s.unlocked.includes('stormWarning')) return
    for (const b of s.bases) {
      if (this.stormOver(b.col, b.row)) continue
      const coming = this.stormComing(b.col, b.row)
      if (!coming || b.stormWarned === coming.storm.id) continue
      b.stormWarned = coming.storm.id
      const n = Math.ceil(coming.sols)
      this.log('warn', `沙塵暴預計 ${n} sol 內抵達「${b.name}」。`, { to: `b:${b.id}`, who: WHO.comms, say: `沙塵暴大概 ${n} sol 內會到。風暴期間登陸艇不能起降，該送的物資要趁現在。` })
    }
  }

  /** Cut a recon stay short: the team packs up and flies back now (not possible inside a storm). */
  recallRecon(id: number): Result {
    const m = this.state.missions.find(x => x.id === id)
    if (!m || m.kind !== 'recon') return fail('找不到這支偵查隊。')
    if (m.road) {
      if (m.phase === 'return') return fail('偵查隊已經在回程路上。')
      headHome(this, m, 'recalled')
      return ok()
    }
    if (m.phase !== 'surface') return fail('偵查隊不在地面上。')
    if (this.tileInStorm(m.col, m.row)) return fail('沙塵暴中登陸艇無法起飛，只能等待。')
    m.phaseEnd = this.state.t
    m.recalled = true
    this.log('info', `命令 ${this.tileName(m.col, m.row)} 的偵查隊立即撤退。`, { to: `m:${m.id}`, say: '收到撤退命令，收拾裝備，全員回登陸艇。' })
    return ok()
  }


  private stepClimate(dt: number): void {
    const s = this.state
    const years = dt * this.planet.dayHours / 24 / 365.25
    let rate = 0
    for (const b of s.bases) {
      for (const x of b.buildings) {
        if (!x.done || x.broken) continue
        const d = this.buildingDef(x.def)
        if (d.terraformKPerYear) rate += d.terraformKPerYear * b.rates.staffRatio * Math.min(1, b.rates.powerGen / Math.max(1, b.rates.powerUse))
      }
    }
    for (const id of s.ship.facilities) rate += this.tier.orbital.find(o => o.id === id)?.terraformKPerYear ?? 0
    s.climate.forcingK += rate * years
    // Warming releases CO₂ from the caps; more CO₂ warms more (log forcing).
    const p0 = this.planet.pressureKPa
    const T0 = this.planet.temperatureK
    const released = Math.min(this.planet.capReserveKPa, Math.max(0, (s.climate.temperatureK - T0) * 0.25))
    const target = p0 + released
    s.climate.pressureKPa += (target - s.climate.pressureKPa) * Math.min(1, years / 5)
    s.climate.temperatureK = T0 + s.climate.forcingK + (p0 > 0 ? 4.5 * Math.log(s.climate.pressureKPa / p0) : 0)
  }

  private stepResearch(dt: number): void {
    const s = this.state
    const pts = researchRate(this) * dt
    s.research += pts
    const basics = this.researchList()
    for (const r of basics) {
      if (s.research >= r.at && !s.unlocked.includes(r.id)) {
        s.unlocked.push(r.id)
        this.log('good', `環境研究突破：${r.name}（${r.effect}）。`)
      }
    }
    stepStudy(this, stepNext(this, pts, dt), basics.every(r => s.unlocked.includes(r.id)))
  }

  private checkOutcome(): void {
    const s = this.state
    // No victory screen: the colony goes on for as long as the player likes (see saga.ts).
    const embryosLeft = s.ship.embryos + s.bases.reduce((a, b) => a + b.embryos + b.gestating.reduce((x, g) => x + g.count, 0), 0)
    const canGestate = s.bases.some(b => b.robots + b.adults > 0)
    if (this.totalHumans() === 0 && !(embryosLeft > 0 && canGestate)) {
      s.outcome = 'lost'
      s.outcomeText = '最後一名殖民者也離開了人世。方舟號在軌道上繼續靜靜運行。'
      this.log('bad', s.outcomeText)
    }
  }

  /** An outpost is living on its own: stores safe for SELF_RESERVE_SOLS, life support powered. Empty outposts don't count against it. */
  selfSupporting(b: BaseState): boolean {
    if (b.setup) return false
    const r = b.rates
    if (this.basePopulation(b) === 0) return true
    for (const k of ['food', 'water', 'oxygen'] as (keyof Stock)[]) {
      if (b.stock[k] <= 0) return false
      if (r.net[k] < 0 && b.stock[k] / -r.net[k] < SELF_RESERVE_SOLS) return false
    }
    if (r.night) return nightOk(b)
    return r.powerGen >= (r.lifePower ?? r.powerUse)
  }

  winProgress(): { population: number; target: number; selfSols: number; targetSols: number } {
    return {
      population: this.groundPopulation(), target: WIN_POPULATION,
      selfSols: this.state.selfSufficientSols, targetSols: 365.25 * 24 / this.planet.dayHours,
    }
  }

  // ── Helpers ─────────────────────────────────────────────────────────────

  cargoMass(id: 'stasis' | 'embryo' | 'robot'): number {
    return this.tier.cargo.find(c => c.id === id)?.massT ?? 0
  }

  tileName(col: number, row: number): string {
    const { lat, lon } = Terrain.center(col, row)
    const la = lat / DEG
    let lo = lon / DEG
    if (lo > 180) lo -= 360
    return `${Math.abs(la).toFixed(1)}°${la >= 0 ? 'N' : 'S'} ${Math.abs(lo).toFixed(1)}°${lo >= 0 ? 'E' : 'W'}`
  }

  stockName(k: keyof Stock): string {
    return STOCK_NAMES[k]
  }

  itemName(id: string): string {
    return ITEMS[id]?.name ?? id
  }

  truthSummary(col: number, row: number): string {
    const t = this.tile(col, row)
    if (t.depthKm !== undefined) return `平均水深 ${t.depthKm.toFixed(1)} km、最淺 ${t.shallowKm!.toFixed(1)} km${t.shallowKm! <= MOOR_KM ? '，可以錨定' : ''}，海流每秒 ${t.curMs!.toFixed(2)} 公尺，熱泉礦 ${(t.vent! * 100).toFixed(0)}%。`
    if (t.shellKm !== undefined) return `冰殼厚 ${t.shellKm.toFixed(1)} km、碳 ${((t.carbon ?? 0) * 100).toFixed(0)}%、承載力 ${(t.bearing * 100).toFixed(0)}%、氧化物 ${(t.toxicity * 100).toFixed(0)}%。`
    return `冰層深 ${t.iceDepthM.toFixed(1)} m、承載力 ${(t.bearing * 100).toFixed(0)}%、毒性 ${(t.toxicity * 100).toFixed(0)}%。`
  }

  /**
   * Add a line to the log. With `to`, the crew of those units also reports it (in their own words when `say` is
   * given): the UI shows it as a spoken report when the camera is on one of them.
   */
  log(level: LogEntry['level'], text: string, to?: ReportTo): void {
    const log = this.state.log
    text = this.loc(text)
    log.push({ t: this.state.t, level, text })
    if (log.length > 300) log.splice(0, log.length - 300)
    this.onEvent('log', { level, text })
    if (to) this.say(to.to, to.say ?? text, { level, who: to.who, merge: to.merge })
  }

  /** Someone on a unit ('ship', 'm:<id>', 'b:<id>', 'c:<id>') reports an action starting or finishing. Not logged. */
  say(units: string | string[], text: string, o: { level?: LogEntry['level']; who?: string; merge?: string } = {}): void {
    const r: UnitReport = { units: Array.isArray(units) ? units : [units], text: this.loc(text), level: o.level ?? 'info', who: o.who, merge: o.merge, t: this.state.t }
    this.onEvent('report', r)
  }

  /** Planet-fixed unit direction of a tile centre. */
  tileDir(col: number, row: number): Vec3 {
    const { lat, lon } = Terrain.center(col, row)
    return dirFromLatLon(lat, lon)
  }

  serialize(): string {
    this.state.rng = this.rng.state
    return JSON.stringify(this.state)
  }
}

/** Share of an everyday-weather power dip the outposts' batteries make up. */
const BATTERY_SHARE = 0.5

/** Smallest net gain (t of ark methalox) that makes an empty fuel run worth a lander trip. */
export const FUEL_RUN_MIN_GAIN = 5

/** Special items only the ship can make or carry (reactor cores, clean-room electronics). */
export const ITEMS: Record<string, { name: string; massT: number; icon: string; tip: string }> = {
  reactorCore: { name: '反應爐芯', massT: 2, icon: 'core', tip: '每個 2 t，送到地面才能蓋小型核分裂堆。' },
  electronics: { name: '精密電子模組', massT: 0.2, icon: 'parts', tip: '只有方舟的無塵製造廠做得出來。製造廠、人工子宮實驗室與溫室氣體工廠都需要一組。' },
}

/** Role patterns for who speaks up on the ark. */
export const WHO = {
  // Forecasts and warnings aboard the ark (data/agi.ts).
  agi: 'AGI',
  cap: '船長|大副', nav: '領航|船長', pilot: '駕駛|領航', eng: '工程|技師|系統', med: '醫', comms: '通訊|系統', supply: '補給',
  // Base jobs: who on the ground reports it (see Hud.reporter; falls back to the manager).
  build: '工程|建造|技師', fix: '技師|維修|工程', cargo: '補給|搬運|技師', fuel: '化學|技師|工程', drill: '地質|挖掘|工程',
}

/** A spoken report from a unit's crew (see Game.say). `who` is a role pattern for the speaker. */
export interface UnitReport { units: string[]; text: string; level: LogEntry['level']; who?: string; merge?: string; t: number }
/** Which units report a log line, and how they put it. */
export interface ReportTo { to: string | string[]; say?: string; who?: string; merge?: string }

export const STOCK_NAMES: Record<keyof Stock, string> = {
  metals: '金屬', polymers: '聚合物', parts: '零件', water: '水', food: '食物', oxygen: '氧氣', methalox: '甲烷液氧',
}

export function emptyPayload(): TransportPayload {
  return { colonists: 0, crew: 0, robots: 0, embryos: 0, stock: {}, items: {} }
}

function blankRates() {
  return {
    powerGen: 0, powerUse: 0, net: emptyStock(), staffRatio: 1, labor: 0, solarFactor: 0, inStorm: false, housing: 0, shielding: 0,
  }
}

/** Propellant to give Δv to a vehicle whose mass at burn-out is `dry`. */
function descentPropFor(dry: number, dv: number, isp: number): number {
  return dry * (Math.exp(dv / (isp * 9.80665)) - 1)
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v
}

/** Power plants whose output follows the ground (ocean heat, river runoff, wind). */
export function scalesPower(d: BuildingDef): boolean {
  return d.scalesWith === 'heat' || d.scalesWith === 'flow' || d.scalesWith === 'wind'
}

function fractHash(n: number): number {
  const x = Math.sin(n * 12.9898) * 43758.5453
  return x - Math.floor(x)
}

export type { BuildingState }

/** An archetype resized for one game: radius × scale, gravity × scale (constant density). */
export function sizedPlanet(p: PlanetArchetype, scale: number): PlanetArchetype {
  if (scale === 1) return p
  // A world built around one number (a gravity well) varies less from seed to seed.
  if (p.sizeSpread !== undefined) scale = 1 + (scale - 1) * p.sizeSpread / 0.2
  return { ...p, radiusKm: Math.round(p.radiusKm * scale / 10) * 10, gravity: Math.round(p.gravity * scale * 100) / 100 }
}

/** "12°N 34°W" for a latitude/longitude in radians. */
export function fmtLatLon(lat: number, lon: number): string {
  const la = lat / DEG
  let lo = (lon / DEG) % 360
  if (lo > 180) lo -= 360
  if (lo < -180) lo += 360
  return `${Math.abs(la).toFixed(0)}°${la >= 0 ? 'N' : 'S'} ${Math.abs(lo).toFixed(0)}°${lo >= 0 ? 'E' : 'W'}`
}
