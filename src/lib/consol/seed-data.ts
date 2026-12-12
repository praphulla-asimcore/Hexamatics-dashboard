/**
 * Seed data extracted from "Hexa Group Consolidation October 2026 Final
 * Version.xlsx": account mapping, exchange rates, historical equity, the
 * consolidation journals and the Jan–Oct 2026 trial balances (Combined TB).
 *
 * Used to initialise the database and by the golden test that proves the
 * engine reproduces the October 2026 workbook.
 */
import accountMapJson from '../../data/consol/account-map.json'
import fxJson from '../../data/consol/fx-rates.json'
import equityJson from '../../data/consol/equity-seed-2026.json'
import journalsJson from '../../data/consol/journals-2026.json'
import tbJson from '../../data/consol/tb-2026-workbook.json'
import icTradeJson from '../../data/consol/ic-trade-2026-10.json'
import type { AccountMapping, EquitySeed, FxTable, Journal, TbLine, IcTradeBalance } from './types'
import { classifyAccount, accountKey } from './lines'

interface SeedAccount {
  entity: string; accountName: string; accountCode: string | null
  schedule: string | null; groupingHead: string | null; grouping: string | null; isPL: boolean
}

export function seedMapping(): AccountMapping[] {
  const out: AccountMapping[] = []
  const seen = new Set<string>()
  for (const a of accountMapJson as SeedAccount[]) {
    const key = accountKey(a.accountCode, a.accountName)
    const k = `${a.entity}|${key}`
    if (seen.has(k)) continue
    seen.add(k)
    const { line, counterparty } = classifyAccount(a)
    if (!line) continue
    out.push({
      entity: a.entity, accountKey: key, accountName: a.accountName, accountCode: a.accountCode,
      line, counterparty, schedule: a.schedule, groupingHead: a.groupingHead,
    })
  }
  return out
}

export function seedUnclassified(): SeedAccount[] {
  return (accountMapJson as SeedAccount[]).filter((a) => !classifyAccount(a).line)
}

export function seedFx(): FxTable {
  return fxJson as FxTable
}

export function seedEquity(): Record<string, EquitySeed> {
  return equityJson as Record<string, EquitySeed>
}

export function seedJournals(): Journal[] {
  return (journalsJson as Journal[]).map((j) => ({ ...j, source: 'workbook' }))
}

export function seedTb(): TbLine[] {
  const t = tbJson as unknown as {
    rows: [string, string, string, string | null, string, number, number][]
    preTranslated: { period: string; rows: [string, string, number][] }
  }
  const out: TbLine[] = t.rows.map(([entity, key, name, code, period, net, closing]) => ({
    entity, accountKey: key, accountName: name, accountCode: code, period, net, closing,
  }))
  for (const [entity, line, amount] of t.preTranslated.rows) {
    out.push({ entity, accountKey: line, accountName: line, period: t.preTranslated.period, net: amount, closing: amount, preTranslated: true })
  }
  return out
}

export function seedIcTrade(): IcTradeBalance[] {
  return (icTradeJson as { entity: string; counterparty: string; side: 'receivable' | 'payable'; amountLocal: number }[])
    .map((x) => ({ ...x, period: '2026-10', source: 'workbook' }))
}
