// shared/quests/questEpicKeep.ts - the epic keep list (owner, 2026-12-04, asked "Should the app warn
// before you sell or destroy any epic item, even for epics not in your plan?": "yes, any epic,
// configurable ... show all and they can remove what they don't want"). Pure.
//
// WHAT AN EPIC IS: the Quests tab's own rule (`isEpicQuest`, questBrowse.ts): the pack marks the page
// (`QuestDetail.epic`: era banner Epics / EpicQuests, or a `<Class> Epic Quest` page), or the catalog's
// era tag says Epics / EpicQuests, or the name ends in "Epic Quest". In today's data that is 18 pages:
// the 14 class epics and four epic chains (Dreadscale Armor, Scaled Mystic Armor Quests, The Lost
// Circle, Stanos' Head). ERA IS NOT A FILTER: the epics are Kunark-era (planner/era.ts: the 1.0 chains
// end at Kunark turn-ins), and their pieces drop in classic zones now, before Kunark opens (Dec 8),
// which is exactly when a player needs to know to keep them. A page marked deleted on the wiki with a
// reason is left out, as the Quests list leaves it out. A quest an epic names as a
// prerequisite (The Fiery Avenger, the Monk sash and headband quests) is not an epic by this rule:
// its own items are not on the list, though the item it gives the epic (Fiery Avenger, Robe of the
// Lost Circle) is, because the epic's page names it.
//
// WHAT AN EPIC ITEM IS: every item the epic's page names as something a step hands over, tells the
// player to obtain, or yields (the epic's own reward included: selling the finished weapon is the
// worst loss of all), its hand-ins, its required items and its rewards. Counted at the most any one
// step or the hand-in list asks for (alternatives on a page are not summed). Not the page's "also
// mentioned" names, not a combine's container.
//
// THE PLAYER'S CHOICE (QuestViewPrefs.epicKeep, app-wide like the other Quests view choices): the
// whole list on or off, and epics or single items of an epic taken off. Stored as what was taken
// off, so an epic a later data refresh adds (Kunark's) is on until the player says otherwise.
//
// ONE WARNING, NEVER TWO: an epic in the plan is the plan's (its progress and done steps decide), and
// an item the plan's open steps need is the plan's alone; the epic list speaks only for the rest.

import type { QuestEntry } from '../types'
import { isEpicQuest } from './questBrowse'
import { questCountKey } from './questEvidence'
import { questNeedOf, type QuestItemNeed } from './questLootWarn'
import { questItemGameSpelling } from './questItemSpelling'
import type { QuestDetailIndex, QuestItemIndex, QuestStep } from './types'
import { questHiddenByDefault } from './questWikiDeleted'
import { epicItemId, type EpicKeepPrefs } from './questEpicKeepPrefs'

export { DEFAULT_EPIC_KEEP_PREFS, epicItemId, readEpicKeepPrefs, withEpicItemKept, withEpicKept, type EpicKeepPrefs } from './questEpicKeepPrefs'

export interface EpicKeepItem {
  /** the item as the epic's page writes it */
  item: string
  /** its counting key (`questCountKey`) */
  key: string
  /** the key of the item page the pack found for a looser spelling (`QuestItemInfo.page`: `Head` is
   *  `Head of Sir Edwin Motte`), or of a no-record name without its article (questItemSpelling.ts: `A Small Gem`
   *  is `Small Gem`), when it differs: the game writes that name */
  alias?: string
  /** the most one step (or the hand-in list) asks for */
  count: number
}

export interface EpicKeepEpic {
  /** the quest page (`QuestEntry.page`) */
  page: string
  name: string
  classes: readonly string[]
  items: readonly EpicKeepItem[]
}

export interface EpicKeepData {
  quests: readonly QuestEntry[]
  details: QuestDetailIndex
  items: QuestItemIndex
}

interface Named {
  item: string
  count: number
}

/** What a step hands over, tells the player to obtain, and yields. */
function stepNames(s: QuestStep): Named[] {
  return [...(s.gives ?? []).map((g) => ({ item: g.item, count: g.count ?? 1 })), ...(s.needs ?? []).map((n) => ({ item: n.item, count: n.count ?? 1 })), ...(s.receives ?? []).map((item) => ({ item, count: 1 }))]
}

/** The names one epic's page gives its items, in page order, with each one's count. The catalog's required items an
 *  owner override says the quest does not need (`QuestDetail.notNeeded`, owner 2026-12-14: Rogue Epic's rapiers, "those
 *  are not required to spawn Stanos") stay off while the override stands. */
function namesOf(q: QuestEntry, details: QuestDetailIndex): Named[] {
  const d = details[q.page] ?? {}
  const notNeeded = new Set((d.notNeeded ?? []).map((i) => i.toLowerCase()))
  const all = [
    ...(d.steps ?? []).flatMap(stepNames),
    ...(d.handIns ?? []).map((h) => ({ item: h.item, count: h.count ?? 1 })),
    ...(q.requiredItems ?? []).filter((item) => !notNeeded.has(item.toLowerCase())).map((item) => ({ item, count: 1 })),
    ...(q.rewards ?? []).map((r) => ({ item: r.name, count: 1 }))
  ]
  return all.filter((n) => n.item.trim() !== '')
}

/** One epic's items: one per counting key, the first spelling, the largest count. */
function itemsOf(q: QuestEntry, data: EpicKeepData): EpicKeepItem[] {
  const byKey = new Map<string, EpicKeepItem>()
  for (const n of namesOf(q, data.details)) {
    const key = questCountKey(n.item)
    const prev = byKey.get(key)
    if (prev !== undefined) {
      if (n.count > prev.count) byKey.set(key, { ...prev, count: n.count })
      continue
    }
    // the game's spelling: the pack's page for it, or a no-record name without its article (`Small Gem`)
    const spelling = questItemGameSpelling(n.item, data.items[n.item])
    const alias = spelling === undefined ? undefined : questCountKey(spelling)
    byKey.set(key, { item: n.item, key, count: n.count, ...(alias === undefined || alias === key ? {} : { alias }) })
  }
  return [...byKey.values()]
}

/** Every epic, in catalog order, with its items; a page the wiki marks deleted with a reason left out. */
export function questEpicList(data: EpicKeepData): EpicKeepEpic[] {
  const out: EpicKeepEpic[] = []
  for (const q of data.quests) {
    const detail = data.details[q.page]
    if (!isEpicQuest(q, detail) || questHiddenByDefault(detail)) continue
    out.push({ page: q.page, name: q.name, classes: q.classes ?? [], items: itemsOf(q, data) })
  }
  return out
}

// ---- what the warnings read ----------------------------------------------------------------------

export interface EpicKeepEntry {
  /** the first epic's spelling */
  item: string
  /** the most any kept epic asks for */
  count: number
  /** every key the item is known by: its own, then the pack's page for it */
  keys: readonly string[]
  /** the kept epics that take it, catalog order */
  pages: readonly string[]
}

/** Each key (own or alias) to its entry; the same entry under every key it has. */
export type EpicKeepIndex = ReadonlyMap<string, EpicKeepEntry>

export const NO_EPIC_KEEP: EpicKeepIndex = new Map()

interface Building {
  item: string
  count: number
  keys: string[]
  pages: string[]
}

/** One kept epic's item into the entries being built. */
function addItem(byKey: Map<string, Building>, page: string, it: EpicKeepItem): void {
  const prev = byKey.get(it.key)
  if (prev === undefined) {
    byKey.set(it.key, { item: it.item, count: it.count, keys: it.alias === undefined ? [it.key] : [it.key, it.alias], pages: [page] })
    return
  }
  prev.count = Math.max(prev.count, it.count)
  if (!prev.pages.includes(page)) prev.pages.push(page)
  if (it.alias !== undefined && !prev.keys.includes(it.alias)) prev.keys.push(it.alias)
}

/**
 * What the epic list keeps right now: nothing while it is off; epics taken off, items taken off and
 * epics in the plan (`plan`, quest pages: the plan speaks for them) left out.
 */
export function epicKeepIndex(list: readonly EpicKeepEpic[], prefs: EpicKeepPrefs, plan: ReadonlySet<string> = new Set()): EpicKeepIndex {
  if (!prefs.on) return NO_EPIC_KEEP
  const offEpics = new Set(prefs.offEpics)
  const offItems = new Set(prefs.offItems)
  const byKey = new Map<string, Building>()
  for (const e of list) {
    if (offEpics.has(e.page) || plan.has(e.page)) continue
    for (const it of e.items) if (!offItems.has(epicItemId(e.page, it.key))) addItem(byKey, e.page, it)
  }
  const out = new Map<string, EpicKeepEntry>(byKey)
  // An alias answers only where no item of the list is named that way itself.
  for (const entry of byKey.values()) for (const k of entry.keys.slice(1)) if (!out.has(k)) out.set(k, entry)
  return out
}

/**
 * The epic list's need for an item the log names, as the item warning reads it (`from: 'epic'`), or
 * undefined. `have` is the most held under any of the item's keys (the inventory writes the game's
 * name, the page may not).
 */
export function epicNeedFor(index: EpicKeepIndex, item: string, held: Readonly<Record<string, number>>): QuestItemNeed | undefined {
  const e = index.get(questCountKey(item))
  if (e === undefined) return undefined
  const have = Math.max(0, ...e.keys.map((k) => held[k] ?? 0))
  return { item: e.item, need: e.count, have, quests: [...e.pages], from: 'epic' }
}

/**
 * The need the item warning judges a moment against: the plan's when its open steps take the item
 * (the plan's alone, even when it already holds enough: one warning, never two), else the epic
 * list's. `aliases` and `held` as `questNeedOf` reads them.
 */
export function itemNeedOf(
  item: string,
  plan: ReadonlyMap<string, QuestItemNeed>,
  epic: EpicKeepIndex,
  o: { aliases?: ReadonlyMap<string, readonly string[]>; held: Readonly<Record<string, number>> }
): QuestItemNeed | undefined {
  return questNeedOf(plan, item, { itemKey: questCountKey, ...(o.aliases === undefined ? {} : { aliases: o.aliases }), held: o.held }) ?? epicNeedFor(epic, item, o.held)
}

export interface EpicFilterWarning {
  item: string
  /** the kept epics that take it */
  pages: readonly string[]
}

const byItem = (a: EpicFilterWarning, b: EpicFilterWarning): number => a.item.localeCompare(b.item)

/**
 * The epic list's items the saved /advl filters set to Sell, by name A to Z. An item whose key is in
 * `planKeys` (the plan's own Sell warning names it) is left to the plan.
 */
export function epicFilterWarnings(index: EpicKeepIndex, sell: readonly string[], planKeys: ReadonlySet<string> = new Set()): EpicFilterWarning[] {
  if (sell.length === 0 || index.size === 0) return []
  const sold = new Set(sell.map(questCountKey))
  const out: EpicFilterWarning[] = []
  for (const entry of new Set(index.values())) {
    if (entry.keys.some((k) => planKeys.has(k))) continue
    if (entry.keys.some((k) => sold.has(k))) out.push({ item: entry.item, pages: entry.pages })
  }
  return out.sort(byItem)
}

// ---- the list as a table -------------------------------------------------------------------------

export type EpicKeepCol = 'epic' | 'classes' | 'kept'

export interface EpicKeepRow {
  epic: EpicKeepEpic
  /** on the list (not taken off) */
  on: boolean
  /** the classes, as one cell ("Bard, Rogue") */
  classes: string
  /** items still kept of this epic */
  kept: number
}

/** One row per epic, catalog order (the table sorts it). */
export function epicKeepRows(list: readonly EpicKeepEpic[], prefs: EpicKeepPrefs): EpicKeepRow[] {
  const offEpics = new Set(prefs.offEpics)
  const offItems = new Set(prefs.offItems)
  return list.map((epic) => {
    const on = !offEpics.has(epic.page)
    const kept = on ? epic.items.filter((it) => !offItems.has(epicItemId(epic.page, it.key))).length : 0
    return { epic, on, classes: epic.classes.join(', '), kept }
  })
}

/** What a column sorts by. */
export function epicKeepValue(r: EpicKeepRow, col: EpicKeepCol): string | number {
  if (col === 'epic') return r.epic.name
  if (col === 'classes') return r.classes
  return r.kept
}

/** An epic's items, A to Z, each with whether it is still kept. */
export function epicKeepItems(epic: EpicKeepEpic, prefs: EpicKeepPrefs): { item: EpicKeepItem; on: boolean }[] {
  const offItems = new Set(prefs.offItems)
  return [...epic.items].sort((a, b) => a.item.localeCompare(b.item)).map((item) => ({ item, on: !offItems.has(epicItemId(epic.page, item.key)) }))
}

/** The summary beside the fold's title: "16 of 18 epics, 412 items" / "off". */
export function epicKeepSummary(rows: readonly EpicKeepRow[], prefs: EpicKeepPrefs): string {
  if (!prefs.on) return 'off'
  const on = rows.filter((r) => r.on)
  const items = on.reduce((n, r) => n + r.kept, 0)
  return `${String(on.length)} of ${String(rows.length)} epics, ${String(items)} ${items === 1 ? 'item' : 'items'}`
}

// ---- which epics an item belongs to (the Loot tab's epic chip) -------------------------------------
//
// IDENTIFICATION, NOT A WARNING (owner, 2026-12-09: a player wants to loot everything and see at a
// glance, in the Loot window, which pickups are part of an epic and which epic). So the whole list,
// whatever the keep choice and the plan say: those decide what the item warning speaks for, not what
// an item is.

export interface EpicOwner {
  /** the quest page */
  page: string
  /** the chip's words: the page name without a trailing "Quest" / "Quests" */
  short: string
  /** the most one step (or the hand-in list) asks for */
  count: number
}

/** Each item key (own or alias) to the epics that take it, catalog order. */
export type EpicOwnersIndex = ReadonlyMap<string, readonly EpicOwner[]>

/** "Magician Epic Quest" → "Magician Epic"; "Scaled Mystic Armor Quests" → "Scaled Mystic Armor". */
export function epicShortName(name: string): string {
  const short = name.replace(/\s+quests?$/i, '').trim()
  return short === '' ? name : short
}

/**
 * Every epic's items to their epics, keyed as the item warning keys them (`questCountKey`, plus the
 * pack's page spelling as an alias where no item of any epic is named that way itself).
 */
export function epicOwnersIndex(list: readonly EpicKeepEpic[]): EpicOwnersIndex {
  const own = new Map<string, EpicOwner[]>()
  const aliases: [string, string][] = []
  for (const e of list) {
    const short = epicShortName(e.name)
    for (const it of e.items) {
      const owners = own.get(it.key) ?? []
      if (!owners.some((o) => o.page === e.page)) owners.push({ page: e.page, short, count: it.count })
      own.set(it.key, owners)
      if (it.alias !== undefined) aliases.push([it.alias, it.key])
    }
  }
  const out = new Map<string, readonly EpicOwner[]>(own)
  for (const [alias, key] of aliases) {
    if (own.has(alias)) continue
    const merged = [...(out.get(alias) ?? [])]
    for (const o of own.get(key) ?? []) if (!merged.some((m) => m.page === o.page)) merged.push(o)
    out.set(alias, merged)
  }
  return out
}

/** The epics that take this item, by any of its spellings the game writes; empty when none. */
export function epicOwnersOf(index: EpicOwnersIndex, item: string): readonly EpicOwner[] {
  return index.get(questCountKey(item)) ?? []
}
