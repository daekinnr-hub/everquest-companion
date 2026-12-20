// lootSavedSearch.ts — a saved loot search: part of an item name, a zone, part of a mob name.
// The settings an Overview "Loot search" widget stores, and what it draws: how many matching items
// you have looted, and the newest few. Pure.
//
// Plan Phase 2 (plans/2026-11-27-overview-widgets.md): "Loot filtered to one zone". The Recent
// drops card shows everything; this widget follows one item, one zone or one mob, so a farmer can
// keep "Bone Chips" or "everything in Crushbone" in view. A destroy is not a drop (as on Recent
// drops), and stacks count by their size.
//
// SEVERAL ITEM WORDS (fork PR #24, requirements/loot-search.md): `item` is the text left in the
// search box and `terms` the words made chips, combined by `mode` (shared/searchTerms.ts). Both are
// absent on a search saved before them, and on one with no chips, so such a search stores, loads
// and matches exactly as it always did.

import type { LootEvent } from './types'
import { isDestroyed } from './lootDisposition'
import { zoneBaseName, zoneKey } from './zones'
import { matchWords, readMatchMode, readTerms, searchWords, type MatchMode, type NameMatch, type TermSearch } from './searchTerms'

export interface LootSavedSearch {
  /** The name the player gave the widget; '' names it from the search. */
  title: string
  /** Part of an item name, any case; '' is any item. */
  item: string
  /** A zone, exactly as the log names it (any case); '' is any zone. */
  zone: string
  /** The zone at every tier (`zones.zoneKey`), as the Loot tab's Zone box pins it; absent = that exact name. */
  everyTier?: true
  /** Part of a mob name, any case; '' is any mob. */
  mob: string
  /** How many drops the widget lists. */
  rows: number
  /** More item words, as chips; absent when there are none. */
  terms?: string[]
  /** How the item words combine; stored with `terms`. */
  mode?: MatchMode
}

export const LOOT_SEARCH_ROW_CHOICES = [3, 5, 8, 12] as const
const DEFAULT_ROWS = 5
const MAX_TEXT = 80
const MAX_TITLE = 40

export function defaultLootSavedSearch(): LootSavedSearch {
  return { title: '', item: '', zone: '', mob: '', rows: DEFAULT_ROWS }
}

const textOf = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '')

/** Any stored value to a loot search. Never throws. */
export function normalizeLootSavedSearch(raw: unknown): LootSavedSearch {
  const r = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {}
  const rows = typeof r.rows === 'number' && Number.isFinite(r.rows) ? Math.min(12, Math.max(1, Math.round(r.rows))) : DEFAULT_ROWS
  const terms = readTerms(r.terms, MAX_TEXT)
  const words = terms.length === 0 ? {} : { terms, mode: readMatchMode(r.mode) }
  const tiers = r.everyTier === true ? { everyTier: true as const } : {}
  return { title: textOf(r.title, MAX_TITLE), item: textOf(r.item, MAX_TEXT), zone: textOf(r.zone, MAX_TEXT), mob: textOf(r.mob, MAX_TEXT), rows, ...words, ...tiers }
}

/**
 * The Loot tab's current filters as a new widget's settings ("Pin to Overview", owner 2026-11-28):
 * its search box as the item, and the zone its slice is cut to (null: any zone). The slice's time
 * range has no field here, so the widget counts the whole log, as every Loot search does.
 */
export function lootSearchFromTab(tab: { query: string; zoneName: string | null; everyTier?: boolean; terms?: readonly string[]; mode?: MatchMode }): LootSavedSearch {
  return normalizeLootSavedSearch({ ...defaultLootSavedSearch(), item: tab.query.trim(), terms: tab.terms, mode: tab.mode, zone: (tab.zoneName ?? '').trim(), everyTier: tab.everyTier })
}

const NO_CHIPS: string[] = []

/** The widget's item words as the search box holds them (components/ChipTermSearch.tsx). */
export function lootTermSearch(s: LootSavedSearch): TermSearch {
  return { terms: s.terms ?? NO_CHIPS, text: s.item, mode: s.mode ?? 'any' }
}

/** The box's words back into the settings; with no chips the search keeps its old shape. */
export function withTermSearch(s: LootSavedSearch, t: TermSearch): LootSavedSearch {
  const { terms: _terms, mode: _mode, ...rest } = s
  return t.terms.length === 0 ? { ...rest, item: t.text } : { ...rest, item: t.text, terms: t.terms, mode: t.mode }
}

/** The item words: the chips, then the item text. */
const itemWords = (s: LootSavedSearch): string[] => searchWords({ terms: s.terms, text: s.item })

/** Their test over a lowercased item name; null when the search names no item. */
const itemMatch = (s: LootSavedSearch): NameMatch | null => matchWords(itemWords(s), s.mode ?? 'any')

/** The widget's name: the player's own, else the words of the search ("Loot: bone chips in Crushbone"). */
export function lootSearchLabel(s: LootSavedSearch): string {
  if (s.title.trim() !== '') return s.title.trim()
  const item = itemWords(s).join(s.mode === 'all' ? ' AND ' : ' OR ')
  const parts: string[] = [item === '' ? 'all items' : item]
  if (s.mob.trim() !== '') parts.push(`from ${s.mob.trim()}`)
  if (s.zone.trim() !== '') parts.push(`in ${s.zone.trim()}`)
  return item === '' && parts.length === 1 ? 'Loot' : `Loot: ${parts.join(' ')}`
}

export interface LootSearchRow {
  id: string
  ts: number
  item: string
  source?: string
  zone?: string
  count: number
}

export interface LootSearchView {
  /** Items looted that match, stacks counted by their size. */
  looted: number
  /** The newest matches, newest first. */
  rows: LootSearchRow[]
}

/** The zone's test: its exact name in any case, or the place at every tier; null when the search names no zone. */
function zoneMatch(s: LootSavedSearch): ((zone: string) => boolean) | null {
  const name = s.zone.trim()
  if (name === '') return null
  const fold = s.everyTier === true ? zoneKey : (z: string): string => z.toLowerCase()
  const want = fold(name)
  return (z) => fold(z) === want
}

/**
 * The matching drops: every loot event (oldest first, the `loot` module's order) whose item, zone
 * and mob match; destroys left out. One pass from the newest.
 */
export function lootSearchView(history: readonly LootEvent[], s: LootSavedSearch): LootSearchView {
  const matchItem = itemMatch(s)
  const inZone = zoneMatch(s)
  const mob = s.mob.trim().toLowerCase()
  const rows: LootSearchRow[] = []
  let looted = 0
  for (let i = history.length - 1; i >= 0; i--) {
    const e = history[i]
    if (isDestroyed(e)) continue
    if (matchItem !== null && !matchItem(e.item.toLowerCase())) continue
    if (inZone !== null && !inZone(e.zone ?? '')) continue
    if (mob !== '' && !(e.source ?? '').toLowerCase().includes(mob)) continue
    const count = e.count ?? 1
    looted += count
    if (rows.length < s.rows) rows.push({ id: `${String(e.ts)}|${String(i)}`, ts: e.ts, item: e.item, source: e.source, zone: e.zone, count })
  }
  return { looted, rows }
}

/** Every zone the loot history names, once each whatever its case (the first spelling), by name:
 *  the Zone box's choices. */
export function lootZonesOf(history: readonly LootEvent[]): string[] {
  const zones = new Map<string, string>()
  for (const e of history) {
    if (e.zone === undefined || e.zone === '') continue
    const k = e.zone.toLowerCase()
    if (!zones.has(k)) zones.set(k, e.zone)
  }
  return [...zones.values()].sort((a, b) => a.localeCompare(b))
}

/** Every place the loot history names, once each whatever its tier or instance (`Befallen` for `Befallen 2
 *  (Adaptive)` too), by name: the Loot tab's Zone box. A drop with no zone has no place. */
export function lootPlacesOf(history: readonly LootEvent[]): string[] {
  const places = new Map<string, string>()
  for (const zone of lootZonesOf(history)) {
    const key = zoneKey(zone)
    if (!places.has(key)) places.set(key, zoneBaseName(zone))
  }
  return [...places.values()].sort((a, b) => a.localeCompare(b))
}
