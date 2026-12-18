/**
 * Painted event scenes: a background plate in the portraits' cel-shaded style, with separately
 * painted parts (lander, outpost...) layered on top and moved by CSS. Every layer is placed in
 * percent of a 3:1 stage that covers the dialog's art strip, so the scene crops like the plate.
 * Kinds without a painting yet return null and keep the vector vignette.
 */
const files = import.meta.glob('./art/*.webp', { eager: true, query: '?inline', import: 'default' }) as Record<string, string>
const art = (name: string): string => files[`./art/${name}.webp`] ?? ''

/** Where a part sits on the plate it was painted into (percent of the 3:1 stage). */
interface Spot { left: number; top: number; width: number; height: number }
const LANDER: Spot = { left: 22.5, top: 14.1, width: 22.2, height: 78.2 }
const OUTPOST: Spot = { left: 55.1, top: 43.7, width: 26.3, height: 39.3 }

const at = (s: Spot) => `left:${s.left}%;top:${s.top}%;width:${s.width}%;height:${s.height}%`
const img = (name: string, cls = '') => `<img class="sc-img ${cls}" src="${art(name)}" alt="" draggable="false">`

/** The lander with its exhaust: the flame sits on the nozzle (50% across, 86% down the sprite). */
function lander(cls: string, flame: boolean): string {
  return `<div class="sc-part ${cls}" style="${at(LANDER)}">
    ${flame ? '<i class="sc-flame"></i>' : ''}${img('lander')}</div>`
}

const SCENES: Record<string, () => string> = {
  // A crew lander brings medicine down beside the medical dome; the dome's windows breathe.
  medical: () => `
    <div class="sc-plate" style="background-image:url('${art('plate_medbay')}')"></div>
    ${[52.9, 62.1, 72.0].map((x, i) => `<i class="sc-glow" style="left:${x}%;top:65.5%;animation-delay:${i * 0.4}s"></i>`).join('')}
    <i class="sc-puff" style="left:33.6%;top:88%"></i>
    ${lander('sc-land', true)}`,
  // A dust wall swallows the outpost: the camera drifts, two dust layers blow past, the mast beacon blinks.
  storm: () => `
    <div class="sc-plate" style="background-image:url('${art('plate_storm')}')"></div>
    <div class="sc-part sc-dim" style="${at(LANDER)}">${img('lander')}</div>
    <div class="sc-part sc-dim" style="${at(OUTPOST)}">${img('outpost')}</div>
    <i class="sc-beacon" style="left:68.7%;top:44.6%"></i>
    <div class="sc-dust sc-dust-far" style="background-image:url('${art('dust')}')"></div>
    <div class="sc-dust sc-dust-near" style="background-image:url('${art('dust')}')"></div>`,
}

export function hasPaintedScene(kind: string): boolean {
  return kind in SCENES
}

export function paintedScene(kind: string): string | null {
  const s = SCENES[kind]
  return s ? `<div class="sc-stage sc-${kind}"><div class="sc-cam">${s()}</div></div>` : null
}
