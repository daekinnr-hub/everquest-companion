// spellSetUsable.ts — THE SUGGESTED BUFFS THE CHARACTER CAN CAST NOW, for Best in slot's "Race, AAs, buffs"
// column (owner, 2026-12-14: *"use the buffs recommended, as long as i can use them, some of those spells i
// can't even use yet until i put motes into them"*).
//
// The column added the Spell sets tab's suggestion (Buffs and Permanent) for the classes at the Level box,
// which is the best set the classes could hold at that level: Shroud of the Spirits (AC 26) at 55 although
// the owner has never scribed it. Here a spell is in the suggestion's pool only when the app has evidence
// the character can cast it now; the rest are taken out BEFORE the solver runs, so the older rung the
// character does hold takes the line's place (Guardian IV for an unscribed Shroud), and each one the full
// suggestion would have picked is named with why it is not counted.
//
// THE EVIDENCE, best first:
//
//   * SCRIBED: the `/outputfile spellbook` export with every spell the log saw scribed after it
//     (`bookWithScribed`), the whole character's book. With an export, a spell not in it and not in the
//     log's own evidence (cast at a rank, memorized, in a saved set; `knownSpells`) is NOT SCRIBED.
//     Without one, a spell nothing shows is UNKNOWN: NOT COUNTED (the owner asked for what he can use, so
//     a guess is never added to his stats) and named "not usable yet: not seen in your spellbook".
//   * THE LEVEL AT THE RANK HELD: the dataset is already lowered by the ranks the log saw
//     (`rankedUnlocks`: 2 ranks take a level off). A spell whose level at that rank is above the
//     character's own level (the log's statement) NEEDS MOTES when an upgrade within today's cap brings it
//     down (`moteDownInputs`, the Spell sets tab's "Mote up higher spells" arithmetic), else NEEDS A LEVEL.
//     With no stated level the Level box is the character's.
//
// What counts is read at the rank the log saw, as before (Rage IX is AC 19, not Rage's 15).
//
// Pure, relative imports: the renderer and the node test runner load it.

import type { ClassAbbr } from './classCombo'
import type { LevelUnlockData, UnlockSpell } from './levelUnlocks'
import type { BuffTotals } from './spellLoadout'
import { moteDownInputs, type MoteDownNeed } from './spellMoteDown'
import type { ObservedSpellRanksSnap } from './spellRanks'
import { isKnown, type KnownSpells } from './spellSetKnown'
import { seenRank } from './spellSetRankHints'
import { suggestSpellSet, type SuggestQuery, type SuggestedGem } from './spellSetSuggest'
import { romanRank } from './spellLines'
import { spellUpgrade } from './spellKey'

/** Why a suggested buff is not counted. */
export type BuffSkipReason =
  /** the spellbook export (and the scribes since) lacks it, and the log never showed it */
  | { why: 'not-scribed' }
  /** no spellbook export, and nothing in the log or the saved sets shows it */
  | { why: 'not-seen' }
  /** above the character's level at the rank held; an upgrade within today's cap brings it down */
  | { why: 'needs-motes'; need: MoteDownNeed; level: number }
  /** above the character's level at the rank held, and no upgrade within today's cap brings it down */
  | { why: 'needs-level'; level: number }

/** What the app knows of the character's spells. */
export interface UsableEvidence {
  /** the spellbook export's names with the scribes since (`bookWithScribed`); null with no export */
  book: readonly string[] | null
  /** the log's and the saved sets' evidence (`knownSpells`); null when it knows nothing */
  known: KnownSpells | null
  /** the character's level now (the log's statement); null = unknown, the asked level stands in */
  level: number | null
}

/** One buff of the set: its name, its name with the rank held ("Rage IX"), and what it gives ("AC +19, STR +65"). */
export interface TrioBuff {
  name: string
  label: string
  what: string
  /** the stats it gives (`BuffStatTotal.key`), so a row can name only the buffs of its own stat */
  keys: readonly string[]
}

export interface SkippedBuff extends TrioBuff {
  reason: BuffSkipReason
  /** the reason in a few words (`skipReasonText`) */
  because: string
}

export interface TrioBuffs {
  /** the counted sets' totals (Buffs, then Permanent) */
  totals: readonly BuffTotals[]
  counted: readonly TrioBuff[]
  /** what the full suggestion would have counted that the character cannot cast now */
  skipped: readonly SkippedBuff[]
}

export const NO_TRIO_BUFFS: TrioBuffs = { totals: [], counted: [], skipped: [] }

/** "not scribed", "needs motes: rank VI to use at 52 (48 mote points)": a skipped buff's reason in a few words. */
export function skipReasonText(r: BuffSkipReason): string {
  if (r.why === 'not-scribed') return 'not scribed'
  if (r.why === 'not-seen') return 'not usable yet: not seen in your spellbook (type /outputfile spellbook)'
  if (r.why === 'needs-level') return `needs level ${String(r.level)}`
  return `needs motes: rank ${romanRank(r.need.rank)} to use at ${String(r.level)} (${String(Math.round(r.need.motes))} mote points)`
}

/** The lowest level any of `classes` needs for `s` at the rank held (the dataset is lowered already); null when none casts it. */
function levelFor(s: UnlockSpell, classes: readonly ClassAbbr[]): number | null {
  const mine = s.at.filter((p) => classes.includes(p.cls)).map((p) => p.level)
  return mine.length === 0 ? null : Math.min(...mine)
}

/** The classes and the level the set is asked for (the Level box). */
export interface TrioAt {
  classes: readonly ClassAbbr[]
  level: number
}

/** Not scribed (an export lacks it) or not seen (no export), when nothing shows the character has `name`. */
function bookReason(name: string, known: KnownSpells | null, book: ReadonlySet<string> | null): BuffSkipReason | undefined {
  if (known !== null && isKnown(name, known)) return undefined
  if (book === null) return { why: 'not-seen' }
  return book.has(spellUpgrade(name).key) ? undefined : { why: 'not-scribed' }
}

/**
 * Why each of the classes' spells at or under the level cannot be cast now; a spell absent from the map can.
 * `ranks` are the ranks the log saw (normalized), for the mote arithmetic.
 */
export function unusableSpells(data: LevelUnlockData, { classes, level }: TrioAt, ev: UsableEvidence, ranks: ObservedSpellRanksSnap | null): Map<string, BuffSkipReason> {
  const own = ev.level === null ? level : Math.min(level, ev.level)
  const needs = own < level ? moteDownInputs({ data, ranks, classes, level: own }).needs : new Map<string, MoteDownNeed>()
  const book = ev.book === null ? null : new Set(ev.book.map((n) => spellUpgrade(n).key))
  const out = new Map<string, BuffSkipReason>()
  for (const s of data.spells) {
    const at = levelFor(s, classes)
    if (at === null || at > level) continue
    const need = needs.get(s.name)
    const reason = bookReason(s.name, ev.known, book) ?? (at <= own ? undefined : need === undefined ? { why: 'needs-level' as const, level: at } : { why: 'needs-motes' as const, need, level: own })
    if (reason !== undefined) out.set(s.name, reason)
  }
  return out
}

const KINDS = ['buff', 'permanent'] as const

/** A set's gems as buffs, each with the stats its totals name it under. */
function buffsOf(gems: readonly SuggestedGem[], totals: readonly BuffTotals[], ranks: ObservedSpellRanksSnap | null): TrioBuff[] {
  const rows = totals.flatMap((t) => [...t.points, ...t.percents])
  return gems.map((g) => {
    const rank = seenRank(ranks, g.name)
    return {
      name: g.name,
      label: rank > 0 ? `${g.name} ${romanRank(rank)}` : g.name,
      what: g.why.replace(/, rank [IVX]+ seen$/, ''),
      keys: [...new Set(rows.filter((r) => r.from.includes(g.name)).map((r) => r.key))]
    }
  })
}

/** The Buffs and Permanent suggestions for `data`. */
function suggested(data: LevelUnlockData, classes: readonly ClassAbbr[], level: number, query: Omit<SuggestQuery, 'kind'>): { gems: SuggestedGem[]; totals: BuffTotals[] } {
  const sets = KINDS.map((kind) => suggestSpellSet(data, classes, level, { ...query, kind }))
  return { gems: sets.flatMap((s) => s.gems), totals: sets.flatMap((s) => (s.buffs === undefined ? [] : [s.buffs.totals])) }
}

/**
 * The suggested Buffs and Permanent sets of the spells the character can cast now (see the header), their
 * totals, and what the full suggestion would have added that is not counted, with why.
 */
export function usableTrioBuffs(data: LevelUnlockData, at: TrioAt, query: Omit<SuggestQuery, 'kind'>, ev: UsableEvidence): TrioBuffs {
  const { classes, level } = at
  if (classes.length === 0) return NO_TRIO_BUFFS
  const ranks = query.ranks ?? null
  const reasons = unusableSpells(data, at, ev, ranks)
  const usable = reasons.size === 0 ? data : { ...data, spells: data.spells.filter((s) => !reasons.has(s.name)) }
  const kept = suggested(usable, classes, level, query)
  const counted = buffsOf(kept.gems, kept.totals, ranks)
  if (reasons.size === 0) return { totals: kept.totals, counted, skipped: [] }
  const full = suggested(data, classes, level, query)
  const skipped = buffsOf(full.gems, full.totals, ranks).flatMap((b): SkippedBuff[] => {
    const reason = reasons.get(b.name)
    return reason === undefined ? [] : [{ ...b, reason, because: skipReasonText(reason) }]
  })
  return { totals: kept.totals, counted, skipped }
}
