'use client'

import { useMemo, useState } from 'react'
import { api, useApi, fmt, Panel, Loading, ErrorBox, Chip, Empty } from './ui'
import { LineSelect } from './LineSelect'
import { LINE_MAP, IC_LINES } from '@/lib/consol/lines'
import type { TabProps } from './ConsolidationClient'

type Draft = { line: string; counterparty: string }

export function MappingTab({ period, overview: d, reload, notify, isAdmin }: TabProps) {
  const year = period.slice(0, 4)
  const m = useApi(`/api/consol/mapping?year=${year}`)
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const [busy, setBusy] = useState(false)
  const [q, setQ] = useState('')
  const [ent, setEnt] = useState('')
  const [editing, setEditing] = useState<Record<string, Draft>>({})
  const codes = d.entities.map((e: any) => e.code)

  const unmapped: any[] = m.data?.unmapped ?? []
  const key = (u: any) => `${u.entity}|${u.account_key}`
  const draftOf = (u: any): Draft => drafts[key(u)] ?? { line: u.suggestion?.line ?? '', counterparty: u.suggestion?.counterparty ?? '' }

  const save = async (rows: { entity: string; accountKey: string; accountName: string; accountCode: string | null; line: string; counterparty: string | null }[]) => {
    if (!rows.length) return
    setBusy(true)
    try {
      await api('/api/consol/mapping', { method: 'POST', json: { mappings: rows } })
      notify('good', `Saved ${rows.length} mapping${rows.length > 1 ? 's' : ''}`)
      setDrafts({}); setEditing({}); await m.reload(); reload()
    } catch (e: any) { notify('bad', e.message) } finally { setBusy(false) }
  }

  const saveUnmapped = () => save(unmapped.map((u) => ({ u, dr: draftOf(u) })).filter(({ dr }) => dr.line).map(({ u, dr }) => ({
    entity: u.entity, accountKey: u.account_key, accountName: u.account_name, accountCode: u.account_code, line: dr.line, counterparty: IC_LINES.has(dr.line) ? dr.counterparty || null : null,
  })))

  const mappings: any[] = m.data?.mappings ?? []
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase()
    return mappings.filter((x) => (!ent || x.entity === ent) && (!s || `${x.accountName} ${x.accountCode ?? ''} ${LINE_MAP[x.line]?.label ?? x.line}`.toLowerCase().includes(s)))
      .sort((a, b) => a.entity.localeCompare(b.entity) || a.accountName.localeCompare(b.accountName))
  }, [mappings, q, ent])

  if (m.error) return <ErrorBox>{m.error}</ErrorBox>
  if (!m.data) return <Loading />

  return (
    <div className="space-y-5">
      <Panel kicker={`${unmapped.length} accounts`} title="Unmapped accounts — the consolidation cannot complete until these are mapped"
        actions={<button className="hx-btn" disabled={!isAdmin || busy || !unmapped.length} onClick={saveUnmapped}>Save mappings</button>} pad={false}>
        {unmapped.length === 0 ? <Empty>✓ Every account in {year} is mapped to a statement line.</Empty> : (
          <div className="overflow-auto max-h-[520px]">
            <table className="hx-table">
              <thead><tr><th>Entity</th><th style={{ textAlign: 'left' }}>Account</th><th>Zoho type</th><th>Balance (abs)</th><th style={{ textAlign: 'left' }}>Statement line</th><th style={{ textAlign: 'left' }}>Counterparty</th></tr></thead>
              <tbody>
                {unmapped.map((u) => {
                  const dr = draftOf(u)
                  const set = (p: Partial<Draft>) => setDrafts((x) => ({ ...x, [key(u)]: { ...dr, ...p } }))
                  return (
                    <tr key={key(u)}>
                      <td className="font-semibold text-white">{u.entity}</td>
                      <td style={{ textAlign: 'left' }}><div className="text-gray-200">{u.account_name}</div><div className="hx-mono text-[10.5px] text-gray-500">{u.account_code}</div></td>
                      <td className="text-gray-400">{u.zoho_account_type ?? '—'}</td>
                      <td className="hx-mono">{fmt(Number(u.weight), 2)}</td>
                      <td style={{ textAlign: 'left' }}>
                        <LineSelect value={dr.line} onChange={(v) => set({ line: v })} className="!py-1 w-64" />
                        {u.suggestion?.line && !drafts[key(u)] && <span className="ml-2"><Chip tone="info">suggested</Chip></span>}
                      </td>
                      <td style={{ textAlign: 'left' }}>
                        {IC_LINES.has(dr.line) && (
                          <select value={dr.counterparty} onChange={(e) => set({ counterparty: e.target.value })} className="hx-input !py-1">
                            <option value="">— entity —</option>
                            {codes.filter((c: string) => c !== u.entity).map((c: string) => <option key={c} value={c}>{c}</option>)}
                          </select>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel kicker={`${mappings.length} accounts`} title="Chart of accounts mapping"
        actions={
          <div className="flex gap-2">
            <select value={ent} onChange={(e) => setEnt(e.target.value)} className="hx-input !py-1"><option value="">All entities</option>{codes.map((c: string) => <option key={c}>{c}</option>)}</select>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search account or line" className="hx-input !py-1 w-56" />
            {Object.keys(editing).length > 0 && <button className="hx-btn" disabled={busy} onClick={() => save(Object.entries(editing).map(([k, dr]) => {
              const x = mappings.find((mm) => `${mm.entity}|${mm.accountKey}` === k)
              return { entity: x.entity, accountKey: x.accountKey, accountName: x.accountName, accountCode: x.accountCode, line: dr.line, counterparty: IC_LINES.has(dr.line) ? dr.counterparty || null : null }
            }))}>Save {Object.keys(editing).length} change(s)</button>}
          </div>
        } pad={false}>
        <div className="overflow-auto max-h-[600px]">
          <table className="hx-table">
            <thead><tr><th>Entity</th><th style={{ textAlign: 'left' }}>Account</th><th style={{ textAlign: 'left' }}>Workbook schedule</th><th style={{ textAlign: 'left' }}>Statement line</th><th style={{ textAlign: 'left' }}>Counterparty</th></tr></thead>
            <tbody>
              {filtered.slice(0, 400).map((x) => {
                const k = `${x.entity}|${x.accountKey}`
                const e = editing[k]
                return (
                  <tr key={k}>
                    <td className="font-semibold text-white">{x.entity}</td>
                    <td style={{ textAlign: 'left' }}><div className="text-gray-200">{x.accountName}</div><div className="hx-mono text-[10.5px] text-gray-500">{x.accountCode}</div></td>
                    <td style={{ textAlign: 'left' }} className="text-gray-500 text-[11px]">{x.schedule ?? ''}</td>
                    <td style={{ textAlign: 'left' }}>
                      {e || !isAdmin ? (e ? <LineSelect value={e.line} allowEmpty={false} onChange={(v) => setEditing((s) => ({ ...s, [k]: { ...e, line: v } }))} className="!py-1 w-64" /> : <span className="text-gray-300">{LINE_MAP[x.line]?.label ?? x.line}</span>)
                        : <button className="text-left text-gray-300 hover:text-fuchsia-300" onClick={() => setEditing((s) => ({ ...s, [k]: { line: x.line, counterparty: x.counterparty ?? '' } }))}>{LINE_MAP[x.line]?.label ?? x.line} <span className="text-gray-600">✎</span></button>}
                    </td>
                    <td style={{ textAlign: 'left' }}>
                      {e && IC_LINES.has(e.line)
                        ? <select value={e.counterparty} onChange={(ev) => setEditing((s) => ({ ...s, [k]: { ...e, counterparty: ev.target.value } }))} className="hx-input !py-1"><option value="">—</option>{codes.filter((c: string) => c !== x.entity).map((c: string) => <option key={c}>{c}</option>)}</select>
                        : <span className="text-violet-300">{x.counterparty ?? ''}</span>}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {filtered.length > 400 && <div className="text-center text-xs text-gray-500 py-3">Showing 400 of {filtered.length} — narrow the search to see more.</div>}
        </div>
      </Panel>
    </div>
  )
}
