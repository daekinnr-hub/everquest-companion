// shared/quests/questFinalReward.ts - what a quest's LAST step gives (owner 2026-12-16, the Monk Epic's final box read
// "Robe of the Lost Circle +2 more": the page's Rewards list names every robe on the way, the final turn-in gives
// Celestial Fists). Pure.
//
// A page lists every reward it ever hands out. One that another step of the quest already gives, or that a step takes
// in (a headband handed over for the next headband), is on the way, not the end: it never titles the final step, never
// stands for the quest in another quest's box, and never makes a "Next" (questNextChain.ts). Left as listed when that
// would leave nothing (Collier's six weapons, each its own combine), for an armour set (each piece is its own root)
// and for a page with no steps.

import type { TNode } from './questTemplate'

const lower = (s: string): string => s.toLowerCase()

/** Every node of a quest's tree (its roots, each piece of an armour set, and all below), once. */
export function questTreeNodes(root: TNode): TNode[] {
  const seen = new Set<TNode>()
  const visit = (t: TNode): void => {
    if (seen.has(t)) return
    seen.add(t)
    for (const e of t.kids) visit(e.t)
  }
  for (const r of [root, ...(root.alsoRoots ?? [])]) visit(r)
  return [...seen]
}

/** The items a step of the tree yields by its own line (a leaf to get and another quest's box yield none). */
const yieldsOf = (t: TNode): string[] => (t.kind === 'quest' || (t.kind === 'item' && t.stepId === undefined) ? [] : [...(t.yields ?? []), ...(t.item === undefined ? [] : [t.item])])

/** Another step like the last one, handing over the same thing for another reward, is another choice, not the way to it
 *  (Collier's one Thick Caustic Liquid forged onto any of six weapons). */
function otherChoice(t: TNode, last: TNode): boolean {
  const mine = new Set((last.gives ?? []).map((g) => lower(g.item)))
  return t.kind === last.kind && (t.npc ?? '') === (last.npc ?? '') && (t.gives ?? []).some((g) => mine.has(lower(g.item)))
}

/** "... to receive Sanctum Guardian's Earring (CLR DRU MNK SHM)": the page gives that reward to those classes, so it is
 *  where their quest ends even when the next line trades it on for other classes (The Spirit of Garzicor, 2026-12-16). */
const FOR_CLASSES = /\((?:(?:WAR|CLR|PAL|RNG|SHD|SK|DRU|MNK|BRD|ROG|SHM|NEC|WIZ|MAG|ENC|BST|BER)\b[ ,/]*)+\)/

/** What step `t` shows to be on the way to the last one: all it hands over, the thing it stands for getting, and what it
 *  gives itself when it is an earlier step of a page that writes its last one. */
function onTheWay(t: TNode, last: TNode): string[] {
  const given = (t.gives ?? []).map((g) => g.item)
  if (t === last) return given
  const got = t.kind === 'item' && t.item !== undefined ? [t.item] : []
  return [...given, ...got, ...(last.stepId === undefined || otherChoice(t, last) ? [] : yieldsOf(t))]
}

/**
 * The rewards the quest ends in, the final step's own first. `last` is the last step as the page wrote it, before the
 * builder names it by a reward; a hand-in to the giver the builder adds (`stepId` unset) gives what no step takes in.
 */
export function questFinalRewards(last: TNode, rewards: readonly string[]): string[] {
  if (rewards.length < 2) return [...rewards]
  const own = new Set(last.stepId === undefined ? [] : yieldsOf(last).map(lower))
  const nodes = questTreeNodes(last)
  const passed = new Set(nodes.flatMap((t) => onTheWay(t, last)).map(lower))
  const ends = new Set([...own, ...nodes.filter((t) => FOR_CLASSES.test(t.text ?? '')).flatMap(yieldsOf).map(lower)])
  const left = rewards.filter((r) => ends.has(lower(r)) || !passed.has(lower(r)))
  const first = left.filter((r) => own.has(lower(r)))
  return left.length === 0 ? [...rewards] : [...first, ...left.filter((r) => !first.includes(r))]
}
