'use client'

import { useState } from 'react'
import { api, useApi, fmt, rate, Panel, Loading, ErrorBox, Chip } from './ui'
import type { TabProps } from './ConsolidationClient'

export function FxTab({ period, overview: d, reload, notify, isAdmin, locked }: TabProps) {
  const fx = useApi(`/api/consol/fx?period=${period}`)
  const eq = useApi(`/api/consol/equity?year=${period.slice(0, 4)}`)
  const [edit, setEdit] = useState<Record<string, { closing: string; average: string }>>({})
  const [busy, setBusy] = useState(false)
  const [overwrite, setOverwrite] = useState(false)
  const canWrite = isAdmin && !locked

  const fetchBnm = async () => {
    setBusy(true)
    try {
      const r: any = await api('/api/consol/fx', { method: 'POST', json: { action: 'bnm', period, overwrite } })
      const bad = r.results.filter((x: any) => !x.ok)
      notify(bad.length ? 'bad' : 'good', bad.length ? `BNM: ${bad.map((x: any) => `${x.currency} — ${x.error}`).join('; ')}` : `BNM rates loaded for ${r.results.length} currencies`)
      fx.reload(); reload()
    } catch (e: any) { notify('bad', e.message) } finally { setBusy(false) }
  }
  const saveRate = async (c: string) => {
    const v = edit[c]
    try {
      await api('/api/consol/fx', { method: 'POST', json: { period, currency: c, closing: v.closing, average: v.average } })
      notify('good', `${c} rates saved`); setEdit((s) => { const n = { ...s }; delete n[c]; return n }); fx.reload(); reload()
    } catch (e: any) { notify('bad', e.message) }
  }

  const meta: Record<string, any> = Object.fromEntries((fx.data?.meta ?? []).map((m: any) => [m.currency, m]))
  const foreign = d.entities.filter((e: any) => e.currency !== 'MYR')

  return (
    <div className="space-y-5">
      <Panel kicker="IAS 21 · BNM middle rate, MYR per unit" title={`Exchange rates — ${period}`}
        actions={canWrite && (
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-1.5 text-[11px] text-gray-400"><input type="checkbox" className="accent-fuchsia-500" checked={overwrite} onChange={(e) => setOverwrite(e.target.checked)} />overwrite manual</label>
            <button className="hx-btn" disabled={busy} onClick={fetchBnm}>{busy ? 'Fetching…' : 'Fetch from BNM'}</button>
          </div>
        )} pad={false}>
        {fx.error ? <div className="p-4"><ErrorBox>{fx.error}</ErrorBox></div> : !fx.data ? <Loading /> : (
          <div className="overflow-auto">
            <table className="hx-table">
              <thead><tr><th>Currency</th><th style={{ textAlign: 'left' }}>Entities</th><th>Prior closing</th><th>Closing</th><th>Movement</th><th>Monthly average</th><th style={{ textAlign: 'left' }}>Source</th><th></th></tr></thead>
              <tbody>
                {fx.data.rows.map((r: any) => {
                  const e = edit[r.currency]
                  const mv = r.closing && r.prevClosing ? (r.closing / r.prevClosing - 1) * 100 : null
                  return (
                    <tr key={r.currency}>
                      <td className="hx-mono font-semibold text-white">{r.currency}</td>
                      <td style={{ textAlign: 'left' }} className="text-gray-400">{r.entities.join(', ')}</td>
                      <td className="hx-mono text-gray-500">{rate(r.prevClosing)}</td>
                      <td className="hx-mono">{e ? <input className="hx-input !py-0.5 w-32 text-right" value={e.closing} onChange={(ev) => setEdit((s) => ({ ...s, [r.currency]: { ...e, closing: ev.target.value } }))} /> : <span className={r.closing == null ? 'text-rose-300' : ''}>{rate(r.closing)}</span>}</td>
                      <td className={`hx-mono ${mv == null ? '' : mv >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>{mv == null ? '—' : `${mv >= 0 ? '▲' : '▼'} ${Math.abs(mv).toFixed(2)}%`}</td>
                      <td className="hx-mono">{e ? <input className="hx-input !py-0.5 w-32 text-right" value={e.average} onChange={(ev) => setEdit((s) => ({ ...s, [r.currency]: { ...e, average: ev.target.value } }))} /> : <span className={r.average == null ? 'text-rose-300' : ''}>{rate(r.average)}</span>}</td>
                      <td style={{ textAlign: 'left' }}>{meta[r.currency] ? <Chip tone={meta[r.currency].source === 'bnm' ? 'pass' : meta[r.currency].source === 'workbook' ? 'info' : 'warn'}>{meta[r.currency].source}</Chip> : <Chip tone="fail">missing</Chip>}</td>
                      <td>{canWrite && (e
                        ? <><button className="hx-btn !py-1" onClick={() => saveRate(r.currency)}>Save</button> <button className="hx-btn-ghost !py-1" onClick={() => setEdit((s) => { const n = { ...s }; delete n[r.currency]; return n })}>×</button></>
                        : <button className="hx-btn-ghost !py-1" onClick={() => setEdit((s) => ({ ...s, [r.currency]: { closing: r.closing ?? '', average: r.average ?? '' } }))}>Override</button>)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel kicker="Translation reserve proof" title="Exchange reserve by entity (MYR)" pad={false}>
        <div className="overflow-auto">
          <table className="hx-table">
            <thead><tr><th>Entity</th><th>Ccy</th><th>Closing rate</th><th>Profit (local)</th><th>Profit @ average</th><th>Profit @ closing</th><th>On profit</th><th>On share capital</th><th>On opening reserves</th><th>Unexplained</th><th>Exchange reserve</th></tr></thead>
            <tbody>
              {d.result.translation.map((t: any) => (
                <tr key={t.entity}>
                  <td className="font-semibold text-white">{t.entity}</td>
                  <td className="hx-mono text-violet-300">{t.currency}</td>
                  <td className="hx-mono">{rate(t.closingRate)}</td>
                  <td className="hx-mono">{fmt(t.profitLocal)}</td>
                  <td className="hx-mono">{fmt(t.profitAtAverage, 2)}</td>
                  <td className="hx-mono">{fmt(t.profitAtClosing, 2)}</td>
                  <td className="hx-mono">{fmt(t.proof.onProfit, 2)}</td>
                  <td className="hx-mono">{fmt(t.proof.onShareCapital, 2)}</td>
                  <td className="hx-mono">{fmt(t.proof.onOpeningReserves, 2)}</td>
                  <td className={`hx-mono ${Math.abs(t.unexplained) > 1 ? 'text-rose-300' : 'text-gray-500'}`}>{fmt(t.unexplained, 2)}</td>
                  <td className="hx-mono font-semibold text-white">{fmt(t.exchangeReserve, 2)}</td>
                </tr>
              ))}
              <tr className="hx-sub"><td>Total</td><td></td><td></td><td></td>
                {['profitAtAverage', 'profitAtClosing'].map((k) => <td key={k} className="hx-mono">{fmt(d.result.translation.reduce((s: number, t: any) => s + t[k], 0), 2)}</td>)}
                {['onProfit', 'onShareCapital', 'onOpeningReserves'].map((k) => <td key={k} className="hx-mono">{fmt(d.result.translation.reduce((s: number, t: any) => s + t.proof[k], 0), 2)}</td>)}
                <td className="hx-mono">{fmt(d.result.translation.reduce((s: number, t: any) => s + t.unexplained, 0), 2)}</td>
                <td className="hx-mono">{fmt(d.result.translation.reduce((s: number, t: any) => s + t.exchangeReserve, 0), 2)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel kicker="Historical rates" title={`Equity carried at historical MYR — ${period.slice(0, 4)}`}>
        {!eq.data ? <Loading /> : (
          <EquityEditor year={Number(period.slice(0, 4))} entities={foreign} seeds={eq.data.seeds} canWrite={isAdmin} notify={notify} onSaved={() => { eq.reload(); reload() }} />
        )}
        <p className="mt-3 text-[11px] text-gray-500">Share capital and retained earnings brought forward stay at the MYR amounts in the audited group accounts. Update them once a year after the year-end close.</p>
      </Panel>
    </div>
  )
}

function EquityEditor({ year, entities, seeds, canWrite, notify, onSaved }: any) {
  const [vals, setVals] = useState<Record<string, { sc: string; re: string }>>({})
  return (
    <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
      {entities.map((e: any) => {
        const s = seeds[e.code] ?? { shareCapitalMyr: 0, openingRetainedEarningsMyr: 0 }
        const v = vals[e.code] ?? { sc: String(s.shareCapitalMyr), re: String(s.openingRetainedEarningsMyr) }
        const dirty = !!vals[e.code]
        return (
          <div key={e.code} className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3 space-y-2">
            <div className="flex items-center gap-2"><span className="font-semibold text-white">{e.code}</span><span className="hx-mono text-[10.5px] text-violet-300">{e.currency}</span></div>
            <label className="block"><span className="hx-label !text-[8.5px]">Share capital (MYR)</span>
              <input disabled={!canWrite} className="hx-input w-full hx-mono text-right mt-0.5" value={v.sc} onChange={(ev) => setVals((x) => ({ ...x, [e.code]: { ...v, sc: ev.target.value } }))} /></label>
            <label className="block"><span className="hx-label !text-[8.5px]">Opening retained earnings (MYR)</span>
              <input disabled={!canWrite} className="hx-input w-full hx-mono text-right mt-0.5" value={v.re} onChange={(ev) => setVals((x) => ({ ...x, [e.code]: { ...v, re: ev.target.value } }))} /></label>
            {dirty && <button className="hx-btn !py-1 w-full justify-center" onClick={async () => {
              try { await api('/api/consol/equity', { method: 'POST', json: { year, entity: e.code, shareCapitalMyr: v.sc, openingRetainedEarningsMyr: v.re } }); notify('good', `${e.code} equity saved`); setVals((x) => { const n = { ...x }; delete n[e.code]; return n }); onSaved() }
              catch (err: any) { notify('bad', err.message) }
            }}>Save</button>}
          </div>
        )
      })}
    </div>
  )
}
