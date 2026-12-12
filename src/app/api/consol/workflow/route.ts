import { NextResponse } from 'next/server'
import { requireActor, isResponse, fail, bad } from '@/lib/consol/api'
import * as db from '@/lib/consol/db'
import { validPeriod, periodOverview } from '@/lib/consol/service'
import { CONSOL_ENTITY_MAP, CONSOL_ENTITIES, entityInScope } from '@/lib/consol/entities'
import { CHECKLIST } from '@/lib/consol/controls'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const sameSignerAllowed = () => process.env.CONSOL_ALLOW_SAME_SIGNER === '1'

/**
 * Body: { period, action, ... }
 *   close-entity { entity, note }   reopen-entity { entity }
 *   checklist { itemNo, status: 'open'|'done'|'na', note }
 *   prepare { note }  review { note }  approve { note }  reopen { note }
 */
export async function POST(req: Request) {
  const actor = await requireActor(true)
  if (isResponse(actor)) return actor
  const b = await req.json().catch(() => ({}))
  const period = validPeriod(b.period)
  if (!period) return bad('period must be YYYY-MM')
  try {
    await db.ensureConsolSchema()
    const state = await db.getPeriodState(period)
    const now = new Date().toISOString()
    switch (b.action) {
      case 'close-entity':
      case 'reopen-entity': {
        if (!CONSOL_ENTITY_MAP[b.entity]) return bad('Unknown entity')
        await db.assertPeriodOpen(period)
        await db.setClosure(b.entity, period, actor.email, b.note ?? null, b.action === 'close-entity')
        break
      }
      case 'checklist': {
        if (!CHECKLIST.some((c) => c.no === Number(b.itemNo))) return bad('Unknown checklist item')
        if (!['open', 'done', 'na'].includes(b.status)) return bad('status must be open, done or na')
        await db.assertPeriodOpen(period)
        await db.setChecklistItem(period, Number(b.itemNo), b.status, actor.email, b.note ?? null)
        break
      }
      case 'prepare': {
        if (state.status !== 'open') return bad(`The period is already ${state.status}`)
        const ov = await periodOverview(period)
        if (!ov.masterPass && !String(b.note ?? '').trim()) {
          return bad(`${ov.failing} control(s) fail — fix them, or record why the pack is issued anyway in the note`)
        }
        await db.setPeriodState({ ...state, status: 'prepared', prepared_by: actor.email, prepared_at: now, notes: b.note ?? state.notes })
        await db.saveSnapshot(period, 'prepared', actor.email, { result: ov.result, controls: ov.controls })
        break
      }
      case 'review': {
        if (state.status !== 'prepared') return bad('The pack must be prepared before it is reviewed')
        if (!sameSignerAllowed() && state.prepared_by === actor.email) return bad('The reviewer must be a different person from the preparer')
        await db.setPeriodState({ ...state, status: 'reviewed', reviewed_by: actor.email, reviewed_at: now, notes: b.note ?? state.notes })
        break
      }
      case 'approve': {
        if (state.status !== 'reviewed') return bad('The pack must be reviewed before it is approved')
        if (!sameSignerAllowed() && (state.prepared_by === actor.email || state.reviewed_by === actor.email)) {
          return bad('The approver must be different from the preparer and the reviewer')
        }
        const ov = await periodOverview(period)
        await db.setPeriodState({ ...state, status: 'approved', approved_by: actor.email, approved_at: now, notes: b.note ?? state.notes })
        await db.saveSnapshot(period, 'approved', actor.email, { result: ov.result, controls: ov.controls, checklist: ov.checklist })
        break
      }
      case 'reopen': {
        if (state.status === 'open') return bad('The period is already open')
        if (!String(b.note ?? '').trim()) return bad('Record why the period is reopened')
        await db.setPeriodState({ period, status: 'open', notes: `Reopened by ${actor.email}: ${b.note}` })
        break
      }
      default:
        return bad('Unknown action')
    }
    await db.audit(actor.email, `workflow:${b.action}`, period, b)
    const closures = await db.getClosures(period)
    const pending = CONSOL_ENTITIES.filter((e) => entityInScope(e, period) && !closures.some((c: any) => c.entity === e.code)).map((e) => e.code)
    return NextResponse.json({ ok: true, state: await db.getPeriodState(period), closuresPending: pending })
  } catch (e) { return fail(e) }
}
