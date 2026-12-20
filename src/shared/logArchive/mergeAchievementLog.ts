// shared/logArchive/mergeAchievementLog.ts — the `achievementLog` module across an archive and the live
// log.
//
// The fold (`achievement_log.rs`) keeps one row per achievement, case folded, the first instant. So the
// rows join older first and an achievement the archive already holds is not added again, as class
// unlocks join (mergeUnlocksTurnIns.ts): a race unlocked in a log since archived still reads open.

import type { AchievementLogRow, AchievementLogSnap } from '../achievementLog'
import { achievementKey } from '../outputs/slayer'

function isRow(x: unknown): x is AchievementLogRow {
  if (x === null || typeof x !== 'object') return false
  const r = x as { ts?: unknown; name?: unknown }
  return typeof r.ts === 'number' && typeof r.name === 'string'
}

function isLogSnap(x: unknown): x is AchievementLogSnap {
  return Array.isArray(x) && x.every(isRow)
}

/** `older` then `newer`, an achievement in both kept at its earliest; null when either is not a list. */
export function mergeAchievementLog(older: unknown, newer: unknown): AchievementLogSnap | null {
  if (!isLogSnap(older) || !isLogSnap(newer)) return null
  const seen = new Set<string>()
  const out: AchievementLogSnap = []
  for (const row of [...older, ...newer]) {
    const key = achievementKey(row.name)
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ ...row })
  }
  return out
}
