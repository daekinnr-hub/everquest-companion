// planner/bisSkillMods.ts — AN ITEM'S SKILL MODS ON THE BEST IN SLOT BOARD, AN ESTIMATE BUT FOR OFFENSE (owner,
// 2026-12-13: *"maybe add it as a item to drag between the tiers? F->S"*; the chip is
// `tierChips.SKILL_MOD_DEFAULT_TIER`'s, the model is the Plan tab's, issue #27).
//
// NO SECOND MODEL: `skillModWorth.skillModWorth` says what a mod is worth in points of the stat it
// stands in for (Offense 5% = 11 ATK). The Plan tab prices those points at its focus's weight on that
// stat; this file prices them at the BOARD'S lane for that stat, the stat chip's own arithmetic (lane
// weight x value / unit). The Skill mods chip's lane then scales the whole: in C (x1) a mod counts
// exactly as that many points of its stand-in, in B four times that (step 4), in Unassigned nothing,
// which is the sheet as it was before the chip.
//
// THE PLAN'S GATES, READ OFF THE BOARD: a focus that weighs the stand-in at 0 scores the mod 0 there, so
// a stand-in the board has in Unassigned scores it 0 here. Channeling's casting stat is Mana by the
// picked classes' conversion (none for a pure melee party), at the Mana chip of the attribute they cast from
// (`castingStandIn`); Archery and Throwing count only while the
// Ranged ratio chip is in a tier (the Plan counts them for the Ranged focus only).
//
// PURE, relative imports (the shared/planner house rule).

import type { GearRole } from './roleWeights'
import type { SkillMod } from './skillMod'
import { skillModWorth } from './skillModWorth'
import { MANA_CHIPS, boardStat, laneOf, lowerMana, tierWeight, type BoardStat, type ScoredChip, type TierSetup } from './tierChips'

/** Mana per point of the casting stat, and the board's units: what a stand-in's points come to on the board. */
export interface SkillModBoard {
  setup: TierSetup
  units: Readonly<Record<BoardStat, number>>
  /** mana per point of INT and of WIS for the picked classes (`tierWeights.conversionsFor`) */
  conv: { manaPerInt: number; manaPerWis: number }
}

/** Does the board serve one of the focuses a skill is limited to? */
function servesFocus(focuses: readonly GearRole[] | undefined, setup: TierSetup): boolean {
  if (focuses === undefined) return true
  return focuses.some((f) => (f === 'range' ? setup.board.RATIO_RANGED !== 'Off' : laneOf(setup.board, 'MANA') !== 'Off'))
}

/**
 * The casting stat as a board chip: the Mana it gives, at the chip of the attribute these classes cast from. Classes
 * that cast from both, with the two chips in lanes of their own: the attribute that is worth more on this board.
 */
function castingStandIn(points: number, { setup, conv }: SkillModBoard): { chip: ScoredChip; value: number } {
  if (lowerMana(setup.board) === undefined) return { chip: 'MANA', value: points * Math.max(conv.manaPerInt, conv.manaPerWis) }
  const [int, wis] = MANA_CHIPS.map((chip) => ({ chip, perPoint: chip === 'MANA_INT' ? conv.manaPerInt : conv.manaPerWis }))
  const worth = (c: typeof int): number => c.perPoint * tierWeight(setup.board[c.chip], setup.step)
  const best = worth(wis) > worth(int) ? wis : int
  return { chip: best.chip, value: points * best.perPoint }
}

/** One mod on this board: the chip it stands in as, its stand-in points (Mana for the casting stat), its points in C. */
function modOnBoard(mod: SkillMod, board: SkillModBoard): { chip: ScoredChip; value: number; atC: number } | undefined {
  const worth = skillModWorth(mod)
  if (worth === undefined || !servesFocus(worth.focuses, board.setup)) return undefined
  const { chip, value } = worth.standIn === 'manaStat' ? castingStandIn(worth.points, board) : { chip: worth.standIn, value: worth.points }
  return { chip, value, atC: (tierWeight(laneOf(board.setup.board, chip), board.setup.step) * value) / board.units[boardStat(chip)] }
}

/** One mod's points with the Skill mods chip in C: its stand-in points at the board's lane for the stand-in. */
export function skillModAtC(mod: SkillMod, board: SkillModBoard): number {
  return modOnBoard(mod, board)?.atC ?? 0
}

/**
 * ONE MOD AS THE CARDS AND THE HOVER WORD IT (owner, 2026-12-14: *"i don't see what the skill mod is doing"*):
 * the stand-in chip, `amount` the stand-in points it counts as at the Skill mods chip's tier (Block 3% in C is
 * 1.125 AC: 7.5 skill points x 0.5 avoidance x 0.3; in B 4.5), and `points` its share of the score. The points of every part add up to the Skill mods
 * term's (`skillModShare`), so the words and the score never disagree.
 */
export interface SkillModPart {
  mod: SkillMod
  chip: ScoredChip
  amount: number
  points: number
}

/** Every mod that counts on this board, in the item's order; empty with the chip in Unassigned or every stand-in there. */
export function skillModParts(mods: readonly SkillMod[] | undefined, board: SkillModBoard): SkillModPart[] {
  const lane = tierWeight(board.setup.board.SKILL_MOD, board.setup.step)
  if (lane === 0 || mods === undefined) return []
  const out: SkillModPart[] = []
  for (const mod of mods) {
    const on = modOnBoard(mod, board)
    if (on === undefined || on.atC === 0) continue
    out.push({ mod, chip: on.chip, amount: lane * on.value, points: lane * on.atC })
  }
  return out
}

/** The Skill mods chip's share of a score: the points and the mods that earned them; undefined when none count. */
export interface SkillModShare {
  /** the mods' points with the chip in C (the stand-ins' lanes alone) */
  atC: number
  points: number
  mods: SkillMod[]
}

export function skillModShare(mods: readonly SkillMod[] | undefined, board: SkillModBoard): SkillModShare | undefined {
  const lane = tierWeight(board.setup.board.SKILL_MOD, board.setup.step)
  if (lane === 0 || mods === undefined || mods.length === 0) return undefined
  const counted = mods.map((m) => ({ m, at: skillModAtC(m, board) })).filter((x) => x.at !== 0)
  if (counted.length === 0) return undefined
  const atC = counted.reduce((sum, x) => sum + x.at, 0)
  return { atC, points: lane * atC, mods: counted.map((x) => x.m) }
}

/** One skill as the hover's table compares it: each side's percent and stand-in amount; a side that states none is undefined. */
export interface SkillModPair {
  skill: string
  chip: ScoredChip
  best?: { percent: number; amount: number }
  worn?: { percent: number; amount: number }
  /** every part on either side, for the row's hover */
  parts: SkillModPart[]
}

/** Each side's parts summed by skill (an item may state one twice), in the order the skills first appear. */
export function skillModPairs(best: readonly SkillModPart[], worn: readonly SkillModPart[]): SkillModPair[] {
  const out = new Map<string, SkillModPair>()
  const add = (side: 'best' | 'worn', p: SkillModPart): void => {
    const key = p.mod.skill.toLowerCase()
    const pair = out.get(key) ?? { skill: p.mod.skill, chip: p.chip, parts: [] }
    const was = pair[side] ?? { percent: 0, amount: 0 }
    pair[side] = { percent: was.percent + p.mod.percent, amount: was.amount + p.amount }
    pair.parts.push(p)
    out.set(key, pair)
  }
  for (const p of best) add('best', p)
  for (const p of worn) add('worn', p)
  return [...out.values()]
}

/** A score's terms without the Skill mods one: the card words the mods on a line of their own. */
export function withoutSkillMods<T extends { chip: ScoredChip }>(terms: readonly T[]): T[] {
  return terms.filter((t) => t.chip !== 'SKILL_MOD')
}
