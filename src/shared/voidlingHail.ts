// shared/voidlingHail.ts — THE EVENT LOG'S VOIDLING NOTE (owner, 2026-12-12: "if a user hails a voidling, and we
// don't have the data for it, we should put a note in the event log for them to /loc hail /loc after").
//
// The engine's feed says only that the player hailed one, live (event_feed_voidling.rs). Which visit that was, and
// whether its spot is known, come from the `voidlings` module through `voidlingSpots`, so the note and the Maps tab
// never disagree. One note per visit, on its first hail:
//   'ask'   the app knows no /loc for this voidling: type one, hail, type one again;
//   'saved' a /loc typed after the hail placed it, and nothing had before.
// None for a known spot, a /loc typed just before the hail, the voidling inside a raid (the way out), or a hail the
// module filed no visit for (no zone line read yet). An older 'ask' goes once a later visit places the voidling.
//
// SEVERAL RAIDS IN ONE ZONE. Every zone seen so far has one voidling, and the raid is named only after `danger`. So
// until the game names it, any /loc known in the zone answers. Once it is named, its own /loc answers; a zone whose
// spots are known by raid, none of them this one's, does not (the raid board would have no /loc for it either).

import type { FeedEvent } from './types'
import { voidlingSpots, type VoidlingSpot, type VoidlingVisit } from './voidlings'
import { zoneBaseName } from './zones'

export type VoidlingNote = 'ask' | 'saved'

/** Whether the feed holds a voidling hail at all: the overlay reads the visits only then. */
export const hasVoidlingHail = (feed: readonly FeedEvent[]): boolean => feed.some((e) => e.kind === 'voidling')

/** Whether `spots` hold a `/loc` for the voidling of this visit (the header's rule for several raids). */
function spotKnown(spots: readonly VoidlingSpot[], v: VoidlingVisit): boolean {
  const s = spots.find((x) => x.zone === zoneBaseName(v.zone))
  if (s?.loc === undefined) return false
  return v.raid === undefined || s.raidLocs.length === 0 || s.raidLocs.some((r) => r.raid === v.raid)
}

/** The note for the first hail of a visit, or undefined for none. */
function noteFor(hailTs: number, v: VoidlingVisit, visits: readonly VoidlingVisit[]): VoidlingNote | undefined {
  if (v.inside === true) return undefined
  if (v.loc === undefined) return spotKnown(voidlingSpots(visits), v) ? undefined : 'ask'
  if ((v.locTs ?? v.ts) <= hailTs) return undefined
  return spotKnown(voidlingSpots(visits.filter((x) => x.ts < v.ts)), v) ? undefined : 'saved'
}

/** The feed with each voidling hail carrying its note, the ones with nothing to say left out. Order kept. */
export function withVoidlingNotes(feed: readonly FeedEvent[], visits: readonly VoidlingVisit[]): FeedEvent[] {
  const notes = new Map<string, VoidlingNote>()
  const seen = new Set<VoidlingVisit>()
  const hails = feed.filter((e) => e.kind === 'voidling').sort((a, b) => a.ts - b.ts)
  for (const e of hails) {
    const v = visits.filter((x) => x.ts <= e.ts && e.ts <= x.last).at(-1)
    if (v === undefined || seen.has(v)) continue
    seen.add(v)
    const note = noteFor(e.ts, v, visits)
    if (note !== undefined) notes.set(e.id, note)
  }
  return feed.flatMap((e) => {
    if (e.kind !== 'voidling') return [e]
    const voidlingNote = notes.get(e.id)
    return voidlingNote === undefined ? [] : [{ ...e, voidlingNote }]
  })
}
