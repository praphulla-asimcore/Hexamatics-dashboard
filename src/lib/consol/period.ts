import type { Period } from './types'

export function parsePeriod(p: string): { year: number; month: number } | null {
  const m = /^(\d{4})-(\d{2})$/.exec(p ?? '')
  if (!m) return null
  const year = Number(m[1]); const month = Number(m[2])
  if (month < 1 || month > 12 || year < 2000 || year > 2100) return null
  return { year, month }
}

export function periodOf(year: number, month: number): Period {
  return `${year}-${String(month).padStart(2, '0')}`
}

export function periodStart(p: Period): string {
  return `${p}-01`
}

export function periodEnd(p: Period): string {
  const { year, month } = parsePeriod(p)!
  const d = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return `${p}-${String(d).padStart(2, '0')}`
}

/** Months of the financial year (Jan–Dec) up to and including p. */
export function ytdMonths(p: Period): Period[] {
  const { year, month } = parsePeriod(p)!
  return Array.from({ length: month }, (_, i) => periodOf(year, i + 1))
}

export function previousPeriod(p: Period): Period {
  const { year, month } = parsePeriod(p)!
  return month === 1 ? periodOf(year - 1, 12) : periodOf(year, month - 1)
}

export function sameYear(a: Period, b: Period): boolean {
  return a.slice(0, 4) === b.slice(0, 4)
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export function periodLabel(p: Period): string {
  const x = parsePeriod(p)
  return x ? `${MONTH_NAMES[x.month - 1]} ${x.year}` : p
}
