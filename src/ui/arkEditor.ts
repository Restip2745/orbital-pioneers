/** The ark assembly screen: used by the quick setup form and, docked at the side, by the opening story. */
import { MISSION_PROFILES, getTier } from '../data/registry'
import { MODULES, MODULE_MAP } from '../data/modules'
import { blueprintOf, blueprintStats, type Blueprint } from '../sim/blueprint'
import { icon } from './icons'

export interface ArkEditorOptions {
  /** Runs after every change to the modules (the opening story refits the 3D ark with it). */
  onChange?: (bp: Blueprint) => void
  /** Runs when the editor closes, either way. */
  onClose?: () => void
  /** Sit at the side (a sheet at the bottom on phones) and leave the view behind clear. */
  docked?: boolean
  /** The destination is an ocean world: offer what only that needs. */
  sea?: boolean
}

/** Refit the ark before departure: modules in the slots, what goes in the holds. */
export function showArkEditor(presetId: string, start: Blueprint, done: (bp: Blueprint) => void, o: ArkEditorOptions = {}): HTMLElement {
  const tier = getTier('tier1')
  const preset = MISSION_PROFILES.find(m => m.id === presetId)!
  let bp: Blueprint = JSON.parse(JSON.stringify(start))
  const el = document.createElement('div')
  el.className = `modal-bg arkedit-bg ${o.docked ? 'docked' : ''}`
  document.body.appendChild(el)
  const n = (v: number) => Math.round(v).toLocaleString()
  const fields: [string, string, string, () => number, (v: number) => void, (st: ReturnType<typeof blueprintStats>) => string][] = [
    ['person', '船員', 'crew', () => bp.crew, v => (bp.crew = v), () => '最多 16'],
    ['stasis', '休眠者', 'stasis', () => bp.stasis, v => (bp.stasis = v), st => `容量 ${n(st.caps.stasisCap)}`],
    ['embryo', '胚胎', 'embryos', () => bp.embryos, v => (bp.embryos = v), st => `容量 ${n(st.caps.embryoCap)}`],
    ['robot', '機器人', 'robots', () => bp.robots, v => (bp.robots = v), () => '每台 1.5 t'],
    ['probe', '探測器', 'probes', () => bp.probes, v => (bp.probes = v), () => '每個 0.5 t'],
    ['kit', '前哨套件', 'kits', () => bp.outpostKits, v => (bp.outpostKits = v), () => `每套 ${tier.outpostKit.massT} t`],
    ['core', '反應爐芯', 'core', () => bp.items.reactorCore ?? 0, v => (bp.items.reactorCore = v), () => '每個 2 t'],
    ['parts', '精密電子模組', 'elec', () => bp.items.electronics ?? 0, v => (bp.items.electronics = v), () => '每組 0.2 t'],
    ['metals', '金屬', 'metals', () => bp.stock.metals, v => (bp.stock.metals = v), () => '貨艙'],
    ['polymers', '聚合物', 'polymers', () => bp.stock.polymers, v => (bp.stock.polymers = v), () => '貨艙'],
    ['parts', '零件', 'parts', () => bp.stock.parts, v => (bp.stock.parts = v), () => '貨艙'],
    ['water', '水', 'water', () => bp.stock.water, v => (bp.stock.water = v), () => '貨艙'],
    ['food', '食物', 'food', () => bp.stock.food, v => (bp.stock.food = v), () => '貨艙'],
    ['oxygen', '氧氣', 'oxygen', () => bp.stock.oxygen, v => (bp.stock.oxygen = v), () => '貨艙'],
    ['methalox', '甲烷液氧', 'methalox', () => bp.stock.methalox, v => (bp.stock.methalox = v), st => `容量 ${n(st.caps.methaloxT)}`],
    ['hydrogen', '液氫', 'hydrogen', () => bp.stock.hydrogen, v => (bp.stock.hydrogen = v), st => `容量 ${n(st.caps.hydrogenT)}`],
  ]
  const summary = () => {
    const st = blueprintStats(bp, tier)
    const meter = (label: string, v: number, cap: number, unit: string) =>
      `<div class="ae-m ${v > cap ? 'bad' : ''}"><span>${label}</span><b class="num">${n(v)} / ${n(cap)} ${unit}</b><div class="bar ${v > cap ? 'bad' : v / cap > 0.9 ? 'warn' : ''}"><i style="width:${Math.min(100, (v / cap) * 100)}%"></i></div></div>`
    return `<div class="ae-sum">
        ${meter('模組槽', st.caps.slotsUsed, st.caps.slots, '格')}
        ${meter('出發質量', st.massT, 12000, 't')}
        ${meter('待機耗電', st.standbyKw, st.reactorKw, 'kW')}
        ${meter('散裝貨物', st.bulkT, st.caps.cargoT, 't')}
      </div>
      <div class="ae-facts">Δv <b class="num">${n(st.deltaV)} m/s</b> · 反應爐 <b class="num">${st.reactorYears} 年</b> · 機庫 <b class="num">${st.landers}</b> 艘登陸艇＋<b class="num">${bp.sats?.length ?? 0}</b> 顆衛星 / ${st.caps.bays} 艙位· 列印線 ×${st.caps.print} · 組裝線 ×${st.caps.assembly}</div>
      ${st.errors.length ? `<div class="card warnlist">${st.errors.map(e => `<div>${icon('risk')}${e}</div>`).join('')}</div>` : '<div class="hint good">這艘方舟可以出發。</div>'}`
  }
  let shown = ''
  const render = () => {
    const at = el.querySelector('.arkedit')?.scrollTop ?? 0
    // Two-slot modules first so the diagram packs cleanly.
    const order = bp.modules.map((id, i) => ({ id, i })).sort((a, b) => (MODULE_MAP.get(b.id)?.slots ?? 1) - (MODULE_MAP.get(a.id)?.slots ?? 1))
    const used = order.reduce((a, m) => a + (MODULE_MAP.get(m.id)?.slots ?? 1), 0)
    el.innerHTML = `<div class="modal panel arkedit">
      <h1 class="modal-title">組裝方舟 <span class="muted modal-sub">藍圖：${preset.name}</span></h1>
      <div data-sum>${summary()}</div>
      <div class="ae-grid">
        <div>
          <h3>模組槽 <span class="muted">（點一下拆掉）</span></h3>
          <div class="ae-slots">${order.map(({ id, i }) => { const d = MODULE_MAP.get(id)!; return `<button class="ae-slot s${d.slots}" data-rm="${i}" title="${d.name}：${d.description}">${icon(d.icon)}<span>${d.name}</span></button>` }).join('')}${Array(Math.max(0, 16 - used)).fill('<i class="ae-slot empty"></i>').join('')}</div>
          <h3>可用模組</h3>
          <div class="ae-pal">${MODULES.filter(d => !d.seaLanding || o.sea).map(d => `<button class="ae-mod" data-add="${d.id}" title="${d.description}">${icon(d.icon)}<span><b>${d.name}</b><small>${d.short}</small><small class="num">${d.slots} 格 · ${d.massT} t · ${d.kw} kW</small></span></button>`).join('')}</div>
        </div>
        <div>
          <h3 class="first">機庫衛星 <span class="muted">（佔艙位，抵達即部署，每顆 30 t）</span></h3>
          <div class="chips pick">${tier.orbital.map(o => `<button class="chip ${bp.sats?.includes(o.id) ? 'on' : ''}" data-sat="${o.id}" title="${o.description}">${icon('orbit')}${o.name}</button>`).join('')}</div>
          <h3>運載</h3>
          <div class="ae-load">${fields.map(([ic, label, key, get]) => `<label><span>${icon(ic)} ${label}</span><input type="number" min="0" value="${get()}" data-k="${key}"><small data-cap="${key}"></small></label>`).join('')}</div>
        </div>
      </div>
      <div class="foot"><button data-reset>回到「${preset.name}」藍圖</button><span class="grow"></span><button data-cancel>取消</button><button class="primary" data-done>完成</button></div>
    </div>`
    caps()
    el.querySelector('.arkedit')!.scrollTop = at
    const now = bp.modules.join()
    if (shown && now !== shown) o.onChange?.(bp)
    shown = now
  }
  const caps = () => {
    const st = blueprintStats(bp, tier)
    for (const [, , key, , , cap] of fields) {
      const c = el.querySelector(`[data-cap="${key}"]`)
      if (c) c.textContent = cap(st)
    }
  }
  const close = () => { el.remove(); o.onClose?.() }
  el.addEventListener('click', e => {
    const t = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null
    if (!t) return
    if (t.dataset.add) { bp.modules.push(t.dataset.add); render() }
    else if (t.dataset.sat) { const l = (bp.sats ??= []); const i = l.indexOf(t.dataset.sat); if (i >= 0) l.splice(i, 1); else l.push(t.dataset.sat); render() }
    else if (t.dataset.rm !== undefined) { bp.modules.splice(Number(t.dataset.rm), 1); render() }
    else if (t.hasAttribute('data-reset')) { bp = blueprintOf(preset); render() }
    else if (t.hasAttribute('data-cancel')) close()
    else if (t.hasAttribute('data-done')) { done(bp); close() }
  })
  el.addEventListener('input', e => {
    const inp = e.target as HTMLInputElement
    const f = fields.find(x => x[2] === inp.dataset.k)
    if (!f) return
    f[4](Math.max(0, Math.floor(Number(inp.value) || 0)))
    el.querySelector('[data-sum]')!.innerHTML = summary()
    caps()
  })
  render()
  return el
}
