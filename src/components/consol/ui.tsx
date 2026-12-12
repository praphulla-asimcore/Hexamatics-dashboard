'use client'

import { ReactNode, useCallback, useEffect, useState } from 'react'

export type Json = any

export async function api<T = Json>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    body: init?.json !== undefined ? JSON.stringify(init.json) : init?.body,
    cache: 'no-store',
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data?.error ?? `${res.status} ${res.statusText}`)
  return data as T
}

/** Fetch-on-mount hook with reload. */
export function useApi<T = Json>(url: string | null) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const load = useCallback(async () => {
    if (!url) return
    setLoading(true); setError(null)
    try { setData(await api<T>(url)) } catch (e: any) { setError(e.message) } finally { setLoading(false) }
  }, [url])
  useEffect(() => { load() }, [load])
  return { data, error, loading, reload: load }
}

const nf2 = new Intl.NumberFormat('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const nf0 = new Intl.NumberFormat('en-MY', { maximumFractionDigits: 0 })

/** Accounting format: negatives in brackets, zero as a dash. */
export function fmt(n: number | null | undefined, dp: 0 | 2 = 0): string {
  if (n == null || !isFinite(n)) return '—'
  if (Math.abs(n) < (dp ? 0.005 : 0.5)) return '–'
  const s = (dp ? nf2 : nf0).format(Math.abs(n))
  return n < 0 ? `(${s})` : s
}
export function fmtM(n: number | null | undefined): string {
  if (n == null || !isFinite(n)) return '—'
  const a = Math.abs(n)
  const s = a >= 1e6 ? `${(a / 1e6).toFixed(2)}m` : a >= 1e3 ? `${(a / 1e3).toFixed(1)}k` : a.toFixed(0)
  return n < 0 ? `(${s})` : s
}
export function rate(n: number | null | undefined) {
  if (n == null) return '—'
  return n < 0.01 ? n.toExponential(4) : n.toFixed(6)
}

export function Panel({ title, kicker, actions, children, className = '', pad = true }: {
  title?: ReactNode; kicker?: string; actions?: ReactNode; children: ReactNode; className?: string; pad?: boolean
}) {
  return (
    <section className={`glass glass-edge ${className}`}>
      {(title || actions) && (
        <header className="flex items-center gap-3 px-5 pt-4 pb-3 border-b border-white/[0.06]">
          <div className="min-w-0">
            {kicker && <div className="hx-label mb-0.5">{kicker}</div>}
            {title && <h3 className="text-sm font-semibold text-white truncate">{title}</h3>}
          </div>
          <div className="flex-1" />
          {actions}
        </header>
      )}
      <div className={pad ? 'p-5' : ''}>{children}</div>
    </section>
  )
}

export function Stat({ label, value, sub, tone = 'default' }: { label: string; value: ReactNode; sub?: ReactNode; tone?: 'default' | 'good' | 'bad' | 'warn' }) {
  const glow = tone === 'good' ? 'from-emerald-400/25' : tone === 'bad' ? 'from-rose-500/30' : tone === 'warn' ? 'from-amber-400/25' : 'from-fuchsia-500/25'
  return (
    <div className="glass glass-edge relative overflow-hidden px-4 py-3.5">
      <div className={`absolute -top-10 -right-10 w-28 h-28 rounded-full bg-gradient-to-br ${glow} to-transparent blur-2xl`} />
      <div className="hx-label">{label}</div>
      <div className="mt-1.5 text-xl font-semibold text-white hx-mono tabular-nums">{value}</div>
      {sub && <div className="mt-1 text-[11px] text-gray-400">{sub}</div>}
    </div>
  )
}

export function Chip({ tone, children }: { tone: 'pass' | 'fail' | 'warn' | 'info' | 'mute'; children: ReactNode }) {
  return <span className={`hx-chip hx-chip-${tone}`}>{children}</span>
}

export function StatusChip({ status }: { status: string }) {
  const s = status.toUpperCase()
  const tone = s === 'PASS' || s === 'MATCHED' || s === 'DONE' || s === 'APPROVED' ? 'pass'
    : s === 'FAIL' || s === 'EXCEPTION' || s === 'ERROR' ? 'fail'
    : s === 'FX_DIFFERENCE' || s === 'WARNING' || s === 'OPEN' ? 'warn'
    : s === 'N/A' || s === 'NA' ? 'mute' : 'info'
  return <Chip tone={tone as any}>{s.replace('_', ' ')}</Chip>
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="text-center text-sm text-gray-500 py-10">{children}</div>
}

export function ErrorBox({ children }: { children: ReactNode }) {
  return <div className="alert-critical rounded-xl px-4 py-3 text-sm text-rose-200 border border-rose-500/30 bg-rose-500/10">{children}</div>
}

export function Loading() {
  return <div className="hx-loading-bar rounded-full my-4" />
}

/** Small toast stack shared through props. */
export interface Toast { id: number; tone: 'good' | 'bad' | 'info'; text: string }
export function Toasts({ items }: { items: Toast[] }) {
  return (
    <div className="fixed bottom-5 right-5 z-[60] flex flex-col gap-2 max-w-sm">
      {items.map((t) => (
        <div key={t.id} className={`glass-strong rounded-xl px-4 py-3 text-sm shadow-xl border ${
          t.tone === 'good' ? 'border-emerald-400/40 text-emerald-100' : t.tone === 'bad' ? 'border-rose-400/40 text-rose-100' : 'border-violet-400/40 text-violet-100'}`}>
          {t.text}
        </div>
      ))}
    </div>
  )
}

export type Notify = (tone: Toast['tone'], text: string) => void
