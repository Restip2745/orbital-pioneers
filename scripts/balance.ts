/**
 * Balance run: the auto-player on many seeds, summarised.
 *   npm run balance -- [seeds=20] [sols=700] [out=docs/balance] [strategy=eager|fuel-first|robots-first|ark-landing|yard-early|yard-late|yard-robots]
 *   (a 5th argument picks the planet archetype, e.g. ice-shell-ocean; a 6th the ark blueprint, e.g. seed; a 7th the ocean-life answer: protect|study|exploit)
 * Writes <out>/report.md (table) and <out>/runs.json (every run).
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { autoplay, MILESTONE_ORDER, STRATEGIES, type RunReport, type Strategy } from '../src/sim/autoplayer'

const [nSeeds = '20', nSols = '700', out = 'docs/balance', strategy = 'eager', planetArg, missionArg, oceanArg] = process.argv.slice(2).filter(a => a !== '--')
const planetId = planetArg && planetArg !== '-' ? planetArg : undefined
const missionId = missionArg && missionArg !== '-' ? missionArg : undefined
const ocean = oceanArg as 'protect' | 'study' | 'exploit' | undefined
const seeds = Array.from({ length: Number(nSeeds) }, (_, i) => `BAL${String(i + 1).padStart(3, '0')}`)
const sols = Number(nSols)

if (!STRATEGIES.includes(strategy as Strategy)) throw new Error(`unknown strategy ${strategy}`)
const runs: RunReport[] = []
const t0 = Date.now()
for (const s of seeds) {
  const r = autoplay(s, { sols, planetId, missionId, ocean, strategy: strategy as Strategy })
  runs.push(r)
  if (r.yard) console.log(`  yard ${Math.round(r.yard.progress * 100)}% crew ${r.yard.crew} · from ark ${Math.round(r.yard.from.ark)} landers ${Math.round(r.yard.from.landers)} launch ${Math.round(r.yard.from.launch)} t · levels ${JSON.stringify(r.yard.levelAt)} · done ${JSON.stringify(r.yard.done)} · need ${JSON.stringify(r.yard.need)} · reactor ${r.yard.reactorYears} y`)
  console.log(`${s}: ${Object.entries(r.milestones).map(([k, v]) => `${k}@${v}`).join(' ') || '—'} · fuel empty ${r.fuel.emptySol ?? '—'} · sabatier ${r.firstBuilt.sabatier ?? '—'} · ground ${r.final.ground} · humans ${r.final.humans}${r.wipedSol !== undefined ? ` · wiped @${r.wipedSol}` : ''}`)
}

const median = (xs: number[]) => {
  if (!xs.length) return NaN
  const a = [...xs].sort((x, y) => x - y)
  return a.length % 2 ? a[(a.length - 1) / 2] : (a[a.length / 2 - 1] + a[a.length / 2]) / 2
}
const pct = (n: number) => `${Math.round((n / runs.length) * 100)}%`
const f = (v: number) => (Number.isFinite(v) ? String(Math.round(v)) : '—')

const lines: string[] = []
lines.push(`# Balance run`, '')
lines.push(`${runs.length} seeds × ${sols} sols, auto-player strategy \`${strategy}\` (src/sim/autoplayer.ts)${planetId ? `, planet \`${planetId}\`` : ""}${missionId ? `, ark \`${missionId}\`` : ""}${ocean ? `, ocean answer \`${ocean}\`` : ""}. ${new Date().toISOString().slice(0, 10)}, ${((Date.now() - t0) / 1000).toFixed(0)} s.`, '')
lines.push('## Milestones', '', '| Milestone | Reached | Median sol | Fastest | Slowest |', '|---|---|---|---|---|')
for (const m of MILESTONE_ORDER) {
  const at = runs.map(r => r.milestones[m.id]).filter((v): v is number => v !== undefined)
  lines.push(`| ${m.name} (\`${m.id}\`) | ${pct(at.length)} | ${f(median(at))} | ${f(Math.min(...at))} | ${f(Math.max(...at))} |`)
}
if (planetId === 'ice-shell-ocean') {
  lines.push('', '## Ice world', '', '| First finished | Reached | Median sol |', '|---|---|---|')
  for (const [id, name] of [['sabatier', '電解燃料廠'], ['thermal', '溫差熱機'], ['borehole', '熔冰鑽探站'], ['ocean', '鑽穿冰殼，抵達海洋'], ['seawater', '海水提取廠']]) {
    const at = runs.map(r => r.firstBuilt[id]).filter((v): v is number => v !== undefined)
    lines.push(`| ${name} (\`${id}\`) | ${pct(at.length)} | ${f(median(at))} |`)
  }
}
if (planetId === 'methane-sea') {
  lines.push('', '## Methane-sea world', '', '| First finished | Reached | Median sol |', '|---|---|---|')
  for (const [id, name] of [['sabatier', '甲烷燃料廠'], ['hydro', '甲烷水力站'], ['wind', '風力機'], ['reactor', '小型核分裂堆'], ['chem', '化工廠']]) {
    const at = runs.map(r => r.firstBuilt[id]).filter((v): v is number => v !== undefined)
    lines.push(`| ${name} (\`${id}\`) | ${pct(at.length)} | ${f(median(at))} |`)
  }
}
if (planetId === 'tidally-locked') {
  lines.push('', '## Tidally locked world', '', '| First finished | Reached | Median sol |', '|---|---|---|')
  for (const [id, name] of [['sabatier', 'Sabatier 燃料廠'], ['wind', '風力機'], ['reactor', '小型核分裂堆'], ['chem', '化工廠']]) {
    const at = runs.map(r => r.firstBuilt[id]).filter((v): v is number => v !== undefined)
    lines.push(`| ${name} (\`${id}\`) | ${pct(at.length)} | ${f(median(at))} |`)
  }
}
if (planetId === 'super-earth') {
  lines.push('', '## Super-Earth (gravity well)', '', '| First finished | Reached | Median sol |', '|---|---|---|')
  for (const [id, name] of [['geothermal', '地熱電廠'], ['sabatier', '電解製氫廠'], ['reactor', '小型核分裂堆'], ['cleanroom', '無塵電子廠'], ['launchpad', '核熱發射場']]) {
    const at = runs.map(r => r.firstBuilt[id]).filter((v): v is number => v !== undefined)
    lines.push(`| ${name} (\`${id}\`) | ${pct(at.length)} | ${f(median(at))} |`)
  }
  const landed = runs.filter(r => r.arkLanded)
  lines.push('', `- Ark landed in ${pct(landed.length)} of runs (median sol ${f(median(landed.map(r => r.arkLanded!.sol)))}, ${f(median(landed.map(r => r.arkLanded!.aboard)))} aboard); outposts at the end (median) ${f(median(runs.map(r => r.final.bases)))}`)
}
const wiped = runs.filter(r => r.wipedSol !== undefined)
lines.push('', '## Survival', '')
lines.push(`- Ground population wiped out at some point: ${pct(wiped.length)}${wiped.length ? ` (median sol ${f(median(wiped.map(r => r.wipedSol!)))})` : ''}`)
lines.push(`- Ground population at the end (median): ${f(median(runs.map(r => r.final.ground)))}; humans alive incl. ship and stasis: ${f(median(runs.map(r => r.final.humans)))}`)
lines.push(`- Outposts at the end (median): ${f(median(runs.map(r => r.final.bases)))}; ark methalox left (median): ${f(median(runs.map(r => r.final.methalox)))} t`)
lines.push(`- Events answered per run (median): ${f(median(runs.map(r => r.events)))}; supply requests sent / delayed (median): ${f(median(runs.map(r => r.requests.sent)))} / ${f(median(runs.map(r => r.requests.delayed)))}`)
const empty = runs.filter(r => r.fuel.emptySol !== undefined)
lines.push('', '## Ark fuel (methalox)', '')
lines.push(`- Tanks ran dry (< 50 t) in ${pct(empty.length)} of runs${empty.length ? `, median sol ${f(median(empty.map(r => r.fuel.emptySol!)))}` : ''}`)
lines.push(`- First landing pad / Sabatier plant finished (median sol): ${f(median(runs.map(r => r.firstBuilt.pad ?? NaN).filter(Number.isFinite)))} / ${f(median(runs.map(r => r.firstBuilt.sabatier ?? NaN).filter(Number.isFinite)))}`)
lines.push(`- Brought back up from the ground per run (median): ${f(median(runs.map(r => r.fuel.returned)))} t`)
const spentBy: Record<string, number[]> = {}
for (const r of runs) for (const [k, v] of Object.entries(r.fuel.spent)) (spentBy[k] ??= []).push(v)
const tripsBy: Record<string, number[]> = {}
for (const r of runs) for (const [k, v] of Object.entries(r.fuel.trips)) (tripsBy[k] ??= []).push(v)
lines.push('', '| Spent on | t per run (mean) | Trips per run (mean) |', '|---|---|---|')
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / runs.length
for (const [k, v] of Object.entries(spentBy).sort((a, b) => mean(b[1]) - mean(a[1]))) lines.push(`| ${k} | ${f(mean(v))} | ${(mean(tripsBy[k] ?? [])).toFixed(1)} |`)
const landed = runs.filter(r => r.arkLanded)
if (strategy === 'ark-landing') {
  lines.push('', '## Ark landing', '')
  lines.push(`- Landed in ${pct(landed.length)} of runs${landed.length ? `, median sol ${f(median(landed.map(r => r.arkLanded!.sol)))}, median ${f(median(landed.map(r => r.arkLanded!.aboard)))} people aboard` : ''}`)
}
const yr = runs.filter(r => r.yard)
if (yr.length) {
  lines.push('', '## Second ark', '')
  lines.push(`- Yard progress at the end (median): ${f(median(yr.map(r => r.yard!.progress * 100)))}%; finished in ${pct(yr.filter(r => r.yard!.progress >= 1).length)} of runs`)
  lines.push(`- Delivered per run (median): ark hold ${f(median(yr.map(r => r.yard!.from.ark)))} t, landers ${f(median(yr.map(r => r.yard!.from.landers)))} t, launch pad / mass driver ${f(median(yr.map(r => r.yard!.from.launch)))} t`)
  for (const l of ['lv2', 'lv3', 'lv4']) {
    const at = yr.map(r => r.yard!.levelAt[l]).filter((v): v is number => v !== undefined)
    lines.push(`- An outpost reached ${l.toUpperCase()} in ${pct(at.length)} of runs${at.length ? `, median sol ${f(median(at))}` : ''}`)
  }
  lines.push('', '| Segment | Started | Median sol | Finished | Median sol |', '|---|---|---|---|---|')
  for (const id of Object.keys(yr[0].yard!.started).length ? ['keel', 'shield', 'reactor', 'engine', 'habitat', 'propellant'] : ['keel', 'shield', 'reactor', 'engine', 'habitat', 'propellant']) {
    const st = yr.map(r => r.yard!.started[id]).filter((v): v is number => v !== undefined)
    const dn = yr.map(r => r.yard!.done[id]).filter((v): v is number => v !== undefined)
    lines.push(`| ${id} | ${pct(st.length)} | ${f(median(st))} | ${pct(dn.length)} | ${f(median(dn))} |`)
  }
  const missing: Record<string, number> = {}
  for (const r of yr) for (const k of Object.keys(r.yard!.need)) missing[k] = (missing[k] ?? 0) + 1
  lines.push('', `Still missing at the end (runs): ${Object.entries(missing).map(([k, v]) => `${k} ${v}`).join(', ') || 'nothing'}`)
}
const causes: Record<string, number> = {}
for (const r of runs) for (const [k, v] of Object.entries(r.deaths)) causes[k] = (causes[k] ?? 0) + v
const total = Object.values(causes).reduce((a, b) => a + b, 0)
lines.push('', '## Deaths by cause (all runs)', '', '| Cause | Deaths | Share |', '|---|---|---|')
for (const [k, v] of Object.entries(causes).sort((a, b) => b[1] - a[1])) lines.push(`| ${k} | ${v} | ${Math.round((v / Math.max(1, total)) * 100)}% |`)
if (!total) lines.push('| (none) | 0 | — |')
lines.push('', '## Population over time (median of runs)', '', '| Sol | Ground | Humans | Outposts |', '|---|---|---|---|')
const sampleSols = [...new Set(runs.flatMap(r => r.timeline.map(t => t.sol)))].sort((a, b) => a - b).filter((_, i) => i % 2 === 0)
for (const s of sampleSols) {
  const at = runs.map(r => r.timeline.find(t => t.sol === s)).filter(Boolean) as RunReport['timeline']
  lines.push(`| ${s} | ${f(median(at.map(t => t.ground)))} | ${f(median(at.map(t => t.humans)))} | ${f(median(at.map(t => t.bases)))} |`)
}

mkdirSync(out, { recursive: true })
writeFileSync(`${out}/report.md`, lines.join('\n') + '\n')
writeFileSync(`${out}/runs.json`, JSON.stringify(runs, null, 1))
console.log(`\nWrote ${out}/report.md`)
