import { requireActor, isResponse, fail, bad } from '@/lib/consol/api'
import { periodOverview, validPeriod } from '@/lib/consol/service'
import { buildWorkbook } from '@/lib/consol/export'
import * as db from '@/lib/consol/db'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function GET(req: Request) {
  const actor = await requireActor()
  if (isResponse(actor)) return actor
  const period = validPeriod(new URL(req.url).searchParams.get('period'))
  if (!period) return bad('period must be YYYY-MM')
  try {
    const ov = await periodOverview(period)
    const journals = await db.getJournals(period.slice(0, 4))
    const buf = await buildWorkbook({ result: ov.result, controls: ov.controls, checklist: ov.checklist, journals, state: ov.state as any })
    const [y, m] = period.split('-')
    const name = `Hexa_Group_Consolidation_${new Date(Number(y), Number(m) - 1).toLocaleString('en', { month: 'short' })}_${y}.xlsx`
    return new Response(new Uint8Array(buf), {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${name}"`,
      },
    })
  } catch (e) { return fail(e) }
}
