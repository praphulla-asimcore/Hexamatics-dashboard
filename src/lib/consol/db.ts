/**
 * Consolidation persistence (PostgreSQL). Tables are created on first use and
 * seeded once from the October 2026 workbook extract (seed-data.ts).
 */
import type { PoolClient } from 'pg'
import { getPool } from '../pg'
import type {
  AccountMapping, FxTable, EquitySeed, Journal, TbLine, IcTradeBalance, IcPlLine, Period,
} from './types'
import { seedMapping, seedFx, seedEquity, seedJournals, seedTb, seedIcTrade } from './seed-data'

const SEED_VERSION = 'workbook-2026-10-v1'
let ready = false

export function pool() {
  const p = getPool()
  if (!p) throw new Error('DATABASE_URL is not configured — the consolidation module needs PostgreSQL')
  return p
}

const n = (v: unknown): number => (v == null ? 0 : Number(v))

export async function ensureConsolSchema(): Promise<void> {
  if (ready) return
  const p = pool()
  await p.query(`
    CREATE TABLE IF NOT EXISTS consol_meta (key TEXT PRIMARY KEY, value JSONB, updated_at TIMESTAMPTZ DEFAULT NOW());
    CREATE TABLE IF NOT EXISTS consol_tb_lines (
      entity TEXT NOT NULL, period TEXT NOT NULL, account_key TEXT NOT NULL,
      account_name TEXT NOT NULL, account_code TEXT, zoho_account_id TEXT, zoho_account_type TEXT,
      net NUMERIC NOT NULL DEFAULT 0, closing NUMERIC NOT NULL DEFAULT 0,
      pre_translated BOOLEAN NOT NULL DEFAULT FALSE, source TEXT NOT NULL,
      loaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (entity, period, account_key));
    CREATE INDEX IF NOT EXISTS idx_consol_tb_period ON consol_tb_lines (period);
    CREATE TABLE IF NOT EXISTS consol_tb_loads (
      entity TEXT NOT NULL, period TEXT NOT NULL, source TEXT NOT NULL,
      loaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), loaded_by TEXT,
      row_count INTEGER, closing_sum NUMERIC, net_sum NUMERIC,
      zoho_profit_ytd NUMERIC, error TEXT,
      PRIMARY KEY (entity, period));
    CREATE TABLE IF NOT EXISTS consol_account_map (
      entity TEXT NOT NULL, account_key TEXT NOT NULL, account_name TEXT NOT NULL, account_code TEXT,
      line TEXT NOT NULL, counterparty TEXT, schedule TEXT, grouping_head TEXT,
      source TEXT NOT NULL DEFAULT 'manual', updated_by TEXT, updated_at TIMESTAMPTZ DEFAULT NOW(),
      PRIMARY KEY (entity, account_key));
    CREATE TABLE IF NOT EXISTS consol_fx_rates (
      currency TEXT NOT NULL, period TEXT NOT NULL, closing NUMERIC, average NUMERIC,
      source TEXT NOT NULL, updated_by TEXT, updated_at TIMESTAMPTZ DEFAULT NOW(),
      PRIMARY KEY (currency, period));
    CREATE TABLE IF NOT EXISTS consol_equity_seeds (
      entity TEXT NOT NULL, year INTEGER NOT NULL,
      share_capital_myr NUMERIC NOT NULL, opening_re_myr NUMERIC NOT NULL,
      updated_by TEXT, updated_at TIMESTAMPTZ DEFAULT NOW(), PRIMARY KEY (entity, year));
    CREATE TABLE IF NOT EXISTS consol_journals (
      id TEXT PRIMARY KEY, kind TEXT NOT NULL, period TEXT NOT NULL, entity TEXT,
      description TEXT NOT NULL, lines JSONB NOT NULL, source TEXT, created_by TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW());
    CREATE TABLE IF NOT EXISTS consol_ic_trade (
      period TEXT NOT NULL, entity TEXT NOT NULL, counterparty TEXT NOT NULL, side TEXT NOT NULL,
      amount_local NUMERIC NOT NULL, currency TEXT, amount_txn NUMERIC, source TEXT,
      loaded_at TIMESTAMPTZ DEFAULT NOW(), PRIMARY KEY (period, entity, counterparty, side));
    CREATE TABLE IF NOT EXISTS consol_ic_pl (
      id BIGSERIAL PRIMARY KEY, period TEXT NOT NULL, seller TEXT NOT NULL, buyer TEXT NOT NULL,
      revenue_line TEXT NOT NULL, expense_line TEXT NOT NULL,
      amount_seller_local NUMERIC NOT NULL, amount_buyer_local NUMERIC,
      reference TEXT, source TEXT, loaded_at TIMESTAMPTZ DEFAULT NOW());
    CREATE INDEX IF NOT EXISTS idx_consol_ic_pl_period ON consol_ic_pl (period);
    CREATE TABLE IF NOT EXISTS consol_periods (
      period TEXT PRIMARY KEY, status TEXT NOT NULL DEFAULT 'open',
      prepared_by TEXT, prepared_at TIMESTAMPTZ, reviewed_by TEXT, reviewed_at TIMESTAMPTZ,
      approved_by TEXT, approved_at TIMESTAMPTZ, notes TEXT);
    CREATE TABLE IF NOT EXISTS consol_closures (
      entity TEXT NOT NULL, period TEXT NOT NULL, confirmed_by TEXT NOT NULL,
      confirmed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), note TEXT, PRIMARY KEY (entity, period));
    CREATE TABLE IF NOT EXISTS consol_checklist (
      period TEXT NOT NULL, item_no INTEGER NOT NULL, status TEXT NOT NULL,
      done_by TEXT, done_at TIMESTAMPTZ DEFAULT NOW(), note TEXT, PRIMARY KEY (period, item_no));
    CREATE TABLE IF NOT EXISTS consol_snapshots (
      id BIGSERIAL PRIMARY KEY, period TEXT NOT NULL, kind TEXT NOT NULL,
      created_by TEXT, created_at TIMESTAMPTZ DEFAULT NOW(), result JSONB NOT NULL);
    CREATE TABLE IF NOT EXISTS consol_audit (
      id BIGSERIAL PRIMARY KEY, at TIMESTAMPTZ DEFAULT NOW(), actor TEXT, action TEXT NOT NULL,
      period TEXT, detail JSONB);
  `)
  ready = true
  await seedIfNeeded()
}

async function seedIfNeeded() {
  const p = pool()
  const { rows } = await p.query(`SELECT value FROM consol_meta WHERE key = 'seed'`)
  if (rows[0]?.value?.version === SEED_VERSION) return
  const client = await p.connect()
  try {
    await client.query('BEGIN')
    await upsertMappings(seedMapping().map((m) => ({ ...m, source: 'workbook' })), 'system', client, false)
    const fx = seedFx()
    for (const [cur, byP] of Object.entries(fx)) {
      for (const [per, r] of Object.entries(byP)) {
        await client.query(
          `INSERT INTO consol_fx_rates (currency, period, closing, average, source, updated_by)
           VALUES ($1,$2,$3,$4,'workbook','system') ON CONFLICT DO NOTHING`,
          [cur, per, r.closing ?? null, r.average ?? null])
      }
    }
    for (const [e, s] of Object.entries(seedEquity())) {
      await client.query(
        `INSERT INTO consol_equity_seeds (entity, year, share_capital_myr, opening_re_myr, updated_by)
         VALUES ($1, 2026, $2, $3, 'system') ON CONFLICT DO NOTHING`, [e, s.shareCapitalMyr, s.openingRetainedEarningsMyr])
    }
    for (const j of seedJournals()) await insertJournal(j, 'system', client, true)
    await insertTbLines(seedTb(), 'workbook', client, false)
    for (const t of seedIcTrade()) {
      await client.query(
        `INSERT INTO consol_ic_trade (period, entity, counterparty, side, amount_local, source)
         VALUES ($1,$2,$3,$4,$5,'workbook') ON CONFLICT DO NOTHING`, [t.period, t.entity, t.counterparty, t.side, t.amountLocal])
    }
    await client.query(
      `INSERT INTO consol_meta (key, value) VALUES ('seed', $1)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
      [JSON.stringify({ version: SEED_VERSION, at: new Date().toISOString() })])
    await client.query('COMMIT')
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
}

// ── Trial balance ─────────────────────────────────────────────────────────────

export async function insertTbLines(lines: TbLine[], source: string, client?: PoolClient, replace = true) {
  if (!lines.length) return
  const q = client ?? pool()
  const cols = {
    entity: [] as string[], period: [] as string[], key: [] as string[], name: [] as string[], code: [] as (string | null)[],
    zid: [] as (string | null)[], ztype: [] as (string | null)[], net: [] as number[], closing: [] as number[], pre: [] as boolean[],
  }
  for (const l of lines as (TbLine & { zohoAccountId?: string; zohoAccountType?: string })[]) {
    cols.entity.push(l.entity); cols.period.push(l.period); cols.key.push(l.accountKey); cols.name.push(l.accountName)
    cols.code.push(l.accountCode ?? null); cols.zid.push(l.zohoAccountId ?? null); cols.ztype.push(l.zohoAccountType ?? null)
    cols.net.push(l.net); cols.closing.push(l.closing); cols.pre.push(!!l.preTranslated)
  }
  const conflict = replace
    ? `ON CONFLICT (entity, period, account_key) DO UPDATE SET account_name = EXCLUDED.account_name, account_code = EXCLUDED.account_code,
         zoho_account_id = EXCLUDED.zoho_account_id, zoho_account_type = EXCLUDED.zoho_account_type, net = EXCLUDED.net,
         closing = EXCLUDED.closing, pre_translated = EXCLUDED.pre_translated, source = EXCLUDED.source, loaded_at = NOW()`
    : 'ON CONFLICT DO NOTHING'
  // chunk to keep parameter arrays reasonable
  const size = 2000
  for (let i = 0; i < lines.length; i += size) {
    const sl = (a: any[]) => a.slice(i, i + size)
    await q.query(
      `INSERT INTO consol_tb_lines (entity, period, account_key, account_name, account_code, zoho_account_id, zoho_account_type, net, closing, pre_translated, source)
       SELECT *, $11::text FROM UNNEST($1::text[], $2::text[], $3::text[], $4::text[], $5::text[], $6::text[], $7::text[], $8::numeric[], $9::numeric[], $10::boolean[])
       ${conflict}`,
      [sl(cols.entity), sl(cols.period), sl(cols.key), sl(cols.name), sl(cols.code), sl(cols.zid), sl(cols.ztype), sl(cols.net), sl(cols.closing), sl(cols.pre), source])
  }
}

export async function replaceEntityPeriodTb(entity: string, period: Period, lines: TbLine[], source: string, actor: string, extra: { zohoProfitYtd?: number | null; error?: string | null } = {}) {
  const client = await pool().connect()
  try {
    await client.query('BEGIN')
    await client.query(`DELETE FROM consol_tb_lines WHERE entity = $1 AND period = $2`, [entity, period])
    await insertTbLines(lines, source, client, true)
    const closingSum = lines.reduce((s, l) => s + l.closing, 0)
    const netSum = lines.reduce((s, l) => s + l.net, 0)
    await client.query(
      `INSERT INTO consol_tb_loads (entity, period, source, loaded_by, row_count, closing_sum, net_sum, zoho_profit_ytd, error)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       ON CONFLICT (entity, period) DO UPDATE SET source = EXCLUDED.source, loaded_at = NOW(), loaded_by = EXCLUDED.loaded_by,
         row_count = EXCLUDED.row_count, closing_sum = EXCLUDED.closing_sum, net_sum = EXCLUDED.net_sum,
         zoho_profit_ytd = EXCLUDED.zoho_profit_ytd, error = EXCLUDED.error`,
      [entity, period, source, actor, lines.length, closingSum, netSum, extra.zohoProfitYtd ?? null, extra.error ?? null])
    await client.query('COMMIT')
  } catch (e) {
    await client.query('ROLLBACK'); throw e
  } finally { client.release() }
}

export async function getTbForYear(period: Period): Promise<TbLine[]> {
  const year = period.slice(0, 4)
  const { rows } = await pool().query(
    `SELECT entity, period, account_key, account_name, account_code, net, closing, pre_translated
       FROM consol_tb_lines WHERE period >= $1 AND period <= $2`,
    [`${year}-01`, period])
  return rows.map((r) => ({
    entity: r.entity, period: r.period, accountKey: r.account_key, accountName: r.account_name,
    accountCode: r.account_code, net: n(r.net), closing: n(r.closing), preTranslated: r.pre_translated,
  }))
}

export async function getTbClosing(entity: string, period: Period): Promise<Map<string, number> | null> {
  const { rows } = await pool().query(
    `SELECT account_key, closing FROM consol_tb_lines WHERE entity = $1 AND period = $2`, [entity, period])
  if (!rows.length) return null
  return new Map(rows.map((r) => [r.account_key, n(r.closing)]))
}

export async function getTbLoads(year: string) {
  const { rows } = await pool().query(
    `SELECT entity, period, source, loaded_at, loaded_by, row_count, closing_sum, net_sum, zoho_profit_ytd, error
       FROM consol_tb_loads WHERE period LIKE $1 ORDER BY period`, [`${year}-%`])
  const fromLines = await pool().query(
    `SELECT entity, period, MIN(source) AS source, COUNT(*)::int AS row_count, SUM(closing) AS closing_sum, MAX(loaded_at) AS loaded_at
       FROM consol_tb_lines WHERE period LIKE $1 GROUP BY entity, period`, [`${year}-%`])
  return { loads: rows, lines: fromLines.rows }
}

// ── Mapping ──────────────────────────────────────────────────────────────────

export async function getMappings(): Promise<AccountMapping[]> {
  const { rows } = await pool().query(`SELECT * FROM consol_account_map`)
  return rows.map((r) => ({
    entity: r.entity, accountKey: r.account_key, accountName: r.account_name, accountCode: r.account_code,
    line: r.line, counterparty: r.counterparty, schedule: r.schedule, groupingHead: r.grouping_head,
  }))
}

export async function upsertMappings(maps: (AccountMapping & { source?: string })[], actor: string, client?: PoolClient, replace = true) {
  const q = client ?? pool()
  for (const m of maps) {
    await q.query(
      `INSERT INTO consol_account_map (entity, account_key, account_name, account_code, line, counterparty, schedule, grouping_head, source, updated_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       ${replace ? `ON CONFLICT (entity, account_key) DO UPDATE SET line = EXCLUDED.line, counterparty = EXCLUDED.counterparty,
          account_name = EXCLUDED.account_name, source = EXCLUDED.source, updated_by = EXCLUDED.updated_by, updated_at = NOW()` : 'ON CONFLICT DO NOTHING'}`,
      [m.entity, m.accountKey, m.accountName, m.accountCode ?? null, m.line, m.counterparty ?? null, m.schedule ?? null, m.groupingHead ?? null, m.source ?? 'manual', actor])
  }
}

/** Accounts in loaded trial balances (any period of the year) that have no mapping. */
export async function getUnmapped(year: string) {
  const { rows } = await pool().query(
    `SELECT t.entity, t.account_key, MAX(t.account_name) AS account_name, MAX(t.account_code) AS account_code,
            MAX(t.zoho_account_type) AS zoho_account_type, SUM(ABS(t.closing)) AS weight, MAX(t.period) AS last_period
       FROM consol_tb_lines t
       LEFT JOIN consol_account_map m ON m.entity = t.entity AND m.account_key = t.account_key
      WHERE m.account_key IS NULL AND NOT t.pre_translated AND t.period LIKE $1
      GROUP BY t.entity, t.account_key ORDER BY t.entity, account_name`, [`${year}-%`])
  return rows
}

// ── FX ───────────────────────────────────────────────────────────────────────

export async function getFx(): Promise<FxTable> {
  const { rows } = await pool().query(`SELECT currency, period, closing, average FROM consol_fx_rates`)
  const t: FxTable = {}
  for (const r of rows) {
    t[r.currency] ??= {}
    t[r.currency][r.period] = { closing: r.closing == null ? undefined : n(r.closing), average: r.average == null ? undefined : n(r.average) }
  }
  return t
}

export async function getFxRows(period: Period) {
  const { rows } = await pool().query(
    `SELECT currency, period, closing, average, source, updated_by, updated_at FROM consol_fx_rates
      WHERE period = $1 OR period = $2 ORDER BY currency`, [period, `${Number(period.slice(0, 4)) - 1}-12`])
  return rows
}

export async function setFx(currency: string, period: Period, closing: number | null, average: number | null, source: string, actor: string, overwriteManual = true) {
  await pool().query(
    `INSERT INTO consol_fx_rates (currency, period, closing, average, source, updated_by)
     VALUES ($1,$2,$3,$4,$5,$6)
     ON CONFLICT (currency, period) DO UPDATE SET
       closing = COALESCE(EXCLUDED.closing, consol_fx_rates.closing),
       average = COALESCE(EXCLUDED.average, consol_fx_rates.average),
       source = EXCLUDED.source, updated_by = EXCLUDED.updated_by, updated_at = NOW()
     ${overwriteManual ? '' : `WHERE consol_fx_rates.source NOT IN ('manual', 'workbook')`}`,
    [currency, period, closing, average, source, actor])
}

// ── Equity seeds ─────────────────────────────────────────────────────────────

export async function getEquitySeeds(year: number): Promise<Record<string, EquitySeed>> {
  const { rows } = await pool().query(`SELECT * FROM consol_equity_seeds WHERE year = $1`, [year])
  return Object.fromEntries(rows.map((r) => [r.entity, { shareCapitalMyr: n(r.share_capital_myr), openingRetainedEarningsMyr: n(r.opening_re_myr) }]))
}

export async function setEquitySeed(entity: string, year: number, sc: number, re: number, actor: string) {
  await pool().query(
    `INSERT INTO consol_equity_seeds (entity, year, share_capital_myr, opening_re_myr, updated_by) VALUES ($1,$2,$3,$4,$5)
     ON CONFLICT (entity, year) DO UPDATE SET share_capital_myr = EXCLUDED.share_capital_myr, opening_re_myr = EXCLUDED.opening_re_myr,
       updated_by = EXCLUDED.updated_by, updated_at = NOW()`, [entity, year, sc, re, actor])
}

// ── Journals ─────────────────────────────────────────────────────────────────

export async function getJournals(year: string): Promise<Journal[]> {
  const { rows } = await pool().query(
    `SELECT * FROM consol_journals WHERE period LIKE $1 ORDER BY period, created_at`, [`${year}-%`])
  return rows.map((r) => ({
    id: r.id, kind: r.kind, period: r.period, entity: r.entity, description: r.description,
    lines: (r.lines as any[]).map((l) => ({ line: l.line, amount: Number(l.amount), counterparty: l.counterparty ?? null })),
    source: r.source, createdBy: r.created_by,
  }))
}

export async function insertJournal(j: Journal, actor: string, client?: PoolClient, ignoreConflict = false) {
  const q = client ?? pool()
  await q.query(
    `INSERT INTO consol_journals (id, kind, period, entity, description, lines, source, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ${ignoreConflict ? 'ON CONFLICT DO NOTHING' : ''}`,
    [j.id, j.kind, j.period, j.entity ?? null, j.description, JSON.stringify(j.lines), j.source ?? 'manual', actor])
}

export async function deleteJournal(id: string) {
  await pool().query(`DELETE FROM consol_journals WHERE id = $1`, [id])
}

// ── Intercompany ─────────────────────────────────────────────────────────────

export async function getIcTrade(period: Period): Promise<IcTradeBalance[]> {
  const { rows } = await pool().query(`SELECT * FROM consol_ic_trade WHERE period = $1`, [period])
  return rows.map((r) => ({
    period: r.period, entity: r.entity, counterparty: r.counterparty, side: r.side,
    amountLocal: n(r.amount_local), currency: r.currency, amountTxn: r.amount_txn == null ? undefined : n(r.amount_txn), source: r.source,
  }))
}

export async function replaceIcTrade(period: Period, entity: string | null, rows: IcTradeBalance[], source: string) {
  const client = await pool().connect()
  try {
    await client.query('BEGIN')
    if (entity) await client.query(`DELETE FROM consol_ic_trade WHERE period = $1 AND entity = $2`, [period, entity])
    else await client.query(`DELETE FROM consol_ic_trade WHERE period = $1`, [period])
    for (const t of rows) {
      await client.query(
        `INSERT INTO consol_ic_trade (period, entity, counterparty, side, amount_local, currency, amount_txn, source)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         ON CONFLICT (period, entity, counterparty, side) DO UPDATE SET amount_local = consol_ic_trade.amount_local + EXCLUDED.amount_local`,
        [period, t.entity, t.counterparty, t.side, Math.abs(t.amountLocal), t.currency ?? null, t.amountTxn ?? null, source])
    }
    await client.query('COMMIT')
  } catch (e) { await client.query('ROLLBACK'); throw e } finally { client.release() }
}

export async function getIcPl(period: Period): Promise<IcPlLine[]> {
  const year = period.slice(0, 4)
  const { rows } = await pool().query(
    `SELECT * FROM consol_ic_pl WHERE period >= $1 AND period <= $2`, [`${year}-01`, period])
  return rows.map((r) => ({
    period: r.period, seller: r.seller, buyer: r.buyer, revenueLine: r.revenue_line, expenseLine: r.expense_line,
    amountSellerLocal: n(r.amount_seller_local), amountBuyerLocal: r.amount_buyer_local == null ? null : n(r.amount_buyer_local),
    reference: r.reference, source: r.source,
  }))
}

export async function replaceIcPl(period: Period, seller: string | null, rows: IcPlLine[], source: string) {
  const client = await pool().connect()
  try {
    await client.query('BEGIN')
    if (seller) await client.query(`DELETE FROM consol_ic_pl WHERE period = $1 AND seller = $2`, [period, seller])
    else await client.query(`DELETE FROM consol_ic_pl WHERE period = $1`, [period])
    for (const x of rows) {
      await client.query(
        `INSERT INTO consol_ic_pl (period, seller, buyer, revenue_line, expense_line, amount_seller_local, amount_buyer_local, reference, source)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [period, x.seller, x.buyer, x.revenueLine, x.expenseLine, x.amountSellerLocal, x.amountBuyerLocal ?? null, x.reference ?? null, source])
    }
    await client.query('COMMIT')
  } catch (e) { await client.query('ROLLBACK'); throw e } finally { client.release() }
}

// ── Workflow ─────────────────────────────────────────────────────────────────

export interface PeriodState {
  period: string; status: 'open' | 'prepared' | 'reviewed' | 'approved'
  prepared_by?: string; prepared_at?: string; reviewed_by?: string; reviewed_at?: string
  approved_by?: string; approved_at?: string; notes?: string
}

export async function getPeriodState(period: Period): Promise<PeriodState> {
  const { rows } = await pool().query(`SELECT * FROM consol_periods WHERE period = $1`, [period])
  return rows[0] ?? { period, status: 'open' }
}

export async function setPeriodState(s: PeriodState) {
  await pool().query(
    `INSERT INTO consol_periods (period, status, prepared_by, prepared_at, reviewed_by, reviewed_at, approved_by, approved_at, notes)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
     ON CONFLICT (period) DO UPDATE SET status = EXCLUDED.status, prepared_by = EXCLUDED.prepared_by, prepared_at = EXCLUDED.prepared_at,
       reviewed_by = EXCLUDED.reviewed_by, reviewed_at = EXCLUDED.reviewed_at, approved_by = EXCLUDED.approved_by,
       approved_at = EXCLUDED.approved_at, notes = EXCLUDED.notes`,
    [s.period, s.status, s.prepared_by ?? null, s.prepared_at ?? null, s.reviewed_by ?? null, s.reviewed_at ?? null, s.approved_by ?? null, s.approved_at ?? null, s.notes ?? null])
}

export async function assertPeriodOpen(period: Period) {
  const s = await getPeriodState(period)
  if (s.status === 'approved') throw new LockedError(`${period} is approved and locked — reopen it before changing data`)
}

export class LockedError extends Error {}

export async function getClosures(period: Period) {
  const { rows } = await pool().query(`SELECT * FROM consol_closures WHERE period = $1`, [period])
  return rows
}

export async function setClosure(entity: string, period: Period, actor: string, note: string | null, confirmed: boolean) {
  if (confirmed) {
    await pool().query(
      `INSERT INTO consol_closures (entity, period, confirmed_by, note) VALUES ($1,$2,$3,$4)
       ON CONFLICT (entity, period) DO UPDATE SET confirmed_by = EXCLUDED.confirmed_by, confirmed_at = NOW(), note = EXCLUDED.note`,
      [entity, period, actor, note])
  } else {
    await pool().query(`DELETE FROM consol_closures WHERE entity = $1 AND period = $2`, [entity, period])
  }
}

export async function getChecklistState(period: Period) {
  const { rows } = await pool().query(`SELECT * FROM consol_checklist WHERE period = $1`, [period])
  return rows
}

export async function setChecklistItem(period: Period, itemNo: number, status: string, actor: string, note: string | null) {
  await pool().query(
    `INSERT INTO consol_checklist (period, item_no, status, done_by, note) VALUES ($1,$2,$3,$4,$5)
     ON CONFLICT (period, item_no) DO UPDATE SET status = EXCLUDED.status, done_by = EXCLUDED.done_by, done_at = NOW(), note = EXCLUDED.note`,
    [period, itemNo, status, actor, note])
}

export async function saveSnapshot(period: Period, kind: string, actor: string, result: unknown) {
  await pool().query(`INSERT INTO consol_snapshots (period, kind, created_by, result) VALUES ($1,$2,$3,$4)`,
    [period, kind, actor, JSON.stringify(result)])
}

export async function getLatestSnapshot(period: Period, kind = 'approved') {
  const { rows } = await pool().query(
    `SELECT * FROM consol_snapshots WHERE period = $1 AND kind = $2 ORDER BY created_at DESC LIMIT 1`, [period, kind])
  return rows[0] ?? null
}

export async function audit(actor: string, action: string, period: string | null, detail: unknown) {
  try {
    await pool().query(`INSERT INTO consol_audit (actor, action, period, detail) VALUES ($1,$2,$3,$4)`,
      [actor, action, period, JSON.stringify(detail ?? null)])
  } catch (e) { console.warn('[consol] audit write failed', e) }
}

export async function getAudit(period: Period, limit = 100) {
  const { rows } = await pool().query(
    `SELECT * FROM consol_audit WHERE period = $1 OR period IS NULL ORDER BY at DESC LIMIT $2`, [period, limit])
  return rows
}
