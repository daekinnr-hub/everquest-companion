// shared/logArchive/rereadEpoch.ts — WHEN A KEPT ARCHIVE IS READ AGAIN (owner, 2026-12-06): not on every version
// change, but when a change needs it. "We need a way to flag version changes that require re-reading the log. If they
// go from 60 to 61 maybe it doesn't require it, but 62 does, and 63 doesn't, so if they go from 60 to 63, we need to
// know they passed through a version that requires a reread."
//
// ONE NUMBER, ONLY EVER RAISED. A change whose new engine output an archive must carry (a new column, a line read
// differently) raises `ARCHIVE_REREAD_EPOCH` by one in its own commit and says why in the list below. Every sealed
// archive records the epoch it was folded at (`producedBy.rereadEpoch`); at launch an archive below the current
// epoch is folded again, once. Going from 60 to 63 passes 62's raise because the number only goes up, so no version
// list is needed. A dev build that raises it re-reads too, with no version change. WORKFLOW.md "Archive re-read
// epoch" says when to raise it.
//
// THE RAISES:
//   1  2026-12-06  progression `voidTs` (void motes given), `got*` (given, placed in your inventory, parcel, bought
//                  with a currency) and `spend*` (a currency buy's cost). Before this file every version change
//                  re-read every archive; an archive written then carries no epoch and reads as 0.
//   2  2026-12-08  an NPC emote run into its say (`Froham the Forgotten sighs heavily and says, '...'`) names the NPC
//                  (gaps_speaker.rs `emote_say_name`): an archive folded before carries a Mobs row named by the
//                  emote's head and misses the NPC's reply in npcTalk.
//   3  2026-12-08  an Auto-collect merge into the book (`... and merged it in your collections to create a <item> +N`)
//                  is a `collection` loot from the corpse with `created` (parse/world.rs `loot_merged`): an archive
//                  folded before carries a `combined` loot from "<corpse> and merged it in your collections" and no
//                  collectionLog row for the piece.
//   4  2026-12-15  each loot row's `place` (open, instance, raid) and `stay` (loot_place.rs): an archive folded before
//                  carries loot rows with neither, and the item hovers' "You looted it" line shows no Open world /
//                  Dungeon Crawl / Raid chip for that history.
//   5  2026-12-16  progression `raid*` (the weekly raid tasks' lines): a log archived in the middle of a week carries
//                  that week's Kunark raid tasks nowhere else, so "Raid tasks this week" would read low.
//   6  2026-12-17  auctionHouse `vendor` (auction_house_vendor.rs: the highest a merchant paid or offered for one, per
//                  item): an archive folded before carries none, and the Inventory tab's Vendor price would know only
//                  the live log's merchants.
//   7  2026-12-17  respawn clocks keyed by the mob key (respawn.rs: `*Deep` is `deep`): an archive folded before keys a
//                  starred mob's history and learned gaps `*deep`, so a watch on `Deep` would not find them.

import type { Segment } from './segment'

export const ARCHIVE_REREAD_EPOCH = 7

/** The epoch an archive was folded at: 0 for one written before the epoch existed. */
export function segmentEpoch(s: Pick<Segment, 'producedBy'>): number {
  const e = s.producedBy.rereadEpoch
  return typeof e === 'number' && Number.isFinite(e) ? e : 0
}

/** Folded at an older epoch than `current`: read it again. */
export function needsReread(s: Pick<Segment, 'producedBy'>, current: number = ARCHIVE_REREAD_EPOCH): boolean {
  return segmentEpoch(s) < current
}

/** A once-per-epoch try (the extras, the learned respawn evidence) has run at `current` already. */
export function triedAt(epoch: number | undefined, current: number = ARCHIVE_REREAD_EPOCH): boolean {
  return typeof epoch === 'number' && epoch >= current
}
