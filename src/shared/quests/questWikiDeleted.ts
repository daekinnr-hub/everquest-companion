// shared/quests/questWikiDeleted.ts — quest pages the wiki tags `{{Delete}}` (QuestDetail.wikiDeleted). PURE.
//
// Owner, 2026-12-02 (relayed by the coordinator chat): hide them by default "as long as there is a (show
// not in game) or something so they can toggle them on". A tag that gives a reason (`questHiddenByDefault`):
// the browse list, its counts and its facets leave it out unless `QuestFilters.showWikiDeleted` is on
// (questBrowse.ts); "Used by" never offers it (questUsedBy). A bare tag stays listed, marked. A quest
// already in the plan stays and carries the mark; a prerequisite that is one still shows, marked.

import type { QuestDetail } from './types'

/** The reason a bare `{{Delete}}` gets (the builder writes it, scripts/sources/questInfo.ts `wikiDeletedReason`). */
export const QUEST_WIKI_DELETED_DEFAULT = 'Marked for deletion on the wiki'

/** A reason that says the quest is gone from the game. */
const GONE_RE = /\b(?:no longer in game|not present in game|not in game|removed)\b/i

/** The mark every {{Delete}} page wears (owner, 2026-12-18, on Patriarch Armor Quest: "make sure that we just indicate
 *  the same (wiki has this marked for deletion)"). */
export const QUEST_WIKI_DELETED_MARK = 'The wiki has this page marked for deletion'
/** The mark when the page's reason says the quest is gone from the game. */
export const QUEST_GONE_MARK = 'No longer in game (the wiki has this page marked for deletion)'

export type QuestWikiDeletedLabel = typeof QUEST_GONE_MARK | typeof QUEST_WIKI_DELETED_MARK

/** The page carries the wiki's `{{Delete}}` template (with a reason or bare): it carries the mark. */
export function questIsWikiDeleted(detail: Pick<QuestDetail, 'wikiDeleted'> | undefined): boolean {
  return detail?.wikiDeleted !== undefined
}

/** The tag states a reason; a bare `{{Delete}}` holds the default words. The one place that tells them apart. */
export function questWikiDeletedHasReason(detail: Pick<QuestDetail, 'wikiDeleted'> | undefined): boolean {
  return detail?.wikiDeleted !== undefined && detail.wikiDeleted !== QUEST_WIKI_DELETED_DEFAULT
}

/**
 * Hidden unless "Show not in game" is on: a tag that GIVES a reason (not in game, replaced, duplicate).
 * A bare `{{Delete}}` stays listed with the mark: hiding a live quest on an unexplained tag is worse than
 * showing a dead one (coordinator, 2026-12-02, on the owner's ruling; Qeynos Badge Quests reads as live).
 */
export function questHiddenByDefault(detail: Pick<QuestDetail, 'wikiDeleted'> | undefined): boolean {
  return questWikiDeletedHasReason(detail)
}

/** The mark's words: always that the wiki has the page marked for deletion, led by "No longer in game" when the page's
 *  reason says so; undefined for a live page. */
export function questWikiDeletedLabel(detail: Pick<QuestDetail, 'wikiDeleted'> | undefined): QuestWikiDeletedLabel | undefined {
  const reason = detail?.wikiDeleted
  if (reason === undefined) return undefined
  return GONE_RE.test(reason) ? QUEST_GONE_MARK : QUEST_WIKI_DELETED_MARK
}

/** The mark's hover: the page's own reason (the default words for a bare tag); undefined for a live page. */
export function questWikiDeletedReason(detail: Pick<QuestDetail, 'wikiDeleted'> | undefined): string | undefined {
  return detail?.wikiDeleted
}
