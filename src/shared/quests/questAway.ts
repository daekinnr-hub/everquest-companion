// shared/quests/questAway.ts — a held item that is NOT ON YOU: in the bank, the shared bank, the Tradeskill Depot, the
// Dragon's Hoard (or probably moved there), the Equipment key ring or the collection book. Pure.
//
// Owner, 2026-12-08, on Ancient Sword Blade's "TURN IN · 3 OF 3 IN HAND" and "Ready" while Block of Permafrost sat in
// Bank 4-6: "this is lying!!!! It's not in my hand it's in my bank!!!! fix it!!!!", and on the look: "make it like
// YELLOW with IN bank or something". The held count (questEvidence.ts) is every copy the player owns, wherever it is;
// this splits it by WHERE, from the per-storage counts the inventory export work already keeps
// (outputs/storageSnapshots.ts, read through the Quests tab's `WhereIndex`, outputs/heldWhere.ts). No new reader.
//
// ON YOU is the held count less every stored copy: the bags, worn and cursor of the export, plus what the log shows
// arriving after it (loot and buys land in the bags), less hand-ins after it. A step is held either way (Hide complete
// and the graph's states do not change); only the words, the yellow and the hand-in's status do: an input held but
// not on you reads "In bank" in yellow, its hand-in is not Ready but "Get from bank first", and "in hand" counts only
// what is on you ("2 of 3 in hand · 1 in bank").

import type { WhereEntry, WhereIndex } from '../outputs/heldWhere'
import { questHeldNeed } from './questHeld'
import type { QuestGraphNode } from './questGraphTypes'

/** A place a held copy can be that is not on you. */
export type QuestAwayPlace = Exclude<WhereEntry['storage'], 'carried'>

/** The copies of a node's item the step needs that are not on you. */
export interface QuestAway {
  /** the place holding the most of them */
  place: QuestAwayPlace
  /** how many of the needed copies are not on you */
  count: number
  /** how many copies the step takes, set when more than one: the words then name the count, never "3 of 3 · In Dragon's
   *  Hoard" with one in the bags (owner 2026-12-10, Warrior Epic's Red Dragon Scales: 1 in bags, 3 in the Hoard) */
  of?: number
  /** the newest inventory export time the counts are from (epoch ms) */
  at?: number
}

/** "in bank", "in Dragon's Hoard": the short place words after a count ("1 in bank"). */
const PLACE_IN: Record<QuestAwayPlace, string> = {
  keyring: 'on key ring',
  bank: 'in bank',
  sharedBank: 'in shared bank',
  personalDepot: 'in Tradeskill Depot',
  hoard: "in Dragon's Hoard",
  moved: 'probably in Hoard or Depot',
  collection: 'in collection'
}

/** "Get from bank first": the hand-in's status when every input is held but one is stored. */
const PLACE_FETCH: Record<QuestAwayPlace, string> = {
  keyring: 'Take off key ring first',
  bank: 'Get from bank first',
  sharedBank: 'Get from shared bank first',
  personalDepot: 'Get from Tradeskill Depot first',
  hoard: "Get from Dragon's Hoard first",
  moved: 'Get from Hoard or Depot first',
  collection: 'Take out of collection first'
}

/** "take it out": what to do, after the place. */
const PLACE_ACT: Record<QuestAwayPlace, string> = {
  // owner, 2026-12-08: a key ring item must be moved out by hand (Add All skips the key ring too)
  keyring: 'take it out of the Equipment key ring',
  bank: 'take it out of the bank',
  sharedBank: 'take it out of the shared bank',
  personalDepot: 'take it out of the Tradeskill Depot',
  hoard: "take it out of the Dragon's Hoard",
  moved: 'take it out (not in your last export: probably moved to your Hoard or Depot)',
  collection: 'take it out of the collection window'
}

/** The graph node's short badge word in place of "held" / "ready" (it has 34 px). */
const PLACE_BADGE: Record<QuestAwayPlace, string> = { keyring: 'ring', bank: 'bank', sharedBank: 'shared', personalDepot: 'depot', hoard: 'hoard', moved: 'stored', collection: 'book' }

/** The badge word of a node held but not on you, or ready with an input not on you; undefined otherwise. */
export function questAwayBadge(n: Pick<QuestGraphNode, 'away' | 'fetch'>): string | undefined {
  const place = n.away?.place ?? n.fetch
  return place === undefined ? undefined : PLACE_BADGE[place]
}

/** A node's hover line for it: "In bank: take it out of the bank" or "Get from bank first"; '' otherwise. */
export function questAwayLine(n: Pick<QuestGraphNode, 'away' | 'fetch'>, time?: (ms: number) => string): string {
  if (n.away !== undefined) return `${questAwayTag(n.away)}: ${questAwayWords(n.away, time).replace(/^[^:]*: /, '')}`
  return n.fetch === undefined ? '' : `${questFetchWords(n.fetch)}: an input is held but not on you`
}

/** "In bank": the yellow tag in place of the green tick; "2 in Dragon's Hoard" for a step taking several copies. */
export function questAwayTag(a: Pick<QuestAway, 'place'> & Partial<Pick<QuestAway, 'count' | 'of'>>): string {
  if (a.of !== undefined && a.count !== undefined) return `${String(a.count)} ${PLACE_IN[a.place]}`
  const w = PLACE_IN[a.place]
  return w.charAt(0).toUpperCase() + w.slice(1)
}

/** "take it out of the bank", or "take 2 out of the Dragon's Hoard" for a step taking several copies. */
function awayAct(a: QuestAway): string {
  const act = PLACE_ACT[a.place]
  return a.of === undefined || a.place === 'moved' ? act : act.replace(/^take it out/, `take ${String(a.count)} out`)
}

/** "Get from bank first". */
export const questFetchWords = (place: QuestAwayPlace): string => PLACE_FETCH[place]

/** "in bank: take it out of the bank" with the export's time when known ("as of your inventory export, Dec 8 20:12"). */
export function questAwayWords(a: QuestAway, time?: (ms: number) => string): string {
  const asOf = a.at === undefined || time === undefined || a.place === 'collection' ? '' : ` (as of your inventory export, ${time(a.at)}: bags change between exports)`
  const at = a.of === undefined ? PLACE_IN[a.place] : questAwayTag(a)
  return `${at}: ${awayAct(a)}${asOf}`
}

const isStored = (e: WhereEntry): e is WhereEntry & { storage: QuestAwayPlace } => e.storage !== 'carried'

/**
 * The copies of `key` the step needs (`need`) that are not on you, from `have` (the held count, every place) and the
 * per-storage index. Undefined when enough are on you, nothing is held, or no export says where.
 */
export function questAwayOf(key: string, have: number, need: number, where: WhereIndex | undefined): QuestAway | undefined {
  if (where === undefined || have <= 0 || need <= 0) return undefined
  const entries = where.get(key) ?? []
  const stored = entries.filter(isStored)
  const storedCount = stored.reduce((t, e) => t + e.count, 0)
  if (storedCount <= 0) return undefined
  const onYou = Math.max(0, have - storedCount)
  const short = Math.min(need, have) - onYou
  if (short <= 0) return undefined
  const top = [...stored].sort((a, b) => b.count - a.count)[0]
  const ats = entries.filter((e) => e.storage !== 'moved' && e.storage !== 'collection').map((e) => e.at)
  return { place: top.storage, count: short, ...(need > 1 ? { of: need } : {}), ...(ats.length === 0 ? {} : { at: Math.max(...ats) }) }
}

/** Sets `away` on every node that holds its item (enough for the step) with copies not on you; clears it otherwise. */
export function markAway(nodes: readonly QuestGraphNode[], countKey: (name: string) => string, where: WhereIndex | undefined): void {
  for (const n of nodes) {
    delete n.away
    if (n.item === undefined || n.state !== 'held' || n.kind === 'gate' || n.kind === 'coin') continue
    const a = questAwayOf(countKey(n.item), n.have, questHeldNeed(n), where)
    if (a !== undefined) n.away = a
  }
}

/** A ready step any of whose kids is held but not on you is not Ready: `fetch` names where to get it first. */
export function markFetch(nodes: readonly QuestGraphNode[], byKey: ReadonlyMap<string, QuestGraphNode>): void {
  for (const n of nodes) {
    delete n.fetch
    if (n.state !== 'ready') continue
    const kid = n.kids.map((k) => byKey.get(k)).find((k) => k?.away !== undefined)
    if (kid?.away !== undefined) n.fetch = kid.away.place
  }
}

/** "1 in bank, 1 in collection": the stored inputs of a step taking several things, by place. */
export function questAwaySummary(places: readonly QuestAwayPlace[]): string {
  const by = new Map<QuestAwayPlace, number>()
  for (const p of places) by.set(p, (by.get(p) ?? 0) + 1)
  return [...by].map(([p, c]) => `${String(c)} ${PLACE_IN[p]}`).join(', ')
}
