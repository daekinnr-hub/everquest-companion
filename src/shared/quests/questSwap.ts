// shared/quests/questSwap.ts — a quest that ends in a swap you can make any time: its last two combines undo each
// other (Warrior Epic Quest: "Combine Jagged Blade of War in the Red Scabbard" gives Blade of Strategy and Blade of
// Tactics; "Combine Blade of Strategy and Blade of Tactics in the Red Scabbard" gives the Jagged Blade of War back).
// Those two lines are no further steps (owner, 2026-12-10: "an optional swap you can make any time, back and forth"):
// they go from the chain, the step that made the first form is the quest's last, it carries the swap as a note, and
// holding either form finishes the quest (questState.ts `rootHeldProves`). No turn-in to the giver is added
// (questStepTree.ts `finalRoot`).
//
// Only the quest's last two steps, both combines, the second taking exactly what the first gives (less what both take,
// the container) and giving exactly what the first takes, and an earlier step making that first form. Measured
// 2026-12-10 over the whole pack: Warrior Epic Quest is the only page with such a pair.

import type { TNode } from './questTemplate'
import type { QuestStep } from './types'

export interface QuestSwap {
  /** the step whose item is the first form: the quest's last step once the swap is folded */
  at: string
  /** the first form, as the page spells it (the Jagged Blade of War) */
  forms: string[]
  /** the other form, held together (Blade of Strategy, Blade of Tactics) */
  other: string[]
  /** "Switch any time in the Red Scabbard: Jagged Blade of War ⇄ Blade of Strategy + Blade of Tactics" */
  note: string
}

const lower = (s: string): string => s.toLowerCase()
const inputs = (s: QuestStep): string[] => [...(s.gives ?? []), ...(s.needs ?? [])].map((g) => g.item)
const sameSet = (a: readonly string[], b: readonly string[]): boolean => {
  const x = new Set(a.map(lower))
  const y = new Set(b.map(lower))
  return x.size > 0 && x.size === y.size && [...x].every((i) => y.has(i))
}

/** The swap the steps end in, and the steps without its two lines; undefined when they end in none. */
export function questFoldSwap(steps: readonly QuestStep[]): { steps: QuestStep[]; swap: QuestSwap } | undefined {
  const sorted = [...steps].sort((a, b) => a.order - b.order)
  const [b, c] = sorted.slice(-2)
  if (sorted.length < 3 || b.kind !== 'craft' || c.kind !== 'craft') return undefined
  const inC = new Set(inputs(c).map(lower))
  const container = inputs(b).filter((i) => inC.has(lower(i)))
  const kept = new Set(container.map(lower))
  const forms = inputs(b).filter((i) => !kept.has(lower(i)))
  const other = b.receives ?? []
  if (!sameSet(inputs(c).filter((i) => !kept.has(lower(i))), other) || !sameSet(c.receives ?? [], forms)) return undefined
  const made = sorted.filter((s) => s.order < b.order && forms.every((f) => (s.receives ?? []).some((r) => lower(r) === lower(f))))
  const at = made[made.length - 1]
  if (at === undefined) return undefined
  // the container as a need of both (an AI reading) or as the steps' own field (a rule read)
  const box = container.length ? container.join(' and the ') : (b.container ?? c.container)
  const where = box ? ' in the ' + box : ''
  const note = `Switch any time${where}: ${forms.join(' + ')} ⇄ ${other.join(' + ')}`
  return { steps: steps.filter((s) => s !== b && s !== c), swap: { at: at.id, forms, other: [...other], note } }
}

/** The steps less a swap's two lines, and the swap; a quest ending in none keeps its steps. */
export function questSwapSteps(steps: QuestStep[]): { steps: QuestStep[]; swap?: QuestSwap } {
  return questFoldSwap(steps) ?? { steps }
}

/** The step making a swap's first form: the other form held proves it too (questState.ts), and the swap is its note. */
export function questMarkSwap(nodes: ReadonlyMap<string, TNode>, swap: QuestSwap | undefined): void {
  const n = swap === undefined ? undefined : nodes.get(swap.at)
  if (n === undefined || swap === undefined || n.kind === 'gate') return
  n.swapWith = swap.other
  if (!(n.notes ?? []).includes(swap.note)) n.notes = [...(n.notes ?? []), swap.note]
}

/** The tree's root is the quest's last step as it stands, no turn-in added (questStepTree.ts `finalRoot`): a hand-in
 *  yielding a reward, or the step making a swap's first form (the page states no turn-in after it). */
export const questEndsHere = (root: TNode, rewards: ReadonlySet<string>): boolean =>
  root.swapWith !== undefined || (root.kind === 'hand' && rewards.has(lower(root.item ?? '')))
