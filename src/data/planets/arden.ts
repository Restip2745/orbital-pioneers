import type { PlanetArchetype } from '../types'

/**
 * Arden b — a cold, dry, rocky world a little larger than Mars, with a thin
 * CO₂ atmosphere and no global magnetic field. Fictional, but every number is
 * in a physically plausible range.
 */
export const ARDEN: PlanetArchetype = {
  id: 'cold-arid-rocky',
  name: '阿登 b',
  tagline: '寒冷乾燥的岩質行星。水冰埋在地下要開採，靠太陽能過活，沙塵暴是日常。',
  difficulty: {
    level: 2, power: 2, supplies: 2, lift: 2, hazards: 3,
    note: '最標準的一顆：各種資源都有，其他星球的玩法都是從這裡變化出來的。靠太陽能過活，沙塵暴來之前要先存好糧食和氧氣。',
  },
  description: '寒冷乾燥的岩質行星，大氣稀薄，以 CO₂ 為主，沒有全球磁場。極區與低窪盆地下埋有水冰。',
  radiusKm: 3900,
  impacts: 'mars',
  gravity: 4.2,
  dayHours: 26.4,
  pressureKPa: 1.2,
  temperatureK: 218,
  atmosphere: { co2: 0.95, n2: 0.03, o2: 0.001, ar: 0.019 },
  surfaceRadiation: 0.6,
  insolation: 0.5,
  asteroids: true,
  minOrbitKm: 180,
  capReserveKPa: 6,
  surface: ['solid', 'ice'],
  terrain: {
    reliefKm: 18,
    frequency: 1.6,
    octaves: 6,
    craters: 70,
    polarCapLat: 72,
  },
  palette: {
    low: '#5a3a2a',
    mid: '#a0674a',
    high: '#d9b38c',
    ice: '#eef2f5',
    atmosphere: [0.95, 0.65, 0.45],
  },
  dustStormChance: 0.03,
}
