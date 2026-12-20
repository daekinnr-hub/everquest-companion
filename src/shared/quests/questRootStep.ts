// shared/quests/questRootStep.ts — where a quest's graph ends. PURE.

import { questWordedOtherWay } from './questSameItem'
import type { QuestStep } from './types'

const lower = (s: string): string => s.toLowerCase()

/**
 * The quest's last step among the `drawn` ones. It ends past the last step yielding a reward (owner 2026-12-11: "if a
 * reward is in the middle then we need the steps after") only along what that reward is USED for: a later step (page
 * order, any part) joins when it hands over or needs an item the chain holds (the Soulforge Hammer, the Key to the
 * Peak), or kills or loots the NPC a joined hand-in went to (Bronin, handed the Shank, attacks); what a joined step
 * yields joins the chain. Optional steps, "Or ..." steps and `skip` (a follow-up talk placed elsewhere) never join. The
 * end is the last joined step (`late`), else the paying step, else the last drawn one.
 */
export function questRootStep(drawn: readonly QuestStep[], rewards: ReadonlySet<string>, skip: (s: QuestStep) => boolean = () => false): { step: QuestStep | undefined; late: boolean } {
  const paying = drawn.filter((s) => s.receives?.some((r) => rewards.has(lower(r))))
  const last = paying[paying.length - 1]
  if (last === undefined) return { step: drawn[drawn.length - 1], late: false }
  const held = new Set((last.receives ?? []).map(lower))
  const handedTo = new Set<string>(handsTo(last))
  let end = last
  for (const s of drawn) {
    if (s.order <= last.order || s.optional === true || questWordedOtherWay(s.text) || skip(s) || !joins(s, held, handedTo)) continue
    end = s
    for (const r of s.receives ?? []) held.add(lower(r))
    for (const n of handsTo(s)) handedTo.add(n)
  }
  return { step: end, late: end !== last }
}

/** The NPC a hand-in goes to. */
const handsTo = (s: QuestStep): string[] => (s.kind === 'give' && s.npc !== undefined ? [s.npc] : [])

/** The step uses what the chain holds, or kills or loots an NPC a joined hand-in went to. */
function joins(s: QuestStep, held: ReadonlySet<string>, handedTo: ReadonlySet<string>): boolean {
  if ([...(s.gives ?? []), ...(s.needs ?? [])].some((g) => held.has(lower(g.item)))) return true
  return (s.kind === 'kill' || s.kind === 'loot') && s.npc !== undefined && handedTo.has(s.npc)
}

/** Final steps (with a node, no gate) that each yield a different reward and feed no other step (`parented`): an armour set's pieces, in page order. */
export function questPieceSteps(steps: readonly QuestStep[], drawn: (s: QuestStep) => boolean, parented: ReadonlySet<string>, rewards: ReadonlySet<string>): QuestStep[] {
  const byReward = new Map<string, QuestStep>()
  for (const s of steps) {
    const r = s.receives?.find((x) => rewards.has(lower(x)))
    if (drawn(s) && r !== undefined && !parented.has(s.id)) byReward.set(lower(r), s)
  }
  return [...byReward.values()].sort((a, b) => a.order - b.order)
}
