// shared/quests/questGraphApart.ts - two quests' steps that give an item of the same name from different NPCs, and the
// ticks that go with them. Pure; questGraph.ts asks it while it walks.
//
// ONE NODE PER ITEM merges what two planned quests both ask for. A step that GIVES the item is more than the item: "A
// Sealed Letter" is what Brin Stolunger gives for a Full Arena Sack and what Guard Cheslin gives for four Illusion cards,
// and the game has dozens of such names (a note, a tattered note, a journal). Keyed by the name, the second quest's step
// was thrown away with every step under it (376 of the 8,898 ordered pairs of quests that share an item), and the Keep
// lines and Sell warnings never named what those steps need (2026-12-16: Cheslin's Illusion Cards planned beside Steel Warrior
// Initiation asked for none of the cards). Steps naming the same NPC are one step, as before; so are two kills or loots
// of one item (another mob for the same thing) and steps that name no NPC.

import { splitTickKey } from './questProgressStore'
import type { TNode } from './questTemplate'

/** A person gives it: a hand-in or a talk. */
const given = (t: TNode): boolean => t.kind === 'hand' || t.kind === 'talk'

const person = (t: TNode): string => (t.npc ?? t.from ?? '').toLowerCase().replace(/^(?:an?|the) /, '')

/** "Stanos" and "Stanos Herkanor" are one person. */
const sameGiver = (a: string, b: string): boolean => a === b || a.startsWith(b + ' ') || b.startsWith(a + ' ')

/** Two quests' own steps for one item name, at least one a person's gift, from two people or one given and one looted
 *  (The Regurgitonic feeds Mammoth for the Bayle List II, the Bonethunder Staff Quest kills him for it): two things, not
 *  one. A step drawn in parts or with its parts' ticks (questYieldSplit.ts) keeps its keys, so it stays merged. */
export function questGivenApart(a: TNode, b: TNode): boolean {
  if (a === b || a.page === b.page || a.stepId === undefined || b.stepId === undefined || !(given(a) || given(b))) return false
  if ([a, b].some((t) => t.tickWith !== undefined || t.splitInto !== undefined || t.splitOf !== undefined)) return false
  const [x, y] = [person(a), person(b)]
  return x !== '' && y !== '' && (given(a) !== given(b) || !sameGiver(x, y))
}

/** A step of one quest with nothing under it gives way to another quest's step for the same item that has a chain: the
 *  chain would not be drawn ("Tell Kizzie Mintopp ..." beside the three Honeycombs she takes for the Honey Jum). */
export const questChainOnly = (kept: TNode, t: TNode): boolean => kept !== t && kept.page !== t.page && kept.kids.length === 0 && t.kids.length > 0 && kept.kind !== 'gate' && kept.kind !== 'quest' && t.kind !== 'quest'

/** The key of a step drawn apart: its page's and its own, as a second step of one quest giving the item is keyed. */
export const questApartKey = (t: TNode): string => 's:' + t.page + ':' + (t.stepId ?? '')

interface Ticked {
  own: ReadonlySet<string>
  alsoTicks: ReadonlySet<string>
  notTicks: Set<string>
}

/**
 * A tick one node took in under another node's key is not that other node's: a page's plain "get X" that became another
 * quest's last step (`alsoTicks`: `<page>|i:x`) read done on the step keyed `i:x` too, since that one serves the page.
 */
export function questTicksApart(nodes: ReadonlyMap<string, Ticked>): void {
  for (const taker of nodes.values()) {
    for (const tick of taker.alsoTicks) {
      const { page, key } = splitTickKey(tick)
      const other = nodes.get(key)
      if (page !== undefined && other !== undefined && other !== taker && !other.own.has(page)) other.notTicks.add(tick)
    }
  }
}
