/**
 * Group consolidation — shared types.
 *
 * Sign convention everywhere inside the engine: amounts are DEBIT-POSITIVE.
 * Assets and expenses are positive; liabilities, equity and income are
 * negative. A trial balance (or a whole consolidation column) that balances
 * sums to zero. Presentation layers flip signs for display.
 */

export type Period = string // 'YYYY-MM'

export type EntityStatus = 'active' | 'dormant' | 'disposed'
export type EntitySource = 'zoho' | 'upload'

export interface ConsolEntity {
  code: string            // HSSB, HSPL, …
  name: string
  currency: string        // functional currency
  country: string
  region: string
  zohoOrgId?: string      // when source = 'zoho'
  source: EntitySource
  status: EntityStatus
  /** Group's ownership; NCI share = 1 - ownership. */
  ownership: number
  /** First / last period (YYYY-MM, inclusive) the entity is consolidated. */
  consolidatedFrom?: Period
  consolidatedTo?: Period
  isParent?: boolean
}

export type Statement = 'BS' | 'PL'
export type BsSection = 'NCA' | 'CA' | 'EQ' | 'NCL' | 'CL'
export type PlSection = 'GP' | 'OP' | 'FIN' | 'TAX'

export interface LineDef {
  code: string
  label: string
  statement: Statement
  section: BsSection | PlSection
  /** Equity lines that are carried at historical rates for foreign entities. */
  historicalEquity?: boolean
}

/** One row of an entity trial balance for one month, in functional currency. */
export interface TbLine {
  entity: string
  period: Period
  accountKey: string
  accountName: string
  accountCode?: string | null
  /** Debit − credit movement for the month. */
  net: number
  /** Closing balance at month end (debit-positive). For P&L accounts: YTD. */
  closing: number
  /** True when the row is already in MYR and keyed by line code (dormant uploads). */
  preTranslated?: boolean
}

export interface AccountMapping {
  entity: string
  accountKey: string
  accountName: string
  accountCode?: string | null
  line: string
  counterparty?: string | null
  schedule?: string | null
  groupingHead?: string | null
}

export interface FxRate { closing?: number; average?: number }
/** currency → period → rate (MYR per 1 unit). */
export type FxTable = Record<string, Record<Period, FxRate>>

export interface EquitySeed {
  shareCapitalMyr: number
  openingRetainedEarningsMyr: number
}

export type JournalKind = 'PAJE' | 'CAJE' | 'ELIM' | 'RECLASS'

export interface JournalLine { line: string; amount: number; counterparty?: string | null }

export interface Journal {
  id: string
  kind: JournalKind
  period: Period
  /** RECLASS journals post into this entity's column. */
  entity?: string | null
  description: string
  lines: JournalLine[]
  source?: string
  createdBy?: string
}

/** Intercompany trade balance held by `entity` with `counterparty`, functional currency. */
export interface IcTradeBalance {
  period: Period
  entity: string
  counterparty: string
  side: 'receivable' | 'payable'
  amountLocal: number   // always positive
  currency?: string     // transaction currency, informational
  amountTxn?: number
  source?: string
}

/** Intercompany sale in a month: seller revenue / buyer expense. */
export interface IcPlLine {
  period: Period
  seller: string
  buyer: string
  revenueLine: string   // usually REVENUE
  expenseLine: string   // COGS or ADMIN
  amountSellerLocal: number
  amountBuyerLocal?: number | null
  reference?: string
  source?: string
}

export interface ApprovedDifference {
  a: string
  b: string
  currency: string
  amount: number
  note: string
}

export interface EngineInput {
  period: Period
  entities: ConsolEntity[]
  fx: FxTable
  equitySeeds: Record<string, EquitySeed>
  tb: TbLine[]
  mapping: AccountMapping[]
  journals: Journal[]
  icTrade: IcTradeBalance[]
  icPl: IcPlLine[]
  approvedDifferences: ApprovedDifference[]
  /** MYR difference allowed on an intercompany pair before it is an exception. */
  icTolerance?: number
}

export interface Row {
  line: string
  label: string
  section: string
  byEntity: Record<string, number>
  entityTotal: number
  paje: number
  caje: number
  elimination: number
  consolidated: number
  isSubtotal?: boolean
}

export interface TranslationProof {
  entity: string
  currency: string
  closingRate: number
  averageRates: Record<Period, number>
  profitLocal: number
  profitAtAverage: number      // MYR, credit-positive
  profitAtClosing: number
  netAssetsLocal: number
  netAssetsMyr: number
  shareCapitalMyr: number
  openingRetainedMyr: number
  exchangeReserve: number      // credit-positive
  /** Components the reserve is proved from. */
  proof: {
    onProfit: number
    onShareCapital: number
    onOpeningReserves: number
    other: number
  }
  unexplained: number
}

export interface IcPair {
  a: string
  b: string
  kind: 'trade' | 'nontrade' | 'combined'
  /** a's net position with b in MYR (debit = a is owed). */
  aNetMyr: number
  bNetMyr: number
  differenceMyr: number
  approvedMyr: number
  status: 'matched' | 'approved' | 'fx_difference' | 'exception'
  note?: string
}

export interface Issue {
  severity: 'error' | 'warning'
  code: string
  message: string
  entity?: string
  accountKey?: string
  period?: Period
}

export interface EngineResult {
  period: Period
  periodEnd: string
  monthsIncluded: Period[]
  columns: string[]
  bs: Row[]
  pl: Row[]
  translation: TranslationProof[]
  nci: { entity: string; ownership: number; profitMyr: number; nciShareMyr: number }[]
  ic: {
    pairs: IcPair[]
    bsElimination: Record<string, number>
    plElimination: Record<string, number>
    residualToReserve: number
  }
  entityChecks: {
    entity: string
    tbBalanced: boolean
    tbDifferenceLocal: number
    monthsMissing: Period[]
    rateMissing: string[]
    myrEquityResidual: number
    localProfitYtd: number
  }[]
  issues: Issue[]
  totals: {
    bsDifference: number
    columnDifferences: Record<string, number>
    profitPl: number
    profitBs: number
    pajeBalance: number
    cajeBalance: number
    elimBalance: number
  }
}
