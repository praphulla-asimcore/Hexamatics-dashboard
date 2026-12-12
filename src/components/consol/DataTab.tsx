'use client'

import { useState } from 'react'
import { api, fmt, Panel, Chip } from './ui'
import type { TabProps } from './ConsolidationClient'

const KINDS = [
  { id: 'tb', label: 'Trial balance (functional currency)', cols: 'account_code, account_name, closing — or debit, credit', entity: true },
  { id: 'tb-myr', label: 'Translated balances (dormant entities, MYR)', cols: 'line, amount_myr', entity: true },
  { id: 'ic-trade', label: 'Intercompany AR / AP balances', cols: 'entity, counterparty, side, amount_local', entity: false },
  { id: 'ic-pl', label: 'Intercompany sales (P&L)', cols: 'seller, buyer, amount_seller_local [, amount_buyer_local, expense_line]', entity: false },
]

export function DataTab({ period, overview: d, reload, notify, isAdmin, locked }: TabProps) {
  const zohoEntities = d.entities.filter((e: any) => e.source === 'zoho')
  const [what, setWhat] = useState<string[]>(['tb', 'icTrade'])
  const [replaceImported, setReplaceImported] = useState(false)
  const [running, setRunning] = useState<string | null>(null)
  const [log, setLog] = useState<Record<string, any>>({})

  const pull = async (code: string) => {
    setRunning(code)
    setLog((l) => ({ ...l, [code]: { pending: true } }))
    try {
      const res = await api('/api/consol/pull', { method: 'POST', json: { period, entity: code, what, replaceImported } })
      setLog((l) => ({ ...l, [code]: res }))
      return true
    } catch (e: any) {
      setLog((l) => ({ ...l, [code]: { error: e.message } }))
      return false
    } finally { setRunning(null) }
  }
  const pullAll = async () => {
    let ok = 0
    for (const e of zohoEntities) if (await pull(e.code)) ok++
    notify(ok === zohoEntities.length ? 'good' : 'bad', `Pulled ${ok} of ${zohoEntities.length} entities from Zoho`)
    await reload()
  }

  // Month × entity load matrix for the year
  const year = period.slice(0, 4)
  const months = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`)
  const loaded: Record<string, any> = {}
  for (const l of d.loads.lines) loaded[`${l.entity}|${l.period}`] = l
  const zohoLoad: Record<string, any> = {}
  for (const l of d.loads.loads) zohoLoad[`${l.entity}|${l.period}`] = l
  const closed = new Map(d.closures.map((c: any) => [c.entity, c]))
  const disabled = !isAdmin || locked

  return (
    <div className="space-y-5">
      <Panel kicker="Step 1 · Zoho Books" title="Pull trial balances and intercompany data"
        actions={<button className="hx-btn" disabled={disabled || !!running || !what.length} onClick={pullAll}>{running ? `Pulling ${running}…` : 'Pull all Zoho entities'}</button>}>
        <div className="flex flex-wrap items-center gap-4 text-xs text-gray-300 mb-4">
          {[['tb', 'Trial balance'], ['icTrade', 'IC AR/AP (ageing)'], ['icPl', 'IC sales (invoices)']].map(([k, l]) => (
            <label key={k} className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" className="accent-fuchsia-500" checked={what.includes(k)} onChange={(e) => setWhat((w) => e.target.checked ? [...w, k] : w.filter((x) => x !== k))} /> {l}
            </label>
          ))}
          <label className="flex items-center gap-2 cursor-pointer" title="Replace the intragroup P&L elimination imported from the workbook with Zoho invoices">
            <input type="checkbox" className="accent-fuchsia-500" checked={replaceImported} onChange={(e) => setReplaceImported(e.target.checked)} /> Replace imported IC P&L
          </label>
          <span className="text-gray-500">Balances are pulled inception-to-date at month end; the month&apos;s movement is the change from the prior month. Pull again until the entity is closed.</span>
        </div>
        <div className="overflow-auto">
          <table className="hx-table">
            <thead><tr><th>Entity</th><th>Zoho org</th><th>Last pull</th><th>Accounts</th><th>Zoho profit YTD</th><th style={{ textAlign: 'left' }}>Result</th><th></th></tr></thead>
            <tbody>
              {zohoEntities.map((e: any) => {
                const z = zohoLoad[`${e.code}|${period}`]; const r = log[e.code]
                return (
                  <tr key={e.code}>
                    <td><span className="font-semibold text-white">{e.code}</span> <span className="hx-mono text-[10.5px] text-violet-300">{e.currency}</span></td>
                    <td className="hx-mono text-gray-500">{e.zohoOrgId}</td>
                    <td className="text-gray-400">{z?.loaded_at ? new Date(z.loaded_at).toLocaleString() : '—'}</td>
                    <td className="hx-mono">{z?.row_count ?? '—'}</td>
                    <td className="hx-mono">{z?.zoho_profit_ytd != null ? fmt(Number(z.zoho_profit_ytd), 2) : '—'}</td>
                    <td style={{ textAlign: 'left', whiteSpace: 'normal' }} className="text-[11px] max-w-[380px]">
                      {r?.pending && <span className="text-violet-300 animate-pulse">pulling…</span>}
                      {r?.error && <span className="text-rose-300">{r.error}</span>}
                      {r?.tb && <div className="text-emerald-300">TB {r.tb.rows} accounts{r.tb.accountsChangedSinceLastLoad != null ? ` · ${r.tb.accountsChangedSinceLastLoad} changed since last pull` : ''}</div>}
                      {r?.tb?.warnings?.map((w: string, i: number) => <div key={i} className="text-amber-300">{w}</div>)}
                      {r?.icTrade?.error && <div className="text-rose-300">IC AR/AP: {r.icTrade.error}</div>}
                      {r?.icTrade && !r.icTrade.error && <div className={r.icTrade.unrecognised ? 'text-amber-300' : 'text-gray-300'}>{r.icTrade.unrecognised ? `Ageing report not recognised — layout: ${r.icTrade.layout ?? ''}` : `IC AR/AP ${r.icTrade.rows} balances${r.icTrade.layout ? ` (not read: ${r.icTrade.layout})` : ''}`}</div>}
                      {r?.icPl?.error && <div className="text-rose-300">IC sales: {r.icPl.error}</div>}
                      {r?.icPl && !r.icPl.error && <div className="text-gray-300">{r.icPl.skipped ? r.icPl.reason : `IC sales ${r.icPl.rows} lines`}</div>}
                    </td>
                    <td className="space-x-1.5">
                      <button className="hx-btn-ghost !py-1" disabled={disabled || !!running} onClick={async () => { await pull(e.code); reload() }}>Pull</button>
                      <a className="hx-btn-ghost !py-1" target="_blank" rel="noreferrer" href={`/api/consol/probe?entity=${e.code}&period=${period}&kind=tb`} title="Show the raw Zoho response and how it was read">Probe</a>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Panel>

      <div className="grid xl:grid-cols-2 gap-5">
        <UploadPanel period={period} entities={d.entities} notify={notify} reload={reload} disabled={disabled} />
        <Panel kicker="Step 2 · SOP §2" title="Entity closure confirmations">
          <div className="space-y-2">
            {d.entities.filter((e: any) => d.result.columns.includes(e.code)).map((e: any) => {
              const c: any = closed.get(e.code)
              return (
                <div key={e.code} className="flex items-center gap-3 text-xs rounded-lg px-3 py-2 bg-white/[0.02] border border-white/5">
                  <span className={`hx-dot ${c ? 'hx-dot-pass' : 'hx-dot-na'}`} />
                  <span className="w-16 font-semibold text-white">{e.code}</span>
                  <span className="text-gray-400 flex-1 truncate">{c ? `Closed by ${c.confirmed_by ?? c.closed_by ?? ''} ${c.confirmed_at ? new Date(c.confirmed_at).toLocaleDateString() : ''}` : 'Books not confirmed closed'}</span>
                  <button className="hx-btn-ghost !py-1" disabled={disabled} onClick={async () => {
                    try { await api('/api/consol/workflow', { method: 'POST', json: { period, action: c ? 'reopen-entity' : 'close-entity', entity: e.code } }); reload() }
                    catch (err: any) { notify('bad', err.message) }
                  }}>{c ? 'Reopen' : 'Confirm closed'}</button>
                </div>
              )
            })}
          </div>
        </Panel>
      </div>

      <Panel kicker="Coverage" title={`Trial balances loaded — ${year}`} pad={false}>
        <div className="overflow-auto">
          <table className="hx-table">
            <thead><tr><th>Entity</th><th>Dec {Number(year) - 1}</th>{months.map((m) => <th key={m} style={{ textAlign: 'center' }}>{new Date(Number(year), Number(m.slice(5)) - 1).toLocaleString('en', { month: 'short' })}</th>)}</tr></thead>
            <tbody>
              {d.entities.map((e: any) => (
                <tr key={e.code}>
                  <td className="font-semibold text-white">{e.code}</td>
                  {[`${Number(year) - 1}-12`, ...months].map((m) => {
                    const l = loaded[`${e.code}|${m}`]
                    return (
                      <td key={m} style={{ textAlign: 'center' }}>
                        {l ? <Chip tone={l.source === 'zoho' ? 'pass' : l.source === 'workbook' ? 'info' : 'warn'}>{l.source}</Chip>
                          : m <= period ? <span className="text-gray-600">·</span> : ''}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  )
}

function UploadPanel({ period, entities, notify, reload, disabled }: { period: string; entities: any[]; notify: any; reload: any; disabled: boolean }) {
  const [kind, setKind] = useState('tb')
  const [entity, setEntity] = useState(entities.find((e) => e.source === 'upload')?.code ?? entities[0].code)
  const [csv, setCsv] = useState('')
  const [busy, setBusy] = useState(false)
  const k = KINDS.find((x) => x.id === kind)!
  const submit = async () => {
    setBusy(true)
    try {
      const r: any = await api('/api/consol/upload', { method: 'POST', json: { period, kind, entity: k.entity ? entity : undefined, csv } })
      notify(r.warning ? 'bad' : 'good', r.warning ?? `Loaded ${r.rows} rows`)
      setCsv(''); reload()
    } catch (e: any) { notify('bad', e.message) } finally { setBusy(false) }
  }
  return (
    <Panel kicker="Alternative source" title="Upload CSV">
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <select value={kind} onChange={(e) => setKind(e.target.value)} className="hx-input">{KINDS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select>
          {k.entity && <select value={entity} onChange={(e) => setEntity(e.target.value)} className="hx-input">{entities.map((e) => <option key={e.code} value={e.code}>{e.code}</option>)}</select>}
          <label className="hx-btn-ghost cursor-pointer">
            Choose file
            <input type="file" accept=".csv,text/csv" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setCsv(await f.text()) }} />
          </label>
        </div>
        <div className="text-[11px] text-gray-500">Columns: <span className="hx-mono text-violet-300">{k.cols}</span>. Amounts debit-positive. Replaces what is loaded for {period}.</div>
        <textarea value={csv} onChange={(e) => setCsv(e.target.value)} rows={6} className="hx-input w-full hx-mono text-[11px]" placeholder="Paste CSV here or choose a file" />
        <button className="hx-btn" disabled={disabled || busy || !csv.trim()} onClick={submit}>{busy ? 'Uploading…' : 'Upload'}</button>
      </div>
    </Panel>
  )
}
