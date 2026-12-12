'use client'

import { useState } from 'react'
import { api, fmt, fmtM, Panel, Stat, StatusChip, Chip } from './ui'
import type { TabProps } from './ConsolidationClient'

export function OverviewTab({ period, overview: d, reload, notify, isAdmin, go }: TabProps & { go: (t: string) => void }) {
  const r = d.result
  const row = (rows: any[], line: string) => rows.find((x: any) => x.line === line)
  const revenue = row(r.pl, 'REVENUE')?.consolidated ?? 0
  const profit = r.totals.profitPl
  const assets = row(r.bs, 'SUB_Total Assets')?.consolidated ?? 0
  const errors = r.issues.filter((i: any) => i.severity === 'error')
  const warnings = r.issues.filter((i: any) => i.severity === 'warning')
  const closedSet = new Set(d.closures.map((c: any) => c.entity))
  const loadsByEntity: Record<string, string[]> = {}
  for (const l of d.loads.lines) (loadsByEntity[l.entity] ??= []).push(l.period)

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Stat label="Group revenue YTD" value={`RM ${fmtM(revenue)}`} sub={fmt(revenue, 2)} />
        <Stat label="Profit for the period" value={`RM ${fmtM(profit)}`} sub={`BS profit ${fmt(r.totals.profitBs, 2)}`} tone={Math.abs(profit - r.totals.profitBs) > 1 ? 'bad' : 'good'} />
        <Stat label="Total assets" value={`RM ${fmtM(assets)}`} sub={`${r.columns.length} entities in scope`} />
        <Stat label="Balance sheet difference" value={fmt(r.totals.bsDifference, 2)} sub="Tolerance RM 1.00" tone={Math.abs(r.totals.bsDifference) > 1 ? 'bad' : 'good'} />
        <Stat label="Controls" value={`${d.controls.filter((c: any) => c.status === 'PASS').length}/${d.controls.length}`} sub={d.masterPass ? 'All controls pass' : `${d.failing} failing`} tone={d.masterPass ? 'good' : 'bad'} />
      </div>

      <div className="grid xl:grid-cols-[1.4fr_1fr] gap-5">
        <Panel kicker="00 Controls" title="Control panel" pad={false}>
          <div className="max-h-[560px] overflow-auto">
            <table className="hx-table">
              <thead><tr><th>Ref</th><th style={{ textAlign: 'left' }}>Control</th><th>Result</th><th>Tol.</th><th style={{ textAlign: 'center' }}>Status</th></tr></thead>
              <tbody>
                {d.controls.map((c: any) => (
                  <tr key={c.ref} title={c.detail ?? ''}>
                    <td className="hx-mono text-violet-300">{c.ref}</td>
                    <td style={{ textAlign: 'left', whiteSpace: 'normal' }} className="max-w-[420px]">
                      <div className="text-gray-200">{c.control}</div>
                      {c.detail && <div className="text-[11px] text-gray-500 mt-0.5">{c.detail}</div>}
                    </td>
                    <td className="hx-mono">{fmt(c.result, 2)}</td>
                    <td className="hx-mono text-gray-500">{fmt(c.tolerance, 2)}</td>
                    <td style={{ textAlign: 'center' }}><StatusChip status={c.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>

        <div className="space-y-5">
          <WorkflowPanel period={period} d={d} reload={reload} notify={notify} isAdmin={isAdmin} />
          <Panel kicker="Issues" title={`${errors.length} errors · ${warnings.length} warnings`}>
            <div className="space-y-2 max-h-[300px] overflow-auto pr-1">
              {r.issues.length === 0 && <div className="text-sm text-gray-500">No issues.</div>}
              {[...errors, ...warnings].map((i: any, k: number) => (
                <div key={k} className="flex gap-2.5 text-xs">
                  <span className={`hx-dot mt-1 ${i.severity === 'error' ? 'hx-dot-fail' : 'bg-amber-300'}`} />
                  <div><span className="hx-mono text-gray-500">{i.entity ? `${i.entity} · ` : ''}{i.code}</span><div className="text-gray-300">{i.message}</div></div>
                </div>
              ))}
            </div>
          </Panel>
        </div>
      </div>

      <Panel kicker="Entities" title="Entity status" actions={<button className="hx-btn-ghost" onClick={() => go('data')}>Load data →</button>}>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {d.entities.map((e: any) => {
            const chk = r.entityChecks.find((c: any) => c.entity === e.code)
            const inScope = r.columns.includes(e.code)
            const months = (loadsByEntity[e.code] ?? []).filter((p) => p <= period && p.slice(0, 4) === period.slice(0, 4))
            const ok = chk && chk.tbBalanced && !chk.monthsMissing.length && !chk.rateMissing.length
            return (
              <div key={e.code} className={`rounded-xl border px-4 py-3 bg-white/[0.02] ${!inScope ? 'opacity-50 border-white/5' : ok ? 'border-emerald-400/20' : 'border-rose-400/25'}`}>
                <div className="flex items-center gap-2">
                  <span className={`hx-dot ${!inScope ? 'hx-dot-na' : ok ? 'hx-dot-pass' : 'hx-dot-fail'}`} />
                  <span className="font-semibold text-white">{e.code}</span>
                  <span className="hx-mono text-[11px] text-violet-300">{e.currency}</span>
                  <div className="flex-1" />
                  {closedSet.has(e.code) ? <Chip tone="pass">closed</Chip> : inScope ? <Chip tone="warn">not closed</Chip> : <Chip tone="mute">{e.status}</Chip>}
                </div>
                <div className="text-[11px] text-gray-500 mt-1 truncate">{e.name}</div>
                {inScope && chk && (
                  <div className="mt-2.5 grid grid-cols-3 gap-2 text-[11px]">
                    <div><div className="hx-label !text-[8.5px]">Months</div><div className="hx-mono text-gray-200">{months.length}{chk.monthsMissing.length ? <span className="text-rose-300"> −{chk.monthsMissing.length}</span> : ''}</div></div>
                    <div><div className="hx-label !text-[8.5px]">TB diff</div><div className={`hx-mono ${chk.tbBalanced ? 'text-gray-200' : 'text-rose-300'}`}>{fmt(chk.tbDifferenceLocal, 2)}</div></div>
                    <div><div className="hx-label !text-[8.5px]">Profit (lcl)</div><div className="hx-mono text-gray-200">{fmtM(chk.localProfitYtd)}</div></div>
                  </div>
                )}
                <div className="mt-2 text-[10.5px] text-gray-500">{e.source === 'zoho' ? `Zoho org ${e.zohoOrgId}` : 'CSV upload'} · {Math.round(e.ownership * 100)}% owned</div>
              </div>
            )
          })}
        </div>
      </Panel>
    </div>
  )
}

function WorkflowPanel({ period, d, reload, notify, isAdmin }: { period: string; d: any; reload: () => any; notify: any; isAdmin: boolean }) {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const status = d.state?.status ?? 'open'
  const act = async (action: string) => {
    setBusy(true)
    try {
      await api('/api/consol/workflow', { method: 'POST', json: { period, action, note: note || undefined } })
      notify('good', `Pack ${action === 'reopen' ? 'reopened' : action + 'd'}`)
      setNote(''); await reload()
    } catch (e: any) { notify('bad', e.message) } finally { setBusy(false) }
  }
  const next = status === 'open' ? 'prepare' : status === 'prepared' ? 'review' : status === 'reviewed' ? 'approve' : null
  return (
    <Panel kicker="Sign-off" title="Preparer → Reviewer → Approver">
      <div className="space-y-3 text-xs">
        {[['Prepared', d.state?.prepared_by, d.state?.prepared_at], ['Reviewed', d.state?.reviewed_by, d.state?.reviewed_at], ['Approved', d.state?.approved_by, d.state?.approved_at]].map(([k, by, at]) => (
          <div key={k as string} className="flex items-center gap-2">
            <span className={`hx-dot ${by ? 'hx-dot-pass' : 'hx-dot-na'}`} />
            <span className="w-20 text-gray-400">{k}</span>
            <span className="text-gray-200 truncate">{by ?? '—'}</span>
            <span className="flex-1" />
            <span className="hx-mono text-gray-500">{at ? new Date(at as string).toLocaleString() : ''}</span>
          </div>
        ))}
        {d.state?.notes && <div className="text-gray-400 border-l-2 border-violet-400/40 pl-2">{d.state.notes}</div>}
        {isAdmin && (
          <>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} className="hx-input w-full"
              placeholder={!d.masterPass && next === 'prepare' ? 'Controls fail — record why the pack is issued anyway' : 'Note (optional; required to reopen)'} />
            <div className="flex flex-wrap gap-2">
              {next && <button disabled={busy} className="hx-btn" onClick={() => act(next)}>Mark {next}d</button>}
              {status !== 'open' && <button disabled={busy} className="hx-btn-ghost" onClick={() => act('reopen')}>Reopen period</button>}
            </div>
            <div className="text-[11px] text-gray-500">Each stage needs a different person. Approval locks the period and saves a snapshot.</div>
          </>
        )}
      </div>
    </Panel>
  )
}
