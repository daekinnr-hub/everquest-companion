// questEra.ts — is a catalog quest playable on this server? The QUEST side of the app's one era
// rule, kept here (shared) so a renderer view never filters the catalog itself (owner ruling 4).
//
// THE WITNESS is the quest page's own era banner (`QuestEntry.eraTag`, read by `parsePageEraTag`
// at scrape time) and THE RULE is `eraBadgeOverrides` — the same predicate that lets an item
// page's `Out of Era` banner overrule its drop zones. So `{{Kunark Era}}` is out until
// `currentEra()` reaches Kunark and then in, with no second table to move; the tokens that name no
// expansion (`FearHateRevamp`, `Epics`, `Unknown`) stay out on the register's word.
//
// A START ZONE OF A LATER EXPANSION is out too, whatever the banner (2026-12-12: Essence Lens Quest,
// bannered Kunark, starts in Western Wastes, a Velious zone).
//
// ONE DIRECTION ONLY: a page with no banner, or an `in` one, is offered. Silence is not evidence
// that a quest is out (166 of 900 catalog pages state no banner, most of them classic newbie
// quests), and hiding them would cost the player real work the wiki merely forgot to label.

import { eraViewOf, hiddenHere, questExpansions, type EraAsk, type EraView } from './eraView'
import { currentEra, eraBadgeOverrides, questStartLeftOut, questStartsLater, type Era } from './planner/era'
import type { QuestEntry } from './types'

/** True when the quest page's banner places it outside `era` (default: what the server ships). */
export function questOutOfEra(quest: Pick<QuestEntry, 'eraTag' | 'startZone'>, era: Era = currentEra()): boolean {
  // The banner at `era`, and side content the player unticked by the quest's start zone
  // (`planner/era.ts questStartLeftOut`: Nektropos Castle's quests are bannered Classic), and a start
  // zone of a later expansion whatever the banner says (`questStartsLater`, 2026-12-12).
  return eraBadgeOverrides(quest.eraTag, era) || questStartLeftOut(quest) || questStartsLater(quest, era)
}

/** The quests a player on `era` can actually do — the catalog minus the out-of-era banners. */
export function inEraQuests(quests: readonly QuestEntry[], era: Era = currentEra()): QuestEntry[] {
  return quests.filter((q) => !questOutOfEra(q, era))
}

/** The quests a list under a tab's Era choice keeps: in the game today (unless the choice lists what is not
 *  out yet) and of no release it leaves out (`eraView.questExpansions`). */
export function questsListed(quests: readonly QuestEntry[], ask: EraAsk): QuestEntry[] {
  const view = eraViewOf(ask)
  return questsOfReleases(quests, view).filter((q) => view.later || !questOutOfEra(q))
}

/** The quests of no release the choice leaves out; the same array while it leaves none out. */
export function questsOfReleases<Q extends Pick<QuestEntry, 'eraTag' | 'startZone'>>(quests: readonly Q[], view: EraView): readonly Q[] {
  return view.off.size === 0 ? quests : quests.filter((q) => !hiddenHere(questExpansions(q), view))
}
