// shared/quests/questStepEra.ts — A STEP OF A PART THE PAGE TAGS WITH ITS OWN ERA (owner yes, 2026-12-17: Monk Shackle
// Quests is bannered Kunark, and its Shackle Quest No. 6 (Steel) carries `{{Velious Era Inline}}`; the Quests tab showed
// the Steel steps as doable in Kunark). Pure.
//
// The step carries the tag's token (`QuestStep.era`, scripts/sources/questPartEra.ts). The verdict is the app's one era
// rule for a page's banner, `planner/era.ts eraBadgeOverrides` at `currentEra()`: out until today's era reaches it, then
// nothing. NOTHING IS HIDDEN: the step stays in the graph, the list and the plan, and says it is out of era, as a quest
// whose banner is out is listed with its note (QuestPage.tsx).

import { currentEra, eraBadgeOverrides, eraFromTag, ERA_LABEL, type Era } from '../planner/era'
import type { QuestGraphNode } from './questGraphTypes'

/** The Quests tab's mark (step panel, step list). */
export const QUEST_ERA_MARK = 'Out of era'

/** Is the step's part out of era at `era` (default: what the server ships for this player)? False with no tag. */
export function questStepOutOfEra(tag: string | undefined, era: Era = currentEra()): boolean {
  return tag !== undefined && tag !== '' && eraBadgeOverrides(tag, era)
}

/** The panel's and the list's line: "Out of era: the page marks this part Velious"; '' when the step's part is in era or
 *  carries no era of its own. */
export function questStepEraLine(n: Pick<QuestGraphNode, 'era'>, era: Era = currentEra()): string {
  if (!questStepOutOfEra(n.era, era)) return ''
  const named = eraFromTag(n.era ?? '')
  return `${QUEST_ERA_MARK}: the page marks this part ${named === null ? (n.era ?? '') : ERA_LABEL[named]}`
}
