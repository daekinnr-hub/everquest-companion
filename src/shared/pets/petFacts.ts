// pets/petFacts.ts: what the Pets tab knows about pets, from the eqlwiki Pet Guide (page 50581,
// revision 201842, cached at scripts/sources/cache/pages/page-50581.wikitext). Hand-copied tables;
// the wiki is the source.
//
// Every summoned pet is a Warrior plus one class (the guide's "Multiclass Pets" table), except the
// magician's epic pet, which is three (below). The classes decide which items the pet can wear.
// Delay is fixed per pet; only haste lowers it. The tables are the Classic era's; Kunark pets are
// added when the wiki has them.

import type { ClassAbbr } from '../classCombo'
import type { PetSpellCast } from '../characterTypes'
import { spellRank, stripRankTail } from '../spellKey'
import { effectiveSpellLevel } from '../spellRankLevel'
import { levelCapNow } from '../eraScope'

/** One pet spell tier: the guide's row. `dw` is the dual wield measure in percent, null when unknown. */
export interface PetTier {
  /** character level the spell is cast at */
  at: number
  spell: string
  /** the summoned pet's level at rank 0 */
  petLevel: number
  /** base melee damage, before the mote modifier; null when no source states it (the epic pet) */
  dmg: number | null
  /** fixed attack delay in tenths of a second; null when no source states it (the epic pet) */
  delay: number | null
  dw: number | null
}

export type PetFamilyId = 'bst' | 'shm' | 'enc' | 'magAir' | 'magEarth' | 'magFire' | 'magWater' | 'magMonster' | 'magEpic' | 'nec' | 'shd'

export interface PetFamily {
  id: PetFamilyId
  name: string
  /** the class that summons it */
  who: ClassAbbr
  /** the pet's own classes: WAR plus one, or WAR/MNK/ROG for the magician's epic pet */
  pair: readonly ClassAbbr[]
  /** the pet casts spells (guide: "INT/WIS can increase their mana, if they cast spells"; MEASURED.md "Pet spells and mana"); null when unknown; no score counts mana (petScore.ts) */
  casts: boolean | null
  /** how the spell is had, when it is not a scroll the class buys or finds (the epic's reward) */
  from?: string
  /** the PET level it starts dual wielding (the guide's "Dual Wielding" list); null where the guide says "?" */
  dualWieldFrom: number | null
  tiers: readonly PetTier[]
}

/**
 * Dual wield start levels (pet level, not yours), Pet Guide rev 201842, "Dual Wielding": Beastlord
 * 5, Enchanter ?, Air 8, Earth 9, Fire ?, Water 6, Necromancer 8, Shadow Knight ?, Shaman ?. Only
 * one-hand weapons pair; a two-hander takes both hands.
 */
const DUAL_WIELD_FROM: Readonly<Record<PetFamilyId, number | null>> = {
  bst: 5, enc: null, magAir: 8, magEarth: 9, magFire: null, magWater: 6, magMonster: null, magEpic: null, nec: 8, shd: null, shm: null
}

const sameName = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase()
type Row = [number, string, number, number, number, number | null]
const tiers = (rows: readonly Row[]): PetTier[] => rows.map(([at, spell, petLevel, dmg, delay, dw]) => ({ at, spell, petLevel, dmg, delay, dw }))

/** The magician's eleven elemental tiers: pet level, damage, delay, dual wield; one cast level per element. */
const ELEMENTAL_TIERS: readonly [string, number, number, number, number | null, Record<'Water' | 'Fire' | 'Air' | 'Earth', number>][] = [
  ['Elementalkin', 5, 6, 30, 8, { Water: 2, Fire: 3, Air: 4, Earth: 5 }],
  ['Elementaling', 9, 8, 30, 13, { Water: 6, Fire: 7, Air: 8, Earth: 9 }],
  ['Elemental', 12, 9, 30, 17, { Water: 10, Fire: 11, Air: 12, Earth: 13 }],
  ['Minor Summoning', 17, 10, 30, 20, { Water: 14, Fire: 15, Air: 16, Earth: 17 }],
  ['Lesser Summoning', 20, 11, 30, 24, { Water: 18, Fire: 19, Air: 20, Earth: 21 }],
  ['Summoning', 23, 12, 30, 28, { Water: 22, Fire: 23, Air: 24, Earth: 25 }],
  ['Greater Summoning', 26, 14, 30, 31, { Water: 26, Fire: 27, Air: 28, Earth: 29 }],
  ['Minor Conjuration', 29, 15, 29, 34, { Water: 31, Fire: 32, Air: 33, Earth: 34 }],
  ['Lesser Conjuration', 33, 17, 29, 50, { Water: 36, Fire: 37, Air: 38, Earth: 39 }],
  ['Conjuration', 37, 19, 28, 58, { Water: 41, Fire: 42, Air: 43, Earth: 44 }],
  ['Greater Conjuration', 41, 21, 28, 69, { Earth: 46, Fire: 47, Air: 48, Water: 49 }]
]
const elemental = (el: 'Water' | 'Fire' | 'Air' | 'Earth'): PetTier[] =>
  ELEMENTAL_TIERS.map(([line, petLevel, dmg, delay, dw, at]) => ({ at: at[el], spell: `${line}: ${el}`, petLevel, dmg, delay, dw }))

const UNDEAD: readonly Row[] = [
  [1, 'Cavorting Bones', 1, 4, 30, null],
  [4, 'Leering Corpse', 5, 7, 30, 8],
  [8, 'Bone Walk', 9, 8, 30, 14],
  [12, 'Convoke Shadow', 11, 9, 30, 17],
  [16, 'Restless Bones', 16, 10, 30, 19],
  [20, 'Animate Dead', 19, 11, 30, 22],
  [24, 'Haunting Corpse', 22, 13, 30, 26],
  [29, 'Summon Dead', 25, 14, 30, 30],
  [34, 'Invoke Shadow', 29, 16, 29, 35],
  [39, 'Malignant Dead', 33, 17, 29, 49],
  [44, 'Cackling Bones', 37, 19, 28, 57],
  [49, 'Invoke Death', 41, 21, 28, 68]
]

const FAMILIES: readonly Omit<PetFamily, 'dualWieldFrom'>[] = [
  {
    id: 'shm', name: 'Shaman spirit', who: 'SHM', pair: ['WAR', 'BST'], casts: true,
    tiers: tiers([[32, 'Companion Spirit', 26, 15, 30, 10], [37, 'Vigilant Spirit', 29, 16, 29, 15], [41, 'Guardian Spirit', 32, 18, 28, 20], [45, 'Frenzied Spirit', 36, 20, 28, 55]])
  },
  {
    id: 'bst', name: 'Beastlord warder', who: 'BST', pair: ['WAR', 'BST'], casts: true,
    tiers: tiers([
      [1, 'Wild Spirit', 1, 4, 30, null], [4, 'Tame Spirit', 5, 4, 38, 8], [8, 'Spirit of Sharik', 9, 5, 38, 14], [15, 'Spirit of Khaliz', 16, 9, 30, 19],
      [23, 'Spirit of Keshuval', 22, 12, 30, 25], [30, 'Spirit of Herikol', 26, 14, 30, 31], [39, 'Spirit of Yekan', 31, 17, 28, 47], [46, 'Spirit of Kashek', 39, 21, 28, 69]
    ])
  },
  {
    id: 'enc', name: 'Enchanter animation', who: 'ENC', pair: ['WAR', 'PAL'], casts: true,
    tiers: tiers([
      [1, "Pendril's Animation", 1, 4, 30, null], [2, "Juli's Animation", 5, 7, 30, 7], [7, "Mircyl's Animation", 9, 8, 30, 10], [9, "Kilan's Animation", 11, 9, 30, 17],
      [14, "Shalee's Animation", 16, 10, 30, 20], [17, "Sisna's Animation", 19, 11, 30, 23], [22, "Sagar's Animation", 22, 13, 30, 25], [29, "Uleen's Animation", 25, 14, 30, 30],
      [31, "Boltran's Animation", 28, 16, 30, 33], [37, "Aanya's Animation", 31, 17, 28, 49], [41, "Yegoreff's Animation", 34, 19, 28, 57], [48, "Kintaz's Animation", 39, 21, 28, 65]
    ])
  },
  // Casting measured on Malkil's log, 2026-08 to 12 (MEASURED.md "Pet spells and mana"): air 0.5 casts a minute (Air Elemental
  // Attack, a stun, no damage), earth 11 (3.3 Earth Elemental Attack plus ranger roots and fire), water 7.3 (Water Elemental Attack).
  { id: 'magAir', name: 'Magician air', who: 'MAG', pair: ['WAR', 'MNK'], casts: true, tiers: elemental('Air') },
  { id: 'magEarth', name: 'Magician earth', who: 'MAG', pair: ['WAR', 'RNG'], casts: true, tiers: elemental('Earth') },
  { id: 'magFire', name: 'Magician fire', who: 'MAG', pair: ['WAR', 'WIZ'], casts: true, tiers: elemental('Fire') },
  { id: 'magWater', name: 'Magician water', who: 'MAG', pair: ['WAR', 'ROG'], casts: true, tiers: elemental('Water') },
  {
    id: 'magMonster', name: 'Magician monster', who: 'MAG', pair: ['WAR', 'BER'], casts: false,
    tiers: tiers([[30, 'Monster Summoning I', 29, 15, 30, 33], [50, 'Monster Summoning II', 41, 21, 28, 65]])
  },
  // The epic pet, Manifest Elements. From the game's spells_us.txt (id 1936, pet PCPetMagS12L059Epic):
  // a Magician spell at level 50. The cached Magician Epic Quest page: the Master of Elements gives the
  // Orb of Mastery and a scroll of Manifest Elements. The log: "Malkil begins casting Manifest
  // Elements X." (2026-12-08), so it has ranks. Player report via the owner, 2026-12-09: the pet is
  // Warrior, Monk and Rogue at once, and level 49 at rank 0, one more per rank, never above the caster.
  // Not known, left null and shown as unknown: its damage, delay, dual wield and spells. The Pet
  // Guide's section on it (rev 201842) is traditional EverQuest's and gives none of those for Legends.
  {
    id: 'magEpic', name: 'Magician epic', who: 'MAG', pair: ['WAR', 'MNK', 'ROG'], casts: null,
    from: 'The Magician Epic Quest reward, with the Orb of Mastery',
    tiers: [{ at: 50, spell: 'Manifest Elements', petLevel: 49, dmg: null, delay: null, dw: null }]
  },
  { id: 'nec', name: 'Necromancer undead', who: 'NEC', pair: ['WAR', 'SHD'], casts: true, tiers: tiers(UNDEAD) },
  // The guide: "identical to the Necromancer pets, Shadowknights just get them at a later level".
  {
    id: 'shd', name: 'Shadow Knight undead', who: 'SHD', pair: ['WAR', 'SHD'], casts: true,
    tiers: tiers([[9, 'Leering Corpse', 5, 7, 30, 8], [15, 'Bone Walk', 9, 8, 30, 14], [22, 'Convoke Shadow', 11, 9, 30, 17], [30, 'Restless Bones', 16, 10, 30, 19], [39, 'Animate Dead', 19, 11, 30, 22], [49, 'Summon Dead', 25, 14, 30, 30]])
  }
]

export const PET_FAMILIES: readonly PetFamily[] = FAMILIES.map((f) => ({ ...f, dualWieldFrom: DUAL_WIELD_FROM[f.id] }))

/** One measured off-hand rate: a pet spell at one rank, off-hand swings per main-hand swing, over how many main-hand swings. */
export interface MeasuredDualWield {
  family: PetFamilyId
  spell: string
  rank: number
  dw: number
  swings: number
}

/**
 * Off-hand swings per main-hand swing read from logs (MEASURED.md "Malkil's pets" and "Pet melee"),
 * used in place of the guide's Dual Wield % only when the player ticks "Use measured off-hand swings"
 * (owner, 2026-12-06: "We can use the guide, but have a checkbox ... This way if someone updates the
 * guide we stay in compliance"). Keyed by spell AND rank: Malkil's air pets at rank 0 run close to the
 * guide, and at Greater Conjuration X 0.89 where the guide says 69%, so a rank not measured keeps the
 * guide. Air pets wore Dagas +10 and Wu's Fist of Mastery +10 (main hand `slashes`, off hand `hits`);
 * the owner's Frenzied Spirit X two Wu fists (28 main-hand swings, a small count).
 */
export const MEASURED_DUAL_WIELD: readonly MeasuredDualWield[] = [
  { family: 'magAir', spell: 'Summoning: Air', rank: 0, dw: 0.273, swings: 1884 },
  { family: 'magAir', spell: 'Minor Conjuration: Air', rank: 0, dw: 0.32, swings: 6002 },
  { family: 'magAir', spell: 'Lesser Conjuration: Air', rank: 0, dw: 0.512, swings: 3661 },
  { family: 'magAir', spell: 'Conjuration: Air', rank: 0, dw: 0.574, swings: 4145 },
  { family: 'magAir', spell: 'Greater Conjuration: Air', rank: 10, dw: 0.887, swings: 10567 },
  { family: 'shm', spell: 'Frenzied Spirit', rank: 10, dw: 0.57, swings: 28 }
]

/** The measured off-hand rate of this pet spell at this rank, or undefined when no log measured it. */
export function measuredDualWield(family: PetFamily, tier: PetTier, rank: number): MeasuredDualWield | undefined {
  return MEASURED_DUAL_WIELD.find((m) => m.family === family.id && m.rank === rank && sameName(m.spell, tier.spell))
}

/** How the off-hand rate is read: the guide's (the default), or the measured one where a log has it. */
export interface DualWieldOpts {
  rank?: number
  measured?: boolean
}

/**
 * Off-hand swings per main-hand swing at this pet level: 0 below a known start level, else the tier's
 * Dual Wield % from the guide, or the measured rate for this spell and rank when `measured` is on and a
 * log measured it.
 */
export function petDualWield(family: PetFamily, tier: PetTier, petLevel: number, opts: DualWieldOpts = {}): number {
  if (family.dualWieldFrom !== null && petLevel < family.dualWieldFrom) return 0
  const seen = opts.measured === true ? measuredDualWield(family, tier, opts.rank ?? 0) : undefined
  return seen?.dw ?? (tier.dw ?? 0) / 100
}

/**
 * Cleave: every summoned pet is a Warrior and cleaves (Pet Guide "General Pet Info"; Warriors get
 * Cleave at level 5, the eqlwiki Skills page). Measured on the owner's log 2026-12-05 (MEASURED.md
 * "Pet melee"): a pet cleaves about once every 4 of its own rounds (so haste speeds it like the
 * rounds), each time swinging its MAIN-HAND weapon once or twice at its target (and once more at
 * other mobs in front); a cleave hit is a main-hand hit (same mean, median and top). Two-handers,
 * one-hand pairs, fists, the shaman spirits of every tier and other players' pets alike; the off
 * hand does not join. Oct 6 to Dec 5, 78,252 main-hand swings with Fangol: 19,589 cleave swings at
 * the target, 0.25 a main-hand swing (another 0.06 at other mobs, not counted: the score is one
 * target); two Wu fists, Dec 5: 26 at the target per about 112 main-hand swings (0.23).
 *
 * Per pet kind since 2026-12-06 (owner: "If we know a real value why use one value, use the correct
 * value that we know"), each `<pet> cleaves|tries to cleave <its target>` per `<pet> slashes|tries
 * to slash` (MEASURED.md "Malkil's pets"): magician pets 0.21 (Malkil, water, earth and air,
 * 274,411 main-hand swings; fire and monster pets not measured on their own), shaman spirits 0.25
 * (the owner's, 78,252), beastlord warders 0.20 (Malkil, 31,012), necromancer and shadow knight
 * undead 0.20 (Malkil, 9,994), enchanter animations 0.35 (Malkil, 8,086 over 27 pets: the fewest).
 * The epic pet is not measured on its own and takes the magician pets' rate.
 * `PET_CLEAVE_PER_SWING` is the shaman's, kept for no pet picked.
 */
export const PET_CLEAVE_FROM = 5
export const PET_CLEAVE_PER_SWING = 0.25
export const PET_CLEAVE_BY_KIND: Readonly<Record<PetFamilyId, number>> = {
  shm: 0.25, magAir: 0.21, magEarth: 0.21, magFire: 0.21, magWater: 0.21, magMonster: 0.21, magEpic: 0.21, bst: 0.2, nec: 0.2, shd: 0.2, enc: 0.35
}

/** Cleave swings at the target per main-hand swing of this pet kind at this pet level: 0 below the Warrior's level for Cleave. */
export function petCleave(petLevel: number, family?: PetFamily): number {
  if (petLevel < PET_CLEAVE_FROM) return 0
  return family === undefined ? PET_CLEAVE_PER_SWING : PET_CLEAVE_BY_KIND[family.id]
}

/**
 * Backstab: a pet with Rogue in its class pair backstabs (the magician's water pet, WAR/ROG). Pet
 * Guide "Backstab Damage" (cache page-50581): its top backstab is 8 x its backstab damage, which is
 * its own base weapon damage (the fist after motes), or the main-hand weapon's Backstab when that is
 * higher. The logs agree on the first half, every water pet life topping at 8 x its fist (the
 * owner's Elemental 72 = 8 x 9, Lesser Summoning IV 120 = 8 x 15; Malkil's Greater Conjuration X
 * 336 = 8 x 42); pet gear was not exported to the log then, so what they held is unknown and the
 * weapon half is the guide's word alone (owner, 2026-12-08: "lets just follow the wiki for now"),
 * and the guide itself asks for a re-test since the 2026-10-13 pet overhaul. A weapon's
 * Backstab (15 at most, 22 at +10 since it scales with upgrades) passes the fist only for the lower
 * water pets. Rate: backstabs (hits and misses) per main-hand swing, 0.11 to 0.17 on the owner's
 * three low water pets (Nov 6, 1,296 main-hand swings), where a weapon's Backstab can count; 0.19
 * to 0.23 on Malkil's Greater Conjuration pets (MEASURED.md "Malkil's pets"). The low figure is used.
 */
export const PET_BACKSTAB_PER_SWING = 0.15
export const PET_BACKSTAB_TOP_X = 8

/** Backstabs per main-hand swing of this pet kind: 0 unless Rogue is one of its classes (the water pet, the epic pet). */
export function petBackstab(family?: PetFamily): number {
  return family?.pair.includes('ROG') === true ? PET_BACKSTAB_PER_SWING : 0
}

export function petFamily(id: string): PetFamily | undefined {
  return PET_FAMILIES.find((f) => f.id === id)
}

/** The newest tier a character of `level` can cast, or the first tier when the level is unknown or too low. */
export function petTierAt(family: PetFamily, level: number | null, needs: (t: PetTier) => number = (t) => t.at): PetTier {
  if (level === null) return family.tiers[family.tiers.length - 1]
  let best = family.tiers[0]
  // `needs` is the level the player needs for a tier's spell (from Rulers of Kunark a rank lowers it,
  // `spellRankLevel.ts`); the newest is still the highest stated `at`.
  for (const t of family.tiers) if (needs(t) <= level && t.at >= best.at) best = t
  return best
}

/** A tier's `needs` for `petTierAt`: its spell's stated level lowered by your observed rank of it. */
export function ownTierNeeds(rankOf: (spell: string) => number | undefined): (t: PetTier) => number {
  return (t) => effectiveSpellLevel(t.at, rankOf(t.spell) ?? 0)
}

/** A pet summon read back from its cast line: the family, the tier, the rank number the line printed (0 for none) and when. */
export interface PetCast {
  family: PetFamily
  tier: PetTier
  rank: number
  ts: number
}

/**
 * The pet a cast line summons, or null when it is no pet spell of the tables. A numeral that is part
 * of the name (Monster Summoning I and II) is no rank; any other tail is (`Wild Spirit I`, `Frenzied
 * Spirit X`). Necromancer and Shadow Knight share their spell names: `classes` picks the one in your
 * loadout, else the first (the Necromancer).
 */
export function petCastOf(cast: PetSpellCast, classes: readonly ClassAbbr[] = []): PetCast | null {
  let found: PetCast | null = null
  for (const family of PET_FAMILIES) {
    let tier = family.tiers.find((t) => sameName(t.spell, cast.name))
    let rank = 0
    if (tier === undefined) {
      const base = stripRankTail(cast.name)
      tier = family.tiers.find((t) => sameName(t.spell, base))
      rank = spellRank(cast.name)
    }
    if (tier === undefined) continue
    if (found === null || (classes.includes(family.who) && !classes.includes(found.family.who))) found = { family, tier, rank, ts: cast.ts }
  }
  return found
}

/**
 * The newest cast of each pet family among `casts` (engine `pet_summons.rs`, newest first): the pet
 * of that kind you run now. Why not your level: the log's level is the loadout's lowest class, and
 * the pet comes from the pet class's own spell (Malkil's Greater Conjuration VII pets fired a level
 * 37 proc while the log said 17 to 30; MEASURED.md "Pet melee").
 */
export function newestPetCasts(casts: readonly PetSpellCast[], classes: readonly ClassAbbr[] = []): Map<PetFamilyId, PetCast> {
  const out = new Map<PetFamilyId, PetCast>()
  for (const c of [...casts].sort((a, b) => b.ts - a.ts)) {
    const pc = petCastOf(c, classes)
    if (pc !== null && !out.has(pc.family.id)) out.set(pc.family.id, pc)
  }
  return out
}

/** Pet inventory slots: 4, plus MAG 3, BST 3, NEC 2, ENC, DRU, SHM 1; SHD none; at most 12 (the guide's "Pet Inventory Slots"). */
export const PET_SLOT_BONUS: Readonly<Partial<Record<ClassAbbr, number>>> = { MAG: 3, BST: 3, NEC: 2, ENC: 1, DRU: 1, SHM: 1 }
export const PET_SLOTS_BASE = 4
export const PET_SLOTS_MAX = 12

export function petSlotCount(classes: readonly ClassAbbr[]): number {
  let n = PET_SLOTS_BASE
  for (const c of new Set(classes)) n += PET_SLOT_BONUS[c] ?? 0
  return Math.min(PET_SLOTS_MAX, n)
}

/** Kunark's pet count: the Summoner Arte gives one pet per pet class, up to three (sources.md, "artes feature").
 *  A player in chat, unverified (2026-12-04): "3 without a stance, 2 with a stance, both with no invocation". */
export const MAX_PETS = 3

/** The mote modifier's rank from the observed rank number: `X` is rank 10; no suffix is rank 0. */
export function petRankOf(observed: number | undefined): number {
  return observed !== undefined && observed >= 2 ? observed : 0
}

/**
 * Pet level: the spell's pet level plus one per rank, never above `cap`, the player's CURRENT level
 * (null when unknown), nor above the game's level cap (`levelCapNow`, 55: no caster is higher).
 * Owner, 2026-12-06: "Pets start out at their level indicated on the spell, and go up 1 level per
 * spell upgraded level, up to a maximum of the player's level. So my pet goes from 36 -> 46, but
 * Malkil's stops at 50." The Pet Guide says the same. The level cap reaches only the epic pet (49 +
 * rank: Manifest Elements X would be 59); the other pets top out below it (Greater Conjuration X is 51).
 */
export function petLevelOf(tier: PetTier, rank: number, cap: number | null): number {
  const lvl = Math.min(levelCapNow(), tier.petLevel + rank)
  return cap === null ? lvl : Math.min(cap, lvl)
}

/** The pet's fist damage after motes: base x (1 + rank/10) (the guide's "Mote Modifier"); null when its base is unknown. */
export function petBaseHit(tier: PetTier, rank: number): number | null {
  return tier.dmg === null ? null : tier.dmg * (1 + rank / 10)
}
