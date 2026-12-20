// gear/gearCompare.ts — THE COMPARISON (JOS-338): this item, against what is on your body right
// now, in the slots this item would go in.
//
// WHAT THE TAB WAS MISSING. Phase 4 (JOS-285) taught the table to say whether you OWN a candidate;
// it never said what the candidate would REPLACE. "AC 20" is a fact about an item and no help at
// all until it is read beside the 32 already on your chest — and this app is the only thing that
// can put the two numbers side by side, because one of them comes from the player's own
// `/outputfile inventory` dump.
//
// PURE AND NODE-TESTED (`tests/gearCompare.test.mts`), the `gearOwnership.ts` precedent, and for
// the same two reasons: relative value imports so the node runner can drive it with no bundler,
// and every WORD this feature puts on screen decided here rather than inside a component. The card
// (`GearCompareCard.tsx`) owns where a line goes; this file owns what it says.
//
// ---------------------------------------------------------------------------
// THE THREE DECISIONS THIS FILE MAKES
// ---------------------------------------------------------------------------
//
// 1. THE JOIN IS CELL-BY-CELL, NOT SLOT-BY-SLOT. An item states SLOTS (`EquipSlot`, the wiki
//    vocabulary — 'EAR'); a character has CELLS (`PlanSlotId` — 'EAR' and 'EAR2', JOS-67), and the
//    dump is the witness that says there are two of them. So an earring is compared against BOTH
//    ears and a one-hander that states PRIMARY and SECONDARY is compared against both hands. The
//    cells come from `cellsForSlot`, which is the planner's own answer to "where does a FINGER item
//    go" — never a second table here (law 12: cross-source renames are knowledge, and that one is
//    already written down in shared/planner/inventorySlots.ts).
//
//    DEDUPED, IN THE ITEM'S OWN SLOT ORDER. A corpus row may state a slot twice, and two different
//    slots can never share a cell, so one `Set` over the cells is the whole of the dedupe. The order
//    is the ITEM's (PRIMARY before SECONDARY because its page says so) rather than the board's,
//    because the card is read as a sentence about this item.
//
// 2. AN EMPTY CELL IS AN ANSWER, NOT A GAP. The client prints every equipment location it has,
//    filled or not (`Ammo  Empty` is a real line in the committed 295-line dump), and
//    `equippedHosts` drops the empty ones — so a cell with no host is the dump SAYING that place is
//    bare. The card draws it as "nothing equipped", which is the most useful thing a gear planner
//    can tell you: that upgrade costs you nothing. What it never does is draw that sentence when
//    there is NO dump — that is "we cannot see your body", a different statement, and the card
//    answers it with the command instead (law 1).
//
// 3. THE ANY-CELLS ARE NOT COMPARED, AND THAT IS A DECISION RATHER THAN AN OVERSIGHT. A character
//    has two `Any Slot` places (JOS-104) and the owner's own dump wears two CHEST items in them. A
//    cell that constrains no slot is not "the slot this item occupies", so including it would put a
//    breastplate under a hovered RING as if it were the thing being replaced. `cellsForSlot`
//    already declines to return them, so this file inherits the refusal rather than restating it.
//    The cost is honest and stated here: an any-slot item is invisible to this card.
//
// ---------------------------------------------------------------------------
// THE TABLE (owner, 2026-12-12: "use the same one we have built on the gear best in slot")
// ---------------------------------------------------------------------------
//
// The hover draws Best in slot's compare table (BisParts `CompareTable`): Worn, this item, Diff, left
// to right. Its rows are `gearCompareRows`: every stat either item states, in the Gear table's column
// order and header words, values in the table's own spelling (`statText`), the Diff in Best in slot's
// (`writtenDiffText`). BOTH items are read at the slider's tier, as Best in slot reads them
// (`wornCell`: the worn copy's own Amplification, from the dump); the worn copy's real tier is in its
// name and in the slider note's hover. A missing stat reads 0 in the table, as on Best in slot.
// This replaced the two-card pair and its base-to-base swap lines.

import { ITEM_MERGE_MAX_TIER } from '../../../../shared/itemStats'
import { isAmplified, percentLabel, withAmplification, type ItemUpgradeState } from '../../../../shared/itemUpgrade'
import { GEAR_PERCENT_STAT_KEYS, GEAR_STAT_KEYS, isGearStatKey, type GearRow, type GearStatKey, type GearStats } from '../../../../shared/planner/gear'
import { gearRatio, scaleGearRow } from '../../../../shared/planner/gearScale'
import { withWornSocket } from '../../../../shared/planner/wornEffect'
import { itemTierKey } from '../../../../shared/itemStats'
import { handsRatio, type OffHand, type Swing } from '../../../../shared/planner/meleeModel'
import { effectiveHands, handSwingRow, handsWeaponLabel } from '../../../../shared/planner/handsWeapon'
import type { PlannerInventoryHost } from '../../../../shared/planner/inventorySlots'
import { gearHandedness } from '../../../../shared/planner/roleWeights'
import { cellsForSlot, planSlotLabel, type EquipSlot, type PlanSlotId } from '../../../../shared/planner/types'
import { outputAgeLabel } from '../../lib/outputFreshness'
import type { StatPair } from './BisParts'
import { offHandText, plusHead, plusNote, writtenDiffText } from './bisText'
import { PICKABLE_COLUMNS, statText } from './gearColumns'
import { headerLabel } from './gearHeaders'

// ---- what is worn where ----------------------------------------------------------------------

/** cell → the item the dump names in it. A cell that is absent is a cell the dump says is bare. */
export type EquippedIndex = ReadonlyMap<PlanSlotId, PlannerInventoryHost>

/**
 * The dump's hosts, keyed by the cell they fill.
 *
 * `equippedHosts` already assigns one host per cell (it is what decides which earring is the second
 * one, in the client's own file order), so the FIRST writer of a cell wins here and a second would
 * be a dump this app cannot place — the same "drop it" answer `equippedHosts` gives a third ring.
 */
export function equippedIndex(hosts: readonly PlannerInventoryHost[]): EquippedIndex {
  const out = new Map<PlanSlotId, PlannerInventoryHost>()
  for (const host of hosts) if (!out.has(host.slot)) out.set(host.slot, host)
  return out
}

/** One place this item could go, and what is in it right now. */
export interface EquippedCell {
  cell: PlanSlotId
  /** `planSlotLabel` — `FINGER 1` / `FINGER 2`, `PRIMARY`. The card never spells a cell itself. */
  label: string
  /** what the dump names there; `null` is the dump saying that place is empty (decision 2) */
  host: PlannerInventoryHost | null
}

/**
 * Every cell this item's slots occupy, deduped, in the item's own slot order — see decision 1.
 *
 * The index being EMPTY is not the same question as an item having no slots: a character with no
 * dump has an empty index, and the caller (which knows whether a dump exists at all) is what turns
 * that into either "nothing equipped there" or the command hint.
 */
export function equippedCells(index: EquippedIndex, slots: readonly EquipSlot[]): EquippedCell[] {
  const seen = new Set<PlanSlotId>()
  const out: EquippedCell[] = []
  for (const slot of slots) {
    for (const cell of cellsForSlot(slot)) {
      if (seen.has(cell)) continue
      seen.add(cell)
      out.push({ cell, label: planSlotLabel(cell), host: index.get(cell) ?? null })
    }
  }
  return out
}

// ---- the worn copy, at the slider ---------------------------------------------------------

/** What the dump says is worn in a cell: the name and tier as worn, and the item data's row (at the slider) when it knows it. */
export interface WornCell {
  name: string
  tier?: number
  /** its +11 Amplification slot holds an exaltation (the dump): its row is read amplified */
  amplified?: boolean
  row?: GearRow
}

/**
 * A worn copy at the slider's state, as the candidates are: like for like (the worn +N is still named). Its
 * Amplification is its own: amplified at +11 when the dump says the slot is filled, whatever the box says.
 */
export function wornCell(host: PlannerInventoryHost, byKey: ReadonlyMap<string, GearRow>, state: ItemUpgradeState): WornCell {
  const base = byKey.get(host.key)
  const amplified = host.amplified === true
  // Its Worn socket as the dump states it: a worn exaltation's effect counts on it, an emptied socket gives none (`wornEffect.ts`).
  const exaltation = host.wornSocket === undefined ? undefined : host.wornSocket === null ? null : (byKey.get(itemTierKey(host.wornSocket)) ?? { worn: { name: host.wornSocket } })
  const row = base === undefined ? undefined : withWornSocket(scaleGearRow(base, withAmplification(state, amplified)), exaltation)
  return { name: host.name, tier: host.tier, ...(amplified ? { amplified } : {}), row }
}

/** `Thelvorn, Blade of Light +5`, `Ring +11 (amplified)`: a worn copy's name, its tier when past base. */
export function wornName(worn: Pick<WornCell, 'name' | 'tier' | 'amplified'>): string {
  return `${worn.name}${worn.tier === undefined || worn.tier === 0 ? '' : ` +${String(worn.tier)}`}${worn.amplified === true ? ' (amplified)' : ''}`
}

/** The hovered item's line, `Bo Staff of Trorsmang (amplified)` when the slider reads it amplified (Tier 11, the box ticked), as the worn line says it. */
export function thisItemName(name: string, state: ItemUpgradeState): string {
  return wornName({ name, ...(isAmplified(state) ? { amplified: true } : {}) })
}

// ---- the rows ------------------------------------------------------------------------------

/** The keys the hover compares: the stats and the weapon ratio, in the Gear table's column order (the derived scores left out). */
export const COMPARE_KEYS: readonly CompareKey[] = PICKABLE_COLUMNS.filter((k): k is CompareKey => k === 'RATIO' || isGearStatKey(k))

export type CompareKey = GearStatKey | 'RATIO'

/** One stat key as each side states it (or does not): what `compareDirection` reads. */
export interface StatCompare {
  key: CompareKey
  /** the hovered item's value; absent when it states none */
  item?: number
  /** the worn item's value; absent when it states none, or nothing is worn */
  equipped?: number
}

function valueOf(stats: GearStats, key: CompareKey): number | undefined {
  return key === 'RATIO' ? gearRatio(stats) : stats[key]
}

/** The Diff's decimals and unit: the two non-integer keys keep theirs, a percent key its `%`. */
function diffForm(key: CompareKey): { places: number; unit: string } {
  return { places: key === 'RATIO' ? 2 : key === 'WEIGHT' ? 1 : 0, unit: (GEAR_PERCENT_STAT_KEYS as readonly string[]).includes(key) ? '%' : '' }
}

/**
 * The hover's table rows: every stat either side states, Worn against this item, the Diff signed and coloured
 * by which side is BETTER (`compareDirection`: Delay and Weight run the other way, a penalty is a loss).
 * `worn` undefined is nothing worn (or no dump): every worn cell reads 0.
 */
export function gearCompareRows(item: GearStats, worn: GearStats | undefined): StatPair[] {
  const out: StatPair[] = []
  for (const key of COMPARE_KEYS) {
    const mine = valueOf(item, key)
    const theirs = worn === undefined ? undefined : valueOf(worn, key)
    if (mine === undefined && theirs === undefined) continue
    const diff = writtenDiffText(mine ?? 0, theirs ?? 0, diffForm(key))
    const better = compareDirection({ key, item: mine, equipped: theirs }) === 'gain'
    out.push({
      chip: key,
      label: headerLabel(key),
      best: mine === undefined ? '-' : statText(mine, key),
      worn: theirs === undefined ? '-' : statText(theirs, key),
      diff,
      ahead: diff === '=' ? 'same' : better ? 'best' : 'worn'
    })
  }
  return out
}

/** Which way the swap moves a key: equipping the hovered item GAINS it or LOSES it. */
export type SwapDirection = 'gain' | 'loss'

/** The two keys where MORE is WORSE: delay divides damage (`damageRatio`), and weight "is a COST,
 *  not worth" (roleWeights' own census). Direction flips for them; nothing else is editorialized. */
const LOWER_IS_BETTER: ReadonlySet<CompareKey> = new Set<CompareKey>(['DELAY', 'WEIGHT'])

/** Of those two, the one whose mere PRESENCE is a cost. A DELAY stated on one side only is the
 *  weapon itself arriving or leaving (a shield hovered over a worn off-hand weapon), so it reads
 *  the way that weapon's DMG beside it does; only weight flips when one side is silent. */
const PRESENCE_IS_COST: ReadonlySet<CompareKey> = new Set<CompareKey>(['WEIGHT'])

export function compareDirection(entry: StatCompare): SwapDirection {
  if (entry.item === undefined || entry.equipped === undefined) {
    const arriving = entry.item !== undefined
    // The one value stated says whether having the line is good: a penalty (`INT -200`) is a cost, so
    // it is a loss when it arrives and a gain when it leaves (owner, 2026-12-12, Rod of Annihilation).
    const worthHaving = (entry.item ?? entry.equipped ?? 0) >= 0 === !PRESENCE_IS_COST.has(entry.key)
    return arriving === worthHaving ? 'gain' : 'loss'
  }
  return entry.item > entry.equipped === !LOWER_IS_BETTER.has(entry.key) ? 'gain' : 'loss'
}

// ---- the places a row could go ------------------------------------------------------------

/** The weapon block a two-hander is weighed against: the main hand's alone (an off-hand weapon's DMG does not add to it). */
const WEAPON_KEYS: ReadonlySet<GearStatKey> = new Set<GearStatKey>(['DMG', 'DELAY', 'DMG_BONUS', 'BACKSTAB', 'RANGE'])

/** What both hands give: the stats summed (haste the higher, it does not stack), the weapon block the main hand's. */
export function bothHands(main: GearStats | undefined, off: GearStats | undefined): GearStats {
  const out: Partial<Record<GearStatKey, number>> = {}
  for (const key of GEAR_STAT_KEYS) {
    const a = main?.[key]
    const b = WEAPON_KEYS.has(key) ? undefined : off?.[key]
    if (a === undefined && b === undefined) continue
    out[key] = key === 'HASTE' ? Math.max(a ?? 0, b ?? 0) : (a ?? 0) + (b ?? 0)
  }
  return out
}

/** The Both hands row's key: not a stat, so never a Gear table column. */
export const BOTH_HANDS_KEY = 'BOTH_HANDS'
export const BOTH_HANDS_LABEL = 'Both hands'

const ratioText = (v: number): string => v.toFixed(2)

/**
 * THE BOTH HANDS ROW (owner, 2026-12-12, Bo Staff of Trorsmang against two Wu's Fists): a two-hander also
 * takes the off hand's swings, which Ratio (the main hand's, as the item window reads) does not show. Worn is
 * the main hand's DMG/delay with its damage bonus plus the off hand's DMG/delay x its weight; this item is
 * the two-hander's with its bonus (`meleeModel.handsRatio`, the model Best in slot ranks by). Only when the
 * off hand counts: a weapon there and a class on the board that dual wields; otherwise Ratio says it all.
 */
export function bothHandsRow(item: GearStats, main: GearStats | undefined, off: GearStats | undefined, offHand: OffHand | undefined): StatPair | undefined {
  if (offHand === undefined) return undefined
  const swing = (s: GearStats | undefined): Swing | undefined => (s === undefined ? undefined : { dmg: s.DMG, delay: s.DELAY })
  const worn = handsRatio({ main: swing(main), off: swing(off) }, '1h', offHand.level, offHand.weight)
  if (!(worn.off > 0)) return undefined
  const mine = handsRatio({ main: swing(item) }, '2h', offHand.level)
  const diff = writtenDiffText(mine.total, worn.total, { places: 2 })
  return {
    chip: BOTH_HANDS_KEY,
    label: BOTH_HANDS_LABEL,
    best: ratioText(mine.total),
    worn: ratioText(worn.total),
    diff,
    ahead: diff === '=' ? 'same' : mine.total > worn.total ? 'best' : 'worn',
    title: bothHandsTitle(worn, mine, offHand)
  }
}

/** The row's hover: what each side adds up to, then which off-hand chance was used and where it came from (`offHandText`). */
function bothHandsTitle(worn: ReturnType<typeof handsRatio>, mine: ReturnType<typeof handsRatio>, offHand: OffHand): string {
  const side = (h: ReturnType<typeof handsRatio>): string => `${ratioText(h.main)} + ${ratioText(h.bonus)} damage bonus`
  return `Damage per delay of both hands (eqlwiki's Dual Wield model). Worn: main hand ${side(worn)}, off hand ${ratioText(worn.offPlain)} x ${String(Math.round(offHand.weight * 100))}% = ${ratioText(worn.off)}. This item: ${side(mine)}. ${offHandText(offHand)}`
}

/** One place the dump says is worn (or bare), with the copy in it read at the slider. */
export interface WornPlace extends EquippedCell {
  worn?: WornCell
  /** a bare hand that swings the weapon worn in Hands (Celestial Fists; planner/handsWeapon.ts): that worn copy */
  fromHands?: WornCell
}

/** What a place's worn side reads: its worn copy, or for a bare hand the Hands weapon's swing (its DMG and delay alone: its other stats stay worn whatever the hand holds), or nothing. */
function placeStats(place: WornPlace): GearStats | undefined {
  if (place.worn !== undefined) return place.worn.row?.stats
  return place.fromHands?.row === undefined ? undefined : handSwingRow(place.fromHands.row).stats
}

/**
 * A BARE HAND SWINGS THE WEAPON WORN IN HANDS (Malkil, 2026-12-18; `handsWeapon.effectiveHands`): the worn Hands copy
 * when `cell` is a bare, open hand (no two-hander in the main hand) and Hands holds a weapon. `wornAt` reads what is worn
 * in a cell. The Gear hover and the Best in slot hover both ask it.
 */
export function handsSwingWorn(cell: PlanSlotId, wornAt: (cell: PlanSlotId) => WornCell | undefined): WornCell | undefined {
  if ((cell !== 'PRIMARY' && cell !== 'SECONDARY') || wornAt(cell) !== undefined) return undefined
  const hands = wornAt('HANDS')
  if (hands === undefined) return undefined
  const eff = effectiveHands({ primary: cell === 'SECONDARY' ? wornAt('PRIMARY')?.row : undefined, hands: hands.row })
  return (cell === 'PRIMARY' ? eff.primary : eff.secondary).from === 'hands' ? hands : undefined
}

/** `handsSwingWorn` over the dump's hosts, each read at the slider. */
function handsFor(cell: PlanSlotId, data: CompareInputs): WornCell | undefined {
  return handsSwingWorn(cell, (at) => {
    const host = data.equipped.get(at)
    return host === undefined ? undefined : wornCell(host, data.byKey, data.state)
  })
}

/** One way the hovered item could go on: one place, or both hands for a two-hander; and its table. */
export interface CompareChoice {
  places: WornPlace[]
  /** the hovered item is the one worn here: no table, the hover says so */
  same: boolean
  /** a worn copy the item data has no numbers for: no table, the hover says so */
  unknown: boolean
  /** a two-hander, weighed against both hands */
  twoHand: boolean
  rows: StatPair[]
}

/** The caption's lead word over one place's table, when the item could go in more than one place. */
export const IN_PLACE_OF = 'In place of'

/**
 * THE PER-PLACE CAPTION (owner, 2026-12-12, a whip over two Wu's Fists: "why not just say the item directly at
 * the spot, instead of saying primary and secondary"): the worn copy the table replaces, as its Worn line said
 * it (`wornName`, tier and "(amplified)"), or `nothing` for a bare place; then the place, short, because both
 * hands often hold the same item (`Primary`, `Finger 1`: `planSlotLabel` in sentence case).
 */
export function placeCaption(place: WornPlace): { name: string; slot: string } {
  const slot = place.label.charAt(0) + place.label.slice(1).toLowerCase()
  const bare = place.fromHands === undefined ? 'nothing' : handsWeaponLabel(wornName(place.fromHands))
  return { name: place.worn === undefined ? bare : wornName(place.worn), slot: ` · ${slot}` }
}

/** What the choices are worked out from: the Gear tab's `GearCompareData`. */
export interface CompareInputs {
  equipped: EquippedIndex
  byKey: ReadonlyMap<string, GearRow>
  state: ItemUpgradeState
  hasDump: boolean
  ready: boolean
  /** the Best in slot board's off hand (classes, level, Ambidexterity, logged skills): a two-hander's Both hands row; absent, no row */
  offHand?: OffHand
}

/**
 * Each way the hovered item could go on, in the item's slot order (decision 1). A two-hander is ONE choice
 * against both hands (it closes the off hand); a ring or a one-hander that states both hands is one choice
 * per place. Before the first read, with no dump, or with no place to go: no choice (the caller draws the
 * item against nothing).
 */
export function compareChoices(row: GearRow, data: CompareInputs): CompareChoice[] {
  if (!data.ready || !data.hasDump) return []
  const cells = equippedCells(data.equipped, row.slots)
  const place = (cell: EquippedCell): WornPlace => {
    if (cell.host !== null) return { ...cell, worn: wornCell(cell.host, data.byKey, data.state) }
    const fromHands = handsFor(cell.cell, data)
    return fromHands === undefined ? cell : { ...cell, fromHands }
  }
  if (gearHandedness(row.skill) === '2h' && cells.some((c) => c.cell === 'PRIMARY')) {
    const hands = equippedCells(data.equipped, ['PRIMARY', 'SECONDARY']).map(place)
    return [choiceOf(row, hands, true, data.offHand)]
  }
  return cells.map((c) => choiceOf(row, [place(c)], false))
}

/** What an item in the Ammo slot still counts: its DMG, which a bow in Range fires with (`bisArrows.ts`). */
function ammoStats(stats: GearRow['stats']): GearRow['stats'] {
  return stats.DMG === undefined ? {} : { DMG: stats.DMG }
}

/** `offHand`: the board's, for a two-hander's Both hands row. */
function choiceOf(row: GearRow, places: WornPlace[], twoHand: boolean, offHand?: OffHand): CompareChoice {
  const unknown = places.some((p) => p.worn !== undefined && p.worn.row === undefined)
  const same = !twoHand && places[0]?.host?.key === row.key
  if (unknown || same) return { places, same, unknown, twoHand, rows: [] }
  const stats = places.map(placeStats)
  // In Ammo an item gives no stats (owner, 2026-12-13): the table reads an arrow's DMG only, which feeds the bow.
  if (!twoHand && places[0]?.cell === 'AMMO') return { places, same, unknown, twoHand, rows: gearCompareRows(ammoStats(row.stats), stats[0] === undefined ? undefined : ammoStats(stats[0])) }
  if (!twoHand) return { places, same, unknown, twoHand, rows: gearCompareRows(row.stats, stats[0]) }
  const rows = gearCompareRows(row.stats, bothHands(stats[0], stats[1]))
  // The Both hands row right under Ratio (or last when neither states one).
  const hands = bothHandsRow(row.stats, stats[0], stats[1], offHand)
  if (hands !== undefined) {
    const at = rows.findIndex((r) => r.chip === 'RATIO')
    rows.splice(at < 0 ? rows.length : at + 1, 0, hands)
  }
  return { places, same, unknown, twoHand, rows }
}

// ---- the notes -----------------------------------------------------------------------------

/** On screen under a two-hander's table; the full words are its hover title. */
export const TWO_HAND_NOTE = 'A two-hander takes both hands'
export const TWO_HAND_TITLE = "A two-hander takes both hands: the Worn column adds up both hands' stats (haste the higher one); DMG, Delay and Ratio are the main hand's. Both hands adds the off hand's swings (its hover says how)."

/** The slider line on screen: `Both at +3 (the slider) · 3/8 · +33.3%`; the tiers worn are in its hover (`plusNote`). */
export function sliderText(state: ItemUpgradeState): string {
  const full = state.full
  const denominator = full === 0 || full >= ITEM_MERGE_MAX_TIER ? 0 : 2 ** full
  const fraction = denominator > 0 ? ` · ${String(state.fraction)}/${String(denominator)}` : ''
  return `${plusHead(full, isAmplified(state))}${fraction}${full === 0 ? '' : ` · ${percentLabel(state)}`}`
}

/** The slider line's hover: the tier each worn copy really is, and whose Amplification counts (Best in slot's words). */
export function sliderTitle(state: ItemUpgradeState, choices: readonly CompareChoice[]): string {
  return plusNote(state.full, choices.flatMap((c) => c.places.map((p) => p.worn)), isAmplified(state))
}

/** `Thelvorn, Blade of Light +5` — the worn copy as the dump names it, tier and all. */
export function hostText(host: PlannerInventoryHost): string {
  return host.tier === undefined ? host.name : `${host.name} +${String(host.tier)}${host.amplified === true ? ' (amplified)' : ''}`
}

// ---- when the dump is from -----------------------------------------------------------------

/**
 * THE FRESHNESS LINE (JOS-253's truth, through its own author).
 *
 * `outputAgeLabel` is the ONE place this app spells the age of an `/outputfile` dump, and this card
 * calls it rather than formatting a second copy — the same reason `gearOwnership.ts` refuses to
 * state an age at all. What the card adds is which clock it is: the dump's own mtime, which is when
 * the PLAYER exported, never when this app read it.
 *
 * WHY THE CARD MAY STATE AN AGE WHEN THE OWNED COLUMN MAY NOT (gearOwnership.ts, rule 4). That rule
 * is about two clocks on ONE surface disagreeing, and the surfaces here are not one: the count line
 * is behind the card, out of the reader's eye, and a floating card that says "what you are wearing"
 * without saying how old that claim is would be the exact failure JOS-253 was filed for. So the card
 * states the EXPORT instant and only that; the read instant stays the count line's business, and
 * both come from the same file's mtime.
 */
export function dumpFreshnessText(exportedAt: number | undefined, now?: number): string {
  return `your inventory dump · ${outputAgeLabel(exportedAt, now)}`
}
