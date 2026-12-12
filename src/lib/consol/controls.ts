/**
 * Consolidation controls (the workbook's "00 Controls" sheet) and the SOP
 * month-end checklist (§5). Pure functions over the engine result.
 */
import type { EngineResult } from './types'

export type ControlStatus = 'PASS' | 'FAIL' | 'N/A'
export interface ControlResult {
  ref: string
  control: string
  reads: string
  result: number
  tolerance: number
  status: ControlStatus
  detail?: string
}

export interface ControlContext {
  /** Zoho P&L YTD net profit per entity (local currency), when pulled from Zoho. */
  zohoProfit: Record<string, number | null | undefined>
}

const row = (res: EngineResult, line: string) => [...res.bs, ...res.pl].find((r) => r.line === line)
const maxAbs = (xs: number[]) => xs.reduce((m, x) => Math.max(m, Math.abs(x)), 0)

export function evaluateControls(res: EngineResult, ctx: ControlContext): { controls: ControlResult[]; masterPass: boolean; failing: number } {
  const c: ControlResult[] = []
  const push = (ref: string, control: string, reads: string, result: number, tolerance: number, na = false, detail?: string) =>
    c.push({ ref, control, reads, result, tolerance, status: na ? 'N/A' : Math.abs(result) <= tolerance ? 'PASS' : 'FAIL', detail })

  push('C1', 'Consolidated balance sheet balances', 'Sum of every consolidated line', res.totals.bsDifference, 1)
  const tbDiffs = res.entityChecks.map((e) => e.tbDifferenceLocal)
  push('C2', 'Every entity trial balance balances (debits = credits)', 'Largest entity difference, local currency', maxAbs(tbDiffs), 1, false,
    res.entityChecks.filter((e) => !e.tbBalanced).map((e) => `${e.entity} ${e.tbDifferenceLocal}`).join(', ') || undefined)
  push('C3', 'Investment in subsidiaries fully eliminated', 'Consolidated Investment in Subsidiaries', row(res, 'INV_SUB')?.consolidated ?? 0, 1)
  push('C4', 'Amount due from subsidiaries fully eliminated', 'Consolidated Amount Due from Subsidiaries', row(res, 'DUE_FROM_SUB')?.consolidated ?? 0, 1)
  push('C5', 'Amount due to subsidiaries fully eliminated', 'Consolidated Amount Due to Subsidiaries', row(res, 'DUE_TO_SUB')?.consolidated ?? 0, 1)
  push('C6', 'Profit on the P&L ties to profit in equity', 'P&L profit less balance-sheet profit', res.totals.profitPl - res.totals.profitBs, 1)

  const zohoDiffs: string[] = []
  let worst = 0, compared = 0
  for (const e of res.entityChecks) {
    const z = ctx.zohoProfit[e.entity]
    if (z == null) continue
    compared++
    const d = e.localProfitYtd - z
    if (Math.abs(d) > Math.abs(worst)) worst = d
    if (Math.abs(d) > 1) zohoDiffs.push(`${e.entity} ${d.toFixed(2)}`)
  }
  push('C7', 'Trial balance profit agrees to Zoho P&L (year to date)', 'Largest entity difference, local currency', worst, 1, compared === 0,
    compared === 0 ? 'No entity loaded from Zoho for this period yet' : zohoDiffs.join(', ') || undefined)

  const missing = res.entityChecks.reduce((s, e) => s + e.monthsMissing.length, 0)
  push('C8', 'Every entity has a trial balance for every month', 'Entity-months missing', missing, 0, false,
    res.entityChecks.filter((e) => e.monthsMissing.length).map((e) => `${e.entity}: ${e.monthsMissing.join(', ')}`).join('; ') || undefined)
  push('C9', 'Translation reserve proved by entity', 'Largest unexplained reserve (MYR)', maxAbs(res.translation.map((t) => t.unexplained)), 1, false,
    res.translation.filter((t) => Math.abs(t.unexplained) > 1).map((t) => `${t.entity} ${t.unexplained.toFixed(2)}`).join(', ') || undefined)
  push('C10', 'Intercompany elimination nets to nil', 'Sum of the elimination column', res.totals.elimBalance, 1)
  push('C11', 'Exchange rates present for every entity and month', 'Missing rates', res.issues.filter((i) => i.code === 'RATE_MISSING').length, 0, false,
    res.issues.filter((i) => i.code === 'RATE_MISSING').map((i) => i.message.replace('Exchange rate missing: ', '')).join(', ') || undefined)
  push('C12', 'No trial-balance account left unmapped', 'Unmapped accounts with a balance', res.issues.filter((i) => i.code === 'UNMAPPED').length, 0)
  const exc = res.ic.pairs.filter((p) => p.kind === 'combined' && p.status === 'exception')
  push('C13', 'Every intercompany pair agrees (or is an approved / FX difference)', 'Pairs with an exception', exc.length, 0, false,
    exc.map((p) => `${p.a}–${p.b} ${p.differenceMyr.toLocaleString('en-MY')}`).join(', ') || undefined)
  push('C14', 'MYR entity balance sheets balance — no balancing figures', 'Largest MYR entity difference', maxAbs(res.entityChecks.map((e) => e.myrEquityResidual)), 1)
  push('C15', 'PAJE journals balance', 'Debits less credits', res.totals.pajeBalance, 1)
  push('C16', 'CAJE journals balance', 'Debits less credits', res.totals.cajeBalance, 1)

  const failing = c.filter((x) => x.status === 'FAIL').length
  return { controls: c, masterPass: failing === 0, failing }
}

// ── Month-end checklist (SOP §5) ─────────────────────────────────────────────

export interface ChecklistItemDef {
  no: number
  section: string
  text: string
  reference: string
  responsible: string
  /** Controls that prove the item automatically. */
  auto?: string[]
  /** Workflow states that complete the item. */
  workflow?: 'closures' | 'reviewed' | 'approved'
}

export const CHECKLIST: ChecklistItemDef[] = [
  { no: 1, section: 'A. Intercompany recording', text: 'Intercompany transactions recorded by both counterparties on the transaction date', reference: 'Inter Company Matrix', responsible: 'Finance Executives', auto: ['C13'] },
  { no: 2, section: 'B. Source data', text: 'Period-end closure confirmed with trial balance, detailed general ledger, AR and AP ageing and PPE schedule', reference: 'Closure confirmation', responsible: 'Finance Executives; AFM (Sulav)', workflow: 'closures' },
  { no: 3, section: 'B. Source data', text: 'Closing and average exchange rates compiled for the period', reference: 'Exchange rates tab (BNM)', responsible: 'FP&A Manager', auto: ['C11'] },
  { no: 4, section: 'B. Source data', text: 'Trial balances loaded for all entities; debits equal credits for each entity', reference: 'Data load tab', responsible: 'FP&A Manager', auto: ['C8', 'C2'] },
  { no: 5, section: 'B. Source data', text: 'Profit or loss for the month and year to date agreed to Zoho for each entity', reference: 'Zoho cross-check', responsible: 'FP&A Manager', auto: ['C7'] },
  { no: 6, section: 'B. Source data', text: 'Additional intercompany ledger entries updated', reference: 'Intercompany tab', responsible: 'FP&A Manager' },
  { no: 7, section: 'B. Source data', text: 'AR and AP ageing loaded and agreed to the trial balance', reference: 'Intercompany tab — trade balances', responsible: 'FP&A Manager' },
  { no: 8, section: 'C. Intercompany', text: 'Prior-period intercompany balances confirmed unchanged', reference: 'Locked prior period / drift check', responsible: 'FP&A Manager' },
  { no: 9, section: 'C. Intercompany', text: 'Trade and non-trade balances agreed between counterparties; differences limited to the approved items', reference: 'IC pair reconciliation', responsible: 'FP&A Manager', auto: ['C13'] },
  { no: 10, section: 'C. Intercompany', text: "Intercompany balances agreed to each entity's trial balance and ageing in functional currency", reference: 'IC pair reconciliation', responsible: 'FP&A Manager' },
  { no: 11, section: 'C. Intercompany', text: 'Intercompany income agreed to the corresponding expense by counterparty and revenue stream', reference: 'Intercompany tab — P&L', responsible: 'FP&A Manager' },
  { no: 12, section: 'C. Intercompany', text: 'Consolidation matrices agreed to the Intercompany Matrix file', reference: 'Inter Company Matrix', responsible: 'FP&A Manager' },
  { no: 13, section: 'C. Intercompany', text: 'Unreconciled current-period items communicated to the entities for recording', reference: 'Correspondence with entities', responsible: 'FP&A Manager' },
  { no: 14, section: 'C. Intercompany', text: 'Intercompany consolidation adjustments recorded and annotated', reference: 'Adjustments tab', responsible: 'FP&A Manager' },
  { no: 15, section: 'D. Translation', text: 'Period closing and average rates applied in the schedules', reference: 'Translation tab', responsible: 'FP&A Manager', auto: ['C11'] },
  { no: 16, section: 'D. Translation', text: 'Foreign currency translation reserve proved by entity with no unexplained difference', reference: 'Translation tab', responsible: 'FP&A Manager', auto: ['C9'] },
  { no: 17, section: 'E. Consolidation adjustments', text: 'Prior-year adjustments carried forward and current-period adjustments recorded', reference: 'PAJE; CAJE', responsible: 'FP&A Manager', auto: ['C15', 'C16'] },
  { no: 18, section: 'E. Consolidation adjustments', text: 'Investment in subsidiaries eliminated in full', reference: 'Statements', responsible: 'FP&A Manager', auto: ['C3'] },
  { no: 19, section: 'E. Consolidation adjustments', text: 'Reversal of impairment on the HCSSB receivable limited to amounts received in the period', reference: 'CAJE', responsible: 'FP&A Manager' },
  { no: 20, section: 'E. Consolidation adjustments', text: 'PTHIT business support services revenue reclassified from EOR revenue', reference: 'PTHIT BSS Reclass', responsible: 'FP&A Manager' },
  { no: 21, section: 'E. Consolidation adjustments', text: 'Disposed and dormant subsidiaries accounted for (HBL from February; HTPL to February; HACL and HLL intercompany balances waived)', reference: 'Disposal 2026; Dormant IC Waiver', responsible: 'FP&A Manager' },
  { no: 22, section: 'E. Consolidation adjustments', text: 'Non-controlling interest in HexaHR (51%) attributed', reference: 'NCI attribution', responsible: 'FP&A Manager' },
  { no: 23, section: 'F. Financial statements', text: 'Consolidated statement of financial position balances', reference: 'Statements', responsible: 'FP&A Manager', auto: ['C1'] },
  { no: 24, section: 'F. Financial statements', text: 'Consolidated profit or loss agreed line by line to the Group profit or loss comparison', reference: 'Statements', responsible: 'FP&A Manager', auto: ['C6'] },
  { no: 25, section: 'F. Financial statements', text: 'Intragroup balances, income and expenses eliminated in full', reference: 'Elimination column', responsible: 'FP&A Manager', auto: ['C4', 'C5', 'C10'] },
  { no: 26, section: 'F. Financial statements', text: 'All balances derived from source data, with no balancing figures', reference: 'Whole consolidation', responsible: 'FP&A Manager', auto: ['C14', 'C9'] },
  { no: 27, section: 'F. Financial statements', text: 'Classification reviewed: credit balances on amounts due from related companies, bank overdrafts and the current portion of borrowings', reference: 'Statements; RECLASS journals', responsible: 'FP&A Manager' },
  { no: 28, section: 'F. Financial statements', text: 'Gross margin by revenue stream reviewed for each entity', reference: 'Group and entity P&L', responsible: 'FP&A Manager' },
  { no: 29, section: 'F. Financial statements', text: 'Group revenue stated after elimination of intragroup revenue, including shared services', reference: 'Elimination column', responsible: 'FP&A Manager' },
  { no: 30, section: 'F. Financial statements', text: 'Comparatives agreed to the audited FY2025 financial statements', reference: 'FY2025 Comparative', responsible: 'FP&A Manager' },
  { no: 31, section: 'G. Review and approval', text: 'Notes to the financial statements and supporting analysis updated', reference: 'Notes and analysis', responsible: 'FP&A Manager' },
  { no: 32, section: 'G. Review and approval', text: 'Significant movements at entity and group level analysed and explained', reference: 'Entity and Group comparison', responsible: 'FP&A Manager; AFM (Sulav)' },
  { no: 33, section: 'G. Review and approval', text: 'Consolidation pack reviewed by the Head of Finance', reference: 'Workflow', responsible: 'Head of Finance (Ali)', workflow: 'reviewed' },
  { no: 34, section: 'G. Review and approval', text: 'Consolidation pack approved and files archived', reference: 'Workflow — locks the period', responsible: 'Group CFO (Mr. Haji)', workflow: 'approved' },
  { no: 35, section: 'G. Review and approval', text: 'Management accounts issued to KAF and DWAA; observations and responses recorded', reference: 'Hexa_Group_MA_<month> export', responsible: 'AFM (Sulav); FP&A Manager' },
]

export interface ChecklistRow extends ChecklistItemDef {
  autoStatus?: 'PASS' | 'FAIL' | 'N/A'
  status: 'open' | 'done' | 'na'
  doneBy?: string | null
  doneAt?: string | null
  note?: string | null
}

export function evaluateChecklist(
  controls: ControlResult[],
  saved: { item_no: number; status: string; done_by?: string; done_at?: string; note?: string }[],
  wf: { allClosed: boolean; status: string; reviewedBy?: string | null; approvedBy?: string | null },
): ChecklistRow[] {
  const byRef = Object.fromEntries(controls.map((c) => [c.ref, c]))
  return CHECKLIST.map((item) => {
    const s = saved.find((x) => x.item_no === item.no)
    let autoStatus: ChecklistRow['autoStatus']
    if (item.auto) {
      const st = item.auto.map((r) => byRef[r]?.status ?? 'N/A')
      autoStatus = st.includes('FAIL') ? 'FAIL' : st.every((x) => x === 'N/A') ? 'N/A' : 'PASS'
    }
    let status: ChecklistRow['status'] = (s?.status as ChecklistRow['status']) ?? 'open'
    let doneBy = s?.done_by ?? null
    if (item.workflow === 'closures' && wf.allClosed) status = 'done'
    if (item.workflow === 'reviewed' && (wf.status === 'reviewed' || wf.status === 'approved')) { status = 'done'; doneBy = wf.reviewedBy ?? doneBy }
    if (item.workflow === 'approved' && wf.status === 'approved') { status = 'done'; doneBy = wf.approvedBy ?? doneBy }
    return { ...item, autoStatus, status, doneBy, doneAt: s?.done_at ?? null, note: s?.note ?? null }
  })
}
