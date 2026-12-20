// inventory/heldItems.ts — THE INVENTORY TAB'S LIST (fork #34, 2026-12-16), pure: the export's carry rows
// (shared/carryAll.ts, with the collection book's pieces from the owned seam) as one row per item and place,
// the filters over them, the counts on the buttons, and what each column sorts by.
//
// ONE ROW PER NAME AND PLACE. Twenty stacks of Bone Chips over three bags are one decision, so copies of the
// same name in the same place are one row with their counts added up (the Exact slot column lists the slots).
// The same name in the bank and in a bag stays two rows: which copy to throw away is the question. A ` +N` is
// part of the name, so a +0 spare and the +7 you wear are never one row.
//
// WHAT SITS IN A SOCKET IS NOT A LOOSE ITEM. An exaltation or an ornament in an item has a place of its own
// ("In sockets", naming the item it is in), is tagged for what it is, and takes none of the item's own tags: an
// exaltation made of a quest item cannot be handed in. The exaltations kept on the key ring read the same way.

import type { CarryRow } from '../../../../shared/carryAll'
import { FIXED_LANES, laneLabel } from '../../../../shared/carryAll'
import { COLLECTION_LANE, IN_COLLECTION } from '../../../../shared/owned'
import { parseItemName } from '../../../../shared/outputs/inventory'
import { ITEM_USES, otherQuests, usesOf, type ItemRowFacts, type ItemUse } from '../../../../shared/itemUse'
import { epicOwnersOf, epicShortName, type EpicOwner, type EpicOwnersIndex } from '../../../../shared/quests/questEpicKeep'
import { eraRank, ERA_LABEL } from '../../../../shared/planner/era'
import { matchWords } from '../../../../shared/searchTerms'
import { priceCell, priceEach, type PriceColumn, type PriceFacts } from '../../../../shared/itemPrice'
import type { SortValue } from '../../../../shared/tableSort'
import type { HeldMark } from './keepMarks'
import { gearItemKey, type LoadoutTag } from '../../../../shared/loadoutGear'

/** The place of what sits in a socket. */
export const SOCKET_LANE = 'socket'

const ORNAMENT = ' (Ornamentation)'

/** One item in one place. */
export interface HeldItem {
  id: string
  /** as the export writes it: ` +N`, `*`, ` (Exaltation)` */
  name: string
  /** what the item pages know it by: the name with its ` +N`, without the export's other marks */
  item: string
  lane: string
  count: number
  /** the export's own locations, file order */
  spots: string[]
  /** the items it is socketed in, for a socket row */
  hosts: string[]
  /** an exaltation or an ornament, not the item it is named after */
  gem?: 'Exaltation' | 'Ornament'
}

/** A held item with what it is for. `facts` is undefined while main has not answered. */
export interface JudgedItem extends HeldItem {
  facts: ItemRowFacts | undefined
  epics: readonly EpicOwner[]
  /** the quests beside its epics */
  quests: readonly string[]
  uses: readonly ItemUse[]
  mark: HeldMark | undefined
  /** what the search box looks through, lowercased: the name, its quests, the mobs that drop it */
  searchKey: string
  /** what is known of its price (shared/itemPrice.ts); absent for a socket's content, which goes with its item */
  prices?: PriceFacts
  /** the remembered loadouts that have it equipped (shared/loadoutGear.ts); absent or empty for none */
  loadouts?: readonly LoadoutTag[]
  /** with `loadouts`: how many of it the player holds in all, every place (the hover's "you hold 3") */
  heldTotal?: number
}

const isOrnament = (name: string): boolean => name.endsWith(ORNAMENT)

/** The name the item pages know a row by. */
export function pageName(name: string): string {
  const p = parseItemName(isOrnament(name) ? name.slice(0, -ORNAMENT.length) : name)
  return p.tier === undefined ? p.base : `${p.base} +${String(p.tier)}`
}

function gemOf(name: string): HeldItem['gem'] {
  if (isOrnament(name)) return 'Ornament'
  return parseItemName(name).exaltation ? 'Exaltation' : undefined
}

/** Places in the order the buttons and the unsorted list have them: the lanes', then sockets, then the book. */
const PLACE_ORDER: readonly string[] = [...FIXED_LANES.filter((l) => l !== 'elsewhere'), SOCKET_LANE, COLLECTION_LANE]
const placeRank = (lane: string): number => {
  const i = PLACE_ORDER.indexOf(lane)
  return i < 0 ? PLACE_ORDER.length : i
}

export function placeName(lane: string): string {
  if (lane === SOCKET_LANE) return 'In sockets'
  return lane === COLLECTION_LANE ? IN_COLLECTION : laneLabel(lane)
}

/** The rows as one item per name and place, place by place, each in the export's order. */
export function heldItems(rows: readonly CarryRow[]): HeldItem[] {
  const byId = new Map<string, HeldItem>()
  for (const r of rows) {
    const lane = r.socketOf === undefined ? r.lane : SOCKET_LANE
    const id = `${lane}|${r.name.toLowerCase()}`
    let it = byId.get(id)
    if (it === undefined) {
      const gem = gemOf(r.name)
      it = { id, name: r.name, item: pageName(r.name), lane, count: 0, spots: [], hosts: [], ...(gem === undefined ? {} : { gem }) }
      byId.set(id, it)
    }
    it.count += r.count
    it.spots.push(r.location)
    if (r.socketOf !== undefined && !it.hosts.includes(r.socketOf)) it.hosts.push(r.socketOf)
  }
  return [...byId.values()].map((it, i) => ({ it, i })).sort((a, b) => placeRank(a.it.lane) - placeRank(b.it.lane) || a.i - b.i).map((x) => x.it)
}

/** Each name main is asked about, once: an exaltation is asked about too (its stats are its item's). */
export function namesToAsk(items: readonly HeldItem[]): string[] {
  return [...new Set(items.map((i) => i.item))]
}

/** A held item joined to what it is for. `epics` is empty until the quest data has loaded: nothing is judged before. */
export function judge(it: HeldItem, facts: ItemRowFacts | undefined, epicIndex: EpicOwnersIndex, marks: ReadonlyMap<string, HeldMark>): JudgedItem {
  const ready = facts !== undefined && epicIndex.size > 0 && it.gem === undefined
  const epics = ready ? epicOwnersOf(epicIndex, it.item) : []
  const isEpicQuest = (quest: string): boolean => epics.some((e) => e.page === quest || e.short === epicShortName(quest))
  const ctx = { epic: epics.length > 0, isEpicQuest }
  const quests = ready ? otherQuests(facts, ctx) : []
  const words = [it.name, ...epics.map((e) => e.short), ...(ready ? [...facts.skyQuests, ...quests, ...facts.rewardOf] : []), ...(facts?.drops ?? []).map((d) => d.mob)]
  return { ...it, facts, epics, quests, uses: ready ? usesOf(facts, ctx) : [], mark: marks.get(it.item.toLowerCase()), searchKey: words.join('\n').toLowerCase() }
}

/** How many of each item (`gearItemKey`) the player holds, every place and socket together. */
export function heldTotals(items: readonly HeldItem[]): ReadonlyMap<string, number> {
  const out = new Map<string, number>()
  for (const it of items) out.set(gearItemKey(it.name), (out.get(gearItemKey(it.name)) ?? 0) + it.count)
  return out
}

/**
 * The remembered loadouts wearing it (fork #43; `loadoutTags`), with how many the player holds in all. An exaltation or
 * ornament socketed in worn gear is worn too (owner, 2026-12-18); its key keeps its suffix (`gearItemKey`), so a spare
 * `Polished Mithril Mask (Exaltation)` is never the worn mask, and the counts tell a spare exaltation from the socketed one.
 */
export function withLoadouts(it: JudgedItem, tags: ReadonlyMap<string, readonly LoadoutTag[]>, totals: ReadonlyMap<string, number>): JudgedItem {
  const key = gearItemKey(it.name)
  const loadouts = tags.get(key)
  return loadouts === undefined ? it : { ...it, loadouts, heldTotal: totals.get(key) ?? it.count }
}

/** What the use buttons filter by: a use, the player's own mark, or equipped in a remembered loadout (fork #43). */
export type UseFilter = ItemUse | HeldMark | 'loadout'
const USE_FILTERS: readonly UseFilter[] = [...ITEM_USES, 'keep', 'junk', 'loadout']

export interface HeldFilter {
  query: string
  place: string | null
  use: UseFilter | null
}

function hasUse(it: JudgedItem, use: UseFilter): boolean {
  if (use === 'loadout') return (it.loadouts?.length ?? 0) > 0
  return use === 'keep' || use === 'junk' ? it.mark === use : it.uses.includes(use)
}

/** Every word typed must be in the item's name, a quest of it, or a mob that drops it. */
function searchTest(query: string): (it: JudgedItem) => boolean {
  const match = matchWords(query.split(/\s+/).filter((w) => w !== ''), 'all')
  return match === null ? () => true : (it) => match(it.searchKey)
}

export interface HeldView {
  shown: JudgedItem[]
  /** each place button, in order, counted under the search and the pressed use */
  places: { id: string; count: number }[]
  /** each use's count under the search and the pressed place */
  uses: ReadonlyMap<UseFilter, number>
  /** the Everywhere button's count */
  everywhere: number
}

/** The list and every button's count: a button says how many rows pressing it would list. */
export function filterHeld(items: readonly JudgedItem[], f: HeldFilter): HeldView {
  const found = items.filter(searchTest(f.query))
  const inPlace = (it: JudgedItem): boolean => f.place === null || it.lane === f.place
  const inUse = (it: JudgedItem): boolean => f.use === null || hasUse(it, f.use)
  const lanes = new Map<string, number>(items.map((it) => [it.lane, 0]))
  for (const it of found) if (inUse(it)) lanes.set(it.lane, (lanes.get(it.lane) ?? 0) + 1)
  const placed = found.filter(inPlace)
  const uses = new Map<UseFilter, number>(USE_FILTERS.map((u) => [u, placed.filter((it) => hasUse(it, u)).length]))
  return {
    shown: placed.filter(inUse),
    places: [...lanes].map(([id, count]) => ({ id, count })),
    uses,
    everywhere: found.filter(inUse).length
  }
}

// ---- the columns -------------------------------------------------------------------------

/** The columns the picker offers, in draw order; the item's name is always drawn, first. */
export const HELD_COLUMNS = ['use', 'where', 'count', 'vendor', 'wiki', 'bazaar', 'manual', 'loadouts', 'spot', 'slot', 'ac', 'dmg', 'stats', 'era', 'drops', 'flags'] as const
export type HeldColumn = (typeof HELD_COLUMNS)[number]
/** Every column the table can have: the name first and the marks last are always drawn. */
export type HeldCol = HeldColumn | 'name' | 'mark'

export const HELD_COLUMN_LABEL: Readonly<Record<HeldCol, string>> = {
  name: 'Item',
  use: 'Used for',
  where: 'Where',
  count: 'Count',
  vendor: 'Vendor',
  wiki: 'Wiki',
  bazaar: 'Bazaar',
  manual: 'Manual',
  loadouts: 'Equipped in',
  spot: 'Exact slot',
  slot: 'Worn on',
  ac: 'AC',
  dmg: 'Damage',
  stats: 'Stats',
  era: 'Era',
  drops: 'Dropped by',
  flags: 'Flags',
  mark: 'Mark'
}

/**
 * The columns drawn while none are chosen and nothing is filed under a loadout; they fit a 1100 px window.
 */
export const DEFAULT_HELD_COLUMNS: readonly HeldColumn[] = ['use', 'where', 'count', 'vendor', 'manual']
const WITH_LOADOUTS: readonly HeldColumn[] = [...DEFAULT_HELD_COLUMNS, 'loadouts']

/**
 * The columns drawn while none are chosen. Equipped in joins them once the player has filed an export under a loadout
 * (owner, 2026-12-18: they opted in by filing; no width cap on the player, BRANCH_NOTES "Compact tables"); before that
 * the defaults are the five above, which fit 1100 px.
 */
export const defaultHeldColumns = (filed: boolean): readonly HeldColumn[] => (filed ? WITH_LOADOUTS : DEFAULT_HELD_COLUMNS)

/** The price columns (shared/itemPrice.ts), each its own source. */
export const isPriceColumn = (c: HeldCol): c is PriceColumn => c === 'vendor' || c === 'wiki' || c === 'bazaar' || c === 'manual'

/** The stored choice, or null when none is stored or nothing in it is a column. */
export function readHeldColumns(raw: string | null): HeldColumn[] | null {
  try {
    const v: unknown = JSON.parse(raw ?? 'null')
    return Array.isArray(v) ? HELD_COLUMNS.filter((c) => v.includes(c)) : null
  } catch {
    return null
  }
}

const more = (list: readonly string[], shown = 1): string => (list.length > shown ? `${list.slice(0, shown).join(', ')} +${String(list.length - shown)}` : list.join(', '))

const slotWords = (slot: string): string => slot.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()).split(/\s+/).join(', ')

const priceOf = (it: JudgedItem, col: PriceColumn): string => (it.prices === undefined ? '' : priceCell(it.prices, col))
const eachOf = (it: JudgedItem, col: PriceColumn): number | undefined => (it.prices === undefined ? undefined : (priceEach(it.prices, col) ?? undefined))

/** What a text column says about a row; '' for nothing. The `use` column draws tags, and this is their words. */
const CELL_TEXT: Readonly<Record<HeldCol, (it: JudgedItem) => string>> = {
  name: (it) => it.name,
  use: (it) => it.gem ?? it.facts?.other ?? '',
  where: (it) => (it.lane === SOCKET_LANE ? `In ${more(it.hosts)}` : placeName(it.lane)),
  count: (it) => String(it.count),
  vendor: (it) => priceOf(it, 'vendor'),
  wiki: (it) => priceOf(it, 'wiki'),
  bazaar: (it) => priceOf(it, 'bazaar'),
  manual: (it) => priceOf(it, 'manual'),
  loadouts: (it) => (it.loadouts ?? []).map((l) => l.label).join(', '),
  spot: (it) => more(it.spots, 2),
  slot: (it) => (it.facts?.slot === undefined ? '' : slotWords(it.facts.slot)),
  ac: (it) => (it.facts?.ac === undefined ? '' : String(it.facts.ac)),
  dmg: (it) => (it.facts?.dmg === undefined ? '' : it.facts.delay === undefined ? String(it.facts.dmg) : `${String(it.facts.dmg)} / ${String(it.facts.delay)}`),
  stats: (it) => it.facts?.stats ?? '',
  era: (it) => (it.facts?.eras ?? []).map((e) => ERA_LABEL[e]).join(', '),
  drops: (it) => more((it.facts?.drops ?? []).map((d) => (d.zone === undefined ? d.mob : `${d.mob}, ${d.zone}`))),
  flags: (it) => (it.facts?.flags ?? []).join(', '),
  mark: (it) => it.mark ?? ''
}

export const cellText = (it: JudgedItem, col: HeldCol): string => CELL_TEXT[col](it)

/** The whole of a cell that may be cut short, for its hover; undefined when the cell says it all. */
export function cellTitle(it: JudgedItem, col: HeldCol): string | undefined {
  if (col === 'where' && it.lane === SOCKET_LANE) return `In ${it.hosts.join('\n')}`
  if (col === 'spot') return it.spots.join('\n')
  if (col === 'drops') return (it.facts?.drops ?? []).slice(0, 12).map((d) => (d.zone === undefined ? d.mob : `${d.mob}, ${d.zone}`)).join('\n') || undefined
  return cellText(it, col) || undefined
}

/** The columns that sort by a number, not their words. */
const SORT_NUMBER: Partial<Record<HeldCol, (it: JudgedItem) => SortValue>> = {
  where: (it) => placeRank(it.lane),
  count: (it) => it.count,
  vendor: (it) => eachOf(it, 'vendor'),
  wiki: (it) => eachOf(it, 'wiki'),
  bazaar: (it) => eachOf(it, 'bazaar'),
  manual: (it) => eachOf(it, 'manual'),
  ac: (it) => it.facts?.ac,
  dmg: (it) => it.facts?.dmg,
  era: (it) => (it.facts?.eras.length ? Math.max(...it.facts.eras.map(eraRank)) : undefined)
}

/** What a column sorts by: numbers as numbers, uses in the buttons' order (no use last), places in theirs. */
export function heldSortValue(it: JudgedItem, col: HeldCol): SortValue {
  if (col === 'use') return it.uses.length > 0 ? ITEM_USES.indexOf(it.uses[0]) : cellText(it, col)
  const n = SORT_NUMBER[col]
  return n === undefined ? cellText(it, col) : n(it)
}
