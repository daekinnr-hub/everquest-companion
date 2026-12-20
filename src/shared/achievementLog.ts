// shared/achievementLog.ts — THE `achievementLog` MODULE'S SHAPE, and the one rule its readers share.
//
// The engine folds it (`achievement_log.rs`): each `You have completed achievement: <Name>` line of
// this character's log, one row per achievement (case folded, the first instant kept), oldest first.
//
// THE RULE: an achievement is complete when the `/outputfile achievements` dump says `C` OR the log
// says it was completed, at any time. A completed achievement never un-completes, so a log line older
// than the dump cannot contradict it, and a newer one is simply news the dump has not caught up with
// (owner's screenshot, 2026-12-07: Race Unlock - Gnome "to earn" with all three factions at
// 2000/2000; the dump of 16:33 had it `I`, the log completed it at 23:31). Readers: the Factions tab's
// race unlocks (`withLoggedRaceUnlocks`) and the Achievements tab (`withLoggedAchievements`). Pure,
// relative imports.

import type { AchievementBook } from './outputs/achievementBook'
import { RACE_UNLOCK_PREFIX, type RaceUnlockClaim } from './outputs/achievements'
import { achievementKey } from './outputs/slayer'

export const ACHIEVEMENT_LOG_MODULE = 'achievementLog'

/** One completion: when the log said it, and the achievement as the game named it. */
export interface AchievementLogRow {
  ts: number
  name: string
}

/** The `achievementLog` module's published state, oldest first. */
export type AchievementLogSnap = AchievementLogRow[]

/** The names the log completed, by `achievementKey` (the key the Achievements tab joins names on). */
export function loggedAchievements(snap: readonly AchievementLogRow[] | null | undefined): Set<string> {
  return new Set((snap ?? []).map((r) => achievementKey(r.name)))
}

/**
 * The dump's race unlocks with every race the log completed marked complete. The SAME array when the
 * log adds nothing, so a memo keyed on the claims does not move for an empty or already-known ledger.
 */
export function withLoggedRaceUnlocks(
  claims: RaceUnlockClaim[],
  snap: readonly AchievementLogRow[] | null | undefined
): RaceUnlockClaim[] {
  const done = loggedAchievements(snap)
  if (done.size === 0) return claims
  let changed = false
  const out = claims.map((c) => {
    if (c.complete || !done.has(achievementKey(RACE_UNLOCK_PREFIX + c.race))) return c
    changed = true
    return { ...c, complete: true }
  })
  return changed ? out : claims
}

/**
 * The dump's tree with every achievement the log completed marked done. Only the achievement's OWN
 * status moves: its requirement lines stay as the file printed them (an achievement's status is not
 * always its requirements', achievements.ts). The SAME book when the log adds nothing.
 */
export function withLoggedAchievements(
  book: AchievementBook,
  snap: readonly AchievementLogRow[] | null | undefined
): AchievementBook {
  const done = loggedAchievements(snap)
  if (done.size === 0) return book
  let changed = false
  const groups = book.groups.map((g) => {
    let moved = false
    const achievements = g.achievements.map((a) => {
      if (a.done || !done.has(achievementKey(a.name))) return a
      moved = true
      return { ...a, done: true }
    })
    if (!moved) return g
    changed = true
    return { ...g, achievements }
  })
  return changed ? { groups } : book
}
