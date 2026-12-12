'use client'

import { useState } from 'react'
import { api, Panel, StatusChip } from './ui'
import type { TabProps } from './ConsolidationClient'

export function ChecklistTab({ period, overview: d, reload, notify, isAdmin, locked }: TabProps) {
  const [notes, setNotes] = useState<Record<number, string>>({})
  const items: any[] = d.checklist
  const sections = Array.from(new Set(items.map((i) => i.section)))
  const done = items.filter((i) => i.status === 'done' || i.status === 'na').length
  const canWrite = isAdmin && !locked

  const set = async (no: number, status: string) => {
    try { await api('/api/consol/workflow', { method: 'POST', json: { period, action: 'checklist', itemNo: no, status, note: notes[no] } }); reload() }
    catch (e: any) { notify('bad', e.message) }
  }

  return (
    <div className="space-y-5">
      <div className="glass glass-edge px-5 py-4 flex items-center gap-5">
        <div>
          <div className="hx-label">SOP §5 · Month-end checklist</div>
          <div className="text-2xl font-semibold text-white hx-mono mt-1">{done}<span className="text-gray-500 text-base">/{items.length}</span></div>
        </div>
        <div className="flex-1 h-2 rounded-full bg-white/5 overflow-hidden">
          <div className="h-full bg-gradient-to-r from-hexa-pink via-hexa-purple to-cyan-400 transition-all" style={{ width: `${(done / items.length) * 100}%` }} />
        </div>
      </div>

      {sections.map((s) => (
        <Panel key={s} title={s} pad={false}>
          <div className="divide-y divide-white/5">
            {items.filter((i) => i.section === s).map((i) => (
              <div key={i.no} className="px-5 py-3 flex flex-wrap items-start gap-3">
                <span className="hx-mono text-xs text-violet-300 w-6 pt-0.5">{i.no}</span>
                <div className="flex-1 min-w-[260px]">
                  <div className="text-sm text-gray-200">{i.text}</div>
                  <div className="text-[11px] text-gray-500 mt-0.5">{i.reference} · {i.responsible}</div>
                  {i.doneBy && <div className="text-[11px] text-emerald-300/80 mt-0.5">{i.status === 'na' ? 'N/A' : 'Done'} by {i.doneBy}{i.doneAt ? ` · ${new Date(i.doneAt).toLocaleDateString()}` : ''}{i.note ? ` — ${i.note}` : ''}</div>}
                </div>
                {i.autoStatus && <div className="pt-0.5" title="Set by the control engine"><StatusChip status={i.autoStatus} /></div>}
                <StatusChip status={i.status} />
                {canWrite && (
                  <div className="flex items-center gap-1.5">
                    <input value={notes[i.no] ?? ''} onChange={(e) => setNotes((n) => ({ ...n, [i.no]: e.target.value }))} placeholder="note" className="hx-input !py-1 w-36 !text-xs" />
                    {i.status !== 'done' && <button className="hx-btn !py-1" onClick={() => set(i.no, 'done')}>Done</button>}
                    {i.status !== 'na' && <button className="hx-btn-ghost !py-1" onClick={() => set(i.no, 'na')}>N/A</button>}
                    {i.status !== 'open' && <button className="hx-btn-ghost !py-1" onClick={() => set(i.no, 'open')}>Reopen</button>}
                  </div>
                )}
              </div>
            ))}
          </div>
        </Panel>
      ))}
    </div>
  )
}
