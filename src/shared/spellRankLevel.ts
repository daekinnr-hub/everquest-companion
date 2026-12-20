// spellRankLevel.ts — A SPELL'S UPGRADES LOWER THE LEVEL IT NEEDS: the Rulers of Kunark rule
// (2026-12-08 patch notes, "Spells and Abilities"). Unconditional since the flag came out (owner,
// 2026-12-08, after launch: "no more feature flag around today's date").
//
// The notes: "Spell upgrades lower the required level by 1 for every 2 ranks (rank 10 is 5 levels
// lower). Applies to casting, memorizing, spell sets, loadouts, combat abilities and disciplines. The
// class line shows the reduced level in green, e.g. "SHD(55) (50)", and the "Level:" line shows it
// too." The owner's words: "for every 2 upgrades of a spell, the level requirement to use that spell
// drops by 1 level. So a spell upgraded to +10 can be used 5 levels earlier."
//
// A RANK HERE IS THE UPGRADE COUNT the app already uses (`spellRanks.ts`: the log's numeral, `IV` is
// +4), so floor(rank / 2) is the drop: ranks 0 and 1 nothing, 10 and 11 five. Unknown is rank 0, so a
// spell the log never showed upgraded keeps its stated level.
//
// ONE PLACE FOR THE CATALOG: `rankLoweredUnlocks` lowers the unlock dataset's (class, level) pairs
// once, so every "can I cast it at my level" reader (Leveling, Best spells, Spellbook, Spell sets,
// Loadout, Upgrades, the ding toast) follows with no change of its own. Each lowered pair keeps the
// stated level as `baseLevel`: the readers that order a ladder by its rungs read that
// (`baseLevelOf`), and the surfaces print both, the game's way (`spellLevelWords`).
//
// Pure, relative imports: the renderer and the node test runner load it.

import type { LevelUnlockData, UnlockSkill, UnlockSpell } from './levelUnlocks'
import { normalizeObservedRanks, observedRankRow, type ObservedSpellRanksSnap } from './spellRanks'

/** The highest spell rank the rule reads (+11 from Rulers of Kunark); a higher number is a bad read. */
const MAX_RULE_RANK = 11

/** How many levels `rank` takes off: floor(rank / 2), 0 for a bad rank. */
export function spellRankLevelDrop(rank: number): number {
  if (!Number.isFinite(rank)) return 0
  const r = Math.max(0, Math.min(MAX_RULE_RANK, Math.trunc(rank)))
  return Math.floor(r / 2)
}

/**
 * The level a spell (or discipline) stated at `baseLevel` needs at `rank`:
 * max(1, baseLevel - floor(rank / 2)).
 */
export function effectiveSpellLevel(baseLevel: number, rank: number): number {
  const drop = spellRankLevelDrop(rank)
  return drop === 0 ? baseLevel : Math.max(1, baseLevel - drop)
}

/** The level the catalog states, before any rank lowered it: the rung order of a ladder. */
export function baseLevelOf(p: { level: number; baseLevel?: number }): number {
  return p.baseLevel ?? p.level
}

/**
 * A level as the game prints it: `55 (50)` when a rank lowered it, else `55`. The second number is
 * the one that counts; a surface that colours it uses the theme's good token (`SpellLevelText`).
 */
export function spellLevelWords(p: { level: number; baseLevel?: number }): string {
  return p.baseLevel !== undefined && p.baseLevel !== p.level ? `${String(p.baseLevel)} (${String(p.level)})` : String(p.level)
}

/**
 * A spell's level as a row prints it: `gainedAt` the lowest STATED level (what a ladder orders by and
 * a worn focus's `Limit Max Level` tests), `loweredAt` the lowest level the player needs when a rank
 * lowered it below that. Absent `loweredAt` is the ordinary row.
 */
export interface GainLevels {
  gainedAt: number
  loweredAt?: number
}

/** `GainLevels` over some (class, level) pairs; `{ gainedAt: 0 }` for none. */
export function lowestGain(pairs: readonly { level: number; baseLevel?: number }[]): GainLevels {
  if (pairs.length === 0) return { gainedAt: 0 }
  const gainedAt = Math.min(...pairs.map((p) => baseLevelOf(p)))
  const lowest = Math.min(...pairs.map((p) => p.level))
  return lowest < gainedAt ? { gainedAt, loweredAt: lowest } : { gainedAt }
}

/** A `GainLevels` as a pair (`level` needed, `baseLevel` stated when lowered), for `spellLevelWords`. */
export function gainPair(g: GainLevels): { level: number; baseLevel?: number } {
  return g.loweredAt === undefined ? { level: g.gainedAt } : { level: g.loweredAt, baseLevel: g.gainedAt }
}

/** A row's stated level and the level a rank lowered it to, as text: `55 (50)`, or `55`. */
export function gainWords(gainedAt: number, loweredAt: number | undefined): string {
  return spellLevelWords(gainPair(loweredAt === undefined ? { gainedAt } : { gainedAt, loweredAt }))
}

/** The player's own rank for a name, from the observed-rank map (already normalized); 0 when unknown. */
export function ownRankOf(ranks: ObservedSpellRanksSnap | null | undefined, name: string): number {
  return observedRankRow(ranks, name)?.rank ?? 0
}

interface ClassLevelPair {
  level: number
  baseLevel?: number
}

/** Pairs lowered by `rank`, every other field kept; null when none moved. */
function lowerPairs<P extends ClassLevelPair>(at: readonly P[], rank: number): P[] | null {
  let moved = false
  const out = at.map((p): P => {
    const base = baseLevelOf(p)
    const level = effectiveSpellLevel(base, rank)
    if (level === p.level) return p
    moved = true
    const { baseLevel: _stated, ...rest } = p
    return (level === base ? { ...rest, level } : { ...rest, level, baseLevel: base }) as unknown as P
  })
  return moved ? out : null
}

/**
 * One spell's (class, level) pairs lowered by the player's `rank`, for a reader that holds
 * one spell rather than the dataset (the spell page and hover card, whose detail main builds). The
 * same array when nothing moves.
 */
export function rankLoweredPairs<P extends ClassLevelPair>(at: readonly P[], rank: number): readonly P[] {
  return lowerPairs(at, rank) ?? at
}

/** A discipline row lowered by its rank; skills, innates and AAs are not upgraded spells. */
function lowerSkill(s: UnlockSkill, rank: number): UnlockSkill {
  if (s.kind !== 'disc') return s
  const base = s.baseLevel ?? s.level
  const level = effectiveSpellLevel(base, rank)
  return level === base ? s : { ...s, level, baseLevel: base }
}

/**
 * The unlock dataset with every spell's (class, level) pairs, and every discipline's level, lowered
 * by the player's own rank (`rankOf`, 0 when unknown). The SAME object when nothing moves
 * (no upgraded spell), and an unmoved row is the same object, so memos keep keys.
 */
export function rankLoweredUnlocks(data: LevelUnlockData, rankOf: (name: string) => number): LevelUnlockData {
  let moved = false
  const spells = data.spells.map((s): UnlockSpell => {
    const rank = rankOf(s.name)
    if (rank < 2) return s
    const at = lowerPairs(s.at, rank)
    if (at === null) return s
    moved = true
    return { ...s, at }
  })
  const skills: LevelUnlockData['skills'] = {}
  for (const [cls, rows] of Object.entries(data.skills) as [keyof LevelUnlockData['skills'], UnlockSkill[] | undefined][]) {
    if (rows === undefined) continue
    const next = rows.map((r) => (r.kind === 'disc' ? lowerSkill(r, rankOf(r.name)) : r))
    if (next.some((r, i) => r !== rows[i])) moved = true
    skills[cls] = next
  }
  return moved ? { ...data, spells, skills } : data
}

let memo: { raw: LevelUnlockData; ranks: ObservedSpellRanksSnap | null; data: LevelUnlockData } | null = null

/**
 * `rankLoweredUnlocks` over the observed-rank module's snapshot (raw, as the module serves it), kept
 * until the dataset or the snapshot moves, so every reader shares one object.
 */
export function rankedUnlocks(raw: LevelUnlockData, ranks: ObservedSpellRanksSnap | null): LevelUnlockData {
  if (memo?.raw !== raw || memo.ranks !== ranks) {
    const own = ranks === null ? null : normalizeObservedRanks(ranks)
    memo = { raw, ranks, data: own === null ? raw : rankLoweredUnlocks(raw, (name) => ownRankOf(own, name)) }
  }
  return memo.data
}

/**
 * The spells with every lowered pair put back at its stated level: for a reader about SOMEBODY ELSE
 * (a group-mate's casting), whose ranks the log does not show. The same array when nothing was lowered.
 */
export function withBaseLevels(spells: readonly UnlockSpell[]): readonly UnlockSpell[] {
  if (!spells.some((s) => s.at.some((p) => p.baseLevel !== undefined))) return spells
  return spells.map((s) => (s.at.some((p) => p.baseLevel !== undefined) ? { ...s, at: s.at.map((p) => ({ cls: p.cls, level: baseLevelOf(p) })) } : s))
}
