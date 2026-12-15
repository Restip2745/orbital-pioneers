/**
 * Balance run: the auto-player on many seeds, summarised.
 *   npm run balance -- [seeds=20] [sols=700] [out=docs/balance]
 * Writes <out>/report.md (table) and <out>/runs.json (every run).
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { autoplay, MILESTONE_ORDER, type RunReport } from '../src/sim/autoplayer'

const [nSeeds = '20', nSols = '700', out = 'docs/balance'] = process.argv.slice(2).filter(a => a !== '--')
const seeds = Array.from({ length: Number(nSeeds) }, (_, i) => `BAL${String(i + 1).padStart(3, '0')}`)
const sols = Number(nSols)

const runs: RunReport[] = []
const t0 = Date.now()
for (const s of seeds) {
  const r = autoplay(s, { sols })
  runs.push(r)
  console.log(`${s}: ${Object.entries(r.milestones).map(([k, v]) => `${k}@${v}`).join(' ') || '—'} · ground ${r.final.ground} · humans ${r.final.humans}${r.wipedSol !== undefined ? ` · wiped @${r.wipedSol}` : ''}`)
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
lines.push(`${runs.length} seeds × ${sols} sols, auto-player (src/sim/autoplayer.ts). ${new Date().toISOString().slice(0, 10)}, ${((Date.now() - t0) / 1000).toFixed(0)} s.`, '')
lines.push('## Milestones', '', '| Milestone | Reached | Median sol | Fastest | Slowest |', '|---|---|---|---|---|')
for (const m of MILESTONE_ORDER) {
  const at = runs.map(r => r.milestones[m.id]).filter((v): v is number => v !== undefined)
  lines.push(`| ${m.name} (\`${m.id}\`) | ${pct(at.length)} | ${f(median(at))} | ${f(Math.min(...at))} | ${f(Math.max(...at))} |`)
}
const wiped = runs.filter(r => r.wipedSol !== undefined)
lines.push('', '## Survival', '')
lines.push(`- Ground population wiped out at some point: ${pct(wiped.length)}${wiped.length ? ` (median sol ${f(median(wiped.map(r => r.wipedSol!)))})` : ''}`)
lines.push(`- Ground population at the end (median): ${f(median(runs.map(r => r.final.ground)))}; humans alive incl. ship and stasis: ${f(median(runs.map(r => r.final.humans)))}`)
lines.push(`- Outposts at the end (median): ${f(median(runs.map(r => r.final.bases)))}; ark methalox left (median): ${f(median(runs.map(r => r.final.methalox)))} t`)
lines.push(`- Events answered per run (median): ${f(median(runs.map(r => r.events)))}; supply requests sent / delayed (median): ${f(median(runs.map(r => r.requests.sent)))} / ${f(median(runs.map(r => r.requests.delayed)))}`)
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
