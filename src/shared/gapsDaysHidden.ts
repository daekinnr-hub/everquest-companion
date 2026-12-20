// gapsDaysHidden — what the Gaps tab's Days back (default 60, gapsAllCharacters.ts) keeps off the list, so the
// Shown line can say "N hidden: older than 60 days · Show" (owner, 2026-12-15: nothing is hidden without a way
// back). The rows are read from the snapshots before the cut (the log's, the derived list's, each other
// character's save); Show sets Days back just far enough to bring the counted ones back, on the cut's own clock.

import { MAX_GAP_DAYS, cutoffOf, seenByKey } from './gapsAllCharacters'
import type { GapRow, GapsSnap } from './gaps'
import { withoutPlayers, type PlayerNames } from './gapPlayers'
import { inGapView, type GapView } from './gapPlayersHidden'

const DAY_MS = 86_400_000

/** Whether a row was last seen before the cut. A row with no time is never cut (gapsSince). */
const before = (r: GapRow, stamp: string): boolean => r.last !== '' && r.last < stamp

/**
 * The rows the day window alone left out: each uncut source's rows last seen before `stamp` that no row on the
 * list (`kept`) stands for, once each by domain and name (the newest sighting kept).
 */
export function outsideWindow(sources: readonly (GapsSnap | null | undefined)[], kept: readonly GapRow[], stamp: string): GapRow[] {
  const listed = new Set(kept.map(seenByKey))
  const out = new Map<string, GapRow>()
  for (const s of sources) {
    for (const r of s?.rows ?? []) {
      const key = seenByKey(r)
      if (!before(r, stamp) || listed.has(key)) continue
      const had = out.get(key)
      if (had === undefined || r.last > had.last) out.set(key, r)
    }
  }
  return [...out.values()]
}

/** The local time a `2026-10-21 22:20:17` stamp key names, as epoch ms. */
function timeOf(stamp: string): number {
  const [y, m, d] = stamp.slice(0, 10).split('-').map(Number)
  const [hh, mm, ss] = stamp.slice(11, 19).split(':').map(Number)
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1, hh || 0, mm || 0, ss || 0).getTime()
}

/**
 * The Days back that brings every one of `rows` back at `now`; clamped to 1..MAX_GAP_DAYS. The cut is `now` less
 * that many days AT THE SAME TIME OF DAY (`cutoffOf`), so whole days from midnight fell short (review 2026-12-16: at
 * 22:00, a row seen 76 days ago at 10:00 needs 77, and Show set 76 and brought nothing back). A first guess from the
 * clock, then settled on cutoffOf's own clock (calendar days, so a daylight-saving day counts as one).
 */
export function daysToShow(rows: readonly GapRow[], now: Date): number {
  const oldest = rows.reduce((min, r) => (r.last !== '' && r.last < min ? r.last : min), '9999')
  if (oldest === '9999') return 1
  const clamp = (n: number): number => Math.min(MAX_GAP_DAYS, Math.max(1, n))
  let days = clamp(Math.ceil((now.getTime() - timeOf(oldest)) / DAY_MS))
  while (days > 1 && cutoffOf(days - 1, now).stamp <= oldest) days--
  while (days < MAX_GAP_DAYS && cutoffOf(days, now).stamp > oldest) days++
  return days
}

/**
 * Of the rows Days back left out, the ones the list on screen would show: no marked player, the domain, search and
 * zone, and the list's later rules (Show, I have it, Hide uncertain, Done: `GapView.later`), so Show brings back
 * every row counted.
 */
export function daysHiddenRows(older: readonly GapRow[], players: PlayerNames, view: GapView): GapRow[] {
  return [...inGapView(withoutPlayers(older, players), view)]
}
