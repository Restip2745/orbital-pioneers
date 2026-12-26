/** Meteorites on screen: the warning with what can be done, the report afterwards, and the countdown card. Plain HTML strings for the HUD to drop in. */
import type { Game } from '../sim/game'
import {
  METEORS, awayShare, canEvacuate, evacHours, hasTelescope, hoursWords, meteorToll, meteorView, spreadShare, stockWords, thickAir,
  type MeteorOrder, type MeteorView, type Observer,
} from '../sim/meteor'
import type { Forecast } from '../sim/forecast'
import { canPush, pusher } from '../sim/mining'
import { agiNote } from './agi'
import type { CrisisView } from './crisis'
import { icon } from './icons'

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))
const pct = (v: number) => `${Math.round(v * 100)}%`

const FROM: Record<Observer, string> = {
  telescope: '太空望遠鏡一直盯著它，落點還會越算越準。',
  lab: '研究站的望遠鏡要等它很近才看得到，落點也算得比較粗。太空望遠鏡能早好幾倍發現。',
  ark: '這是方舟的導航相機看到的，發現得晚，落點也算得比較粗。太空望遠鏡能提前幾小時到一週發現。',
}

/** Lives a strike may cost, in words. */
const lives = (n: number) => (n < 0.15 ? '幾乎不會有人罹難' : n < 1 ? '可能有人罹難' : `平均約 ${Math.round(n)} 人罹難`)

function advice(g: Game, v: MeteorView): Forecast {
  const { m, odds, hours } = v
  const why = `依據：目前的觀測範圍和「${v.b.name}」現在的人數`
  const sure = v.by === 'telescope' && odds > 0.45 ? 'high' : v.by === 'telescope' ? 'mid' : 'low'
  if (m.kind === 'rock') return { text: '這顆很小，只會砸中一兩座設施。落下前停工，讓大家待在有屏蔽的艙室就夠了。', sure, why }
  if (m.order === 'evac') return { text: awayShare(g, v.b, m) >= 1 ? '所有人都已經離開危險範圍。' : '撤離進行中。現在改變主意會打亂車隊，除非警報解除，建議不要叫回來。', sure, why }
  if (m.kind === 'giant') return m.push !== undefined ? { text: '採礦船已經出發，趕得到。推開之前先照常工作，不用急著撤離。', sure, why }
    : { text: `這麼大的隕石，掩蔽擋不住。${canPush(g) ? `${canPush(g)}只能在最後幾天撤離，附近的設施大多保不住。` : `還有${hoursWords(g, hours)}，派採礦船去推開它最有把握。`}`, sure, why }
  const no = canEvacuate(g), need = evacHours(v.b, m.kind)
  if (no) return { text: `${no}建議馬上掩蔽。`, sure, why }
  if (odds >= 0.5) return { text: `落在這裡的機率已經超過一半，建議現在撤離，全員離開危險範圍約要 ${Math.ceil(need)} 小時。`, sure, why }
  return { text: `現在撤離可能白跑一趟。可以先分散物資，等落點算得更準；最晚在落下前 ${Math.ceil(need)} 小時要決定撤不撤。目前還有${hoursWords(g, hours)}。`, sure, why }
}

export function meteorDialog(g: Game, hit: boolean): CrisisView | null {
  if (hit) return report(g)
  const v = meteorView(g)
  if (!v) return null
  const { m, b } = v
  const sea = g.terrain.ocean, burst = thickAir(g)
  const now = meteorToll(g, v, undefined), cover = meteorToll(g, v, 'cover')
  const opt = (order: MeteorOrder | undefined, label: string, detail: string, off = '') =>
    `<button class="act ${m.order === order ? 'primary' : ''}" data-action="meteordo" data-arg="${order ?? 'work'}" aria-pressed="${m.order === order}" ${off && m.order !== order ? 'disabled' : ''}><span><b>${label}${m.order === order ? '（目前）' : ''}</b><small>${esc(m.order !== order && off ? off : detail)}</small></span></button>`
  const away = awayShare(g, b, m)
  const cell = (ic: string, name: string, value: string, cls = '') => `<div class="st">${icon(ic)}<span><i class="lbl">${name}</i><b class="${cls}">${value}</b></span></div>`
  return {
    art: 'impact',
    title: `隕石預警：${hoursWords(g, v.hours)}後落下`,
    desc: `一顆直徑約 ${m.size} 公尺的隕石正朝「${esc(b.name)}」一帶過來${burst ? '，這裡的大氣很厚，它會在空中炸開，主要的傷害是震波' : ''}。${FROM[v.by]}`,
    body: `<div class="sg">
        ${cell('target', '擊中哨站的機率', pct(v.odds), v.odds >= 0.5 ? 'bad' : 'warn')}
        ${cell('scan', '可能的落點範圍', `半徑 ${v.zoneKm < 10 ? v.zoneKm.toFixed(1) : Math.round(v.zoneKm)} km`)}
        ${cell('risk', '影響範圍', `半徑 ${METEORS[m.kind].reachKm} km`)}
      </div>
      ${agiNote(advice(g, v))}
      <div class="hint">如果照常工作時被擊中，${lives(now.deaths)}${now.broken >= 1 ? `，平均約 ${Math.round(now.broken)} 座設施受損（加固過的比較耐得住）` : ''}${now.spill > 0.02 ? `，倉庫約損失 ${pct(now.spill)}` : ''}。</div>
      <div class="evopts">
        ${m.kind === 'giant' ? `<button class="act ${m.push !== undefined ? 'primary' : ''}" data-action="meteordo" data-arg="push" ${canPush(g) ? 'disabled' : ''}><span><b>派採礦船推開它${m.push !== undefined ? '（進行中）' : ''}</b><small>${m.push !== undefined ? `還要約 ${Math.ceil((m.push - g.state.t) / g.solSeconds)} sol，之後落點會移到幾百公里外。` : canPush(g) || `約 ${pusher(g)!.sols} sol，落點會移到幾百公里外。${pusher(g)!.ship.at === 'site' ? '這段時間礦場停工。' : ''}`}</small></span></button>` : ''}
        ${opt('cover', '停工掩蔽', `關閉管線，所有人進有屏蔽的艙室，生產停到警報解除。擊中時${lives(cover.deaths)}。`)}
        ${m.kind === 'rock' ? '' : opt('evac', `全員${sea ? '搭船' : ''}撤離`, m.order === 'evac'
          ? away >= 1 ? '所有人都在危險範圍外，警報解除後回來。' : `已經走了 ${pct(away)} 的路程。`
          : `約 ${Math.ceil(evacHours(b, m.kind))} 小時後全員離開危險範圍，哨站幾乎完全停工。擊中時${lives(meteorToll(g, v, 'evac').deaths)}。`, canEvacuate(g))}
        ${m.kind === 'rock' ? '' : `<button class="act" data-action="meteordo" data-arg="spread" ${m.spreadT !== undefined ? 'disabled' : ''}><span><b>分散存放物資${m.spreadT !== undefined ? `（${spreadShare(g, m) >= 1 ? '已完成' : pct(spreadShare(g, m))}）` : ''}</b><small>約 8 小時搬完，這段時間人力少四成。擊中時倉庫的損失減為三成，可以和掩蔽或撤離一起做。</small></span></button>`}
        ${m.order ? opt(undefined, '恢復工作', '取消目前的安排，照常生產。') : ''}
      </div>
      <div class="hint">落下前六小時，登陸艇會自動避開這座哨站。</div>`,
  }
}

function report(g: Game): CrisisView | null {
  const r = g.state.meteorLast
  const b = r && g.state.bases.find(x => x.id === r.baseId)
  if (!r || !b) return null
  const names = (l: string[]) => { const n = new Map<string, number>(); for (const x of l) n.set(x, (n.get(x) ?? 0) + 1); return [...n].map(([k, v]) => (v > 1 ? `${k} ×${v}` : k)).join('、') }
  const line = (name: string, value: string, ok: boolean) => `<li class="${ok ? 'done' : 'todo'}"><span>${ok ? '✓' : '!'}</span>${name}<em>${esc(value)}</em></li>`
  const lost = stockWords(r.lost)
  const how = !r.warned ? '事前沒有任何預警。' : r.order === 'evac' ? r.deaths ? '撤離還沒完成，它就落下了。' : '所有人都提早離開了。' : r.order === 'cover' ? '大家都躲在有屏蔽的艙室裡。' : '警報響起時，大家只來得及就近躲避。'
  return {
    art: 'impact',
    title: thickAir(g) ? `隕石在「${esc(b.name)}」上空炸開` : `隕石擊中「${esc(b.name)}」`,
    desc: `直徑約 ${r.size} 公尺的隕石${thickAir(g) ? '在頭頂上空炸開，震波掃過整個基地' : '落在基地範圍裡'}。${how}`,
    body: `<ul class="checks">
        ${line('人員', r.deaths ? `${r.deaths} 人罹難` : '全員平安', !r.deaths)}
        ${line('故障', r.broken.length ? names(r.broken) : '沒有', !r.broken.length)}
        ${line('全毀', r.wrecked.length ? names(r.wrecked) : '沒有', !r.wrecked.length)}
        ${line('損失', lost || '沒有', !lost)}
      </ul>
      <div class="hint">故障的設施會用零件自動修理。全毀的已經排進施工，不用再出材料，但要花人力重建。${hasTelescope(g) || g.state.ship.landed ? '' : '在軌道上造一座太空望遠鏡，下次就能早點準備。'}</div>`,
  }
}

/** The countdown card in the map's corner (desktop). '' = nothing coming. */
export function meteorCard(g: Game): string {
  const v = meteorView(g)
  if (!v) return ''
  const doing = v.m.order === 'evac' ? '撤離中' : v.m.order === 'cover' ? '停工掩蔽中' : '還沒有應對'
  return `<button class="crcard ${v.m.order ? '' : 'warn'}" data-action="meteor" data-tip="隕石預警|查看落點機率和應對方式">${icon('risk')}
    <span class="gl"><small>隕石預警 · ${doing}</small><b>「${esc(v.b.name)}」：${pct(v.odds)}，${hoursWords(g, v.hours)}後</b></span>${icon('next')}</button>`
}
