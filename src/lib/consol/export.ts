import ExcelJS from 'exceljs'
import type { EngineResult, Row } from './types'
import type { ControlResult, ChecklistRow } from './controls'
import type { Journal } from './types'
import { periodLabel } from './period'

const NUM = '#,##0.00;(#,##0.00);"-"'
const PURPLE = 'FF5B12A6'

function header(ws: ExcelJS.Worksheet, title: string, subtitle: string) {
  ws.addRow(['HEXAMATICS GROUP']).font = { bold: true, size: 14, color: { argb: PURPLE } }
  ws.addRow([title]).font = { bold: true, size: 12 }
  ws.addRow([subtitle]).font = { italic: true, color: { argb: 'FF666666' } }
  ws.addRow([])
}

function tableHead(ws: ExcelJS.Worksheet, cols: string[]) {
  const r = ws.addRow(cols)
  r.eachCell((c) => {
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } }
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PURPLE } }
    c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true }
  })
  r.height = 30
}

function statement(ws: ExcelJS.Worksheet, rows: Row[], columns: string[]) {
  tableHead(ws, ['Account', ...columns, 'Total', 'Opening adj. (PAJE)', 'Current-year adj. (CAJE)', 'Elimination', 'Consolidated'])
  for (const r of rows) {
    const row = ws.addRow([r.label, ...columns.map((c) => r.byEntity[c] ?? 0), r.entityTotal, r.paje, r.caje, r.elimination, r.consolidated])
    if (r.isSubtotal) row.font = { bold: true }
    if (r.isSubtotal) row.eachCell((c) => { c.border = { top: { style: 'thin' } } })
  }
  ws.getColumn(1).width = 46
  for (let i = 2; i <= columns.length + 6; i++) { ws.getColumn(i).width = 16; ws.getColumn(i).numFmt = NUM }
  ws.views = [{ state: 'frozen', xSplit: 1, ySplit: 5 }]
}

export async function buildWorkbook(input: {
  result: EngineResult; controls: ControlResult[]; checklist: ChecklistRow[]; journals: Journal[]
  state: { status: string; prepared_by?: string; reviewed_by?: string; approved_by?: string }
}): Promise<Buffer> {
  const { result, controls, checklist, journals, state } = input
  const wb = new ExcelJS.Workbook()
  wb.creator = 'Hexamatics Finance Dashboard'
  const label = periodLabel(result.period)

  const cover = wb.addWorksheet('Controls')
  header(cover, `Group consolidation — ${label}`, `Period end ${result.periodEnd} · status ${state.status.toUpperCase()}`)
  cover.addRow(['Prepared by', state.prepared_by ?? '']); cover.addRow(['Reviewed by', state.reviewed_by ?? '']); cover.addRow(['Approved by', state.approved_by ?? ''])
  cover.addRow([])
  tableHead(cover, ['Ref', 'Control', 'Reads', 'Result', 'Tolerance', 'Status', 'Detail'])
  for (const c of controls) {
    const r = cover.addRow([c.ref, c.control, c.reads, c.result, c.tolerance, c.status, c.detail ?? ''])
    r.getCell(6).font = { bold: true, color: { argb: c.status === 'FAIL' ? 'FFC00000' : c.status === 'PASS' ? 'FF00A060' : 'FF888888' } }
  }
  cover.getColumn(2).width = 60; cover.getColumn(3).width = 40; cover.getColumn(4).numFmt = NUM; cover.getColumn(7).width = 60

  const bs = wb.addWorksheet('Consolidated BS')
  header(bs, `Consolidated Balance Sheet as at ${result.periodEnd}`, 'MYR')
  statement(bs, result.bs, result.columns)
  const pl = wb.addWorksheet('Consolidated PL')
  header(pl, `Consolidated Profit or Loss — ${label} year to date`, 'MYR')
  statement(pl, result.pl, result.columns)
  if (result.nci.length) {
    pl.addRow([]); pl.addRow(['Non-controlling interests']).font = { bold: true }
    for (const n of result.nci) pl.addRow([`${n.entity} (${Math.round((1 - n.ownership) * 100)}% NCI)`, n.nciShareMyr])
  }

  const tr = wb.addWorksheet('Translation Reserve')
  header(tr, 'Translation reserve proved by entity', 'MYR')
  tableHead(tr, ['Entity', 'Currency', 'Closing rate', 'Profit (local)', 'Profit at average', 'Profit at closing', 'On profit', 'On share capital', 'On opening reserves', 'Unexplained', 'Exchange reserve'])
  for (const t of result.translation) tr.addRow([t.entity, t.currency, t.closingRate, t.profitLocal, t.profitAtAverage, t.profitAtClosing, t.proof.onProfit, t.proof.onShareCapital, t.proof.onOpeningReserves, t.unexplained, t.exchangeReserve])
  for (let i = 4; i <= 11; i++) tr.getColumn(i).numFmt = NUM
  tr.getColumn(3).numFmt = '0.000000'

  const ic = wb.addWorksheet('IC Reconciliation')
  header(ic, 'Intercompany reconciliation', 'MYR at closing rates — positive = receivable')
  tableHead(ic, ['Entity A', 'Entity B', 'Type', 'A position', 'B position', 'Difference', 'Approved', 'Status'])
  for (const p of result.ic.pairs) ic.addRow([p.a, p.b, p.kind, p.aNetMyr, p.bNetMyr, p.differenceMyr, p.approvedMyr, p.status])
  for (let i = 4; i <= 7; i++) ic.getColumn(i).numFmt = NUM
  ic.addRow([]); ic.addRow(['Exchange difference on eliminated balances taken to the exchange reserve', '', '', '', '', result.ic.residualToReserve])

  const aj = wb.addWorksheet('Adjustments')
  header(aj, 'Consolidation journals', 'MYR — debit positive')
  tableHead(aj, ['Kind', 'Period', 'Entity', 'Description', 'Line', 'Debit', 'Credit', 'Source'])
  for (const j of journals) for (const l of j.lines) aj.addRow([j.kind, j.period, j.entity ?? '', j.description, l.line, l.amount > 0 ? l.amount : 0, l.amount < 0 ? -l.amount : 0, j.source ?? ''])
  aj.getColumn(4).width = 70; aj.getColumn(6).numFmt = NUM; aj.getColumn(7).numFmt = NUM

  const ck = wb.addWorksheet('Month-end Checklist')
  header(ck, `Month-end checklist — ${label}`, 'SOP §5')
  tableHead(ck, ['No.', 'Section', 'Checklist item', 'Reference', 'Responsible', 'Auto check', 'Status', 'By', 'Note'])
  for (const c of checklist) ck.addRow([c.no, c.section, c.text, c.reference, c.responsible, c.autoStatus ?? '', c.status, c.doneBy ?? '', c.note ?? ''])
  ck.getColumn(3).width = 70; ck.getColumn(2).width = 26; ck.getColumn(4).width = 30; ck.getColumn(5).width = 26

  const iss = wb.addWorksheet('Issues')
  header(iss, 'Open issues', '')
  tableHead(iss, ['Severity', 'Code', 'Entity', 'Message'])
  for (const i of result.issues) iss.addRow([i.severity, i.code, i.entity ?? '', i.message])
  iss.getColumn(4).width = 120

  return Buffer.from(await wb.xlsx.writeBuffer())
}
