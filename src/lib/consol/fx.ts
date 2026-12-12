/**
 * Bank Negara Malaysia monthly rates for the consolidation (SOP §2):
 *   closing rate = BNM rate on the last quoted day of the month
 *   average rate = mean of BNM daily rates for the month
 *
 * API: GET https://api.bnm.gov.my/public/exchange-rate/{ccy}/year/{y}/month/{m}
 * (Accept: application/vnd.BNM.API.v1+json). The noon (1200) session and the
 * middle rate are used by default; override with BNM_SESSION / BNM_RATE_TYPE.
 * Currencies BNM does not quote (e.g. BDT, LKR, MMK at times) are entered
 * manually on the Exchange rates tab.
 */
import type { Period } from './types'
import { parsePeriod } from './period'

const BNM_BASE = 'https://api.bnm.gov.my/public'
const PER_100 = new Set(['NPR', 'IDR', 'PHP', 'KHR', 'VND', 'MMK'])

export interface BnmMonth { currency: string; period: Period; closing: number; average: number; days: number; lastDate: string }

export async function fetchBnmMonth(currency: string, period: Period): Promise<BnmMonth> {
  const { year, month } = parsePeriod(period)!
  const session = process.env.BNM_SESSION ?? '1200'
  const field = (process.env.BNM_RATE_TYPE ?? 'middle_rate') as 'middle_rate' | 'selling_rate' | 'buying_rate'
  const url = `${BNM_BASE}/exchange-rate/${currency}/year/${year}/month/${month}?session=${session}&quote=rm`
  const res = await fetch(url, { headers: { Accept: 'application/vnd.BNM.API.v1+json' }, cache: 'no-store' })
  if (!res.ok) throw new Error(`BNM ${currency} ${period}: HTTP ${res.status}`)
  const json: any = await res.json()
  const data = json?.data
  const list: any[] = Array.isArray(data?.rate) ? data.rate : Array.isArray(data) ? data : []
  const unitApi = Number(data?.unit) || 1
  const unit = PER_100.has(currency) ? Math.max(unitApi, 100) : unitApi
  const points = list
    .map((r) => ({ date: String(r.date), v: Number(r[field] ?? r.middle_rate ?? r.selling_rate ?? r.buying_rate) }))
    .filter((r) => r.v > 0)
    .sort((a, b) => a.date.localeCompare(b.date))
  if (!points.length) throw new Error(`BNM has no ${currency} quotes for ${period}`)
  const average = points.reduce((s, p) => s + p.v, 0) / points.length / unit
  const last = points[points.length - 1]
  return { currency, period, closing: last.v / unit, average, days: points.length, lastDate: last.date }
}
