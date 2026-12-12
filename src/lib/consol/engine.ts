/**
 * Group consolidation engine — pure function, no I/O.
 *
 * Reproduces the monthly consolidation workbook:
 *   1. Each entity's trial balance is mapped to statement lines.
 *   2. Translation (IAS 21): assets and liabilities at the closing rate,
 *      income and expenses at each month's average rate, share capital and
 *      opening reserves at historical MYR amounts; the exchange reserve is the
 *      balancing figure and is proved by entity.
 *   3. Consolidation adjustments: PAJE (opening, carried forward), CAJE
 *      (current year), RECLASS (entity-level classification), ELIM (manual).
 *   4. Intercompany eliminations: non-trade balances (amount due from / to
 *      subsidiaries) in full, trade AR / AP from the intercompany ageing, and
 *      intragroup revenue / expense; the residual on balances is exchange
 *      difference taken to the exchange reserve.
 *
 * All internal amounts are DEBIT-POSITIVE (see types.ts).
 */

import type {
  EngineInput, EngineResult, Row, TranslationProof, IcPair, Issue,
  ConsolEntity, Period, TbLine, AccountMapping, Journal,
} from './types'
import { LINES, LINE_MAP, BS_LINES, PL_LINES, IC_LINES, isAssetSection, BS_SECTION_LABELS } from './lines'
import { entityInScope } from './entities'
import { ytdMonths, sameYear, periodEnd } from './period'

type Bucket = Record<string, number>

const add = (b: Bucket, k: string, v: number) => { if (v) b[k] = (b[k] ?? 0) + v }
const sum = (b: Bucket) => Object.values(b).reduce((s, v) => s + v, 0)
const r2 = (n: number) => Math.round(n * 100) / 100

export function runConsolidation(input: EngineInput): EngineResult {
  const { period, fx } = input
  const months = ytdMonths(period)
  const issues: Issue[] = []
  const tol = input.icTolerance ?? 500

  // ── Rates ──────────────────────────────────────────────────────────────────
  const missingRates = new Set<string>()
  function rate(currency: string, p: Period, kind: 'closing' | 'average'): number {
    if (currency === 'MYR') return 1
    const r = fx[currency]?.[p]
    const v = kind === 'closing' ? r?.closing : (r?.average ?? r?.closing)
    if (!v) { missingRates.add(`${currency} ${kind} ${p}`); return 0 }
    return v
  }

  const columns = input.entities.filter((e) => entityInScope(e, period))
  const colCodes = new Set(columns.map((e) => e.code))

  // ── Index trial balance and mapping ───────────────────────────────────────
  const mapIdx = new Map<string, AccountMapping>()
  for (const m of input.mapping) mapIdx.set(`${m.entity}|${m.accountKey}`, m)

  const tbByEntityPeriod = new Map<string, TbLine[]>()
  for (const t of input.tb) {
    const k = `${t.entity}|${t.period}`
    if (!tbByEntityPeriod.has(k)) tbByEntityPeriod.set(k, [])
    tbByEntityPeriod.get(k)!.push(t)
  }

  // Per-column buckets
  const entityCols: Record<string, Bucket> = {}
  const icByCp: Record<string, Record<string, Bucket>> = {} // entity → line → cp → MYR
  const translation: TranslationProof[] = []
  const entityChecks: EngineResult['entityChecks'] = []
  const unmappedSeen = new Set<string>()

  for (const e of columns) {
    const col: Bucket = {}
    const local: Bucket = {}
    icByCp[e.code] = { DUE_FROM_SUB: {}, DUE_TO_SUB: {} }
    const closeRate = rate(e.currency, period, 'closing')
    const periodRows = tbByEntityPeriod.get(`${e.code}|${period}`) ?? []
    const isPre = periodRows.length > 0 && periodRows.every((r) => r.preTranslated)

    const monthsMissing: Period[] = []
    const windowMonths = months.filter((m) => entityInScope(e, m))
    if (!isPre) {
      for (const m of windowMonths) {
        if (!(tbByEntityPeriod.get(`${e.code}|${m}`)?.length)) monthsMissing.push(m)
      }
    } else if (!periodRows.length) {
      monthsMissing.push(period)
    }

    let tbDiff = 0
    const lineOf = (row: TbLine): { line: string | null; cp: string | null } => {
      if (row.preTranslated) return { line: LINE_MAP[row.accountKey] ? row.accountKey : null, cp: null }
      const m = mapIdx.get(`${e.code}|${row.accountKey}`)
      if (!m) {
        const k = `${e.code}|${row.accountKey}`
        if (!unmappedSeen.has(k) && (row.closing || row.net)) {
          unmappedSeen.add(k)
          issues.push({ severity: 'error', code: 'UNMAPPED', entity: e.code, accountKey: row.accountKey,
            message: `${e.code}: account "${row.accountName}" is not mapped to a statement line` })
        }
        return { line: null, cp: null }
      }
      return { line: m.line, cp: m.counterparty ?? null }
    }

    // Balance-sheet lines: closing balance at the period end
    for (const row of periodRows) {
      tbDiff += row.closing
      const { line, cp } = lineOf(row)
      if (!line) continue
      const def = LINE_MAP[line]
      if (!def) continue
      if (row.preTranslated) {
        add(col, line, row.closing)
        if (IC_LINES.has(line)) add(icByCp[e.code][line], cp ?? '?', row.closing)
        continue
      }
      if (def.statement !== 'BS') continue
      add(local, line, row.closing)
      const myr = row.closing * closeRate
      add(col, line, myr)
      if (IC_LINES.has(line)) add(icByCp[e.code][line], cp ?? '?', myr)
    }

    // Profit or loss lines: each month's movement at that month's average rate
    const avgRates: Record<Period, number> = {}
    if (!isPre) {
      for (const m of windowMonths) {
        const avg = rate(e.currency, m, 'average')
        avgRates[m] = avg
        for (const row of tbByEntityPeriod.get(`${e.code}|${m}`) ?? []) {
          const { line } = lineOf(row)
          if (!line || LINE_MAP[line]?.statement !== 'PL') continue
          add(local, line, row.net)
          add(col, line, row.net * avg)
        }
      }
    }

    // Historical equity for foreign operations
    const foreign = e.currency !== 'MYR' && !isPre
    const seed = input.equitySeeds[e.code]
    const localSc = -(local.SHARE_CAP ?? 0)
    const localRe = -(local.RETAINED ?? 0)
    const localOci = -(local.OCI_RES ?? 0)
    if (foreign) {
      if (!seed) {
        issues.push({ severity: 'error', code: 'NO_EQUITY_SEED', entity: e.code,
          message: `${e.code}: no historical share capital / opening retained earnings in MYR — set them under Translation` })
      }
      delete col.SHARE_CAP; delete col.RETAINED; delete col.OCI_RES
      add(col, 'SHARE_CAP', -(seed?.shareCapitalMyr ?? localSc * closeRate))
      add(col, 'RETAINED', -(seed?.openingRetainedEarningsMyr ?? (localRe + localOci) * closeRate))
    }

    // Entity-level classification journals (e.g. current portion of borrowings)
    for (const j of input.journals) {
      if (j.kind !== 'RECLASS' || j.entity !== e.code || j.period !== period) continue
      for (const l of j.lines) add(col, l.line, l.amount)
    }

    // Deferred tax presented net per entity
    const dt = (col.DTA ?? 0) + (col.DTL ?? 0)
    delete col.DTA; delete col.DTL
    if (dt >= 0) add(col, 'DTA', dt); else add(col, 'DTL', dt)

    const plTotal = PL_LINES.reduce((s, l) => s + (col[l.code] ?? 0), 0)
    col.PROFIT = plTotal
    const bsOnly = BS_LINES.reduce((s, l) => s + (l.code === 'FX_RESERVE' ? 0 : (col[l.code] ?? 0)), 0)

    let myrResidual = 0
    if (foreign) {
      col.FX_RESERVE = -bsOnly
      const exchangeReserve = bsOnly // credit-positive
      const profitLocal = -PL_LINES.reduce((s, l) => s + (local[l.code] ?? 0), 0)
      const profitAtAverage = -plTotal
      const profitAtClosing = profitLocal * closeRate
      const onProfit = profitAtClosing - profitAtAverage
      const onShareCapital = localSc * closeRate - (seed?.shareCapitalMyr ?? localSc * closeRate)
      const onOpeningReserves = (localRe + localOci) * closeRate - (seed?.openingRetainedEarningsMyr ?? (localRe + localOci) * closeRate)
      const netAssetsLocal = BS_LINES.reduce((s, l) => s + (LINE_MAP[l.code].section === 'EQ' ? 0 : (local[l.code] ?? 0)), 0)
      const other = exchangeReserve - (onProfit + onShareCapital + onOpeningReserves)
      translation.push({
        entity: e.code, currency: e.currency, closingRate: closeRate, averageRates: avgRates,
        profitLocal, profitAtAverage, profitAtClosing,
        netAssetsLocal, netAssetsMyr: netAssetsLocal * closeRate,
        shareCapitalMyr: seed?.shareCapitalMyr ?? 0, openingRetainedMyr: seed?.openingRetainedEarningsMyr ?? 0,
        exchangeReserve, proof: { onProfit, onShareCapital, onOpeningReserves, other },
        unexplained: other,
      })
    } else {
      // MYR entities need no translation. Pre-translated uploads (dormant
      // entities) carry their own exchange reserve line.
      if (!isPre) col.FX_RESERVE = 0
      myrResidual = bsOnly + (col.FX_RESERVE ?? 0)
    }

    entityCols[e.code] = col
    entityChecks.push({
      entity: e.code,
      tbBalanced: Math.abs(tbDiff) < 1,
      tbDifferenceLocal: r2(tbDiff),
      monthsMissing,
      rateMissing: [],
      myrEquityResidual: r2(myrResidual),
      localProfitYtd: -PL_LINES.reduce((s, l) => s + (local[l.code] ?? 0), 0),
    })
  }

  // ── Consolidation journals ────────────────────────────────────────────────
  const paje: Bucket = {}, caje: Bucket = {}, elim: Bucket = {}
  const balanceOf = (js: Journal[]) => js.reduce((s, j) => s + j.lines.reduce((t, l) => t + l.amount, 0), 0)
  const pajeJ = input.journals.filter((j) => j.kind === 'PAJE' && sameYear(j.period, period))
  const cajeJ = input.journals.filter((j) => j.kind === 'CAJE' && sameYear(j.period, period) && j.period <= period)
  const elimJ = input.journals.filter((j) => j.kind === 'ELIM' && sameYear(j.period, period) && j.period <= period)
  for (const j of pajeJ) for (const l of j.lines) add(paje, l.line, l.amount)
  for (const j of cajeJ) for (const l of j.lines) add(caje, l.line, l.amount)
  for (const j of elimJ) for (const l of j.lines) add(elim, l.line, l.amount)
  for (const j of [...pajeJ, ...cajeJ, ...elimJ, ...input.journals.filter((x) => x.kind === 'RECLASS')]) {
    const b = j.lines.reduce((t, l) => t + l.amount, 0)
    if (Math.abs(b) > 0.01) issues.push({ severity: 'error', code: 'JOURNAL_UNBALANCED', period: j.period,
      message: `${j.kind} "${j.description}" does not balance (difference ${b.toFixed(2)})` })
    for (const l of j.lines) if (!LINE_MAP[l.line] || l.line === 'PROFIT') issues.push({ severity: 'error', code: 'JOURNAL_BAD_LINE',
      message: `${j.kind} "${j.description}" posts to unknown line ${l.line}` })
  }

  // ── Intercompany: balance-sheet eliminations ──────────────────────────────
  const bsElim: Bucket = {}
  for (const e of columns) {
    for (const line of ['DUE_FROM_SUB', 'DUE_TO_SUB']) {
      for (const [cp, amt] of Object.entries(icByCp[e.code]?.[line] ?? {})) {
        if (cp === '?') {
          issues.push({ severity: 'warning', code: 'IC_NO_COUNTERPARTY', entity: e.code,
            message: `${e.code}: ${LINE_MAP[line].label} of MYR ${r2(amt)} has no counterparty set in the mapping — eliminated without a pair check` })
          add(bsElim, line, -amt)
        } else if (colCodes.has(cp)) {
          add(bsElim, line, -amt)
        } else {
          issues.push({ severity: 'warning', code: 'IC_OUT_OF_SCOPE', entity: e.code,
            message: `${e.code}: balance with ${cp} (not consolidated this period) of MYR ${r2(amt)} is not eliminated` })
        }
      }
    }
  }
  const tradeNet: Record<string, Bucket> = {} // holder → cp → MYR (receivable +, payable −)
  for (const t of input.icTrade) {
    if (t.period !== period || !colCodes.has(t.entity) || !colCodes.has(t.counterparty)) continue
    const e = columns.find((x) => x.code === t.entity)!
    const myr = Math.abs(t.amountLocal) * rate(e.currency, period, 'closing')
    if (t.side === 'receivable') { add(bsElim, 'AR', -myr); tradeNet[t.entity] ??= {}; add(tradeNet[t.entity], t.counterparty, myr) }
    else { add(bsElim, 'AP', myr); tradeNet[t.entity] ??= {}; add(tradeNet[t.entity], t.counterparty, -myr) }
  }
  const residualToReserve = sum(bsElim)
  if (residualToReserve) add(bsElim, 'FX_RESERVE', -residualToReserve)

  // ── Intercompany: profit or loss eliminations ─────────────────────────────
  const plElim: Bucket = {}
  for (const x of input.icPl) {
    if (!sameYear(x.period, period) || x.period > period) continue
    if (!colCodes.has(x.seller) || !colCodes.has(x.buyer)) continue
    const s = columns.find((c) => c.code === x.seller)!
    const b = columns.find((c) => c.code === x.buyer)!
    const rev = x.amountSellerLocal * rate(s.currency, x.period, 'average')
    const exp = x.amountBuyerLocal != null ? x.amountBuyerLocal * rate(b.currency, x.period, 'average') : rev
    add(plElim, x.revenueLine, rev)
    add(plElim, x.expenseLine, -exp)
    if (exp - rev) add(plElim, 'FX_GAIN', exp - rev)
  }
  for (const [k, v] of Object.entries(bsElim)) add(elim, k, v)
  for (const [k, v] of Object.entries(plElim)) add(elim, k, v)

  // Profit row for adjustment columns
  for (const b of [paje, caje, elim]) {
    b.PROFIT = PL_LINES.reduce((s, l) => s + (b[l.code] ?? 0), 0)
  }

  // ── Intercompany pair reconciliation ──────────────────────────────────────
  const pairs: IcPair[] = []
  const nontradeNet = (a: string, b: string) =>
    (icByCp[a]?.DUE_FROM_SUB?.[b] ?? 0) + (icByCp[a]?.DUE_TO_SUB?.[b] ?? 0)
  const tradeN = (a: string, b: string) => tradeNet[a]?.[b] ?? 0
  const approvedMyr = (a: string, b: string) => {
    const d = input.approvedDifferences.find((x) => (x.a === a && x.b === b) || (x.a === b && x.b === a))
    return d ? d.amount * rate(d.currency, period, 'closing') : 0
  }
  const codes = columns.map((c) => c.code)
  for (let i = 0; i < codes.length; i++) {
    for (let k = i + 1; k < codes.length; k++) {
      const a = codes[i], b = codes[k]
      const kinds: [IcPair['kind'], number, number][] = [
        ['nontrade', nontradeNet(a, b), nontradeNet(b, a)],
        ['trade', tradeN(a, b), tradeN(b, a)],
        ['combined', nontradeNet(a, b) + tradeN(a, b), nontradeNet(b, a) + tradeN(b, a)],
      ]
      for (const [kind, an, bn] of kinds) {
        if (Math.abs(an) < 0.005 && Math.abs(bn) < 0.005) continue
        const diff = an + bn
        const appr = kind === 'combined' ? approvedMyr(a, b) : 0
        const gross = Math.max(Math.abs(an), Math.abs(bn))
        let status: IcPair['status']
        if (Math.abs(diff) <= 1) status = 'matched'
        else if (appr && Math.abs(Math.abs(diff) - Math.abs(appr)) <= Math.max(1, Math.abs(appr) * 0.05)) status = 'approved'
        else if (Math.abs(diff) <= Math.max(tol, gross * 0.02)) status = 'fx_difference'
        else status = 'exception'
        pairs.push({ a, b, kind, aNetMyr: r2(an), bNetMyr: r2(bn), differenceMyr: r2(diff), approvedMyr: r2(appr), status })
      }
    }
  }

  // ── Rows ──────────────────────────────────────────────────────────────────
  const colList = columns.map((c) => c.code)
  const mkRow = (code: string, label: string, section: string, sign: number): Row => {
    const byEntity: Record<string, number> = {}
    let entityTotal = 0
    for (const c of colList) { const v = sign * (entityCols[c][code] ?? 0); byEntity[c] = v; entityTotal += v }
    const p = sign * (paje[code] ?? 0), cj = sign * (caje[code] ?? 0), el = sign * (elim[code] ?? 0)
    return { line: code, label, section, byEntity, entityTotal, paje: p, caje: cj, elimination: el, consolidated: entityTotal + p + cj + el }
  }
  const subtotal = (label: string, section: string, rows: Row[], sign = 1): Row => {
    const byEntity: Record<string, number> = {}
    for (const c of colList) byEntity[c] = sign * rows.reduce((s, r) => s + r.byEntity[c], 0)
    const f = (k: 'entityTotal' | 'paje' | 'caje' | 'elimination' | 'consolidated') => sign * rows.reduce((s, r) => s + r[k], 0)
    return { line: `SUB_${label}`, label, section, byEntity, entityTotal: f('entityTotal'), paje: f('paje'), caje: f('caje'), elimination: f('elimination'), consolidated: f('consolidated'), isSubtotal: true }
  }

  const bs: Row[] = []
  const sectionRows: Record<string, Row[]> = {}
  for (const sec of ['NCA', 'CA', 'EQ', 'NCL', 'CL']) {
    const rows = BS_LINES.filter((l) => l.section === sec).map((l) =>
      mkRow(l.code, l.label, sec, isAssetSection(sec) ? 1 : -1))
    sectionRows[sec] = rows
    bs.push(...rows)
    bs.push(subtotal(`Total ${BS_SECTION_LABELS[sec]}`, sec, rows))
    if (sec === 'CA') bs.push(subtotal('Total Assets', 'CA', [...sectionRows.NCA, ...sectionRows.CA]))
    if (sec === 'CL') {
      bs.push(subtotal('Total Liabilities', 'CL', [...sectionRows.NCL, ...sectionRows.CL]))
      bs.push(subtotal('Total Equity and Liabilities', 'CL', [...sectionRows.EQ, ...sectionRows.NCL, ...sectionRows.CL]))
    }
  }

  const pl: Row[] = []
  const plRow = (code: string) => mkRow(code, LINE_MAP[code].label, LINE_MAP[code].section, -1)
  const gp = ['REVENUE', 'COGS'].map(plRow)
  const op = ['OTHER_INC', 'ADMIN', 'IMPAIRMENT', 'OTHER_EXP', 'FX_GAIN'].map(plRow)
  const fin = ['FIN_INC', 'FIN_COST'].map(plRow)
  const tax = ['CUR_TAX', 'DEF_TAX'].map(plRow)
  pl.push(...gp, subtotal('Gross Profit', 'GP', gp))
  pl.push(...op, subtotal('Operating Profit', 'OP', [...gp, ...op]))
  pl.push(...fin, subtotal('Profit Before Tax', 'FIN', [...gp, ...op, ...fin]))
  pl.push(...tax, subtotal('Profit for the Period', 'TAX', [...gp, ...op, ...fin, ...tax]))

  // ── NCI attribution ───────────────────────────────────────────────────────
  const nci = columns.filter((c) => c.ownership < 1).map((c) => {
    const profitMyr = -(entityCols[c.code].PROFIT ?? 0)
    return { entity: c.code, ownership: c.ownership, profitMyr, nciShareMyr: profitMyr * (1 - c.ownership) }
  })

  // ── Totals & issues ───────────────────────────────────────────────────────
  const allCodes = LINES.map((l) => l.code).filter((c) => c !== 'PROFIT')
  const colSum = (b: Bucket) => allCodes.reduce((s, c) => s + (b[c] ?? 0), 0)
  const columnDifferences: Record<string, number> = {}
  for (const c of colList) columnDifferences[c] = r2(colSum(entityCols[c]))
  columnDifferences.PAJE = r2(colSum(paje)); columnDifferences.CAJE = r2(colSum(caje)); columnDifferences.ELIM = r2(colSum(elim))
  const bsDifference = r2(Object.values(columnDifferences).reduce((s, v) => s + v, 0))

  for (const m of missingRates) issues.push({ severity: 'error', code: 'RATE_MISSING', message: `Exchange rate missing: ${m}` })
  for (const c of entityChecks) {
    if (c.monthsMissing.length) issues.push({ severity: 'error', code: 'TB_MISSING', entity: c.entity,
      message: `${c.entity}: no trial balance loaded for ${c.monthsMissing.join(', ')}` })
    if (!c.tbBalanced) issues.push({ severity: 'error', code: 'TB_UNBALANCED', entity: c.entity,
      message: `${c.entity}: trial balance does not balance (difference ${c.tbDifferenceLocal} in local currency)` })
    if (Math.abs(c.myrEquityResidual) >= 1) issues.push({ severity: 'warning', code: 'MYR_RESIDUAL', entity: c.entity,
      message: `${c.entity}: balance sheet out by MYR ${c.myrEquityResidual}` })
  }
  for (const t of translation) if (Math.abs(t.unexplained) >= 1) issues.push({ severity: 'warning', code: 'FX_RESERVE_UNPROVED', entity: t.entity,
    message: `${t.entity}: exchange reserve has MYR ${r2(t.unexplained)} not explained by profit, share capital or opening reserves (trial balance difference or equity movement in the year)` })
  for (const p of pairs) if (p.status === 'exception' && p.kind === 'combined') issues.push({ severity: 'warning', code: 'IC_EXCEPTION',
    message: `Intercompany ${p.a}–${p.b}: difference MYR ${p.differenceMyr.toLocaleString('en-MY')}` })

  const consolidatedPl = PL_LINES.reduce((s, l) => s + (sumAll(l.code)), 0)
  function sumAll(code: string) {
    return colList.reduce((s, c) => s + (entityCols[c][code] ?? 0), 0) + (paje[code] ?? 0) + (caje[code] ?? 0) + (elim[code] ?? 0)
  }

  return {
    period,
    periodEnd: periodEnd(period),
    monthsIncluded: months,
    columns: colList,
    bs, pl, translation, nci,
    ic: { pairs, bsElimination: bsElim, plElimination: plElim, residualToReserve: r2(residualToReserve) },
    entityChecks,
    issues,
    totals: {
      bsDifference,
      columnDifferences,
      profitPl: -consolidatedPl,
      profitBs: -sumAll('PROFIT'),
      pajeBalance: r2(balanceOf(pajeJ)),
      cajeBalance: r2(balanceOf(cajeJ)),
      elimBalance: r2(colSum(elim)),
    },
  }
}
