// shared/quests/questLootWarn.ts — a warning before an item the plan still needs is lost (plan D31:
// "some sort of loot warning (drops, pickup, vendor offered to buy) so the user doesn't accidently
// sell somethihng they need"; "(fro tracked quests only)"). Tracked means in the Quests tab's plan.
// Pure: what the plan still needs, which moment fires, and the words.
//
//   keep   an item was looted (the loot module's new row): "Keep: Bat Wing, 2 of 4 for X"
//   offer  a merchant named a price for it (the offer line, before the sale): marked red
//   lost   it was sold, auto-sold on loot ("Auto-sold: X (quest). Take it off auto-sell."), or destroyed: "You sold a Bat Wing you need for X (now 1 of 4)"
//
// Each moment is a line in the Event log and the Quests overlay's Status section (owner, 2026-12-02:
// "a message in the Event log"; shared/quests/questItemLog.ts) and its alert, silent unless the player
// turns a sound on. "Don't warn on every loot": a loot the plan already had enough of raises nothing.
//
// THE EPIC KEEP LIST (owner, 2026-12-04: "any epic, configurable ... show all and they can remove what
// they don't want"; questEpicKeep.ts) raises the same three moments for an epic's item outside the
// plan, worded as the epic list's ("Keep (epic): ...", "for Necromancer Epic Quest (epic keep list)")
// and carrying the epic's page for a link. An item the plan's open steps need is the plan's alone.
//
// THE PLAN'S SUMMED NEED AGAINST WHAT IS HELD (plan D25's counts): the need is every open step's
// count of the item across the plan (`questItemsNeeded`, steps already done left out unless a step still open takes
// the item: `questPlanItemNeeds`); the held count
// is the evidence's (the Sky reconcile less hand-ins and, now, sales). A fifth when four are needed is
// not flagged on loot; selling one of five when four are needed is not flagged either.

import type { LootEvent } from '../types'
import type { ItemKey } from './questEvidence'
import type { QuestGraph, QuestGraphNode } from './questGraphTypes'
import { questItemsNeeded } from './questPlan'
import type { QuestSale } from './questLootLines'
import { questItemGameSpelling } from './questItemSpelling'
import type { QuestItemIndex } from './types'
import { INVENTORY_EXPORT_COMMAND } from '../outputs/heldExport'

export interface QuestItemNeed {
  item: string
  /** summed over the plan's open steps */
  need: number
  have: number
  /** plan quests it serves, in plan order (the epic list: the kept epics that take it) */
  quests: string[]
  /** absent: the plan's need; 'epic': the epic keep list's (questEpicKeep.ts); 'otherWay': only a step not drawn takes it */
  from?: 'epic' | 'otherWay'
}

/**
 * A step that takes the node's item is still open: a parent not done whose edge to it counts a copy (an order edge, a
 * lent container, counts none). The item is protected while one is, whatever its own get step says (owner, 2026-12-10:
 * he ticked the Shaman Epic's "Talk to Abe the Abandoned", the arrow's own step, and the merchant's offer for the Broken
 * Arrow raised nothing while the greater spirit's step that takes it was still open). Ticking that step done ends it.
 */
function takenByOpenStep(g: QuestGraph, node: QuestGraphNode): boolean {
  return node.parents.some((key) => {
    const p = g.byKey.get(key)
    return p !== undefined && p.state !== 'done' && (p.kidCounts[p.kids.indexOf(node.key)] ?? 0) > 0
  })
}

/**
 * Every item the plan's open steps still take, by counting key: a step not done, or a done one (ticked, handed in)
 * whose item a step still open takes (`takenByOpenStep`). The counts are the rows' own (need summed over the plan,
 * have as held).
 */
export function questPlanItemNeeds(g: QuestGraph, plan: readonly string[], items: QuestItemIndex, itemKey: ItemKey): Map<string, QuestItemNeed> {
  const out = new Map<string, QuestItemNeed>()
  for (const r of questItemsNeeded(g, plan, items)) {
    const node = g.byKey.get(r.node)
    if (node === undefined || r.item === '' || (node.state === 'done' && !takenByOpenStep(g, node))) continue
    const k = itemKey(r.item)
    const prev = out.get(k)
    if (prev === undefined) out.set(k, { item: r.item, need: r.need, have: r.have, quests: [...r.for] })
    else out.set(k, { ...prev, need: prev.need + r.need, have: Math.max(prev.have, r.have), quests: [...new Set([...prev.quests, ...r.for])] })
  }
  return out
}

/**
 * What must never be sold: the plan's needs, and what the steps it does not draw take, a way not shown or a step the page
 * calls optional (questGraphTrim.ts). The Keep line, the tables and Grab from bank ask only for the first; the words
 * about a sale read both, so an item held for a way not shown is never an item to sell (owner 2026-12-16's job, safety).
 */
export function questPlanSellNeeds(g: QuestGraph, plan: readonly string[], items: QuestItemIndex, itemKey: ItemKey): Map<string, QuestItemNeed> {
  const out = questPlanItemNeeds(g, plan, items, itemKey)
  if (g.full === undefined) return out
  for (const [k, n] of questPlanItemNeeds(g.full, plan, items, itemKey)) {
    const own = out.get(k)
    if (own === undefined) out.set(k, { ...n, from: 'otherWay' })
    else if (n.need > own.need) out.set(k, { ...own, need: n.need })
  }
  return out
}

/**
 * The quest's own key for the game's spelling of an item the pack found under another page
 * (`QuestItemInfo.page`: the page writes `Head`, the game loots `Head of Sir Edwin Motte`), or of a
 * no-record item without its leading article (questItemSpelling.ts: `Small Gem` for `A Small Gem`):
 * the game spelling's key to the quest spellings' keys. Built once per item index.
 */
const ALIASES = new WeakMap<QuestItemIndex, WeakMap<ItemKey, ReadonlyMap<string, readonly string[]>>>()
export function questItemAliases(items: QuestItemIndex, itemKey: ItemKey): ReadonlyMap<string, readonly string[]> {
  const byKey = ALIASES.get(items) ?? new WeakMap<ItemKey, ReadonlyMap<string, readonly string[]>>()
  ALIASES.set(items, byKey)
  const known = byKey.get(itemKey)
  if (known !== undefined) return known
  const out = new Map<string, string[]>()
  for (const [name, info] of Object.entries(items)) {
    const spelling = questItemGameSpelling(name, info)
    if (spelling === undefined) continue
    const from = itemKey(spelling)
    const to = itemKey(name)
    const tos = out.get(from) ?? []
    // two quest spellings of one key are one item (`A note`, `a note`): the evidence fold adds each key once
    if (from !== to && !tos.includes(to)) out.set(from, [...tos, to])
  }
  byKey.set(itemKey, out)
  return out
}

/**
 * The plan's need for an item as the log names it: under its own key, else under a quest spelling the
 * pack resolved to that name (`questItemAliases`), with what is held under the game's name counted.
 */
export function questNeedOf(
  needs: ReadonlyMap<string, QuestItemNeed>,
  item: string,
  o: { itemKey: ItemKey; aliases?: ReadonlyMap<string, readonly string[]>; held?: Readonly<Record<string, number>> }
): QuestItemNeed | undefined {
  const key = o.itemKey(item)
  const own = needs.get(key)
  if (own !== undefined) return own
  for (const k of o.aliases?.get(key) ?? []) {
    const n = needs.get(k)
    if (n !== undefined) return { ...n, have: Math.max(n.have, o.held?.[key] ?? 0) }
  }
  return undefined
}

/**
 * Every item any step of the plan could need, whatever its state: the keys `questPlanItemNeeds` can
 * ever answer for this plan. The node set does not read the evidence or the ticks (only the states do),
 * so this holds while the plan and the data stand, and an item outside it can raise no warning.
 */
export function questPlanItemKeys(g: QuestGraph, plan: readonly string[], items: QuestItemIndex, itemKey: ItemKey): Set<string> {
  const out = new Set<string>()
  // the ways not shown too (`questPlanSellNeeds`): a pick changes what is drawn, never the whole graph
  for (const r of questItemsNeeded(g.full ?? g, plan, items)) if (r.item !== '') out.add(itemKey(r.item))
  return out
}

export type QuestItemSignal = 'questItemKeep' | 'questItemOffer' | 'questItemLost'

/** What happened to the item, as the log said it. */
export type QuestItemEvent =
  | { kind: 'looted'; item: string; count: number }
  | { kind: 'offered'; item: string; merchant: string }
  | { kind: 'sold' | 'autosold' | 'destroyed'; item: string; count: number }

export interface QuestItemWarning {
  signal: QuestItemSignal
  /** the full line for the alert's history */
  text: string
  /** the short line for the Event log and the overlay's Status section ("Keep: Bat Wing, 2 of 4") */
  short: string
  /** the plan quests it serves, said once ("Zimel's Blades (SoulFire) and 1 more") */
  quest: string
  /** the banner's and the voice's `{captures}` */
  captures: Record<string, string>
  /** the epic list's warning: the first epic's quest page, for a link */
  page?: string
}

/** "Zimel's Blades (SoulFire)", or "X and 2 more". */
export function questNames(quests: readonly string[]): string {
  const [first] = quests
  if (first === undefined) return 'your plan'
  return quests.length === 1 ? first : `${first} and ${String(quests.length - 1)} more`
}

const LOST_VERB: Record<'sold' | 'autosold' | 'destroyed', string> = { sold: 'sold', autosold: 'auto-sold', destroyed: 'destroyed' }
const LOST_WORD: Record<'sold' | 'autosold' | 'destroyed', string> = { sold: 'Sold', autosold: 'Auto-sold', destroyed: 'Destroyed' }

/** The words that tell the plan's warning from the epic list's. */
const WORDS = {
  plan: { keep: 'Keep', offer: 'Needed', lost: LOST_WORD, tail: '' },
  epic: { keep: 'Keep (epic)', offer: 'Epic item', lost: { sold: 'Sold (epic)', autosold: 'Auto-sold (epic)', destroyed: 'Destroyed (epic)' }, tail: ' (epic keep list)' },
  otherWay: { keep: 'Keep', offer: 'Needed (another way)', lost: LOST_WORD, tail: ' (a way or an optional step not shown)' }
} as const

/**
 * The Keep line. Under the export-only count a loot is counted from the log until the next export (owner, 2026-12-06:
 * "it should attempt to track from inventory export to next one"): the short line says so, the full line says how to
 * make it stick.
 */
function keepWarning(x: { keep: string; need: QuestItemNeed; quest: string; base: Record<string, string>; page: { page?: string }; sinceExport: boolean }): QuestItemWarning {
  const since = x.sinceExport ? ' (since export)' : ''
  const short = `${x.keep}: ${x.need.item}, ${String(x.need.have)} of ${String(x.need.need)}${since}`
  const tail = x.sinceExport ? `: type ${INVENTORY_EXPORT_COMMAND} to count it from your inventory` : ''
  return { signal: 'questItemKeep', text: `${short} for ${x.quest}${tail}`, short, quest: x.quest, captures: x.base, ...x.page }
}

/** The loss line: sold, auto-sold on loot (with its fix), or destroyed, while the plan is still short. */
function lostWarning(
  ev: { kind: 'sold' | 'autosold' | 'destroyed'; item: string; count: number },
  need: QuestItemNeed,
  x: { w: (typeof WORDS)[keyof typeof WORDS]; quest: string; base: Record<string, string>; page: { page?: string } }
): QuestItemWarning | null {
  const { w, quest, base, page } = x
  if (need.have >= need.need) return null
  const verb = LOST_VERB[ev.kind]
  // An auto-sell on loot (the game's "You looted X ... and sold it for free", how Malkil lost three Hearts of Frost)
  // names the fix: the item is on the player's auto-sell list (owner 2026-12-07, AS1: "lets get this all done").
  if (ev.kind === 'autosold') {
    const fix = 'Take it off auto-sell.'
    const short = `${w.lost.autosold}: ${need.item} (${quest}). ${fix}`
    const text = `You auto-sold ${ev.count > 1 ? String(ev.count) : 'a'} ${need.item} on loot, needed for ${quest} (now ${String(need.have)} of ${String(need.need)}). ${fix}`
    return { signal: 'questItemLost', text, short, quest, captures: { ...base, verb, count: String(ev.count) }, ...page }
  }
  const short = `${w.lost[ev.kind]}: ${need.item}, now ${String(need.have)} of ${String(need.need)}`
  return { signal: 'questItemLost', text: `You ${verb} ${ev.count > 1 ? String(ev.count) : 'a'} ${need.item} you need for ${quest} (now ${String(need.have)} of ${String(need.need)})`, short, quest, captures: { ...base, verb, count: String(ev.count) }, ...page }
}

/**
 * The warning an event raises, or null. `need` is the plan's (or the epic list's) need for the item
 * with `have` read AFTER the event (a loot is counted, a sale or a destroy taken off); an offer
 * changes nothing yet.
 */
export function questItemWarning(ev: QuestItemEvent, need: QuestItemNeed | undefined, opts: { sinceExport?: boolean } = {}): QuestItemWarning | null {
  if (need === undefined || need.need <= 0) return null
  const w = WORDS[need.from ?? 'plan']
  const quest = `${questNames(need.quests)}${w.tail}`
  const page = need.from === 'epic' && need.quests[0] !== undefined ? { page: need.quests[0] } : {}
  const base = { item: need.item, quest, have: String(need.have), need: String(need.need) }
  if (ev.kind === 'looted') {
    // the loot was needed only when the count before it was short
    if (need.have - ev.count >= need.need) return null
    return keepWarning({ keep: w.keep, need, quest, base, page, sinceExport: opts.sinceExport === true })
  }
  if (ev.kind === 'offered') {
    // selling one would leave the plan short
    if (need.have > need.need) return null
    return { signal: 'questItemOffer', text: `${need.item} is needed for ${quest} (you have ${String(need.have)} of ${String(need.need)})`, short: `${w.offer}: ${need.item} offered to a merchant`, quest, captures: { ...base, merchant: ev.merchant }, ...page }
  }
  return lostWarning(ev, need, { w, quest, base, page })
}

// ---- new rows since the last look -------------------------------------------------------------

/** How old a row may be and still be news: a replayed or re-read log never warns. */
export const QUEST_ITEM_LIVE_MS = 2 * 60_000

/** Where the last look got to: the newest time seen and how many rows carried it. */
export interface SeenMark {
  ts: number
  atTs: number
}

export const NO_MARK: SeenMark = { ts: Number.NEGATIVE_INFINITY, atTs: 0 }

const byTs = (a: { ts: number }, b: { ts: number }): number => a.ts - b.ts

/**
 * The rows newer than the mark that are still live, and the new mark. Rows need not arrive sorted.
 * One pass, no copy of the list: a row is read as if the list were sorted by time (stably), so the
 * rows at the mark's own second are skipped in list order, and only the fresh few are sorted.
 */
export function freshRows<T extends { ts: number }>(rows: readonly T[], mark: SeenMark, now: number): { fresh: T[]; mark: SeenMark } {
  let skip = mark.atTs
  let top = Number.NEGATIVE_INFINITY
  let atTop = 0
  const fresh: T[] = []
  for (const r of rows) {
    if (r.ts > top) {
      top = r.ts
      atTop = 1
    } else if (r.ts === top) atTop++
    if (r.ts < mark.ts) continue
    if (r.ts === mark.ts && skip > 0) {
      skip--
      continue
    }
    if (now - r.ts <= QUEST_ITEM_LIVE_MS) fresh.push(r)
  }
  fresh.sort(byTs)
  if (rows.length === 0 || top < mark.ts) return { fresh, mark }
  return { fresh, mark: { ts: top, atTs: atTop } }
}

/**
 * A mark that also remembers the list it was taken from (its length and last row), so a list that only
 * grew is read from where the last look stopped (efficiency review 2026-12-03, #4: the loot module's
 * snapshot is append-only, `basis.rows.concat(...)` in shared/lootFrame.ts, and holds 11k rows).
 * `len` 0 means the next look reads the whole list.
 */
export interface TailMark extends SeenMark {
  len: number
  last: unknown
}

export const NO_TAIL: TailMark = { ...NO_MARK, len: 0, last: undefined }

/**
 * `freshRows` for a list that usually grows at the end: the same rows, in the same order, and the same
 * mark. When the list still starts with the one the mark was taken from (same length reached, same last
 * row), only the rows after it are read; anything else (a character switch, a history swap) reads the
 * whole list. The tail read needs the mark to be the list's own top, which a whole read only promises
 * when it moved the mark (a list whose newest row is older than the mark keeps the old mark).
 */
export function freshTail<T extends { ts: number }>(rows: readonly T[], mark: TailMark, now: number): { fresh: T[]; mark: TailMark } {
  const grew = mark.len > 0 && rows.length >= mark.len && rows[mark.len - 1] === mark.last
  if (!grew) {
    const whole = freshRows(rows, mark, now)
    const own = whole.mark !== mark
    return { fresh: whole.fresh, mark: { ts: whole.mark.ts, atTs: whole.mark.atTs, len: own ? rows.length : 0, last: own ? rows.at(-1) : undefined } }
  }
  // Every earlier row was seen, and the mark is their top: a new row at the mark's second or later is news.
  let top = mark.ts
  let atTop = mark.atTs
  const fresh: T[] = []
  for (let i = mark.len; i < rows.length; i++) {
    const r = rows[i]
    if (r.ts > top) {
      top = r.ts
      atTop = 1
    } else if (r.ts === top) atTop++
    if (r.ts >= mark.ts && now - r.ts <= QUEST_ITEM_LIVE_MS) fresh.push(r)
  }
  fresh.sort(byTs)
  return { fresh, mark: { ts: top, atTs: atTop, len: rows.length, last: rows.at(-1) } }
}

/** A loot module row as the warning reads it: kept (looted), sold on loot, destroyed, or none. */
export function lootItemEvent(e: Pick<LootEvent, 'item' | 'disposition' | 'count'>): QuestItemEvent | null {
  const count = e.count ?? 1
  if (e.disposition === undefined) return { kind: 'looted', item: e.item, count }
  if (e.disposition === 'sold') return { kind: 'autosold', item: e.item, count }
  if (e.disposition === 'destroyed') return { kind: 'destroyed', item: e.item, count }
  return null
}

/** A booked sale as the warning reads it. */
export const saleItemEvent = (s: QuestSale): QuestItemEvent => ({ kind: 'sold', item: s.item, count: s.count })

// ---- the alerts' words -----------------------------------------------------------------------

export const QUEST_ITEM_KEEP_BANNER = 'Keep: {item}, {have} of {need} for {quest}'
export const QUEST_ITEM_OFFER_BANNER = '{item} is needed for {quest} (you have {have} of {need})'
export const QUEST_ITEM_LOST_BANNER = 'You {verb} {item} you need for {quest} (now {have} of {need})'
