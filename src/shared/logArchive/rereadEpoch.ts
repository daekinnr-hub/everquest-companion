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

import type { Segment } from './segment'

export const ARCHIVE_REREAD_EPOCH = 1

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
