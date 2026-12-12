'use client'

import { useMemo, useState } from 'react'
import { api, useApi, fmt, Panel, Loading, Chip } from './ui'
import { LineSelect } from './LineSelect'
import { LINE_MAP } from '@/lib/consol/lines'
import type { TabProps } from './ConsolidationClient'

const KIND_INFO: Record<string, string> = {
  PAJE: 'Prior-year adjustments carried into the opening position',
  CAJE: 'Current-year consolidation adjustments (cumulative to date)',
  ELIM: 'Eliminations posted to the elimination column',
  RECLASS: "Reclassifications inside one entity's column",
}

type L = { line: string; debit: string; credit: string }

export function JournalsTab({ period, overview: d, reload, notify, isAdmin, locked }: TabProps) {
  const j = useApi(`/api/consol/journals?period=${period}`)
  const [filter, setFilter] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const [kind, setKind] = useState('CAJE')
  const [entity, setEntity] = useState('HSSB')
  const [desc, setDesc] = useState('')
  const [lines, setLines] = useState<L[]>([{ line: '', debit: '', credit: '' }, { line: '', debit: '', credit: '' }])
  const [busy, setBusy] = useState(false)
  const canWrite = isAdmin && !locked

  const journals = useMemo(() => ((j.data?.journals ?? []) as any[])
    .filter((x) => x.period <= period && (!filter || x.kind === filter))
    .sort((a, b) => a.kind.localeCompare(b.kind) || a.period.localeCompare(b.period)), [j.data, period, filter])
  const dr = lines.reduce((s, l) => s + (Number(l.debit) || 0), 0)
  const cr = lines.reduce((s, l) => s + (Number(l.credit) || 0), 0)
  const balanced = Math.abs(dr - cr) < 0.005 && dr > 0

  const submit = async () => {
    setBusy(true)
    try {
      await api('/api/consol/journals', { method: 'POST', json: { kind, period, entity: kind === 'RECLASS' ? entity : undefined, description: desc, lines: lines.filter((l) => l.line) } })
      notify('good', 'Journal posted'); setDesc(''); setLines([{ line: '', debit: '', credit: '' }, { line: '', debit: '', credit: '' }])
      j.reload(); reload()
    } catch (e: any) { notify('bad', e.message) } finally { setBusy(false) }
  }
  const remove = async (id: string) => {
    if (!confirm('Delete this journal?')) return
    try { await api(`/api/consol/journals?id=${encodeURIComponent(id)}&period=${period}`, { method: 'DELETE' }); notify('good', 'Journal deleted'); j.reload(); reload() }
    catch (e: any) { notify('bad', e.message) }
  }

  return (
    <div className="grid xl:grid-cols-[1fr_440px] gap-5 items-start">
      <Panel kicker={`${journals.length} journals`} title="Consolidation journals"
        actions={<div className="flex gap-1">{['', 'PAJE', 'CAJE', 'ELIM', 'RECLASS'].map((k) => <button key={k} onClick={() => setFilter(k)} className={filter === k ? 'hx-btn !py-1' : 'hx-btn-ghost !py-1'}>{k || 'All'}</button>)}</div>} pad={false}>
        {!j.data ? <Loading /> : (
          <div className="divide-y divide-white/5">
            {journals.map((x) => {
              const total = x.lines.reduce((s: number, l: any) => s + Math.max(0, l.amount), 0)
              const isOpen = open === x.id
              return (
                <div key={x.id}>
                  <button className="w-full flex items-center gap-3 px-5 py-3 text-left hover:bg-white/[0.03]" onClick={() => setOpen(isOpen ? null : x.id)}>
                    <Chip tone={x.kind === 'ELIM' ? 'info' : x.kind === 'RECLASS' ? 'warn' : 'pass'}>{x.kind}</Chip>
                    <span className="hx-mono text-[11px] text-gray-500 w-16">{x.period}</span>
                    {x.entity && <span className="text-xs text-violet-300">{x.entity}</span>}
                    <span className="text-sm text-gray-200 flex-1 truncate">{x.description}</span>
                    <span className="text-[10.5px] text-gray-500">{x.source}</span>
                    <span className="hx-mono text-sm text-white w-32 text-right">{fmt(total, 2)}</span>
                    <span className="text-gray-500">{isOpen ? '▾' : '▸'}</span>
                  </button>
                  {isOpen && (
                    <div className="px-5 pb-4">
                      <table className="hx-table">
                        <thead><tr><th>Line</th><th>Debit</th><th>Credit</th></tr></thead>
                        <tbody>{x.lines.map((l: any, i: number) => (
                          <tr key={i}><td>{LINE_MAP[l.line]?.label ?? l.line}</td><td className="hx-mono">{l.amount > 0 ? fmt(l.amount, 2) : ''}</td><td className="hx-mono">{l.amount < 0 ? fmt(-l.amount, 2) : ''}</td></tr>
                        ))}</tbody>
                      </table>
                      {canWrite && x.period === period && <button className="hx-btn-ghost !py-1 mt-3 !text-rose-300" onClick={() => remove(x.id)}>Delete journal</button>}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </Panel>

      <Panel kicker="New journal" title={`Post to ${period}`} className="xl:sticky xl:top-[140px]">
        {!canWrite ? <div className="text-sm text-gray-500">{locked ? 'The period is approved and locked.' : 'Posting journals needs the finance admin role.'}</div> : (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <select value={kind} onChange={(e) => setKind(e.target.value)} className="hx-input">{Object.keys(KIND_INFO).map((k) => <option key={k}>{k}</option>)}</select>
              {kind === 'RECLASS' && <select value={entity} onChange={(e) => setEntity(e.target.value)} className="hx-input">{d.entities.map((e: any) => <option key={e.code}>{e.code}</option>)}</select>}
            </div>
            <div className="text-[11px] text-gray-500">{KIND_INFO[kind]}</div>
            <input value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Description — what and why" className="hx-input w-full" />
            <div className="space-y-1.5">
              {lines.map((l, i) => (
                <div key={i} className="grid grid-cols-[1fr_88px_88px_20px] gap-1.5 items-center">
                  <LineSelect value={l.line} onChange={(v) => setLines((s) => s.map((x, k) => k === i ? { ...x, line: v } : x))} className="!py-1 !text-xs" />
                  <input value={l.debit} onChange={(e) => setLines((s) => s.map((x, k) => k === i ? { ...x, debit: e.target.value, credit: '' } : x))} placeholder="Debit" className="hx-input !py-1 hx-mono text-right !text-xs" />
                  <input value={l.credit} onChange={(e) => setLines((s) => s.map((x, k) => k === i ? { ...x, credit: e.target.value, debit: '' } : x))} placeholder="Credit" className="hx-input !py-1 hx-mono text-right !text-xs" />
                  <button className="text-gray-500 hover:text-rose-300" onClick={() => setLines((s) => s.filter((_, k) => k !== i))}>×</button>
                </div>
              ))}
            </div>
            <button className="hx-btn-ghost !py-1" onClick={() => setLines((s) => [...s, { line: '', debit: '', credit: '' }])}>+ line</button>
            <div className="flex items-center justify-between text-xs hx-mono border-t border-white/5 pt-2">
              <span className="text-gray-400">Dr {fmt(dr, 2)} · Cr {fmt(cr, 2)}</span>
              <span className={balanced ? 'text-emerald-300' : 'text-rose-300'}>{balanced ? 'balanced' : `out by ${fmt(dr - cr, 2)}`}</span>
            </div>
            <button className="hx-btn w-full justify-center" disabled={busy || !balanced || !desc.trim()} onClick={submit}>Post journal</button>
            <div className="text-[11px] text-gray-500">Amounts in MYR. Journals are cumulative for the year: a CAJE posted in {period} also applies to later months.</div>
          </div>
        )}
      </Panel>
    </div>
  )
}
