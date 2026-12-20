// shared/gapFieldActions.ts — the chips of the rows that are one field of a mob page: a picture
// (gapImages.ts), a respawn (gapRespawns.ts) and a known NPC's missing quests, its related_quests
// (gapQuestGivers.ts); an AA's row on the AA page (gapAas.ts); a spell page's figures (gapSpellFigures.ts). Out of gaps.ts, which sits at the factoring ceiling (eslint max-lines).

import type { GapAction, GapDomain, GapRow } from './gaps'
import { respawnAction } from './gapRespawns'
import { questGiverAction } from './gapQuestGivers'
import { wikiEditUrl, wikiPageUrl, wikiUploadUrl } from './gapUrls'
import { iconWhy } from './gapIcons'
import { recipeWhy } from './gapRecipe'
import { AA_PAGE, aaFixWhy } from './gapAas'
import { spellFigureWhy } from './gapSpellFigures'
import { locUpdateWhy } from './gapLocUpdates'
import { levelAlsoWhy, levelUpdateWhy, lookForText, lookHintWhy } from './gapLevelUpdates'
import { dropsFromWhy, type DropsFromUpdate } from './gapDropsFromUpdates'
import { giftWhy } from './gapGiftUpdates'
import { npcGiftOf } from './gapNpcGifts'
import { windowDiffLine } from './itemWindowDiff'

/** An image row's chip: upload the file; the page's imagefilename line added, or fixed when it names another file. */
function imageAction(row: GapRow, file = row.image ?? ''): GapAction {
  const fix = row.pageImage === undefined ? 'add an imagefilename line if the page has none' : `the page's imagefilename says ${row.pageImage}: change it to ${file}`
  return { kind: 'addToWiki', label: 'Upload image', why: `Upload a screenshot as ${file}; ${fix}.`, href: wikiUploadUrl(file) }
}

const FIELD_ACTION: Partial<Record<GapDomain, (row: GapRow) => GapAction>> = {
  image: (row) => imageAction(row),
  respawn: (row) => respawnAction(row),
  aa: (row) => ({ kind: 'checkWiki', label: row.aaFix?.placeholder === true ? 'Check AA page' : 'Fix AA page', why: row.aaFix === undefined ? '' : aaFixWhy(row.aaFix), href: wikiEditUrl(AA_PAGE) }),
  // The spell's page itself, to read before fixing; the row's editor button opens its editor.
  figure: (row) => ({ kind: 'checkWiki', label: 'Spell page', why: row.figureFix === undefined ? '' : spellFigureWhy(row.figureFix), href: wikiPageUrl(row.page ?? row.name) })
}

/** The row's one chip when it is one field of a mob page; undefined otherwise. */
export function fieldAction(row: GapRow): GapAction | undefined {
  if (row.questGaps !== undefined) return questGiverAction(row)
  // An item page that states no icon id: the one field of an ITEM page this file words (gapIcons.ts).
  if (row.iconUpdate !== undefined) return { kind: 'addToWiki', label: 'Add icon to item page', why: iconWhy(row.name), href: wikiEditUrl(row.iconUpdate.page) }
  // A captured item window the page states otherwise (itemWindowDiff.ts): the page, to bring up to date.
  if (row.windowUpdate !== undefined) return { kind: 'checkWiki', label: 'Update item page', why: `Your game's item window differs from the wiki page: ${windowDiffLine(row.windowUpdate.diffs)}.`, href: wikiEditUrl(row.windowUpdate.page) }
  if (row.recipeUpdate !== undefined) return { kind: 'addToWiki', label: 'Add recipe to item page', why: recipeWhy(row.name), href: wikiEditUrl(row.recipeUpdate.page) }
  // An NPC page with no spawn point, and the log's /loc beside it (gapLocUpdates.ts).
  if (row.locUpdate !== undefined && row.levelUpdate !== undefined) {
    return { kind: 'addToWiki', label: 'Add location and level to page', why: `${locUpdateWhy(row.locUpdate)} ${levelAlsoWhy(row.levelUpdate)}`, href: wikiEditUrl(row.locUpdate.page) }
  }
  if (row.locUpdate !== undefined) return { kind: 'addToWiki', label: 'Add location to page', why: locUpdateWhy(row.locUpdate) + lookForText(row), href: wikiEditUrl(row.locUpdate.page) }
  // An NPC page with no level, and the player's /con of it (gapLevelUpdates.ts).
  if (row.levelUpdate !== undefined) return { kind: 'addToWiki', label: 'Add level to page', why: levelUpdateWhy(row.levelUpdate, row), href: wikiEditUrl(row.levelUpdate.page) }
  // Nothing to paste yet: what to gather in game (gapLevelUpdates.ts).
  if (row.lookHint !== undefined) return { kind: 'checkWiki', label: 'Needs a look', why: lookHintWhy(row.lookHint, row.name) }
  if (row.dropsFromUpdate !== undefined) return dropsFromAction(row, row.dropsFromUpdate)
  return FIELD_ACTION[row.domain]?.(row)
}

/**
 * An item page's dropsfrom row: the NPC that handed it over, which the page lacks (gapGiftUpdates.ts),
 * else no mob named and the player's loot of it (gapDropsFromUpdates.ts). A giver the player left out
 * leaves a row that adds only it with nothing to add.
 */
function dropsFromAction(row: GapRow, u: DropsFromUpdate): GapAction {
  const href = wikiEditUrl(u.page)
  const gift = row.edit?.noGiver === true ? undefined : npcGiftOf(row)
  if (gift !== undefined) return { kind: 'addToWiki', label: 'Add giver to page', why: giftWhy(row, gift), href }
  if (u.giftOnly === true) return { kind: 'checkWiki', label: 'Giver left out', why: 'You left the giver out of the page, so there is nothing to add. Put it back in the details, or mark the row done.', href }
  return { kind: 'addToWiki', label: 'Add dropped-by to page', why: dropsFromWhy(row), href }
}
