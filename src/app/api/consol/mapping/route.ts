import { NextResponse } from 'next/server'
import { requireActor, isResponse, fail, bad } from '@/lib/consol/api'
import * as db from '@/lib/consol/db'
import { LINE_MAP, suggestLine } from '@/lib/consol/lines'
import { CONSOL_ENTITY_MAP } from '@/lib/consol/entities'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const actor = await requireActor()
  if (isResponse(actor)) return actor
  const year = (new URL(req.url).searchParams.get('year') ?? '').slice(0, 4)
  if (!/^\d{4}$/.test(year)) return bad('year required')
  try {
    await db.ensureConsolSchema()
    const [unmapped, mappings] = await Promise.all([db.getUnmapped(year), db.getMappings()])
    return NextResponse.json({
      unmapped: unmapped.map((u: any) => ({ ...u, suggestion: suggestLine(u.account_name, u.zoho_account_type) })),
      mappings,
    })
  } catch (e) { return fail(e) }
}

/** Body: { mappings: [{ entity, accountKey, accountName, accountCode, line, counterparty }] } */
export async function POST(req: Request) {
  const actor = await requireActor(true)
  if (isResponse(actor)) return actor
  const body = await req.json().catch(() => ({}))
  const maps = Array.isArray(body.mappings) ? body.mappings : []
  for (const m of maps) {
    if (!CONSOL_ENTITY_MAP[m.entity]) return bad(`Unknown entity ${m.entity}`)
    if (!LINE_MAP[m.line] || m.line === 'PROFIT' || m.line === 'FX_RESERVE') return bad(`Line ${m.line} cannot be mapped to`)
    if (m.counterparty && !CONSOL_ENTITY_MAP[m.counterparty]) return bad(`Unknown counterparty ${m.counterparty}`)
    if (!m.accountKey || !m.accountName) return bad('accountKey and accountName are required')
  }
  try {
    await db.ensureConsolSchema()
    await db.upsertMappings(maps.map((m: any) => ({ ...m, source: 'manual' })), actor.email)
    await db.audit(actor.email, 'mapping', null, { count: maps.length, mappings: maps })
    return NextResponse.json({ saved: maps.length })
  } catch (e) { return fail(e) }
}
