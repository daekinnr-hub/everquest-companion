// shared/spellVendorUpdates.ts — THE OWNER'S WIKI WORK LIST of spell vendors (owner, 2026-12-08: "based on
// what's at the vendors you can help me do updates"; coordinator: a batch list grouped by merchant then spell,
// Kunark 51+ first). Every (spell, merchant) the player's log saw quote or sell the scroll (`spellVendors`) that
// the spell's wiki page does not list (`spellSource.ts missingWikiVendors`), as one entry with the text to paste
// into that page's `|where_to_obtain`: the `{{SpellWhereRow` alone when the page already has a table, else the
// `{{SpellWhereTable|` around it. A spell with no wiki page is not here (the Gaps tab's Spells rows own those).
// A pair with no evidence of standing stock (`spellVendorStock.ts`: seen once, may be a player's resell; owner,
// 2026-12-08: "sometimes i click on an item and don't realize it's a player sold item into the vendor, so we
// have to be careful") is left out unless `showSeenOnce`, and then marked `seenOnce`. Pure, relative imports.

import type { UnlockSpell } from './levelUnlocks'
import { mobKey } from './mobKey'
import { missingWikiVendors, spellNameKey, spellSourceOf, spellWhereRowText } from './spellSource'
import { baseLevelOf } from './spellRankLevel'
import type { JudgedVendorRow } from './spellVendors'

export interface SpellVendorUpdate {
  /** the Done mark's key: the spell's and the merchant's keys */
  key: string
  /** the spell page's title */
  spell: string
  /** the lowest level a class gains it at, as the scroll states it (before the player's own rank lowered it) */
  level?: number
  /** a level 51+ or Kunark-era spell: listed first */
  kunark: boolean
  merchant: string
  zone?: string
  copper?: number
  /** what to paste into the page's `where_to_obtain` */
  text: string
  /** no evidence it is the merchant's stock: seen once, may be a player's resell */
  seenOnce: boolean
}

export interface SpellVendorGroup {
  merchant: string
  zone?: string
  /** how many of its entries are Kunark 51+ */
  kunark: number
  updates: SpellVendorUpdate[]
}

/** The list, and its counts for the heading. */
export interface SpellVendorList {
  groups: SpellVendorGroup[]
  total: number
  kunark: number
  /** the seen-once entries not marked Done, shown or not: the Show seen-once chip's count */
  seenOnce: number
  /** the entries marked Done that Show done brings back, shown or not (the seen-once rule still applies): its chip's
   *  count (owner, 2026-12-15: nothing is hidden without a way back) */
  done: number
}

/** The lowest level a class gains a spell at, as the scroll STATES it: a vendor sells the scroll at its own level,
 *  whatever rank the player's copy is at. Undefined for no spell or no class level. */
export const lowestStatedLevel = (s: UnlockSpell | undefined): number | undefined =>
  s === undefined || s.at.length === 0 ? undefined : Math.min(...s.at.map((p) => baseLevelOf(p)))

export const spellVendorUpdateKey = (spell: string, merchant: string): string => `${spellNameKey(spell)}@${mobKey(merchant)}`

/** One spell's missing vendors as entries. */
function updatesOf(s: UnlockSpell, seen: readonly JudgedVendorRow[], wikiZone?: (raw: string) => string): SpellVendorUpdate[] {
  const level = lowestStatedLevel(s)
  const kunark = (level ?? 0) > 50 || s.eraTag === 'Kunark'
  const hasTable = (s.obtain?.vendors?.length ?? 0) > 0
  return missingWikiVendors(spellSourceOf(s.obtain, seen), true).map((v) => {
    const row = spellWhereRowText(v, wikiZone)
    return {
      key: spellVendorUpdateKey(s.name, v.merchant),
      spell: s.name,
      ...(level !== undefined ? { level } : {}),
      kunark,
      merchant: v.merchant,
      ...(v.zone !== undefined ? { zone: v.zone } : {}),
      ...(v.copper !== undefined ? { copper: v.copper } : {}),
      text: hasTable ? row : `{{SpellWhereTable|\n${row}\n}}`,
      seenOnce: !v.standing
    }
  })
}

const byEntry = (a: SpellVendorUpdate, b: SpellVendorUpdate): number =>
  Number(b.kunark) - Number(a.kunark) || (b.level ?? 0) - (a.level ?? 0) || a.spell.localeCompare(b.spell)

const byGroup = (a: SpellVendorGroup, b: SpellVendorGroup): number =>
  b.kunark - a.kunark || b.updates.length - a.updates.length || a.merchant.localeCompare(b.merchant)

interface ListOpts {
  done?: ReadonlySet<string>
  showDone?: boolean
  showSeenOnce?: boolean
  wikiZone?: (raw: string) => string
}

/** Every missing entry, one per spell page, the Done ones too. */
function allUpdates(spells: readonly UnlockSpell[], seen: ReadonlyMap<string, JudgedVendorRow[]>, opts: ListOpts): SpellVendorUpdate[] {
  const out: SpellVendorUpdate[] = []
  const pages = new Set<string>()
  for (const s of spells) {
    const rows = seen.get(spellNameKey(s.name))
    if (rows === undefined || pages.has(spellNameKey(s.name))) continue
    pages.add(spellNameKey(s.name))
    out.push(...updatesOf(s, rows, opts.wikiZone))
  }
  return out
}

/**
 * Every missing (spell, merchant), grouped by merchant: merchants with Kunark 51+ entries first, then the
 * biggest; inside one, Kunark 51+ first, then the highest level, then A to Z. `done` (Done-mark keys) are left
 * out unless `showDone`, seen-once entries unless `showSeenOnce`. One entry per spell page: two catalog rows
 * under one name are one page. `seen` is judged (`spellVendorStock.ts judgedVendorRowsBySpell`); an unjudged
 * row is seen once.
 */
export function spellVendorUpdates(spells: readonly UnlockSpell[], seen: ReadonlyMap<string, JudgedVendorRow[]>, opts: ListOpts = {}): SpellVendorList {
  const groups = new Map<string, SpellVendorGroup>()
  const isDone = (u: SpellVendorUpdate): boolean => opts.done?.has(u.key) === true
  const every = allUpdates(spells, seen, opts)
  const all = opts.showDone === true ? every : every.filter((u) => !isDone(u))
  const seenOnce = every.filter((u) => u.seenOnce && !isDone(u)).length
  const done = every.filter((u) => isDone(u) && (!u.seenOnce || opts.showSeenOnce === true)).length
  for (const u of all) {
    if (u.seenOnce && opts.showSeenOnce !== true) continue
    const g = groups.get(mobKey(u.merchant)) ?? { merchant: u.merchant, ...(u.zone !== undefined ? { zone: u.zone } : {}), kunark: 0, updates: [] }
    g.updates.push(u)
    if (u.kunark) g.kunark++
    groups.set(mobKey(u.merchant), g)
  }
  const out = [...groups.values()]
  let total = 0
  let kunark = 0
  for (const g of out) {
    g.updates.sort(byEntry)
    total += g.updates.length
    kunark += g.kunark
  }
  return { groups: out.sort(byGroup), total, kunark, seenOnce, done }
}
