// planner/tierWeights.ts — WHAT AN ITEM IS WORTH ON THE PLAYER'S OWN TIER BOARD
// (plans/2026-11-24-bis-sheet.md, "Version 2 design"; the game facts and their sources are in
// agent/MEASURED.md, "BiS sheet research").
//
// THE ARITHMETIC IN ONE LINE: score = sum over the item's stats of the lane's weight x the value /
// the stat's UNIT. The unit is what a good endgame item carries of that stat, measured from the rows
// handed in, never typed in: it is what lets "S" mean the same for DEX (a typical piece is 6) as for
// HP (40) or haste (36%).
//
// NOTHING HERE COMES FROM THE OLD BEST FORMULA (owner, 2026-11-24: *"I didn't tell you to assign
// values to stats baesd on my old formula"*). What the game says instead:
//   * INT and WIS are MANA and nothing else for damage (owner: they *"Jaut provide mana pool"*): a
//     point is the client's mana per point x 2.5 (the stat between 100 and 200), for each picked class
//     that casts from that stat. A warrior's INT is worth nothing. Each is a Mana chip of its own (owner,
//     2026-12-16); plain Mana counts once, at the higher of the two (`tierChips.ts`, `onBoard` here).
//     ONLY ONE OF THE TWO GIVES MANA for classes that cast from both (owner, 2026-12-16; `manaStat.ts`): a
//     model always has a side picked (`withMana`), and the other attribute's points are 0 mana.
//   * STA is HP: the client's HP per STA of the two largest class pools, added (`classPools.ts`).
//   Both read the game's own `Resources/basedata.txt` when main found it; without it the classic
//   formulas stand: `0.1875 x level` mana a point, `level x F / 3000` HP a STA, F the best HP factor.
//   * The five classic resists count as their AVERAGE, so a five-resist helm is not five stats.
//     Malkil's first try (a Wizard cap's two resists outvoting a ranger's DEX helm) is why.
//
// WHAT STAYS A RULE AND NOT A WEIGHT: a weapon ratio counts only where the weapon swings (the hands
// for 1H and 2H, RANGE for a bow), never in either ANY cell (Malkil, 2026-11-24); a 1H ratio counts in
// SECONDARY only for a class that dual wields; worn haste does not stack (`hasteCredit` for one item,
// the sheet's once-per-loadout rule for many).
//
// THE HANDS BY THE WIKI'S MODEL (owner, 2026-12-12; `meleeModel.ts` has the sources): a 1H or 2H
// ratio is its MAIN-HAND ratio, DMG/delay plus the wiki's damage bonus at the board's level over
// 2 x delay; in SECONDARY a one-hander counts its plain DMG/delay times the off hand's weight (dual
// wield chance and the off hand's lost triple attacks), never the bonus. A bow's ratio is plain.
//
// PURE, relative value imports (the shared/planner house rule) so the node test runner loads it.

import type { ClassAbbr } from '../classCombo'
import { poolPoints, type ClassPoolTable } from '../classPools'
import type { GearRow, GearStats } from './gear'
import { castsFromBoth, manaStatOf, oneMana, startingMana } from './manaStat'
import type { ManaStat } from './roleWeights'
import { gearRatio } from './gearScale'
import { DUAL_WIELD_CAPS, MELEE_REFERENCE_LEVEL, mainHandRatio, offHandWeight, type LoggedSkills, type OffHand } from './meleeModel'
import { skillModShare } from './bisSkillMods'
import type { SkillMod } from './skillMod'
import { gearHandedness, hasteCredit, isRangedWeapon } from './roleWeights'
import {
  BOARD_STATS,
  SPLIT_RESISTS,
  boardStat,
  boardStats,
  isRatioChip,
  isSplitResist,
  laneOf,
  lowerMana,
  scoredChips,
  tierWeight,
  type AimStat,
  type BoardStat,
  type ManaChip,
  type RatioChip,
  type ScoredChip,
  type TierBoard,
  type TierChip,
  type TierSetup
} from './tierChips'
import { equipSlotOf, type PlanSlotId } from './types'
import { statsWithWorn } from './wornEffect'

/** What a score reads off an item. `GearRow` is one. */
export type TierItem = Pick<GearRow, 'stats'> & Partial<Pick<GearRow, 'skill' | 'dropLevels' | 'eraTag' | 'slots' | 'skillMods' | 'worn'>>

/** What an item gives each chip; `onBoard` reads the Mana ones off a board. */
export type ChipValues = Partial<Record<ScoredChip, number>>

// ---- the game's conversions ----------------------------------------------------------------------

/** HP per level factor at 60 (TAKP client_mods.cpp; the Legends wiki's Game Mechanics page agrees). */
export const HP_FACTOR: Readonly<Record<ClassAbbr, number>> = {
  WAR: 300, PAL: 260, SHD: 260, BER: 260, RNG: 200, MNK: 180, BRD: 180, ROG: 180, BST: 180,
  CLR: 150, DRU: 150, SHM: 150, NEC: 120, WIZ: 120, MAG: 120, ENC: 120
}

/** The attribute a class draws its mana from; the four pure melee draw none. */
export const MANA_STAT: Readonly<Partial<Record<ClassAbbr, ManaStat>>> = {
  CLR: 'WIS', DRU: 'WIS', SHM: 'WIS', PAL: 'WIS', RNG: 'WIS', BST: 'WIS',
  NEC: 'INT', WIZ: 'INT', MAG: 'INT', ENC: 'INT', SHD: 'INT', BRD: 'INT'
}

export interface Conversions {
  hpPerSta: number
  manaPerWis: number
  manaPerInt: number
  /** read from the client's basedata.txt: the classes whose HP pools STA counts in, the largest first; absent = the classic formula */
  hpPools?: readonly ClassAbbr[]
  /**
   * Classes that cast from both attributes: the one that gives no mana because the other is the higher on the character
   * (its number above is 0), with what a point would give if it were the higher (`manaStat.oneMana`).
   */
  idle?: { stat: ManaStat; perPoint: number }
}

/**
 * What a point gives these classes, both mana stats where they cast from both: a score reads one side of it
 * (`manaStat.oneMana`). No class picked is UNKNOWN (law 1): a middling HP factor and both mana stats. With the client's table
 * (`pools`, main's read of basedata.txt) its numbers for the classes at the level; the classic formula
 * where it has no row for one of them, or none was read.
 */
export function conversionsFor(classes: readonly ClassAbbr[], level: number, pools?: ClassPoolTable): Conversions {
  const client = pools === undefined ? undefined : poolPoints(pools, classes, level, (c) => MANA_STAT[c])
  if (client !== undefined) return client
  const factor = classes.length === 0 ? 200 : Math.max(...classes.map((c) => HP_FACTOR[c]))
  const stats = new Set(classes.length === 0 ? ['INT', 'WIS'] : classes.map((c) => MANA_STAT[c]))
  const perPoint = 0.1875 * level
  return {
    hpPerSta: (level * factor) / 3000,
    manaPerWis: stats.has('WIS') ? perPoint : 0,
    manaPerInt: stats.has('INT') ? perPoint : 0
  }
}

// ---- an item's chip values -----------------------------------------------------------------------

export type WeaponKind = '1h' | '2h' | 'ranged'

export const RATIO_CHIP_OF: Readonly<Record<WeaponKind, RatioChip>> = { '1h': 'RATIO_1H', '2h': 'RATIO_2H', ranged: 'RATIO_RANGED' }

/** A bow or thrown weapon first (its skill is no hand), then the hand by the folded skill. */
export function weaponKindOf(skill: string | undefined): WeaponKind | null {
  if (isRangedWeapon(skill)) return 'ranged'
  return gearHandedness(skill)
}

/**
 * The chips an item's own stat line fills. DMG_BONUS IS NOT ONE (2026-12-12): the page's "Dmg Bon" is
 * the item window's bonus for the VIEWER's level, which every weapon of that hand and delay gets
 * (`gearScale.gearEffectiveRatio`). The ratio chips carry the wiki's bonus for every weapon instead, so
 * the DMG bonus chip stays on the board (its text format is fixed) and no item fills it.
 */
const STATED: readonly (TierChip & keyof GearStats)[] = [
  'AC', 'AGI', 'STR', 'DEX', 'ATTACK', 'HASTE', 'BACKSTAB', 'MANA_REGEN', 'HP_REGEN', 'END', 'END_REGEN', 'CHA', 'SV_VOID'
]
const ALL_RESIST_KEYS: readonly (keyof GearStats)[] = ['SV_ALL', 'SV_CHROMATIC', 'SV_PRISMATIC']

function resistOf(stats: GearStats, key: keyof GearStats): number | undefined {
  let total = stats[key]
  for (const all of ALL_RESIST_KEYS) {
    const v = stats[all]
    if (v !== undefined) total = (total ?? 0) + v
  }
  return total
}

/**
 * HP with STA; `MANA` with the attribute that gives mana, and each Mana chip on its own, plain Mana with its attribute.
 * Present when the item states any part (law 1: absent is not zero). With no side picked INT's and WIS's mana are still
 * never added: the item's larger one counts.
 */
function pools(stats: GearStats, conv: Conversions, out: ChipValues): void {
  if (stats.HP !== undefined || stats.STA !== undefined) out.HP = (stats.HP ?? 0) + (stats.STA ?? 0) * conv.hpPerSta
  const wis = (stats.WIS ?? 0) * conv.manaPerWis
  const int = (stats.INT ?? 0) * conv.manaPerInt
  const put = (chip: ScoredChip, attributes: number): void => {
    if (stats.MP !== undefined || attributes !== 0) out[chip] = (stats.MP ?? 0) + attributes
  }
  put('MANA', conv.manaPerInt > 0 && conv.manaPerWis > 0 ? Math.max(wis, int) : wis + int)
  put('MANA_INT', int)
  put('MANA_WIS', wis)
}

/**
 * A CHIP'S VALUE AS THE BOARD COUNTS IT. `low` is the Mana chip in the lower lane (`tierChips.lowerMana`): plain Mana
 * counted in the other one already, so this one gives its attribute's mana alone.
 */
export function onBoard(values: ChipValues, chip: ScoredChip, low: ManaChip | undefined): number | undefined {
  if (chip !== low) return values[chip]
  const attribute = (values.MANA ?? 0) - (values[chip === 'MANA_INT' ? 'MANA_WIS' : 'MANA_INT'] ?? 0)
  return Math.abs(attribute) < 1e-6 ? undefined : attribute
}

/** A stat's value over the whole board: `MANA` is what the Mana chips in a lane give, so one in Unassigned adds no attribute. */
export function statOnBoard(values: ChipValues, stat: BoardStat, board: TierBoard): number | undefined {
  const low = stat === 'MANA' ? lowerMana(board) : undefined
  return low !== undefined && board[low] === 'Off' ? values[low === 'MANA_INT' ? 'MANA_WIS' : 'MANA_INT'] : values[stat]
}

/**
 * A weapon's slot-free ratio: a 1H or 2H one's main-hand ratio with the wiki's damage bonus at `level`
 * (`meleeModel.mainHandRatio`), a bow's plain DMG/delay (the wiki: archery uses the primary hand's
 * bonus, not the bow's). Undefined for anything that is not a weapon of a known kind.
 */
export function weaponRatio(item: TierItem, level: number): number | undefined {
  const kind = weaponKindOf(item.skill)
  if (kind === null) return undefined
  if (kind === 'ranged') return gearRatio(item.stats)
  const r = mainHandRatio(item.stats.DMG, item.stats.DELAY, kind, level)
  return r === undefined ? undefined : r.plain + r.bonus
}

/** Every chip's value on an item, both RESISTS and the five split chips; ratios at `level` (`weaponRatio`). */
export function deriveChips(item: TierItem, conv: Conversions, level: number = MELEE_REFERENCE_LEVEL): ChipValues {
  // The worn effect's stats count like the item's own (owner, 2026-12-14; `wornEffect.ts`).
  const stats = statsWithWorn(item)
  const out: ChipValues = {}
  for (const chip of STATED) if (stats[chip] !== undefined) out[chip] = stats[chip]
  pools(stats, conv, out)
  let any = false
  let sum = 0
  for (const chip of SPLIT_RESISTS) {
    const v = resistOf(stats, chip)
    if (v === undefined) continue
    out[chip] = v
    sum += v
    any = true
  }
  if (any) out.RESISTS = sum / SPLIT_RESISTS.length
  const kind = weaponKindOf(item.skill)
  const ratio = weaponRatio(item, level)
  if (kind !== null && ratio !== undefined) out[RATIO_CHIP_OF[kind]] = ratio
  return out
}

// ---- the model: units and budgets, measured ------------------------------------------------------

/** The Legends-only revamped gear's era tags (items.json `eraTag`, 2026-11-24 census). */
export const REVAMP_ERA_TAGS: ReadonlySet<string> = new Set(['Chardok Revamp', 'FearHateRevamp', 'Temple', 'Paineel', 'Sky', 'Epics', 'EpicQuests'])

export type LevelBand = 'lvl 1-20' | 'lvl 21-35' | 'lvl 36-50' | 'lvl 51+' | 'Legends revamp'

/** The lowest level a mob that drops it is stated at, or undefined. */
export function dropLevelOf(item: TierItem): number | undefined {
  const levels = (item.dropLevels ?? []).map((s) => Number.parseInt(s, 10)).filter((n) => Number.isFinite(n) && n > 0)
  return levels.length === 0 ? undefined : Math.min(...levels)
}

export function levelBand(item: TierItem): LevelBand | undefined {
  if (item.eraTag !== undefined && REVAMP_ERA_TAGS.has(item.eraTag)) return 'Legends revamp'
  const level = dropLevelOf(item)
  if (level === undefined) return undefined
  if (level <= 20) return 'lvl 1-20'
  if (level <= 35) return 'lvl 21-35'
  return level <= 50 ? 'lvl 36-50' : 'lvl 51+'
}

/** What the hands are scored at: the board's level, its classes, whether the character has Ambidexterity, and its logged skills. */
export interface MeleeSetup {
  level: number
  classes: readonly ClassAbbr[]
  ambidexterity: boolean
  /** Dual Wield, Double Attack, Triple Attack and the weapon skills as the log stated them (largest); absent = the cap tables */
  skills?: LoggedSkills
}

export interface TierModel {
  conv: Conversions
  /** the level, classes and Ambidexterity the ratio chips are worked out at (`meleeModel.ts`) */
  melee: MeleeSetup
  /** one good endgame piece of each stat; both Mana chips share Mana's (`chipUnit`) */
  units: Readonly<Record<BoardStat, number>>
  /** the median stat budget per `slot|band` */
  typicalBudget: ReadonlyMap<string, number>
  /** chip values per item, derived once */
  valuesOf: (item: TierItem) => ChipValues
}

/** Fewer endgame samples than this and the unit falls back to every row's median. */
export const MIN_ENDGAME_SAMPLES = 15

function median(values: readonly number[]): number | undefined {
  if (values.length === 0) return undefined
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)]
}

/** Append to a keyed list, creating it on first use. */
function pushTo<K>(map: Map<K, number[]>, key: K, v: number): void {
  const list = map.get(key)
  if (list === undefined) map.set(key, [v])
  else list.push(v)
}

function isEndgame(item: TierItem): boolean {
  const band = levelBand(item)
  return band === 'lvl 51+' || band === 'Legends revamp'
}

function measureUnits(rows: readonly TierItem[], valuesOf: TierModel['valuesOf']): Record<BoardStat, number> {
  const all = new Map<ScoredChip, number[]>()
  const end = new Map<ScoredChip, number[]>()
  for (const row of rows) {
    const top = isEndgame(row)
    for (const [chip, v] of Object.entries(valuesOf(row)) as [ScoredChip, number][]) {
      if (!(v > 0)) continue
      pushTo(all, chip, v)
      if (top) pushTo(end, chip, v)
    }
  }
  const units = {} as Record<BoardStat, number>
  for (const chip of BOARD_STATS) {
    const e = end.get(chip) ?? []
    units[chip] = (e.length >= MIN_ENDGAME_SAMPLES ? median(e) : median(all.get(chip) ?? [])) ?? 1
  }
  return units
}

/** An item's stat budget: its positive values in units, over the board's stats (RESISTS, not the five). */
export function budgetPoints(values: ChipValues, units: TierModel['units']): number {
  let total = 0
  for (const chip of boardStats(false)) {
    const v = values[chip]
    if (v !== undefined && v > 0) total += v / units[chip]
  }
  return total
}

function budgetKey(item: TierItem): string | undefined {
  const band = levelBand(item)
  const slot = item.slots?.[0]
  return band === undefined || slot === undefined ? undefined : `${slot}|${band}`
}

/**
 * The model for the picked classes and level, over the rows `admit` lets in (the caller's era
 * verdict). Units and budgets depend on the classes because HP and MANA do. For classes that cast from both mana stats
 * it stands on the side they start on (`startingMana`); a caller that knows the character's higher one asks `withMana`.
 */
/** `buildTierModel`'s last argument: the era gate alone (the original shape), or it with Ambidexterity. */
export type TierModelOptions =
  | ((row: TierItem) => boolean)
  | { admit?: (row: TierItem) => boolean; ambidexterity?: boolean; skills?: LoggedSkills; pools?: ClassPoolTable }

/** `deriveChips`, each item worked out once. */
function valuesAt(conv: Conversions, level: number): TierModel['valuesOf'] {
  const cache = new WeakMap<TierItem, ChipValues>()
  return (item) => {
    let v = cache.get(item)
    if (v === undefined) {
      v = deriveChips(item, conv, level)
      cache.set(item, v)
    }
    return v
  }
}

/** Both sides of each model whose classes cast from both, so a side asked for twice is the same model. */
const SIDES = new WeakMap<TierModel, Partial<Record<ManaStat, TierModel>>>()

/** The model with `stat` as the one attribute that gives mana; the model itself where the classes do not cast from both. */
export function withMana(model: TierModel, stat: ManaStat): TierModel {
  if (!castsFromBoth(model.conv)) return model
  let sides = SIDES.get(model)
  if (sides === undefined) {
    const side = manaStatOf(model.conv)
    sides = side === undefined ? {} : { [side]: model }
    SIDES.set(model, sides)
  }
  const held = sides[stat]
  if (held !== undefined) return held
  const conv = oneMana(model.conv, stat)
  const made: TierModel = { ...model, conv, valuesOf: valuesAt(conv, model.melee.level) }
  sides[stat] = made
  SIDES.set(made, sides)
  return made
}

export function buildTierModel(all: readonly TierItem[], classes: readonly ClassAbbr[], level: number, options?: TierModelOptions): TierModel {
  const opts = typeof options === 'function' ? { admit: options } : (options ?? {})
  const admit = opts.admit
  const rows = admit === undefined ? all : all.filter(admit)
  const conv = conversionsFor(classes, level, opts.pools)
  const melee: MeleeSetup = { level, classes, ambidexterity: opts.ambidexterity === true, ...(opts.skills === undefined ? {} : { skills: opts.skills }) }
  // With both mana stats the units and budgets are measured with each item's larger one, so both sides share one Mana unit.
  const valuesOf = valuesAt(conv, level)
  const units = measureUnits(rows, valuesOf)
  const groups = new Map<string, number[]>()
  for (const row of rows) {
    const key = budgetKey(row)
    if (key !== undefined) pushTo(groups, key, budgetPoints(valuesOf(row), units))
  }
  const typicalBudget = new Map<string, number>()
  for (const [key, list] of groups) if (list.length >= 5) typicalBudget.set(key, median(list) ?? 0)
  return withMana({ conv, melee, units, typicalBudget, valuesOf }, startingMana(classes))
}

export interface ItemBudget {
  /** the item's budget over the typical one of its slot and band; 1 = typical */
  ratio: number
  band: LevelBand
  slot: string
}

export function itemBudget(item: TierItem, model: TierModel): ItemBudget | undefined {
  const key = budgetKey(item)
  const typical = key === undefined ? undefined : model.typicalBudget.get(key)
  if (key === undefined || typical === undefined || typical <= 0) return undefined
  const [slot, band] = key.split('|') as [string, LevelBand]
  return { ratio: budgetPoints(model.valuesOf(item), model.units) / typical, band, slot }
}

// ---- the score -----------------------------------------------------------------------------------

/**
 * The classes that swing a second one-hander: eqlwiki "Skill Dual Wield" rev 171562's six (Bard,
 * Beastlord, Monk, Ranger, Rogue, Warrior; `meleeModel.DUAL_WIELD_CAPS`). The plan's bracketed default
 * (question 4) also named Berserker; the wiki does not, and its Berserker page lists no Dual Wield
 * skill (2026-12-12).
 */
export const DUAL_WIELD_CLASSES: ReadonlySet<ClassAbbr> = new Set<ClassAbbr>(Object.keys(DUAL_WIELD_CAPS) as ClassAbbr[])

/** No class picked is UNKNOWN, never "nobody" (law 1): it dual wields. */
export function dualWields(classes: readonly ClassAbbr[] | undefined): boolean {
  return classes === undefined || classes.length === 0 || classes.some((c) => DUAL_WIELD_CLASSES.has(c))
}

export interface TierContext {
  model: TierModel
  setup: TierSetup
  /** the cell the item would be worn in; absent = slot-free (the Gear table), ratios count wherever stated */
  slot?: PlanSlotId
  classes?: readonly ClassAbbr[]
  /** haste already worn; any of it zeroes a positive haste credit (`hasteCredit`) */
  ownedHaste?: number
  /** leave HASTE out entirely: the sheet prices haste once per loadout */
  skipHaste?: boolean
}

/** Does a ratio chip count in the context's cell at all? See the file header; `ratioWeight` says how much. */
export function ratioCounts(chip: RatioChip, slot: PlanSlotId | undefined, classes: readonly ClassAbbr[] | undefined): boolean {
  if (slot === undefined) return true
  const equip = equipSlotOf(slot)
  if (chip === 'RATIO_RANGED') return equip === 'RANGE'
  if (equip === 'PRIMARY') return true
  return equip === 'SECONDARY' && chip === 'RATIO_1H' && dualWields(classes)
}

/**
 * HOW MUCH a ratio chip counts in a cell (2026-12-12, the wiki's model): 0 where it does not swing
 * (`ratioCounts`), the off hand's weight for a one-hander in SECONDARY (`meleeModel.offHandWeight`:
 * the best picked class's dual wield cap / 400, x 1.32 with Ambidexterity, x the off hand's round
 * factor), else 1. No class picked reads as a dual wielder with a 210 cap (law 1: unknown, not nobody).
 */
export function ratioWeight(chip: RatioChip, slot: PlanSlotId | undefined, classes: readonly ClassAbbr[] | undefined, melee: Pick<MeleeSetup, 'level' | 'ambidexterity' | 'skills'>): number {
  if (!ratioCounts(chip, slot, classes)) return 0
  if (slot === undefined || equipSlotOf(slot) !== 'SECONDARY') return 1
  return offHandWeight(classes, melee.level, melee.ambidexterity, melee.skills).weight
}

/** The off hand the board's classes, level and Ambidexterity give (for the words that explain it). */
export function modelOffHand(model: Pick<TierModel, 'melee'>): OffHand {
  return offHandWeight(model.melee.classes, model.melee.level, model.melee.ambidexterity, model.melee.skills)
}

/** A ratio as it counts in a cell: `value = weight x (plain + bonus)`. */
export interface RatioParts {
  /** DMG / delay */
  plain: number
  /** the wiki damage bonus's share: bonus / (2 x delay); 0 in the off hand and on a bow */
  bonus: number
  /** 1, or the off hand's weight in SECONDARY */
  weight: number
  value: number
}

/** A weapon's ratio chip as it counts in the context's cell; undefined where it does not count. */
export function cellRatio(item: TierItem, chip: RatioChip, ctx: Pick<TierContext, 'model' | 'slot' | 'classes'>): RatioParts | undefined {
  const plain = gearRatio(item.stats)
  const stated = ctx.model.valuesOf(item)[chip]
  if (plain === undefined || stated === undefined) return undefined
  const weight = ratioWeight(chip, ctx.slot, ctx.classes, ctx.model.melee)
  if (weight === 0) return undefined
  const offHand = ctx.slot !== undefined && equipSlotOf(ctx.slot) === 'SECONDARY'
  const bonus = offHand ? 0 : stated - plain
  return { plain, bonus, weight, value: weight * (plain + bonus) }
}

/** An item's chip values as they count in the context's cell: a ratio by `cellRatio`, left out where it does not swing. */
export function cellValues(item: TierItem, ctx: Pick<TierContext, 'model' | 'slot' | 'classes'>): ChipValues {
  const out: ChipValues = {}
  for (const [chip, v] of Object.entries(ctx.model.valuesOf(item)) as [ScoredChip, number][]) {
    const value = isRatioChip(chip) ? cellRatio(item, chip, ctx)?.value : v
    if (value !== undefined) out[chip] = value
  }
  return out
}

/** One chip's share of a score — what the sheet's "why" line reads. */
export interface TierTerm {
  chip: ScoredChip
  /** the Mana chip in the lower lane: `value` is its attribute's mana alone, plain Mana counted in the other's lane */
  attributeOnly?: true
  value: number
  points: number
  /** how much of `value` counts beside the rest of the loadout, when a cap takes some (`bisCaps.countedBeside`) */
  counted?: number
  /** the stat itself when the term is a target's (`aimStats.aimTerms`), where STA is not HP */
  stat?: AimStat
  /** a Mana term's attribute that gives mana: null when none does for these classes */
  mana?: ManaStat | null
  /** a ratio chip's parts: what the "why" line explains (the bonus, the off hand's weight) */
  ratio?: RatioParts
  /** the Skill mods chip's term: the mods that earned it, an estimate (`bisSkillMods.ts`); `value` is their points in C */
  mods?: readonly SkillMod[]
}

function countedValue(chip: ScoredChip, value: number, ctx: TierContext): number | undefined {
  if (chip !== 'HASTE') return value
  return ctx.skipHaste === true ? undefined : hasteCredit(value, ctx.ownedHaste ?? 0)
}

/**
 * The value that counts as one lane weight. A split resist counts a fifth, on the Resists unit, so the
 * five split chips in one lane score exactly what the one Resists chip scores there (owner, 2026-11-25:
 * *"Resists are overweighted when split"*).
 */
export function chipUnit(units: TierModel['units'], chip: ScoredChip): number {
  return isSplitResist(chip) ? units.RESISTS * SPLIT_RESISTS.length : units[boardStat(chip)]
}

/** A Mana term: the attribute that gives mana, and whether it counts that attribute alone (`TierTerm.attributeOnly`). */
const manaTerm = (term: TierTerm, lower: boolean, conv: Conversions): TierTerm => ({ ...term, ...(lower ? { attributeOnly: true } : {}), mana: manaStatOf(conv) ?? null })

/** Every chip the item earns points on, in chip order. Off chips and zero values are left out. */
export function tierTerms(item: TierItem, ctx: TierContext): TierTerm[] {
  // AMMO GIVES NO STATS (owner, 2026-12-13: "all ammo slot items give no stats when in ammo"): an arrow's damage
  // feeds the bow in Range (`bisArrows.ts`), nothing else about an Ammo item counts.
  if (ctx.slot === 'AMMO') return []
  const values = ctx.model.valuesOf(item)
  const terms: TierTerm[] = []
  const low = lowerMana(ctx.setup.board)
  for (const chip of scoredChips(ctx.setup)) {
    const weight = tierWeight(laneOf(ctx.setup.board, chip), ctx.setup.step)
    const stated = onBoard(values, chip, low)
    if (weight === 0 || stated === undefined) continue
    const ratio = isRatioChip(chip) ? cellRatio(item, chip, ctx) : undefined
    const value = isRatioChip(chip) ? ratio?.value : countedValue(chip, stated, ctx)
    if (value === undefined || value === 0) continue
    const points = (weight * value) / chipUnit(ctx.model.units, chip)
    const term: TierTerm = { chip, value, points }
    if (ratio !== undefined) term.ratio = ratio
    terms.push(boardStat(chip) === 'MANA' ? manaTerm(term, chip === low, ctx.model.conv) : term)
  }
  // The Skill mods chip states no value of its own: the mods are priced through their stand-ins' lanes.
  const mods = skillModShare(item.skillMods, { setup: ctx.setup, units: ctx.model.units, conv: ctx.model.conv })
  if (mods !== undefined) terms.push({ chip: 'SKILL_MOD', value: mods.atC, points: mods.points, mods: mods.mods })
  return terms
}

/** Rounded to three decimals: a stable sort key, not float dust. */
export function round3(n: number): number {
  return Math.round(n * 1000) / 1000
}

export function tierScore(item: TierItem, ctx: TierContext): number {
  return round3(tierTerms(item, ctx).reduce((sum, t) => sum + t.points, 0))
}
