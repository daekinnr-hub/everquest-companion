// planner/aimStats.ts: THE PLAYER'S OWN NUMBERS, MEASURED (owner, 2026-12-12: *"if we find some way to
// calculate "wearing these gives you 553 all stats and 500 all resists and 800 ac and 1000 extra hp and
// all that" that would be awesome!"*; requirements/bis-sheet.md). What a target can be set on, what an
// item gives towards it, and how close a loadout is. The search over loadouts is `bisAims.ts`.
//
// EVERY STAT ON ITS OWN: the tier board folds STA into HP and INT and WIS into Mana; here they are their
// own targets, so HP and Mana are the points the items STATE (STA's HP is already STA's target). INT and WIS each
// take their own Mana chip's lane; the one Mana target takes the higher of the two, where plain Mana counts.
//
// WHAT COUNTS TOWARDS A TARGET is the totals table's "Best with buffs" column: the gear, plus what the
// counted buffs give, plus race, classes and Innate Eminence on the seven attributes (`aimBeside`). The
// End regen of worn gear stops at the game's 15 (`WORN_CAPS`); haste is the one best item's.
//
// HOW CLOSE IS ONE NUMBER: per stat the share of its target reached, less a penalty that grows with the
// square of what is missing (so two stats a little short beat one far short), times its lane's weight on
// the player's board. 100 points = one stat of the top lane from nothing to its target.
//
// PURE, relative value imports (the shared/planner house rule) so the node test runner loads it.

import type { GearRow } from './gear'
import type { OutsideStats } from './statOutside'
import { WORN_CAPS, isAttribute } from './statCaps'
import { SPLIT_RESISTS, boardStats, chipLabel, isRatioChip, laneOf, tierWeight, type AimStat, type BoardStat, type FoldedStat, type ScoredChip, type Tier, type TierSetup } from './tierChips'
import type { Conversions, TierModel, TierTerm } from './tierWeights'
import { statsWithWorn } from './wornEffect'

export type AimTargets = Readonly<Partial<Record<AimStat, number>>>

/** The stats the board folds into a pool: the pool, and the chip whose lane they take. */
const FOLDED_IN: Readonly<Record<FoldedStat, { pool: BoardStat; chip: ScoredChip }>> = {
  STA: { pool: 'HP', chip: 'HP' },
  WIS: { pool: 'MANA', chip: 'MANA_WIS' },
  INT: { pool: 'MANA', chip: 'MANA_INT' }
}

const isFolded = (stat: AimStat): stat is FoldedStat => stat in FOLDED_IN

/** Every stat a target can be set on, the folded ones after their pool. Ratios, the DMG bonus and the skill mods estimate take none. */
export function aimStats(split: boolean): AimStat[] {
  const folded = Object.entries(FOLDED_IN) as [FoldedStat, { pool: BoardStat }][]
  return boardStats(split).flatMap((c) => (isRatioChip(c) || c === 'DMG_BONUS' || c === 'SKILL_MOD' ? [] : [c, ...folded.flatMap(([stat, { pool }]) => (pool === c ? [stat] : []))]))
}

/** The board chip whose lane decides how much a stat's target matters. */
export const laneChip = (stat: AimStat): ScoredChip => (isFolded(stat) ? FOLDED_IN[stat].chip : stat)

/** The lane a stat's target takes on this board. */
export const aimLane = (stat: AimStat, { board }: Pick<TierSetup, 'board'>): Tier => laneOf(board, laneChip(stat))

/**
 * THE BOARD AS TARGETS READ IT. The Mana chip of an attribute that gives these classes no mana starts in Unassigned
 * (`tierDefaults`), but a target typed on that attribute ("553 all stats") is still the player's own ask: it
 * takes the other Mana chip's lane, as it did while the two were one chip.
 */
export function aimSetup<T extends Pick<TierSetup, 'board'>>(setup: T, conv: Pick<Conversions, 'manaPerInt' | 'manaPerWis' | 'idle'>): T {
  const { board } = setup
  const lane = laneOf(board, 'MANA')
  // An attribute that gives no mana only because the other is the higher (`idle`) is one these classes cast from: the
  // player put its chip in Unassigned, so it stays there.
  const fill = (own: Tier, perPoint: number, stat: 'INT' | 'WIS'): Tier => (own === 'Off' && perPoint === 0 && conv.idle?.stat !== stat ? lane : own)
  const [MANA_INT, MANA_WIS] = [fill(board.MANA_INT, conv.manaPerInt, 'INT'), fill(board.MANA_WIS, conv.manaPerWis, 'WIS')]
  return MANA_INT === board.MANA_INT && MANA_WIS === board.MANA_WIS ? setup : { ...setup, board: { ...board, MANA_INT, MANA_WIS } }
}

/** The stat's plain name: STA, HP, Mana, SV Fire. */
export const aimLabel = (stat: AimStat): string => (isFolded(stat) ? stat : chipLabel(stat).replace(/ \(.*\)$/, ''))

/** What an item (or the counted buffs, as one) states of a stat; resists with their "all resists" part. */
export function aimValue(item: Pick<GearRow, 'stats'> & Partial<Pick<GearRow, 'worn'>>, stat: AimStat, model: Pick<TierModel, 'valuesOf'>): number {
  // The worn effect's stats count like the item's own (owner, 2026-12-14; `wornEffect.ts`).
  const stats = statsWithWorn(item)
  if (stat === 'HP') return stats.HP ?? 0
  if (stat === 'MANA') return stats.MP ?? 0
  return (isFolded(stat) ? stats[stat] : model.valuesOf(item)[stat]) ?? 0
}

/** A loadout's gear total of a stat: haste the best single one, down to the item haste cap. */
export function aimGear(rows: readonly (Pick<GearRow, 'stats'> & Partial<Pick<GearRow, 'worn'>>)[], stat: AimStat, model: Pick<TierModel, 'valuesOf'>, hasteCap = Infinity): number {
  return rows.reduce((sum, r) => addGear(stat, sum, stat === 'HASTE' ? Math.min(aimValue(r, stat, model), hasteCap) : aimValue(r, stat, model)), 0)
}

/** The points beside the gear, per stat: race, classes, AAs and buffs on the attributes, the buffs on the rest. */
export function aimBeside(outside: OutsideStats, model: Pick<TierModel, 'valuesOf'>): AimTargets {
  const buffs = { stats: outside.buffStats }
  const stats = new Set([...aimStats(false), ...SPLIT_RESISTS])
  return Object.fromEntries([...stats].map((s) => [s, isAttribute(s) ? (outside.total[s] ?? 0) : aimValue(buffs, s, model)]))
}

/** The most a stat's worn gear counts for: End regen's 15. */
const wornCapOf = (stat: AimStat): number => (stat === 'END_REGEN' ? (WORN_CAPS.END_REGEN?.value ?? Infinity) : Infinity)

/** The whole of a stat as a target reads it: the gear (up to its worn cap) and what stands beside it. */
export const aimTotal = (stat: AimStat, gear: number, beside: number): number => Math.min(gear, wornCapOf(stat)) + beside

/** One target in force. */
export interface Aim {
  stat: AimStat
  target: number
  /** what is there with no gear on */
  beside: number
  /** the lane's weight, 1 for the top lane among the targets */
  weight: number
}

/** The targets that count on this board, best lane first; a stat in Unassigned is not aimed for. */
export function aimsInForce(setup: Pick<TierSetup, 'board' | 'step' | 'split'>, targets: AimTargets, beside: AimTargets = {}): Aim[] {
  const weightOf = (stat: AimStat): number => tierWeight(aimLane(stat, setup), setup.step)
  const stats = aimStats(setup.split).filter((s) => (targets[s] ?? 0) > 0 && weightOf(s) > 0)
  const top = Math.max(...stats.map(weightOf))
  return stats.map((stat) => ({ stat, target: targets[stat] ?? 0, beside: beside[stat] ?? 0, weight: weightOf(stat) / top })).sort((a, b) => b.weight - a.weight)
}

/** Does this total reach the target? A hair of float dust still does. */
export const reaches = (total: number, target: number): boolean => total >= target - 1e-6

const SHORTFALL = 0.35
/** Reaching a target is worth this much on its own, so a stat is not left a point or two short for a crumb of another. */
const REACHED = 5
const POINTS = (100 - REACHED) / (1 + SHORTFALL)

/** An aim's points with `gear` of the stat worn: 0 with nothing at all, 100 x its weight at the target, never more. */
export function aimPoints(aim: Aim, gear: number): number {
  const total = aimTotal(aim.stat, gear, aim.beside)
  if (reaches(total, aim.target)) return aim.weight * 100
  const share = total / aim.target
  const missing = 1 - share
  return aim.weight * POINTS * (share + SHORTFALL * (1 - missing * missing))
}

/** What one more point of the stat is worth at this much gear; 0 once it is reached. */
export function aimPrice(aim: Aim, gear: number): number {
  const total = aimTotal(aim.stat, gear, aim.beside)
  const share = total / aim.target
  return reaches(total, aim.target) || gear >= wornCapOf(aim.stat) ? 0 : (aim.weight * POINTS * (1 + 2 * SHORTFALL * (1 - share))) / aim.target
}

/** What the other cells give towards each aim: what a card in this cell adds to. Haste is the best one's. */
export interface AimRest {
  aims: readonly Aim[]
  /** the other cells' total per aim, in order */
  gear: readonly number[]
}

/** A stat's total once an item is added: haste is the best single one (a penalty always counts), the rest add up. */
export const addGear = (stat: AimStat, had: number, adds: number): number => (stat === 'HASTE' && adds > 0 ? Math.max(had, adds) : had + adds)

/**
 * What an item adds towards each target in one cell, best first: a card's reasons and, added up, its
 * score. `counted` is the part that still went towards the target when it did not all fit under it.
 */
export function aimTerms(item: Pick<GearRow, 'stats'>, rest: AimRest, model: Pick<TierModel, 'valuesOf'>, hasteCap = Infinity): TierTerm[] {
  const terms: TierTerm[] = []
  rest.aims.forEach((aim, i) => {
    const value = aim.stat === 'HASTE' ? Math.min(aimValue(item, aim.stat, model), hasteCap) : aimValue(item, aim.stat, model)
    if (value === 0) return
    const [had, has] = [rest.gear[i], addGear(aim.stat, rest.gear[i], value)]
    const towards = (gear: number): number => Math.min(aim.target, aimTotal(aim.stat, gear, aim.beside))
    const counted = towards(has) - towards(had)
    terms.push({ chip: laneChip(aim.stat), stat: aim.stat, value, points: aimPoints(aim, has) - aimPoints(aim, had), ...(Math.abs(counted - value) < 1e-6 ? {} : { counted }) })
  })
  return terms.sort((a, b) => b.points - a.points)
}

/** One target and how the sheet's loadout does on it. */
export interface AimReading {
  stat: AimStat
  target: number
  /** the gear alone */
  gear: number
  /** the gear and what stands beside it: what is held to the target */
  total: number
  reached: boolean
}

/** The targets the loadout does not reach. */
export const aimShort = (readings: readonly AimReading[]): AimReading[] => readings.filter((r) => !r.reached)

export function aimReadings(aims: readonly Aim[], gear: readonly number[]): AimReading[] {
  return aims.map((aim, i) => {
    const total = aimTotal(aim.stat, gear[i], aim.beside)
    return { stat: aim.stat, target: aim.target, gear: gear[i], total, reached: reaches(total, aim.target) }
  })
}
