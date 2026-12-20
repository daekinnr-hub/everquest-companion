// ITEM UPGRADE WINDOWS READ AFTER THE RULERS OF KUNARK PATCH (2026-12-08): src/shared/itemUpgrade.ts against the
// owner's post-launch item windows (plans/2026-12-08-patch-check.md Q3). The patch fixed "upgraded stats showing
// one point low": a primary stat over ten and weapon DMG now take the fraction on the merge curve,
// log2(totalProgression), floored; a whole tier reads as before; a stated SV VOID is +1 a tier. The older
// fixtures (pre-patch windows and the slider port) are in itemUpgrade.test.mts.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { damageRatio, parseStatsBlock, wikiDefaultBackstab, type ItemStatBlock } from '../src/shared/itemStats'
import { scaleStatBlock, upgradeStatClass, type ItemUpgradeState } from '../src/shared/itemUpgrade'

const at = (full: number, fraction = 0): ItemUpgradeState => ({ full, fraction })
const statOf = (b: ItemStatBlock, key: string): string | undefined =>
  [...b.stats, ...b.saves].find((s) => s.key.toUpperCase() === key)?.value

// ---- read off the game AFTER THE KUNARK PATCH, 2026-12-08: the owner's four item windows ---------
// The patch fixed "upgraded stats showing one point low" (plans/2026-12-08-patch-check.md Q3). The base
// blocks are the committed pages' statsBlock, verbatim (items.json). What the windows settle: a whole tier
// still FLOORS (Seahorse SV Cold 45.5 reads 45; rounding and a ceiling say 46), and between tiers a stat over
// ten takes the MERGE CURVE, log2(totalProgression) (Bloodsoaked +8 at 79/256: HP 239 and AC 31 together,
// which no rounding of the straight line gives). Unconditional since the date flag came out (2026-12-08).

const BLOODSOAKED = parseStatsBlock('Lore Equipped, No Trade\n\nSlot: HANDS\n\nAC: 17\n\nHP: +130 Mana: +95 END: +95\n\nSize: SMALL WT: 3.5\n\nClass: WAR PAL SHD BER\n\nRace: ALL')
const SEAHORSE = parseStatsBlock('MAGIC ITEM LORE ITEM\n\nSlot: BACK\n\nAC: 8\n\nDEX: +6\n\nSV COLD: +35\n\nWT: 3.5 Size: LARGE\n\nClass: WAR PAL RNG SHD MNK BRD ROG\n\nRace: ALL')
const BLOODS_UNITY = parseStatsBlock(
  'Lore Equipped, No Trade\n\nSlot: PRIMARY\n\nSkill: 1H Slashing Atk Delay: 20\n\nDMG: 11\n\nDmg Bon: 10\n\n' +
    'STR: +15 STA: +15 AGI: +15 DEX: +15 WIS: +15 INT: +15 CHA: +15\n\n' +
    'SV MAGIC: +15 SV FIRE: +15 SV COLD: +15 SV DISEASE: +15 SV POISON: +15 SV VOID: +25\n\nSize: MEDIUM WT: 5.0\n\nClass: WAR PAL RNG SHD ROG\n\nRace: ALL'
)
const TORRID = parseStatsBlock(
  'Lore Equipped, No Trade, Quest, QuestReward\n\nSlot: PRIMARY\n\nSkill: 2H Slashing ATK Delay: 44\n\nDMG: 33 DMG Bonus: 20\n\n\n\n' +
    'STR: +16 INT: +5 WIS: +5 DEX: +5 CHA: -30 HP: +30 MANA: +30\n\n' +
    'SV Fire: +5 SV Disease: +5 SV Cold: +5 SV Magic: +5 SV Poison: +5\n\n' +
    "Effect: [[Oathbreaker's Curse]] (Combat Req Level 45)\n\nEffect: [[Unrighteous Bash (Worn)]]\n\n\n\nSize: LARGE WT: 0.1\n\n\n\nClass: PAL, SHD\n\nRace: ALL"
)

test('BLOODSOAKED GAUNTLETS +8 AT 79/256 AFTER THE PATCH: A STAT OVER TEN TAKES THE MERGE CURVE BETWEEN TIERS, FLOORED', () => {
  // AC 31, HP 239, Mana 174, End 174, SV Void 8, Weight 0.9.
  const s = (scaleStatBlock(BLOODSOAKED, at(8, 79)))
  assert.equal(s.ac, 31)
  assert.deepEqual(['HP', 'MANA', 'END', 'SV VOID'].map((k) => statOf(s, k)), ['+239', '+174', '+174', '+8'])
  assert.equal(s.weight, '0.9')
  // The old straight line (effective 8.309) read HP 238, Mana and End 173: the "one point low".
})

test('SEAHORSE SCALE CLOAK +3 AT 0/8 AFTER THE PATCH: A WHOLE TIER STILL FLOORS (35 -> 45.5 READS 45)', () => {
  // AC 11, Dexterity 9, SV Cold 45, SV Void 3, Weight 2.6.
  for (const s of [(scaleStatBlock(SEAHORSE, at(3))), scaleStatBlock(SEAHORSE, at(3))]) {
    assert.equal(s.ac, 11)
    assert.deepEqual(['DEX', 'SV COLD', 'SV VOID'].map((k) => statOf(s, k)), ['+9', '+45', '+3'])
    assert.equal(s.weight, '2.6')
  }
})

test("BLOOD'S UNITY +10 AFTER THE PATCH: DMG, DMG BON, RATIO, ACCURACY AND EVERY 15 AS THE RULES GIVE THEM", () => {
  // Accuracy +25%, Base Dmg 22, Delay 20, Dmg Bon 10, Ratio 1.1, every attribute and save 30, Weight 0.5.
  // SV Void 40: +1 a tier from the game's base 30 (the next test); the page's +25 is a wiki gap and reads 35.
  const s = (scaleStatBlock(BLOODS_UNITY, at(10)))
  assert.equal(statOf(s, 'SV VOID'), '+35', "the page's 25, +10: the page is five short of the game's 30")
  assert.equal(s.dmg, 22)
  assert.equal(s.dmgBonus, 10)
  assert.equal(s.atkDelay, 20)
  assert.equal(damageRatio(s.dmg!, s.atkDelay!), 1.1)
  assert.deepEqual(s.stats.find((st) => st.key === 'Accuracy'), { key: 'Accuracy', value: '+25%' })
  for (const k of ['STR', 'STA', 'INT', 'WIS', 'AGI', 'DEX', 'CHA', 'SV MAGIC', 'SV FIRE', 'SV COLD', 'SV DISEASE', 'SV POISON']) assert.equal(statOf(s, k), '+30', k)
  assert.equal(s.weight, '0.5')
})

test('TORRID CORRUPTOR (+0, A QUEST REWARD): THE PAGE MATCHES THE WINDOW BUT FOR DMG BON', () => {
  // HP 30, Mana 30, Base Dmg 33, Delay 44, Ratio 0.75, STR 16, INT/WIS/DEX 5, CHA -30, five saves 5, Weight 0.1.
  // The window reads Dmg Bon 30 where the page states 20: a page fact, not upgrade math, left to the wiki.
  const s = (scaleStatBlock(TORRID, at(0)))
  assert.equal(s.dmg, 33)
  assert.equal(s.atkDelay, 44)
  assert.equal(damageRatio(s.dmg!, s.atkDelay!), 0.75)
  assert.deepEqual(['HP', 'MANA', 'STR', 'INT', 'WIS', 'DEX', 'CHA'].map((k) => statOf(s, k)), ['+30', '+30', '+16', '+5', '+5', '+5', '-30'])
  assert.deepEqual(['SV MAGIC', 'SV FIRE', 'SV COLD', 'SV DISEASE', 'SV POISON'].map((k) => statOf(s, k)), ['+5', '+5', '+5', '+5', '+5'])
  assert.equal(s.weight, '0.1')
  assert.equal(s.dmgBonus, 20)
})

// ---- the owner's answers, 2026-12-08 (after the patch): Blood's Unity at +0 and +5, Bloodmoon +8 ----------
// Blood's Unity at +0 reads SV Void 30 (its page says 25: a wiki gap), so its block here carries the game's 30.

const BLOODS_UNITY_GAME = parseStatsBlock(
  'Lore Equipped, No Trade\n\nSlot: PRIMARY\n\nSkill: 1H Slashing Atk Delay: 20\n\nDMG: 11\n\nDmg Bon: 10\n\n' +
    'STR: +15 STA: +15 AGI: +15 DEX: +15 WIS: +15 INT: +15 CHA: +15\n\n' +
    'SV MAGIC: +15 SV FIRE: +15 SV COLD: +15 SV DISEASE: +15 SV POISON: +15 SV VOID: +30\n\nSize: MEDIUM WT: 5.0\n\nClass: WAR PAL RNG SHD ROG\n\nRace: ALL'
)
const SEVEN = ['STR', 'STA', 'INT', 'WIS', 'AGI', 'DEX', 'CHA', 'SV MAGIC', 'SV FIRE', 'SV COLD', 'SV DISEASE', 'SV POISON']

test("A STATED SV VOID IS +1 A TIER FROM KUNARK: BLOOD'S UNITY 30 AT +0, 35 AT +5 (13/32), 40 AT +10", () => {
  assert.equal((upgradeStatClass('SV VOID')), 'flat')
  const voidAt = (s: ItemUpgradeState): string | undefined => (statOf(scaleStatBlock(BLOODS_UNITY_GAME, s), 'SV VOID'))
  assert.deepEqual([voidAt(at(0)), voidAt(at(5, 13)), voidAt(at(10))], ['+30', '+35', '+40'])
})

test("BLOOD'S UNITY +0 AND +5 AT 13/32 AFTER THE PATCH: EVERY NUMBER", () => {
  // +0: Base Dmg 11, Delay 20, Dmg Bon 10, Ratio 0.55, every 15, Void 30, Weight 5.0, no Accuracy line.
  const zero = (scaleStatBlock(BLOODS_UNITY_GAME, at(0)))
  assert.equal(zero.dmg, 11)
  assert.equal(damageRatio(zero.dmg!, zero.atkDelay!), 0.55)
  for (const k of SEVEN) assert.equal(statOf(zero, k), '+15', k)
  assert.equal(zero.stats.some((st) => st.key === 'Accuracy'), false)
  assert.equal(zero.weight, '5.0')
  // +5 at 13/32: Base Dmg 17, Ratio 0.85, Accuracy +13.7%, Dmg Bon 10, every 23, Void 35, Weight 2.6.
  // DMG 11 on the merge curve: 11 * log2(45) / 10 = 6.04, floored 17 (the straight line's floor said 16).
  const five = (scaleStatBlock(BLOODS_UNITY_GAME, at(5, 13)))
  assert.equal(five.dmg, 17)
  assert.equal(damageRatio(five.dmg!, five.atkDelay!), 0.85)
  assert.deepEqual(five.stats.find((st) => st.key === 'Accuracy'), { key: 'Accuracy', value: '+13.7%' })
  assert.equal(five.dmgBonus, 10)
  for (const k of SEVEN) assert.equal(statOf(five, k), '+23', k)
  assert.equal(five.weight, '2.6')
})

test('BLOODMOON +8 AT 7/256 AFTER THE PATCH: DMG 32, STR 18, ACCURACY 20%, WEIGHT 0.9, NO VOID (ONE TRIGGER STAT)', () => {
  // Page: DMG 18, Atk Delay 28, STR +10, WT 3.0. The window's Dmg Bon 13 is not on the page (a wiki gap).
  const bloodmoon = parseStatsBlock('Lore Equipped, No Trade, Placeable\n\nSlot: PRIMARY\n\nSkill: 1H Slashing Atk Delay: 28\n\nDMG: 18\n\nSTR: +10\n\nSize: MEDIUM WT: 3.0\n\nClass: SHD\n\nRace: ALL')
  const s = (scaleStatBlock(bloodmoon, at(8, 7)))
  assert.equal(s.dmg, 32)
  assert.equal(s.atkDelay, 28)
  assert.equal(statOf(s, 'STR'), '+18')
  assert.deepEqual(s.stats.find((st) => st.key === 'Accuracy'), { key: 'Accuracy', value: '+20%' })
  assert.equal(s.weight, '0.9')
  assert.equal(statOf(s, 'SV VOID'), undefined)
})

// ---- the owner's third windows, 2026-12-08 (after the patch): weapon DMG between tiers, Backstab, base data -------
// Base blocks are the committed pages' statsBlock, verbatim (items.json). DMG takes the primary stats' fix: the
// floor on the merge curve (Dagas rules out rounding, the arrows and Blood's Unity the straight line).

test('MITHRIL CHAMPION ARROWS +4 AT 0/16 AND 8/16 AFTER THE PATCH: DMG 15 THEN 16, FIRE DMG 3, RANGE 190', () => {
  const arrows = parseStatsBlock('Attunable\n\nSlot: AMMO\n\nSkill: Archery\n\nDMG: 11 Fire DMG: 3\n\nRange: 150\n\nSize: SMALL WT: 0.1\n\nClass: WAR PAL RNG SHD\n\nRace: ALL')
  const whole = (scaleStatBlock(arrows, at(4)))
  const part = (scaleStatBlock(arrows, at(4, 8)))
  // 11 * 4 / 10 = 4.4 -> 15; 11 * log2(24) / 10 = 5.04 -> 16 (the line's 4.95 said 15).
  assert.deepEqual([whole.dmg, part.dmg], [15, 16])
  for (const s of [whole, part]) {
    assert.equal(statOf(s, 'FIRE DMG'), '3')
    assert.equal(s.range, '190')
    assert.equal(s.weight, '0.1')
    assert.equal(s.stats.some((st) => st.key === 'Accuracy'), false, 'ammo gains none')
  }
})

test('DAGAS +6 AT 2/64 AFTER THE PATCH: DMG 17 IS THE FLOOR (ROUNDING SAYS 18), AC 32, HP 160, ACCURACY 15.1%', () => {
  // AC 32, HP 160, Accuracy +15.1%, Base Dmg 17, Delay 21, Ratio 0.81, STR 9, AGI 8, SV Void 6, Weight 1.2.
  // The window's Dmg Bon 10 is not on the page (a wiki gap).
  const dagas = parseStatsBlock('Lore Equipped, No Trade\n\nSlot: PRIMARY SECONDARY\n\nSkill: 1H Slashing Atk Delay: 21\n\nDMG: 11 AC: 20\n\nSTR: +3 AGI: +2 HP: +100\n\nWT: 2.5 Size: MEDIUM\n\nClass: WAR\n\nRace: ALL')
  const s = (scaleStatBlock(dagas, at(6, 2)))
  assert.equal(s.dmg, 17, '11 * log2(66) / 10 = 6.65')
  assert.equal(damageRatio(s.dmg!, s.atkDelay!).toFixed(2), '0.81')
  assert.equal(s.ac, 32)
  assert.deepEqual(['HP', 'STR', 'AGI', 'SV VOID', 'Accuracy'].map((k) => statOf(s, k.toUpperCase())), ['+160', '+9', '+8', '+6', '+15.1%'])
  assert.equal(s.weight, '1.2')
})

test('THORNSTINGER +5 AT 4/32 AFTER THE PATCH: BACKSTAB 15 FROM THE ROGUE DEFAULT 12, DMG 18, HP 75, SMALL STATS +5', () => {
  // HP 75, Accuracy +12.9%, Base Dmg 18, Backstab Dmg 15, Delay 19, Ratio 0.947, STR/AGI/DEX 10, SV Void 5, Weight 1.1.
  // Its page states no Backstab; a rogue piercer's defaults to its DMG (`wikiDefaultBackstab`), 12, which fits.
  // The window's Dmg Bon 9 is not on the page (a wiki gap).
  const thorn = wikiDefaultBackstab(
    parseStatsBlock("MAGIC ITEM LORE ITEM NO DROP\n\nSlot: PRIMARY SECONDARY\n\nSkill: Piercing Atk Delay: 19\n\nDMG: 12 \n\nSTR: +5 DEX: +5 AGI: +5 HP: +50\n\nEffect: [[Rampage]] (Combat, Casting Time: Instant) at Level 45\n\nWT: 2.0 Size: SMALL\n\nClass: ROG\n\nRace: ALL")
  )
  const s = (scaleStatBlock(thorn, at(5, 4)))
  assert.equal(s.dmg, 18)
  assert.equal(s.backstab, 15)
  assert.equal(Number(damageRatio(s.dmg!, s.atkDelay!).toFixed(3)), 0.947)
  assert.deepEqual(['HP', 'STR', 'AGI', 'DEX', 'SV VOID', 'ACCURACY'].map((k) => statOf(s, k)), ['+75', '+10', '+10', '+10', '+5', '+12.9%'])
  assert.equal(s.weight, '1.1')
})

test('FANGOL (+0): THE PAGE MATCHES THE WINDOW BUT FOR DMG BON 25, WHICH IT LACKS', () => {
  // Base Dmg 29, Delay 35, Ratio 0.829, STR 3, STA 10, DEX 10, SV Poison 5, Weight 8.0, GIANT.
  const fangol = parseStatsBlock("MAGIC ITEM LORE ITEM NO DROP\n\nSlot: PRIMARY\n\nSkill: 2H Slashing Atk Delay: 35\n\nDMG: 29 \n\nSTR: +3 DEX: +10 STA: +10\n\nSV POISON: +5\n\nEffect: [[Fangol's Breath]] (Combat, Casting Time: Instant) at Level 50\n\nWT: 8.0 Size: GIANT\n\nClass: WAR\n\nRace: ALL")
  const s = (scaleStatBlock(fangol, at(0)))
  assert.deepEqual([s.dmg, s.atkDelay, Number(damageRatio(s.dmg!, s.atkDelay!).toFixed(3))], [29, 35, 0.829])
  assert.deepEqual(['STR', 'STA', 'DEX', 'SV POISON'].map((k) => statOf(s, k)), ['+3', '+10', '+10', '+5'])
  assert.equal(s.weight, '8.0')
  assert.equal(s.dmgBonus, undefined)
})

// ---- the owner's fourth windows, 2026-12-08: the first +11, and a penalty item between tiers ----------------

test('FUNGUS COVERED SCALE TUNIC +2 (NO TIER BAR SHOWN): ONLY 3/4 FITS, AND THE PENALTIES SHRINK BY THE TIER', () => {
  // AC 26, STR 4, INT 4, AGI -8, DEX -8, SV Void 2, HP Regen 32, Weight 1.5. HP Regen is not on the page (its
  // base would be 30, +1 a tier), nor BST in the class list: wiki gaps.
  const tunic = parseStatsBlock('LORE ITEM\n\nSlot: CHEST\n\nAC: 21\n\nSTR: +2 DEX: -10 INT: +2 AGI: -10\n\nEffect: [[Fungal Regrowth]] (Worn) \n\nWT: 2.0 Size: SMALL\n\nClass: WAR CLR PAL RNG SHD DRU MNK BRD ROG SHM\n\nRace: ALL')
  const fits = [0, 1, 2, 3].filter((x) => {
    const s = (scaleStatBlock(tunic, at(2, x)))
    return s.ac === 26 && s.weight === '1.5'
  })
  assert.deepEqual(fits, [3], 'AC 26 needs 2/4 or more, Weight 1.5 needs 3/4')
  const s = (scaleStatBlock(tunic, at(2, 3)))
  assert.deepEqual(['STR', 'INT', 'AGI', 'DEX', 'SV VOID'].map((k) => statOf(s, k)), ['+4', '+4', '-8', '-8', '+2'])
})

// Both +11 windows of 2026-12-08 were AMPLIFIED with themselves. The app reads the un-amplified +11 (level 11 on
// the +10 rules, the owner's Windstriker +11 with its Amplification slot empty, 2026-12-10:
// itemUpgradePlus11Windstriker.test.mts); each window below is that plus floor(20% of the +0 value) on DMG, HP,
// Backstab and each attribute (the attribute part yellow) and +2 Void, the one amplification reading every window
// fits. Built since 2026-12-12 (itemUpgrade.ts "THE AMPLIFIED +11"; itemUpgradeAmplified.test.mts pins these windows
// through scaleStatBlock with the state amplified).
const amp = (base: number): number => Math.floor(base / 5)

test('THORNSTINGER +11, AMPLIFIED WITH ITSELF: THE UN-AMPLIFIED +11 PLUS 20% OF EACH +0 VALUE IS THE WINDOW, BACKSTAB TOO', () => {
  // The window (no tier bar, someone else's item, 2026-12-08): HP 115, Accuracy +27.5%, Base Dmg 27, Backstab 20,
  // Delay 19, Ratio 1.421, STR/AGI/DEX 16 (each with a yellow +1), SV Void 13, Weight 0.1. Its Amplification
  // Exaltation is Thornstinger itself. Base (page, rogue Backstab default): DMG 12, Backstab 12, HP 50, STR/AGI/DEX 5.
  // "Level 13" fit DMG and HP and missed Backstab (19); level 11 plus the amplification fits every number.
  const thorn = wikiDefaultBackstab(
    parseStatsBlock("MAGIC ITEM LORE ITEM NO DROP\n\nSlot: PRIMARY SECONDARY\n\nSkill: Piercing Atk Delay: 19\n\nDMG: 12 \n\nSTR: +5 DEX: +5 AGI: +5 HP: +50\n\nEffect: [[Rampage]] (Combat, Casting Time: Instant) at Level 45\n\nWT: 2.0 Size: SMALL\n\nClass: ROG\n\nRace: ALL")
  )
  const s = scaleStatBlock(thorn, at(11))
  assert.equal(s.dmg, 25, '12 + floor(13.2)')
  assert.deepEqual(['HP', 'STR', 'AGI', 'DEX', 'SV VOID', 'ACCURACY'].map((k) => statOf(s, k)), ['+105', '+16', '+16', '+16', '+11', '+27.5%'])
  assert.equal(s.weight, '0.1')
  assert.equal(s.backstab, 18, 'held at +10; level 11 reads 18 as well')
  // The window, by the amplification reading:
  assert.deepEqual([s.dmg! + amp(12), s.backstab! + amp(12), 105 + amp(50), 11 + 2], [27, 20, 115, 13])
  assert.equal(Number(damageRatio(s.dmg! + amp(12), s.atkDelay!)!.toFixed(3)), 1.421)
  assert.equal(amp(5), 1, 'the yellow +1 on STR/AGI/DEX')
})

test("BO STAFF OF TRORSMANG +0, +1 AND +11 (THE OWNER'S SCREENSHOT, 2026-12-08): +1 IS THE MODEL, +11 IS LEVEL 11 PLUS ITS AMPLIFICATION", () => {
  // Three windows of the same item, one screenshot. +0: Base Dmg 42, Delay 35, Dmg Bon 28, Ratio 1.2, STR 10,
  // STA 10, Weight 5.0. +1: Base Dmg 46, Ratio 1.314, Accuracy +2.5%, STR 11, STA 11, SV Void 1, Weight 4.6.
  // +11 (Augmented: Amplification Exaltation Bo Staff of Trorsmang (Exaltation)): Base Dmg 96, Dmg Bon 49,
  // Ratio 2.743, Accuracy +27.5%, STR 21 +2, STA 21 +2 (the yellow +2 is the amplification's), SV Void 13,
  // Weight 0.1. Dmg Bon is not a tier stat (the windows may be different characters); the page lacks it (wiki gap).
  const staff = parseStatsBlock('MAGIC ITEM LORE ITEM NO DROP\n\nSlot: PRIMARY\n\nSkill: 2H Blunt Atk Delay: 35\n\nDMG: 42 \n\nSTR: +10 STA: +10\n\nWT: 5.0 Size: MEDIUM\n\nClass: MNK\n\nRace: ALL')
  const read = (t: number): unknown[] => {
    const s = scaleStatBlock(staff, at(t))
    return [s.dmg, s.atkDelay, Number(damageRatio(s.dmg!, s.atkDelay!).toFixed(3)), ...['ACCURACY', 'STR', 'STA', 'SV VOID'].map((k) => statOf(s, k)), s.weight]
  }
  assert.deepEqual(read(0), [42, 35, 1.2, undefined, '+10', '+10', undefined, '5.0'])
  assert.deepEqual(read(1), [46, 35, 1.314, '+2.5%', '+11', '+11', '+1', '4.6'])
  assert.deepEqual(read(10), [84, 35, 2.4, '+25%', '+20', '+20', '+10', '0.5'])
  assert.deepEqual(read(11), [88, 35, 2.514, '+27.5%', '+21', '+21', '+11', '0.1'], 'un-amplified: level 11')
  // The window, by the amplification reading: DMG 88 + 8 = 96 (ratio 2.743), the yellow +2, Void 13.
  assert.deepEqual([88 + amp(42), Number(damageRatio(88 + amp(42), 35)!.toFixed(3)), amp(10), 11 + 2], [96, 2.743, 2, 13])
  assert.equal(scaleStatBlock(staff, at(11)).dmgBonus, undefined, 'Dmg Bon is not scaled or invented')
})

// ---- every item window in the owner's screenshots of 2026-12-08, read again for the +11 rules ---------------
// 21 windows in 16 screenshots. Two are +11 (Thornstinger and Bo Staff of Trorsmang, both pinned above); every
// other one is +10 or lower. None has a +11 Backstab beside a second backstab weapon, a base Weight over 5.0 at
// +11, a page-stated SV Void at +11, a regen at +11 or any Haste; those run their rule at level 11 like the rest
// (itemUpgrade.ts "ALL OF +11", 2026-12-12). No window contradicts a rule. The windows below were not pinned yet.

test("WU'S FIST OF MASTERY +10 AT 0/1024 (OWNER SCREENSHOT 2026-12-08): DMG 16 -> 32, WEIGHT 0.5 -> 0.1, ACCURACY 25%", () => {
  // The window (Augmented, Modified): Base Dmg 32, Delay 22, Dmg Bon 11, Ratio 1.455, Accuracy +25%, Weight 0.1, TINY.
  // The page (items.json, verbatim) has DMG 16 and WT 0.5, and no Dmg Bon (a page gap, not upgrade math).
  const fist = parseStatsBlock('No Trade, Placeable\n\nSlot: PRIMARY SECONDARY\n\nSkill: Hand to Hand Atk Delay: 22\n\nDMG: 16 \n\nWT: 0.5 Size: TINY\n\nClass: MNK\n\nRace: ALL')
  const s = scaleStatBlock(fist, at(10))
  assert.deepEqual([s.dmg, s.atkDelay, Number(damageRatio(s.dmg!, s.atkDelay!).toFixed(3)), statOf(s, 'ACCURACY'), s.weight], [32, 22, 1.455, '+25%', '0.1'])
  assert.equal(s.dmgBonus, undefined)
})

test('+0 WINDOWS (OWNER SCREENSHOT 2026-12-08): BLADES OF STRATEGY AND TACTICS, IMBUED FIGHTERS STAFF AND CELESTIAL FISTS MATCH THEIR PAGES', () => {
  // Pages verbatim from items.json. What the windows show beyond the page is not upgrade math: Dmg Bon (12, 12, 28;
  // the pages lack it), Blade of Tactics' Attack 30 (its worn Rage of Tallon), and Celestial Fists' Base Dmg 22 /
  // Delay 26 (the monk's hand to hand, not the item's).
  const strategy = parseStatsBlock('MAGIC ITEM LORE ITEM NO DROP \n\nSlot: PRIMARY SECONDARY\n\nSkill: 1H Slashing Atk Delay: 24\n\nDMG: 14 \n\nSTR: +10 STA: +15 HP: +50\n\nSV FIRE: +5 SV DISEASE: +5 SV COLD: +5 SV MAGIC: +5 SV POISON: +5\n\nEffect: [[Rage of Vallon]] (Combat, Casting Time: Instant) at Level 50\n\nWT: 2.5 Size: SMALL\n\nClass: WAR\n\nRace: ALL')
  const tactics = parseStatsBlock('MAGIC ITEM LORE ITEM NO DROP \n\nSlot: PRIMARY SECONDARY\n\nSkill: 1H Slashing Atk Delay: 24\n\nDMG: 14 \n\nSTR: +10 DEX: +15 HP: +50\n\nSV FIRE: +5 SV DISEASE: +5 SV COLD: +5 SV MAGIC: +5 SV POISON: +5\n\nEffect: [[Rage of Tallon]] (Worn)\n\nWT: 2.5 Size: SMALL\n\nClass: WAR\n\nRace: ALL')
  const staff = parseStatsBlock('MAGIC ITEM LORE ITEM \n\nSlot: PRIMARY\n\nSkill: 2H Blunt Atk Delay: 40\n\nDMG: 38 \n\nWT: 4.0 Size: LARGE\n\nClass: MNK\n\nRace: ALL')
  const fists = parseStatsBlock("MAGIC ITEM LORE ITEM NO DROP \n\nSlot: HANDS\n\nAC: 15\n\nSTR: +20 DEX: +10 STA: +10 AGI: +10 HP: +100\n\nSV FIRE: +10 SV DISEASE: +10 SV COLD: +10 SV MAGIC: +10 SV POISON: +10\n\nRequired level of 46.\n\nWT: 0.1 Size: SMALL\n\nClass: MNK\n\nRace: ALL")
  const five = ['SV MAGIC', 'SV FIRE', 'SV COLD', 'SV DISEASE', 'SV POISON']
  for (const [b, second] of [[strategy, 'STA'], [tactics, 'DEX']] as const) {
    const s = scaleStatBlock(b, at(0))
    assert.deepEqual([s.dmg, s.atkDelay, Number(damageRatio(s.dmg!, s.atkDelay!).toFixed(3)), s.weight], [14, 24, 0.583, '2.5'])
    assert.deepEqual(['HP', 'STR', second, ...five].map((k) => statOf(s, k)), ['+50', '+10', '+15', '+5', '+5', '+5', '+5', '+5'])
  }
  const st = scaleStatBlock(staff, at(0))
  assert.deepEqual([st.dmg, st.atkDelay, damageRatio(st.dmg!, st.atkDelay!), st.weight], [38, 40, 0.95, '4.0'])
  const f = scaleStatBlock(fists, at(0))
  assert.deepEqual([f.ac, f.weight, ...['HP', 'STR', 'STA', 'AGI', 'DEX', ...five].map((k) => statOf(f, k))], [15, '0.1', '+100', '+20', '+10', '+10', '+10', '+10', '+10', '+10', '+10', '+10'])
})

test('GREEN JADE BROADSWORD +0 (OWNER SCREENSHOT 2026-12-08): THE WINDOW READS BASE DMG 12 WHERE THE PAGE STATES 11 (A WIKI GAP)', () => {
  // The window (Tier 0 0/1): Base Dmg 12, Delay 25, Dmg Bon 13, Ratio 0.48 (0.52), STR 8, STA 8, SV Disease 10,
  // SV Poison 10, Weight 1.2, Bane Dmg Shissar 1. The page's DMG 11 is a page fact, left to the wiki; the rest matches.
  const jade = parseStatsBlock('MAGIC ITEM LORE ITEM \n\nSlot: PRIMARY SECONDARY\n\nSkill: 1H Slashing Atk Delay: 25\n\nDMG: 11 \n\nSTR: +8 STA: +8\n\nSV DISEASE: +10 SV POISON: +10\n\nWT: 1.2 Size: MEDIUM\n\nClass: WAR PAL RNG\n\nRace: ALL')
  const s = scaleStatBlock(jade, at(0))
  assert.deepEqual([s.dmg, s.atkDelay, s.weight], [11, 25, '1.2'])
  assert.deepEqual(['STR', 'STA', 'SV DISEASE', 'SV POISON'].map((k) => statOf(s, k)), ['+8', '+8', '+10', '+10'])
})
