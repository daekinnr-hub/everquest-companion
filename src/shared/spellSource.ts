// shared/spellSource.ts — WHERE A SPELL COMES FROM: the wiki's own vendor rows and the player's log (owner,
// 2026-12-08, Kunark launch: players keep asking which level 51+ spells are sold and where, and which only
// drop; requirements spell-upgrades.md).
//
// TWO SOURCES, NEVER MIXED UP:
//   * THE WIKI, read at scrape time off the spell page's `|where_to_obtain` (`spellObtainOf`, called by
//     scripts/scrape-spells.ts into spells.json `obtain`): one `{{SpellWhereRow | [[Zone]] | [[Vendor]] |
//     place | (loc) }}` (or `SpellWhereRowB`) per vendor, 1,899 rows on 471 cached pages; and the plain text
//     beside them: "Kunark Level 50+ Mob Drop", "Drops from ..." is a drop, "obtained via a quest" a quest.
//   * THE LOG, the `spellVendors` module (shared/spellVendors.ts): a merchant the player saw quote or sell
//     the scroll, with the zone and the player's own price, marked "seen by you" on screen. A merchant also
//     lists what players sold it, so a log seller is STANDING STOCK only on evidence (`spellVendorStock.ts`)
//     or when the page lists it; otherwise it is "seen once: may be a player resell" (owner, 2026-12-08).
//
// THE VERDICT (`spellSourceOf`): sold when either side names a vendor; "drop only" when the wiki says it
// drops and no vendor is known from either side; quest when the wiki says so and nothing else; else unknown.
// A vendor the log saw that the spell page does not list is what the wiki help offers to add
// (`missingWikiVendors`, `spellWhereRowText`). Pure, relative imports.

import { wikiZoneLink } from './gapWikiZone'
import { mobKey } from './mobKey'
import { copperText, scrollSpellName, type JudgedVendorRow, type SpellVendorRow, type StockEvidence } from './spellVendors'

/** One vendor row of a spell page's `where_to_obtain`: the zone and vendor link titles. The row's place and
 *  loc cells are not kept (no screen reads them, and the vendor's own page states its spawn point). */
export interface SpellObtainVendor {
  zone: string
  vendor: string
}

/** What the wiki's spell page says about getting the spell. Every field absent when the page says nothing. */
export interface SpellObtain {
  vendors?: SpellObtainVendor[]
  /** the page says it drops (`Mob Drop`, `Drops from`) */
  drop?: true
  /** the page says a quest gives it */
  quest?: true
}

/** Splits `s` on `|` outside `[[ ]]` and `{{ }}`. */
function cells(s: string): string[] {
  const out: string[] = []
  let depth = 0
  let cur = ''
  for (let i = 0; i < s.length; i++) {
    const two = s.slice(i, i + 2)
    if (two === '[[' || two === '{{') {
      depth++
      cur += two
      i++
    } else if ((two === ']]' || two === '}}') && depth > 0) {
      depth--
      cur += two
      i++
    } else if (s[i] === '|' && depth === 0) {
      out.push(cur)
      cur = ''
    } else cur += s[i]
  }
  out.push(cur)
  return out.map((c) => c.trim())
}

/** `[[Neriak|Neriak - 3rd Gate]]` → `Neriak`; plain text as it is; `''` when there is nothing. */
function linkTitle(cell: string): string {
  const m = /\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/.exec(cell)
  return (m?.[1] ?? cell.replace(/<[^>]+>/g, '')).trim()
}

/** The `SpellWhereRow` rows of a field, each read; the rest of the text with the rows cut out. */
function whereRows(field: string): { vendors: SpellObtainVendor[]; rest: string } {
  const vendors: SpellObtainVendor[] = []
  let rest = field
  for (const m of field.matchAll(/\{\{\s*SpellWhereRow[A-Za-z]*\s*\|([\s\S]*?)\}\}/g)) {
    rest = rest.replace(m[0], ' ')
    const v = whereRow(m[1])
    if (v !== null) vendors.push(v)
  }
  return { vendors, rest }
}

/** One row's cells → its vendor; null for a struck vendor (`<s>[[X]]</s>`: no longer sells it) or an empty cell. */
function whereRow(body: string): SpellObtainVendor | null {
  if (/<s>/i.test(body)) return null
  const [zoneCell = '', vendorCell = ''] = cells(body)
  const zone = linkTitle(zoneCell)
  const vendor = linkTitle(vendorCell)
  if (zone === '' || vendor === '') return null
  return { zone, vendor }
}

/** The spell page's `where_to_obtain` field → what it says; undefined when it says nothing we read. */
export function spellObtainOf(field: string | undefined): SpellObtain | undefined {
  if (field === undefined || field.trim() === '') return undefined
  const { vendors, rest } = whereRows(field)
  // The text beside the rows; the `==Related Quests==` heading some pages run into the field is no statement.
  const text = rest.replace(/==\s*Related Quests\s*==[\s\S]*$/i, '')
  const drop = /\bmob drop|\bdrops? from\b|\bdropped by\b/i.test(text)
  const quest = /\bquests?\b/i.test(text)
  if (vendors.length === 0 && !drop && !quest) return undefined
  return { ...(vendors.length ? { vendors } : {}), ...(drop ? { drop: true } : {}), ...(quest ? { quest: true } : {}) }
}

/** One place a spell is sold, from the wiki or the player's log. */
export interface SpellSeller {
  merchant: string
  zone?: string
  /** the player's own price per one, from the log */
  copper?: number
  /** the log showed it (a quote or a purchase) */
  seen: boolean
  /** the spell page lists it */
  onWiki: boolean
  /** the newest time the log showed it */
  lastAt?: number
  /** the merchant's standing stock: the page lists it, or the log's evidence says so (`spellVendorStock.ts`);
   *  false = seen once by the player, may be a player's resell */
  standing: boolean
  /** why it is standing stock: the wiki page, or the log's evidence */
  evidence?: StockEvidence | 'wiki'
}

/** `gone`: the game took the spell out of play (`UnlockSpell.withdrawn`, 2026-12-15 Conjure Corpse): nothing sells,
 *  drops or makes it any more, whatever the wiki's page or an old log sighting says. */
export type SpellSourceKind = 'sold' | 'drop' | 'quest' | 'unknown' | 'gone'

export interface SpellSource {
  kind: SpellSourceKind
  /** every seller: the log's standing ones (newest sighting first), the wiki's in page order, then the log's
   *  seen-once ones (newest first) */
  sellers: SpellSeller[]
}

/**
 * A spell name as both sides are matched on, by rule, never a hand list: lower-cased; every quote mark dropped
 * (the log's backtick, a curly quote, a missing apostrophe: `Fire Spiral of Al`Kabor` / `Al'Kabor`, `Garrisons` /
 * `Garrison's`, `Elnericks` / `Elnerick's`); a word `vs` or `vs.` read as `versus` (`Invisibility vs. Undead`);
 * then everything but letters and digits dropped (`Illusion: Half Elf` / `Half-Elf`, `Drybone` / `Dry Bone`).
 * Measured on the owner's log 2026-12-08: 27 scroll names missed the catalog, 16 match after this; the rest are
 * other words (`Reconstitute` / `Reconstitution`) or spells with no wiki page (`Zephyr: Karana`).
 */
export function spellNameKey(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[`'’´]/g, '')
    .replace(/\bvs\b\.?/g, 'versus')
    .replace(/[^a-z0-9]+/g, '')
}

/** The log's rows grouped by `spellNameKey`: built once per module move, read per spell. */
export function vendorRowsBySpell<T extends SpellVendorRow>(rows: readonly T[]): Map<string, T[]> {
  const out = new Map<string, T[]>()
  for (const r of rows) {
    const name = scrollSpellName(r.item)
    if (name === null) continue
    const key = spellNameKey(name)
    const list = out.get(key)
    if (list === undefined) out.set(key, [r])
    else list.push(r)
  }
  return out
}

/** Two rows of one merchant (two spellings of the scroll): the standing one, else the newer. */
function betterRow(r: JudgedVendorRow, had: JudgedVendorRow): boolean {
  const rs = r.standing !== undefined
  return rs !== (had.standing !== undefined) ? rs : r.lastAt > had.lastAt
}

/** One log row as a seller: standing when the page lists the merchant or the row's verdict says so. */
function loggedSeller(r: JudgedVendorRow, onWiki: boolean): SpellSeller {
  const evidence = onWiki ? 'wiki' : r.standing
  return {
    merchant: r.merchant,
    ...(r.zone !== undefined ? { zone: r.zone } : {}),
    ...(r.copper !== undefined ? { copper: r.copper } : {}),
    seen: true,
    onWiki,
    lastAt: r.lastAt,
    standing: evidence !== undefined,
    ...(evidence !== undefined ? { evidence } : {})
  }
}

/**
 * A spell's source from the wiki's `obtain` and the log's rows for that spell (judged by
 * `spellVendorStock.ts judgeSpellVendors`; an unjudged row is seen once). Sold when a standing seller is known;
 * a spell whose only sellers are seen-once log rows keeps the wiki's word (drop, quest) and lists them, else is
 * sold, marked unconfirmed by `spellSourceText`.
 */
export function spellSourceOf(obtain: SpellObtain | undefined, seen: readonly JudgedVendorRow[] = []): SpellSource {
  const wiki = obtain?.vendors ?? []
  const wikiKeys = new Set(wiki.map((v) => mobKey(v.vendor)))
  const byMerchant = new Map<string, JudgedVendorRow>()
  for (const r of seen) {
    const k = mobKey(r.merchant)
    const had = byMerchant.get(k)
    if (had === undefined || betterRow(r, had)) byMerchant.set(k, r)
  }
  const logged: SpellSeller[] = [...byMerchant.entries()].sort((a, b) => b[1].lastAt - a[1].lastAt).map(([k, r]) => loggedSeller(r, wikiKeys.has(k)))
  const fromWiki: SpellSeller[] = wiki
    .filter((v) => !byMerchant.has(mobKey(v.vendor)))
    .map((v) => ({ merchant: v.vendor, zone: v.zone, seen: false, onWiki: true, standing: true, evidence: 'wiki' as const }))
  const sellers = [...logged.filter((s) => s.standing), ...fromWiki, ...logged.filter((s) => !s.standing)]
  const fallback: SpellSourceKind = obtain?.drop === true ? 'drop' : obtain?.quest === true ? 'quest' : sellers.length > 0 ? 'sold' : 'unknown'
  return { kind: sellers.some((s) => s.standing) ? 'sold' : fallback, sellers }
}

/** A spell's source as the app shows it: `gone` for a spell the game took out of play, else `spellSourceOf`. */
export function spellSourceOfSpell(spell: { obtain?: SpellObtain; withdrawn?: true } | undefined, seen: readonly JudgedVendorRow[] = []): SpellSource {
  return spell?.withdrawn === true ? { kind: 'gone', sellers: [] } : spellSourceOf(spell?.obtain, seen)
}

/** A spell of the unlock data by name (`spellNameKey`), the offers first, then the spells the game took out of play. */
export function findUnlockSpell<T extends { name: string }>(data: { spells: readonly T[]; withdrawn?: readonly T[] }, name: string): T | undefined {
  const key = spellNameKey(name)
  return data.spells.find((s) => spellNameKey(s.name) === key) ?? data.withdrawn?.find((s) => spellNameKey(s.name) === key)
}

/** How a seller is known, for its line and hover: the wiki, the log on evidence, or the log once. */
export function spellSellerFromText(s: SpellSeller): string {
  if (!s.seen) return 'the wiki'
  if (s.onWiki) return 'seen by you, on the wiki'
  if (s.standing) return 'seen by you, not on the wiki page'
  return 'seen once by you: may be a player resell, not on the wiki page'
}

/**
 * The one-line text a spell row shows: `Sold by X (Zone), 36p 6g 4s (seen by you)`, `Drop only`, `Quest`,
 * `Unknown`; a seller seen once is never "sold by": `Seen once at X (Zone), 4s 1c: may be a player resell`, or
 * after the wiki's word, `Drop only (seen once at X: may be a player resell)`.
 */
export function spellSourceText(src: SpellSource): string {
  const first = src.sellers.at(0)
  const once = first !== undefined && !first.standing ? ` (seen once at ${first.merchant}: may be a player resell)` : ''
  if (src.kind === 'gone') return 'No longer obtainable'
  if (src.kind === 'drop') return `Drop only${once}`
  if (src.kind === 'quest') return `Quest${once}`
  if (src.kind === 'unknown' || first === undefined) return 'Unknown'
  const where = first.zone !== undefined ? ` (${first.zone})` : ''
  const price = first.copper !== undefined ? `, ${copperText(first.copper)}` : ''
  const more = src.sellers.length > 1 ? ` +${src.sellers.length - 1} more` : ''
  if (!first.standing) return `Seen once at ${first.merchant}${where}${price}: may be a player resell${more}`
  const seen = first.seen ? ' (seen by you)' : ''
  return `Sold by ${first.merchant}${where}${price}${seen}${more}`
}

/** The sellers the log saw that the spell page does not list: what the wiki help offers to add. A seen-once
 *  seller (a player's resell, maybe) only when `seenOnce`; the spell page's paste text leaves them out. */
export function missingWikiVendors(src: SpellSource, seenOnce = false): SpellSeller[] {
  return src.sellers.filter((s) => s.seen && !s.onWiki && (seenOnce || s.standing))
}

/**
 * One `where_to_obtain` row for a vendor the log saw, in the page's own layout
 * (`{{SpellWhereRow  | [[Zone]] | [[Vendor]] | place | (loc) }}`). The place and the loc are left blank: the
 * log names neither; the player fills them in from the game, or the vendor's page states its spawn point.
 * `wikiZone` turns the log's zone into the wiki's spelling (`gapWikiZone.ts wikiZoneNamer`); without one the
 * log's name is used as it is.
 */
export function spellWhereRowText(seller: SpellSeller, wikiZone: (raw: string) => string = (z) => z): string {
  const zone = seller.zone !== undefined ? wikiZoneLink(wikiZone(seller.zone)) : '[[?]]'
  return `{{SpellWhereRow  | ${zone} | [[${seller.merchant}]] |  |  }}`
}

/**
 * What to paste into the spell page's `|where_to_obtain` for the vendors the log saw that it lacks: the rows
 * alone when the page already has a `{{SpellWhereTable|`, else the table around them (WIKI.md, the page's own
 * layout). Empty when nothing is missing.
 */
export function spellWhereAddText(src: SpellSource, pageHasTable: boolean, wikiZone?: (raw: string) => string): string {
  const rows = missingWikiVendors(src).map((s) => spellWhereRowText(s, wikiZone))
  if (rows.length === 0) return ''
  return pageHasTable ? rows.join('\n') : ['{{SpellWhereTable|', ...rows, '}}'].join('\n')
}
