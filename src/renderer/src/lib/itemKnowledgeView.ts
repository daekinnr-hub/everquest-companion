// itemKnowledgeView — pure, MUI-free view rules over an ItemKnowledge record.
//
// Lives in lib/ (not in a feature) because BOTH renderer entries need it: the main window's
// loot surfaces and the overlay bundle, which is MUI-free by law. Nothing here renders — it
// only answers "what is this item, for display purposes".

import type { ItemQuestUse } from '@shared/types'

export { isTradeskillOnly } from '../../../shared/itemKnowledge'

/** One line of "where does this quest happen" — giver, then start zone, when known. */
export function questUseWhere(u: ItemQuestUse): string | undefined {
  const parts = [u.giver, u.zone].filter((s): s is string => !!s && s.length > 0)
  return parts.length > 0 ? parts.join(' · ') : undefined
}

/**
 * The OUTCOME names a quest use offers, one hop deep: turning a required item in yields the
 * quest's rewards. A reward-role use has no outcome (it IS the outcome), and an unknown
 * reward list stays empty rather than guessed.
 */
export function questUseOutcomes(u: ItemQuestUse): string[] {
  return u.role === 'required' ? (u.rewards ?? []) : []
}
