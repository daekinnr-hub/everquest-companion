// shared/quests/questItemSpelling.ts — the game's spelling of a quest item where the quest page writes it otherwise.
// Pure. THE ONE PLACE the warning's alias map (questLootWarn.ts `questItemAliases`), the epic keep list
// (questEpicKeep.ts) and the Gaps tab's quest givers (gapQuestGifts.ts) read it, so they all meet the same names.

import type { QuestItemInfo } from './types'

/** A leading a / an / the, as the pack's article step reads one (scripts/sources/questResolve.ts `articleKey`). */
const LEADING_ARTICLE = /^(?:an?|the)\s+/i

/**
 * The game's spelling of a quest item that leads with an article and has NO record under either spelling (`noPage`; a
 * record under the bare name is the pack's own article step, `page`): the name without the article (owner, 2026-12-10:
 * the merchant offered for "Small Gem" and "Broken Arrow", his inventory export holds them as ids 1667 and 1680, the
 * Shaman Epic page writes "A Small Gem" and "A Broken Arrow"). Never a global strip: an item with a record keeps its
 * own name, and `A Ruby` and `Ruby` stay two items. The game may still print the article (`A Worn Candle`), so the
 * quest's own spelling keeps counting too (questEvidenceAlias.ts).
 */
export function questArticleSpelling(name: string, info: Pick<QuestItemInfo, 'noPage' | 'page'>): string | undefined {
  if (info.noPage !== true || info.page !== undefined) return undefined
  const bare = name.replace(LEADING_ARTICLE, '').trim()
  return bare === '' || bare === name.trim() ? undefined : bare
}

/**
 * The name the game writes for a quest item when it is not the quest's words: the in-game name the item's page states
 * (`QuestItemInfo.gameName`: the quest links `A Sarnak War Braid`, the game and the export write `Sarnak War Braid`),
 * else the item page the pack found for a looser spelling (`QuestItemInfo.page`: the page writes `Head`, the game loots
 * `Head of Sir Edwin Motte`), else a no-record name without its article (`questArticleSpelling`). Undefined when the
 * quest's words are the game's.
 */
export function questItemGameSpelling(name: string, info: Pick<QuestItemInfo, 'noPage' | 'page' | 'gameName'> | undefined): string | undefined {
  if (info === undefined) return undefined
  return info.gameName ?? info.page ?? questArticleSpelling(name, info)
}
