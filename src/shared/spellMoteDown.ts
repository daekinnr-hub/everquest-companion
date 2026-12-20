// spellMoteDown.ts — THE SUGGESTED SET MAY OFFER A HIGHER SPELL THAT MOTES BRING DOWN TO YOUR LEVEL.
//
// The owner (2026-12-08, Rulers of Kunark): "fix the spells, it needs to look at spells that we could
// potentially mote up to upgrade (with a checkbox for 'include higher level spells moted down' said in
// a shorter more friendly way)". From launch every 2 upgrade ranks lower the level a spell needs by 1
// (`spellRankLevel.ts`), so at 50 a level 55 spell at +10 is castable: Talisman of Kragg (L55, HP +365)
// against the Talisman of Altuna (L40, HP +280) the set picked before.
//
// ONE TRANSFORM OF THE INPUTS, NOTHING RE-RANKED HERE. Which spells a rank within today's cap makes
// usable now, the rank that does it and the motes are `rankReach`'s (the Spell upgrades tab's "Reach
// higher spells sooner" list: the window, the cap, the mote curve, the per-class level). This only
// hands its answer to the suggestion as if it had happened: each such spell's (class, level) pairs
// lowered by that rank (`rankLoweredPairs`, the stated level kept as `baseLevel`), and the rank map
// raised to it, so the existing readers score it at that rank (`spellScale.ts`), the Lines rule keeps
// only the newest rung of its line (Kragg takes the Talisman gem, Altuna goes), and the stacking solver
// places it like any other buff. A spell the log already saw at a rank that makes it usable is in the
// data already (`rankedUnlocks`) and is not a reach row.
//
// WHICH SPELLS: the loadout's spells `rankReach` lists, disciplines left out (a set holds spells). Whether
// the player has it is not decided here: the suggestion marks a gem "not seen in your spellbook" the way it
// marks every other gem (`knownSpells`, from the real evidence, not this raised map).
//
// Pure, relative imports: the renderer and the node test runner load it.

import type { ClassAbbr } from './classCombo'
import type { LevelUnlockData } from './levelUnlocks'
import { rankReach } from './spellRankReach'
import { rankLoweredPairs } from './spellRankLevel'
import { normalizeObservedRanks, type ObservedSpellRanksSnap } from './spellRanks'
import { spellUpgrade } from './spellKey'
import { withoutRank } from './spellSetRankHints'

/** What a gem that needs upgrading first takes: the rank that makes it usable at `level`, and the motes. */
export interface MoteDownNeed {
  rank: number
  /** the level it needs at `rank` (the character's level or below) */
  level: number
  /** motes from the rank the log saw (`motesBetween`) */
  motes: number
}

export interface MoteDownInputs {
  /** the dataset with each reachable spell's pairs lowered by its needed rank; the same object when none */
  data: LevelUnlockData
  /** the rank map with each reachable spell raised to its needed rank; the same object when none */
  ranks: ObservedSpellRanksSnap | null
  /** spell name -> what it needs; empty before launch or when nothing is in reach */
  needs: ReadonlyMap<string, MoteDownNeed>
}

/** One character's question: the dataset, the ranks the log saw, the loadout, the level. */
export interface MoteDownQuery {
  data: LevelUnlockData
  ranks: ObservedSpellRanksSnap | null
  classes: readonly ClassAbbr[]
  level: number
}

/**
 * The suggestion's inputs with every spell above `level` that an upgrade within today's cap makes usable
 * now treated as upgraded to that rank. The inputs themselves when there is none.
 */
export function moteDownInputs({ data, ranks, classes, level }: MoteDownQuery): MoteDownInputs {
  const own = ranks === null ? null : normalizeObservedRanks(ranks)
  const rows = rankReach({ data, ranks: own, classes, charLevel: level }).filter((r) => r.kind === 'spell')
  if (rows.length === 0) return { data, ranks, needs: new Map() }
  const needs = new Map(rows.map((r) => [r.name, { rank: r.castNowRank, level: r.steps.at(-1)?.level ?? level, motes: r.castNowMotes }] as const))
  const spells = data.spells.map((s) => {
    const need = needs.get(s.name)
    return need === undefined ? s : { ...s, at: [...rankLoweredPairs(s.at, need.rank)] }
  })
  const raised: ObservedSpellRanksSnap = { ...(own ?? {}) }
  for (const [name, need] of needs) {
    const key = spellUpgrade(name).key
    const held = raised[key]
    raised[key] = held === undefined ? { key, name, rank: need.rank, merges: 0, firstAt: 0, lastAt: 0 } : { ...held, rank: need.rank }
  }
  return { data: { ...data, spells }, ranks: raised, needs }
}

/**
 * The inputs for a suggestion asked with or without the box (`moteDown`): off, the dataset and ranks as given and no needs.
 */
export function moteDownFor(
  data: LevelUnlockData,
  classes: readonly ClassAbbr[],
  level: number,
  q: { moteDown?: boolean; ranks?: ObservedSpellRanksSnap | null }
): MoteDownInputs {
  const ranks = q.ranks ?? null
  if (q.moteDown !== true) return { data, ranks, needs: new Map() }
  return moteDownInputs({ data, ranks, classes, level })
}

/** A gem the box let in, as the solvers named it: the needed rank is not a rank the log saw. */
interface NeedGem {
  name: string
  why: string
  rank?: number
  needs?: MoteDownNeed
}

/** Each gem that needs upgrading first carries its need, and loses the needed rank from its seen-rank words. */
export function withNeeds<G extends NeedGem>(gems: G[], needs: ReadonlyMap<string, MoteDownNeed>): G[] {
  if (needs.size === 0) return gems
  return gems.map((g) => {
    const need = needs.get(g.name)
    if (need === undefined) return g
    const { rank: _needed, ...rest } = g
    return { ...rest, why: withoutRank(g.why, need.rank), needs: need } as G
  })
}

/** "needs +10 to use at 50 · 1023 mote points": a gem the set offers once it is upgraded. */
export function moteDownText(need: MoteDownNeed, level: number): string {
  return `needs +${String(need.rank)} to use at ${String(level)} · ${String(Math.round(need.motes))} mote points`
}
