// shared/reincarnationPenalty.ts — THE REINCARNATION XP PENALTY: the one place its rule lives (owner,
// 2026-12-05, after Amonti's report; requirements/leveling-zones.md, last row). Pure. The climbs
// table, base rate and the next climb all read it (levelingGuideClimbs.ts, levelingGuideLog.ts).
//
// THE RULE
//   1. Each race and each class counts its OWN reincarnations. A reincarnation's lines state the rank
//      each one reached (`Class Reincarnation: Ranger 3` is Ranger's third; no number is a first), so
//      the count is that rank, or one more than the record's last count for it when that is larger.
//   2. A loadout (a race and three classes) pays +10% XP per reincarnation of its MOST reincarnated
//      member: the highest count among them, never the character's total, never another loadout's.
//      Owner: "If I reincarnate with WAR/MNK/SHM as IKSAR 3 times, they are at a 30% [penalty]";
//      WIZ/DRU/MAG as Half Elf reincarnated for the first time pay 10%, "It doesn't matter that the
//      WAR/MNK/SHM IKSAR is at 30% right now." Amonti (in game, 2026-12-05): "if i have in my group
//      all at 1 then its 10%, but if I subbed in one that is at 3 the group would be at 30". Kunark
//      FAQ (plans/2026-11-28-kunark/sources.md): "Loadout with mixed reincarnated/not classes levels
//      at slowest rate in loadout", "Not tracked per loadout. Each class AND race's highest
//      reincarnation level tracked". Capped at +300% (`MAX_CLIMB_RANK`, FAQ).
//   3. Only for the levels it was reincarnated from. A reincarnation needs the level cap, so it was
//      made at its day's cap (50; 55 from Rulers of Kunark) and slows dings up to that level only.
//      Owner: "if you reincarnate from 50, 51->55 there is no penalty. If you reincarnate when Kunark
//      comes out, you must be max level, which is 55, and when you level back up then, you'll have
//      penalty from 1-55." FAQ: "Applies to any class for any level previously held before
//      reincarnating (e.g. reinc cleric at 50, cap -> 55: modifier until 50)".
//
// SETTLED 2026-12-06 (agent/MEASURED.md, "Reincarnation penalty proven on a 0/3-class loadout"): the
// race joins the highest count (`RACE_COUNTS`): the owner's Half Elf (1) with three classes never
// reincarnated paid x1.100 on every pair, and his Warrior / Monk / Shaman at 3 did not count.
//
// OPEN, one switch here:
//   * rule 3 is read per reincarnation: at 51-55 after a reincarnation from 55, only the
//     reincarnations made at 55 count, not the earlier ones made at 50 (`countAt`).
//
// MEASURED (agent/MEASURED.md, "XP per kill"): the owner's three climbs (WAR/MNK/SHM each time, so
// the highest count equals the character's count) paid x1.10 and x1.30; Malkil's fourth
// reincarnation (Froglok 1, Ranger 3, Wizard 2, Magician 2) measured x1.30, which the old
// whole-character count read as +40%.

import type { ReincarnationLine } from './reincarnationClimbs'
import { MAX_CLIMB_RANK } from './levelingGuide'
import { levelCapOn } from './planner/statCaps'

/** +10% XP needed per reincarnation counted. */
export const REINCARNATION_STEP = 0.1
/** The multiplier's cap: +300% (`MAX_CLIMB_RANK` reincarnations). */
export const REINCARNATION_MAX = 4
/** The race's count joins the loadout's highest (settled above). */
export const RACE_COUNTS = true

export function reincarnationMultiplier(done: number): number {
  return Math.min(REINCARNATION_MAX, 1 + REINCARNATION_STEP * done)
}

export interface PenaltyReincarnation {
  ts: number
  lines: readonly ReincarnationLine[]
}

/** One race's or class's reincarnation: the count it reached and the cap it was made at. */
interface Step {
  count: number
  cap: number
}

export interface PenaltyMember {
  kind: ReincarnationLine['kind']
  name: string
  /** its reincarnations at this one, this one included */
  count: number
}

/** A loadout to level: a race and up to three classes ('' for none). */
export interface PenaltyLoadout {
  race: string
  classes: readonly string[]
}

export interface PenaltyBook {
  /** the race and classes reincarnation `i` (oldest first) named, with their counts */
  members: (i: number) => PenaltyMember[]
  /** the penalty count of reincarnation `i`'s loadout at a ding to `level` (rules 2 and 3); `i` < 0
   *  is the time before the record's first: `before`, never cut */
  rank: (i: number, level?: number) => number
  /** before the record's first reincarnation: its loadout's highest count less one, else 0 */
  before: number
  /** each race's and class's count now, by kind */
  now: { races: ReadonlyMap<string, number>; classes: ReadonlyMap<string, number> }
  /** a loadout's penalty count now, at a ding to `level`: the next climb */
  loadout: (l: PenaltyLoadout, level?: number) => number
}

const memberKey = (kind: ReincarnationLine['kind'], name: string): string => `${kind}:${name}`

/** Whether a member's count joins the loadout's highest (`RACE_COUNTS`). */
export const memberCounts = (m: { kind: ReincarnationLine['kind'] }): boolean => RACE_COUNTS || m.kind !== 'Race'

/** The count of one member's step `j` at a ding to `level`: less the count of its last step made at a
 *  cap below that level (caps only rise, so those steps are a prefix; rule 3). */
function countAt(steps: readonly Step[], j: number, level: number): number {
  let below = 0
  for (let s = 0; s <= j; s++) if ((steps[s]?.cap ?? 0) < level) below = steps[s]?.count ?? 0
  return Math.max(0, (steps[j]?.count ?? 0) - below)
}

/** The highest rank each member's lines state in one reincarnation (a re-log may repeat a line). */
function statedRanks(lines: readonly ReincarnationLine[]): Map<string, { kind: ReincarnationLine['kind']; name: string; rank: number }> {
  const out = new Map<string, { kind: ReincarnationLine['kind']; name: string; rank: number }>()
  for (const l of lines) {
    const k = memberKey(l.kind, l.name)
    out.set(k, { kind: l.kind, name: l.name, rank: Math.max(l.rank ?? 1, out.get(k)?.rank ?? 0) })
  }
  return out
}

/** The rule over the record's reincarnations, oldest first. */
export function penaltyBook(found: readonly PenaltyReincarnation[]): PenaltyBook {
  const steps = new Map<string, Step[]>()
  // per reincarnation: each member it named, and the index of this reincarnation in its steps
  const named: { kind: ReincarnationLine['kind']; name: string; key: string; j: number }[][] = []
  for (const r of found) {
    const cap = levelCapOn(r.ts)
    const mine: (typeof named)[number] = []
    for (const [key, m] of statedRanks(r.lines)) {
      const list = steps.get(key) ?? []
      list.push({ count: Math.max(m.rank, (list.at(-1)?.count ?? 0) + 1), cap })
      steps.set(key, list)
      mine.push({ kind: m.kind, name: m.name, key, j: list.length - 1 })
    }
    named.push(mine)
  }
  const counts = (kind: ReincarnationLine['kind']): Map<string, number> =>
    new Map(
      [...steps]
        .filter(([k]) => k.startsWith(`${kind}:`))
        .map(([k, list]) => [k.slice(kind.length + 1), list.at(-1)?.count ?? 0])
    )
  const highest = (values: readonly number[]): number => Math.min(MAX_CLIMB_RANK, Math.max(0, ...values))
  const counted = <T extends { kind: ReincarnationLine['kind'] }>(ms: readonly T[]): T[] => ms.filter(memberCounts)
  const before = highest(counted(named[0] ?? []).map((m) => (steps.get(m.key)?.[m.j]?.count ?? 1) - 1))
  return {
    members: (i) => (named[i] ?? []).map((m) => ({ kind: m.kind, name: m.name, count: steps.get(m.key)?.[m.j]?.count ?? 0 })),
    rank: (i, level = 1) => (i < 0 ? before : highest(counted(named[i] ?? []).map((m) => countAt(steps.get(m.key) ?? [], m.j, level)))),
    before,
    now: { races: counts('Race'), classes: counts('Class') },
    loadout: (l, level = 1) => {
      const ms = [{ kind: 'Race' as const, name: l.race }, ...l.classes.map((name) => ({ kind: 'Class' as const, name }))]
      return highest(
        counted(ms).map((m) => {
          const list = steps.get(memberKey(m.kind, m.name)) ?? []
          return list.length === 0 ? 0 : countAt(list, list.length - 1, level)
        })
      )
    }
  }
}

/**
 * A climb's count at a ding to `level`: the player's override, else the detected count, less what the
 * level takes off the detected count (rule 3), so an override is cut by the same amount.
 */
export function climbRankAt(book: PenaltyBook, i: number, level: number, override?: number): number {
  const detected = book.rank(i)
  return Math.max(0, (override ?? detected) - (detected - book.rank(i, level)))
}

// ---- in words: the penalty, the levels it covers, each race and class, the loadout in play ----

export const penaltyText = (rank: number): string => `+${String(Math.min(MAX_CLIMB_RANK, rank) * 10)}%`

/** The levels a penalty covers up to `target`, from its count at each level (rule 3): "levels 1-50",
 *  or after a reincarnation from 50 on a climb to 55, "levels 1-50, none for 51-55". */
export function penaltyLevelsText(rankAt: (level: number) => number, target: number): string {
  const parts: { from: number; to: number; rank: number }[] = []
  for (let level = 1; level <= target; level++) {
    const rank = rankAt(level)
    const last = parts.at(-1)
    if (last?.rank === rank) last.to = level
    else parts.push({ from: level, to: level, rank })
  }
  return parts
    .map((p, k) => {
      const span = p.from === p.to ? String(p.from) : `${String(p.from)}-${String(p.to)}`
      if (k === 0) return `levels ${span}`
      return p.rank === 0 ? `none for ${span}` : `${penaltyText(p.rank)} for ${span}`
    })
    .join(', ')
}

/** One race or class over the record (owner, 2026-12-06: the "Races and classes penalty" section). */
export interface PenaltyMemberRow {
  kind: ReincarnationLine['kind']
  name: string
  /** its reincarnations now: the stated ranks count the ones older than the log */
  count: number
  /** each reincarnation that named it, oldest first: when, the rank its line stated (null: none,
   *  a first) and the count it reached there */
  lines: { ts: number; stated: number | null; count: number }[]
}

/** Every race and class the record's reincarnations name, races first, each kind by count (highest
 *  first) then name. `found` oldest first, as `penaltyBook`. */
export function penaltyMembers(found: readonly PenaltyReincarnation[]): PenaltyMemberRow[] {
  const book = penaltyBook(found)
  const rows = new Map<string, PenaltyMemberRow>()
  found.forEach((r, i) => {
    for (const m of book.members(i)) {
      const k = memberKey(m.kind, m.name)
      const stated = r.lines.filter((l) => l.kind === m.kind && l.name === m.name && l.rank !== null).map((l) => l.rank ?? 0)
      const row = rows.get(k) ?? { kind: m.kind, name: m.name, count: 0, lines: [] }
      row.count = m.count
      row.lines.push({ ts: r.ts, stated: stated.length > 0 ? Math.max(...stated) : null, count: m.count })
      rows.set(k, row)
    }
  })
  return [...rows.values()].sort((a, b) => (a.kind === b.kind ? b.count - a.count || a.name.localeCompare(b.name) : a.kind === 'Race' ? -1 : 1))
}

/** The loadout in play: its classes, and the race a reincarnation of the same classes named. */
export interface CurrentLoadout {
  /** null: no reincarnation named these classes, so the log never stated the race */
  race: string | null
  classes: string[]
  /** 'detected': the classes the log shows now (class detection); 'reincarnation': the latest
   *  reincarnation's loadout, the classes not being known */
  from: 'detected' | 'reincarnation'
}

const sameSet = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((x) => b.includes(x))

/**
 * The loadout in play. A loadout swap prints nothing, so its classes come from class detection
 * (`detected`, display names) and its race from the latest reincarnation that named the same classes
 * (each reincarnation names one race and three classes). With no classes detected, the latest
 * reincarnation's loadout. Null with no reincarnation and no classes.
 */
export function currentLoadout(found: readonly PenaltyReincarnation[], detected: readonly string[] | null): CurrentLoadout | null {
  const named = (r: PenaltyReincarnation): string[] => r.lines.filter((l) => l.kind === 'Class').map((l) => l.name)
  const raceOf = (r: PenaltyReincarnation): string | null => r.lines.find((l) => l.kind === 'Race')?.name ?? null
  if (detected !== null && detected.length > 0) {
    const same = [...found].reverse().find((r) => sameSet(named(r), detected))
    return { race: same === undefined ? null : raceOf(same), classes: [...detected], from: 'detected' }
  }
  const last = found.at(-1)
  return last === undefined ? null : { race: raceOf(last), classes: named(last), from: 'reincarnation' }
}

/** The loadout's penalty now, its levels up to `cap` and whose count sets it. */
export function loadoutPenalty(book: PenaltyBook, l: CurrentLoadout, cap: number): { rank: number; levels: string; who: string } {
  const loadout: PenaltyLoadout = { race: l.race ?? '', classes: l.classes }
  const rank = book.loadout(loadout)
  const count = (kind: ReincarnationLine['kind'], name: string): number => (kind === 'Race' ? book.now.races : book.now.classes).get(name) ?? 0
  const ms = [...(l.race === null ? [] : [{ kind: 'Race' as const, name: l.race }]), ...l.classes.map((name) => ({ kind: 'Class' as const, name }))].filter(memberCounts)
  const top = ms.filter((m) => rank > 0 && Math.min(MAX_CLIMB_RANK, count(m.kind, m.name)) === rank).map((m) => m.name)
  const times = rank === 1 ? 'once' : `${String(rank)} times`
  return {
    rank,
    levels: penaltyLevelsText((level) => book.loadout(loadout, level), cap),
    who: rank === 0 ? 'nothing in this loadout was reincarnated' : `${top.join(', ')} reincarnated ${times}, the highest in this loadout`
  }
}
