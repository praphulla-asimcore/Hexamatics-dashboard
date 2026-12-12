'use client'

import { useCallback, useMemo, useRef, useState } from 'react'
import { useApi, Toasts, Toast, Notify, Loading, ErrorBox, Chip } from './ui'
import { OverviewTab } from './OverviewTab'
import { DataTab } from './DataTab'
import { MappingTab } from './MappingTab'
import { FxTab } from './FxTab'
import { IcTab } from './IcTab'
import { JournalsTab } from './JournalsTab'
import { StatementsTab } from './StatementsTab'
import { ChecklistTab } from './ChecklistTab'

const TABS = [
  { id: 'overview', label: 'Command Center' },
  { id: 'data', label: 'Data Load' },
  { id: 'mapping', label: 'Mapping' },
  { id: 'fx', label: 'FX & Translation' },
  { id: 'ic', label: 'Intercompany' },
  { id: 'journals', label: 'Adjustments' },
  { id: 'statements', label: 'Statements' },
  { id: 'checklist', label: 'Checklist' },
] as const
type TabId = typeof TABS[number]['id']

function defaultPeriod() {
  const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}
function periodOptions() {
  const out: string[] = []
  const d = new Date(); d.setDate(1)
  for (let i = 0; i < 24; i++) {
    out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`)
    d.setMonth(d.getMonth() - 1)
  }
  return out
}
export function label(p: string) {
  const [y, m] = p.split('-').map(Number)
  return new Date(y, m - 1, 1).toLocaleString('en', { month: 'long', year: 'numeric' })
}

const STAGES = ['open', 'prepared', 'reviewed', 'approved'] as const

export function ConsolidationClient() {
  const [period, setPeriod] = useState(defaultPeriod)
  const [tab, setTab] = useState<TabId>('overview')
  const [toasts, setToasts] = useState<Toast[]>([])
  const seq = useRef(0)
  const notify: Notify = useCallback((tone, text) => {
    const id = ++seq.current
    setToasts((t) => [...t, { id, tone, text }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === 'bad' ? 9000 : 5000)
  }, [])

  const ov = useApi(`/api/consol/overview?period=${period}`)
  const d = ov.data
  const isAdmin = d?.actor?.role === 'admin'
  const locked = d?.state?.status === 'approved'
  const stageIdx = STAGES.indexOf((d?.state?.status ?? 'open') as any)

  // Latest period that has trial-balance data, to steer the user if the chosen month is empty.
  const latestLoaded = useMemo(() => {
    const ps = (d?.loads?.lines ?? []).map((l: any) => l.period as string).sort()
    return ps.length ? ps[ps.length - 1] : null
  }, [d])
  const hasData = (d?.loads?.lines ?? []).some((l: any) => l.period === period)

  const common = { period, overview: d, reload: ov.reload, notify, isAdmin, locked }

  return (
    <main className="max-w-screen-2xl mx-auto px-3 sm:px-5 pb-16 pt-5">
      {/* ── Hero ─────────────────────────────────────────────────────────── */}
      <div className="glass glass-edge relative overflow-hidden px-5 sm:px-7 py-6 mb-5">
        <div className="absolute inset-0 hx-scan opacity-60 pointer-events-none" />
        <div className="absolute -top-24 -left-10 w-80 h-80 rounded-full bg-hexa-pink/20 blur-3xl pointer-events-none" />
        <div className="absolute -bottom-28 right-10 w-96 h-96 rounded-full bg-hexa-blue/20 blur-3xl pointer-events-none" />
        <div className="relative flex flex-wrap items-end gap-6">
          <div className="min-w-0">
            <div className="hx-label flex items-center gap-2"><span className="hx-dot hx-dot-pass !w-1.5 !h-1.5" /> IFRS 10 · IAS 21 · Hexa Group</div>
            <h1 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight">
              <span className="hx-gradient-text">Group Consolidation</span>
            </h1>
            <p className="mt-1 text-sm text-gray-400">Trial balances from Zoho, translated, eliminated and controlled — {label(period)}.</p>
          </div>
          <div className="flex-1" />

          {/* Workflow pipeline */}
          <div className="flex items-center gap-1.5">
            {STAGES.map((s, i) => (
              <div key={s} className="flex items-center gap-1.5">
                <div className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold uppercase tracking-wider border ${
                  i < stageIdx || (i === stageIdx && s === 'approved') ? 'border-emerald-400/40 text-emerald-200 bg-emerald-400/10'
                  : i === stageIdx ? 'border-fuchsia-400/50 text-white bg-gradient-to-r from-hexa-pink/30 to-hexa-purple/30 shadow-[0_0_20px_-6px_rgba(232,23,122,0.9)]'
                  : 'border-white/10 text-gray-500'}`}>{s}</div>
                {i < STAGES.length - 1 && <div className={`w-5 h-px ${i < stageIdx ? 'bg-emerald-400/60' : 'bg-white/15'}`} />}
              </div>
            ))}
          </div>

          <div className="flex items-end gap-2">
            <div>
              <div className="hx-label mb-1">Period</div>
              <select value={period} onChange={(e) => setPeriod(e.target.value)} className="hx-input hx-mono">
                {periodOptions().map((p) => <option key={p} value={p}>{label(p)}</option>)}
              </select>
            </div>
            <a href={`/api/consol/export?period=${period}`} className="hx-btn" title="Download the consolidation pack as Excel">
              <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2}><path d="M12 3v12m0 0l-4-4m4 4l4-4M4 21h16" /></svg>
              Export pack
            </a>
          </div>
        </div>

        {d && (
          <div className="relative mt-5 flex flex-wrap items-center gap-3 text-xs">
            {d.masterPass
              ? <Chip tone="pass"><span className="hx-dot hx-dot-pass !w-1.5 !h-1.5" /> MASTER CONTROL · PASS</Chip>
              : <Chip tone="fail"><span className="hx-dot hx-dot-fail !w-1.5 !h-1.5" /> MASTER CONTROL · FAIL · {d.failing} failing</Chip>}
            {locked && <Chip tone="info">🔒 Approved — read only</Chip>}
            {!isAdmin && <Chip tone="mute">View only — changes need the finance admin role</Chip>}
            {d.state?.prepared_by && <span className="text-gray-500">Prepared <span className="text-gray-300">{d.state.prepared_by}</span></span>}
            {d.state?.reviewed_by && <span className="text-gray-500">· Reviewed <span className="text-gray-300">{d.state.reviewed_by}</span></span>}
            {d.state?.approved_by && <span className="text-gray-500">· Approved <span className="text-gray-300">{d.state.approved_by}</span></span>}
          </div>
        )}
      </div>

      {d && !hasData && latestLoaded && latestLoaded !== period && (
        <div className="glass px-4 py-3 mb-4 flex items-center gap-3 text-sm border-amber-400/30">
          <span className="text-amber-200">No trial balances are loaded for {label(period)} yet.</span>
          <button className="hx-btn-ghost" onClick={() => setPeriod(latestLoaded)}>Open {label(latestLoaded)}</button>
          <button className="hx-btn-ghost" onClick={() => setTab('data')}>Pull {label(period)} from Zoho</button>
        </div>
      )}

      {/* ── Tabs ─────────────────────────────────────────────────────────── */}
      <div className="glass-strong rounded-2xl p-1.5 mb-5 flex gap-1 overflow-x-auto sticky top-[76px] z-40">
        {TABS.map((t) => (
          <button key={t.id} onClick={() => setTab(t.id)}
            className={`px-3.5 py-2 rounded-xl text-[13px] font-medium whitespace-nowrap transition ${
              tab === t.id ? 'bg-gradient-to-r from-hexa-pink/30 via-hexa-purple/30 to-hexa-blue/25 text-white ring-1 ring-white/15'
              : 'text-gray-400 hover:text-white hover:bg-white/[0.05]'}`}>
            {t.label}
          </button>
        ))}
        <div className="flex-1" />
        {ov.loading && <span className="self-center pr-3 hx-mono text-[11px] text-violet-300 animate-pulse">computing…</span>}
      </div>

      {ov.error && <ErrorBox>{ov.error}</ErrorBox>}
      {!d && ov.loading && <Loading />}

      {d && (
        <>
          {tab === 'overview' && <OverviewTab {...common} go={setTab as any} />}
          {tab === 'data' && <DataTab {...common} />}
          {tab === 'mapping' && <MappingTab {...common} />}
          {tab === 'fx' && <FxTab {...common} />}
          {tab === 'ic' && <IcTab {...common} />}
          {tab === 'journals' && <JournalsTab {...common} />}
          {tab === 'statements' && <StatementsTab {...common} />}
          {tab === 'checklist' && <ChecklistTab {...common} />}
        </>
      )}
      <Toasts items={toasts} />
    </main>
  )
}

export interface TabProps {
  period: string
  overview: any
  reload: () => Promise<void> | void
  notify: Notify
  isAdmin: boolean
  locked: boolean
}
