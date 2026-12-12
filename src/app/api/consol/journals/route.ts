import { NextResponse } from 'next/server'
import { randomUUID } from 'crypto'
import { requireActor, isResponse, fail, bad } from '@/lib/consol/api'
import * as db from '@/lib/consol/db'
import { validPeriod } from '@/lib/consol/service'
import { LINE_MAP } from '@/lib/consol/lines'
import { CONSOL_ENTITY_MAP } from '@/lib/consol/entities'
import type { Journal } from '@/lib/consol/types'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const actor = await requireActor()
  if (isResponse(actor)) return actor
  const period = validPeriod(new URL(req.url).searchParams.get('period'))
  if (!period) return bad('period must be YYYY-MM')
  try { await db.ensureConsolSchema(); return NextResponse.json({ journals: await db.getJournals(period.slice(0, 4)) }) }
  catch (e) { return fail(e) }
}

/** Body: { kind, period, entity?, description, lines: [{ line, debit?, credit? } | { line, amount }] } */
export async function POST(req: Request) {
  const actor = await requireActor(true)
  if (isResponse(actor)) return actor
  const b = await req.json().catch(() => ({}))
  const period = validPeriod(b.period)
  if (!period) return bad('period must be YYYY-MM')
  if (!['PAJE', 'CAJE', 'ELIM', 'RECLASS'].includes(b.kind)) return bad('kind must be PAJE, CAJE, ELIM or RECLASS')
  if (b.kind === 'RECLASS' && !CONSOL_ENTITY_MAP[b.entity]) return bad('A RECLASS journal needs the entity whose column it reclassifies')
  if (!String(b.description ?? '').trim()) return bad('Description is required')
  const lines = (Array.isArray(b.lines) ? b.lines : []).map((l: any) => ({
    line: String(l.line), amount: l.amount != null ? Number(l.amount) : Number(l.debit || 0) - Number(l.credit || 0),
  })).filter((l: any) => l.amount)
  if (lines.length < 2) return bad('A journal needs at least two lines')
  for (const l of lines) if (!LINE_MAP[l.line] || l.line === 'PROFIT') return bad(`Unknown line ${l.line}`)
  const balance = lines.reduce((s: number, l: any) => s + l.amount, 0)
  if (Math.abs(balance) > 0.005) return bad(`Debits and credits differ by ${balance.toFixed(2)}`)
  const j: Journal = { id: randomUUID(), kind: b.kind, period, entity: b.kind === 'RECLASS' ? b.entity : null, description: String(b.description).trim(), lines, source: 'manual' }
  try {
    await db.ensureConsolSchema()
    await db.assertPeriodOpen(period)
    await db.insertJournal(j, actor.email)
    await db.audit(actor.email, 'journal-add', period, j)
    return NextResponse.json({ journal: j })
  } catch (e) { return fail(e) }
}

export async function DELETE(req: Request) {
  const actor = await requireActor(true)
  if (isResponse(actor)) return actor
  const sp = new URL(req.url).searchParams
  const id = sp.get('id'); const period = validPeriod(sp.get('period'))
  if (!id || !period) return bad('id and period required')
  try {
    await db.ensureConsolSchema()
    await db.assertPeriodOpen(period)
    await db.deleteJournal(id)
    await db.audit(actor.email, 'journal-delete', period, { id })
    return NextResponse.json({ deleted: id })
  } catch (e) { return fail(e) }
}
