import { NextResponse } from 'next/server'
import { requireActor, isResponse, fail, bad } from '@/lib/consol/api'
import { CONSOL_ENTITY_MAP, resolveCounterparty } from '@/lib/consol/entities'
import { validPeriod } from '@/lib/consol/service'
import * as db from '@/lib/consol/db'
import { parseCsv, toNum } from '@/lib/consol/csv'
import { accountKey, LINE_MAP } from '@/lib/consol/lines'
import { previousPeriod } from '@/lib/consol/period'
import type { TbLine, IcTradeBalance, IcPlLine } from '@/lib/consol/types'

export const dynamic = 'force-dynamic'

/**
 * CSV uploads. Body: { period, entity?, kind, csv }
 *  kind=tb         columns: account_code, account_name, closing   (debit-positive, functional currency)
 *                  or debit, credit instead of closing
 *  kind=tb-myr     columns: line, amount_myr   (dormant entities, already translated; debit-positive)
 *  kind=ic-trade   columns: entity, counterparty, side (receivable|payable), amount_local [, currency, amount_txn]
 *  kind=ic-pl      columns: seller, buyer, amount_seller_local [, amount_buyer_local, revenue_line, expense_line, reference]
 */
export async function POST(req: Request) {
  const actor = await requireActor(true)
  if (isResponse(actor)) return actor
  const body = await req.json().catch(() => ({}))
  const period = validPeriod(body.period)
  if (!period) return bad('period must be YYYY-MM')
  const rows = parseCsv(String(body.csv ?? ''))
  if (!rows.length) return bad('The CSV has no data rows')
  try {
    await db.ensureConsolSchema()
    await db.assertPeriodOpen(period)
    const kind = body.kind
    if (kind === 'tb' || kind === 'tb-myr') {
      const entity = CONSOL_ENTITY_MAP[body.entity ?? '']
      if (!entity) return bad('Choose the entity')
      let lines: TbLine[]
      if (kind === 'tb-myr') {
        const badLines = rows.filter((r) => !LINE_MAP[(r.line ?? '').toUpperCase()])
        if (badLines.length) return bad(`Unknown line codes: ${badLines.map((r) => r.line).join(', ')}`)
        lines = rows.map((r) => {
          const line = r.line.toUpperCase(); const amt = toNum(r.amount_myr ?? r.amount)
          return { entity: entity.code, period, accountKey: line, accountName: line, net: amt, closing: amt, preTranslated: true }
        })
      } else {
        const prev = await db.getTbClosing(entity.code, previousPeriod(period))
        lines = rows.map((r) => {
          const name = r.account_name ?? r.account ?? ''
          const closing = r.closing !== undefined && r.closing !== '' ? toNum(r.closing) : toNum(r.debit) - toNum(r.credit)
          const key = accountKey(r.account_code ?? r.code, name)
          return { entity: entity.code, period, accountKey: key, accountName: name, accountCode: (r.account_code ?? r.code) || null,
            closing, net: r.net !== undefined && r.net !== '' ? toNum(r.net) : closing - (prev?.get(key) ?? 0) }
        })
      }
      const diff = lines.reduce((s, l) => s + l.closing, 0)
      await db.replaceEntityPeriodTb(entity.code, period, lines, kind === 'tb' ? 'upload' : 'upload-myr', actor.email)
      await db.audit(actor.email, 'upload-tb', period, { entity: entity.code, rows: lines.length, diff })
      return NextResponse.json({ rows: lines.length, difference: diff, warning: kind === 'tb' && Math.abs(diff) > 1 ? 'The uploaded trial balance does not balance' : null })
    }
    if (kind === 'ic-trade') {
      const out: IcTradeBalance[] = []
      for (const r of rows) {
        const e = CONSOL_ENTITY_MAP[r.entity]?.code ?? resolveCounterparty(r.entity)
        const cp = CONSOL_ENTITY_MAP[r.counterparty]?.code ?? resolveCounterparty(r.counterparty)
        if (!e || !cp) return bad(`Unknown entity in row: ${r.entity} / ${r.counterparty}`)
        out.push({ period, entity: e, counterparty: cp, side: r.side?.toLowerCase().startsWith('p') ? 'payable' : 'receivable',
          amountLocal: Math.abs(toNum(r.amount_local)), currency: r.currency || undefined, amountTxn: r.amount_txn ? toNum(r.amount_txn) : undefined })
      }
      const ents = Array.from(new Set(out.map((x) => x.entity)))
      for (const e of ents) await db.replaceIcTrade(period, e, out.filter((x) => x.entity === e), 'upload')
      await db.audit(actor.email, 'upload-ic-trade', period, { rows: out.length })
      return NextResponse.json({ rows: out.length })
    }
    if (kind === 'ic-pl') {
      const out: IcPlLine[] = []
      for (const r of rows) {
        const s = CONSOL_ENTITY_MAP[r.seller]?.code ?? resolveCounterparty(r.seller)
        const b = CONSOL_ENTITY_MAP[r.buyer]?.code ?? resolveCounterparty(r.buyer)
        if (!s || !b) return bad(`Unknown entity in row: ${r.seller} / ${r.buyer}`)
        out.push({ period, seller: s, buyer: b, revenueLine: (r.revenue_line || 'REVENUE').toUpperCase(), expenseLine: (r.expense_line || 'COGS').toUpperCase(),
          amountSellerLocal: toNum(r.amount_seller_local), amountBuyerLocal: r.amount_buyer_local ? toNum(r.amount_buyer_local) : null, reference: r.reference })
      }
      const sellers = Array.from(new Set(out.map((x) => x.seller)))
      for (const s of sellers) await db.replaceIcPl(period, s, out.filter((x) => x.seller === s), 'upload')
      await db.audit(actor.email, 'upload-ic-pl', period, { rows: out.length })
      return NextResponse.json({ rows: out.length })
    }
    return bad('kind must be tb, tb-myr, ic-trade or ic-pl')
  } catch (e) { return fail(e) }
}
