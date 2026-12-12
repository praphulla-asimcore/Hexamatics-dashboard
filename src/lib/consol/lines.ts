import type { LineDef } from './types'
import { resolveCounterparty } from './entities'

/**
 * Statement lines, in presentation order. These are the rows of the
 * consolidation workbook's "Consolidated BS / PL Region wise" sheets.
 */
export const LINES: LineDef[] = [
  // ── Statement of financial position ──
  { code: 'PPE',           label: 'Property, Plant and Equipment',        statement: 'BS', section: 'NCA' },
  { code: 'ROU',           label: 'Right of Use Asset',                   statement: 'BS', section: 'NCA' },
  { code: 'INTANG',        label: 'Intangible Assets',                    statement: 'BS', section: 'NCA' },
  { code: 'INV_SUB',       label: 'Investment in Subsidiaries',           statement: 'BS', section: 'NCA' },
  { code: 'DTA',           label: 'Deferred Tax Assets',                  statement: 'BS', section: 'NCA' },
  { code: 'OTH_REC_NC',    label: 'Other Receivables (non-current)',      statement: 'BS', section: 'NCA' },
  { code: 'CASH',          label: 'Cash and Bank Balances',               statement: 'BS', section: 'CA' },
  { code: 'AR',            label: 'Accounts Receivables',                 statement: 'BS', section: 'CA' },
  { code: 'ACCR_REV',      label: 'Accrued Revenue',                      statement: 'BS', section: 'CA' },
  { code: 'ADV_DEP',       label: 'Advance and Deposits',                 statement: 'BS', section: 'CA' },
  { code: 'ADV_TAX',       label: 'Advance Tax',                          statement: 'BS', section: 'CA' },
  { code: 'DUE_FROM_RC',   label: 'Amount Due from Related Companies',    statement: 'BS', section: 'CA' },
  { code: 'DUE_FROM_SUB',  label: 'Amount Due from Subsidiaries',         statement: 'BS', section: 'CA' },
  { code: 'PREPAID',       label: 'Prepaid Expenses',                     statement: 'BS', section: 'CA' },
  { code: 'OTH_REC',       label: 'Other Receivables',                    statement: 'BS', section: 'CA' },
  { code: 'AHFS',          label: 'Assets of disposal group held for sale', statement: 'BS', section: 'CA' },
  { code: 'SHARE_CAP',     label: 'Share Capital',                        statement: 'BS', section: 'EQ', historicalEquity: true },
  { code: 'FX_RESERVE',    label: 'Exchange Reserve',                     statement: 'BS', section: 'EQ' },
  { code: 'RETAINED',      label: 'Opening Retained Earnings',            statement: 'BS', section: 'EQ', historicalEquity: true },
  { code: 'OCI_RES',       label: 'OCI reserves',                         statement: 'BS', section: 'EQ', historicalEquity: true },
  { code: 'PROFIT',        label: 'Profit for the Year',                  statement: 'BS', section: 'EQ' },
  { code: 'NCI',           label: 'Non-Controlling Interests',            statement: 'BS', section: 'EQ' },
  { code: 'LOAN_NC',       label: 'Loans and Borrowings',                 statement: 'BS', section: 'NCL' },
  { code: 'DTL',           label: 'Deferred Tax Liabilities',             statement: 'BS', section: 'NCL' },
  { code: 'RETIRE',        label: 'Retirement Benefit Obligations',       statement: 'BS', section: 'NCL' },
  { code: 'LEASE_NC',      label: 'Lease Liability',                      statement: 'BS', section: 'NCL' },
  { code: 'LOAN_C',        label: 'Loans and Borrowings',                 statement: 'BS', section: 'CL' },
  { code: 'AP',            label: 'Accounts Payable',                     statement: 'BS', section: 'CL' },
  { code: 'DUE_TO_DIR',    label: 'Amount Due to Director',               statement: 'BS', section: 'CL' },
  { code: 'CONTRACT_LIAB', label: 'Contract Liabilities',                 statement: 'BS', section: 'CL' },
  { code: 'ACCR_EXP',      label: 'Accrued Expenses',                     statement: 'BS', section: 'CL' },
  { code: 'DUE_TO_RC',     label: 'Amount Due to Related Companies',      statement: 'BS', section: 'CL' },
  { code: 'DUE_TO_SUB',    label: 'Amount Due to Subsidiaries',           statement: 'BS', section: 'CL' },
  { code: 'TOP',           label: 'Trade and Other Payables',             statement: 'BS', section: 'CL' },
  { code: 'TAX_LIAB',      label: 'Current Tax Liabilities',              statement: 'BS', section: 'CL' },
  { code: 'LEASE_C',       label: 'Lease Liability - Current',            statement: 'BS', section: 'CL' },
  { code: 'PROVISIONS',    label: 'Provisions',                           statement: 'BS', section: 'CL' },
  { code: 'LHFS',          label: 'Liabilities of disposal group held for sale', statement: 'BS', section: 'CL' },
  // ── Profit or loss ──
  { code: 'REVENUE',       label: 'Revenue',                              statement: 'PL', section: 'GP' },
  { code: 'COGS',          label: 'Cost of goods sold',                   statement: 'PL', section: 'GP' },
  { code: 'OTHER_INC',     label: 'Other Income',                         statement: 'PL', section: 'OP' },
  { code: 'ADMIN',         label: 'Administrative Expenses',              statement: 'PL', section: 'OP' },
  { code: 'IMPAIRMENT',    label: 'Impairment Losses on Financial Instruments', statement: 'PL', section: 'OP' },
  { code: 'OTHER_EXP',     label: 'Other Expenses',                       statement: 'PL', section: 'OP' },
  { code: 'FX_GAIN',       label: 'Exchange gain / (loss) - net',         statement: 'PL', section: 'OP' },
  { code: 'FIN_INC',       label: 'Finance Income',                       statement: 'PL', section: 'FIN' },
  { code: 'FIN_COST',      label: 'Finance Costs',                        statement: 'PL', section: 'FIN' },
  { code: 'CUR_TAX',       label: 'Current Tax',                          statement: 'PL', section: 'TAX' },
  { code: 'DEF_TAX',       label: 'Deferred Tax',                         statement: 'PL', section: 'TAX' },
]

export const LINE_MAP: Record<string, LineDef> = Object.fromEntries(LINES.map((l) => [l.code, l]))
export const BS_LINES = LINES.filter((l) => l.statement === 'BS')
export const PL_LINES = LINES.filter((l) => l.statement === 'PL')
export const IC_LINES = new Set(['DUE_FROM_SUB', 'DUE_TO_SUB'])
/** Lines that may be posted from a trial balance (PROFIT is computed). */
export const POSTABLE_LINES = LINES.filter((l) => l.code !== 'PROFIT' && l.code !== 'FX_RESERVE')

export const BS_SECTION_LABELS: Record<string, string> = {
  NCA: 'Non-Current Assets', CA: 'Current Assets', EQ: 'Equity',
  NCL: 'Non-Current Liabilities', CL: 'Current Liabilities',
}

export function isAssetSection(section: string) {
  return section === 'NCA' || section === 'CA'
}

/**
 * Maps an account's workbook classification (Schedule, Grouping Head,
 * Grouping, P&L flag) to a statement line. Mirrors how the consolidation
 * workbook rolls Combined TB up to the statements.
 */
export function classifyAccount(a: {
  schedule?: string | null
  groupingHead?: string | null
  grouping?: string | null
  isPL?: boolean
  accountName?: string | null
}): { line: string | null; counterparty: string | null } {
  const gh = (a.groupingHead ?? '').trim().toLowerCase()
  const sch = (a.schedule ?? '').trim().toLowerCase()
  const grp = (a.grouping ?? '').trim().toLowerCase()
  const name = (a.accountName ?? '').trim().toLowerCase()
  const r = (line: string | null, counterparty: string | null = null) => ({ line, counterparty })

  if (a.isPL) {
    if (gh === 'revenue') return r('REVENUE')
    if (gh === 'cost of goods sold') return r('COGS')
    if (gh === 'other income') return r(sch.includes('exchange') ? 'FX_GAIN' : 'OTHER_INC')
    if (gh === 'administrative expenses') return r('ADMIN')
    if (gh === 'accounts receivable written off' || gh.includes('impairment')) return r('IMPAIRMENT')
    if (gh === 'other expenses') return r('OTHER_EXP')
    if (gh === 'finance income') return r('FIN_INC')
    if (gh === 'finance costs') return r('FIN_COST')
    if (gh === 'income tax expenses') return r(sch.includes('deferred') ? 'DEF_TAX' : 'CUR_TAX')
    return r(null)
  }

  switch (gh) {
    case 'property, plant and equipments':
    case 'property, plant and equipment':
      return r(sch.includes('right of use') ? 'ROU' : 'PPE')
    case 'intangible assets': return r('INTANG')
    case 'investment in subsidiary':
    case 'investment in subsidiaries': return r('INV_SUB')
    case 'other receivables- non-current':
      return r(sch.includes('deferred') ? 'DTA' : 'OTH_REC_NC')
    case 'cash and bank balances': return r('CASH')
    case 'accounts receivables':
    case 'accounts receivable': return r('AR')
    case 'accrued revenue': return r('ACCR_REV')
    case 'advance and deposits': return r('ADV_DEP')
    case 'advance tax': return r('ADV_TAX')
    case 'amount due from related companies': return r('DUE_FROM_RC')
    case 'amount due from subsidiaries':
      return r('DUE_FROM_SUB', resolveCounterparty(a.schedule) ?? resolveCounterparty(a.accountName))
    case 'prepaid expenses': return r('PREPAID')
    case 'other receivables': return r('OTH_REC')
    case 'assets held for sale': return r('AHFS')
    case 'share capital and retained earnings':
      return r(sch === 'share capital' || name.includes('share capital') || name.includes('capital stock') ? 'SHARE_CAP' : 'RETAINED')
    case 'other componenents of equity':
    case 'other components of equity': return r('OCI_RES')
    case 'loans and borrowings':
      return r(grp.includes('non-current') ? 'LOAN_NC' : 'LOAN_C')
    case 'deferred tax liabilities': return r('DTL')
    case 'trade and other payables- long term': return r('RETIRE')
    case 'lease liability':
      return r(sch.includes('current') && !sch.includes('non') ? 'LEASE_C' : 'LEASE_NC')
    case 'accounts payable': return r('AP')
    case 'amount due to director': return r('DUE_TO_DIR')
    case 'contract liabilities': return r('CONTRACT_LIAB')
    case 'accrued expenses': return r('ACCR_EXP')
    case 'amount due to related companies': return r('DUE_TO_RC')
    case 'amount due to subsidiaries':
      return r('DUE_TO_SUB', resolveCounterparty(a.schedule) ?? resolveCounterparty(a.accountName))
    case 'trade and other payables': return r('TOP')
    case 'current tax liabilities': return r('TAX_LIAB')
    case 'provisions': return r('PROVISIONS')
  }
  return r(null)
}

/**
 * Best-effort line suggestion for an account that has never been mapped
 * (a new Zoho account), from its name and Zoho account type.
 */
export function suggestLine(accountName: string, zohoType?: string | null): { line: string | null; counterparty: string | null } {
  const n = accountName.toLowerCase()
  const t = (zohoType ?? '').toLowerCase()
  const cp = resolveCounterparty(accountName)
  if (n.includes('amount due from') && cp) return { line: 'DUE_FROM_SUB', counterparty: cp }
  if (n.includes('amount due to') && cp) return { line: 'DUE_TO_SUB', counterparty: cp }
  if (t === 'income' || t === 'operating_income') return { line: 'REVENUE', counterparty: null }
  if (t === 'other_income') return { line: n.includes('exchange') ? 'FX_GAIN' : 'OTHER_INC', counterparty: null }
  if (t === 'cost_of_goods_sold') return { line: 'COGS', counterparty: null }
  if (t === 'expense') return { line: 'ADMIN', counterparty: null }
  if (t === 'other_expense') return { line: n.includes('exchange') ? 'FX_GAIN' : n.includes('tax') ? 'CUR_TAX' : 'OTHER_EXP', counterparty: null }
  if (t === 'bank' || t === 'cash') return { line: 'CASH', counterparty: null }
  if (t === 'accounts_receivable') return { line: 'AR', counterparty: null }
  if (t === 'accounts_payable') return { line: 'AP', counterparty: null }
  if (t === 'fixed_asset') return { line: 'PPE', counterparty: null }
  if (t === 'equity') return { line: n.includes('capital') ? 'SHARE_CAP' : 'RETAINED', counterparty: null }
  if (t === 'other_current_asset') return { line: 'OTH_REC', counterparty: null }
  if (t === 'other_current_liability' || t === 'credit_card') return { line: 'TOP', counterparty: null }
  if (t === 'long_term_liability') return { line: 'LOAN_NC', counterparty: null }
  return { line: null, counterparty: cp }
}

/**
 * Mapping key for an account within an entity. Zoho lets a parent and its
 * sub-accounts share one account code (e.g. "CL- Hire Purchase Payables" and
 * "NCL- Hire Purchase Payables" are both HSSB-054), so the key combines the
 * code with the normalised name.
 */
export function accountKey(code: string | null | undefined, name: string): string {
  return `${(code ?? '').trim().toLowerCase()}|${normaliseName(name)}`
}

export function normaliseName(name: string): string {
  return (name ?? '').trim().replace(/\s+/g, ' ').toLowerCase()
}
