/**
 * Zoho Books trial balance pull.
 *
 * Endpoint: GET /books/v3/reports/trialbalance (the report behind Reports →
 * Trial Balance in Zoho Books). The response is a tree of account groups; the
 * parser walks it and keeps every node that carries an account id / name and
 * debit / credit amounts, so it does not depend on the exact nesting.
 *
 * To avoid relying on how Zoho presents opening balances, each month is read
 * as two inception-to-date trial balances:
 *     closing(m)  = debit − credit from the earliest date Zoho allows to the end of month m
 * Zoho rejects a trial-balance range longer than 10 years, so the range starts
 * 10 years before the end of the month being pulled (see earliestFrom).
 *     net(m)      = closing(m) − closing(m − 1)
 * Balance-sheet lines use closing(m); profit-or-loss lines use net(m).
 *
 * Use /api/consol/probe?entity=HSSB&period=2026-10 to see the raw response
 * and parsed rows for one entity before relying on a pull.
 */
import { zohoFetch } from '../zoho-auth'
import { fetchRawPL, parsePLData } from '../zoho-reports'
import type { TbLine, Period } from './types'
import { accountKey } from './lines'
import { periodEnd, previousPeriod, parsePeriod } from './period'

export interface ParsedTbRow {
  zohoAccountId: string | null
  accountName: string
  accountCode: string | null
  accountType: string | null
  debit: number
  credit: number
  net: number   // debit − credit
}

const num = (v: unknown): number => {
  if (v == null || v === '') return 0
  if (typeof v === 'number') return v
  const s = String(v).replace(/,/g, '').trim()
  const neg = /^\(.*\)$/.test(s)
  const x = parseFloat(s.replace(/[()]/g, ''))
  return isNaN(x) ? 0 : neg ? -x : x
}

const pick = (o: any, keys: string[]): unknown => {
  for (const k of keys) if (o && o[k] !== undefined && o[k] !== null && o[k] !== '') return o[k]
  return undefined
}

/**
 * Walks Zoho's trial balance and returns account-level rows.
 *
 * Layout seen from Zoho Books (Dec 2026):
 *   trialbalance[]                 sections (Assets, Liabilities, …)
 *     .account_transactions[]      account-type groups, carry `account_type`
 *       .account_transactions[]    accounts: account_id, name, account_code,
 *                                  net_debit_total, net_credit_total (own balance),
 *                                  *_sub_account (incl. sub-accounts), depth
 * Each account's own balance is used, so parent and sub-accounts are not
 * counted twice. Older field names are still accepted as a fallback.
 */
export function parseTrialBalance(raw: any): ParsedTbRow[] {
  const out: ParsedTbRow[] = []
  const seen = new Set<string>()
  const DEBIT = ['net_debit_total', 'net_debit', 'debit', 'debit_total', 'total_debit']
  const CREDIT = ['net_credit_total', 'net_credit', 'credit', 'credit_total', 'total_credit']
  const visit = (node: any, depth: number, inheritedType: string | null) => {
    if (!node || typeof node !== 'object' || depth > 14) return
    if (Array.isArray(node)) { node.forEach((x) => visit(x, depth + 1, inheritedType)); return }
    const type = (pick(node, ['account_type']) as string | undefined)?.toString() || inheritedType
    const id = pick(node, ['account_id', 'accountId'])
    const name = pick(node, ['account_name', 'name', 'accountName'])
    const dKey = DEBIT.find((k) => node[k] !== undefined)
    const cKey = CREDIT.find((k) => node[k] !== undefined)
    if (id && name && (dKey || cKey)) {
      const debit = dKey ? num(node[dKey]) : 0
      const credit = cKey ? num(node[cKey]) : 0
      const key = String(id)
      if (!seen.has(key)) {
        seen.add(key)
        out.push({
          zohoAccountId: key,
          accountName: String(name).trim(),
          accountCode: (pick(node, ['account_code', 'code']) as string | undefined)?.toString().trim() || null,
          accountType: type,
          debit, credit, net: debit - credit,
        })
      }
    }
    // Sub-accounts carry their own balances, so keep walking below accounts too.
    for (const [k, v] of Object.entries(node)) {
      if (Array.isArray(v) && k !== 'values' && k !== 'previous_values' && k !== 'account_type_col_span_list') visit(v, depth + 1, type)
    }
  }
  visit(raw, 0, null)
  return out
}

/**
 * A short description of a Zoho response's layout (keys only, no amounts or
 * names), included in errors so an unexpected format can be diagnosed.
 */
export function describeShape(raw: any): string {
  const parts: string[] = []
  if (raw && typeof raw === 'object') parts.push(`top: ${Object.keys(raw).slice(0, 12).join(',')}`)
  const seen = new Set<string>()
  const walk = (node: any, path: string, depth: number) => {
    if (!node || typeof node !== 'object' || depth > 6 || parts.length > 8) return
    if (Array.isArray(node)) { if (node.length) walk(node[0], `${path}[0]`, depth + 1); return }
    const sig = Object.keys(node).sort().join(',')
    if (!seen.has(sig)) { seen.add(sig); parts.push(`${path || '.'}: {${Object.keys(node).slice(0, 15).join(',')}}`) }
    for (const [k, v] of Object.entries(node)) if (v && typeof v === 'object') walk(v, `${path}.${k}`, depth + 1)
  }
  walk(raw, '', 0)
  return parts.join(' | ').slice(0, 900)
}

export async function fetchRawTrialBalance(orgId: string, from: string, to: string): Promise<any> {
  return zohoFetch('/reports/trialbalance', {
    organization_id: orgId,
    from_date: from,
    to_date: to,
    cash_based: 'false',
    show_rows: 'non_zero',
  })
}

/**
 * First day of the widest range Zoho accepts for a trial balance ending in
 * `period` (10 years less one day, e.g. 2016-12-01 for November 2026).
 * Pass `anchor` to keep the same start date when pulling an earlier month,
 * so the two balances being compared cover the same history.
 */
export function earliestFrom(anchor: Period): string {
  const [y, m] = anchor.split('-').map(Number)
  const d = new Date(Date.UTC(y - 10, m, 1)) // first day of the month after `anchor`, 10 years back
  return d.toISOString().slice(0, 10)
}

export async function fetchInceptionBalances(orgId: string, period: Period, anchor: Period = period): Promise<{ rows: ParsedTbRow[]; raw: any }> {
  const raw = await fetchRawTrialBalance(orgId, earliestFrom(anchor), periodEnd(period))
  return { rows: parseTrialBalance(raw), raw }
}

/**
 * Builds the TB lines for an entity and month. `prevClosing` (account key →
 * closing) is taken from the database when the previous month is loaded;
 * otherwise it is fetched from Zoho as well.
 */
export async function pullEntityMonth(
  entity: string, orgId: string, period: Period, prevClosing: Map<string, number> | null,
): Promise<{ lines: (TbLine & { zohoAccountId?: string | null; zohoAccountType?: string | null })[]; zohoProfitYtd: number | null; warnings: string[] }> {
  const warnings: string[] = []
  const cur = await fetchInceptionBalances(orgId, period)
  if (!cur.rows.length) throw new Error(`Zoho returned no trial-balance rows the parser recognises for ${entity} ${period}. Response layout — ${describeShape(cur.raw)}`)

  let prev = prevClosing
  const { month } = parsePeriod(period)!
  if (!prev) {
    const p = await fetchInceptionBalances(orgId, previousPeriod(period), period)
    prev = new Map(p.rows.map((r) => [accountKey(r.accountCode, r.accountName), r.net]))
    if (month !== 1) warnings.push(`${previousPeriod(period)} was not loaded; its closing balances were read from Zoho for the month's movement`)
  }

  const lines = cur.rows.map((r) => {
    const key = accountKey(r.accountCode, r.accountName)
    const closing = r.net
    return {
      entity, period, accountKey: key, accountName: r.accountName, accountCode: r.accountCode,
      net: Math.round((closing - (prev!.get(key) ?? 0)) * 100) / 100,
      closing: Math.round(closing * 100) / 100,
      zohoAccountId: r.zohoAccountId, zohoAccountType: r.accountType,
    }
  })
  // Accounts that existed last month but are now nil still moved this month.
  const present = new Set(lines.map((l) => l.accountKey))
  for (const [key, closing] of prev) {
    if (!present.has(key) && Math.abs(closing) > 0.004) {
      lines.push({ entity, period, accountKey: key, accountName: key.split('|')[1] ?? key, accountCode: key.split('|')[0] || null,
        net: Math.round(-closing * 100) / 100, closing: 0, zohoAccountId: null, zohoAccountType: null })
    }
  }

  let zohoProfitYtd: number | null = null
  try {
    const plRaw = await fetchRawPL(orgId, `${period.slice(0, 4)}-01-01`, periodEnd(period))
    zohoProfitYtd = parsePLData(plRaw).netProfit
  } catch (e: any) {
    warnings.push(`Zoho P&L cross-check failed: ${e.message}`)
  }
  return { lines, zohoProfitYtd, warnings }
}
