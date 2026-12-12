import { runConsolidation } from './engine'
import { CONSOL_ENTITIES, APPROVED_IC_DIFFERENCES, entityInScope } from './entities'
import { evaluateControls, evaluateChecklist } from './controls'
import * as db from './db'
import type { Period, EngineResult } from './types'
import { parsePeriod } from './period'

export async function loadAndRun(period: Period): Promise<EngineResult> {
  await db.ensureConsolSchema()
  const year = period.slice(0, 4)
  const [fx, equitySeeds, tb, mapping, journals, icTrade, icPl] = await Promise.all([
    db.getFx(), db.getEquitySeeds(Number(year)), db.getTbForYear(period), db.getMappings(),
    db.getJournals(year), db.getIcTrade(period), db.getIcPl(period),
  ])
  return runConsolidation({
    period, entities: CONSOL_ENTITIES, fx, equitySeeds, tb, mapping, journals, icTrade, icPl,
    approvedDifferences: APPROVED_IC_DIFFERENCES,
  })
}

/** Everything the consolidation screen needs for one period. */
export async function periodOverview(period: Period) {
  const result = await loadAndRun(period)
  const year = period.slice(0, 4)
  const [state, closures, checklistSaved, loads] = await Promise.all([
    db.getPeriodState(period), db.getClosures(period), db.getChecklistState(period), db.getTbLoads(year),
  ])
  const zohoProfit: Record<string, number | null> = {}
  for (const l of loads.loads) if (l.period === period) zohoProfit[l.entity] = l.zoho_profit_ytd == null ? null : Number(l.zoho_profit_ytd)
  const { controls, masterPass, failing } = evaluateControls(result, { zohoProfit })
  const inScope = CONSOL_ENTITIES.filter((e) => entityInScope(e, period))
  const allClosed = inScope.every((e) => closures.some((c: any) => c.entity === e.code))
  const checklist = evaluateChecklist(controls, checklistSaved, {
    allClosed, status: state.status, reviewedBy: state.reviewed_by, approvedBy: state.approved_by,
  })
  return { period, result, controls, masterPass, failing, state, closures, checklist, loads, entities: CONSOL_ENTITIES }
}

export function validPeriod(p: string | null | undefined): Period | null {
  return p && parsePeriod(p) ? p : null
}
