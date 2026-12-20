// shared/quests/questCameBack.ts - an item two hand-ins of a quest both take: the one copy again (the first NPC handed it
// back, or the second hand-in is the other choice), or a copy each. Pure; questStepTree.ts `source` asks it.
//
// Until 2026-12-16 every later hand-in of an item took it back from the one before, so the plan asked for one hand-in's
// worth and the player sold the rest: Totemic Armor's eight Dufrenite read 4, Scaled Mystic Armor's two Star Rubies 1,
// Drolvarg Teeth's four canines 3. No page says an NPC keeps what it is given, so a copy each is the rule and coming back
// needs a reason. Measured over the pack that day: 113 such pairs on 38 pages, each read against its page.

import type { TNode } from './questTemplate'
import type { QuestItemInfo, QuestStep } from './types'

const lower = (s: string): string => s.toLowerCase()

const flagged = (info: QuestItemInfo | undefined, flag: RegExp): boolean => (info?.flags ?? []).some((f) => flag.test(f))
const LORE = /^lore/i
const NO_TRADE = /^no[ -]?(?:drop|trade)/i

const countOf = (s: QuestStep, x: string): number => [...(s.gives ?? []), ...(s.needs ?? [])].filter((g) => lower(g.item) === x).reduce((most, g) => Math.max(most, g.count ?? 1), 1)

const handsOver = (s: QuestStep): string => [...new Set((s.gives ?? []).map((g) => lower(g.item)))].sort().join('|')

const yieldsNothing = (s: QuestStep): boolean => (s.receives?.length ?? 0) === 0
const sameNpc = (a: QuestStep, b: QuestStep): boolean => lower(a.npc ?? '') === lower(b.npc ?? '')

/**
 * X, handed over in `gave`, is the same copy `taker` takes:
 *  - the player can hold only one (Lore), or the two hand over the same things and one of those is Lore (The Penance: the
 *    book goes with the Filled Penance Bag to the quest giver of one's class);
 *  - the two hand over the same things to two NPCs and neither gives a thing for it: shown around, or the other choice
 *    (the Potion of Marr's eight sentries; "the option of returning the letter to either Sir Lucan or Raltur"; the good
 *    and the evil version of Deathfist Slashed Belts);
 *  - an item that cannot be traded, or that no page describes, one each, went to another NPC that gave nothing for it (the
 *    Burning Soul of the Pious to Lord Grimrot, then to Luxio Nulsis).
 * Anything else is used up: what was given for something (Grud crushes a Dufrenite), or to the same NPC again.
 */
export function questCameBack(gave: QuestStep, taker: QuestStep, item: string, info: (name: string) => QuestItemInfo | undefined): boolean {
  const same = handsOver(gave) === handsOver(taker)
  if (flagged(info(item), LORE) || (same && (gave.gives ?? []).some((g) => flagged(info(g.item), LORE)))) return true
  if (!yieldsNothing(gave) || sameNpc(gave, taker)) return false
  if (same && yieldsNothing(taker)) return true
  const x = lower(item)
  return countOf(gave, x) === 1 && countOf(taker, x) === 1 && (info(item) === undefined || flagged(info(item), NO_TRADE))
}

/** How often the earlier hand-in is needed for what `taker` takes back of it: never once per copy (two belts shown to one
 *  guard are the one belt the other takes). */
export const questBackRuns = (gave: QuestStep, item: string, n: number): number => Math.ceil(n / countOf(gave, lower(item)))

/**
 * `node` takes back X, which `from` was given: the one time it was done, whatever else the step takes from it. Two things
 * back from one hand-in (the Filled Penance Bag and the book) are that hand-in once, and so is what it gave beside them;
 * the edge names each (`items`) so the graph counts the hand-in by its most-asked item (questYieldSplit.ts).
 */
export function questBackEdge(node: TNode, from: TNode, item: string, runs: number): void {
  if (node === from) return
  const old = node.kids.find((e) => e.t === from)
  if (old === undefined) node.kids.push({ t: from, n: runs, items: [{ item, count: runs }], back: true })
  else {
    old.back = true
    old.items ??= from.item === undefined ? [] : [{ item: from.item, count: old.n }]
    if (!old.items.some((g) => lower(g.item) === lower(item))) old.items.push({ item, count: runs })
    old.n = Math.max(old.n, runs)
  }
}

/** A player's own tradeskill kit, kept through every combine made in it (a quest's own bag is used up). */
export const questOwnKit = (item: string): boolean => /\b(?:mortar and pestle|sewing kit|fletching kit|jewel(?:er'?s|l?er'?s|ry) kit|tool ?box|tackle box)$/i.test(item)
