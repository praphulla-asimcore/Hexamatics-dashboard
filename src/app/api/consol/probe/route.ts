import { NextResponse } from 'next/server'
import { requireActor, isResponse, fail, bad } from '@/lib/consol/api'
import { CONSOL_ENTITY_MAP } from '@/lib/consol/entities'
import { validPeriod } from '@/lib/consol/service'
import { fetchRawTrialBalance, parseTrialBalance, earliestFrom } from '@/lib/consol/zoho-tb'
import { fetchRawAging, parseAging } from '@/lib/consol/zoho-ic'
import { periodEnd, periodStart } from '@/lib/consol/period'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

/**
 * Shows exactly what Zoho returns for one entity and period, and what the
 * parser makes of it. kind = tb (inception-to-date), tb-month, aging-ar, aging-ap.
 */
export async function GET(req: Request) {
  const actor = await requireActor(true)
  if (isResponse(actor)) return actor
  const sp = new URL(req.url).searchParams
  const period = validPeriod(sp.get('period'))
  const entity = CONSOL_ENTITY_MAP[sp.get('entity') ?? '']
  const kind = sp.get('kind') ?? 'tb'
  if (!period) return bad('period must be YYYY-MM')
  if (!entity?.zohoOrgId) return bad('entity must be one of the Zoho entities')
  try {
    let raw: any, parsed: any
    if (kind === 'tb' || kind === 'tb-month') {
      raw = await fetchRawTrialBalance(entity.zohoOrgId, kind === 'tb' ? earliestFrom(period) : periodStart(period), periodEnd(period))
      const rows = parseTrialBalance(raw)
      const debit = rows.reduce((s, r) => s + r.debit, 0), credit = rows.reduce((s, r) => s + r.credit, 0)
      parsed = { count: rows.length, debit, credit, difference: debit - credit, rows }
    } else {
      raw = await fetchRawAging(entity.zohoOrgId, kind === 'aging-ap' ? 'ap' : 'ar', periodEnd(period))
      parsed = parseAging(raw)
    }
    const rawText = JSON.stringify(raw)
    return NextResponse.json({
      entity: entity.code, period, kind,
      rawKeys: raw && typeof raw === 'object' ? Object.keys(raw) : [],
      rawSample: rawText.length > 60000 ? rawText.slice(0, 60000) + '…(truncated)' : raw,
      parsed,
    })
  } catch (e) { return fail(e) }
}
