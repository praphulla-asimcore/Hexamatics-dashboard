import { NextResponse } from 'next/server'
import { requireActor, isResponse, fail, bad } from '@/lib/consol/api'
import { periodOverview, validPeriod } from '@/lib/consol/service'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function GET(req: Request) {
  const actor = await requireActor()
  if (isResponse(actor)) return actor
  const period = validPeriod(new URL(req.url).searchParams.get('period'))
  if (!period) return bad('period must be YYYY-MM')
  try {
    const data = await periodOverview(period)
    return NextResponse.json({ ...data, actor })
  } catch (e) { return fail(e) }
}
