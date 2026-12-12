import { NextResponse } from 'next/server'
import { requireActor, isResponse, fail, bad } from '@/lib/consol/api'
import { CONSOL_ENTITY_MAP } from '@/lib/consol/entities'
import { validPeriod } from '@/lib/consol/service'
import * as db from '@/lib/consol/db'
import { pullEntityMonth } from '@/lib/consol/zoho-tb'
import { pullIcTrade, pullIcSales } from '@/lib/consol/zoho-ic'
import { previousPeriod } from '@/lib/consol/period'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

/** Pulls one entity's data for one month from Zoho. Body: { period, entity, what: ['tb','icTrade','icPl'] } */
export async function POST(req: Request) {
  const actor = await requireActor(true)
  if (isResponse(actor)) return actor
  const body = await req.json().catch(() => ({}))
  const period = validPeriod(body.period)
  const entity = CONSOL_ENTITY_MAP[body.entity ?? '']
  const what: string[] = Array.isArray(body.what) && body.what.length ? body.what : ['tb']
  if (!period) return bad('period must be YYYY-MM')
  if (!entity?.zohoOrgId) return bad(`${body.entity} is not a Zoho entity — upload its trial balance instead`)
  try {
    await db.ensureConsolSchema()
    await db.assertPeriodOpen(period)
    const out: Record<string, unknown> = { entity: entity.code, period }
    if (what.includes('tb')) {
      const prev = await db.getTbClosing(entity.code, previousPeriod(period))
      const { lines, zohoProfitYtd, warnings } = await pullEntityMonth(entity.code, entity.zohoOrgId, period, prev)
      const existing = await db.getTbClosing(entity.code, period)
      let changed = 0
      if (existing) for (const l of lines) if (Math.abs((existing.get(l.accountKey) ?? 0) - l.closing) > 0.005) changed++
      await db.replaceEntityPeriodTb(entity.code, period, lines, 'zoho', actor.email, { zohoProfitYtd })
      out.tb = { rows: lines.length, closingSum: lines.reduce((s, l) => s + l.closing, 0), zohoProfitYtd, warnings, accountsChangedSinceLastLoad: existing ? changed : null }
    }
    // A failure in the IC pulls must not hide a trial balance that loaded fine.
    if (what.includes('icTrade')) {
      try {
        const { rows, unrecognised, layout } = await pullIcTrade(entity.code, entity.zohoOrgId, period)
        if (!unrecognised) await db.replaceIcTrade(period, entity.code, rows, 'zoho-aging')
        out.icTrade = { rows: rows.length, unrecognised, layout }
      } catch (e: any) { out.icTrade = { error: e.message } }
    }
    if (what.includes('icPl')) {
      const journals = await db.getJournals(period.slice(0, 4))
      const imported = journals.some((j) => j.kind === 'ELIM' && j.period === period && j.source === 'workbook' && j.id.startsWith('wb-icpl-'))
      if (imported && !body.replaceImported) {
        out.icPl = { skipped: true, reason: `${period} already has the intragroup P&L elimination imported from the workbook. Pull again with "replace imported" to use Zoho invoices instead.` }
      } else {
        try {
          const rows = await pullIcSales(entity.code, entity.zohoOrgId, period)
          // Only drop the workbook journal once the Zoho invoices are in hand.
          if (imported) await db.deleteJournal(`wb-icpl-${period}`)
          await db.replaceIcPl(period, entity.code, rows, 'zoho-invoices')
          out.icPl = { rows: rows.length, total: rows.reduce((s, r) => s + r.amountSellerLocal, 0) }
        } catch (e: any) { out.icPl = { error: e.message } }
      }
    }
    await db.audit(actor.email, 'pull', period, out)
    return NextResponse.json(out)
  } catch (e) { return fail(e) }
}
