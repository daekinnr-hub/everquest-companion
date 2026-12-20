// spellRankReach.ts — UPGRADE A HIGHER SPELL TO USE IT NOW: the other half of the Rulers of Kunark
// level rule (`spellRankLevel.ts`: from launch a spell or discipline needs max(1, level - floor(rank/2))).
//
// The owner's words (2026-12-07), after that rule landed: "We can recommend they upgrade a higher spell
// potentially too." A level 48 character casts a level 52 spell once it is at +8 (52 - 4 = 48), a level
// 53 one at +10. So this lists, for the character's level and loadout, the spells and disciplines ABOVE
// the level that a rank within today's cap makes usable now, the rank that does it, the level each
// further 2 ranks bring, the rank the log has seen, and the motes.
//
// THE RULE IS NOT RESTATED HERE. Every level is `effectiveSpellLevel`, so the window (how far above the
// level a spell can be and still be reached) is `spellRankLevelDrop` at the top rank: 5 levels (+10 and
// +11 both take 5 off).
//
// THE TOP RANK is `statCaps.SPELL_RANK_CAP` (XI; the patch notes: "+11
// Spells, Disciplines and Gear are now available"), the spell cap every spell surface reads. The rank that
// casts a spell now is always even (2 x levels above), so at most +10, and +11 (which takes the Kunark
// raid ingredient, not motes) is never the answer: it takes no further level off.
//
// THE COST IS THE APP'S OWN MOTE CURVE (`spellUpgradePlan.motesBetween`: 2^(t-1) a rung, summed from the
// rank the log saw). Disciplines take motes like spells (patch notes 2026-11-10, agent/MEASURED.md).
// Held motes are not compared: the curve counts motes with no grade, and a grade conversion would be a
// number this app does not have.
//
// WHETHER THE PLAYER HAS THE SPELL IS NOT A FILTER. An upgrade merges motes into the spell; the app knows
// a spell is yours only when the log saw it cast or merged (`seen`), and a spell above your level was
// never cast, so filtering on it would hide nearly every row. A row the log has not seen says the spell
// is needed.
//
// THE LEVEL IS PER CLASS: a spell's level for a multi-class loadout is the lowest any of its classes
// states (the unlock pairs, as `bestSpells.ownedBy` reads them). EverQuest Legends gives the character one
// level for all three classes. Stated levels are read through `baseLevelOf`, so a dataset already lowered
// by `rankedUnlocks` reads the same.
//
// Pure, relative imports: the renderer and the node test runner load it.

import type { ClassAbbr } from './classCombo'
import type { LevelUnlockData, UnlockSpell } from './levelUnlocks'
import { SPELL_RANK_CAP } from './planner/statCaps'
import { observedRankRow, type ObservedSpellRanksSnap } from './spellRanks'
import { baseLevelOf, effectiveSpellLevel, ownRankOf, spellRankLevelDrop } from './spellRankLevel'
import { motesBetween } from './spellUpgradePlan'

/** One rank on the way: at `rank` the spell needs `level`, for `motes` from the rank the log saw. */
export interface RankReachStep {
  rank: number
  level: number
  motes: number
}

/** A spell or discipline above the character's level that a rank within today's cap makes usable now. */
export interface RankReach {
  name: string
  kind: 'spell' | 'disc'
  /** the loadout class whose stated level is the lowest (the one the rows below are about) */
  cls: ClassAbbr
  /** the level that class's catalog states */
  statedLevel: number
  /** the level it needs at `rank` (the stated one unless the rank already lowered it) */
  neededLevel: number
  /** the rank the log has seen (0 unknown or base) */
  rank: number
  /** the log saw this spell cast or merged at a rank: the player is known to have it */
  seen: boolean
  /** the lowest rank that makes it usable at the character's level: 2 x levels above */
  castNowRank: number
  /** motes from `rank` to `castNowRank` */
  castNowMotes: number
  /** each rank past `rank` that lowers it a level, up to and including `castNowRank` */
  steps: RankReachStep[]
  /** a discipline row another wiki source disputes (classes.json `disputed[]`), carried as said */
  dispute?: string
}

interface Candidate {
  name: string
  kind: 'spell' | 'disc'
  cls: ClassAbbr
  statedLevel: number
  dispute?: string
}

/** A spell's lowest stated level among the loadout's classes, or null when none of them casts it. */
function spellCandidate(spell: UnlockSpell, classes: ReadonlySet<ClassAbbr>): Candidate | null {
  let best: Candidate | null = null
  for (const p of spell.at) {
    if (!classes.has(p.cls)) continue
    const stated = baseLevelOf(p)
    if (best === null || stated < best.statedLevel) best = { name: spell.name, kind: 'spell', cls: p.cls, statedLevel: stated }
  }
  return best
}

/** Every discipline of the loadout's classes, one row per name at its lowest stated level. */
function discCandidates(data: LevelUnlockData, classes: readonly ClassAbbr[]): Candidate[] {
  const byName = new Map<string, Candidate>()
  for (const cls of classes) {
    for (const s of data.skills[cls] ?? []) {
      if (s.kind !== 'disc') continue
      const stated = baseLevelOf(s)
      const held = byName.get(s.name)
      if (held !== undefined && held.statedLevel <= stated) continue
      byName.set(s.name, { name: s.name, kind: 'disc', cls, statedLevel: stated, ...(s.dispute === undefined ? {} : { dispute: s.dispute }) })
    }
  }
  return [...byName.values()]
}

/** What `rankReach` reads for one character: the observed ranks, the level, today's top rank, the clock. */
interface ReachContext {
  ranks: ObservedSpellRanksSnap | null
  charLevel: number
  topRank: number
}

/** One candidate's row, or null when it is not above the level, out of reach, or already reachable. */
function reachOf(c: Candidate, { ranks, charLevel, topRank }: ReachContext): RankReach | null {
  const rank = ownRankOf(ranks, c.name)
  const neededLevel = effectiveSpellLevel(c.statedLevel, rank)
  if (neededLevel <= charLevel) return null
  const steps: RankReachStep[] = []
  let level = neededLevel
  for (let r = rank + 1; r <= topRank; r++) {
    const at = effectiveSpellLevel(c.statedLevel, r)
    if (at >= level) continue
    level = at
    steps.push({ rank: r, level: at, motes: motesBetween(rank, r) })
    if (at <= charLevel) break
  }
  const last = steps.at(-1)
  if (last === undefined || last.level > charLevel) return null
  return {
    name: c.name,
    kind: c.kind,
    cls: c.cls,
    statedLevel: c.statedLevel,
    neededLevel,
    rank,
    seen: observedRankRow(ranks, c.name) !== undefined,
    castNowRank: last.rank,
    castNowMotes: last.motes,
    steps,
    ...(c.dispute === undefined ? {} : { dispute: c.dispute })
  }
}

/** One character's question: the unlock dataset, its observed ranks, its loadout, its level, the clock. */
export interface RankReachQuery {
  data: LevelUnlockData
  /** the observed-rank map, already normalized (`useObservedSpellRanks`) */
  ranks: ObservedSpellRanksSnap | null
  classes: readonly ClassAbbr[]
  charLevel: number | null | undefined
}

/**
 * The spells and disciplines above `charLevel` (by at most the levels today's top rank takes off) that
 * the loadout's `classes` cast and a rank within the cap makes usable now, cheapest first. Empty before
 * Rulers of Kunark, for no class, or for no level.
 */
export function rankReach({ data, ranks, classes, charLevel }: RankReachQuery): RankReach[] {
  if (charLevel === null || charLevel === undefined || !(charLevel >= 1) || classes.length === 0) return []
  const topRank = SPELL_RANK_CAP
  const window = spellRankLevelDrop(topRank)
  const inWindow = (c: Candidate): boolean => c.statedLevel > charLevel && c.statedLevel - charLevel <= window
  const loadout = new Set(classes)
  const candidates: Candidate[] = []
  for (const spell of data.spells) {
    if (spell.outOfEra === true) continue
    const c = spellCandidate(spell, loadout)
    if (c !== null && inWindow(c)) candidates.push(c)
  }
  for (const c of discCandidates(data, classes)) if (inWindow(c)) candidates.push(c)
  const out: RankReach[] = []
  for (const c of candidates) {
    const row = reachOf(c, { ranks, charLevel, topRank })
    if (row !== null) out.push(row)
  }
  return out.sort((a, b) => a.castNowMotes - b.castNowMotes || b.statedLevel - a.statedLevel || a.name.localeCompare(b.name))
}

/**
 * A SCROLL ABOVE YOUR LEVEL THAT RANKS MAKE USABLE, for the app's spell vendor listings (owner, 2026-12-08,
 * Q49, asked whether a vendor listing should mark a level 60 spell "usable at 55 at +10": "on our tool sure, on
 * the wiki? no"). The lowest rank within today's cap at which a scroll stated at `statedLevel`, bought fresh
 * (rank 0), is usable at `charLevel`; null when it is not above the level or no rank reaches it. The rule is
 * `effectiveSpellLevel`'s, not restated: 2 ranks a level, at most 5.
 */
export function rankToUseAt(statedLevel: number, charLevel: number, topRank: number = SPELL_RANK_CAP): number | null {
  if (!(charLevel >= 1) || !(statedLevel > charLevel)) return null
  for (let r = 1; r <= topRank; r++) if (effectiveSpellLevel(statedLevel, r) <= charLevel) return r
  return null
}

/** `rankToUseAt` as a vendor listing prints it: `usable at 55 at +10`; null when there is no mark. Never wiki text. */
export function usableAtRankWords(statedLevel: number | null | undefined, charLevel: number | null | undefined): string | null {
  if (statedLevel == null || charLevel == null) return null
  const rank = rankToUseAt(statedLevel, charLevel)
  return rank === null ? null : `usable at ${String(charLevel)} at +${String(rank)}`
}
