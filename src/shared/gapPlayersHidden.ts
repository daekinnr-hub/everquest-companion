// gapPlayersHidden — how many rows the Gaps tab's "Mark as player" alone keeps off the list on screen
// (owner, 2026-12-15: nothing is hidden without a way back). The domain, search and Zone I'm in still
// apply, so the count is of rows the player would otherwise see (gaps/MarkedPlayers.tsx draws it).
//
// AND THE LIST'S LATER RULES TOO (review 2026-12-16): Show (new pages / updates / Ready), I have it, Hide uncertain
// and the Done marks take rows off after the marks and Days back do, so a row one of them hides is not one a Show
// brings back. `GapView.later` applies them (`gapLaterRules`, built by useGapsList.ts from the same switches the list
// reads), and the counts here and in gapsDaysHidden.ts are only of rows that would come back.

import { onlyHeld, type HeldIndex, type HeldWhere } from './gapHeld'
import { onlyJob, type GapShow } from './gapJob'
import { visibleGaps, withoutDone, withoutUncertain, type GapActionContext, type GapDomain, type GapRow } from './gaps'
import { markedPlayerRows, type PlayerNames } from './gapPlayers'

export interface GapView {
  domain: GapDomain
  query: string
  zone: string | null
  /** the rules the list applies after the domain, search and zone (`gapLaterRules`); none when absent */
  later?: (rows: readonly GapRow[]) => readonly GapRow[]
}

/** The list's switches past the domain, search and zone, as useGapsList.ts reads them. */
export interface GapLaterRules {
  /** Show: All, new pages, updates, or Ready (with `ready`, the readiness the list judges by) */
  show: GapShow
  ctx: GapActionContext
  ready?: (row: GapRow) => boolean
  /** I have it, while it narrows the Items list: what is held, and where; null while off */
  held: { index: HeldIndex; where: HeldWhere } | null
  hideUncertain: boolean
  /** the Done marks, null while Show done is on */
  done: ReadonlySet<string> | null
}

/** `rows` through the list's later rules, in the list's own order (useGapsList.ts). */
export function gapLaterRules(rows: readonly GapRow[], r: GapLaterRules): readonly GapRow[] {
  let out = onlyJob(rows, r.show, r.ctx, r.show === 'ready' ? r.ready : undefined)
  if (r.held !== null) out = onlyHeld(out, r.held.index, r.held.where)
  if (r.hideUncertain) out = withoutUncertain(out)
  if (r.done !== null) out = withoutDone(out, r.done)
  return out
}

/** The domain, search and zone, then the later rules: what the list on screen would draw of `rows`. */
export function inGapView(rows: readonly GapRow[], view: GapView): readonly GapRow[] {
  const seen = visibleGaps(rows, view.domain, view.query, view.zone)
  return view.later === undefined ? seen : view.later(seen)
}

/** The rows of `all` (before the marks are taken off) that only the marks keep off this view. */
export function markedHiddenCount(all: readonly GapRow[], players: PlayerNames, view: GapView): number {
  return inGapView(markedPlayerRows(all, players), view).length
}
