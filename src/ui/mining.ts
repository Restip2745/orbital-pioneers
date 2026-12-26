/** The 採礦 tab: asteroids found, mining ships, ore on its way, and the dialog when something goes wrong out there. Plain HTML strings for the HUD to drop in. */
import { STOCK_NAMES, type Game } from '../sim/game'
import {
  BATCH, MAX_SHIPS, MINER, ORES, TANK, canOrder, fuelFor, hasRefinery, longWords, mining, orbitFacts, outOfReach, outlook, searched,
  surelySolid, troubleNow, yardJob, tugFuel, typeKnown, windowAt, type Asteroid, type Miner, type MiningState,
} from '../sim/mining'
import { YARD_MIN_CREW } from '../sim/shipyard'
import type { Stock } from '../sim/state'
import { hasTelescope } from '../sim/meteor'
import type { CrisisView } from './crisis'
import { icon } from './icons'

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))
const pct = (v: number) => `${Math.round(v * 100)}%`
const t0 = (v: number) => Math.round(v).toLocaleString()
const bag = (o: Partial<Stock>) => (Object.entries(o) as [keyof Stock, number][]).filter(([, v]) => v >= 0.5).map(([k, v]) => `${STOCK_NAMES[k]} ${t0(v)} t`).join('、')
const YEAR = 365.25 * 86400

/** What so much ore of this kind comes to. */
const yieldOf = (a: Asteroid, ore: number) => bag(Object.fromEntries(Object.entries(ORES[a.type].gives).map(([k, v]) => [k, v * ore])))

/** Something here waits for the player. */
export function miningWaits(g: Game): boolean {
  const m = g.state.mining
  return !!m && (!!m.trouble || m.ships.some(v => v.at === 'yard' && m.list.some(a => !outOfReach(a) && typeKnown(g, a) && !m.ships.some(x => x.ast === a.id))))
}

/** Windows and arrivals from today on, one row for each rock. */
function timeline(g: Game, m: MiningState): string {
  const s = g.state, list = m.list.filter(a => !outOfReach(a))
  if (!list.length) return ''
  const wins = (a: Asteroid) => { const w = windowAt(g, a); const n = w && windowAt(g, a, w.end + 1); return [w, n].filter(x => !!x) }
  const far = Math.max(...list.map(a => (wins(a)[0]?.end ?? s.t) - s.t), ...m.batches.map(b => b.at - s.t), 3 * YEAR)
  const span = Math.min(10, Math.ceil(far / YEAR * 1.05)) * YEAR
  const x = (t: number) => Math.max(0, Math.min(100, ((t - s.t) / span) * 100))
  const years = span / YEAR, step = years > 5 ? 2 : 1
  const rows = list.map(a => {
    const ship = m.ships.find(v => v.ast === a.id && v.at === 'way')
    return `<div class="mtl"><span>${esc(a.name)}</span><div>
      ${wins(a).filter(w => w.start - s.t < span).map(w => `<i class="win" style="left:${x(w.start)}%;width:${Math.max(1.2, x(w.end) - x(w.start))}%"></i>`).join('')}
      ${ship ? `<i class="arr" style="left:${x(ship.t)}%"></i>` : ''}
      ${m.batches.filter(b => b.ast === a.id).map(b => `<i class="box" style="left:${x(b.at)}%"></i>`).join('')}</div></div>`
  }).join('')
  const axis = Array.from({ length: Math.floor(years / step) + 1 }, (_, i) => i * step).map(y => `<em style="left:${(y / years) * 100}%">${y ? `${y} 年` : '現在'}</em>`).join('')
  return `<h3>發射窗口</h3><div class="mtls" role="img" aria-label="各小行星的發射窗口和礦箱抵達時間">${rows}<div class="mtl ax"><span></span><div>${axis}</div></div></div>
    <div class="mkey"><span><i class="win"></i>窗口</span>${m.ships.some(v => v.at === 'way' && v.ast !== undefined) ? '<span><i class="arr"></i>採礦船抵達</span>' : ''}${m.batches.length ? '<span><i class="box"></i>礦箱抵達</span>' : ''}</div>`
}

function rock(g: Game, m: MiningState, a: Asteroid): string {
  const s = g.state, f = orbitFacts(g, a), w = windowAt(g, a)!, known = typeKnown(g, a)
  const here = m.ships.find(v => v.ast === a.id)
  const idle = m.ships.find(v => v.at === 'yard')
  const o = outlook(g, a, here?.at === 'way' ? s.t + (here.t - s.t) - f.trip : here ? Math.max(s.t, here.t) : s.t, here?.at === 'site')
  const inside = a.known ? (a.rubble ? '<span class="warn">鬆散的碎石堆</span>' : '實心') : surelySolid(a) ? '實心（轉得快，不可能是碎石堆）' : a.probe !== undefined ? `探測器 ${longWords(g, a.probe - s.t)}後抵達` : '不確定，約一半機會是碎石堆'
  const say = !known ? `再觀測 ${Math.ceil((a.typed - s.t) / g.solSeconds)} sol 才能確認成分。`
    : here?.at === 'push' ? '採礦船去推開隕石了，結束後會回來。'
    : o.first ? `${here ? '' : '現在派船，'}趕得上${o.win!.start <= s.t ? '目前這個窗口' : ` ${longWords(g, o.win!.start - s.t)}後的窗口`}，可送出約 ${t0(Math.floor(o.ore / 100) * 100)} t，煉出${yieldOf(a, o.ore)}。第一批約 ${longWords(g, o.first - s.t)}後抵達。` : ''
  return `<div class="card rock"><div class="title"><b>${esc(a.name)} <small class="muted">${known ? `${ORES[a.type].name} · ` : ''}${a.size} m</small></b>
      ${here ? `<span class="badge good">${esc(here.name)}</span>` : idle && known ? `<button class="primary" data-action="minego" data-arg="${idle.id}:${a.id}">派船</button>` : ''}</div>
    <dl class="mfacts">
      ${known ? `<dt>可得</dt><dd>${ORES[a.type].use}</dd>` : ''}
      <dt>下個窗口</dt><dd>${w.start <= s.t ? `<b class="good">開啟中</b>，還有 ${longWords(g, w.end - s.t)}` : `${longWords(g, w.start - s.t)}後，開 ${longWords(g, w.end - w.start)}`}</dd>
      <dt>之後</dt><dd>約每 ${Math.round(f.every / YEAR)} 年一次</dd>
      <dt>單程</dt><dd>採礦船 ${longWords(g, f.trip)}，礦箱 ${longWords(g, f.flight)}</dd>
      <dt>減速</dt><dd>每 ${t0(BATCH)} t 用 ${Math.round(f.fuel)} t 甲烷液氧</dd>
      <dt>內部</dt><dd>${inside}</dd>
      ${a.ore >= 1 ? `<dt>已裝箱</dt><dd>${t0(a.ore)} t</dd>` : ''}
    </dl>
    ${say ? `<div class="hint">${say}</div>` : ''}
    ${!a.known && !surelySolid(a) && a.probe === undefined && !here && !s.ship.landed ? `<div class="acts"><button data-action="mineprobe" data-arg="${a.id}" ${s.ship.probes < 1 ? 'disabled' : ''}>派探測器查內部（剩 ${s.ship.probes}）</button></div>` : ''}</div>`
}

function shipRow(g: Game, m: MiningState, v: Miner): string {
  const s = g.state, a = m.list.find(x => x.id === v.ast)
  const w = a && windowAt(g, a), open = !!w && w.start <= s.t
  const doing = v.at === 'yard' ? '停在船塢，等待出發' : v.at === 'push' ? `正在推開隕石，還要 ${longWords(g, v.t - s.t)}`
    : v.at === 'way' ? `${a ? `前往「${esc(a.name)}」` : '返航中'}，還要 ${longWords(g, v.t - s.t)}`
    : v.t > s.t ? `在「${esc(a!.name)}」架設或維修，還要 ${longWords(g, v.t - s.t)}`
    : `在「${esc(a!.name)}」${v.busy > s.t ? `送出礦箱中（這個窗口第 ${v.sent} 批）` : open && v.win === w!.n && v.sent >= 3 ? '備料，這個窗口已送滿' : open ? '備料，滿一批就送' : '備料，等待窗口'}`
  const others = m.list.filter(x => x.id !== v.ast && !outOfReach(x) && typeKnown(g, x) && !m.ships.some(q => q.ast === x.id))
  return `<div class="card compact"><div class="title"><b>${icon('ship')} ${esc(v.name)}</b><span class="muted">備品 ${v.spares}${v.rate < 1 ? ` · 開採速度 ${pct(v.rate)}` : ''}</span></div>
    <div class="desc">${doing}</div>
    ${v.at === 'site' ? `<div class="acts">${others.map(x => `<button data-action="minego" data-arg="${v.id}:${x.id}" ${v.busy > s.t ? 'disabled' : ''}>轉往「${esc(x.name)}」</button>`).join('')}<button data-action="minego" data-arg="${v.id}:" ${v.busy > s.t ? 'disabled' : ''} data-tip="返航|回到船塢整修、補滿備品。已裝箱的礦石留在原地，以後可以再送。">返航整修</button></div>` : ''}</div>`
}

/** The mining ship or refinery on order, for this tab and the yard. */
export function minerJob(g: Game): string {
  const y = g.state.yard, j = y?.job
  if (!y || !j) return ''
  const d = yardJob(g, j.what)
  const segNow = Object.values(y.segments).some(p => p < 1)
  const short = [
    ...(Object.entries(d.cost) as [keyof Stock, number][]).filter(([k, v]) => y.stock[k] < v).map(([k, v]) => `${STOCK_NAMES[k]} ${t0(v - y.stock[k])} t`),
    ...((y.items.electronics ?? 0) < d.items.electronics ? [`精密電子 ${d.items.electronics - (y.items.electronics ?? 0)} 個`] : []),
  ].join('、')
  return `<div class="card compact"><div class="title"><b>${icon('yard')} 建造${d.name}</b>${j.p === undefined ? '<button data-action="minecancel">取消</button>' : `<span class="num">${pct(j.p)}</span>`}</div>
    ${j.p === undefined ? `<div class="desc">${short ? `還缺：${short}` : segNow ? '材料齊了，等手上這段方舟做完就開工。' : '材料齊了，準備開工。'}</div>` : `<div class="bar"><i style="width:${j.p * 100}%"></i></div>${y.crew < YARD_MIN_CREW ? `<div class="desc warn">船塢人手不足 ${YARD_MIN_CREW} 人，停工中。</div>` : ''}`}</div>`
}

export function miningPanel(g: Game): string {
  const s = g.state, m = mining(g), y = s.yard
  const near = m.list.filter(a => !outOfReach(a)), far = m.list.length - near.length
  const trouble = troubleNow(g)
  const eye = hasTelescope(g)
  const look = m.told ? near.length ? '' : '<div class="card warnlist"><span>這顆星球附近沒有適合開採的小行星。資源還是要靠地面，不用再等了。</span></div>'
    : eye ? `<div class="card compact"><div class="title"><b>${icon('scan')} 巡天尋找小行星</b><span class="num">${pct(searched(m))}</span></div><div class="bar"><i style="width:${searched(m) * 100}%"></i></div></div>`
    : `<div class="card warnlist"><span>要有太空望遠鏡才能尋找小行星，請先在「製造」的「衛星」類建造。</span></div>`
  const cost = `${bag(MINER.cost)}、精密電子 ${MINER.items.electronics} 個（含船上 ${MINER.robots} 台機器人）· ${MINER.sols} sol`
  const why = canOrder(g, 'miner'), noRef = canOrder(g, 'refinery'), job = y?.job
  const worth = near.some(a => typeKnown(g, a))
  const ref = hasRefinery(g), station = yardJob(g, 'refinery')
  const pile = Object.values(m.pile).reduce((a, v) => a + v, 0)
  const need = m.batches.reduce((a, b) => a + fuelFor(g, b), 0)
  return `
    ${trouble ? `<button class="act warn" data-action="minetrouble">${icon('risk')}<span><b>${trouble.def.title}</b><small>等你決定怎麼處理</small></span></button>` : ''}
    ${look}
    ${timeline(g, m)}
    ${near.length ? `<h3>可以開採的小行星</h3>${near.map(a => rock(g, m, a)).join('')}` : ''}
    ${far ? `<div class="hint">另外看到 ${far} 顆，軌道和這顆星球差太遠，礦箱送不過來。</div>` : ''}
    ${near.length || m.ships.length || job?.what === 'miner' ? `<h3>採礦船 <span class="muted num">${m.ships.length} / ${MAX_SHIPS}</span></h3>
      ${m.ships.map(v => shipRow(g, m, v)).join('')}
      ${job?.what === 'miner' ? minerJob(g) : ''}
      ${why ? '' : `<div class="card"><div class="title"><b>${icon('yard')} 核動力採礦船</b><button data-action="mineorder" data-arg="miner" ${worth ? '' : 'disabled'}>在船塢建造</button></div>
        <div class="desc">機器人自己運作，不載人。抵達後留在當地切割、裝箱，窗口一開就用彈射軌道送出。船塢一次只造一樣，材料到齊後會先造它，再繼續組裝方舟。</div><div class="meta">${cost}</div></div>`}` : ''}
    ${near.length || ref || m.batches.length ? `<h3>高軌加工站</h3>
      ${ref ? `<div class="card compact"><div class="title"><b>${icon('orbit')} ${pile ? `正在煉 ${t0(pile)} t 礦石` : '等待礦箱'}</b></div>
          <div class="meta">拖船燃料槽 ${t0(m.tank)} / ${TANK} t${bag(m.goods) ? ` · 等待搬運：${bag(m.goods)}` : ''}</div>
          ${bag(m.made) ? `<div class="meta">累計煉出：${bag(m.made)}</div>` : ''}
          ${s.ship.landed ? '' : `<div class="acts"><button data-action="minetank" ${m.tank >= TANK - 0.5 ? 'disabled' : ''}>從方舟加注</button></div>`}
          <div class="hint">${s.ship.landed ? '方舟已經降落，拖船只能用燃料槽裡的甲烷液氧。' : '燃料槽用完時，拖船會直接取用方舟的甲烷液氧，並替登陸艇保留 40 t。'}</div></div>`
        : job?.what === 'refinery' ? minerJob(g)
        : `<div class="card"><div class="title"><b>${icon('orbit')} 高軌加工站</b><button data-action="mineorder" data-arg="refinery" ${noRef ? 'disabled' : ''}>在船塢建造</button></div>
          <div class="desc">接下礦箱並煉成材料。礦箱抵達前要完工，否則會從行星旁邊飛走。${noRef}</div><div class="meta">${bag(station.cost)}、精密電子 ${station.items.electronics} 個 · ${station.sols} sol</div></div>`}
      ${m.batches.length ? `${[...m.batches].sort((a, b) => a.at - b.at).map(b => `<div class="mission"><span>${icon('mass')} 「${esc(m.list.find(a => a.id === b.ast)!.name)}」的礦箱 ${t0(b.ore)} t</span><span class="muted num">${longWords(g, b.at - s.t)}後</span></div>`).join('')}
        <div class="hint ${tugFuel(g) < need ? 'warn' : ''}">全部接下要 ${t0(need)} t 甲烷液氧，現在能用 ${t0(tugFuel(g))} t。</div>` : ''}` : ''}`
}

export function troubleDialog(g: Game): CrisisView | null {
  const x = troubleNow(g)
  if (!x) return null
  return {
    art: 'mining', title: x.def.title, desc: x.def.say(g, x.ship, x.batch),
    body: `<div class="evopts">${x.def.options.map((o, i) => {
      const off = o.off?.(g, x.ship, x.batch)
      return `<button class="act" data-action="mineanswer" data-arg="${i}" ${off ? 'disabled' : ''}><span><b>${o.name}</b><small>${esc(off || o.note(g, x.ship, x.batch))}</small></span></button>`
    }).join('')}</div><div class="hint">那裡太遠，沒有人能去搶修，機器人會照你的決定做。</div>`,
  }
}
