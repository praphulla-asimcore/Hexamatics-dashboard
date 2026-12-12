import { NextResponse } from 'next/server'
import { requireActor, isResponse, fail, bad } from '@/lib/consol/api'
import * as db from '@/lib/consol/db'
import { validPeriod } from '@/lib/consol/service'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const actor = await requireActor()
  if (isResponse(actor)) return actor
  const period = validPeriod(new URL(req.url).searchParams.get('period'))
  if (!period) return bad('period must be YYYY-MM')
  try {
    await db.ensureConsolSchema()
    const [trade, pl] = await Promise.all([db.getIcTrade(period), db.getIcPl(period)])
    return NextResponse.json({ trade, pl: pl.filter((x) => x.period === period) })
  } catch (e) { return fail(e) }
}
