import type { Orbit } from './orbit'

export interface Stock {
  metals: number
  polymers: number
  parts: number
  water: number
  food: number
  oxygen: number
  methalox: number
}

export const STOCK_KEYS: (keyof Stock)[] = ['metals', 'polymers', 'parts', 'water', 'food', 'oxygen', 'methalox']

export function emptyStock(): Stock {
  return { metals: 0, polymers: 0, parts: 0, water: 0, food: 0, oxygen: 0, methalox: 0 }
}

export interface FabJob {
  /** Product id or orbital facility id. */
  id: string
  kind: 'product' | 'facility' | 'module' | 'overhaul'
  progress: number
}

export interface ShipState {
  hydrogen: number
  stock: Stock
  reactorYears: number
  crew: number
  crewDose: number
  stasis: number
  embryos: number
  robots: number
  probes: number
  outpostKits: number
  items: Record<string, number>
  landers: number
  fabQueue: FabJob[]
  facilities: string[]
  /** Ark modules in the slots (data/modules.ts). */
  modules: string[]
  /** Last computed power figures, kW. */
  powerGen: number
  powerUse: number
  /** Hull and systems condition, 0–1 (missing = 1): wears with the years, overhauls restore it. */
  condition?: number
  /** Routine maintenance with spare parts (default on): halves the wear. */
  maintain?: boolean
  /** Already told the player maintenance ran out of parts. */
  maintWarned?: boolean
  /** The ark has come down and is now a ground base (irreversible). */
  landed?: { baseId: number; t: number; col: number; row: number; hard?: boolean }
}

export interface BuildingState {
  uid: number
  def: string
  /** 0–1 construction progress. */
  progress: number
  done: boolean
  broken: boolean
  /** Offline (not producing, not auto-repaired) until this time. */
  downUntil?: number
  /** Built out in this hinterland region (Annex id) instead of at the outpost itself. */
  annex?: number
  /** Where it stands, building units (60 m) in the site's frame; assigned when it is queued (or on first layout for old saves). */
  x?: number
  z?: number
  /** Slope class of its footprint: 0 flat, 1 graded, 2 piled / terraced. */
  cls?: number
  /** Slope of its footprint, degrees. */
  slopeDeg?: number
  /** Extra labour for the ground work (1 = none). */
  laborMul?: number
  /** Extra metal for piles and footings (1 = none); refunds follow it. */
  metalMul?: number
  /** Reinforced: breaks down less, and shrugs off most quakes, floods and impacts. */
  hard?: boolean
  /** Patched up with old parts: breaks down more until it is reinforced. */
  worn?: boolean
}

/**
 * A neighbouring region an outpost has taken into its hinterland: a haul road
 * (with a pipeline for water) and a small depot, where extraction sites work the
 * region's own ice and ore and ship the output back to the outpost.
 */
export interface Annex {
  id: number
  col: number
  row: number
  /** Haul distance to the outpost, km. */
  km: number
  /** Worker-sols to build the road and depot. */
  labor: number
  progress: number
  done: boolean
  /** A dust storm over the region or the road stops the hauling. */
  cut?: boolean
  /** Ocean worlds: the outpost is too far away now to work it. */
  far?: boolean
}

export interface Cohort {
  /** Game time (s) the cohort started (birth or gestation start). */
  t: number
  count: number
}

export interface BaseRates {
  /** Ocean worlds: power the thrusters want to hold the place (or to move) and what they get, kW. */
  sea?: { want: number; got: number }
  /** Generation, kW, including what came in over power lines (less what went out). */
  powerGen: number
  powerUse: number
  /** Net power over the power lines, kW: positive in, negative out (tidally locked worlds). */
  powerLink?: number
  /** What the same plants would give on an average day, kW (today's weather left out). */
  powerMean?: number
  /** Net change per sol for each stock. */
  net: Stock
  staffRatio: number
  labor: number
  solarFactor: number
  inStorm: boolean
  housing: number
  shielding: number
  /** Power life support needs (kW): people and robots, before any industry. */
  lifePower?: number
  /**
   * Worlds whose night lasts many sols: how the outpost gets through it. There
   * `net` and `powerMean` describe a whole turn and its daylight, not this hour.
   */
  night?: NightRates
}

/** Day and night at an outpost on a slowly turning world (sim/longnight.ts). */
export interface NightRates {
  /** The sun is on the panels now, and sols until that changes. */
  up: boolean
  left: number
  /** Length of a day and of a night here, sols. */
  daySols: number
  nightSols: number
  /** Power through a whole night: plants that don't need the sun, plus full energy stores spread over it, kW. */
  gen: number
  /** The same for the coming (or present) night as things stand: stores may not be full in time, kW. */
  ready: number
  /** What the stores contribute to it, kW. */
  stored: number
  /** Going into the stores now (negative: coming out), kW. */
  flow: number
  /** Full energy stores, MWh. */
  cap: number
  /** Stock changes right now, per sol (`net` is the average over a turn). */
  now: Stock
}

/** A permanent change at an outpost, from an event's answer. */
export interface Lasting {
  id: string
  text: string
  /** Multiplies output of the outpost's ice / metal works. */
  water?: number
  metals?: number
  labor?: number
}

export interface BaseState {
  id: number
  /** Ocean worlds: exact position, batteries, drifting and relocation (sim/ocean.ts). */
  sea?: import('./ocean').SeaState
  /** Sleepers still in the landed ark's stasis pods, woken as the base can take them (PlanetArchetype.arkPodsLand). */
  stasis?: number
  nextWakeT?: number
  /** The player has paused waking the landed ark's sleepers (they stay safe in the pods). */
  wakePaused?: boolean
  name: string
  col: number
  row: number
  /** When it opened: the kit's core and solar array stood (sim/setup.ts). */
  founded: number
  /** Still being put up by the team that landed; missing = up and running. */
  setup?: import('./setup').SetupState
  stock: Stock
  /** Share of sunlight lost to dust or frost on the solar panels (see sim/weather.ts). */
  soil?: number
  /** Energy held in the fuel-cell stores, MWh (sim/longnight.ts). */
  charge?: number
  /** Everyone in one hab to save power, until this time (the long-night decision), and when that was last asked. */
  huddle?: number
  nightAsked?: number
  /** The storm this outpost was last warned of. */
  stormWarned?: number
  /** When it is next worked out whether it could sit out a long storm, and when the AGI last said it couldn't. */
  reserveCheckT?: number
  reserveSaid?: number
  /** Bad weather already noted in the log (condition id). */
  wxSaid?: string
  /** What has cut its robots off from the ark's AGI, while a relay satellite or the landed ark would otherwise keep them linked (sim/comms.ts). */
  localModels?: string
  adults: number
  children: Cohort[]
  gestating: Cohort[]
  embryos: number
  robots: number
  items: Record<string, number>
  /** Average accumulated dose of residents, mSv. */
  dose: number
  buildings: BuildingState[]
  rates: BaseRates
  /** Autonomous mode: the colonists queue buildings and ask for supplies themselves (default on). */
  auto?: boolean
  /** Buildings to start as soon as the materials are on hand (e.g. after a delivery). */
  plan?: string[]
  /** Last time the base reported in (events roll for the time since). */
  lastReportT?: number
  /** Earliest time the base may start another building on its own. */
  nextAutoT?: number
  /** Roster id of the person running this base. */
  managerId?: number
  /** Ask the player before starting buildings the base picked itself (default on). */
  askBuild?: boolean
  /** How far the wish to move to a better-off outpost has grown, 1 = they ask; below 0 = answered not long ago (see sim/moving.ts). */
  pull?: number
  /** Send surplus ground methalox up with returning landers (default on). */
  fuelExport?: boolean
  /** Temporary labour multipliers from events. */
  mods?: { laborMul: number; until: number; why: string }[]
  /** Sits the planet's crisis out (at sea: every storm): only life support and power run, nobody works outside. */
  shelter?: boolean
  /** At sea: in the great wave season, shelters only while the AGI warns of extreme waves. */
  shelterWarned?: boolean
  /** The mid-crisis repair was done: breakdowns halved until the crisis is over. */
  crisisGuard?: boolean
  /** What past decisions changed here for good. */
  lasting?: Lasting[]
  /** When each kind of event last happened here (it won't come straight back). */
  evLast?: Record<string, number>
  /** Outpost level reached (1–4); it never drops. */
  level?: number
  /** Neighbouring regions worked from this outpost. */
  annexes?: Annex[]
  /** Fractional progress of ground workshops (robot assembly, electronics), by product. */
  works?: Record<string, number>
  /** Workshop shortages already reported (so the crew doesn't repeat itself). */
  worksWarned?: Record<string, boolean>
  /** Sols in a row with food, water, oxygen and power all in balance. */
  okSols?: number
  /** Natural births owed but not yet whole (fraction of a child). */
  birthCarry?: number
  /** Adults who were born here and have come of age. */
  adultsBorn?: number
  /** How much the outpost trusts the command, 0–100 (hidden; shown in words). Missing = 60. */
  trust?: number
  /** What moved it lately, newest first. */
  trustLog?: { t: number; d: number; why: string }[]
  /** How it shares things out (see sim/regime.ts); missing = mission rations. */
  regime?: import('./regime').RegimeId
  /** Agreed to go on supporting the others on the old terms after new rules. */
  levy?: boolean
  /** Private swaps growing toward a proposal: 1 = ready to ask; negative = turned down lately. */
  drift?: number
  /** Life goods in store, tonnes, and made per sol. */
  goods?: number
  goodsRate?: number
  /** Life goods still to be made by hand from materials the command sent for it, t. */
  craft?: number
  /** What credits are worth here, 0–1.1. */
  buyPower?: number
  /** Granted self-rule: always autonomous, works harder, can't be put back under direct command. */
  charter?: boolean
  /** No new self-rule petition before this time. */
  charterAskT?: number
  /** Send goods up to the orbital shipyard with this outpost's launch facilities (default on). */
  launch?: boolean
  /** Launch facilities' fractional progress (tonnes not yet flown). */
  launchCarry?: number
  /** The landed ark itself. */
  ark?: boolean
  /** Ice-shell worlds: how far the borehole has melted down, km. */
  boreKm?: number
  /** Ice-shell worlds: the borehole has reached the ocean. */
  ocean?: boolean
}

/** The orbital shipyard where the second ark is put together. */
export interface YardState {
  /** When it was finished. */
  t: number
  /** Materials delivered and waiting for assembly. */
  stock: Stock
  items: Record<string, number>
  /** People working in the yard (from the ark's crew or brought up). */
  crew: number
  /** Segment id → assembly progress 0–1 (present once started: its materials are used up then). */
  segments: Record<string, number>
  /** Tonnes delivered so far, all routes. */
  lifted: number
  complete?: boolean
  /** The player already answered the 'ark finished' question. */
  asked?: boolean
  /** Work ordered besides the ark; `p` = how far along, once its materials are there. Its share of the materials is kept for it. */
  job?: { what: 'miner' | 'refinery'; p?: number }
}

/** A random event at a base, waiting for the player to decide. */
export interface GameEvent {
  id: number
  defId: string
  baseId: number
  t: number
  /** Roster ids of the people involved. */
  people: number[]
  vars: Record<string, string | number>
}

export type RequestKind = 'build' | 'reactor' | 'people' | 'life' | 'robots' | 'embryos' | 'fuel'

/** A base asking the ship for something. The player decides what to send. */
export interface SupplyRequest {
  id: number
  baseId: number
  kind: RequestKind
  title: string
  why: string
  /** Buildings the base wants to start once the delivery lands. */
  forBuildings: string[]
  t: number
  /** Flown from the outpost's budget share as soon as a lander is free (see sim/budget.ts). */
  auto?: boolean
  /** Player's ordering: lower goes first. */
  priority?: number
}

export type MissionKind = 'probe' | 'recon' | 'outpost' | 'transport' | 'rescue' | 'airlift'
export type MissionPhase = 'scheduled' | 'descent' | 'surface' | 'hop' | 'ascent' | 'drive' | 'return'

/** A recon team's way over the ground, there or back (sim/roadRecon.ts). */
export interface RoadTrip {
  /** The outpost it left from and goes back to. */
  home: number
  /** Start and end of the present leg, radians. */
  a: { lat: number; lon: number }
  b: { lat: number; lon: number }
  km: number
  done: number
  speedKm: number
}

export interface TransportPayload {
  colonists: number
  crew: number
  robots: number
  embryos: number
  stock: Partial<Stock>
  items: Record<string, number>
}

export interface Mission {
  id: number
  kind: MissionKind
  col: number
  row: number
  baseId?: number
  /** Touched down and handed its people over to the base (still in 'descent' for that step). */
  delivered?: boolean
  phase: MissionPhase
  launchT: number
  phaseStart: number
  phaseEnd: number
  /** Ship position (planet-fixed, planet radii) at launch, for the descent arc. */
  from: [number, number, number]
  payload: TransportPayload
  /** Methalox reserved for the ascent if not refuelled on the ground. */
  ascentProp: number
  name?: string
  /** Recon: drove out from an outpost instead of coming down in a lander. */
  road?: RoadTrip
  /** Recon: sols to stay. */
  staySols?: number
  failed?: boolean
  /** Methalox carried back up to the ship on the ascent, tonnes. */
  fuelUp?: number
  /** A lander sent down empty just to bring ground fuel back up. */
  fuelRun?: boolean
  /** Rescue: which stranded group it is picking up. */
  rescueId?: number
  /** Recon: the team's shelter supplies last until this time. */
  supplyUntil?: number
  /** Held up by a dust storm (already told the player). */
  stormHold?: boolean
  /** Held up by ordinary bad weather rather than a storm: its name (see sim/weather.ts). */
  wxHold?: string
  /** Recon: the player was warned of a storm coming. */
  stormWarned?: boolean
  /** Recon: ordered home early. */
  recalled?: boolean
  /** Uplift: what to bring up from the base, and what was loaded. */
  uplift?: Partial<Stock>
  upCargo?: Partial<Stock>
  /** Recon: index into the survey order (centre, ring of 8, ring of 16) and work done on that tile. */
  surveyIdx?: number
  surveyWork?: number
  /** Recon: tiles this team surveyed. */
  surveyedN?: number
  /** Recon: life support taken from the ship, tonnes. */
  carried?: { food: number; oxygen: number; water: number }
  /** Recon: when the team landed (sim seconds). */
  landT?: number
  /** Recon: dose each team member took on the surface, mSv. */
  dose?: number
  /** Recon: robots broken down / people injured on the surface. */
  robotsDown?: number
  injured?: number
  /** Hours the descent takes (it starts later if the mission waits for a pass). */
  descentH?: number
  /** Airlift: the base it picks up from (the mission flies there first, then hops to baseId). */
  fromBaseId?: number
  /** Airlift: what to pick up at the origin. */
  pickup?: TransportPayload
  /** Airlift: loaded at the origin / delivered at the destination. */
  loaded?: boolean
  hopped?: boolean
  /** Airlift hop: where it took off (for drawing the arc). */
  hopFrom?: { col: number; row: number }
  /** Airlift: methalox for the hop, carried down from the ship or drawn from the origin's ground stock. */
  hopProp?: number
}

/** A ground route between two bases: rover convoys trade goods and carry people. */
export interface Route {
  id: number
  a: number
  b: number
  km: number
  /** Worker-sols to build. */
  labor: number
  progress: number
  done: boolean
  /** Ocean worlds: the two outposts are too far apart now. */
  far?: boolean
  /** Cut by a dust storm somewhere along it. */
  cut?: boolean
  /** Balance stock automatically (default on). */
  auto?: boolean
  /** Recent flow, t/sol (positive = a → b). */
  flow?: Partial<Stock>
  /** Power sent along the route's power line, kW leaving the sender (positive = a → b). */
  kw?: number
}

/** People on the move over the ground: migrants on a route, or a pioneer team heading out to found a new outpost. */
export interface Convoy {
  id: number
  kind: 'migrate' | 'pioneer'
  from: number
  to?: number
  fromCol: number
  fromRow: number
  col: number
  row: number
  km: number
  /** Distance covered, km. */
  done: number
  speedKm: number
  adults: number
  robots: number
  /** Supplies and (for pioneers) the outpost core materials. */
  stock: Partial<Stock>
  /** Pioneers: the new base's name. */
  name?: string
  t0: number
  supplyUntil: number
  held?: boolean
}

/** Survivors of a crash with no lander to fly home, waiting for a rescue. */
export interface Stranded {
  id: number
  col: number
  row: number
  crew: number
  colonists: number
  robots: number
  t: number
  /** When the shelter's air and food run out (humans die; robots wait). */
  until: number
  /** The player has seen the rescue dialog for it. */
  asked?: boolean
}

export interface Storm {
  id?: number
  lat: number
  lon: number
  /** Angular radius, rad (current; grows, then shrinks as the storm dies). */
  radius: number
  endT: number
  startT?: number
  /** Full-grown radius, rad. */
  maxRadius?: number
  /** Drift, rad per sol (planet-fixed). */
  vLat?: number
  vLon?: number
  global?: boolean
  /** Part of the planet's crisis (see sim/crisis.ts), which announces it itself. */
  crisis?: boolean
}

/** What the colony last saw of a storm (from the ship, a weather satellite, or the ground). */
export interface StormObs {
  id: number
  lat: number
  lon: number
  radius: number
  vLat: number
  vLon: number
  /** When it was last seen. */
  t: number
  /** How fast it was growing between the last two sightings, rad/s. */
  grow?: number
  global?: boolean
}

export interface Climate {
  temperatureK: number
  pressureKPa: number
  /** Accumulated artificial greenhouse forcing, K. */
  forcingK: number
}

export interface LogEntry {
  t: number
  level: 'info' | 'good' | 'warn' | 'bad'
  text: string
}

export interface PendingPlaneChange {
  inc: number
  prop: number
}

export type FindKind = 'lavaTube' | 'iceVein' | 'oreVein'

export interface FieldFind {
  col: number
  row: number
  kind: FindKind
  t: number
}

export interface GameState {
  /** Save format version (see src/save/migrate.ts). */
  version: number
  seed: string
  planetId: string
  /** The planet's name when it differs from its archetype's (a later generation's new world). */
  planetName?: string
  /** Ice-shell worlds: when the ocean was first reached, where, and what the command decided about it. */
  ocean?: { t: number; baseId: number; choice?: 'protect' | 'study' | 'exploit' }
  /** Low-fuel warnings already shown (1 = early, 2 = last); drops back as the ark's tanks recover. */
  fuelWarn?: number
  /** Planet size relative to its archetype (radius; gravity scales with it). Missing = 1. */
  planetScale?: number
  tierId: string
  missionId: string
  t: number
  rng: number
  orbit: Orbit
  pendingPlane: PendingPlaneChange | null
  ship: ShipState
  /** Best orbital scan quality per tile, 0–1. */
  scan: number[]
  /** 1 if ground truth is known. */
  surveyed: number[]
  bases: BaseState[]
  missions: Mission[]
  storms: Storm[]
  /** Ocean worlds: rings of fast water passing near outposts, and relocations finished so far. */
  eddies?: import('./ocean').Eddy[]
  seaMoves?: number
  /** Ocean worlds: sols the floating city has kept itself. */
  citySols?: number
  stormObs?: StormObs[]
  /** The AGI has explained once what a cut link means. */
  cutTold?: boolean
  /** Recon missions with a storm bearing down, waiting for the player to decide. */
  stormAlerts?: number[]
  /** Newly sighted storms the player hasn't been told about yet. */
  stormNews?: number[]
  /** Which new storms pop up a dialog: all of them, or only ones near bases and teams. */
  stormNotify?: 'all' | 'near' | 'off'
  /** The planet's great crisis, from its warning to its end (see sim/crisis.ts). */
  crisis?: import('./crisis').CrisisState
  /** When the next one starts. */
  crisisNextT?: number
  /** Crises lived through, oldest first. */
  crisisLog?: import('./crisis').CrisisRecord[]
  /** A crisis dialog waiting to be shown. */
  crisisNews?: 'warn' | 'start' | 'end'
  /** The meteorite on its way, when the next one is due, how many there have been, the last one that struck, and news of it to show (see sim/meteor.ts). */
  meteor?: import('./meteor').MeteorState
  meteorNextT?: number
  meteorN?: number
  meteorLast?: import('./meteor').MeteorRecord
  meteorNews?: 'warn' | 'near' | 'hit'
  /** Asteroids found, mining ships and ore under way (see sim/mining.ts); missing = not opened. */
  mining?: import('./mining').MiningState
  /** Fresh craters found, oldest first. */
  craters?: import('./meteor').FreshCrater[]
  /** Standing policies (see sim/policy.ts); missing = the default. */
  policies?: Partial<Record<import('./policy').PolicyAxis, string>>
  /** The commander's budget; missing until there is enough to share out (see sim/budget.ts). */
  budget?: import('./budget').BudgetState
  /** Features opened so far, the one waiting to be introduced, and when the next may be (see sim/unlock.ts). */
  features?: import('./unlock').FeatureId[]
  featureNews?: import('./unlock').FeatureId
  featureT?: number
  /** When each was last changed. */
  policyT?: Partial<Record<import('./policy').PolicyAxis, number>>
  /** When the next storm forms, if one is scheduled (the first one comes early so players meet the system). */
  nextStormT?: number
  climate: Climate
  research: number
  /** Research directions past the basic topics (see sim/research.ts); missing = not open yet. */
  study?: import('./research').StudyState
  /** The ark's AGI developing its successor (see sim/nextgen.ts); missing = not proposed yet. */
  next?: import('./nextgen').NextState
  /** A later ark's AGI; missing = the first ark's. */
  agi?: import('./nextgen').ArkAgi
  unlocked: string[]
  log: LogEntry[]
  selfSufficientSols: number
  /** Last time the ark shipped food, water or oxygen down. */
  lifeAidT?: number
  outcome: null | 'won' | 'lost'
  outcomeText: string
  nextId: number
  /** Optional guided tutorial progress (absent in older saves). */
  /** Guide progress; `min` = folded to its one-line header by the player. */
  tutorial?: { step: number; enabled: boolean; min?: boolean }
  /** Page of the captain's opening briefing while it is still to be shown (absent once done, and in older saves). */
  briefing?: number
  /** Named people and robots (awake crew, colonists on the ground, robots). */
  roster?: import('./roster').Person[]
  /** The dead, most recent last. */
  fallen?: import('./roster').Fallen[]
  /** Open outpost events waiting for a decision. */
  events?: GameEvent[]
  stranded?: Stranded[]
  /** Field discoveries made by recon teams. */
  finds?: FieldFind[]
  routes?: Route[]
  convoys?: Convoy[]
  /** Pop request dialogs automatically (default on); off = handle them from the ship's request list. */
  requestPopups?: boolean
  /** Open supply requests from bases. */
  requests?: SupplyRequest[]
  /** `${baseId}:${kind}` → time before which that base will not ask again. */
  requestQuiet?: Record<string, number>
  /** Milestones, births, generations (see saga.ts). */
  saga?: import('./saga').SagaState
  /** What outposts remember of the command's decisions. */
  memories?: import('./saga').Memory[]
  /** Events that come back later. */
  followups?: import('./saga').FollowUp[]
  yard?: YardState
  /** Gravity-well worlds: the colony's first own rocket to orbit. */
  liftoff?: import('./liftoff').LiftoffState
}
