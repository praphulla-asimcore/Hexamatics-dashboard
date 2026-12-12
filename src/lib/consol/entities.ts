import type { ConsolEntity, ApprovedDifference } from './types'

/**
 * Entity master for the group consolidation. Column order follows the
 * consolidation workbook (Consolidated BS Region wise-AE.).
 *
 * Zoho org ids match src/lib/orgs.ts. Dormant / disposed entities that are not
 * in Zoho are loaded by CSV upload.
 */
export const CONSOL_ENTITIES: ConsolEntity[] = [
  { code: 'HSSB',   name: 'Hexamatics Servcomm Sdn Bhd',        currency: 'MYR', country: 'MY', region: 'Malaysia',    zohoOrgId: '762447369', source: 'zoho',   status: 'active',   ownership: 1, isParent: true },
  { code: 'HCSSB',  name: 'Hexa Consulting Services Sdn Bhd',   currency: 'MYR', country: 'MY', region: 'Malaysia',    zohoOrgId: '897668064', source: 'zoho',   status: 'active',   ownership: 1 },
  { code: 'HexaHR', name: 'HexaHR Sdn Bhd',                     currency: 'MYR', country: 'MY', region: 'Malaysia',    zohoOrgId: '883796614', source: 'zoho',   status: 'active',   ownership: 0.51 },
  { code: 'HSPL',   name: 'Hexamatics Singapore Pte Ltd',       currency: 'SGD', country: 'SG', region: 'Singapore',   zohoOrgId: '753289306', source: 'zoho',   status: 'active',   ownership: 1 },
  { code: 'HCI',    name: 'Hexamatics Consulting Inc',          currency: 'PHP', country: 'PH', region: 'Philippines', zohoOrgId: '768663054', source: 'zoho',   status: 'active',   ownership: 1 },
  { code: 'HMCL',   name: 'Hexamatics Myanmar Co Ltd',          currency: 'MMK', country: 'MM', region: 'Myanmar',     zohoOrgId: '768663052', source: 'zoho',   status: 'active',   ownership: 1 },
  { code: 'PTHIT',  name: 'PT Hexamatics Info Tech',            currency: 'IDR', country: 'ID', region: 'Indonesia',   zohoOrgId: '768662733', source: 'zoho',   status: 'active',   ownership: 0.98 },
  { code: 'HBL',    name: 'Hexamatics Bangladesh Ltd',          currency: 'BDT', country: 'BD', region: 'Bangladesh',  source: 'upload', status: 'disposed', ownership: 0.99, consolidatedTo: '2026-01' },
  { code: 'HNPL',   name: 'Hexamatics Nepal Pvt Ltd',           currency: 'NPR', country: 'NP', region: 'Nepal',       zohoOrgId: '804163623', source: 'zoho',   status: 'active',   ownership: 1 },
  { code: 'HACL',   name: 'Hexamatics Asia Co Ltd',             currency: 'VND', country: 'VN', region: 'Vietnam',     source: 'upload', status: 'dormant',  ownership: 1 },
  { code: 'HLL',    name: 'Hexamatics Lanka Ltd',               currency: 'LKR', country: 'LK', region: 'Sri Lanka',   source: 'upload', status: 'dormant',  ownership: 1 },
  { code: 'HTPL',   name: 'Hexamatics Taiwan Pvt Ltd',          currency: 'TWD', country: 'TW', region: 'Taiwan',      source: 'upload', status: 'dormant',  ownership: 1 },
]

export const CONSOL_ENTITY_MAP: Record<string, ConsolEntity> =
  Object.fromEntries(CONSOL_ENTITIES.map((e) => [e.code, e]))

/** Differences between counterparties that the SOP has approved. */
export const APPROVED_IC_DIFFERENCES: ApprovedDifference[] = [
  { a: 'HSSB', b: 'HCSSB', currency: 'MYR', amount: 208,  note: 'Expected credit loss recognised by HSSB only' },
  { a: 'HSPL', b: 'HCI',   currency: 'SGD', amount: 1891.82, note: 'One invoice recorded in different currencies (USD 1,400 / SGD 1,891.82)' },
]

/**
 * Resolves an intercompany counterparty from an account schedule, account
 * name or Zoho contact name. Returns the entity code, or null.
 */
export function resolveCounterparty(text: string | null | undefined): string | null {
  if (!text) return null
  const n = text.toLowerCase()
  if (n.includes('servcomm')) return 'HSSB'
  if (n.includes('consulting services')) return 'HCSSB'
  if (n.includes('hexahr') || n.includes('hexa hr')) return 'HexaHR'
  if (n.includes('singapore')) return 'HSPL'
  if (n.includes('consulting inc')) return 'HCI'
  if (n.includes('myanmar')) return 'HMCL'
  if (n.includes('info tech') || n.includes('infotech')) return 'PTHIT'
  if (n.includes('bangladesh')) return 'HBL'
  if (n.includes('nepal')) return 'HNPL'
  if (n.includes('hexamatics asia')) return 'HACL'
  if (n.includes('lanka')) return 'HLL'
  if (n.includes('taiwan')) return 'HTPL'
  return null
}

/**
 * Group company named by a Zoho customer / vendor. Stricter than
 * resolveCounterparty: the contact must also mention Hexa, so outside
 * customers such as "ABC Singapore Pte Ltd" are not taken for HSPL.
 */
export function resolveGroupContact(name: string | null | undefined): string | null {
  if (!name || !/hexa/i.test(name)) return null
  return resolveCounterparty(name)
}

export function entityInScope(e: ConsolEntity, period: string): boolean {
  if (e.consolidatedFrom && period < e.consolidatedFrom) return false
  if (e.consolidatedTo && period > e.consolidatedTo) return false
  return true
}
