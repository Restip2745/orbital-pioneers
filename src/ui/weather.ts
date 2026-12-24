/**
 * Weather on screen: the card in the outpost and region panels, the pill over
 * the ground view, the line in the launch dialogs and the outposts' list on
 * the ark's status tab. Plain HTML strings for the HUD to drop in; the HUD's
 * set() passes them through Game.loc.
 */
import type { Game } from '../sim/game'
import { fmtLatLon } from '../sim/game'
import type { BaseState } from '../sim/state'
import { Terrain } from '../sim/terrain'
import {
  CLEANING, clearsIn, climateAt, flightHold, forecastAt, forecastReach, seasonName, soilName, soiling, tempSpan, weatherAt, type Weather,
} from '../sim/weather'
import { HEAT_CSS } from './heat'
import { icon } from './icons'

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))
const f0 = (v: number) => Math.round(v).toLocaleString('en-US').replace('-', '−')
const celsius = (k: number) => `${f0(k - 273.15)} °C`
const change = (m: number) => `${m > 1 ? '+' : '−'}${Math.round(Math.abs(m - 1) * 100)}%`
const cls = (wx: Weather) => wx.kind.tone ?? ''

/** Winds are named for where they come from. */
export function windName(wx: Weather): string {
  const from = (((wx.windDeg + 180) % 360) + 360) % 360
  return ['北', '東北', '東', '東南', '南', '西南', '西', '西北'][Math.round(from / 45) % 8] + '風'
}

const windText = (wx: Weather) => `${windName(wx)} ${wx.windMs < 10 ? wx.windMs.toFixed(1) : f0(wx.windMs)} m/s`

/** What this weather changes, compared with an average day here. */
function effects(g: Game, wx: Weather): string {
  const turbines = g.tier.buildings.some(d => d.scalesWith === 'wind' && !d.hidden)
  const rows: [name: string, m: number, more: 'good' | 'bad', tip: string][] = [
    ['日照', wx.solar, 'good', '太陽能板收到的光，和這裡平常的一天相比'],
    ...(turbines ? [['風力', wx.turbine, 'good', '風力機的出力，和平常相比。風太強時葉片會順槳保護自己'] as [string, number, 'good', string]] : []),
    ...(g.terrain.methaneSea ? [['河流', wx.river, 'good', '最近幾 sol 的雨量決定河水多寡，也決定水力站的出力'] as [string, number, 'good', string]] : []),
    ['戶外工作', wx.work, 'good', '建造與實地調查的速度'],
    ['車隊', wx.travel, 'good', '車隊與拓荒隊在路上的速度'],
    ['保溫用電', wx.heat, 'bad', '越冷，暖氣越耗電'],
    ['戶外輻射', wx.dose, 'bad', '沒有屏蔽的人受到的劑量'],
  ]
  const out = rows.filter(r => Math.abs(r[1] - 1) >= 0.04).map(([name, m, more, tip]) =>
    `<span class="chip ${(m > 1) === (more === 'good') ? 'good' : 'warn'}" data-tip="${name}|${tip}">${name} ${change(m)}</span>`)
  return out.length ? `<div class="chips">${out.join('')}</div>` : ''
}

/** Whether landers can fly here now and, if not, when they should be able to. */
export function flightLine(g: Game, col: number, row: number): string {
  const why = flightHold(g, col, row)
  if (!why) return ''
  const h = clearsIn(g, col, row)
  const when = h === undefined ? `未來 ${forecastReach(g)} sol 內看不到好轉` : h < 0.2 ? '幾小時內就會好轉' : `預計約 ${h.toFixed(1)} sol 後好轉`
  return `${why}，登陸艇暫時不能起降，${when}。`
}

function strip(g: Game, col: number, row: number): string {
  const reach = forecastReach(g)
  // Whole sols ahead, so each column is the same hour of the day as now.
  const cells = Array.from({ length: reach }, (_, i) => {
    const wx = forecastAt(g, col, row, i + 1)
    const sure = g.hasWeatherSat || i === 0 ? '' : i === 1 ? '，把握中等' : '，把握偏低'
    return `<div class="wxd ${cls(wx)}" data-tip="${i + 1} sol 後|${wx.kind.name}，${celsius(wx.tempK)}${wx.windMs ? `，${windText(wx)}` : ''}${sure}"><i>+${i + 1}</i>${icon(wx.kind.icon)}<b>${wx.kind.name}</b><small>${celsius(wx.tempK)}</small></div>`
  })
  return `<div class="wxf">${cells.join('')}</div>`
}

/** Full weather card for a region or the outpost on it. */
export function weatherCard(g: Game, col: number, row: number, base?: BaseState): string {
  const wx = weatherAt(g, col, row)
  const { lat } = Terrain.center(col, row)
  const season = seasonName(g, lat)
  const c = climateAt(g, col, row)
  const facts = [celsius(wx.tempK), wx.windMs ? windText(wx) : '', season].filter(Boolean).join(' · ')
  const fly = flightLine(g, col, row)
  const dirt = base ? soiling(base) : 0
  const yearly = c.top.slice(0, 3).map(x => `${x.kind.name} ${Math.round(x.share * 100)}%`).join('、')
  return `<h3>天氣 <span class="muted">${g.hasWeatherSat ? '氣象衛星預報' : '方舟觀測預報'} ${forecastReach(g)} sol</span></h3>
    <div class="card wx ${cls(wx)}">
      <div class="wxh">${icon(wx.kind.icon)}<div><b>${wx.kind.name}</b><span class="num">${facts}</span></div></div>
      <div class="desc">${wx.kind.note}</div>
      ${effects(g, wx)}
      ${fly ? `<div class="warn small">${icon('lander')} ${fly}</div>` : ''}
      ${strip(g, col, row)}
      ${dirt >= 0.02 ? `<div class="wxsoil" data-tip="面板髒汙|${soilName(g)}蓋住面板，減少發電。風有時會吹掉一些；派人清理要占用 ${CLEANING.sols} sol 的部分人力。${g.isAuto(base!) ? '自治哨站太髒時會自己清。' : ''}">
        <span>${icon('sun')} 面板積了${soilName(g)}，少發 <b class="${dirt > 0.12 ? 'warn' : ''}">${Math.round(dirt * 100)}%</b> 的電</span>
        <button data-action="wxclean" data-arg="${base!.id}" ${wx.storm ? 'disabled' : ''}>派人清理</button></div>` : ''}
      <div class="hint">全年：${yearly}。${c.fly < 0.995 ? `約 ${Math.round((1 - c.fly) * 100)}% 的時間登陸艇無法起降${c.fly < 0.93 ? '，有登陸墊會好很多' : ''}。` : '日常天氣不影響起降。'}</div>
    </div>`
}

/** The one-line warning in dialogs that send a lander somewhere. */
export function launchWeather(g: Game, col: number, row: number): string {
  if (weatherAt(g, col, row).storm) return ''
  const why = flightLine(g, col, row)
  return why ? `<div class="hint warn">${icon('risk')} ${why}現在出發，登陸艇會在軌道上等到可以降落。</div>` : ''
}

/** Outposts and their weather, for the ark's status tab. */
export function outpostWeather(g: Game): string {
  const rows = g.state.bases.map(b => {
    const wx = weatherAt(g, b.col, b.row)
    const held = flightHold(g, b.col, b.row)
    return `<div class="wxrow ${cls(wx)}" data-action="gotobase" data-arg="${b.id}" data-tip="${esc(b.name)}|${esc(wx.kind.note)}">${icon(wx.kind.icon)}<b>${esc(b.name)}</b><span>${wx.kind.name}${held ? ' · <span class="warn">停飛</span>' : ''}</span><span class="num">${celsius(wx.tempK)}</span></div>`
  }).join('')
  return rows ? `<div class="wxlist">${rows}</div>` : ''
}

/** The pill over the map while the camera is near the ground. */
export function weatherPill(g: Game, col: number, row: number): string {
  const wx = weatherAt(g, col, row)
  const next = forecastAt(g, col, row, 1)
  const turn = next.kind.id !== wx.kind.id ? `<span class="muted">明天 ${next.kind.name}</span>` : ''
  const { lat, lon } = Terrain.center(col, row)
  const name = g.state.bases.find(b => b.col === col && b.row === row)?.name ?? fmtLatLon(lat, lon)
  return `<button class="${cls(wx)}" data-action="wxopen" data-arg="${col},${row}" data-tip="${esc(name)}的天氣|${esc(wx.kind.note)}">${icon(wx.kind.icon)}<b>${wx.kind.name}</b><span class="num">${celsius(wx.tempK)}</span>${wx.windMs ? `<span class="num wind">${windText(wx)}</span>` : ''}${turn}</button>`
}


/** The colour scale of the temperature map, in the pill's place while the whole planet is in view. */
export function heatLegend(g: Game, hourly: boolean): string {
  const [lo, hi] = tempSpan(g)
  const gaps = !g.hasWeatherSat && g.state.scan.some(x => x <= 0)
  return `<div class="heat"><b>${hourly ? '現在地表溫度' : '全天平均溫度'}</b><span class="num">${celsius(lo)}</span><i style="background:${HEAT_CSS}"></i><span class="num">${celsius(hi)}</span>${gaps ? '<span class="muted gap">暗處尚未掃描</span>' : ''}</div>`
}
