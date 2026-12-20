// planner/meleeModel.ts — WHAT A WEAPON IS WORTH IN EACH HAND, BY THE WIKI'S WORKING MODEL (owner,
// 2026-12-12: *"fix our calculation with the real facts ... based on what the wiki says"*).
//
// THE SOURCES, read from the repo's wiki cache (scripts/sources/cache/pages), never fetched:
//   * eqlwiki "Skill Dual Wield", page 48628 rev 171562: the Dual Wield Calculator (its score, the
//     "Working Legends Damage Bonus Model", the class caps, the dual wield chance, double and triple
//     attack). Cited below as [DW].
//   * eqlwiki "Game Mechanics", page 50577 rev 178303: the same damage bonus model and its observed
//     Legends values. Cited as [GM].
//   * eqlwiki "Alternate Advancement": Ambidexterity *"increases your chance to successfully dual
//     wield by 32%"*. Cited as [AA].
//   * MEASURED IN GAME, the owner's Skills window, level 55 WAR/MNK/SHM trio (2026-12-12): Dual Wield
//     252/252, Double Attack 250/250, Triple Attack 175/175. Cited as [55]. Where the wiki states a
//     value it is kept; [55] fills levels the wiki leaves open (`MEASURED_AT_55`).
// The research behind this file, with every number checked, is the fork's melee-facts note of
// 2026-12-12 (BRANCH_NOTES, Gear section, "Melee model").
//
// THE WIKI'S SCORE [DW], which this file reduces to a per-hand ratio:
//   main hand  = (2 x DMG + damage bonus) / delay x (1 + pDA + pDA x pTA)
//   off hand   = dual wield chance x (2 x DMG) / delay x (1 + pDA)
//   two-hander = (2 x DMG + its damage bonus) / delay x (1 + pDA + pDA x pTA)
// Divided through by 2 x the main hand's round multiplier, the main hand and the two-hander read
// `DMG/delay + bonus/(2 x delay)` and the off hand reads `weight x DMG/delay`, where the weight is the
// dual wield chance times the off hand's round multiplier over the main hand's. Haste, STR and ATK
// multiply every hand alike and drop out of the comparison, as [DW] says ("Shared Modifiers").
//
// HONESTY CLAUSE. Every constant cites [DW], [GM] or [AA], or says it is unconfirmed. The wiki calls
// the whole thing a "working model", "not a complete average-DPS simulator", and so is this file.
//
// PURE, relative value imports (the shared/planner house rule) so the node test runner loads it.

import type { ClassAbbr } from '../classCombo'
import { gearHandedness, WEAPON_PICK_LABEL, WEAPON_TYPES, weaponTypeOf, type WeaponType } from './weaponType'

/**
 * THE CHARACTER'S OWN SKILLS, from its log (owner, 2026-12-12: use the player's real skills; *"it
 * should just keep the largest and never re-read to figure it out"*): skill name, lower case, to the
 * LARGEST level the log ever stated (the engine `skills` module's `best`). A skill the log never
 * raised is absent, and the cap tables below stand in for it.
 */
export type LoggedSkills = Readonly<Record<string, number>>

/** A logged skill by any of its spellings; undefined when the log never stated it. */
export function loggedSkill(skills: LoggedSkills | undefined, ...names: string[]): number | undefined {
  if (skills === undefined) return undefined
  for (const n of names) {
    const v = skills[n.toLowerCase()]
    if (v !== undefined && v > 0) return v
  }
  return undefined
}

export type Hand = '1h' | '2h'

// ---- the damage bonus ---------------------------------------------------------------------------

/** [DW]/[GM] "1H Hand Modifier = 0.8", "2H Hand Modifier = 1.1". */
export const HAND_MODIFIER: Readonly<Record<Hand, number>> = { '1h': 0.8, '2h': 1.1 }

/** [DW]/[GM] "Weapon delay contributes only up to 50 delay." */
export const BONUS_DELAY_CAP = 50

/**
 * [DW] "Damage bonus begins at level 28 in the reference implementation." The wiki lists "whether
 * level 28 is the exact activation level" as unconfirmed on Legends; it is kept because it is the
 * wiki's own number.
 */
export const BONUS_FROM_LEVEL = 28

/**
 * THE AVERAGE HIT PER POINT OF DMG THE BONUS IS WEIGHED AGAINST: 2, the wiki's benchmark [DW]: *"The
 * factor of 2 x damage is a comparison benchmark, not the exact average damage of every successful
 * hit."* The bonus therefore adds `bonus / (2 x delay)` to a weapon's DMG/delay.
 *
 * UNCONFIRMED, NOT USED: the owner's own log (level 55 WAR/MNK/SHM, Wu's Fist of Mastery +10 in both
 * hands, Dec 9 to 11) averages about 5 x DMG a plain punch (17,236 hits, mean 162). At 5 the bonus
 * would count less than half as much. Mob mitigation, STR and ATK move it, so it is not a constant.
 *
 * Replaces `AVG_HIT_MULTIPLIER = 17` (2026-09-04, one 85-hit sample of a 19-DMG blade, setup unstated),
 * which the log above does not support.
 */
export const BENCHMARK_HIT = 2

/**
 * [DW]/[GM] "Working Legends Damage Bonus Model", unrounded as the wiki's calculator uses it:
 * `Hand Modifier x max(Level, DMG) x (min(Delay, 50) / 40) x (Level / 100)`, 0 below level 28.
 * Only the main hand and a two-hander get it; the off hand never does [DW]: *"The ordinary
 * secondary-hand attack receives no damage bonus."*
 */
export function wikiDamageBonus(level: number, dmg: number, delay: number, hand: Hand): number {
  if (level < BONUS_FROM_LEVEL || !(delay > 0)) return 0
  return HAND_MODIFIER[hand] * Math.max(level, dmg) * (Math.min(delay, BONUS_DELAY_CAP) / 40) * (level / 100)
}

/** What an item block says of its weapon: the four fields the window's bonus is read from. */
export interface WindowWeapon {
  skill?: string
  dmg?: number
  atkDelay?: number
  dmgBonus?: number
}

/**
 * THE ITEM WINDOW'S "Dmg Bonus" WHERE THE WIKI PAGE STATES NONE (owner, 2026-12-16: "make sure it's italic
 * or something so they can see it's different with hover text"): `wikiDamageBonus` at the viewer's own
 * level, FLOORED as the window prints it. `dmg` is the drawn one, at its tier (max(level, DMG) reads it).
 *
 * CHECKED (2026-12-16, MEASURED.md "The item window's damage bonus"): all 10 of the owner's own level-55 windows; 38 of
 * the 73 weapon pages that state one at exactly level 50, 68 at some level from 46 to 55 (a page states the bonus
 * its editor saw, mostly with no level beside it). Weapons only casters can use fit too: it is no class's bonus.
 *
 * Null where it cannot be known: a page that states its own (that one is drawn), no level from the log, a
 * level below 28 (the wiki calls the start unconfirmed), no DMG or delay, and a skill that is not a one-hand
 * or two-hand melee one (no bow or throwing page states a bonus; archery uses the main hand's).
 */
export function windowDamageBonus(weapon: WindowWeapon, level: number | null | undefined): number | null {
  const hand = gearHandedness(weapon.skill)
  if (weapon.dmgBonus !== undefined || hand === null || level === null || level === undefined) return null
  const { dmg, atkDelay } = weapon
  if (dmg === undefined || atkDelay === undefined || !(dmg > 0)) return null
  // The epsilon: 0.8 x 50 x 20/40 x 0.5 is 10, whatever the doubles say.
  const bonus = Math.floor(wikiDamageBonus(level, dmg, atkDelay, hand) + 1e-9)
  return bonus > 0 ? bonus : null
}

/** A main-hand (or two-handed) weapon's ratio with its bonus: `DMG/delay + bonus/(2 x delay)`. */
export interface MainHandRatio {
  /** DMG / delay, the game's own Ratio */
  plain: number
  /** what the damage bonus adds: bonus / (BENCHMARK_HIT x delay) */
  bonus: number
  /** the wiki's damage bonus itself, unrounded */
  damageBonus: number
}

export function mainHandRatio(dmg: number | undefined, delay: number | undefined, hand: Hand, level: number): MainHandRatio | undefined {
  if (dmg === undefined || delay === undefined || !(dmg > 0) || !(delay > 0)) return undefined
  const damageBonus = wikiDamageBonus(level, dmg, delay, hand)
  return { plain: dmg / delay, bonus: damageBonus / (BENCHMARK_HIT * delay), damageBonus }
}

// ---- dual wield ---------------------------------------------------------------------------------

/** One class's dual wield skill, [DW] "Classes and Skill Caps on Legends": `per x Level + 5`, capped. */
interface DualWieldCap {
  per: number
  /** "Modeled cap through level 50" */
  cap50: number
}

/**
 * [DW]: Bard, Beastlord, Monk, Ranger, Rogue and Warrior, and only they (the class pages agree: each
 * lists Dual Wield from level 1). The Berserker page lists no Dual Wield skill, and [DW] does not
 * name the class, so a Berserker does not dual wield here.
 */
export const DUAL_WIELD_CAPS: Readonly<Partial<Record<ClassAbbr, DualWieldCap>>> = {
  BRD: { per: 5, cap50: 210 },
  BST: { per: 5, cap50: 210 },
  MNK: { per: 7, cap50: 252 },
  RNG: { per: 5, cap50: 210 },
  ROG: { per: 6, cap50: 210 },
  WAR: { per: 5, cap50: 210 }
}

/** [DW] "Base Dual Wield Chance = Current Dual Wield Skill / 400"; "Character level is not added". */
export const DUAL_WIELD_DIVISOR = 400

/** [AA] "increases your chance to successfully dual wield by 32%"; [DW] models it as x 1.32. */
export const AMBIDEXTERITY_FACTOR = 1.32

/** [DW] caps are stated "through level 50"; above it the wiki's later caps are historical, so the 50 cap is used and labelled. */
export const CAP_STATED_TO = 50

/**
 * [55] THE OWNER'S SKILLS WINDOW AT LEVEL 55 (WAR/MNK/SHM): a trio shows its best class's skill, so a
 * value is credited to the classes that can give it. Dual Wield 252 can only be the Monk's (a Warrior's
 * cap is lower), Double Attack 250 is the Monk's [DW] maximum, Triple Attack 175 is the Warrior's or the
 * Monk's (the window does not say which; above [DW]'s "capped at 100"). Read from level 55 up; levels
 * 51 to 54 keep the wiki model, labelled unconfirmed.
 */
export const MEASURED_AT_55 = {
  level: 55,
  dualWield: { MNK: 252 } as Readonly<Partial<Record<ClassAbbr, number>>>,
  doubleAttack: { MNK: 250 } as Readonly<Partial<Record<ClassAbbr, number>>>,
  tripleAttack: { MNK: 175, WAR: 175 } as Readonly<Partial<Record<ClassAbbr, number>>>
}

/** Where a skill value comes from: the character's log, the wiki, the owner's Skills window, or the wiki's level-50 value carried past 50. */
export type SkillSource = 'log' | 'wiki' | 'measured' | 'unconfirmed'

function measuredAt(table: Readonly<Partial<Record<ClassAbbr, number>>>, cls: ClassAbbr, level: number): number | undefined {
  return level >= MEASURED_AT_55.level ? table[cls] : undefined
}

/** A class's dual wield skill at a level (trained to the cap, as [DW]'s calculator assumes); 0 for a class that does not dual wield. */
export function dualWieldSkill(cls: ClassAbbr, level: number): number {
  const c = DUAL_WIELD_CAPS[cls]
  if (c === undefined) return 0
  return measuredAt(MEASURED_AT_55.dualWield, cls, level) ?? Math.min(c.per * level + 5, c.cap50)
}

/** Where `dualWieldSkill` read its value. */
export function dualWieldSource(cls: ClassAbbr, level: number): SkillSource {
  if (measuredAt(MEASURED_AT_55.dualWield, cls, level) !== undefined) return 'measured'
  return level > CAP_STATED_TO ? 'unconfirmed' : 'wiki'
}

// ---- double and triple attack: the hands' round multipliers -----------------------------------

/** [DW] Double Attack table: minimum level and maximum skill. Skill = Level x 5 up to the max, as the calculator assumes. */
const DOUBLE_ATTACK: Readonly<Partial<Record<ClassAbbr, { from: number; max: number }>>> = {
  MNK: { from: 15, max: 250 },
  WAR: { from: 15, max: 245 },
  ROG: { from: 16, max: 240 },
  PAL: { from: 20, max: 235 },
  SHD: { from: 20, max: 235 },
  RNG: { from: 20, max: 235 },
  BER: { from: 15, max: 250 }
}

/** [DW] Triple Attack: these classes from level 46, 5 skill a level from 46, capped at 100; main hand and two-hander only. */
const TRIPLE_ATTACK: ReadonlySet<ClassAbbr> = new Set<ClassAbbr>(['MNK', 'WAR', 'ROG', 'RNG', 'BER'])
const TRIPLE_FROM = 46
const TRIPLE_MAX = 100

export function doubleAttackSkill(classes: readonly ClassAbbr[], level: number): number {
  let best = 0
  for (const c of classes) {
    const da = DOUBLE_ATTACK[c]
    if (da === undefined || level < da.from) continue
    best = Math.max(best, measuredAt(MEASURED_AT_55.doubleAttack, c, level) ?? Math.min(level * 5, da.max))
  }
  return best
}

/** [DW] 5 a level from 46 up to 100; [55] 175 for a Warrior or Monk at 55. */
export function tripleAttackSkill(classes: readonly ClassAbbr[], level: number): number {
  if (level < TRIPLE_FROM) return 0
  let best = 0
  for (const c of classes) {
    if (TRIPLE_ATTACK.has(c)) best = Math.max(best, measuredAt(MEASURED_AT_55.tripleAttack, c, level) ?? Math.min(TRIPLE_MAX, 5 * (level - TRIPLE_FROM + 1)))
  }
  return best
}

/**
 * The off hand's round multiplier over the main hand's [DW]: `(1 + pDA) / (1 + pDA + pDA x pTA)`,
 * pDA = (Level + DA skill) / 500, pTA = TA skill / (TA skill + 800). Burst of Power (a flurry after a
 * triple) is left out: it would lower the off hand a little more.
 */
export function offHandRoundFactor(classes: readonly ClassAbbr[], level: number, logged?: LoggedSkills): number {
  const da = loggedSkill(logged, 'Double Attack') ?? doubleAttackSkill(classes, level)
  if (da === 0) return 1
  const pDA = Math.min(1, (level + da) / 500)
  const ta = loggedSkill(logged, 'Triple Attack') ?? tripleAttackSkill(classes, level)
  const pTA = ta / (ta + 800)
  return (1 + pDA) / (1 + pDA + pDA * pTA)
}

// ---- the off hand's weight ----------------------------------------------------------------------

/** How much an off-hand weapon's DMG/delay counts against the main hand's, and why. */
export interface OffHand {
  /** the weight: chance x round factor; 0 when no picked class dual wields */
  weight: number
  /** the dual wield chance: skill / 400, x 1.32 with Ambidexterity, at most 1 */
  chance: number
  /** the dual wield skill used */
  skill: number
  /** the class whose cap it is; null when no class is picked (a 210 cap stands in) */
  from: ClassAbbr | null
  level: number
  ambidexterity: boolean
  /** the off hand's round multiplier over the main hand's (`offHandRoundFactor`) */
  roundFactor: number
  /** where the dual wield skill comes from: the character's log, the wiki (through 50), the owner's level-55 Skills window, or the wiki's 50 cap carried past 50 */
  source: SkillSource
  /** double or triple attack came from the character's log */
  attacksFromLog: boolean
}

/** No class picked is unknown, not nobody (law 1): a warrior stands in, the common 210 cap. */
const STAND_IN: ClassAbbr = 'WAR'

/**
 * [DW] "On a three-class character, the calculator uses the highest applicable Dual Wield cap supplied
 * by any selected class. Class caps are not added together." Double attack likewise takes the best
 * picked class.
 */
export function offHandWeight(classes: readonly ClassAbbr[] | undefined, level: number, ambidexterity = false, logged?: LoggedSkills): OffHand {
  const picked = classes ?? []
  const pool = picked.length === 0 ? [STAND_IN] : picked
  let from: ClassAbbr | null = null
  let skill = 0
  for (const c of pool) {
    const s = dualWieldSkill(c, level)
    if (s > skill) {
      skill = s
      from = c
    }
  }
  const roundFactor = offHandRoundFactor(pool, level, logged)
  const attacksFromLog = loggedSkill(logged, 'Double Attack', 'Triple Attack') !== undefined
  const base = { level, ambidexterity, roundFactor, attacksFromLog }
  // No picked class dual wields: the log's Dual Wield (a skill the class list does not grant) is not read.
  if (skill === 0 || from === null) return { ...base, weight: 0, chance: 0, skill: 0, from: null, source: level > CAP_STATED_TO ? 'unconfirmed' : 'wiki' }
  const fromLog = loggedSkill(logged, 'Dual Wield')
  const used = fromLog ?? skill
  const source = fromLog !== undefined ? 'log' : dualWieldSource(from, level)
  const chance = Math.min(1, (used / DUAL_WIELD_DIVISOR) * (ambidexterity ? AMBIDEXTERITY_FACTOR : 1))
  return { ...base, weight: chance * roundFactor, chance, skill: used, from: picked.length === 0 ? null : from, source }
}

// ---- both hands at once -------------------------------------------------------------------------

/** A weapon's DMG and delay as its stat line states them (either may be absent: no swing). */
export interface Swing {
  dmg?: number
  delay?: number
}

/** What a pair of hands swings for, in the main hand's ratio units, part by part. */
export interface HandsRatio {
  /** the main hand's DMG / delay; 0 when it holds no weapon */
  main: number
  /** the main hand's damage bonus share (`mainHandRatio`) */
  bonus: number
  /** the off hand's DMG / delay before its weight; 0 when it holds no weapon */
  offPlain: number
  /** the off hand's share: `offPlain x` the weight given */
  off: number
  total: number
}

/**
 * WHAT A PAIR OF HANDS SWINGS FOR, by the header's reduction of [DW]: the main hand's DMG/delay with its
 * damage bonus (`mainHandRatio`, `hand` its kind), plus the off hand's DMG/delay x `offWeight` (an
 * `offHandWeight(...).weight`; the off hand never gets the bonus). A two-hander is `hand` '2h' and no off
 * hand (`offWeight` then unused). Comparable across the two because both are in the main hand's units.
 */
export function handsRatio({ main, off }: { main?: Swing | undefined; off?: Swing | undefined }, hand: Hand, level: number, offWeight = 0): HandsRatio {
  const m = mainHandRatio(main?.dmg, main?.delay, hand, level)
  const o = mainHandRatio(off?.dmg, off?.delay, '1h', 0)
  const offPlain = o?.plain ?? 0
  const share = offWeight * offPlain
  const plain = m?.plain ?? 0
  const bonus = m?.bonus ?? 0
  return { main: plain, bonus, offPlain, off: share, total: plain + bonus + share }
}

// ---- the weapon's own skill ---------------------------------------------------------------------

/** How the client spells each weapon skill in "You have become better at X!"; 1H Piercing's older spelling too. */
function skillNames(t: WeaponType): readonly string[] {
  return t === '1HP' ? [WEAPON_PICK_LABEL[t], 'Piercing'] : [WEAPON_PICK_LABEL[t]]
}

/** A weapon whose skill the character has barely trained: the skill, its logged level and the character's best weapon skill. */
export interface WeaponSkillGap {
  skill: string
  value: number
  best: number
}

/**
 * IS THE CHARACTER UNTRAINED IN THIS WEAPON'S SKILL? The rule (2026-12-12): the log states the skill
 * and it is under HALF the character's best logged weapon skill. A warning only, the score is not
 * changed: eqlwiki states no to-hit formula, and its damage roll (Game Mechanics, "Working Melee
 * Damage Roll", inherited and "not yet independently verified on EverQuest Legends") puts weapon skill
 * into the offense sum without constants this planner could stand on. A skill the log never stated
 * gives no warning (unknown, not untrained). The owner's case: 2H Blunt 10 beside Hand to Hand 285.
 */
export function weaponSkillGap(itemSkill: string | undefined, logged: LoggedSkills | undefined): WeaponSkillGap | undefined {
  const type = weaponTypeOf(itemSkill)
  if (type === null || logged === undefined) return undefined
  const value = loggedSkill(logged, ...skillNames(type))
  if (value === undefined) return undefined
  const best = Math.max(...WEAPON_TYPES.map((t) => loggedSkill(logged, ...skillNames(t)) ?? 0))
  return value < best / 2 ? { skill: WEAPON_PICK_LABEL[type], value, best } : undefined
}

/** The level the role model reads when nobody states one: the route's and the BiS tab's level-50 reference, the last level the wiki states caps for. */
export const MELEE_REFERENCE_LEVEL = 50
