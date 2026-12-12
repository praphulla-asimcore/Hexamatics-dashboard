import { NextResponse } from 'next/server'
import { getSession } from '../session'
import { LockedError } from './db'

export interface Actor { email: string; name: string | null; role: string }

/** Session check for consolidation routes. Writes require the admin role. */
export async function requireActor(write = false): Promise<Actor | NextResponse> {
  const s = await getSession()
  if (!s?.user?.email) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const actor = { email: s.user.email, name: s.user.name ?? null, role: s.user.role ?? 'user' }
  if (write && actor.role !== 'admin') {
    return NextResponse.json({ error: 'Only finance administrators can change consolidation data' }, { status: 403 })
  }
  return actor
}

export function isResponse(x: unknown): x is NextResponse {
  return x instanceof NextResponse
}

export function fail(err: unknown) {
  const e = err as Error
  if (e instanceof LockedError) return NextResponse.json({ error: e.message }, { status: 409 })
  console.error('[consol]', e)
  return NextResponse.json({ error: e?.message ?? 'Unexpected error' }, { status: 500 })
}

export function bad(msg: string) {
  return NextResponse.json({ error: msg }, { status: 400 })
}
