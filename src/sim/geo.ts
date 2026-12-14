/**
 * Planet-fixed coordinates. The planet's spin axis is +Y. Longitude follows
 * three.js SphereGeometry's u coordinate so equirectangular textures line up:
 *   dir = (-cos(lon)·cos(lat), sin(lat), sin(lon)·cos(lat)), lon ∈ [0, 2π).
 */
export type Vec3 = [number, number, number]

export const DEG = Math.PI / 180

export function dirFromLatLon(lat: number, lon: number): Vec3 {
  const c = Math.cos(lat)
  return [-Math.cos(lon) * c, Math.sin(lat), Math.sin(lon) * c]
}

export function latLonFromDir(x: number, y: number, z: number): { lat: number; lon: number } {
  const r = Math.hypot(x, y, z) || 1
  const lat = Math.asin(Math.max(-1, Math.min(1, y / r)))
  let lon = Math.atan2(z, -x)
  if (lon < 0) lon += Math.PI * 2
  return { lat, lon }
}

/** Great-circle angle between two directions given as lat/lon, radians. */
export function angularDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const s = Math.sin((lat2 - lat1) / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin((lon2 - lon1) / 2) ** 2
  return 2 * Math.asin(Math.min(1, Math.sqrt(s)))
}

/** Human-readable lat/lon, east longitude in [-180, 180]. */
export function formatLatLon(lat: number, lon: number): string {
  const la = lat / DEG
  let lo = lon / DEG
  if (lo > 180) lo -= 360
  return `${Math.abs(la).toFixed(1)}°${la >= 0 ? 'N' : 'S'} ${Math.abs(lo).toFixed(1)}°${lo >= 0 ? 'E' : 'W'}`
}
