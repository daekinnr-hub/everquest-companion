// feedGapTags — the Event log's Wiki Gaps marks, and the Gaps tab's Done rule over them.
//
// Three marks (engine event_feed.rs and event_feed_offer.rs):
//   * not in the app's data: "missing · screenshot it" (owner ask, 2026-10-18). It is the Gaps tab's
//     own row (engine gaps_marks.rs: a Mobs row on a con, an Items row on a loot or a destroy), so
//     the two agree (owner, 2026-10-23: "uh shouldn't they agree logically?"; 2026-12-05: a destroyed
//     scroll the tab knows by its spell was marked missing): a row the tab serves "may be a player"
//     reads "missing? · may be a player · screenshot it", and a name the viewer marked as a player
//     gets no mark. An item already gone, sold on loot or destroyed, says to keep the next one;
//   * a mob whose wiki pages have no picture: "no picture · screenshot it" (owner ask, 2026-10-20),
//     or "picture saved · upload it" once the player holds its picture, saved from the Gaps tab or
//     put in the picture folder by hand (owner, 2026-10-22: "the tool should see that the image is
//     there and not ask for it");
//   * a `keep` row, a merchant's offer for an item the wiki lacks (owner ask, 2026-10-20: "the
//     moment i click the item and he offers it to me, the event log pop up a row showing it"). The
//     owner asked it short ("just simply KEEP - Needed on wiki"): the item and the mark, no price,
//     no merchant; those are on the Gaps row's details.
// And one mark that is not the wiki's: a `voidling` row, whose spot the app does not know yet or has just
// learned (owner ask, 2026-12-12; shared/voidlingHail.ts decides which).
// A row the player marked Done on the Gaps tab asks for nothing (owner, 2026-10-20: "if i've marked
// it done, don't tell me it needs a screenshot still"), and a Done `keep` row, which is only its
// mark, is not shown at all.

import type { FeedEvent } from '@shared/types'
import { npcImageName } from '../../../shared/wikiPage'
import { isMarkedDone } from '../features/gaps/doneMarksStore'

export const KEEP_LABEL = 'KEEP · needed on wiki'
export const PICTURED_LABEL = 'picture saved · upload it'
export const VOIDLING_LABEL = { ask: 'spot not known yet · type /loc, hail it, then /loc again', saved: 'spot saved' } as const
export const MAYBE_PLAYER_LABEL = 'missing? · may be a player · screenshot it'

const NO_PLAYERS: ReadonlySet<string> = new Set()

/** A `keep` row whose item the player marked Done: nothing left to say, so not shown. */
export function hiddenKeep(e: FeedEvent, done: ReadonlySet<string>): boolean {
  return e.kind === 'keep' && isMarkedDone(done, 'item', e.title)
}

/** A con's "missing" mark: none for a name the viewer marked as a player, the uncertain one for a
 *  row the Gaps tab serves "may be a player". */
function conMissing(e: FeedEvent, players: ReadonlySet<string>): string | undefined {
  if (players.has(e.title.toLowerCase())) return undefined
  return e.maybePlayer === true ? MAYBE_PLAYER_LABEL : 'missing · screenshot it'
}

/**
 * A con's row is Done when the player marked it Done where the Gaps tab serves it. A merchant is served
 * under Merchants only (owner, 2026-10-23), while the engine marks its con off the Mobs row it keeps
 * behind (gaps_roles.rs `served_under`), so a Merchants Done counts too (owner, 2026-11-01: Jeim's
 * picture taken and his row marked Done, and the Event log still asked for a screenshot).
 */
const conDone = (done: ReadonlySet<string>, title: string): boolean => isMarkedDone(done, 'mob', title) || isMarkedDone(done, 'merchant', title)

/** How an item left the player on the line itself, or undefined while it is still in the bags. */
function goneBy(e: FeedEvent): string | undefined {
  if (e.detail?.startsWith('auto-sold') === true) return 'auto-sold'
  return e.detail === 'destroyed' ? 'destroyed' : undefined
}

/** An `unknown` row's mark: a con's from the Gaps tab's row, a loot's by whether it is still held. */
function unknownLabel(e: FeedEvent, done: ReadonlySet<string>, players: ReadonlySet<string>): string | undefined {
  if (e.kind === 'con' ? conDone(done, e.title) : isMarkedDone(done, 'item', e.title)) return undefined
  if (e.kind === 'con') return conMissing(e, players)
  // Sold on loot or destroyed is already gone: the next one is the screenshot (review 2026-10-19).
  const gone = goneBy(e)
  return gone === undefined ? 'missing · screenshot it' : `missing · ${gone}, keep the next one`
}

/** The mark a row carries, or undefined for none. The engine never sets `unknown` and `needsImage`
 *  together. `players`: the names the viewer marked as players on the Gaps tab, lowercased;
 *  `pictured`: whether the player holds the picture file named so (`npc_<name>.png`). */
export function screenshotLabel(
  e: FeedEvent,
  done: ReadonlySet<string>,
  players: ReadonlySet<string> = NO_PLAYERS,
  pictured: (file: string) => boolean = () => false
): string | undefined {
  if (e.kind === 'keep') return hiddenKeep(e, done) ? undefined : KEEP_LABEL
  if (e.voidlingNote !== undefined) return VOIDLING_LABEL[e.voidlingNote]
  if (e.unknown) return unknownLabel(e, done, players)
  if (e.needsImage !== true || isMarkedDone(done, 'image', e.title)) return undefined
  return pictured(npcImageName(e.title)) ? PICTURED_LABEL : 'no picture · screenshot it'
}
