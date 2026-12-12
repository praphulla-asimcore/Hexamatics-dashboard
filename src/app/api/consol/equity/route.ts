import { NextResponse } from 'next/server'
import { requireActor, isResponse, fail, bad } from '@/lib/consol/api'
import * as db from '@/lib/consol/db'
import { CONSOL_ENTITY_MAP } from '@/lib/consol/entities'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const actor = await requireActor()
  if (isResponse(actor)) return actor
  const year = Number(new URL(req.url).searchParams.get('year'))
  if (!year) return bad('year required')
  try { await db.ensureConsolSchema(); return NextResponse.json({ year, seeds: await db.getEquitySeeds(year) }) }
  catch (e) { return fail(e) }
}

/** Body: { year, entity, shareCapitalMyr, openingRetainedEarningsMyr } */
export async function POST(req: Request) {
  const actor = await requireActor(true)
  if (isResponse(actor)) return actor
  const b = await req.json().catch(() => ({}))
  if (!CONSOL_ENTITY_MAP[b.entity] || !Number(b.year)) return bad('entity and year required')
  const sc = Number(b.shareCapitalMyr), re = Number(b.openingRetainedEarningsMyr)
  if (!isFinite(sc) || !isFinite(re)) return bad('Amounts must be numbers')
  try {
    await db.ensureConsolSchema()
    await db.setEquitySeed(b.entity, Number(b.year), sc, re, actor.email)
    await db.audit(actor.email, 'equity-seed', null, b)
    return NextResponse.json({ saved: true })
  } catch (e) { return fail(e) }
}
