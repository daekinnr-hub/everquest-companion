// itemUpgrade.ts — what an item's stat block reads at any ` +N` upgrade state.
//
// ============================================================================
// SOURCE (world-model law 1 — never invent arithmetic)
// ============================================================================
// Every rule below is PORTED from the eqlwiki ItemLevelSlider ResourceLoader module
// (eqlwiki.com, `load.php?modules=ext.itemLevelSlider`) — the script that drives the item
// level slider on every item page. It was extracted verbatim and checkpoint-verified by
// independent re-execution against two real items before this file existed; the extraction,
// the three corrections it forced on this repo's older research note, and the fixture
// numbers are recorded in JOS-281 (comments "THE ALGORITHM" and "VERIFICATION FIXTURES")
// and pinned in tests/itemUpgrade.test.mts.
//
// Nothing here is derived, averaged, or tidied up. Where the reference disagrees with
// clean decimal arithmetic — see THE FLOAT ARTIFACT — the REFERENCE WINS, because the
// number a player reads on the wiki page is the number this planner has to reproduce.
// "Fixing" the artifact would make the planner quietly disagree with its own source.
//
// The wiki page `MediaWiki:ItemLevelMultipliers` ({1:1.3, 2:1.6, …}) is DEAD DATA: no
// module loads it and it contradicts the real progression. It is not ported. Do not port it.
//
// ============================================================================
// THE STATE
// ============================================================================
// An upgrade state is the in-game item window's `Tier N   x / y` row:
//   full     = N, the tier, 0..10 (0..11 from Rulers of Kunark, 2026-12-08: `eraScope.itemMaxTierNow`)
//   fraction = x, merge exp banked toward the next tier, 0 .. 2^full - 1  (y IS 2^full,
//              which `itemStats.expToNextTier` already states — one home for that curve)
// so effectiveLevel = full + fraction / 2^full, the percent label is effectiveLevel * 10,
// and totalProgression = 2^full + fraction (the argument the WEIGHT curve takes, and the
// only place fraction enters a non-linear term). Tier 10 is the merge cap and banks nothing, so
// there are exactly 1024 reachable states: Σ(2^full for full 0..9) + 1. It is a COUNT, not a
// bitmask: a state is stored as `{full, fraction}`, so Kunark's +11 adds one state (1025) and
// leaves every stored state as it was. +11 banks nothing either: it is bought with the Kunark
// raid item (a Void Fragment of the Beyond), not merge exp. The game's +10 window does count on, to 1,024, and the
// Fragment needs it half full (`itemStats.PLUS11_HOW_TO`, the owner, 2026-12-12); no stat has been seen to read that
// bar, so a state keeps 0 there, and the mote calculator (moteCalc.ts) holds it as its own number. +11's stats were first held at +10 (owner, 2026-11-29:
// "i have no idea what level 11 gear will be"); the +11 windows since say every rule runs at level 11 (+11 BELOW),
// and since 2026-12-12 every one does, the stats no window has shown yet included (ALL OF +11 below).
//
// ============================================================================
// +11 (RULERS OF KUNARK): LEVEL 11 ON THE +10 RULES, READ OFF THE OWNER'S WINDSTRIKER, 2026-12-10
// ============================================================================
// A +11 item is the +10 rules run at level 11. The owner's Windstriker (page: DMG 45, Delay 60, HP 50,
// STR/AGI/DEX 5, Range 200, Weight 4.0), one screenshot, three windows (2026-12-10):
//   +10:                     HP 100, Base Dmg 90, Ratio 1.5, Accuracy +25%, Range 300, STR/AGI/DEX 15, SV Void 10, Weight 0.4.
//   +11, Amplification EMPTY: HP 105, Base Dmg 94, Ratio 1.567, Accuracy +27.5%, Range 310, STR/AGI/DEX 16, SV Void 11,
//                            Weight 0.1. Every number is level 11: floor(50 + 55), 45 + floor(49.5), 2.5 x 11, 200 + 110,
//                            5 + 11, the synthetic Void at the tier, the Weight curve's 0.04 ceiled.
//   +11, Amplification holding the Windstriker Exaltation: HP 115, Base Dmg 103, Ratio 1.717, STR/AGI/DEX 16 +1 (the +1
//                            yellow), SV Void 13; Accuracy and Range unchanged.
// So the Amplification Exaltation is NOT part of the +11: the slot can be empty (it was, on the owner's own item).
// The two +11 windows of 2026-12-08 (Thornstinger, Bo Staff of Trorsmang) were both amplified with themselves,
// which is why they read "level 13" (`plans/2026-12-08-patch-check.md` Q3); that rule was the amplified item's
// and is retired. The UN-AMPLIFIED +11 is the floor every reading of a +11 name can stand on (a ` +11` name alone
// says nothing about what the Amplification slot holds); the amplified one is below, read only where something says
// the slot is filled.
//
// THE AMPLIFIED +11 (BUILT 2026-12-12, `amplification`, `voidSaveAt`, `ItemUpgradeState.amplified`). With an
// exaltation in its Amplification slot a +11 adds floor(20% of the item's +0 value) to DMG, HP, AC, Mana, End,
// Backstab and each attribute (the attributes' part shown apart, in yellow: ItemStat.amplified), and +2 to SV Void,
// even on an item whose un-amplified +11 shows no Void line; nothing to Accuracy, Range or Weight. Five windows:
//   Windstriker (2026-12-10): +9 DMG, +10 HP, +1 each attribute, Void 11 -> 13.
//   Thornstinger (2026-12-08): DMG 25 -> 27, Backstab 18 -> 20, HP 105 -> 115, +1 each, Void 13.
//   Bo Staff of Trorsmang (2026-12-08): DMG 88 -> 96, +2 each, Void 13.
//   Engineer's Ring (the owner's, 2026-12-12; page AC 20, HP 5, Mana/End 20, the seven attributes 5): empty AC 42,
//     HP 16, Mana/End 42, attributes 16, Void 11; amplified AC 46, HP 17, Mana/End 46, attributes "16 +1", Void 13.
//     So AC, Mana and End take the same 20% (20 -> 4, 5 -> 1).
//   Wu's Fist of Mastery (the owner's, 2026-12-12; page DMG 16, Delay 22, no stats): +11 empty DMG 33, Ratio 1.5,
//     Accuracy 27.5%, NO Void line; amplified DMG 36 (16 -> 3.2, floored 3), Ratio 1.636, Accuracy 27.5%, Void 2.
//   Rod of Annihilation (the owner's, 2026-12-15; page DMG 60, Delay 40, INT -200, Mana -500, SV Magic +10; its
//     penalties grow): +11 empty DMG 126, Ratio 3.15, INT -420, Mana -1050, SV Magic 21, no Void line; amplified DMG
//     138 (+12), Ratio 3.45, INT "-420 -40" (the -40 drawn apart, as an attribute's part), Mana -1150 (-100), SV Magic
//     23 (+2), SV Void 2. So the five resists take the same 20% (10 -> 2), and a GROWING penalty takes it too, sign
//     kept (-200 -> -40, -500 -> -100; its size floored, as the grow rule rounds toward zero).
//   AMMO TAKES ONLY THE VOID (Malkil's Blessed Guardian Arrows, via the owner, 2026-12-15; page DMG 11, Cold DMG 4,
//     Slot AMMO): +11 empty Base Dmg 23, Cold Dmg 4, Range 280; amplified with its own exaltation Base Dmg 23, Cold
//     Dmg 4, Range 280, SV Void 2, nothing else. So an item whose only slot is Ammo (`isAmmoOnly`) gets SV Void +2 and
//     no 20% (`amplifiedStatState`). Not seen yet, so kept as before: a throwing weapon (RANGE AMMO, a ranged weapon
//     with a delay) and a bow, which take the 20% on DMG like any weapon (Windstriker did). Elemental damage and
//     Range take nothing on any item (no window shows them move).
//   HASTE TAKES 10% OF ITS +11 VALUE (the owner's Belt of the Four Winds, 2026-12-18, one item, two windows; page AC 5,
//     STR/STA 12, AGI/DEX 6, SV Magic 5, Haste 41%, WT 2.0): +11 empty AC 16, Haste 52%, STR/STA 25, AGI/DEX 17, SV
//     Magic 16, Void 11, Weight 0.1; amplified with its own exaltation AC 17, Haste 57% (drawn whole, no yellow part),
//     STR/STA "25 +2", AGI/DEX "17 +1", SV Magic 17, Void 13. Every line but Haste is the 20% of the +0 value; Haste's
//     +5 is floor(10% of its un-amplified +11 value, 52), where 20% of the page's 41 would say +8 (`AMPLIFIED_HASTE`).
//     One window settles it; a second Haste item would confirm the 10% against floor(20% of 41 / 2) and the like.
// Readings these refute: "level 13 on each key's rule" (Backstab 19, attributes 18, Accuracy 32.5%, Range 330),
// "10% of the +11 value" (Void +1, Backstab +1, Mana -105), "the exaltation's own item stats again" (+50 HP).
// STILL OPEN, kept here and off the screen (owner, 2026-12-12: "stop saying that +10 confusing"): whether the 20% is of the HOST or of the slotted
// exaltation's donor item (every window so far holds the item's own exaltation, so the host's +0 is used); floor or
// round (no fraction above .4 seen yet: 2.4, 3.2, 8.4 all floor and round alike); the regens and a STATED SV
// Void (none amplified seen; they get nothing here), and a SHRINKING penalty (nothing). `amplified` is a fact about
// one item: the slider's "Amplified" box at Tier 11 says it for every candidate, and a worn item's dump row says it
// for that item (`-Slot11` holding an exaltation: inventorySlots.ts `amplificationOf`, `upgradeStateForTier`).
// `tests/itemUpgradeAmplified.test.mts` pins the seven windows.
//
// ALL OF +11 RUNS AT LEVEL 11 (owner, 2026-12-12, on "Some +11 stats shown at +10": "so if known, fix it, and stop
// saying that +10 confusing right?", answered yes). The stats once held at +10 take their own +1..+10 rule one step on,
// as every settled stat did: Backstab `base + floor(base * 11 / 20)` (Thornstinger's un-amplified 18 is 12 + 6, the
// number its amplified 20 stands on); the regens, Haste and a STATED SV Void +1 a tier, so base + 11; Weight's curve
// at 1 - 0.09 x 11 = 0.01 of the page, ceiled to a tenth (35.0 reads 0.4, 10.0 and under 0.1). No +11 window shows a
// regen, Haste, a stated Void or a Weight over 5.0 yet. Only the window's percent label keeps +10's 100%
// (`upgradePercent`, `itemStats.tierBonusPct`): a +11 window shows no tier bar or percent.
//
// ============================================================================
// THE ROUNDING (load-bearing — the fixtures fail on any other spelling)
// ============================================================================
// `excelRound` is round-HALF-AWAY-FROM-ZERO, not JS `Math.round` (which is half-toward
// +Infinity and so disagrees on every negative half). `excelRoundUp` is ceil-away-from-zero.
// For a PRIMARY stat over 10 the increment is NOT rounded: `floor(base + base * effective / 10)`
// (2026-10-28, the game's own windows: Bloodsoaked Gauntlets +1 at 0/2 read Mana and End 104 from
// a base of 95, which the old `floor(base + round(...))` can never give (it says 105), and AC 18
// from 17; Pyrosilk Robe +5 at 0/32 reads AC 19 and INT 19 from 13, where rounding said 20. The
// wiki's own slider, `Maergoth/EQLWiki` ItemLevelSlider rules rev 4, has the same spelling).
// FROM RULERS OF KUNARK (2026-12-08) IT STILL FLOORS, BUT BETWEEN TIERS ON THE MERGE CURVE:
// `floor(base + base * log2(totalProgression) / 10)`, the curve Weight and Accuracy already take. The
// patch notes say the Item Display window "fixed ... upgraded stats showing one point low"; the owner's
// windows read after the patch (2026-12-08, plans/2026-12-08-patch-check.md Q3) say what that fix was:
//   Seahorse Scale Cloak +3 at 0/8, SV Cold 35: 45.5 reads 45. A whole tier still floors; rounding
//     and a ceiling both say 46.
//   Bloodsoaked Gauntlets +8 at 79/256 (effective 8.309, log2(335) 8.388): AC 17 -> 31, HP 130 -> 239,
//     Mana and End 95 -> 174. The straight line gives 31.1, 238.0, 173.9: no rounding of it reads both
//     HP 239 and AC 31. The curve gives 31.3, 239.0, 174.7, and only the floor of it reads all four.
// At a whole tier log2(totalProgression) is the tier, so the rule there is the floor above, unchanged.
// (Unconditional since the date flag came out, 2026-12-08.) WEAPON DMG TAKES THE SAME FIX (`scaleDamage`), read off three
// more post-launch windows; no rounding fits them all:
//   Blood's Unity +5 at 13/32, DMG 11 -> 17: the line's floor says 16 (5.95); the curve's floor 17 (6.04).
//   Mithril Champion Arrows +4 at 8/16, DMG 11 -> 16: the line's floor 15 (4.95); the curve's floor 16 (5.04).
//   Dagas +6 at 2/64, DMG 11 -> 17: the curve's floor 17 (6.65); rounding, line or curve, says 18.
// Backstab is not re-measured (`otherReading`).
//
// ============================================================================
// PENALTIES: OLD ITEMS' SHRINK TOWARD 0, ITEMS NEW SINCE THE KUNARK LAUNCH GROW (2026-12-10)
// ============================================================================
// Owner, 2026-12-10: "the old stuff did shrink to 0, the new kunark stuff appears to do the opposite, but there is
// no way from the item to tell this". The window carries no flag, and the era banner does not split them (the
// tunic below is Kunark-bannered and old), so the split is NEW SINCE THE LAUNCH: an item stating a penalty that no
// item in the last pre-launch items.json (522e695ed, 2026-12-07) did, under its name (main/itemLaunchClass.ts, a
// baked list), plus the items a window showed growing though their page predates the launch (Rod of Annihilation;
// `MEASURED_GROW` there), less the new pages a window showed shrinking (Tainted Shield of Blessed Faith, 2026-12-17;
// `MEASURED_SHRINK` there). Everything else shrinks, an unknown item included. Set on the block where it meets its item
// (`withPenaltyRule`), on the gear row (`GearRow.penaltiesGrow`) and on the served knowledge (`ItemKnowledge`).
// The item IDs fit a cleaner split (MEASURED.md "Penalties"): the growing Bracer is 181451, the four shrinking items
// 2735, 5716, 6205 and 14761. The app has no ID for an item nobody holds, so the names stay the rule.
//   SHRINK (`scalePrimary`'s last two rows): past -10, `base + floor(|base| x log2(totalProgression) / 10)`, the
//     bonus rule's floor and merge curve mirrored (2026-12-14; it was the wiki slider's `round` on the straight line,
//     JOS-281 port, the row past -10 on 2026-09-28). Windows: Hammered Golden Hoop +0 -> +1, AC -15 -> -14 (owner,
//     2026-12-14; the round said -13: round(1.5) = 2). Stonemelder's Band (Classic) DEX/AGI -35 reads 0 at +10
//     (owner, 2026-09-28) and -14 at +6 with 8/64 (owner, 2026-12-10: floor(35 x 6.17 / 10) = 21; the straight line
//     floored gives 21 too), AC 18 -> 29. Poison Wind Censer +3 at 0/8, SV Poison -30 -> -21. Fungus Covered Scale
//     Tunic (Kunark banner, in the pre-launch data) +2 at 3/4, read after the Kunark patch (2026-12-08): DEX/AGI -10
//     -> -8 (the row at -10 and above: the tier).
//   GROW (`penaltiesGrow`): the size takes the bonus rule and the sign is put back, `-scalePrimary(-base)`, so
//     it rounds toward zero. The owner's window, 2026-12-10: Bracer of the Witless +1 at 1/2 (a Merge Preview;
//     not in the pre-launch data), page Mana -45, INT/WIS/CHA -15, SV Fire -10: Mana -52 (45 + 7.13 floored),
//     INT/WIS/CHA -17 (15 + 2.38), SV Fire -11 (10 + the tier), beside AC 11 -> 12, HP 85 -> 98, STR/STA/DEX 12 ->
//     13, SV Cold 10 -> 11, SV Void 1, Weight 3.5 -> 3.1, every bonus on the rules above. Rounding away from zero
//     says -53 and -18; the straight line floored says -51 (and rounded, it reads AC 13 where the window reads 12).
//     Bracer of the Witless +1 -> +2 (owner, 2026-12-14): Mana -52 -> -54, INT/WIS/CHA -17 -> -18, SV Fire -11 -> -12.
//     Rod of Annihilation +4 -> +10 (owner, 2026-12-14; page Mana -500, INT -200): Mana -700 -> -1000, INT -280 ->
//     -400. Its page predates the launch, so it grows by `MEASURED_GROW`, not by the baseline.
//
// ============================================================================
// WEIGHT AT A WHOLE TIER IS EXACT (2026-10-28; was a replicated float artifact)
// ============================================================================
// In IEEE754 doubles `4.0 * (1 - 0.09 * 10)` is 0.40000000000000036, which ceils to 0.5. The
// game's Windstriker +10 reads 0.4 from its page's 4.0, and the wiki's slider (rules rev 3+)
// now does whole tiers in exact decimals, so a whole tier is computed in integers here too.
// A partial tier (fraction > 0) takes the log curve in doubles as before.

import type { ItemStat, ItemStatBlock } from './itemStats'
import { ITEM_MERGE_MAX_TIER, statLabel } from './itemStats'
import { itemMaxTierNow } from './eraScope'

/** Is this state +11 (past the merge cap, `ITEM_MERGE_MAX_TIER`), where the Amplification slot exists? */
export function isPlus11(state: ItemUpgradeState): boolean {
  return normalizeUpgradeState(state).full > ITEM_MERGE_MAX_TIER
}

// ---- state ---------------------------------------------------------------------

/** The in-game `Tier N   x / y` row: `full` = N, `fraction` = x (and y is always 2^full). */
export interface ItemUpgradeState {
  full: number
  fraction: number
  /**
   * +11 only: an exaltation sits in the item's Amplification slot (+11 header, THE AMPLIFIED +11). Absent is an
   * empty slot or one nothing has stated; `normalizeUpgradeState` drops it below +11, where the slot does not exist.
   */
  amplified?: true
}

export const ITEM_UPGRADE_BASE: ItemUpgradeState = { full: 0, fraction: 0 }

/** Total number of reachable states: 0..9 with their fractions, plus each whole tier from the
 *  merge cap to the day's cap (1024 before Kunark, 1025 from 2026-12-08). */
export function itemUpgradeStateCount(max: number = itemMaxTierNow()): number {
  return 2 ** ITEM_MERGE_MAX_TIER + Math.max(0, max - ITEM_MERGE_MAX_TIER)
}

/**
 * The only legal spelling of a state: `full` an integer in 0..cap (the day's cap: 10, then 11
 * from Kunark), `fraction` an integer in 0 .. 2^full - 1, and FORCED to 0 at both ends — tier 0
 * has no denominator to bank against and from tier 10 (the merge cap) no merge exp is banked, so
 * neither can carry partial exp. Everything downstream may assume a normalized state;
 * `scaleStatBlock` normalizes what it is handed.
 */
export function normalizeUpgradeState(state: ItemUpgradeState, cap: number = itemMaxTierNow()): ItemUpgradeState {
  const full = Math.min(cap, Math.max(0, Math.trunc(state.full) || 0))
  // The Amplification slot exists only past +10 (+11 from Kunark); below it the flag means nothing and is dropped.
  if (full > ITEM_MERGE_MAX_TIER && state.amplified === true) return { full, fraction: 0, amplified: true }
  if (full === 0 || full >= ITEM_MERGE_MAX_TIER) return { full, fraction: 0 }
  const max = 2 ** full - 1
  return { full, fraction: Math.min(max, Math.max(0, Math.trunc(state.fraction) || 0)) }
}

/**
 * THE ONE READING OF A ` +N` THE GAME WROTE DOWN (JOS-416).
 *
 * An inventory dump — and an item name anywhere else the client prints one — states the TIER and
 * stops: the `x / y` half of the item window's row is in no file this app can read. So a name that
 * says ` +5` is `{full: 5, fraction: 0}`, and a name that says nothing at all is the BASE state
 * rather than a guess. That makes every number derived from it a FLOOR on what the item really
 * reads, which is the only safe direction, and it is written here — not at each call site — so the
 * Character sheet's gear sum and the Gear tab's comparison cannot drift into two readings of the
 * same suffix.
 *
 * `undefined` is "the name carried no suffix", NEVER tier 0 arriving by another road; both answer
 * `ITEM_UPGRADE_BASE` because an un-upgraded item and an item at tier 0 read identically.
 */
export function upgradeStateForTier(tier: number | undefined, amplified = false): ItemUpgradeState {
  if (tier === undefined) return ITEM_UPGRADE_BASE
  // `amplified`: the dump says the item's Amplification slot holds an exaltation (inventorySlots.ts `amplificationOf`).
  return normalizeUpgradeState(amplified ? { full: tier, fraction: 0, amplified: true } : { full: tier, fraction: 0 })
}

/**
 * `state` with the Amplification slot as one item has it: a WORN item read at the slider's state counts amplified
 * when its own slot is filled (the dump), whatever the slider's Amplified box says, and not when it is empty.
 */
export function withAmplification(state: ItemUpgradeState, amplified: boolean): ItemUpgradeState {
  return normalizeUpgradeState(amplified ? { full: state.full, fraction: state.fraction, amplified: true } : { full: state.full, fraction: state.fraction })
}

/** Is this an AMPLIFIED +11 (+11 header): a +11 with an exaltation in its Amplification slot? */
export function isAmplified(state: ItemUpgradeState): boolean {
  return normalizeUpgradeState(state).amplified === true
}

/** `full + fraction / 2^full` — the multiplier every stat reads (11 at +11: ALL OF +11 in the header). */
export function effectiveLevel(state: ItemUpgradeState): number {
  const s = normalizeUpgradeState(state)
  return s.full + s.fraction / 2 ** s.full
}

/** `2^full + fraction` — merge exp banked in total. Only the WEIGHT curve consumes it. */
export function totalProgression(state: ItemUpgradeState): number {
  const s = normalizeUpgradeState(state)
  return 2 ** s.full + s.fraction
}

/**
 * The headline percentage: `effectiveLevel * 10` (tier 2 + 3/4 → 27.5). +11 reads +10's 100, as `itemStats.tierBonusPct`
 * does: a +11 window shows no tier bar or percent, so there is no +11 number to show (the stats run at level 11).
 */
export function upgradePercent(state: ItemUpgradeState): number {
  return Math.min(ITEM_MERGE_MAX_TIER, effectiveLevel(state)) * 10
}

/** `upgradePercent` as the window draws it: `+27.5%`, `+30%`, `+100%`. */
export function percentLabel(state: ItemUpgradeState): string {
  return `+${Number(upgradePercent(state).toFixed(3)).toString()}%`
}

// ---- rounding helpers (ported verbatim; see THE ROUNDING above) -----------------

/** Round half AWAY FROM ZERO at `digits` decimals (Excel's ROUND, not `Math.round`). */
export function excelRound(value: number, digits = 0): number {
  const f = 10 ** digits
  const x = value * f
  return (x < 0 ? -Math.round(-x) : Math.round(x)) / f
}

/** Ceil AWAY FROM ZERO at `digits` decimals (Excel's ROUNDUP). */
export function excelRoundUp(value: number, digits = 0): number {
  const f = 10 ** digits
  return (value < 0 ? -Math.ceil(-value * f) : Math.ceil(value * f)) / f
}

// ---- stat keys ------------------------------------------------------------------

/**
 * How a stat key scales. `unchanged` is the DEFAULT and covers everything the reference
 * leaves alone: heroic stats, Attack, Dmg Bon, Size, Rec Level, charges,
 * effect magnitudes — anything not named in the three tables below. RANGE left that list on
 * 2026-09-26: see `scaleRange`; BACKSTAB on 2026-10-24: see `scaleBackstab`.
 */
export type UpgradeStatClass = 'primary' | 'flat' | 'damage' | 'backstab' | 'delay' | 'weight' | 'range' | 'unchanged'

/**
 * Key aliases, mirroring the slider's own table. Sorted LONGEST-FIRST so a compound key can
 * never be swallowed by one of its own words (`MANA REGEN` before `MANA`). Matching is on
 * the WHOLE normalized key, which is also what keeps `HEROIC STR` out of `STR`.
 */
const KEY_ALIASES: [string, string][] = (
  [
    ['MANA_REGEN', 'MANA_REGEN'],
    ['ENDURANCE', 'END'],
    ['HP_REGEN', 'HP_REGEN'],
    ['END_REGEN', 'END_REGEN'],
    ['DISEASE', 'SV_DISEASE'],
    ['POISON', 'SV_POISON'],
    ['DAMAGE', 'DMG'],
    ['ATK_DELAY', 'DELAY'],
    ['REGEN', 'HP_REGEN'],
    ['ENDUR', 'END'],
    ['MAGIC', 'SV_MAGIC'],
    ['MANA', 'MP'],
    ['FIRE', 'SV_FIRE'],
    ['COLD', 'SV_COLD'],
    ['WT', 'WEIGHT']
  ] as [string, string][]
).sort((a, b) => b[0].length - a[0].length)

/** `sv magic` / `SV  MAGIC` / `Mana Regen` → `SV_MAGIC` / `SV_MAGIC` / `MANA_REGEN`. */
export function normalizeStatKey(key: string): string {
  const k = key.trim().toUpperCase().replace(/[\s-]+/g, '_').replace(/:+$/, '')
  const alias = KEY_ALIASES.find(([from]) => from === k)
  return alias ? alias[1] : k
}

const PRIMARY_KEYS = new Set(['AC', 'STR', 'STA', 'AGI', 'DEX', 'WIS', 'INT', 'CHA', 'HP', 'MP', 'END'])
const FLAT_KEYS = new Set(['HP_REGEN', 'MANA_REGEN', 'END_REGEN', 'HASTE'])

/** Which rule a key scales by. Takes a RAW key; normalization happens here. */
export function upgradeStatClass(key: string): UpgradeStatClass {
  const k = normalizeStatKey(key)
  if (k === 'DMG') return 'damage'
  if (k === 'DELAY') return 'delay'
  if (k === 'WEIGHT') return 'weight'
  if (k === 'RANGE') return 'range'
  if (k === 'BACKSTAB') return 'backstab'
  if (FLAT_KEYS.has(k)) return 'flat'
  // A STATED SV VOID is +1 a tier, like the synthetic one (`synthesizesVoidSave`), not a primary stat. Read off
  // the game after the Kunark patch (2026-12-08): Blood's Unity, SV Void 30 at +0, 35 at +5 (13/32), 40 at +10;
  // the primary rule says 46 and 60.
  if (k === 'SV_VOID') return 'flat'
  if (PRIMARY_KEYS.has(k) || k.startsWith('SV_')) return 'primary'
  return 'unchanged'
}

// ---- the scaling rules ----------------------------------------------------------

/**
 * PRIMARY (AC, the seven attributes, HP/MP/END, every SV_* but SV VOID from Kunark, which is flat):
 *   base == 0            → 0            (an absent stat stays absent)
 *   0 < base <= 10       → base + full  (FRACTION IGNORED — this is the "+1 per tier" the
 *                                        old research note mistook for a floor rule)
 *   base > 10            → floor(base + base * effective / 10)   (no inner rounding; see the header);
 *                          from Rulers of Kunark log2(totalProgression) for effective (THE ROUNDING,
 *                          the window fix; the same at a whole tier)
 *   -10 <= base < 0      → min(0, base + full)   penalties SHRINK toward zero, never past it
 *   base < -10           → min(0, base + floor(|base| * effective / 10)), effective on the merge curve
 *   base < 0, `penaltiesGrow` → -scalePrimary(-base): the bonus rule on the size, sign put back
 *
 * THE SECOND-TO-LAST ROW joined on 2026-09-28. The slider's source states it (`scalePrimarySpreadsheetStat`,
 * "larger penalties improve by 10% per effective tier"), and the owner's reading agrees:
 * Stonemelder's Band, DEX -35 AGI -35, reads 0 on both at +10. Until then every penalty took the
 * row above it, which read that item -25. Its rounding became a floor on the merge curve on 2026-12-14: the
 * Hammered Golden Hoop's AC -15 reads -14 at +1, where the slider's round says -13 (PENALTIES in the header).
 * THE LAST ROW joined on 2026-12-10, for items new since the Kunark launch (PENALTIES in the header).
 */
export function scalePrimary(base: number, state: ItemUpgradeState, penaltiesGrow = false): number {
  const s = normalizeUpgradeState(state)
  if (base === 0) return 0
  if (base < 0 && penaltiesGrow) return -scalePrimary(-base, state)
  if (base < -10) return Math.min(0, base + Math.floor((-base * mergeCurveLevel(s)) / 10))
  if (base < 0) return Math.min(0, base + s.full)
  if (base <= 10) return base + s.full
  return Math.floor(base + (base * mergeCurveLevel(s)) / 10)
}

/** Whether a block states a penalty the primary rule scales: a negative AC, attribute, HP/Mana/End or save. */
export function statesPenalty(block: ItemStatBlock): boolean {
  if ((block.ac ?? 0) < 0) return true
  return [...block.stats, ...block.saves].some((s) => upgradeStatClass(s.key) === 'primary' && /^\s*-\d/.test(s.value))
}

/**
 * The block with its penalty rule: `grows` is the item's class (main/itemLaunchClass.ts `penaltiesGrowFor`, new since
 * the Kunark launch). The same block (by identity) when nothing changes.
 */
export function withPenaltyRule(block: ItemStatBlock, grows: boolean): ItemStatBlock {
  if (grows === (block.penaltiesGrow === true)) return block
  if (grows) return { ...block, penaltiesGrow: true }
  const { penaltiesGrow: _old, ...rest } = block
  return rest
}

/** `log2(totalProgression)`: the tier at a whole tier (taken as is, so no float can move it), the merge curve between. */
function mergeCurveLevel(s: ItemUpgradeState): number {
  return s.fraction === 0 ? s.full : Math.log2(totalProgression(s))
}

/**
 * THE WINDOW FIX'S OTHER READING for Backstab, the one number no post-launch window has settled
 * (plans/2026-12-08-patch-check.md Q3): what `base` would read at `state` if the fixed game window takes it
 * between tiers on the merge curve, as it does a primary stat and DMG, where `scaleBackstab` keeps the line.
 * Undefined for every other key (settled) and for a number no reading moves. Never a stat value: read only
 * to know which worked-back numbers could be one lower (itemDelevel.ts), and retired once a window settles it.
 */
export function otherReading(key: string, base: number, state: ItemUpgradeState): number | undefined {
  if (base <= 0 || upgradeStatClass(key) !== 'backstab') return undefined
  const s = normalizeUpgradeState(state)
  return s.fraction === 0 ? undefined : base + Math.floor((base * mergeCurveLevel(s)) / 20)
}

/**
 * WEAPON DMG: `base + floor(base * effective / 10)` — +10% per level, and it reads the fraction. From Rulers of
 * Kunark the fraction is on the merge curve, `log2(totalProgression)` (THE ROUNDING; the same at a whole tier).
 */
export function scaleDamage(base: number, state: ItemUpgradeState): number {
  if (base <= 0) return base
  return base + Math.floor((base * mergeCurveLevel(normalizeUpgradeState(state))) / 10)
}

/** What one tier adds to a range. */
const RANGE_PER_TIER = 10

/**
 * RANGE: `base + 10 * full`. READ OFF THE SLIDER AND THE GAME, NOT OFF THE SLIDER'S SOURCE - the
 * port this file began as copied Range unchanged, and the owner's arrows showed it was wrong
 * (2026-09-26). Three readings, two items:
 *
 *   Mithril Champion Arrows, base 150:  220 at +7 in the game window, 250 at +10 on the slider
 *   Blessed Champion Arrows, base 170:  270 at +10 on the slider
 *
 * Two bases ten tiers up both gained exactly 100, which is what rules out a percentage (170 would
 * have read 283). TWO THINGS ARE NOT MEASURED and are stated rather than hidden: every reading is
 * an ARROW, so a bow following the same rule is this file reading the slider's rule as one rule
 * per key, the way every other rule here is; and every reading is a whole tier, so the fraction
 * is ignored, as the flat stats ignore it, until a reading says otherwise. A BOW takes it too, and +11 is
 * one more step: Windstriker 200 reads 300 at +10 and 310 at +11 (2026-12-10, +11 above).
 */
export function scaleRange(base: number, state: ItemUpgradeState): number {
  if (base <= 0) return base
  return base + RANGE_PER_TIER * normalizeUpgradeState(state).full
}

/**
 * BACKSTAB: `base + floor(base * effective / 20)`, +5% per level, half DMG's rate. READ OFF THE GAME
 * (owner, 2026-10-24), not the slider, which copies Backstab unchanged: Torturer's Signature, base 15,
 * reads 15 16 17 18 18 19 20 at +1..+7 and 22 at +10, and 16 at tier 1 + 1/2 (so the fraction counts;
 * "one per two tiers" would read 15 there). One weapon measured. At +11, level 11: Thornstinger 12 reads 18 (2026-12-08,
 * the number under its amplified 20), Torturer's Signature 15 would read 23.
 */
export function scaleBackstab(base: number, state: ItemUpgradeState): number {
  if (base <= 0) return base
  return base + Math.floor((base * effectiveLevel(state)) / 20)
}

/**
 * A WEAPON's Accuracy at `state`, in percent: `2.5 * log2(totalProgression)` floored to a tenth, none
 * at +0. READ OFF THE GAME (owner, 2026-10-24); the slider has no Accuracy at all. Two weapons with
 * none at +0 (Torturer's Signature, Remnant of the Betrayer) gain it: +2.5% a tier, 25% at +10, and
 * on the weight curve between tiers (tier 1 + 1/2 reads 3.9%, `2.5 * log2(3)` = 3.96; a straight
 * line would read 3.75). Non-weapons are not measured and gain nothing here. At +11, 27.5% (+11 above).
 */
export function weaponAccuracy(state: ItemUpgradeState): number {
  const s = normalizeUpgradeState(state)
  if (s.full === 0) return 0
  return Math.floor(ACCURACY_PER_TIER * 10 * Math.log2(totalProgression(s)) + 1e-9) / 10
}
const ACCURACY_PER_TIER = 2.5

/**
 * FLAT (the three regens, Haste, and from Kunark a stated SV VOID): `base + full`, fraction ignored; base + 11 at +11.
 * No cap: no page or window states one (a Haste of 41% reads 51% at +10 and 52% at +11).
 */
export function scaleFlat(base: number, state: ItemUpgradeState): number {
  if (base <= 0) return base
  return base + normalizeUpgradeState(state).full
}

/**
 * WEIGHT: `max(0, ceilToOneDecimal(base * (1 - 0.09 * log2(totalProgression))))`.
 * The `base <= 0.1` test is an ENTRY GUARD (a feather-light item is never touched at all),
 * NOT an output clamp — the output clamps at 0. The CEILING is load-bearing: 3.0 at tier
 * 2 + 3/4 is 2.2420…, which ceils to 2.3 where round-to-nearest would say 2.2. At +11 the curve is 0.01 of the
 * page, ceiled: 10.0 and under read 0.1 (three +11 windows: 5.0, 4.0, 2.0), 35.0 reads 0.4 (ALL OF +11 in the header).
 */
export function scaleWeight(base: number, state: ItemUpgradeState): number {
  const s = normalizeUpgradeState(state)
  if (s.full === 0 || base <= 0.1) return base
  if (s.fraction === 0) {
    // Exact: base in hundredths times (100 - 9 * full) percent, ceiled to tenths.
    const hundredths = Math.round(base * 100)
    if (Math.abs(hundredths - base * 100) < 1e-6) return Math.max(0, Math.ceil((hundredths * (100 - 9 * s.full)) / 1000) / 10)
  }
  return Math.max(0, excelRoundUp(base * (1 - 0.09 * Math.log2(totalProgression(s))), 1))
}

// ---- SV VOID synthesis ----------------------------------------------------------

/**
 * The upgrade grants a synthetic `SV VOID: +full` line to any upgraded item carrying at
 * least TWO distinct fields from this set. AC, HP, MP and END count (2026-10-28: Bloodsoaked
 * Gauntlets +1 states only AC, HP, Mana and End and the game shows `SV. Void: 1`). The three
 * regens count (2026-11-28: Talisman of Kejaar Kerrath +10 states only HP, Mana and End Regen 12
 * and the game shows `SV. Void: 10`; the wiki's slider, rules rev 4, says the same).
 * TWO is the slider's number and no window contradicts it, but none settles it either: every
 * upgraded window read so far states three or more of these, or none (Wu's Fist +10).
 * ONLY A BONUS COUNTS (2026-12-14): Rod of Annihilation states INT -200, Mana -500 and SV Magic +10, and its +4 and
 * +10 windows (one screenshot, side by side) show SV Magic 14 and 20 and NO SV Void. Its two penalties had counted as
 * triggers. A penalty, or a stated 0, does not; AC already counted only when positive.
 */
const VOID_TRIGGER_KEYS = new Set([
  'AC', 'HP', 'MP', 'END',
  'STR', 'STA', 'INT', 'AGI', 'DEX', 'CHA', 'WIS',
  'SV_FIRE', 'SV_COLD', 'SV_POISON', 'SV_MAGIC', 'SV_DISEASE',
  'HP_REGEN', 'MANA_REGEN', 'END_REGEN'
])

/** How many fields an upgraded item needs from `VOID_TRIGGER_KEYS` to gain the synthetic SV VOID. */
const VOID_TRIGGER_MIN = 2

/**
 * Whether these RAW stat keys (`HP Regen`, `SV MAGIC`, `AC`) earn an upgrade the synthetic SV VOID. Pass only the keys
 * whose value is a bonus (above 0): a penalty is not a trigger (above).
 */
export function voidTriggered(keys: Iterable<string>): boolean {
  const seen = new Set<string>()
  for (const key of keys) {
    const k = normalizeStatKey(key)
    if (VOID_TRIGGER_KEYS.has(k)) seen.add(k)
  }
  return seen.size >= VOID_TRIGGER_MIN
}

/** The synthetic SV VOID's value at `state`: the tier, 11 at +11 (13 was an amplified window's; +11 above). */
export function syntheticVoidSave(state: ItemUpgradeState): number {
  return normalizeUpgradeState(state).full
}

/** What an Amplification Exaltation adds to SV VOID (+11 header): 2, with or without a synthetic line under it. */
export const AMPLIFIED_VOID_SAVE = 2

/**
 * The SV VOID line an item gains at `state` when it states none: the synthetic one (`synth`, the item's own
 * `synthesizesVoidSave` answer) at its tier, plus `AMPLIFIED_VOID_SAVE` when amplified (Wu's Fist, no synthetic
 * line, reads Void 2 amplified). Undefined when there is no line. A STATED SV VOID is not read here: what the
 * amplification does to it is not known.
 */
export function voidSaveAt(synth: boolean, state: ItemUpgradeState): number | undefined {
  const s = normalizeUpgradeState(state)
  const v = (synth && s.full > 0 ? syntheticVoidSave(s) : 0) + (s.amplified === true ? AMPLIFIED_VOID_SAVE : 0)
  return v > 0 ? v : undefined
}

/**
 * The keys an Amplification Exaltation adds to (+11 header): weapon DMG, Backstab, AC, HP, Mana, End, the seven
 * attributes and the five resists (Rod of Annihilation, 2026-12-15: SV Magic 21 -> 23). Not a stated SV Void.
 */
const AMPLIFIED_KEYS = new Set([
  'DMG', 'BACKSTAB', 'AC', 'HP', 'MP', 'END', 'STR', 'STA', 'AGI', 'DEX', 'WIS', 'INT', 'CHA',
  'SV_FIRE', 'SV_COLD', 'SV_POISON', 'SV_MAGIC', 'SV_DISEASE'
])
/** The seven attributes: the item window draws their amplified part apart, in yellow (`ItemStat.amplified`). */
const ATTRIBUTE_KEYS = new Set(['STR', 'STA', 'AGI', 'DEX', 'WIS', 'INT', 'CHA'])
/** The share of the +0 value the amplification adds, in percent (+11 header: 20%, floored). */
const AMPLIFIED_PERCENT = 20
/**
 * HASTE's share, in percent of its UN-AMPLIFIED +11 value, floored (+11 header, Belt of the Four Winds 2026-12-18: 41%
 * reads 52% empty and 57% amplified, floor(5.2) = 5; 20% of the page's 41 would be 8). One window.
 */
const AMPLIFIED_HASTE_PERCENT = 10

/**
 * What the Amplification Exaltation adds to `key` (a RAW key) whose +0 value is `base`, at `state`: floor(20% of
 * `base`) for the keys above on an amplified +11, else 0. The +0 value is the HOST's (every window so far holds the
 * item's own exaltation; donor or host is open), floored (round agrees on every window; open). A penalty on an item
 * whose penalties grow (`penaltiesGrow`) takes the same share, sign kept, its size floored (Rod of Annihilation:
 * INT -200 -> -40, Mana -500 -> -100); a shrinking penalty, a regen, Accuracy, Range and Weight take nothing
 * (+11 header: not known, or not moved). HASTE is apart: floor(10% of its un-amplified +11 value), not of `base`
 * (Belt of the Four Winds 41% -> 52% -> 57%; `AMPLIFIED_HASTE_PERCENT`); a Haste penalty takes nothing.
 */
export function amplification(key: string, base: number, state: ItemUpgradeState, penaltiesGrow = false): number {
  // Elemental damage (`COLD DMG`), Range and Weight are not in the set: no window shows the amplification move them.
  if (base === 0 || !isAmplified(state)) return 0
  const k = normalizeStatKey(key)
  if (k === 'HASTE') return base > 0 ? Math.floor((scaleFlat(base, state) * AMPLIFIED_HASTE_PERCENT) / 100) : 0
  if (!AMPLIFIED_KEYS.has(k)) return 0
  if (base < 0) return penaltiesGrow ? -Math.floor((-base * AMPLIFIED_PERCENT) / 100) : 0
  return Math.floor((base * AMPLIFIED_PERCENT) / 100)
}

/**
 * Is this item AMMUNITION: its only slot is Ammo (`AMMO`, or a slot list of nothing else)? Takes the block's slot
 * text or a gear row's slot list. A throwing weapon (`RANGE AMMO`) is not: it is a ranged weapon too.
 */
export function isAmmoOnly(slot: string | readonly string[] | undefined): boolean {
  const tokens = (typeof slot === 'string' ? slot.split(/\s+/) : [...(slot ?? [])]).map((t) => t.trim().toUpperCase()).filter((t) => t !== '')
  return tokens.length > 0 && tokens.every((t) => t === 'AMMO')
}

/**
 * The state an item's STATS are read at: an amplified +11 of ammunition takes none of the 20% (+11 header, AMMO TAKES
 * ONLY THE VOID), so its stats read as the empty slot's; its SV Void still reads the amplified state (`voidSaveAt`).
 */
export function amplifiedStatState(state: ItemUpgradeState, ammo: boolean): ItemUpgradeState {
  return ammo && isAmplified(state) ? withAmplification(state, false) : state
}

/** Whether the item window draws this key's amplified part apart (the attributes' yellow `+N`). */
export function amplifiedApart(key: string): boolean {
  return ATTRIBUTE_KEYS.has(normalizeStatKey(key))
}

/** Whether an upgraded copy of this block gains the synthetic SV VOID line. */
export function synthesizesVoidSave(block: ItemStatBlock, state: ItemUpgradeState): boolean {
  if (normalizeUpgradeState(state).full === 0) return false
  // An item that already states SV VOID keeps its own (scaled) line; we never draw a second.
  if (block.saves.some((s) => normalizeStatKey(s.key) === 'SV_VOID')) return false
  const bonuses = [...block.stats, ...block.saves].filter((st) => (statNumber(st.value) ?? 0) > 0)
  return voidTriggered([...((block.ac ?? 0) > 0 ? ['AC'] : []), ...bonuses.map((st) => st.key)])
}

// ---- stat-value text ------------------------------------------------------------

/** `+15` → 15, `36%` → 36, `-5` → -5. `undefined` when the value states no number. */
function statNumber(value: string): number | undefined {
  const m = /-?\d+(?:\.\d+)?/.exec(value)
  return m ? Number(m[0]) : undefined
}

/**
 * Re-render a scaled value in the SOURCE's own spelling: the leading `+` survives only if
 * the item wrote one, and any trailing unit (`%`) is carried across verbatim.
 */
function renderStatValue(source: string, scaled: number): string {
  const hadPlus = /^\s*\+/.test(source)
  const suffix = /\d\s*(%)\s*$/.exec(source)?.[1] ?? ''
  const body = scaled > 0 && hadPlus ? `+${scaled}` : String(scaled)
  return `${body}${suffix}`
}

function scaleStat(stat: ItemStat, state: ItemUpgradeState, penaltiesGrow: boolean): ItemStat {
  const cls = upgradeStatClass(stat.key)
  if (cls !== 'primary' && cls !== 'flat') return stat
  const base = statNumber(stat.value)
  if (base === undefined) return stat
  const scaled = cls === 'primary' ? scalePrimary(base, state, penaltiesGrow) : scaleFlat(base, state)
  // `value` is the whole number (every sum reads it); `amplified` says how much of it the Amplification gave.
  const amp = amplification(stat.key, base, state, penaltiesGrow)
  if (amp !== 0) return { key: stat.key, value: renderStatValue(stat.value, scaled + amp), amplified: amp }
  return scaled === base ? stat : { key: stat.key, value: renderStatValue(stat.value, scaled) }
}

/**
 * A stat as the item window draws it: an amplified attribute's +11 number, and its amplified part apart (`+1`, the
 * game's yellow; a growing penalty's `-40`, Rod of Annihilation's INT "-420 -40"; `amplifiedApart`). Every other stat
 * is its value whole.
 */
export function amplifiedParts(stat: ItemStat): { value: string; apart?: string } {
  const amp = stat.amplified ?? 0
  const n = statNumber(stat.value)
  if (amp === 0 || n === undefined || !amplifiedApart(stat.key)) return { value: stat.value }
  return { value: renderStatValue(stat.value, n - amp), apart: signed(amp) }
}

/** `+4`, `-40`: a part with its sign. */
const signed = (n: number): string => (n > 0 ? `+${String(n)}` : String(n))

/**
 * What the Amplification Exaltation adds to this BASE block at `state` that its rows do not already draw apart, in
 * the rows' own labels for the item window (`Amplified: +3 Base Dmg, +2 SV Void`); undefined when the state is not
 * amplified. An attribute's part is on its row in yellow (`16 +1`, `amplifiedParts`), so it is not said again here
 * (review 2026-12-16: "+1 STR, -40 INT" repeated the rows, under raw keys like "MANA" and "SV MAGIC"). A growing
 * penalty's part reads negative (`-100 Mana`): pass the block with its penalty rule (`withPenaltyRule`).
 */
export function amplificationText(block: ItemStatBlock, state: ItemUpgradeState): string | undefined {
  if (!isAmplified(state) || block.notUpgradeable === true) return undefined
  const grow = block.penaltiesGrow === true
  // Ammunition takes only the Void (+11 header): every share below reads 0 at the empty slot's state.
  const statState = amplifiedStatState(state, isAmmoOnly(block.slot))
  const parts: string[] = []
  const add = (label: string, key: string, base: number | undefined): void => {
    const amp = amplification(key, base ?? 0, statState, grow)
    if (amp !== 0) parts.push(`${signed(amp)} ${label}`)
  }
  // The item window's own row labels (ItemWindow.tsx `combatRows`, `statLabel`).
  add('AC', 'AC', block.ac)
  add('Base Dmg', 'DMG', block.dmg)
  add('Backstab', 'BACKSTAB', block.backstab)
  for (const st of [...block.stats, ...block.saves]) if (!amplifiedApart(st.key)) add(statLabel(st.key), st.key, statNumber(st.value))
  if (!block.saves.some((sv) => normalizeStatKey(sv.key) === 'SV_VOID')) parts.push(`+${String(AMPLIFIED_VOID_SAVE)} SV Void`)
  return `Amplified: ${parts.join(', ')}`
}

/** WT is stored as TEXT ("3.0"), so an unreadable or unscaled weight survives verbatim. */
function scaleWeightText(weight: string | undefined, state: ItemUpgradeState): string | undefined {
  if (weight === undefined) return undefined
  const base = statNumber(weight)
  if (base === undefined) return weight
  const scaled = scaleWeight(base, state)
  return scaled === base ? weight : scaled.toFixed(1)
}

/**
 * Range is stored as TEXT, and only a range that is ONE whole number scales. The thirty arrow
 * pages that state a triple ("50 / 75 / 100") survive verbatim: which third is the base is not
 * something this file knows.
 */
function scaleRangeText(range: string | undefined, state: ItemUpgradeState): string | undefined {
  if (range === undefined || !WHOLE_NUMBER.test(range.trim())) return range
  return String(scaleRange(Number(range.trim()), state))
}
const WHOLE_NUMBER = /^[0-9]+$/

/**
 * A weapon that gains Accuracy: damage, a delay, and a PRIMARY, SECONDARY or RANGE slot. Ammo is not
 * one (the owner's +7 arrows show no Accuracy, tests/itemElementalDamage.test.mts); a bow is
 * (2026-10-28: Windstriker +10, RANGE, reads `Accuracy: +25%` and its page states none).
 */
const isMeleeWeapon = (block: ItemStatBlock): boolean => (block.dmg ?? 0) > 0 && block.atkDelay !== undefined && /\b(PRIMARY|SECONDARY|RANGE)\b/i.test(block.slot ?? '')

/** The stats with an upgraded melee weapon's `Accuracy: +X%` after them; an item stating its own keeps it. */
function withWeaponAccuracy(block: ItemStatBlock, stats: ItemStat[], state: ItemUpgradeState): ItemStat[] {
  const pct = weaponAccuracy(state)
  if (pct === 0 || !isMeleeWeapon(block) || stats.some((st) => normalizeStatKey(st.key) === 'ACCURACY')) return stats
  return [...stats, { key: 'Accuracy', value: `+${String(pct)}%` }]
}

// ---- the API --------------------------------------------------------------------

/**
 * The same item at `state`. Returns a NEW block; the input is never mutated.
 *
 * DELAY never scales, which is the whole reason a weapon's damage RATIO improves: the ratio
 * a caller draws is `damageRatio(scaled.dmg, scaled.atkDelay)` — scaled DMG over the BASE
 * delay — rendered `.toFixed(2)`, exactly as the item window does (Thelvorn at tier 2 + 3/4
 * is 25/26 = 0.9615… → "0.96"). `toFixed` is round-half-away-from-zero on the decimal
 * representation, which is the same direction as `excelRound`; no separate helper is needed.
 *
 * Everything the reference leaves alone is COPIED, not recomputed: flags, slot, class/race,
 * skill, Dmg Bon, Size, effects, exaltation sockets and `extras`. BACKSTAB scales and an upgraded
 * WEAPON gains an `Accuracy` line, both read off the game (`scaleBackstab`, `weaponAccuracy`).
 */
/**
 * The scaled lines the window draws: a penalty that shrank to 0 has no line (the owner's Tainted Shield of Blessed
 * Faith, 2026-12-17: page CHA -5, the +4 window reads Charisma -1, the +5 window has no Charisma line). `scaled[i]` is
 * `source[i]` scaled.
 */
function shownLines(source: readonly ItemStat[], scaled: ItemStat[]): ItemStat[] {
  return scaled.filter((x, i) => !((statNumber(source[i].value) ?? 0) < 0 && statNumber(x.value) === 0))
}

export function scaleStatBlock(block: ItemStatBlock, state: ItemUpgradeState): ItemStatBlock {
  // An item that cannot be leveled up (shared/itemNotUpgradeable.ts) reads its base numbers at any state.
  const s = normalizeUpgradeState(block.notUpgradeable === true ? ITEM_UPGRADE_BASE : state)
  const grow = block.penaltiesGrow === true
  // Ammunition's stats read the empty slot's state; only its Void reads the amplified one (+11 header, AMMO).
  const st = amplifiedStatState(s, isAmmoOnly(block.slot))
  const saves = shownLines(block.saves, block.saves.map((sv) => scaleStat(sv, st, grow)))
  const statesVoid = block.saves.some((sv) => normalizeStatKey(sv.key) === 'SV_VOID')
  const voidSave = statesVoid ? undefined : voidSaveAt(synthesizesVoidSave(block, s), s)
  if (voidSave !== undefined) saves.push({ key: 'SV VOID', value: `+${String(voidSave)}` })
  // An amplified +11 adds its share on top of each rule (`amplification`, +11 header); 0 everywhere else.
  const amp = (key: string, base: number): number => amplification(key, base, st, grow)

  return {
    ...block,
    stats: withWeaponAccuracy(block, shownLines(block.stats, block.stats.map((x) => scaleStat(x, st, grow))), s),
    saves,
    ...(block.ac === undefined ? {} : { ac: scalePrimary(block.ac, s, grow) + amp('AC', block.ac) }),
    ...(block.dmg === undefined ? {} : { dmg: scaleDamage(block.dmg, s) + amp('DMG', block.dmg) }),
    ...(block.backstab === undefined ? {} : { backstab: scaleBackstab(block.backstab, s) + amp('BACKSTAB', block.backstab) }),
    weight: scaleWeightText(block.weight, s),
    ...(block.range === undefined ? {} : { range: scaleRangeText(block.range, s) }),
    flags: [...block.flags],
    effects: [...block.effects],
    exaltationSlots: [...block.exaltationSlots],
    extras: [...block.extras]
  }
}
