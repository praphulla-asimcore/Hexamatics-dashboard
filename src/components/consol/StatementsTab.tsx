'use client'

import { useState } from 'react'
import { fmt, Panel } from './ui'
import type { TabProps } from './ConsolidationClient'

export function StatementsTab({ overview: d }: TabProps) {
  const r = d.result
  const [stmt, setStmt] = useState<'bs' | 'pl'>('bs')
  const [view, setView] = useState<'bridge' | 'entity'>('bridge')
  const [hideZero, setHideZero] = useState(true)
  const rows = (stmt === 'bs' ? r.bs : r.pl).filter((x: any) => !hideZero || x.isSubtotal || Math.abs(x.consolidated) > 0.5 || Math.abs(x.entityTotal) > 0.5)
  const cols: string[] = view === 'entity' ? r.columns : []
  const nciTotal = r.nci.reduce((s: number, n: any) => s + n.nciShareMyr, 0)

  return (
    <div className="space-y-5">
      <Panel kicker={stmt === 'bs' ? `As at ${r.periodEnd}` : `Year to date · ${r.monthsIncluded.length} months`} title={stmt === 'bs' ? 'Consolidated Statement of Financial Position' : 'Consolidated Statement of Profit or Loss'}
        actions={
          <div className="flex flex-wrap gap-1.5 items-center">
            <button className={stmt === 'bs' ? 'hx-btn !py-1' : 'hx-btn-ghost !py-1'} onClick={() => setStmt('bs')}>Balance sheet</button>
            <button className={stmt === 'pl' ? 'hx-btn !py-1' : 'hx-btn-ghost !py-1'} onClick={() => setStmt('pl')}>Profit or loss</button>
            <span className="w-px h-5 bg-white/10 mx-1" />
            <button className={view === 'bridge' ? 'hx-btn !py-1' : 'hx-btn-ghost !py-1'} onClick={() => setView('bridge')}>Bridge</button>
            <button className={view === 'entity' ? 'hx-btn !py-1' : 'hx-btn-ghost !py-1'} onClick={() => setView('entity')}>By entity</button>
            <label className="flex items-center gap-1.5 text-[11px] text-gray-400 ml-2"><input type="checkbox" className="accent-fuchsia-500" checked={hideZero} onChange={(e) => setHideZero(e.target.checked)} />hide nil lines</label>
          </div>
        } pad={false}>
        <div className="overflow-auto max-h-[72vh]">
          <table className="hx-table">
            <thead><tr>
              <th className="hx-sticky-col !z-[3]">RM</th>
              {cols.map((c) => <th key={c}>{c}</th>)}
              <th>Combined</th><th>PAJE</th><th>CAJE</th><th>Elimination</th>
              <th className="!text-fuchsia-200">Consolidated</th>
            </tr></thead>
            <tbody>
              {rows.map((x: any) => (
                <tr key={x.line} className={x.isSubtotal ? 'hx-sub' : ''}>
                  <td className="hx-sticky-col">{x.label}</td>
                  {cols.map((c) => <td key={c} className="hx-mono">{fmt(x.byEntity[c])}</td>)}
                  <td className="hx-mono">{fmt(x.entityTotal)}</td>
                  <td className="hx-mono text-gray-400">{fmt(x.paje)}</td>
                  <td className="hx-mono text-gray-400">{fmt(x.caje)}</td>
                  <td className="hx-mono text-violet-300">{fmt(x.elimination)}</td>
                  <td className="hx-mono font-semibold text-white">{fmt(x.consolidated)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {stmt === 'bs' && (
          <div className="px-5 py-3 text-xs border-t border-white/5 flex gap-6 hx-mono">
            <span className="text-gray-400">Difference <span className={Math.abs(r.totals.bsDifference) > 1 ? 'text-rose-300' : 'text-emerald-300'}>{fmt(r.totals.bsDifference, 2)}</span></span>
          </div>
        )}
      </Panel>

      {stmt === 'pl' && (
        <Panel kicker="Attribution" title="Profit attributable to">
          <table className="hx-table max-w-xl"><tbody>
            <tr><td>Owners of the Company</td><td className="hx-mono">{fmt(r.totals.profitPl - nciTotal, 2)}</td></tr>
            {r.nci.map((n: any) => <tr key={n.entity}><td className="text-gray-400">Non-controlling interests — {n.entity} ({Math.round((1 - n.ownership) * 100)}%)</td><td className="hx-mono">{fmt(n.nciShareMyr, 2)}</td></tr>)}
            <tr className="hx-sub"><td>Profit for the period</td><td className="hx-mono">{fmt(r.totals.profitPl, 2)}</td></tr>
          </tbody></table>
          <p className="text-[11px] text-gray-500 mt-3">Attribution uses ownership percentages. The NCI balance on the balance sheet comes from the PAJE/CAJE journals.</p>
        </Panel>
      )}
    </div>
  )
}
