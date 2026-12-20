// shared/quests/questGrab.ts - "Grab from bank": every item the unfinished steps need, that is owned and not on you, by
// the place it is in (owner 2026-12-16, on the Monk Epic Quest page: "i think we need a Grab from bank button to see all
// the items i need to go snag from bank or dragon horde or whatever"). Pure (tests/questsGrab.test.mts).
//
// NOTHING IS COUNTED HERE. What is needed is the one sum (questLootWarn.ts `questPlanItemNeeds`: one row an item, over
// every step that takes it), how many of them are not on you is questAway.ts `questAwayOf`, and the slots are the newest
// export's own rows (the Inventory tab's, carryAll.ts). The graph is the quest with everything before it opened
// (questEarlier.ts), so what is folded or hidden on screen changes nothing.
//
// WHICH COPY. The first place with enough of them, in the player's order (bank, shared bank, depot, hoard), else as many
// as each has. In a bank the copies with the lowest +N come first: a hand-in takes any of them. A place carried over
// from an older export has no slots to name, and the Tradeskill Depot and the Hoard have none worth naming.

import { slotText, type CarryRow } from '../carryAll'
import type { WhereEntry } from '../outputs/heldWhere'
import { parseItemName } from '../outputs/inventory'
import { questAwayOf, type QuestAwayPlace } from './questAway'
import type { ItemKey } from './questEvidence'
import type { QuestGraph, QuestGraphNode } from './questGraphTypes'
import { NO_GRAB, QUEST_GRAB_PLACES, questGrabPlaceLabel, type QuestGrab, type QuestGrabPlace, type QuestGrabRow } from './questGrabList'
import { questItemShownName } from './questItemCard'
import { questItemAliases, questPlanItemNeeds } from './questLootWarn'
import type { QuestEvidence, QuestItemIndex } from './types'

export interface QuestGrabInput {
  /** the quest (or plan) with every quest before it opened */
  graph: QuestGraph
  items: QuestItemIndex
  /** the newest export's rows */
  rows: readonly CarryRow[]
  inventory: QuestEvidence['inventory']
  itemKey: ItemKey
  questName?: (page: string) => string | undefined
}

/** One stack in a place: its own place in the export, and what it holds. */
interface Spot {
  order: number
  location: string
  count: number
  tier: number
}

/** The storage an export row is in, of those a thing can be fetched from; a socket's content is no loose copy. */
function placeOfRow(r: CarryRow): QuestAwayPlace | undefined {
  if (r.socketOf !== undefined) return undefined
  if (r.lane === 'bank') return /^shared/i.test(r.location) ? 'sharedBank' : 'bank'
  if (r.lane === 'depot') return 'personalDepot'
  return r.lane === 'hoard' || r.lane === 'keyring' ? (r.lane === 'hoard' ? 'hoard' : 'keyring') : undefined
}

/** Every stored stack, by `<place>|<item key>`. */
function spotsOf(rows: readonly CarryRow[], itemKey: ItemKey): Map<string, Spot[]> {
  const out = new Map<string, Spot[]>()
  rows.forEach((r, order) => {
    const place = placeOfRow(r)
    if (place === undefined) return
    const k = `${place}|${itemKey(r.name)}`
    out.set(k, [...(out.get(k) ?? []), { order, location: r.location, count: r.count, tier: parseItemName(r.name).tier ?? 0 }])
  })
  return out
}

/** The stacks to take `n` copies from, the lowest +N first, then in slot order. */
function pick(spots: readonly Spot[], n: number): Spot[] {
  const out: Spot[] = []
  let left = n
  for (const s of [...spots].sort((a, b) => a.tier - b.tier || a.order - b.order)) {
    if (left <= 0) break
    out.push(s)
    left -= s.count
  }
  return out.sort((a, b) => a.order - b.order)
}

/** Where to take `n` copies from: one place that has them all, else as many as each has. */
function split(stored: readonly WhereEntry[], n: number): { e: WhereEntry; place: QuestAwayPlace; take: number }[] {
  const inOrder = QUEST_GRAB_PLACES.flatMap((place) => stored.filter((e) => e.storage === place && e.count > 0).map((e) => ({ e, place })))
  const whole = inOrder.find((x) => x.e.count >= n)
  if (whole !== undefined) return [{ ...whole, take: n }]
  let left = n
  return inOrder.flatMap((x) => {
    const take = Math.min(left, x.e.count)
    left -= take
    return take > 0 ? [{ ...x, take }] : []
  })
}

/** The open steps that take each item. */
function takersOf(g: QuestGraph, itemKey: ItemKey): Map<string, QuestGraphNode[]> {
  const out = new Map<string, QuestGraphNode[]>()
  const add = (item: string, p: QuestGraphNode): void => {
    const k = itemKey(item)
    const list = out.get(k) ?? []
    if (!list.includes(p)) out.set(k, [...list, p])
  }
  for (const n of g.nodes) {
    if (n.item === undefined) continue
    for (const key of n.parents) {
      const p = g.byKey.get(key)
      if (p === undefined || p.state === 'done' || (p.kidCounts[p.kids.indexOf(n.key)] ?? 0) <= 0) continue
      // a step yielding several things is for the one the next step hands over
      const given = (n.yields ?? []).filter((y) => p.gives?.some((x) => itemKey(x.item) === itemKey(y)))
      for (const item of given.length > 0 ? given : [n.item]) add(item, p)
    }
  }
  return out
}

/** "Give to Phin Esrinap", or the step's own line when it is no hand-in. */
const stepWords = (p: QuestGraphNode): string => (p.kind === 'hand' && p.npc !== undefined ? `Give to ${p.npc}` : p.verb)

/** A row with where it goes in its place's list, and the export that place was last seen in. */
interface Found {
  row: QuestGrabRow
  order: number
  seen: number
}

/** Was this place last seen in an export older than the newest one? */
const carriedOver = (seen: number, at: number | undefined): boolean => at !== undefined && seen < at

/** The stacks' words: only a bank's slot is a place to look. */
const slotsOf = (place: QuestAwayPlace, from: readonly Spot[]): string[] =>
  place === 'bank' || place === 'sharedBank' ? from.map((s) => slotText(s.location) + (s.tier > 0 ? ` (+${String(s.tier)})` : '')) : []

/** One item's rows: one place, or several when no place has enough. */
function rowsOf(away: { key: string; count: number; stored: readonly WhereEntry[] }, words: Pick<QuestGrabRow, 'item' | 'name' | 'for' | 'quests' | 'ready'>, stacks: (place: QuestAwayPlace) => readonly Spot[], at: number | undefined): Found[] {
  return split(away.stored, away.count).map(({ e, place, take }) => {
    // an older export's place: the newest one's rows say nothing of it
    const from = carriedOver(e.at, at) ? [] : pick(stacks(place), take)
    return { row: { key: `${place}|${away.key}`, place, take, slots: slotsOf(place, from), ...words }, order: from[0]?.order ?? Number.MAX_SAFE_INTEGER, seen: e.at }
  })
}

/** The rows by place, each place's in slot order. */
function placesOf(found: readonly Found[], at: number | undefined): QuestGrabPlace[] {
  return QUEST_GRAB_PLACES.flatMap((place) => {
    const list = found.filter((f) => f.row.place === place).sort((a, b) => a.order - b.order || a.row.name.localeCompare(b.row.name))
    if (list.length === 0) return []
    const seen = Math.max(...list.map((f) => f.seen))
    const old = place !== 'collection' && carriedOver(seen, at)
    return [{ place, label: questGrabPlaceLabel(place), ...(old ? { from: seen } : {}), rows: list.map((f) => f.row) }]
  })
}

/** The list: each place with its rows, in the order of its slots. */
export function questGrab(x: QuestGrabInput): QuestGrab {
  const { where, at } = x.inventory ?? {}
  if (where === undefined) return NO_GRAB
  const spots = spotsOf(x.rows, x.itemKey)
  const takers = takersOf(x.graph, x.itemKey)
  const spelled = gameKeys(x.items, x.itemKey)
  const found = [...questPlanItemNeeds(x.graph, [], x.items, x.itemKey)].flatMap(([key, need]) => {
    const away = questAwayOf(key, need.have, need.need, where)
    if (away === undefined) return []
    const steps = takers.get(key) ?? []
    const keys = [key, ...(spelled.get(key) ?? [])]
    return rowsOf(
      { key, count: away.count, stored: where.get(key) ?? [] },
      { item: need.item, name: questItemShownName(need.item, x.items[need.item]), for: [...new Set(steps.map(stepWords))], quests: questsOf(steps, x.questName), ready: steps.some((p) => p.state === 'ready') },
      (place) => keys.flatMap((k) => spots.get(`${place}|${k}`) ?? []),
      at
    )
  })
  return { places: placesOf(found, at), ...(at === undefined ? {} : { at }) }
}

/** The quests the steps are in, by name. */
const questsOf = (steps: readonly QuestGraphNode[], name: QuestGrabInput['questName']): string[] => [...new Set(steps.flatMap((p) => p.own))].map((page) => name?.(page) ?? page)

/** A quest item's key to the game spellings the export files it under (questLootWarn.ts `questItemAliases`, turned round). */
function gameKeys(items: QuestItemIndex, itemKey: ItemKey): Map<string, string[]> {
  const out = new Map<string, string[]>()
  for (const [game, quest] of questItemAliases(items, itemKey)) for (const q of quest) out.set(q, [...(out.get(q) ?? []), game])
  return out
}
