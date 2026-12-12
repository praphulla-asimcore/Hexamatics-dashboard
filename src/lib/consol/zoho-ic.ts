/**
 * Intercompany data from Zoho Books.
 *
 *  - Trade balances: outstanding invoices (receivable) and bills (payable)
 *    with other group entities as at the period end, from the AR / AP ageing
 *    summary reports (as_of_date). Falls back to CSV upload when the report
 *    shape is not recognised — see /api/consol/probe?kind=aging.
 *  - Intragroup revenue: invoices raised to group entities in the month.
 */
import { zohoFetch } from '../zoho-auth'
import { resolveCounterparty } from './entities'
import { describeShape } from './zoho-tb'
import type { IcTradeBalance, IcPlLine, Period } from './types'
import { periodEnd, periodStart } from './period'

const num = (v: unknown) => {
  const x = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(/,/g, ''))
  return isNaN(x) ? 0 : x
}

export async function fetchRawAging(orgId: string, kind: 'ar' | 'ap', asOf: string): Promise<any> {
  return zohoFetch(kind === 'ar' ? '/reports/aragingsummary' : '/reports/apagingsummary', {
    organization_id: orgId,
    as_of_date: asOf,
    // aging_by is left to Zoho's default: AP rejects 'invoiceduedate', and the
    // basis does not change the total owed per contact, which is all we use.
    interval_range: '30',
    number_of_columns: '4',
    interval_type: 'days',
  })
}

/** Finds contact-level rows (customer / vendor name + total) anywhere in the report. */
export function parseAging(raw: any): { contact: string; total: number }[] {
  const out: { contact: string; total: number }[] = []
  const visit = (node: any, depth: number) => {
    if (!node || typeof node !== 'object' || depth > 10) return
    if (Array.isArray(node)) { node.forEach((x) => visit(x, depth + 1)); return }
    const name = node.customer_name ?? node.vendor_name ?? node.contact_name
    const total = node.total ?? node.bcy_total ?? node.balance ?? node.total_balance
    if (name && total !== undefined) out.push({ contact: String(name), total: num(total) })
    for (const v of Object.values(node)) if (v && typeof v === 'object') visit(v, depth + 1)
  }
  visit(raw, 0)
  return out
}

export async function pullIcTrade(entity: string, orgId: string, period: Period): Promise<{ rows: IcTradeBalance[]; unrecognised: boolean; layout?: string }> {
  const rows: IcTradeBalance[] = []
  let parsedAny = false
  const layouts: string[] = []
  for (const kind of ['ar', 'ap'] as const) {
    const raw = await fetchRawAging(orgId, kind, periodEnd(period))
    const contacts = parseAging(raw)
    if (contacts.length) parsedAny = true
    else layouts.push(`${kind.toUpperCase()}: ${describeShape(raw)}`)
    for (const c of contacts) {
      const cp = resolveCounterparty(c.contact)
      if (!cp || cp === entity || Math.abs(c.total) < 0.005) continue
      rows.push({ period, entity, counterparty: cp, side: kind === 'ar' ? 'receivable' : 'payable', amountLocal: Math.abs(c.total), source: 'zoho-aging' })
    }
  }
  return { rows, unrecognised: !parsedAny, layout: layouts.length ? layouts.join(' || ') : undefined }
}

/** Invoices raised by `entity` to other group entities in the month, in functional currency. */
export async function pullIcSales(entity: string, orgId: string, period: Period): Promise<IcPlLine[]> {
  const out: IcPlLine[] = []
  let page = 1
  while (page <= 20) {
    const data: any = await zohoFetch('/invoices', {
      organization_id: orgId, date_start: periodStart(period), date_end: periodEnd(period),
      filter_by: 'Status.All', per_page: '200', page: String(page),
    })
    for (const inv of data.invoices ?? []) {
      if (['void', 'draft'].includes(String(inv.status).toLowerCase())) continue
      const buyer = resolveCounterparty(inv.customer_name)
      if (!buyer || buyer === entity) continue
      const fx = num(inv.exchange_rate) || 1
      const base = inv.bcy_sub_total ?? inv.bcy_total
      const amount = base != null ? num(base) : num(inv.sub_total ?? inv.total) * fx
      out.push({
        period, seller: entity, buyer, revenueLine: 'REVENUE', expenseLine: 'COGS',
        amountSellerLocal: Math.round(amount * 100) / 100, amountBuyerLocal: null,
        reference: inv.invoice_number, source: 'zoho-invoices',
      })
    }
    if (!data.page_context?.has_more_page) break
    page++
  }
  return out
}
