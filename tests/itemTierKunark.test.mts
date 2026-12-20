// +11 ON ITEMS FROM RULERS OF KUNARK (kunark-readiness plan item 9, 2026-11-29). The item tier cap is
// +11 (`statCaps.ITEM_TIER_CAP`; no date flag since 2026-12-08). Merge exp (copies, motes, void motes)
// still stops at +10; +10 to +11 takes the weekly Kunark raid item (sources.md, Producer's Letter).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { itemMaxTierNow } from '../src/shared/eraScope'
import { delevel, statesAt } from '../src/shared/itemDelevel'
import {
  ITEM_MERGE_MAX_TIER,
  PLUS11_HOW_TO,
  PLUS11_HOW_TO_FULL,
  RAID_ITEM_TIER_TEXT,
  expToNextTier,
  nextTierNeedsRaidItem,
  parseStatsBlock,
  tierBonusPct,
  unlockedExaltationSlots
} from '../src/shared/itemStats'
import {
  effectiveLevel,
  isPlus11,
  itemUpgradeStateCount,
  normalizeUpgradeState,
  percentLabel,
  scaleBackstab,
  scaleFlat,
  scalePrimary,
  scaleRange,
  scaleStatBlock,
  scaleWeight,
  totalProgression,
  upgradeStateForTier,
  weaponAccuracy
} from '../src/shared/itemUpgrade'
import { scaleGearStats } from '../src/shared/planner/gearScale'
import type { GearRow } from '../src/shared/planner/gear'
import type { PlannerInventoryHost } from '../src/shared/planner/inventorySlots'
import { ITEM_TIER_CAP } from '../src/shared/planner/statCaps'
import { moteAdvice, moteUnranked } from '../src/shared/planner/voidMotes'

test('the item tier cap is +11', () => {
  assert.equal(ITEM_TIER_CAP, 11)
  assert.equal(itemMaxTierNow(), 11)
})

test('+11 is reachable; neither +10 nor +11 banks exp', () => {
  assert.deepEqual(normalizeUpgradeState({ full: 11, fraction: 5 }), { full: 11, fraction: 0 })
  assert.deepEqual(normalizeUpgradeState({ full: 10, fraction: 7 }), { full: 10, fraction: 0 }, 'motes do not bank toward +11')
  assert.deepEqual(normalizeUpgradeState({ full: 99, fraction: 0 }), { full: 11, fraction: 0 })
  assert.deepEqual(upgradeStateForTier(11), { full: 11, fraction: 0 })
  assert.equal(itemUpgradeStateCount(), 1025, 'one more state; stored {full, fraction} unchanged')
  assert.deepEqual(statesAt(11), [{ full: 11, fraction: 0 }])
})

test('+10 to +11 is the raid item, never priced as 2^10 motes', () => {
  assert.equal(ITEM_MERGE_MAX_TIER, 10)
  assert.equal(expToNextTier(9), 512)
  assert.equal(expToNextTier(10), null)
  assert.equal(nextTierNeedsRaidItem(10, 10), false, 'with a +10 cap, +10 is the top')
  assert.equal(nextTierNeedsRaidItem(10, 11), true)
  assert.equal(nextTierNeedsRaidItem(9, 11), false, '+9 to +10 is still merge exp')
  assert.equal(nextTierNeedsRaidItem(11, 11), false, '+11 is the cap')
  assert.equal(RAID_ITEM_TIER_TEXT, 'needs a Void Fragment of the Beyond (Kunark raids)', 'the owner holds one and crossed +11 with it (2026-12-08)')
  assert.equal(PLUS11_HOW_TO, '+10 → Void-Touched Potential → 512/1024 → Void Fragment of the Beyond → +11', 'the route as a flow (owner, 2026-12-12)')
  assert.match(PLUS11_HOW_TO_FULL, /512\/1024 at \+10 \(usually one Void-Touched Potential\).*Void Fragment of the Beyond.*at most 2 a week from Kunark raids/, 'the whole route on hover')
})

// Owner, 2026-11-29: "i have no idea what level 11 gear will be", so +11 stats were first held at +10. Five real +11
// windows since read "+11 is the +10 rules run at level 11" for every stat they show (itemUpgrade.ts "+11"; pinned in
// itemUpgradeKunarkWindows.test.mts, itemUpgradePlus11Windstriker.test.mts, itemUpgradeAmplified.test.mts), and on
// 2026-12-12 the owner: "so if known, fix it, and stop saying that +10 confusing right?" (yes). Every rule runs at level 11.
test('stats at +11: every rule runs at level 11; only the tier headline keeps +10\'s 100%', () => {
  assert.equal(tierBonusPct(10), 100)
  assert.equal(tierBonusPct(11), 100, "+11 shows +10's percent (a +11 window has no tier bar)")
  const s10 = { full: 10, fraction: 0 }
  const s11 = { full: 11, fraction: 0 }
  assert.deepEqual(normalizeUpgradeState(s11), s11, 'the state is still +11')
  assert.equal(isPlus11(s10), false)
  assert.equal(isPlus11(s11), true)
  assert.equal(effectiveLevel(s11), 11)
  assert.equal(totalProgression(s11), 2048)
  assert.equal(percentLabel(s11), '+100%', 'the headline, not the stats, stays at +10')
  // A primary over ten and DMG at level 11, a primary of ten or less +11, Accuracy 27.5%, Range +110 (the windows).
  assert.equal(scalePrimary(30, s11), 63)
  assert.equal(scalePrimary(5, s11), 16)
  assert.equal(scalePrimary(-35, s11), 0, 'a penalty is gone at +10 already')
  assert.equal(scalePrimary(-5, s11), 0, 'and never crosses zero')
  assert.equal(weaponAccuracy(s11), 27.5)
  assert.equal(scaleRange(150, s11), 260)
  // The once-held ones, one step on: a flat stat +11, Backstab at level 11, Weight's curve at 0.01 of the page.
  assert.equal(scaleFlat(3, s11), 14)
  assert.equal(scaleBackstab(12, s11), 18, "Thornstinger's un-amplified +11 Backstab (page 12 by the rogue default)")
  assert.equal(scaleWeight(4.0, s11), 0.1)
  assert.equal(scaleWeight(5.0, s11), 0.1)
  assert.equal(scaleWeight(8.0, s10), 0.8)
  assert.equal(scaleWeight(8.0, s11), 0.1)
  assert.equal(scaleWeight(10.0, s11), 0.1)
  assert.equal(scaleWeight(12.0, s11), 0.2)
  const block = parseStatsBlock('AC: 20 STR: +5 STA: +5<br>\nWT: 2.0')
  const w = scaleStatBlock(block, s11)
  assert.deepEqual([w.ac, w.weight, w.stats.map((x) => x.value), w.saves.map((x) => x.value)], [42, '0.1', ['+16', '+16'], ['+11']])
  const g = scaleGearStats({ AC: 30, STR: 5, HP_REGEN: 3 }, s11, true)
  assert.deepEqual(g, { AC: 63, STR: 16, HP_REGEN: 14, SV_VOID: 11 }, 'BiS and the gear table read the same +11')
  const back = delevel('AC: 63<br>', 11)
  assert.match(back.block ?? '', /AC: 30/, 'a +11 window is worked back with the +11 rules')
  assert.ok(!back.notes.some((n) => /\+10/.test(n)), 'and no note says a +11 stat is shown at +10')
})

// One real item each (items.json statsBlock, verbatim) for the stats once held at +10: +10 and +11 side by side.
const valueOf = (b: ReturnType<typeof parseStatsBlock>, key: string): string | undefined =>
  [...b.stats, ...b.saves].find((x) => x.key.toUpperCase() === key)?.value
test('THE ONCE-HELD STATS AT +11, ON REAL ITEMS: BACKSTAB, A REGEN, HASTE, A STATED SV VOID, A WEIGHT OVER 5.0', () => {
  const s10 = { full: 10, fraction: 0 }
  const s11 = { full: 11, fraction: 0 }
  // Torturer's Signature: Backstab 15, 22 at +10 (the owner's window, 2026-10-24); 15 + floor(165 / 20) at +11.
  const torturer = parseStatsBlock('Lore Equipped, No Trade\n\nSlot: PRIMARY SECONDARY\n\nSkill: 1H Piercing Atk Delay: 22\n\nDMG: 10 BACKSTAB: 15\n\nSTR: +10 STA: +5 DEX: +10\n\nSV FIRE: +5 SV COLD: +5\n\nSize: MEDIUM WT: 2.5\n\nClass: WAR RNG BRD ROG\n\nRace: ALL')
  assert.deepEqual([scaleStatBlock(torturer, s10).backstab, scaleStatBlock(torturer, s11).backstab], [22, 23])
  // Talisman of Kejaar Kerrath: the three regens 2, 12 at +10 (the owner's window, 2026-11-28), 13 at +11.
  const talisman = parseStatsBlock('Lore Equipped, No Trade\n\nSlot: NECK\n\nHP Regen: 2 Mana Regen: 2 End Regen: 2 \n\nWT: 0.1 Size: TINY\n\nClass: ALL\n\nRace: ALL')
  const regens = (s: typeof s10): unknown[] => ['HP REGEN', 'MANA REGEN', 'END REGEN'].map((k) => valueOf(scaleStatBlock(talisman, s), k))
  assert.deepEqual(regens(s10), ['12', '12', '12'])
  assert.deepEqual(regens(s11), ['13', '13', '13'])
  // Belt of the Destroyer: Haste +41%, +51% at +10, +52% at +11 (no cap stated anywhere).
  const belt = parseStatsBlock('MAGIC ITEM LORE ITEM NO DROP\n\nSlot: WAIST\n\nAC: 25\n\nSTR: +10 WIS: +15 INT: +15 HP: +75\n\nSV FIRE: +15\n\nHaste: +41% \n\nWT: 0.5 Size: TINY\n\nClass: ALL\n\nRace: ALL')
  assert.deepEqual([valueOf(scaleStatBlock(belt, s10), 'HASTE'), valueOf(scaleStatBlock(belt, s11), 'HASTE')], ['+51%', '+52%'])
  // Unbroken Golem Core: a stated SV Void 38, +1 a tier (Blood's Unity's windows): 48 at +10, 49 at +11.
  const core = parseStatsBlock('Lore Equipped, No Trade\n\nSlot: SECONDARY \n\nAC: 19\n\nSV MAGIC: +19 SV FIRE: +19 SV COLD: +19 SV DISEASE: +19 SV POISON: +19 SV VOID: +38\n\nSize: MEDIUM WT: 4.0\n\nClass: DRU SHM NEC WIZ MAG\n\nRace: ALL')
  assert.deepEqual([valueOf(scaleStatBlock(core, s10), 'SV VOID'), valueOf(scaleStatBlock(core, s11), 'SV VOID')], ['+48', '+49'])
  // A Weighted Axe: WT 35.0, 3.5 at +10 (1 - 0.9), 0.4 at +11 (0.35 ceiled; 1 - 0.99).
  const axe = parseStatsBlock('MAGIC ITEM \n\nSlot: PRIMARY\n\nSkill: 2H Slashing Atk Delay: 50\n\nDMG: 30 \n\nWT: 35.0 Size: LARGE\n\nClass: WAR SHD BER\n\nRace: ALL')
  assert.deepEqual([scaleStatBlock(axe, s10).weight, scaleStatBlock(axe, s11).weight], ['3.5', '0.4'])
})

test('the Kunark exaltation slot opens only at +11', () => {
  assert.equal(unlockedExaltationSlots(10).length, 5)
  const at11 = unlockedExaltationSlots(11)
  assert.equal(at11.length, 6)
  assert.equal(at11[5]?.unlocksAt, 11)
  assert.equal(at11[5]?.type, 'Amplification', 'the 12-08 notes: "creates an amplification exaltation that adds heroic stats"')
})

// ---- void motes: a +10 piece takes the Fragment ---------------------------------------------

function row(name: string): GearRow {
  const key = name.toLowerCase()
  return { key, name, searchKey: key, slots: ['CHEST'], classes: [], races: ['ALL'], flags: [], quest: false, playerCrafted: false, stats: { AC: 30 }, effects: [] }
}

test('void motes: a +10 piece is a row since the Fragment of the Beyond is one (owner, 2026-12-16), a +11 never', () => {
  const rows = [row('Nine'), row('Ten'), row('Eleven')]
  const hosts: PlannerInventoryHost[] = rows.map((r, i) => ({ slot: (['CHEST', 'LEGS', 'ARMS'] as const)[i], name: r.name, key: r.key, tier: 9 + i }))
  const byKey = new Map(rows.map((r) => [r.key, r]))
  const list = moteAdvice(hosts, byKey, { target: 'AC', classes: [] })
  assert.deepEqual(
    list.map((a) => [a.name, a.tier, a.copies]),
    [
      ['Nine', 9, 512],
      ['Ten', 10, 512]
    ],
    'half the +10 bar is the 512 points a +9 takes'
  )
  assert.deepEqual(moteUnranked(hosts, new Map([[rows[0].key, rows[0]]])).map((h) => h.name), ['Ten'], 'a +11 takes nothing more')
})
