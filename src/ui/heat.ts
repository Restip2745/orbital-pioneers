/** Colour scale of the temperature map, shared by the globe and its legend. */
const STOPS: [number, number, number][] = [[58, 52, 168], [44, 122, 226], [92, 204, 224], [232, 232, 170], [250, 170, 62], [226, 62, 38]]

/** 0 = the coldest this world gets, 1 = the warmest. */
export function heatColor(v: number): [number, number, number] {
  const x = Math.max(0, Math.min(1, v)) * (STOPS.length - 1)
  const i = Math.min(STOPS.length - 2, Math.floor(x)), t = x - i
  return STOPS[i].map((c, k) => Math.round(c + (STOPS[i + 1][k] - c) * t)) as [number, number, number]
}

export const HEAT_CSS = `linear-gradient(90deg, ${STOPS.map(c => `rgb(${c.join(',')})`).join(', ')})`
