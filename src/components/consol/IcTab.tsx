'use client'

import { useState } from 'react'
import { useApi, fmt, Panel, StatusChip, Loading, Stat } from './ui'
import { LINE_MAP } from '@/lib/consol/lines'
import type { TabProps } from './ConsolidationClient'

export function IcTab({ period, overview: d }: TabProps) {
  const ic = useApi(`/api/consol/ic?period=${period}`)
  const [kind, setKind] = useState<'combined' | 'nontrade' | 'trade'>('combined')
  const r = d.result.ic
  const pairs = r.pairs.filter((p: any) => p.kind === kind)
  const counts = pairs.reduce((s: any, p: any) => ({ ...s, [p.status]: (s[p.status] ?? 0) + 1 }), {})
  const elimLines = (rec: Record<string, number>) => Object.entries(rec).filter(([, v]) => Math.abs(v) > 0.005)

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Pairs matched" value={(counts.matched ?? 0) + (counts.approved ?? 0)} sub={`${counts.approved ?? 0} on the approved list`} tone="good" />
        <Stat label="FX differences" value={counts.fx_difference ?? 0} sub="Within max(RM 500, 2%)" tone={counts.fx_difference ? 'warn' : 'good'} />
        <Stat label="Exceptions" value={counts.exception ?? 0} sub="Need a booking in the entity books" tone={counts.exception ? 'bad' : 'good'} />
        <Stat label="To exchange reserve" value={fmt(r.residualToReserve, 2)} sub="Rate difference on eliminated balances" />
      </div>

      <Panel kicker="SOP §3 · Intercompany reconciliation" title="Pair positions in MYR at closing rate"
        actions={<div className="flex gap-1">{(['combined', 'nontrade', 'trade'] as const).map((k) => <button key={k} onClick={() => setKind(k)} className={kind === k ? 'hx-btn !py-1' : 'hx-btn-ghost !py-1'}>{k === 'nontrade' ? 'Non-trade' : k[0].toUpperCase() + k.slice(1)}</button>)}</div>} pad={false}>
        <div className="overflow-auto">
          <table className="hx-table">
            <thead><tr><th>Entity A</th><th>Entity B</th><th>A&apos;s position</th><th>B&apos;s position</th><th>Difference</th><th>Approved</th><th style={{ textAlign: 'center' }}>Status</th></tr></thead>
            <tbody>
              {pairs.map((p: any) => (
                <tr key={`${p.a}-${p.b}`}>
                  <td className="font-semibold text-white">{p.a}</td>
                  <td className="font-semibold text-white">{p.b}</td>
                  <td className="hx-mono">{fmt(p.aNetMyr, 2)}</td>
                  <td className="hx-mono">{fmt(p.bNetMyr, 2)}</td>
                  <td className={`hx-mono ${p.status === 'exception' ? 'text-rose-300' : p.status === 'fx_difference' ? 'text-amber-300' : ''}`}>{fmt(p.differenceMyr, 2)}</td>
                  <td className="hx-mono text-gray-500">{fmt(p.approvedMyr, 2)}</td>
                  <td style={{ textAlign: 'center' }}><StatusChip status={p.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="px-5 py-3 text-[11px] text-gray-500 border-t border-white/5">Positive = the entity is owed. A matched pair nets to nil: A&apos;s position + B&apos;s position = 0.</div>
      </Panel>

      <div className="grid xl:grid-cols-2 gap-5">
        <Panel kicker="Auto-elimination" title="Balance sheet eliminations (MYR, debit +)">
          <table className="hx-table"><tbody>
            {elimLines(r.bsElimination).map(([k, v]) => <tr key={k}><td>{LINE_MAP[k]?.label ?? k}</td><td className="hx-mono">{fmt(v as number, 2)}</td></tr>)}
          </tbody></table>
        </Panel>
        <Panel kicker="Auto-elimination" title="Intragroup P&L eliminations (MYR, debit +)">
          <table className="hx-table"><tbody>
            {elimLines(r.plElimination).length === 0 && <tr><td className="text-gray-500">None for this period — the workbook journal or Zoho invoices supply them.</td></tr>}
            {elimLines(r.plElimination).map(([k, v]) => <tr key={k}><td>{LINE_MAP[k]?.label ?? k}</td><td className="hx-mono">{fmt(v as number, 2)}</td></tr>)}
          </tbody></table>
        </Panel>
      </div>

      <Panel kicker="Source data" title="Trade balances (functional currency)" pad={false}>
        {!ic.data ? <Loading /> : (
          <div className="overflow-auto max-h-[420px]">
            <table className="hx-table">
              <thead><tr><th>Entity</th><th>Counterparty</th><th style={{ textAlign: 'left' }}>Side</th><th>Amount (local)</th><th style={{ textAlign: 'left' }}>Source</th></tr></thead>
              <tbody>
                {ic.data.trade.map((t: any, i: number) => (
                  <tr key={i}><td className="font-semibold text-white">{t.entity}</td><td>{t.counterparty}</td><td style={{ textAlign: 'left' }}>{t.side}</td><td className="hx-mono">{fmt(t.amountLocal, 2)}</td><td style={{ textAlign: 'left' }} className="text-gray-500">{t.source}</td></tr>
                ))}
                {ic.data.trade.length === 0 && <tr><td colSpan={5} className="text-gray-500 text-center">No trade balances loaded for {period}. Pull IC AR/AP from Zoho or upload a CSV.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  )
}
