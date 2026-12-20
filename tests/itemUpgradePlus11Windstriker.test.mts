// +11 READ OFF THE OWNER'S WINDSTRIKER (one screenshot, three windows, 2026-12-10): the un-amplified +11 is the +10
// rules at level 11, and the Amplification Exaltation is apart from it (the slot can be empty). itemUpgrade.ts "+11".
// The base block is the committed page's statsBlock, verbatim (items.json `windstriker`): DMG 45, Delay 60,
// Range 200, STR/AGI/DEX 5, HP 50, Weight 4.0.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { damageRatio, parseStatsBlock, unlockedExaltationSlots, type ItemStatBlock } from '../src/shared/itemStats'
import { scaleStatBlock, type ItemUpgradeState } from '../src/shared/itemUpgrade'
import { scaleGearStats } from '../src/shared/planner/gearScale'

const at = (full: number): ItemUpgradeState => ({ full, fraction: 0 })
const statOf = (b: ItemStatBlock, key: string): string | undefined => [...b.stats, ...b.saves].find((s) => s.key.toUpperCase() === key)?.value

const WINDSTRIKER = parseStatsBlock(
  "Lore Equipped, No Trade, Placeable\n\nSlot: RANGE\n\nSkill: Archery Atk Delay: 60\n\nDMG: 45\n\nRange: 200\n\nSTR: +5 AGI: +5 DEX: +5 HP: +50\n\nEffect: [[Whirlwind|<span class='itemeff'>Whirlwind</span>]] (Combat) at Level 50\n\nSize: MEDIUM WT: 4.0\n\nClass: RNG\n\nRace: ALL"
)

/** The window's numbers: HP, Accuracy, Base Dmg, Delay, Ratio (3 decimals), Range, STR, AGI, DEX, SV Void, Weight. */
function windowOf(t: number): unknown[] {
  const s = scaleStatBlock(WINDSTRIKER, at(t))
  return [
    statOf(s, 'HP'),
    statOf(s, 'ACCURACY'),
    s.dmg,
    s.atkDelay,
    Number(damageRatio(s.dmg!, s.atkDelay!)!.toFixed(3)),
    s.range,
    ...['STR', 'AGI', 'DEX', 'SV VOID'].map((k) => statOf(s, k)),
    s.weight
  ]
}

test('WINDSTRIKER +10: HP 100, ACCURACY 25%, BASE DMG 90, DELAY 60, RATIO 1.5, RANGE 300, 15/15/15, VOID 10, WEIGHT 0.4', () => {
  assert.deepEqual(windowOf(10), ['+100', '+25%', 90, 60, 1.5, '300', '+15', '+15', '+15', '+10', '0.4'])
  assert.equal(unlockedExaltationSlots(10).some((s) => s.type === 'Amplification'), false, 'no Amplification slot at +10')
})

test('WINDSTRIKER +11, AMPLIFICATION EMPTY: HP 105, ACCURACY 27.5%, BASE DMG 94, RATIO 1.567, RANGE 310, 16/16/16, VOID 11, WEIGHT 0.1', () => {
  // Every number is level 11 on the +10 rules: floor(50 + 55), 45 + floor(49.5), 2.5 x 11, 200 + 10 x 11, 5 + 11,
  // the synthetic Void at the tier, 4.0 x (1 - 0.99) = 0.04 ceiled to a tenth.
  assert.deepEqual(windowOf(11), ['+105', '+27.5%', 94, 60, 1.567, '310', '+16', '+16', '+16', '+11', '0.1'])
  assert.equal(unlockedExaltationSlots(11).at(-1)?.type, 'Amplification', 'the slot opens at +11')
})

test('WINDSTRIKER +11: THE GEAR TABLE AND BEST SCORES READ THE SAME UN-AMPLIFIED +11', () => {
  const g = scaleGearStats({ HP: 50, STR: 5, AGI: 5, DEX: 5, DMG: 45, DELAY: 60, RANGE: 200, WEIGHT: 4.0 }, at(11), true)
  assert.deepEqual(g, { STR: 16, AGI: 16, DEX: 16, HP: 105, SV_VOID: 11, DMG: 94, DELAY: 60, RANGE: 310, WEIGHT: 0.1 })
})

test('WINDSTRIKER +11 WITH ITS OWN EXALTATION IN AMPLIFICATION: +10 HP, +9 DMG, +2 VOID, +1 EACH APART; ACCURACY AND RANGE UNCHANGED', () => {
  // The window: HP 115, Accuracy +27.5%, Base Dmg 103, Ratio 1.717, Range 310, STR/AGI/DEX "16 +1", SV Void 13.
  // The reading every amplified window fits (Thornstinger and Bo Staff too, itemUpgradeKunarkWindows.test.mts):
  // floor(20% of the +0 value) on DMG, HP and each attribute (the attribute part shown apart), +2 Void, nothing on
  // Accuracy, Range or Weight. Built since 2026-12-12 (itemUpgradeAmplified.test.mts pins it through scaleStatBlock);
  // still open: host or donor base, floor or round, resists and regens.
  const amp = (base: number): number => Math.floor(base / 5)
  const s = scaleStatBlock(WINDSTRIKER, at(11))
  assert.deepEqual([105 + amp(50), s.dmg! + amp(45), 11 + 2, amp(5)], [115, 103, 13, 1])
  assert.equal(Number(damageRatio(s.dmg! + amp(45), s.atkDelay!)!.toFixed(3)), 1.717)
  assert.deepEqual([statOf(s, 'ACCURACY'), s.range, s.weight], ['+27.5%', '310', '0.1'], 'unchanged by the amplification')
  // Readings the windows refute. Level 13 on each key's rule: STR 18 (the window: 16 +1), Range 330, Accuracy 32.5%.
  assert.notEqual(5 + 13, 16 + 1)
  assert.notEqual(200 + 10 * 13, 310)
  // 10% of the +11 value: Void 11 -> 12 (the window: 13).
  assert.notEqual(11 + Math.floor(11 / 10), 13)
})
