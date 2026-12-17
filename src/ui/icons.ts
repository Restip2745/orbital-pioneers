/**
 * Small line icons (24×24, stroke = currentColor) for the compact stat grids.
 * Each entry is the inner SVG markup.
 */
const P: Record<string, string> = {
  flag: '<path d="M5 21V4"/><path d="M5 4h11l-2 4 2 4H5"/>',
  wrench: '<path d="M14.5 4.5a4.5 4.5 0 0 0-5.8 5.8L3.5 15.5a2 2 0 0 0 2.8 2.8l5.2-5.2a4.5 4.5 0 0 0 5.8-5.8l-2.8 2.8-2.2-.6-.6-2.2z"/>',
  yard: '<path d="M3 20h18"/><path d="M5 20V8l7-4 7 4v12"/><path d="M9 20v-6h6v6"/><path d="M5 8h14"/>',
  handshake: '<path d="M3 12l4-4 4 2 3-2 4 1 3 3"/><path d="M7 8v6l4 4 2-2 2 2 3-3-4-4"/>',
  reactor: '<circle cx="12" cy="12" r="2"/><ellipse cx="12" cy="12" rx="9" ry="3.6"/><ellipse cx="12" cy="12" rx="9" ry="3.6" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="9" ry="3.6" transform="rotate(120 12 12)"/>',
  fuel: '<rect x="5" y="4" width="10" height="16" rx="1.5"/><path d="M15 8h2.5a1.5 1.5 0 0 1 1.5 1.5V17a1.5 1.5 0 0 0 3 0V8l-3-3"/><path d="M7.5 8h5"/>',
  hydrogen: '<circle cx="12" cy="12" r="9"/><path d="M9 8v8M15 8v8M9 12h6"/>',
  dv: '<path d="M4 18c4-10 10-13 16-13"/><path d="M15 4h5v5"/>',
  flame: '<path d="M12 21c-4 0-6.5-2.6-6.5-6 0-3.5 3-5.5 3.5-9 2 1.3 3 3 3 5 1-1 1.6-2.3 1.6-3.6C16 9 18.5 11.6 18.5 15c0 3.4-2.5 6-6.5 6z"/>',
  mass: '<path d="M6 9h12l2 11H4z"/><circle cx="12" cy="6" r="2.5"/>',
  person: '<circle cx="12" cy="7" r="3.2"/><path d="M5 21c0-4 3-7 7-7s7 3 7 7"/>',
  child: '<circle cx="12" cy="9" r="2.6"/><path d="M7.5 20c0-3 2-5.5 4.5-5.5s4.5 2.5 4.5 5.5"/>',
  dose: '<circle cx="12" cy="12" r="1.8"/><path d="M12 10.2V3.5a8.5 8.5 0 0 1 7.4 4.3l-5.8 3.3M10.4 13l-5.8 3.3a8.5 8.5 0 0 0 7.4 4.2M13.6 13l5.8 3.3a8.5 8.5 0 0 1-7.4 4.2"/>',
  stasis: '<path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9"/><path d="M9.5 4.5 12 7l2.5-2.5M9.5 19.5 12 17l2.5 2.5"/>',
  embryo: '<circle cx="12" cy="12" r="8.5"/><path d="M9.5 14.5a3 3 0 1 1 3.5-4.8c.8 1.3.3 3.3-1.5 3.3"/>',
  robot: '<rect x="5" y="8" width="14" height="11" rx="2"/><path d="M12 8V4.5"/><circle cx="12" cy="3.5" r="1"/><circle cx="9" cy="13" r="1.2"/><circle cx="15" cy="13" r="1.2"/><path d="M3 12v4M21 12v4"/>',
  lander: '<path d="M12 3l4 6v5H8V9z"/><path d="M8 14l-3 6M16 14l3 6M4 20h3M17 20h3M12 14v3"/>',
  probe: '<path d="M12 3v12"/><path d="M8.5 11.5 12 15l3.5-3.5"/><path d="M6 20h12"/><path d="M9 3h6"/>',
  kit: '<path d="M12 3 20 7.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5 12 12l8-4.5M12 12v9"/>',
  core: '<rect x="7" y="3" width="10" height="18" rx="5"/><path d="M12 7v10M9.5 9.5h5M9.5 14.5h5"/>',
  metals: '<path d="M3 17l3-7h12l3 7z"/><path d="M7.5 10 9 6h6l1.5 4"/>',
  polymers: '<circle cx="6" cy="7" r="2.2"/><circle cx="18" cy="7" r="2.2"/><circle cx="12" cy="17" r="2.2"/><path d="M8 8l2.8 7.2M16 8l-2.8 7.2M8.2 7h7.6"/>',
  parts: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>',
  water: '<path d="M12 3c3.5 4.5 6 7.8 6 11a6 6 0 0 1-12 0c0-3.2 2.5-6.5 6-11z"/>',
  food: '<path d="M5 19c0-8 5-13 14-14-1 9-6 14-14 14z"/><path d="M5 19l8-8"/>',
  oxygen: '<circle cx="8.5" cy="12" r="5"/><path d="M15.5 13.5h4l-4 5h4"/>',
  elevation: '<path d="M2 20 9 8l4 6 3-4 6 10z"/>',
  slope: '<path d="M3 20h18L3 7z"/><path d="M8 20a5 5 0 0 0-1.5-3.6"/>',
  ice: '<path d="M12 2l3 5-3 5-3-5zM12 12l3 5-3 5-3-5z"/><path d="M4 9l4 3-4 3M20 9l-4 3 4 3"/>',
  depth: '<path d="M3 6h18"/><path d="M12 6v13"/><path d="M8.5 15.5 12 19l3.5-3.5"/><path d="M3 10h4M17 10h4" opacity=".6"/>',
  metal: '<path d="M4 15l4-9 5 3 7-2-3 11-8 2z"/><path d="M8 6l1 9 8-1" opacity=".6"/>',
  temp: '<path d="M10 4a2 2 0 0 1 4 0v9.5a4 4 0 1 1-4 0z"/><path d="M12 9v8"/>',
  radiation: '<circle cx="12" cy="12" r="1.8"/><path d="M12 10.2V3.5a8.5 8.5 0 0 1 7.4 4.3l-5.8 3.3M10.4 13l-5.8 3.3a8.5 8.5 0 0 0 7.4 4.2M13.6 13l5.8 3.3a8.5 8.5 0 0 1-7.4 4.2"/>',
  bearing: '<path d="M4 20h16"/><path d="M6 16h12v4H6z"/><path d="M12 3v10M9 10l3 3 3-3"/>',
  toxic: '<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4A2 2 0 0 0 19 18l-5-9V3"/><path d="M7.5 15h9"/>',
  risk: '<path d="M12 3 22 20H2z"/><path d="M12 10v4.5M12 17.2v.3"/>',
  house: '<path d="M3 11 12 4l9 7"/><path d="M5.5 9.5V20h13V9.5"/><path d="M10 20v-5h4v5"/>',
  shield: '<path d="M12 3 20 6v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>',
  power: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/>',
  labor: '<path d="M14 6l4 4-9.5 9.5a2.8 2.8 0 0 1-4-4z"/><path d="M13 4.5 19.5 11"/>',
  staff: '<circle cx="8" cy="8" r="2.6"/><circle cx="16" cy="8" r="2.6"/><path d="M3 19c0-3 2.2-5.5 5-5.5s5 2.5 5 5.5M11 19c0-3 2.2-5.5 5-5.5s5 2.5 5 5.5"/>',
  scan: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><path d="M12 12 18 6"/>',
  research: '<path d="M9 3h6M10 3v5L5 18a2 2 0 0 0 1.8 3h10.4A2 2 0 0 0 19 18L14 8V3"/><circle cx="10" cy="15" r="1"/><circle cx="14" cy="17" r="1"/>',
  orbit: '<circle cx="12" cy="12" r="3.5"/><ellipse cx="12" cy="12" rx="10" ry="4.5" transform="rotate(-20 12 12)"/>',
  layers: '<path d="M12 3 3 8l9 5 9-5z"/><path d="m3 12 9 5 9-5"/><path d="m3 16 9 5 9-5"/>',
  planet: '<circle cx="12" cy="12" r="7"/><path d="M3 15c3 2 15-1 18-6"/>',
  ship: '<path d="M4 12h11l5-3v6l-5-3"/><path d="M7 9v6M10 8v8"/><path d="M4 10v4"/>',
  units: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1.2"/><circle cx="4.5" cy="12" r="1.2"/><circle cx="4.5" cy="18" r="1.2"/>',
  tilt: '<path d="M3 18 8 8h13l-5 10z"/><path d="M12 13v-9M9.5 6.5 12 4l2.5 2.5"/>',
  topdown: '<rect x="4" y="9" width="16" height="11" rx="1"/><path d="M12 7V2M9.5 4.5 12 7l2.5-2.5"/>',
  target: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  methalox: '<path d="M12 21c-4 0-6.5-2.6-6.5-6 0-3.5 3-5.5 3.5-9 2 1.3 3 3 3 5 1-1 1.6-2.3 1.6-3.6C16 9 18.5 11.6 18.5 15c0 3.4-2.5 6-6.5 6z"/>',
}

export function icon(name: string): string {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] ?? P.scan}</svg>`
}

export const STOCK_ICON: Record<string, string> = {
  metals: 'metals', polymers: 'polymers', parts: 'parts', water: 'water', food: 'food', oxygen: 'oxygen', methalox: 'methalox',
}
