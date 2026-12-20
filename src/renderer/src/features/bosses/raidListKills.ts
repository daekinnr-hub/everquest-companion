// bosses/raidListKills.ts — THE GAME'S OWN RAID LIST AS A SECOND WITNESS of "raid targets ever killed" (the
// owner, 2026-12-14: "sure, but it won't show what level so maybe not worth it without a D? vs D0").
//
// `/outputfile achievements` prints one `<Expansion>: Raids` group per expansion (`EverQuest: Raids`, `Rulers of
// Kunark: Raids`), one achievement per raid zone (`Conqueror of Chardok`) and one requirement line per boss, `C`
// when the server counts it killed. The line names the boss and nothing else: no date, no difficulty, no count.
//
// THE RULE. Overall only. A target the list marks killed and the log never saw reads as killed at "D?", the
// unknown-difficulty chip (never D0, which would claim a base-instance clear). A target the log saw keeps its own
// fold (its real tier, dates and count): the list adds, it never replaces. This Week never reads it: a lockout is a
// fact about a dated kill, and the list has no date.
//
// ONE-DIRECTIONAL, like every reader of the dump (shared/outputs/achievements.ts): `I` is not evidence of no kill.
// Measured on the owner's export of 2026-12-13: the classic bosses he killed before the achievements existed are
// still `I` (Lord Nagafen, slain in his log from 2026-08-20 on).
//
// JOINED BY NAME, NOT BY ZONE. The achievement names a zone, and the game moves bosses between them (patch of
// 2026-12-14: "Faydedar now counts toward Lake of Ill Omen for Conqueror achievements"; the 2026-12-13 export files
// him under `Conqueror of Timorous Deep`). The requirement's name is folded as the board folds kill names (case, a
// leading article: `a thunder spirit princess`) plus the apostrophe the list writes where the log has a backtick
// (`Venril's Left Hand`); a spelling the fold cannot reach is the target's `listName` (`Queen Velazu Di`Zok`).

// RELATIVE imports (the lockout.ts precedent): this module is node-tested, where `@shared` does not resolve.
import type { RaidTarget } from '../../../../shared/types'
import { componentText, type AchievementBook, type BookAchievement } from '../../../../shared/outputs/achievementBook'
import { matchKey, type TargetStatus } from './bossStatus'

/** The group every expansion's raid list sits in, after its family: `EverQuest: Raids`. */
export const RAID_LIST_GROUP = 'Raids'

/** A raid-list or roster name, folded for the join: the board's kill key, the list's apostrophe as a backtick. */
export function listKey(name: string): string {
  return matchKey(name.replace(/['’]/g, '`'))
}

/** The folded names the game's raid lists mark killed (`C`). Empty when there is no dump. */
export function raidListKilled(book: AchievementBook | null): ReadonlySet<string> {
  const out = new Set<string>()
  // loops, not `.filter`: the dump's rows are domain data (the lint's ruling 4), read here as the game wrote them
  for (const group of book?.groups ?? []) {
    if (group.name === RAID_LIST_GROUP) for (const a of group.achievements) addKilled(out, a)
  }
  return out
}

/** One raid's `C` boss lines, folded, into `out`. */
function addKilled(out: Set<string>, raid: BookAchievement): void {
  for (const c of raid.components) if (c.done) out.add(listKey(componentText(c)))
}

/** Does the list mark this target killed, under its name, a log spelling or its list spelling? */
export function onRaidList(t: RaidTarget, killed: ReadonlySet<string>): boolean {
  const names = t.listName === undefined ? [t.name, ...t.match] : [t.name, ...t.match, t.listName]
  return names.some((n) => killed.has(listKey(n)))
}

/**
 * Overall's statuses with the list's kills folded in: a target the log never killed and the list does is killed,
 * `fromList`, with no tier run (so its best tier is the unknown one, the D? chip). Every other status is the same
 * object, and the same array comes back when the list adds nothing, so memoized rows stand still.
 */
export function withListKills(statuses: TargetStatus[], killed: ReadonlySet<string>): TargetStatus[] {
  if (killed.size === 0) return statuses
  let added = false
  const out = statuses.map((s) => {
    if (s.killed || !onRaidList(s.target, killed)) return s
    added = true
    return { ...s, killed: true, fromList: true as const }
  })
  return added ? out : statuses
}
