// shared/quests/questBrowseHidden.ts — what the Quests tab's Era chip keeps off the list by its unticked
// releases (owner, 2026-12-15: "we need to make sure nothing is ever hidden if we don't have a filter to bring
// it back"). The list says "N hidden: <reason>" for it. Counted like every such line: the quests of a left-out
// release that every other rule (the filters, the search, the era) would still list; one the era rule refuses
// too is counted under neither.

import type { QuestEntry } from '../types'
import { browseQuests, type QuestBrowseContext, type QuestFilters } from './questBrowse'

/** The quests `listed` leaves out of `all` (the Era chip's unticked releases) that the list would otherwise show. */
export function questReleasesHidden(all: readonly QuestEntry[], listed: readonly QuestEntry[], f: QuestFilters, ctx: QuestBrowseContext): number {
  if (listed === all || listed.length === all.length) return 0
  const kept = new Set(listed)
  const off = all.filter((q) => !kept.has(q))
  return browseQuests(off, f, ctx).rows.length
}
