// THE AMPLIFIED +11 (itemUpgrade.ts "THE AMPLIFIED +11", built 2026-12-12): an exaltation in a +11 item's Amplification
// slot adds floor(20% of the +0 value) to DMG, HP, AC, Mana, End, Backstab and each attribute (the attributes' part
// apart, the game's yellow +N) and +2 to SV Void; nothing to Accuracy, Range or Weight. Five windows pin it:
// Windstriker (2026-12-10), Thornstinger and Bo Staff of Trorsmang (2026-12-08), and the owner's Engineer's Ring and
// Wu's Fist of Mastery (2026-12-12, each +11 with its Amplification empty and then holding its own exaltation).
// The base blocks are the committed pages' statsBlock, verbatim (items.json), the Thornstinger's with the rogue
// Backstab default as in itemUpgradeKunarkWindows.test.mts. The owner's Rod of Annihilation (2026-12-15, +11 empty
// and amplified, its penalties growing) adds the resists and a growing penalty to the 20%. Open, and so not pinned:
// host or donor base (every window holds the item's own exaltation), floor or round (no fraction above .4 yet), regens.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { damageRatio, parseStatsBlock, wikiDefaultBackstab, type ItemStatBlock } from '../src/shared/itemStats'
import {
  amplification,
  isAmmoOnly,
  withPenaltyRule,
  amplificationText,
  amplifiedParts,
  isAmplified,
  normalizeUpgradeState,
  scaleStatBlock,
  upgradeStateForTier,
  voidSaveAt,
  type ItemUpgradeState
} from '../src/shared/itemUpgrade'
import { scaleGearStats, scaleGearVector } from '../src/shared/planner/gearScale'

const EMPTY: ItemUpgradeState = { full: 11, fraction: 0 }
const AMPLIFIED: ItemUpgradeState = { full: 11, fraction: 0, amplified: true }
const stat = (b: ItemStatBlock, key: string): { value: string; amplified?: number } | undefined =>
  [...b.stats, ...b.saves].find((s) => s.key.toUpperCase() === key)
const valueOf = (b: ItemStatBlock, key: string): string | undefined => stat(b, key)?.value
const ratio = (b: ItemStatBlock): number => Number(damageRatio(b.dmg!, b.atkDelay!)!.toFixed(3))
const SEVEN = ['STR', 'STA', 'INT', 'WIS', 'AGI', 'DEX', 'CHA']

const ENGINEERS_RING = parseStatsBlock(
  'Lore Equipped, No Trade\n\nSlot: FINGER\n\nAC: 20\n\nSTR: +5 STA: +5 INT: +5 WIS: +5 AGI: +5 DEX: +5 CHA: +5 HP: +5 MANA: +20 END: +20\n\nSize: TINY WT: 0.1\n\nClass: WAR CLR PAL SHD ROG NEC WIZ MAG ENC\n\nRace: ALL'
)
const WUS_FIST = parseStatsBlock('No Trade, Placeable\n\nSlot: PRIMARY SECONDARY\n\nSkill: Hand to Hand Atk Delay: 22\n\nDMG: 16 \n\nWT: 0.5 Size: TINY\n\nClass: MNK\n\nRace: ALL')
const WINDSTRIKER = parseStatsBlock(
  "Lore Equipped, No Trade, Placeable\n\nSlot: RANGE\n\nSkill: Archery Atk Delay: 60\n\nDMG: 45\n\nRange: 200\n\nSTR: +5 AGI: +5 DEX: +5 HP: +50\n\nEffect: [[Whirlwind|<span class='itemeff'>Whirlwind</span>]] (Combat) at Level 50\n\nSize: MEDIUM WT: 4.0\n\nClass: RNG\n\nRace: ALL"
)
const THORNSTINGER = wikiDefaultBackstab(
  parseStatsBlock("MAGIC ITEM LORE ITEM NO DROP\n\nSlot: PRIMARY SECONDARY\n\nSkill: Piercing Atk Delay: 19\n\nDMG: 12 \n\nSTR: +5 DEX: +5 AGI: +5 HP: +50\n\nEffect: [[Rampage]] (Combat, Casting Time: Instant) at Level 45\n\nWT: 2.0 Size: SMALL\n\nClass: ROG\n\nRace: ALL")
)
// Its page predates the launch but its penalties grow (main/itemLaunchClass.ts MEASURED_GROW).
const ROD_OF_ANNIHILATION = withPenaltyRule(
  parseStatsBlock(
    'LORE EQUIPPED ATTUNABLE PLACEABLE\n\nSlot: PRIMARY\n\nSkill: 1H Blunt Atk Delay: 40\n\nDMG: 60 \n\nINT: -200 MANA: -500\n\nSV MAGIC: +10\n\nWT: 5.0 Size: MEDIUM\n\nClass: NEC WIZ MAG ENC\n\nRace: ALL'
  ),
  true
)
// Malkil's arrows (via the owner, 2026-12-15): the committed pages' statsBlock, verbatim.
const GUARDIAN_ARROWS = parseStatsBlock('MAGIC ITEM\n\nSlot: AMMO\n\nDMG: 11\n\nCold DMG: 4\n\nDeity: Karana\n\nWT: 0.1 Range: 150 Size: SMALL\n\nClass: WAR PAL RNG ROG\n\nRace: ALL')
const CHAMPION_ARROWS = parseStatsBlock('Slot: AMMO\n\nSkill: Archery Atk Delay: 0\n\nDMG: 11 Fire DMG: 4\n\nWT: 0.1 Range: 170 Size: SMALL\n\nClass: WAR PAL RNG\n\nRace: ALL\n\nTunare')
// The owner's (2026-12-18): the committed page's statsBlock, verbatim.
const FOUR_WINDS = parseStatsBlock(
  'Lore Equipped, No Trade\n\nSlot: WAIST\n\nAC: 5\n\nSTR: +12 STA: +12 AGI: +6 DEX: +6\n\nSV MAGIC: +5\n\nHaste: +41%\n\nSize: MEDIUM WT: 2.0\n\nClass: WAR\n\nRace: ALL'
)
const BO_STAFF = parseStatsBlock('MAGIC ITEM LORE ITEM NO DROP\n\nSlot: PRIMARY\n\nSkill: 2H Blunt Atk Delay: 35\n\nDMG: 42 \n\nSTR: +10 STA: +10\n\nWT: 5.0 Size: MEDIUM\n\nClass: MNK\n\nRace: ALL')

test("ENGINEER'S RING +11, AMPLIFICATION EMPTY (THE OWNER'S, 2026-12-12): AC 42, HP 16, MANA/END 42, EACH ATTRIBUTE 16, VOID 11", () => {
  const s = scaleStatBlock(ENGINEERS_RING, EMPTY)
  assert.equal(s.ac, 42)
  assert.deepEqual(['HP', 'MANA', 'END', 'SV VOID'].map((k) => valueOf(s, k)), ['+16', '+42', '+42', '+11'])
  for (const k of SEVEN) assert.deepEqual(stat(s, k), { key: k, value: '+16' }, k)
  assert.equal(s.weight, '0.1')
})

test("ENGINEER'S RING +11 WITH ITS OWN EXALTATION IN AMPLIFICATION: AC 46, HP 17, MANA/END 46, EACH ATTRIBUTE 16 +1, VOID 13", () => {
  // AC, Mana and End take the same 20% as DMG, HP and the attributes: 20 -> +4, 5 -> +1.
  const s = scaleStatBlock(ENGINEERS_RING, AMPLIFIED)
  assert.equal(s.ac, 46)
  assert.deepEqual(['HP', 'MANA', 'END', 'SV VOID'].map((k) => valueOf(s, k)), ['+17', '+46', '+46', '+13'])
  // The value is the whole 17 (every sum reads it); the window draws "16" and the yellow "+1" apart.
  for (const k of SEVEN) assert.deepEqual(stat(s, k), { key: k, value: '+17', amplified: 1 }, k)
  assert.equal(stat(s, 'HP')?.amplified, 1)
  assert.equal(s.weight, '0.1', 'Weight unchanged')
})

test("WU'S FIST OF MASTERY +10, +11 EMPTY AND +11 AMPLIFIED (THE OWNER'S, 2026-12-12): DMG 32 / 33 / 36, VOID NONE / NONE / 2", () => {
  const read = (state: ItemUpgradeState): unknown[] => {
    const s = scaleStatBlock(WUS_FIST, state)
    return [s.dmg, s.atkDelay, ratio(s), valueOf(s, 'ACCURACY'), valueOf(s, 'SV VOID'), s.weight]
  }
  assert.deepEqual(read({ full: 10, fraction: 0 }), [32, 22, 1.455, '+25%', undefined, '0.1'])
  assert.deepEqual(read(EMPTY), [33, 22, 1.5, '+27.5%', undefined, '0.1'], 'no Void line: the fist states no stat')
  // 16 x 20% = 3.2, floored 3; the +2 Void is there with no synthetic line under it.
  assert.deepEqual(read(AMPLIFIED), [36, 22, 1.636, '+27.5%', '+2', '0.1'])
})

test('WINDSTRIKER +11 AMPLIFIED (2026-12-10): HP 115, DMG 103 (RATIO 1.717), 16 +1 EACH, VOID 13; ACCURACY, RANGE, WEIGHT UNCHANGED', () => {
  const s = scaleStatBlock(WINDSTRIKER, AMPLIFIED)
  assert.deepEqual([valueOf(s, 'HP'), s.dmg, ratio(s), valueOf(s, 'SV VOID')], ['+115', 103, 1.717, '+13'])
  for (const k of ['STR', 'AGI', 'DEX']) assert.deepEqual(stat(s, k), { key: k, value: '+17', amplified: 1 }, k)
  assert.deepEqual([valueOf(s, 'ACCURACY'), s.range, s.weight], ['+27.5%', '310', '0.1'])
})

test('THORNSTINGER +11 AMPLIFIED (2026-12-08): DMG 27 (RATIO 1.421), BACKSTAB 20, HP 115, 16 +1 EACH, VOID 13', () => {
  const s = scaleStatBlock(THORNSTINGER, AMPLIFIED)
  assert.deepEqual([s.dmg, ratio(s), s.backstab, valueOf(s, 'HP'), valueOf(s, 'SV VOID'), valueOf(s, 'ACCURACY'), s.weight], [27, 1.421, 20, '+115', '+13', '+27.5%', '0.1'])
  for (const k of ['STR', 'AGI', 'DEX']) assert.equal(stat(s, k)?.amplified, 1, k)
})

test('BO STAFF OF TRORSMANG +11 AMPLIFIED (2026-12-08): DMG 96 (RATIO 2.743), STR/STA 21 +2, VOID 13', () => {
  const s = scaleStatBlock(BO_STAFF, AMPLIFIED)
  assert.deepEqual([s.dmg, ratio(s), valueOf(s, 'SV VOID'), valueOf(s, 'ACCURACY'), s.weight], [96, 2.743, '+13', '+27.5%', '0.1'])
  for (const k of ['STR', 'STA']) assert.deepEqual(stat(s, k), { key: k, value: '+23', amplified: 2 }, k)
})

test('ROD OF ANNIHILATION +11, AMPLIFICATION EMPTY (THE OWNER\'S, 2026-12-15): DMG 126, RATIO 3.15, INT -420, MANA -1050, SV MAGIC 21, NO VOID', () => {
  const s = scaleStatBlock(ROD_OF_ANNIHILATION, EMPTY)
  assert.deepEqual(
    [s.dmg, s.atkDelay, ratio(s), valueOf(s, 'INT'), valueOf(s, 'MANA'), valueOf(s, 'SV MAGIC'), valueOf(s, 'SV VOID'), valueOf(s, 'ACCURACY')],
    [126, 40, 3.15, '-420', '-1050', '+21', undefined, '+27.5%']
  )
  assert.equal(amplificationText(ROD_OF_ANNIHILATION, EMPTY), undefined)
})

test('ROD OF ANNIHILATION +11 AMPLIFIED (THE OWNER\'S, 2026-12-15): DMG 138, RATIO 3.45, INT -420 -40, MANA -1150, SV MAGIC 23, SV VOID 2', () => {
  // 20% of each +0 value: DMG 60 -> +12, SV Magic 10 -> +2 (a resist takes it too), and the growing penalties
  // INT -200 -> -40 and Mana -500 -> -100, sign kept. The one bonus (SV Magic) earns no synthetic Void, so the Void
  // line is the amplification's 2 alone, as on Wu's Fist.
  const s = scaleStatBlock(ROD_OF_ANNIHILATION, AMPLIFIED)
  assert.deepEqual(
    [s.dmg, s.atkDelay, ratio(s), valueOf(s, 'MANA'), valueOf(s, 'SV MAGIC'), valueOf(s, 'SV VOID'), valueOf(s, 'ACCURACY'), s.weight],
    [138, 40, 3.45, '-1150', '+23', '+2', '+27.5%', '0.1']
  )
  assert.deepEqual(stat(s, 'INT'), { key: 'INT', value: '-460', amplified: -40 })
  // The window draws the attribute "-420" and its part "-40" apart (the heroic colour); Mana and SV Magic read whole.
  assert.deepEqual(amplifiedParts(stat(s, 'INT')!), { value: '-420', apart: '-40' })
  assert.deepEqual(amplifiedParts(stat(s, 'MANA')!), { value: '-1150' })
  assert.deepEqual(amplifiedParts(stat(s, 'SV MAGIC')!), { value: '+23' })
  // The INT part is on its row ("-420 -40"), so the note says only what no row draws apart, in the rows' labels.
  assert.equal(amplificationText(ROD_OF_ANNIHILATION, AMPLIFIED), 'Amplified: +12 Base Dmg, -100 Mana, +2 SV Magic, +2 SV Void')
  // The Gear tab, Best in slot and the Pet Den read the same numbers off the row's vector.
  assert.deepEqual(scaleGearStats({ DMG: 60, DELAY: 40, INT: -200, MP: -500, SV_MAGIC: 10, WEIGHT: 5 }, AMPLIFIED, false, true), {
    DMG: 138, DELAY: 40, INT: -460, MP: -1150, SV_MAGIC: 23, SV_VOID: 2, WEIGHT: 0.1
  })
  assert.deepEqual(scaleGearStats({ DMG: 60, DELAY: 40, INT: -200, MP: -500, SV_MAGIC: 10, WEIGHT: 5 }, EMPTY, false, true), {
    DMG: 126, DELAY: 40, INT: -420, MP: -1050, SV_MAGIC: 21, WEIGHT: 0.1
  })
})

test("AMMO TAKES ONLY THE VOID (MALKIL'S ARROWS, 2026-12-15): BLESSED GUARDIAN ARROWS +11 BASE DMG 23, COLD DMG 4, EMPTY OR AMPLIFIED; AMPLIFIED ADDS SV VOID 2", () => {
  // Blessed Champion Arrows +10: Base Dmg 22, Fire Dmg 4, Range 270 (page 170); the elemental damage never moves.
  const champ = scaleStatBlock(CHAMPION_ARROWS, { full: 10, fraction: 0 })
  assert.deepEqual([champ.dmg, valueOf(champ, 'FIRE DMG'), champ.range, valueOf(champ, 'ACCURACY'), valueOf(champ, 'SV VOID')], [22, '4', '270', undefined, undefined])
  const read = (state: ItemUpgradeState): unknown[] => {
    const s = scaleStatBlock(GUARDIAN_ARROWS, state)
    return [s.dmg, valueOf(s, 'COLD DMG'), valueOf(s, 'SV VOID'), valueOf(s, 'ACCURACY')]
  }
  assert.deepEqual(read(EMPTY), [23, '4', undefined, undefined])
  // Amplified: nothing but SV Void 2 (the app said +2 DMG before: 25).
  assert.deepEqual(read(AMPLIFIED), [23, '4', '+2', undefined])
  assert.equal(scaleStatBlock(GUARDIAN_ARROWS, AMPLIFIED).range, scaleStatBlock(GUARDIAN_ARROWS, EMPTY).range, 'Range unchanged')
  assert.equal(amplificationText(GUARDIAN_ARROWS, AMPLIFIED), 'Amplified: +2 SV Void')
  // The Gear tab, Best in slot and the Pet Den: the row's vector, ammo by its slot list.
  const arrows = { DMG: 11, RANGE: 150, WEIGHT: 0.1 }
  assert.deepEqual(scaleGearVector(arrows, { state: AMPLIFIED, ammo: true }), { ...scaleGearVector(arrows, { state: EMPTY, ammo: true }), SV_VOID: 2 })
  assert.equal(scaleGearVector(arrows, { state: AMPLIFIED, ammo: true }).DMG, 23)
  // Only an Ammo-only slot is ammunition; a throwing weapon (RANGE AMMO) and a bow keep the 20% until a window says.
  assert.deepEqual([isAmmoOnly('AMMO'), isAmmoOnly('Ammo'), isAmmoOnly(['AMMO']), isAmmoOnly('RANGE AMMO'), isAmmoOnly('RANGE'), isAmmoOnly(undefined)], [true, true, true, false, false, false])
  assert.equal(scaleGearStats(arrows, AMPLIFIED).DMG, 25, 'not ammo: the 20% of DMG 11 (2)')
})

test('THE GEAR TABLE AND BEST IN SLOT READ THE SAME AMPLIFIED NUMBERS (scaleGearStats over the same rule)', () => {
  const ring = { AC: 20, STR: 5, STA: 5, INT: 5, WIS: 5, AGI: 5, DEX: 5, CHA: 5, HP: 5, MP: 20, END: 20, WEIGHT: 0.1 }
  assert.deepEqual(scaleGearStats(ring, AMPLIFIED, true), { AC: 46, STR: 17, STA: 17, AGI: 17, DEX: 17, WIS: 17, INT: 17, CHA: 17, HP: 17, MP: 46, END: 46, SV_VOID: 13, WEIGHT: 0.1 })
  assert.deepEqual(scaleGearStats(ring, EMPTY, true).SV_VOID, 11)
  assert.deepEqual(scaleGearStats({ DMG: 16, DELAY: 22, WEIGHT: 0.5 }, AMPLIFIED, false), { DMG: 36, DELAY: 22, SV_VOID: 2, WEIGHT: 0.1 })
  assert.deepEqual(scaleGearStats({ DMG: 16, DELAY: 22, WEIGHT: 0.5 }, EMPTY, false), { DMG: 33, DELAY: 22, WEIGHT: 0.1 })
  // A stated SV Void keeps its own rule: what the amplification does to it is not known.
  assert.equal(scaleGearStats({ STR: 15, SV_VOID: 30 }, AMPLIFIED, false).SV_VOID, 41)
})

test("BELT OF THE FOUR WINDS +11, AMPLIFICATION EMPTY (THE OWNER'S, 2026-12-18): AC 16, HASTE 52%, STR/STA 25, AGI/DEX 17, SV MAGIC 16, VOID 11, WT 0.1", () => {
  const s = scaleStatBlock(FOUR_WINDS, EMPTY)
  assert.equal(s.ac, 16)
  assert.deepEqual(['HASTE', 'SV MAGIC', 'SV VOID'].map((k) => stat(s, k)), [{ key: 'HASTE', value: '+52%' }, { key: 'SV MAGIC', value: '+16' }, { key: 'SV VOID', value: '+11' }])
  for (const [k, v] of [['STR', '+25'], ['STA', '+25'], ['AGI', '+17'], ['DEX', '+17']]) assert.deepEqual(stat(s, k), { key: k, value: v }, k)
  assert.equal(s.weight, '0.1')
  assert.equal(amplificationText(FOUR_WINDS, EMPTY), undefined)
})

test("BELT OF THE FOUR WINDS +11 AMPLIFIED (THE OWNER'S, 2026-12-18): AC 17, HASTE 57%, STR/STA 25 +2, AGI/DEX 17 +1, SV MAGIC 17, VOID 13", () => {
  // 20% of each +0 value (AC 5 -> 1, 12 -> 2, 6 -> 1, SV Magic 5 -> 1); Haste is floor(10% of its +11 value 52) = 5,
  // where 20% of the page's 41 would be 8.
  const s = scaleStatBlock(FOUR_WINDS, AMPLIFIED)
  assert.equal(s.ac, 17)
  assert.deepEqual(stat(s, 'HASTE'), { key: 'HASTE', value: '+57%', amplified: 5 })
  // The window draws Haste whole (57%), no yellow part; the attributes' parts apart.
  assert.deepEqual(amplifiedParts(stat(s, 'HASTE')!), { value: '+57%' })
  for (const [k, whole, apart] of [['STR', '+25', '+2'], ['STA', '+25', '+2'], ['AGI', '+17', '+1'], ['DEX', '+17', '+1']]) {
    assert.deepEqual(amplifiedParts(stat(s, k)!), { value: whole, apart }, k)
  }
  assert.deepEqual([valueOf(s, 'SV MAGIC'), valueOf(s, 'SV VOID'), s.weight], ['+17', '+13', '0.1'])
  assert.equal(amplificationText(FOUR_WINDS, AMPLIFIED), 'Amplified: +1 AC, +5 Haste, +1 SV Magic, +2 SV Void')
  // The Gear tab, Best in slot and the worn-haste reads take the same numbers off the row's vector.
  const belt = { AC: 5, STR: 12, STA: 12, AGI: 6, DEX: 6, SV_MAGIC: 5, HASTE: 41, WEIGHT: 2 }
  assert.deepEqual(scaleGearStats(belt, AMPLIFIED, true), { AC: 17, STR: 27, STA: 27, AGI: 18, DEX: 18, SV_MAGIC: 17, SV_VOID: 13, HASTE: 57, WEIGHT: 0.1 })
  assert.deepEqual(scaleGearStats(belt, EMPTY, true), { AC: 16, STR: 25, STA: 25, AGI: 17, DEX: 17, SV_MAGIC: 16, SV_VOID: 11, HASTE: 52, WEIGHT: 0.1 })
})

test('THE FIVE RESISTS AND A GROWING PENALTY TAKE THE 20%; NOTHING ON REGENS, ACCURACY, RANGE, WEIGHT, A STATED VOID OR A SHRINKING PENALTY', () => {
  for (const k of ['SV FIRE', 'SV_COLD', 'SV POISON', 'SV_MAGIC', 'SV DISEASE']) assert.equal(amplification(k, 40, AMPLIFIED), 8, k)
  for (const k of ['SV VOID', 'HP REGEN', 'MANA_REGEN', 'RANGE', 'WEIGHT', 'ACCURACY', 'DELAY']) assert.equal(amplification(k, 40, AMPLIFIED), 0, k)
  // Haste: floor(10% of its +11 value) (Belt of the Four Winds): 41 -> 52 -> +5; 40 -> 51 -> +5; a penalty nothing.
  assert.deepEqual([amplification('Haste', 41, AMPLIFIED), amplification('HASTE', 40, AMPLIFIED), amplification('HASTE', 41, EMPTY), amplification('HASTE', -10, AMPLIFIED, true)], [5, 5, 0, 0])
  assert.equal(amplification('CHA', -30, AMPLIFIED), 0, 'a shrinking penalty gains nothing')
  assert.equal(amplification('CHA', -30, AMPLIFIED, true), -6, 'a growing penalty grows by its 20%')
  assert.equal(amplification('SV FIRE', -17, AMPLIFIED, true), -3, 'its size floored, toward zero, as the grow rule rounds')
  assert.equal(amplification('CHA', -30, EMPTY, true), 0)
  assert.equal(amplification('HP', 50, EMPTY), 0)
  assert.equal(amplification('Mana', 20, AMPLIFIED), 4, 'the corpus spelling of a key is normalized')
  assert.equal(voidSaveAt(false, EMPTY), undefined)
  // Below +11 the slot does not exist: the flag is dropped.
  assert.deepEqual(normalizeUpgradeState({ full: 10, fraction: 0, amplified: true }), { full: 10, fraction: 0 })
  assert.equal(isAmplified({ full: 10, fraction: 0, amplified: true }), false)
  assert.equal(isAmplified({ full: 11, fraction: 0, amplified: true }), true)
  assert.deepEqual(normalizeUpgradeState({ full: 11, fraction: 0, amplified: true }, 10), { full: 10, fraction: 0 }, 'not before Kunark')
})

test('A WORN ITEM: upgradeStateForTier READS THE DUMP AMPLIFIED ONLY AT +11 WITH THE SLOT FILLED', () => {
  assert.deepEqual(upgradeStateForTier(11, true), AMPLIFIED)
  assert.deepEqual(upgradeStateForTier(11), EMPTY)
  assert.deepEqual(upgradeStateForTier(10, true), { full: 10, fraction: 0 })
  assert.equal(upgradeStateForTier(undefined, true).amplified, undefined)
})

test('THE ITEM WINDOW DRAWS AN ATTRIBUTE "16 +1" AND SAYS IN WORDS ONLY WHAT NO ROW DRAWS APART, IN THE ROW LABELS', () => {
  const s = scaleStatBlock(ENGINEERS_RING, AMPLIFIED)
  assert.deepEqual(amplifiedParts(stat(s, 'STR')!), { value: '+16', apart: '+1' })
  assert.deepEqual(amplifiedParts(stat(s, 'HP')!), { value: '+17' }, 'HP reads whole, as the game draws it')
  assert.deepEqual(amplifiedParts(stat(scaleStatBlock(ENGINEERS_RING, EMPTY), 'STR')!), { value: '+16' })
  assert.equal(
    amplificationText(ENGINEERS_RING, AMPLIFIED),
    'Amplified: +4 AC, +1 HP, +4 Mana, +4 Endurance, +2 SV Void',
    "the attributes' +1 is on their rows in yellow: never said twice (review 2026-12-16)"
  )
  assert.equal(amplificationText(WUS_FIST, AMPLIFIED), 'Amplified: +3 Base Dmg, +2 SV Void')
  assert.equal(amplificationText(WUS_FIST, EMPTY), undefined)
})
