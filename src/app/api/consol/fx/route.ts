import { NextResponse } from 'next/server'
import { requireActor, isResponse, fail, bad } from '@/lib/consol/api'
import * as db from '@/lib/consol/db'
import { validPeriod } from '@/lib/consol/service'
import { fetchBnmMonth } from '@/lib/consol/fx'
import { CONSOL_ENTITIES } from '@/lib/consol/entities'
import { previousPeriod } from '@/lib/consol/period'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const currencies = () => Array.from(new Set(CONSOL_ENTITIES.map((e) => e.currency).filter((c) => c !== 'MYR')))

export async function GET(req: Request) {
  const actor = await requireActor()
  if (isResponse(actor)) return actor
  const period = validPeriod(new URL(req.url).searchParams.get('period'))
  if (!period) return bad('period must be YYYY-MM')
  try {
    await db.ensureConsolSchema()
    const fx = await db.getFx()
    const prev = previousPeriod(period)
    const rows = currencies().map((c) => ({
      currency: c,
      entities: CONSOL_ENTITIES.filter((e) => e.currency === c).map((e) => e.code),
      closing: fx[c]?.[period]?.closing ?? null,
      average: fx[c]?.[period]?.average ?? null,
      prevClosing: fx[c]?.[prev]?.closing ?? null,
    }))
    const meta = await db.getFxRows(period)
    return NextResponse.json({ period, rows, meta })
  } catch (e) { return fail(e) }
}

/**
 * Body: { action: 'bnm', period, overwrite? }  — fetch every currency from BNM
 *    or { currency, period, closing, average }   — manual entry / override
 */
export async function POST(req: Request) {
  const actor = await requireActor(true)
  if (isResponse(actor)) return actor
  const body = await req.json().catch(() => ({}))
  const period = validPeriod(body.period)
  if (!period) return bad('period must be YYYY-MM')
  try {
    await db.ensureConsolSchema()
    await db.assertPeriodOpen(period)
    if (body.action === 'bnm') {
      const results: any[] = []
      for (const c of currencies()) {
        try {
          const r = await fetchBnmMonth(c, period)
          await db.setFx(c, period, r.closing, r.average, 'bnm', actor.email, !!body.overwrite)
          results.push({ ...r, currency: c, ok: true })
        } catch (e: any) {
          results.push({ currency: c, ok: false, error: e.message })
        }
      }
      await db.audit(actor.email, 'fx-bnm', period, results)
      return NextResponse.json({ results })
    }
    const c = String(body.currency ?? '').toUpperCase()
    if (!currencies().includes(c)) return bad('Unknown currency')
    const closing = body.closing === '' || body.closing == null ? null : Number(body.closing)
    const average = body.average === '' || body.average == null ? null : Number(body.average)
    if ((closing != null && !(closing > 0)) || (average != null && !(average > 0))) return bad('Rates must be positive numbers (MYR per 1 unit)')
    await db.setFx(c, period, closing, average, 'manual', actor.email, true)
    await db.audit(actor.email, 'fx-manual', period, { currency: c, closing, average })
    return NextResponse.json({ saved: true })
  } catch (e) { return fail(e) }
}
