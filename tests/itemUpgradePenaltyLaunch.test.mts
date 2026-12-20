// PENALTIES BY LAUNCH CLASS (src/shared/itemUpgrade.ts PENALTIES, src/main/itemLaunchClass.ts): an older item's
// penalties shrink toward 0 with the tier, an item NEW SINCE THE KUNARK LAUNCH grows them the way its bonuses grow.
// Owner, 2026-12-10: "the old stuff did shrink to 0, the new kunark stuff appears to do the opposite, but there is
// no way from the item to tell this". New = stating a penalty under no name the last pre-launch items.json
// (522e695ed) had one under. Every number below is a game window's; the page blocks are the wiki's +0 pages.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseStatsBlock, type ItemStatBlock } from '../src/shared/itemStats'
import { scalePrimary, scaleStatBlock, synthesizesVoidSave, withPenaltyRule, type ItemUpgradeState } from '../src/shared/itemUpgrade'
import { scaleGearRow, scaleGearStats } from '../src/shared/planner/gearScale'
import { delevel } from '../src/shared/itemDelevel'
import type { GearRow } from '../src/shared/planner/gear'
import { penaltiesGrowFor } from '../src/main/itemLaunchClass'
import baseline from '../src/main/data/penalty-items-before-kunark.json'

const at = (full: number, fraction = 0): ItemUpgradeState => ({ full, fraction })
const statOf = (b: ItemStatBlock, key: string): string | undefined =>
  [...b.stats, ...b.saves].find((s) => s.key.toUpperCase() === key)?.value

// Bracer of the Witless, its wiki page (page 73774, created for the launch; the 2026-12-10 delta).
const WITLESS = 'Bracer of the Witless'
const WITLESS_PAGE = parseStatsBlock(
  'Slot: WRIST\n\nAC: 11\n\nHP: +85 Mana: -45\n\nSTR: +12 STA: +12 DEX: +12\n\nINT: -15 WIS: -15 CHA: -15\n\n' +
    'SV Fire: -10 SV Cold: +10\n\nSize: MEDIUM WT: 3.5\n\nClass: ALL\n\nRace: ALL'
)
const WITLESS_KEYS = ['HP', 'MANA', 'STR', 'STA', 'DEX', 'INT', 'WIS', 'CHA', 'SV FIRE', 'SV COLD', 'SV VOID']

// Stonemelder's Band (Classic, The Hole), the committed page's statsBlock.
const BAND = "Stonemelder's Band"
const BAND_PAGE = parseStatsBlock('MAGIC ITEM LORE ITEM\n\nSlot: EAR\n\nAC: 18\n\nDEX: -35 AGI: -35\n\nWT: 0.1 Size: TINY\n\nClass: ALL\n\nRace: ALL')

/** A block at `state` with the penalty rule the item's launch class gives it. */
const scaledAs = (name: string, page: ItemStatBlock, state: ItemUpgradeState): ItemStatBlock =>
  scaleStatBlock(withPenaltyRule(page, penaltiesGrowFor(name, name, page)), state)

test('THE BASELINE: THE PRE-LAUNCH ITEMS STATING A PENALTY, PINNED TO 522e695ed', () => {
  assert.equal(baseline.baseline.slice(0, 9), '522e695ed')
  assert.equal(baseline.count, baseline.keys.length)
  for (const old of [BAND, 'Fungus Covered Scale Tunic', 'Rod of Annihilation', 'Axe of Lost Souls', 'Fist of Zek']) {
    assert.ok(baseline.keys.includes(old.toLowerCase()), old)
  }
  assert.ok(!baseline.keys.includes(WITLESS.toLowerCase()))
})

test("BRACER OF THE WITLESS +1 AT 1/2 (THE OWNER'S MERGE PREVIEW, 2026-12-10): NEW SINCE THE LAUNCH, ITS PENALTIES GROW", () => {
  // The window: AC 12, HP 98, Mana -52, STR/STA/DEX 13, INT/WIS/CHA -17, SV Fire -11, SV Cold 11, SV Void 1, Weight 3.1.
  assert.equal(penaltiesGrowFor(`${WITLESS} +1`, WITLESS, WITLESS_PAGE), true)
  const s = scaledAs(WITLESS, WITLESS_PAGE, at(1, 1))
  assert.equal(s.ac, 12)
  assert.deepEqual(WITLESS_KEYS.map((k) => statOf(s, k)), ['+98', '-52', '+13', '+13', '+13', '-17', '-17', '-17', '-11', '+11', '+1'])
  assert.equal(s.weight, '3.1')
  // The shrink rule an older item takes would read Mana -38, INT/WIS/CHA -13 and SV Fire -9 here.
  const shrunk = scaleStatBlock(WITLESS_PAGE, at(1, 1))
  assert.deepEqual(['MANA', 'INT', 'SV FIRE'].map((k) => statOf(shrunk, k)), ['-38', '-13', '-9'])
})

test('A GROWING PENALTY IS THE BONUS RULE ON ITS SIZE, SIGN PUT BACK: IT ROUNDS TOWARD ZERO', () => {
  // 45 + 45 x log2(3) / 10 = 52.13 and 15 + 2.38 = 17.38: toward zero -52 and -17, away from zero -53 and -18.
  assert.equal(scalePrimary(-45, at(1, 1), true), -52)
  assert.equal(scalePrimary(-15, at(1, 1), true), -17)
  assert.equal(scalePrimary(-10, at(1, 1), true), -11, 'ten or less: the tier, as a bonus of ten takes it')
  for (const base of [-60, -45, -15, -11, -10, -5, -1]) {
    for (const st of [at(0), at(1, 1), at(2, 3), at(5, 13), at(10), at(11)]) assert.equal(scalePrimary(base, st, true), -scalePrimary(-base, st))
  }
  assert.equal(scalePrimary(12, at(1, 1), true), scalePrimary(12, at(1, 1)), 'a bonus does not read the flag')
  assert.equal(scalePrimary(0, at(5), true), 0)
})

test("BRACER OF THE WITLESS +1 -> +2 (THE OWNER'S WINDOWS, 2026-12-14): STILL GROWING AT +2", () => {
  // The windows: AC 12 -> 13, HP 98 -> 102, Mana -52 -> -54, STR/STA/DEX 13 -> 14, INT/WIS/CHA -17 -> -18,
  // SV Fire -11 -> -12, SV Cold 11 -> 12, SV Void 1 -> 2, Weight 3.1 -> 2.9.
  const s = scaledAs(WITLESS, WITLESS_PAGE, at(2))
  assert.equal(s.ac, 13)
  assert.deepEqual(WITLESS_KEYS.map((k) => statOf(s, k)), ['+102', '-54', '+14', '+14', '+14', '-18', '-18', '-18', '-12', '+12', '+2'])
  assert.equal(s.weight, '2.9')
})

test("STONEMELDER'S BAND +6 AT 8/64 (THE OWNER'S WINDOW, 2026-12-10): AN OLD ITEM'S PENALTIES SHRINK, FLOORED", () => {
  // The window: AC 29, AGI -14, DEX -14. -35 + floor(35 x log2(72) / 10) = -35 + floor(21.6); the line floored says 21 too.
  assert.equal(penaltiesGrowFor(`${BAND} +6`, BAND, BAND_PAGE), false)
  assert.equal(withPenaltyRule(BAND_PAGE, false), BAND_PAGE, 'an old item keeps its block as it is')
  const s = scaledAs(BAND, BAND_PAGE, at(6, 8))
  assert.equal(s.ac, 29)
  assert.deepEqual(['DEX', 'AGI'].map((k) => statOf(s, k)), ['-14', '-14'])
  // And the owner's first reading of it (2026-09-28): both read 0 at +10, so the window draws no line for either
  // (a penalty shrunk to 0 has none: the Tainted Shield's +5 below).
  assert.deepEqual(['DEX', 'AGI'].map((k) => statOf(scaledAs(BAND, BAND_PAGE, at(10)), k)), [undefined, undefined])
})

// Tainted Shield of Blessed Faith, its wiki page (page 74217, written after the launch for a classic Kunark item).
const SHIELD = 'Tainted Shield of Blessed Faith'
const SHIELD_PAGE = parseStatsBlock(
  'Lore Equipped, No Trade, Quest, Placeable\n\nSlot: SECONDARY Type: Shield\n\nAC: 10\n\nSTR: +5 CHA: -5 HP: -10 MANA: -10\n\n' +
    'SV Disease: +10\n\nSize: MEDIUM WT: 6.0\n\nClass: WAR CLR PAL SHD BRD ROG SHM BST\n\nRace: ALL'
)
/** Every stat line of a block, in order: AC, the attributes, the saves, the weight. */
const lines = (b: ItemStatBlock): string[] => [`AC ${String(b.ac)}`, ...[...b.stats, ...b.saves].map((x) => `${x.key.toUpperCase()} ${x.value}`), `WT ${String(b.weight)}`]

test("TAINTED SHIELD OF BLESSED FAITH +4 AND +5 (THE OWNER'S WINDOWS, 2026-12-17): A PAGE NEW SINCE THE LAUNCH WHOSE PENALTIES SHRINK", () => {
  // The baseline calls it new (no pre-launch page), so it grew until `MEASURED_SHRINK` named it.
  assert.ok(!baseline.keys.includes(SHIELD.toLowerCase()))
  assert.equal(penaltiesGrowFor(`${SHIELD} +4`, SHIELD, SHIELD_PAGE), false)
  // +4 (the tier bar not read; Weight 3.7 says 4 or 5 of 16): AC 14, HP -6, Mana -6, Strength 9, Charisma -1,
  // SV Disease 14, SV Void 4, Weight 3.7.
  assert.deepEqual(lines(scaledAs(SHIELD, SHIELD_PAGE, at(4, 4))), ['AC 14', 'STR +9', 'CHA -1', 'HP -6', 'MANA -6', 'SV DISEASE +14', 'SV VOID +4', 'WT 3.7'])
  // +5 at 5/32: AC 15, HP -5, Mana -5, Strength 10, no Charisma line, SV Disease 15, SV Void 5, Weight 3.2.
  assert.deepEqual(lines(scaledAs(SHIELD, SHIELD_PAGE, at(5, 5))), ['AC 15', 'STR +10', 'HP -5', 'MANA -5', 'SV DISEASE +15', 'SV VOID +5', 'WT 3.2'])
  // The growing rule it had read HP/Mana -14 and -15, Charisma -9 and -10.
  const grown = scaleStatBlock(withPenaltyRule(SHIELD_PAGE, true), at(5, 5))
  assert.deepEqual(['HP', 'MANA', 'CHA'].map((k) => statOf(grown, k)), ['-15', '-15', '-10'])
})

test('FUNGUS COVERED SCALE TUNIC: A KUNARK BANNER AND A PRE-LAUNCH PAGE, SO IT SHRINKS', () => {
  // The tunic's window (+2 at 3/4, 2026-12-08, after the Kunark patch) read DEX/AGI -10 -> -8 (itemUpgradeKunarkWindows.test.mts).
  const tunic = parseStatsBlock('LORE ITEM\n\nSlot: CHEST\n\nAC: 21\n\nSTR: +2 DEX: -10 INT: +2 AGI: -10\n\nWT: 2.0 Size: SMALL')
  assert.equal(penaltiesGrowFor('Fungus Covered Scale Tunic +2', 'Fungus Covered Scale Tunic', tunic), false)
  assert.deepEqual(['AGI', 'DEX'].map((k) => statOf(scaledAs('Fungus Covered Scale Tunic', tunic, at(2, 3)), k)), ['-8', '-8'])
})

test("ROD OF ANNIHILATION +4 AND +10 (THE OWNER'S WINDOWS, 2026-12-14): A PRE-LAUNCH PAGE WHOSE PENALTIES GROW", () => {
  // Its page is in the baseline (the wiki had it in August), yet the windows grow both penalties with the bonus rule:
  // Mana -700 -> -1000, INT -280 -> -400, DMG 84 -> 120, SV Magic 14 -> 20, Weight 3.2 -> 0.5.
  const rod = parseStatsBlock(
    'LORE EQUIPPED ATTUNABLE PLACEABLE\n\nSlot: PRIMARY\n\nSkill: 1H Blunt Atk Delay: 40\n\nDMG: 60 \n\nINT: -200 MANA: -500\n\nSV MAGIC: +10\n\nWT: 5.0 Size: MEDIUM'
  )
  assert.ok(baseline.keys.includes('rod of annihilation'))
  assert.equal(penaltiesGrowFor('Rod of Annihilation +4', 'Rod of Annihilation', rod), true)
  for (const [tier, mana, int, dmg, magic, wt] of [[4, '-700', '-280', 84, '+14', '3.2'], [10, '-1000', '-400', 120, '+20', '0.5']] as const) {
    const s = scaledAs('Rod of Annihilation', rod, at(tier))
    assert.deepEqual(['MANA', 'INT', 'SV MAGIC'].map((k) => statOf(s, k)), [mana, int, magic], `+${String(tier)}`)
    assert.equal(s.dmg, dmg)
    assert.equal(s.weight, wt)
    // Both windows, side by side in one screenshot: SV Magic only, no SV Void. Its INT and Mana are penalties, and a
    // penalty is no trigger, so SV Magic is its one and the synthetic line needs two.
    assert.equal(statOf(s, 'SV VOID'), undefined, `+${String(tier)} has no SV Void`)
  }
  assert.equal(synthesizesVoidSave(rod, at(4)), false)
})

test('A PENALTY IS NO SV VOID TRIGGER: ONLY BONUSES COUNT TOWARD THE TWO, IN THE WINDOW AND THE GEAR ROW', () => {
  const page = (body: string): ItemStatBlock => parseStatsBlock(`Slot: EAR\n\n${body}\n\nWT: 0.1 Size: TINY`)
  // One bonus and two penalties: no line (Stonemelder's Band's AC 18 with DEX/AGI -35 is this shape).
  assert.equal(synthesizesVoidSave(page('AC: 18\n\nDEX: -35 AGI: -35'), at(6)), false)
  assert.equal(synthesizesVoidSave(page('STR: +5\n\nSV POISON: -30'), at(3)), false)
  // Two bonuses beside a penalty: the line comes, at the tier (the Hoop: AC -15 is no trigger, STA and HP are).
  const hoop = page('AC: -15\n\nSTA: +8 HP: +75\n\nSV MAGIC: +5')
  assert.equal(synthesizesVoidSave(hoop, at(1)), true)
  assert.equal(statOf(scaleStatBlock(hoop, at(1)), 'SV VOID'), '+1')
  // A stated 0 is no bonus either.
  assert.equal(synthesizesVoidSave(page('STR: +0 DEX: +0\n\nHP: +20'), at(2)), false)
})

test("THE ROD'S +4 WINDOW, WITH NO SV VOID LINE, DE-LEVELS TO ITS PAGE", () => {
  const window = 'Slot: PRIMARY<br>\nDMG: 84<br>\nINT: -280 MANA: -700<br>\nSV MAGIC: +14<br>\nWT: 3.2<br>'
  const back = delevel(window, 4, 0, true)
  assert.match(back.block ?? '', /INT: -200 MANA: -500<br>/)
  assert.match(back.block ?? '', /SV MAGIC: \+10<br>/)
  assert.ok(!back.notes.some((n) => /void/i.test(n)), back.notes.join(' | '))
})

test("AN AMPLIFIED +11 WINDOW WHOSE ONLY TRIGGERS ARE PENALTIES: THE SV VOID 2 IS THE AMPLIFICATION'S, TAKEN OFF", () => {
  // Forward: no synthetic line (one bonus, SV Magic), so the amplified +11 shows only the amplification's 2.
  const page = parseStatsBlock('Slot: PRIMARY\n\nINT: -200 MANA: -500\n\nSV MAGIC: +10\n\nWT: 5.0 Size: MEDIUM')
  const up = scaleStatBlock(withPenaltyRule(page, true), { full: 11, fraction: 0, amplified: true })
  assert.equal(statOf(up, 'SV VOID'), '+2')
  // Back: the de-level reads the 2 as the amplification (it once counted the penalties as triggers and kept the 2
  // as a stated SV Void of the page).
  const window = `Slot: PRIMARY<br>\n${up.stats.map((s) => `${s.key}: ${s.value}`).join('  ')}<br>\n${up.saves.map((s) => `${s.key}: ${s.value}`).join('  ')}<br>`
  const back = delevel(window, 11, undefined, true)
  assert.ok(!(back.block ?? '').includes('VOID'), back.block)
  assert.match(back.block ?? '', /INT: -200 {2}MANA: -500<br>/)
})

test("HAMMERED GOLDEN HOOP +0 -> +1 (THE OWNER'S WINDOW, 2026-12-14): A PENALTY PAST TEN SHRINKS BY THE FLOOR", () => {
  // The window: AC -15 -> -14, HP 75 -> 82, STA 8 -> 9, SV Magic 5 -> 6, SV Void 0 -> 1. The slider's round said -13.
  const hoop = parseStatsBlock('Lore Equipped, Attunable\n\nSlot: EAR\n\nAC: -15\n\nSTA: +8 HP: +75\n\nSV MAGIC: +5\n\nWT: 0.1 Size: TINY')
  assert.ok(baseline.keys.includes('hammered golden hoop'))
  assert.equal(penaltiesGrowFor('Hammered Golden Hoop', 'Hammered Golden Hoop', hoop), false)
  const s = scaledAs('Hammered Golden Hoop', hoop, at(1))
  assert.equal(s.ac, -14)
  assert.deepEqual(['HP', 'STA', 'SV MAGIC', 'SV VOID'].map((k) => statOf(s, k)), ['+82', '+9', '+6', '+1'])
})

test('POISON WIND CENSER +3 AT 0/8 (THE OWNER\'S WINDOW, 2026-12-12): A KUNARK ITEM NEW TO EQL AT THE LAUNCH STILL SHRINKS', () => {
  // Kunark banner, Old Sebilis; first looted in the owner's log 2026-12-10 off a sebilite protector. Its page predates
  // the launch, so it is a baseline name. SV Poison -30 read -21 (MEASURED.md); a growing rule would say -39. So the
  // era banner alone cannot say "grows" (a tester's "negative stats on Kunark items grow"; 2026-12-12 re-check).
  const censer = parseStatsBlock('MAGIC ITEM LORE ITEM\n\nSlot: PRIMARY\n\nDMG: 20\n\nSTR: +5\n\nSV POISON: -30\n\nWT: 5.0 Size: MEDIUM')
  assert.equal(penaltiesGrowFor('Poison Wind Censer +3', 'Poison Wind Censer', censer), false)
  assert.equal(statOf(scaledAs('Poison Wind Censer', censer, at(3)), 'SV POISON'), '-21')
  assert.equal(statOf(scaleStatBlock(withPenaltyRule(censer, true), at(3)), 'SV POISON'), '-39', 'what growing would have shown')
})

test('AN UNKNOWN ITEM (NO PAGE) SHRINKS; A NEW ITEM STATING NO PENALTY IS NOT FLAGGED; A FLAG NOBODY GAVE IS TAKEN OFF', () => {
  assert.equal(penaltiesGrowFor(WITLESS, undefined, WITLESS_PAGE), false, 'no page: unknown')
  assert.equal(penaltiesGrowFor(WITLESS, WITLESS, undefined), false, 'no block: nothing to scale')
  // Pawbusting Gloves came with a post-launch delta and states no penalty: the class only speaks to penalties.
  assert.equal(penaltiesGrowFor('Pawbusting Gloves', 'Pawbusting Gloves', parseStatsBlock('Slot: HANDS\n\nAC: 9\n\nSTR: +8')), false)
  const flagged: ItemStatBlock = { ...BAND_PAGE, penaltiesGrow: true }
  assert.equal(withPenaltyRule(flagged, false).penaltiesGrow, undefined)
  assert.equal(withPenaltyRule(flagged, true), flagged)
})

test('A GEAR ROW CARRIES THE RULE: THE GEAR TABLE, BIS AND VOID MOTES READ A NEW ROW AS THE ITEM WINDOW DOES', () => {
  const stats = { AC: 11, HP: 85, MP: -45, STR: 12, INT: -15, SV_FIRE: -10, SV_COLD: 10 }
  const row = { penaltiesGrow: true, voidSynth: true, stats } as unknown as GearRow
  assert.deepEqual(scaleGearRow(row, at(1, 1)).stats, { AC: 12, HP: 98, MP: -52, STR: 13, INT: -17, SV_FIRE: -11, SV_COLD: 11, SV_VOID: 1 })
  assert.deepEqual(scaleGearStats(stats, at(1, 1), true, false), { AC: 12, HP: 98, MP: -38, STR: 13, INT: -13, SV_FIRE: -9, SV_COLD: 11, SV_VOID: 1 })
})

test('A NEW ITEM\'S +N WINDOW DE-LEVELS BY THE GROWING RULE: THE BRACER WINDOW GIVES ITS PAGE BACK', () => {
  const window = 'Slot: WRIST<br>\nAC: 12<br>\nHP: +98 Mana: -52<br>\nSTR: +13 STA: +13 DEX: +13<br>\nINT: -17 WIS: -17 CHA: -17<br>\nSV Fire: -11 SV Cold: +11<br>\nSV VOID: +1<br>\nSize: MEDIUM WT: 3.1<br>'
  const back = delevel(window, 1, 1, true)
  assert.equal(back.block, 'Slot: WRIST<br>\nAC: 11<br>\nHP: +85 Mana: -45<br>\nSTR: +12 STA: +12 DEX: +12<br>\nINT: -15 WIS: -15 CHA: -15<br>\nSV Fire: -10 SV Cold: +10<br>\nSize: MEDIUM WT: ?<br>')
  assert.deepEqual(back.inexact, ['WT: 3.1'], "only Weight's ceiling is left (3.5 and 3.6 both read 3.1)")
  // Taken back by the shrink rule, the same window reads penalties the page does not state.
  assert.match(delevel(window, 1, 1).block ?? '', /Mana: -61<br>/)
})
