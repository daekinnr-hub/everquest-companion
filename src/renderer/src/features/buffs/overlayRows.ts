// buffs/overlayRows.ts — which messages the Buffs tab's diagnostics table lists. 'unknown' verdicts are left out
// while "Hide unknown" is on (the default), and the list stops at OVERLAY_ROW_CAP until "Show" lifts the cap.
// NOTHING IS HIDDEN WITHOUT A WAY BACK (owner, 2026-12-15, AGENTS.md "UI conventions"): both say how many they
// keep off, so the table can say "N hidden: unknown · Show" and "N hidden: past the first 200 · Show".

import type { OverlayMessage } from '@shared/types'

/** Rows the table lists before the rest wait on "Show". */
export const OVERLAY_ROW_CAP = 200

export interface OverlayRows {
  rows: OverlayMessage[]
  /** 'unknown' verdicts "Hide unknown" alone keeps off; 0 with it off. */
  unknown: number
  /** Rows past the cap; 0 once the cap is lifted. */
  more: number
}

/** `sorted` in the table's order: what is listed, and what each rule keeps off. */
export function overlayRows(sorted: readonly OverlayMessage[], ask: { hideUnknown: boolean; capped: boolean }): OverlayRows {
  // eslint-disable-next-line eqc/no-domain-munging -- JOS-459 cutover ledger item 3: no served view source answers this yet, so the renderer still derives OverlayMessage. Becomes a view descriptor when the source lands.
  const kept = ask.hideUnknown ? sorted.filter((m) => m.verdict !== 'unknown') : [...sorted]
  const unknown = sorted.length - kept.length
  if (!ask.capped || kept.length <= OVERLAY_ROW_CAP) return { rows: kept, unknown, more: 0 }
  return { rows: kept.slice(0, OVERLAY_ROW_CAP), unknown, more: kept.length - OVERLAY_ROW_CAP }
}
