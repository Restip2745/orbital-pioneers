/**
 * Content definitions. Everything the player can meet in a game (planets,
 * buildings, ship cargo, orbital facilities, mission loadouts) is described
 * here as plain data. The simulation reads these shapes and never names a
 * specific planet or tech, so a new planet type or tech tier is a new data
 * file, not a code change.
 */
import type { Difficulty } from './difficulty'

/** Surface tags a building can require or forbid (see Envelope). */
export type SurfaceTag = 'solid' | 'ocean' | 'ice' | 'gas'

/** The environmental range a building or unit can operate in. */
export interface Envelope {
  /** Max local surface radiation, mSv per day. */
  maxRadiation?: number
  /** Allowed surface tags; the tile must have at least one. */
  surfaces?: SurfaceTag[]
  /** Max terrain slope in degrees at the site. */
  maxSlope?: number
}

export interface TerrainParams {
  /** Peak-to-trough relief in km (real, not exaggerated). */
  reliefKm: number
  /** Base noise frequency; higher = more, smaller features. */
  frequency: number
  octaves: number
  /** Number of impact craters stamped on the height field. */
  craters: number
  /** Latitude (deg) above which polar ice caps start. */
  polarCapLat: number
  /** Ice-shell worlds: thinnest and thickest shell over the ocean, km. */
  shellKm?: [number, number]
  /** Methane-sea worlds: share of the surface under liquid hydrocarbons, roughly (seas gather toward the poles). */
  seaCover?: number
}

/** How a world's regional hazard behaves. Missing fields keep Arden's dust-storm values. */
export interface StormParams {
  /** Chance a storm sweeping the planet is global instead of regional. */
  globalChance?: number
  /** Radius range, degrees. */
  radiusDeg?: [number, number]
  /** Lifetime range, sols. */
  sols?: [number, number]
  /** Eastward drift range, degrees per sol (0 = fixed in place). */
  driftDeg?: [number, number]
  /** Ocean worlds: they form over warm water, move west and poleward, and fade over cold water. */
  cyclones?: boolean
  /** Storms start over thin-shell ground (vents) instead of anywhere. */
  atVents?: boolean
  /**
   * Tidally locked worlds: gales form along the terminator, where cold air from
   * the night side pours toward the day side, and blow sunward across it
   * (driftDeg is then the sunward speed).
   */
  atTerminator?: boolean
  /** Share of solar output left inside a storm (default 0.2: dust on the panels). */
  solarMul?: number
}

/**
 * A world that always shows the same face to its star: the star stands still
 * in the sky, the day side never cools and the night side never warms.
 * One sol is one orbit of the star (which is also one turn of the planet).
 */
export interface TidalLock {
  /** Longitude of the substellar point (the star straight overhead), degrees. */
  substellarLonDeg: number
  /** Half-width of the habitable twilight band either side of the terminator, degrees of star elevation. */
  bandDeg: number
  /** Temperatures: night-side floor, at the terminator, at the substellar point, K. */
  nightK: number
  terminatorK: number
  substellarK: number
}

/** What a planet changes in a tech tier's building list. */
export interface PlanetBuildingRules {
  /** Not offered on this world. */
  remove?: string[]
  /** Fields replaced on this world (name, description, rates...). */
  patch?: Record<string, Partial<BuildingDef>>
  /** Facilities only this world has. */
  add?: BuildingDef[]
  /** Orbital facilities not offered on this world. */
  removeOrbital?: string[]
  /** Fields replaced on orbital facilities. */
  patchOrbital?: Record<string, Partial<OrbitalFacilityDef>>
}

export interface PlanetPalette {
  low: string
  mid: string
  high: string
  ice: string
  /** Salt and organic stains along cracks (ice-shell worlds); dark organic dunes (methane-sea worlds). */
  stain?: string
  /** Liquid seas (methane-sea worlds). */
  sea?: string
  /** Storm clouds seen from orbit, shadowed and lit sides, 0–1 RGB (default: ochre dust). */
  storm?: [[number, number, number], [number, number, number]]
  /** The star's light (tidally locked worlds around red dwarfs), 0–1 RGB. */
  sunColor?: [number, number, number]
  atmosphere: [number, number, number]
}

/** A kind of planet. A game picks one archetype + a seed. */
export interface PlanetArchetype {
  id: string
  name: string
  description: string
  /** How hard it is to settle, for the destination pickers (see data/difficulty.ts). */
  difficulty: Difficulty
  radiusKm: number
  /** Which measured impact rate it goes by (see IMPACTS in sim/meteor.ts); missing = like Earth and the Moon. */
  impacts?: 'mars' | 'inner' | 'outer'
  /** Surface gravity, m/s². μ = g·R². */
  gravity: number
  /** Sidereal day, hours (one sol). Tidally locked worlds: the orbital period. */
  dayHours: number
  /**
   * One turn under the sun, hours, on a world that spins far slower than people
   * live (default: dayHours). dayHours stays the colony's working day (the sol).
   * With it set, panels only work while the sun is up and an outpost has to get
   * through nights many sols long (see sim/longnight.ts).
   */
  rotationHours?: number
  /** Latitude the sun stands over, degrees (default 6.5). */
  sunLatDeg?: number
  /** Surface pressure, kPa. */
  pressureKPa: number
  /** Mean surface temperature, K. */
  temperatureK: number
  /** Atmospheric composition, fractions summing to ~1. */
  atmosphere: { co2: number; n2: number; o2: number; ar: number }
  /** Unshielded surface dose, mSv/day. */
  surfaceRadiation: number
  /** Solar constant at the planet as fraction of Earth's (1361 W/m²). */
  insolation: number
  /** Atmospheric drag starts to matter below this altitude, km. */
  minOrbitKm: number
  /** CO2 frozen in polar caps that warming can release, kPa equivalent. */
  capReserveKPa: number
  surface: SurfaceTag[]
  terrain: TerrainParams
  palette: PlanetPalette
  /** Probability per day of a regional dust storm starting. */
  dustStormChance: number
  /** Terrain generator: a rocky crust (default) or an ice shell over a global ocean. */
  style?: 'rocky' | 'iceShell' | 'methaneSea' | 'tidalLock' | 'lunar' | 'ocean'
  /** Tidally locked to its star (see TidalLock). */
  tidalLock?: TidalLock
  /** Finished convoy routes also carry power lines: a base with surplus power feeds the other end. */
  powerLines?: { kw: number; lossPer1000Km: number }
  /** Extra regions of reach for every outpost's hinterland (long haul roads). */
  annexRangeBonus?: number
  /** Asteroids on orbits like this one's can be reached and mined (see sim/mining.ts). */
  asteroids?: boolean
  /** No air to brake in: landers burn all the way down, the ark can't aerobrake. */
  airless?: boolean
  /**
   * Life-support power per person relative to Arden (1). A cold, dense
   * atmosphere carries heat off the habitats, so keeping people warm costs more.
   */
  lifePowerMul?: number
  /** Thick haze: the sky is lit but the sun never shows as a disc, and the ground is hazy from orbit. */
  hazy?: boolean
  /**
   * The game's text is written for Arden. On another world these words are
   * swapped wherever text is shown (log, reports, panels): longest first,
   * e.g. [['沙塵暴', '冰羽'], ['甲烷液氧', '氫氧推進劑']].
   */
  rename?: [string, string][]
  /**
   * The lander's propellant tanks hold this share of the mass they were built
   * for (e.g. liquid hydrogen in tanks sized for methalox, a sixth of the
   * density). The ark starts with this share of its mission's lander fuel.
   */
  landerFuelMul?: number
  /** What ice and carbon works still yield where there is next to none, share of nominal (default 0.2). */
  dryFloor?: number
  /** How much the seed may change the planet's size, ± fraction (default 0.2). */
  sizeSpread?: number
  /**
   * The ark lands with its stasis pods running (the crew braces them for the
   * descent) and the sleepers are woken on the ground as beds, air and food
   * allow, instead of all at once. For worlds where landing early is the plan.
   */
  arkPodsLand?: boolean
  /** Share of the orbital speed the ark's engine has to kill when it lands (default 0.4; dense air takes more). */
  arkEntryShare?: number
  /**
   * A gravity well too deep for chemical rockets. The long goal is the
   * colony's first own rocket to orbit (milestone 突破重力井) instead of the
   * second ark: a finished launch complex (launchpad) with this much fuel
   * (methalox stock) and crew on hand flies it.
   */
  liftoff?: { fuelT: number; adults: number }
  /** Changes to the tier's lander for this world (a type built for it). */
  lander?: Partial<LanderDef>
  storms?: StormParams
  buildings?: PlanetBuildingRules
  /** Short line for the new-game picker. */
  tagline?: string
}

export interface ResourceBag {
  metals?: number
  polymers?: number
  parts?: number
  water?: number
  food?: number
  oxygen?: number
  methalox?: number
}

export type ResourceKey = keyof ResourceBag

/** Build-menu groups, so a growing list of facilities stays easy to scan. */
export type BuildCategory = 'living' | 'energy' | 'extraction' | 'production' | 'logistics' | 'science'

/** A ground building. Rates are per sol unless noted. */
export interface BuildingDef {
  id: string
  name: string
  description: string
  cost: ResourceBag
  /** Labour to build, worker-sols. */
  labor: number
  /** Electrical power, kW. Positive = produces. */
  power: number
  /** Staff needed to run it. Robots count as staff unless humanOnly. */
  staff: number
  /** How often it breaks down relative to a machine (1). Shells with no moving parts wear slower. */
  wear?: number
  humanOnly?: boolean
  produces?: ResourceBag
  consumes?: ResourceBag
  /** People housed. */
  housing?: number
  /** People protected by radiation shielding. */
  shielding?: number
  /** Embryos gestated in parallel. */
  gestation?: number
  /** Global greenhouse forcing added, K per year. */
  terraformKPerYear?: number
  /** Peak solar output, kW; scaled by latitude, dust and insolation. */
  solarPeakKw?: number
  /** Output scales with the tile's ice (water), metal, carbon richness, ocean heat under a thin shell, river runoff, or steady terminator wind (the last three scale power too). */
  scalesWith?: 'ice' | 'metal' | 'carbon' | 'heat' | 'flow' | 'wind'
  /** Ice-shell worlds: can only be put up where the shell is at most this thick, km. */
  maxShellKm?: number
  /** Melts a borehole down through the ice shell, km per sol at full staffing. */
  drillKmPerSol?: number
  /** Needs an open borehole to the ocean at this outpost. */
  needsOcean?: boolean
  /** Methane-sea worlds: a floating platform, put up only in a hinterland region out on the sea (and only such facilities go there). */
  onSea?: boolean
  /** Ocean worlds: works the sea floor, so it needs a peak or ridge no deeper than this in its region, km, with hot vents on it. */
  maxDepthKm?: number
  /** Ocean worlds: deck places it takes up (default 1; 0 = floats by itself or hangs below deck), and places it adds. */
  deck?: number
  deckSlots?: number
  /** Energy store for nights many sols long: what it can deliver, kW, how much it holds, MWh, and the share of the charge that comes back. */
  storage?: { kw: number; mwh: number; efficiency: number }
  /** Receives beamed power from orbit. */
  rectenna?: boolean
  /** Allows ground refuelling of landers and removes landing risk. */
  landingPad?: boolean
  /** Not offered in the build menu (e.g. the outpost core landed by a kit). */
  hidden?: boolean
  /** Requires one unit of a special ship item (e.g. reactor core). */
  requiresItem?: string
  envelope?: Envelope
  /** Build-menu group. */
  category?: BuildCategory
  /** Lowest outpost level (1–4) that can build it. */
  minLevel?: number
  /** Facilities that must already stand at the outpost. */
  requires?: string[]
  /** Can be put up in a hinterland region (its output is hauled to the outpost). */
  annex?: boolean
  /** Assembles a robot every this many sols at full staffing (uses one precision electronics module each). */
  robotSols?: number
  /** Makes ship-only items on the ground, units per sol. */
  makesItems?: Record<string, number>
  /** Makes life goods (what credits buy), t per sol at full staffing. */
  makesGoods?: number
  /** Research points per sol at full staffing. */
  research?: number
  /** Multiplies the cargo capacity of this outpost's routes and cuts hinterland haul losses. */
  logistics?: number
  /** Ice output ignores the depth of the ice table (deep drilling). */
  deep?: boolean
  /** Sends cargo up to the orbital shipyard: tonnes per sol at full staffing, fuel per tonne, and what it can fly. */
  launch?: { tPerSol: number; methaloxPerT?: number; only?: ('metals' | 'polymers' | 'parts' | 'water')[]; items?: boolean }
}

/** A facility the ship fabricates and places in orbit. */
export interface OrbitalFacilityDef {
  id: string
  name: string
  description: string
  cost: ResourceBag
  /** Ship fabricator time, sols. */
  buildSols: number
  /** Ship power draw while operating, kW. */
  shipPower: number
  /** Power delivered to bases with a rectenna, kW total. */
  beamedPowerKw?: number
  /** Extra sunlight at the surface, fraction. */
  solarBoost?: number
  /** Global warming forcing, K per year. */
  terraformKPerYear?: number
  /** Robot work efficiency multiplier. */
  robotEfficiency?: number
  /** Weather satellite: whole-planet storm tracking and forecasts. */
  weather?: boolean
  /** Space telescope: sees meteorites coming (see sim/meteor.ts). */
  telescope?: boolean
  /** Precision electronics modules it takes. */
  electronics?: number
  /** Takes in boxes of asteroid ore and refines them (see sim/mining.ts). */
  refinery?: boolean
  /** The orbital shipyard where the next ark is assembled (too big for the hangar; built alongside). */
  shipyard?: boolean
}

/** One section of the next ark, put together in the orbital shipyard. */
export interface ArkSegmentDef {
  id: string
  name: string
  description: string
  cost: ResourceBag
  items?: Record<string, number>
  /** Assembly time with a full yard crew, sols. */
  sols: number
  /** Segments that must be finished first. */
  after?: string[]
}

/** Something the ship fabricator can make that goes into ship stock. */
export interface ShipProductDef {
  id: string
  name: string
  cost: ResourceBag
  buildSols: number
  /** What the product adds to ship stock. */
  yields: { probes?: number; robots?: number; outpostKits?: number; landers?: number; items?: Record<string, number>; stock?: Partial<Record<'metals' | 'polymers' | 'parts', number>> }
}

/** How colonists travel. */
export interface CargoTypeDef {
  id: 'stasis' | 'embryo' | 'robot'
  name: string
  description: string
  /** Tonnes per unit. */
  massT: number
  /** Standby power per unit aboard ship, kW. */
  standbyKw: number
}

export interface LanderDef {
  name: string
  dryMassT: number
  payloadT: number
  passengers: number
  /** Specific impulse, s. */
  isp: number
  /** Fraction of orbital speed that must come from engines on descent. */
  descentDvFactor: number
  /** Ascent Δv as multiple of orbital speed (gravity + drag losses). */
  ascentDvFactor: number
  /** Hours: descent, surface ops, ascent + rendezvous. */
  descentHours: number
  surfaceHours: number
  ascentHours: number
}

export interface ShipDef {
  name: string
  /** Hull + modules, without consumables or cargo, tonnes. */
  dryMassT: number
  /** Main engine specific impulse, s (nuclear thermal). */
  isp: number
  /** Reactor electric output, kW. */
  reactorKw: number
  /** Base hotel load (life support, computers, thermal), kW. */
  baseLoadKw: number
  /** Dose rate for awake crew aboard, mSv/day. */
  crewDose: number
  scanSwathDeg: number
  landers: number
}

/** A tech tier bundles everything available to one generation of ship. */
export interface TechTier {
  id: string
  name: string
  description: string
  ship: ShipDef
  lander: LanderDef
  cargo: CargoTypeDef[]
  buildings: BuildingDef[]
  orbital: OrbitalFacilityDef[]
  products: ShipProductDef[]
  /** Kit landed to found a new outpost. */
  outpostKit: { massT: number; housing: number; solarPeakKw: number; cost: ResourceBag }
  /** What makes a good landing site for this generation of ship (used by the site advisor). */
  siting: SitingCriteria
  /** The sections of the next ark, assembled in orbit. */
  arkSegments: ArkSegmentDef[]
}

/**
 * Site-selection weights for a tech tier. Each weight says how much that
 * property matters; the hard limits rule a site out entirely. A future tier
 * (say, shielded habitats or floating platforms) changes these numbers, and
 * the advisor's recommendations follow.
 */
export interface SitingCriteria {
  /** Steepest slope the landers can set down on, degrees. */
  maxSlopeDeg: number
  /** Weakest ground the base can be built on, 0–1. */
  minBearing: number
  /** Highest surface dose the habitats tolerate, mSv/sol. */
  maxRadiation: number
  weights: {
    water: number
    solar: number
    metal: number
    flat: number
    warmth: number
  }
}

/** Starting loadout chosen on the title screen. */
export interface MissionProfile {
  id: string
  name: string
  description: string
  tier: string
  stock: Required<Pick<ResourceBag, 'metals' | 'polymers' | 'parts' | 'water' | 'food' | 'oxygen' | 'methalox'>> & {
    hydrogen: number
  }
  /** Ark modules in the slots (see data/modules.ts). */
  modules: string[]
  /** Satellites stowed in hangar bays, deployed on arrival (orbital facility ids). */
  sats?: string[]
  crew: number
  stasis: number
  embryos: number
  robots: number
  probes: number
  outpostKits: number
  items: Record<string, number>
}
