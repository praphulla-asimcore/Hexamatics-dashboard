'use client'

import { POSTABLE_LINES, BS_SECTION_LABELS } from '@/lib/consol/lines'

const GROUPS: Record<string, string> = { ...BS_SECTION_LABELS, GP: 'P&L — Gross profit', OP: 'P&L — Operating', FIN: 'P&L — Finance', TAX: 'P&L — Tax' }

export function LineSelect({ value, onChange, className = '', allowEmpty = true, exclude = [] as string[] }: {
  value: string; onChange: (v: string) => void; className?: string; allowEmpty?: boolean; exclude?: string[]
}) {
  const sections = Array.from(new Set(POSTABLE_LINES.map((l) => l.section as string)))
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={`hx-input ${className}`}>
      {allowEmpty && <option value="">— choose line —</option>}
      {sections.map((s) => (
        <optgroup key={s} label={GROUPS[s] ?? s}>
          {POSTABLE_LINES.filter((l) => l.section === s && !exclude.includes(l.code)).map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
        </optgroup>
      ))}
    </select>
  )
}
