/**
 * Golden test: runs the consolidation engine on the Jan–Oct 2026 data
 * extracted from the October 2026 consolidation workbook and compares every
 * entity column and adjustment column with the workbook.
 *
 *   npx tsx scripts/consol-golden.ts
 */
import { runConsolidation } from '../src/lib/consol/engine'
import { CONSOL_ENTITIES, APPROVED_IC_DIFFERENCES } from '../src/lib/consol/entities'
import { seedMapping, seedFx, seedEquity, seedJournals, seedTb, seedIcTrade } from '../src/lib/consol/seed-data'
import { BS_LINES, PL_LINES } from '../src/lib/consol/lines'
import expected from '../src/data/consol/expected-2026-10.json'

const res = runConsolidation({
  period: '2026-10',
  entities: CONSOL_ENTITIES,
  fx: seedFx(),
  equitySeeds: seedEquity(),
  tb: seedTb(),
  mapping: seedMapping(),
  journals: seedJournals(),
  icTrade: seedIcTrade(),
  icPl: [],
  approvedDifferences: APPROVED_IC_DIFFERENCES,
})

const exp = expected as any
const TOL = Number(process.env.TOL ?? 1)
let fails = 0, checks = 0
const report: string[] = []
function cmp(where: string, got: number, want: number, tol = TOL) {
  checks++
  if (Math.abs(got - want) > tol) { fails++; report.push(`${where.padEnd(34)} engine ${got.toFixed(2).padStart(16)}  workbook ${want.toFixed(2).padStart(16)}  diff ${(got - want).toFixed(2)}`) }
}
const debit = (row: any, col: string) => row.byEntity?.[col] ?? 0
for (const e of res.columns) {
  const want = exp.entities[e]
  for (const l of [...BS_LINES, ...PL_LINES]) {
    if (l.code === 'PROFIT') continue
    const row = [...res.bs, ...res.pl].find((r) => r.line === l.code)!
    const sign = l.statement === 'PL' ? -1 : (l.section === 'NCA' || l.section === 'CA' ? 1 : -1)
    const got = sign * debit(row, e) // back to debit-positive
    const w = l.statement === 'PL' ? (want.pl[l.code] ?? 0) : (want.bs[l.code] ?? 0)
    cmp(`${e} ${l.code}`, got, w)
  }
}
for (const [col, key] of [['paje', 'paje'], ['caje', 'caje'], ['elimination', 'elim']] as const) {
  for (const l of [...BS_LINES, ...PL_LINES]) {
    if (l.code === 'PROFIT') continue
    const row = [...res.bs, ...res.pl].find((r) => r.line === l.code)!
    const sign = l.statement === 'PL' ? -1 : (l.section === 'NCA' || l.section === 'CA' ? 1 : -1)
    cmp(`${col} ${l.code}`, sign * (row as any)[col], exp[key][l.code] ?? 0)
  }
}
const cons = (code: string) => res.bs.concat(res.pl).find((r) => r.line === code)!.consolidated
console.log(`Columns: ${res.columns.join(', ')}`)
console.log(`Profit for the period (consolidated): ${res.totals.profitPl.toFixed(2)}   workbook 6,023,379.09`)
console.log(`Revenue (consolidated):              ${cons('REVENUE').toFixed(2)}   workbook 86,072,492.98`)
console.log(`Balance sheet difference:            ${res.totals.bsDifference}   (workbook -1.50)`)
console.log(`IC residual to exchange reserve:     ${res.ic.residualToReserve}`)
console.log(`Issues: ${res.issues.length}`); for (const i of res.issues.slice(0, 40)) console.log('  -', i.severity, i.message)
console.log(`\n${checks - fails}/${checks} line checks within RM ${TOL}`)
for (const r of report) console.log('  ' + r)
if (process.argv.includes('--strict') && fails) process.exit(1)
