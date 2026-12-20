// shared/quests/questSourceEra.ts — IS THIS QUEST SOURCE ROW CONTENT THE SERVER RUNS TODAY. Pure, relative imports.
//
// A quest pack row's `outOfEra` (questItems.json) is the DATA BUILD's verdict on its mob, stamped against the fixed
// `DATA_BUILD_ERA` (classic), so every `{{Kunark Era}}` dropper and merchant is flagged. The row carries its mob's
// banner (`eraTag`) beside the flag, and every reader asks `questRowOutOfEra`, which is `mobEra.mobOutOfEra`: the flag
// is lifted when the banner no longer overrules `currentEra()` (Kunark from 2026-12-08 unless unticked in
// Preferences > Expansions), never set on a row the build left in, and the player's log outranks both (owner,
// 2026-12-08: A Kunark rhino, the Rhino Hoof's confirmed dropper, read out of era after launch).

import { mobOutOfEra } from '../mobEra'
import type { QuestItemSourceRow } from './types'

type EraRow = Pick<QuestItemSourceRow, 'from' | 'outOfEra' | 'eraTag'>

/** The row's mob is out of era today (the build's flag, its banner re-read, the player's log over both). */
export function questRowOutOfEra(r: EraRow): boolean {
  if (r.outOfEra !== true) return false
  return mobOutOfEra({ name: r.from ?? '', outOfEra: true, eraTag: r.eraTag })
}

/**
 * The rows in the pack's own ranking: in-era first, within each half the droppers both witnesses name
 * (`witness: 'both'`) first, else their order. `out` defaults to today's verdict; the pack builder passes the raw
 * build flag (scripts never read the clock), so a reader re-ranking at today's era moves a lifted row up and leaves
 * an unlifted list as it is.
 */
export function questRankRows<T extends EraRow & Pick<QuestItemSourceRow, 'witness'>>(rows: readonly T[], out: (r: T) => boolean = questRowOutOfEra): T[] {
  const both = (r: T): boolean => r.witness === 'both'
  const ranked = (half: T[]): T[] => [...half.filter(both), ...half.filter((r) => !both(r))]
  const inEra: T[] = []
  const outOfEra: T[] = []
  for (const r of rows) (out(r) ? outOfEra : inEra).push(r)
  return [...ranked(inEra), ...ranked(outOfEra)]
}
