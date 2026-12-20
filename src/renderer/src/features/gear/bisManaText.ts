// gear/bisManaText.ts: THE WORDS FOR THE TWO MANA STATS on the Best in slot tab (owner, 2026-12-16: "let's split Mana (with
// INT/WIS) into two options: Mana(with INT) and Mana(with WIS)"; `planner/tierChips.ts`), and for which of the two gives the
// mana when the classes cast from both (owner, the same day; `planner/manaStat.ts`). Pure, read by `bisText.ts`.

import { MANA_CHIPS, chipLabel, isManaChip, laneOf, lowerMana, type ManaChip, type ScoredChip, type TierBoard } from '../../../../shared/planner/tierChips'
import type { ManaVerdict } from '../../../../shared/planner/bisMana'
import type { GearRow, GearStatKey } from '../../../../shared/planner/gear'
import { otherMana } from '../../../../shared/planner/manaStat'
import type { ManaStat } from '../../../../shared/planner/roleWeights'
import type { Conversions } from '../../../../shared/planner/tierWeights'

/** The attribute a Mana chip counts. */
export const manaAttribute = (chip: ManaChip): ManaStat => (chip === 'MANA_INT' ? 'INT' : 'WIS')

const perPointOf = (chip: ManaChip, conv: Conversions): number => (chip === 'MANA_INT' ? conv.manaPerInt : conv.manaPerWis)

/**
 * `WIS 15`: the attribute inside a Mana term, only the one that gives mana (`gives`; null = none does). With `gives` not
 * said, the chip's own, both while the two Mana chips are one stat.
 */
export function manaParts(stats: GearRow['stats'], chip: ScoredChip, gives?: ManaStat | null): string[] {
  const inside = chip === 'MANA' ? (['WIS', 'INT'] as const) : isManaChip(chip) ? [manaAttribute(chip)] : []
  return inside.filter((a) => gives === undefined || a === gives).flatMap((a) => (stats[a] === undefined ? [] : [`${a} ${String(stats[a])}`]))
}

/** "Your WIS is higher (430 to 272), so INT gives no mana.": the rule on this character; the numbers when the totals are handed in. */
export function higherText(stat: ManaStat, totals?: ManaVerdict['totals']): string {
  const other = otherMana(stat)
  if (totals === undefined) return `Your ${stat} is higher, so ${other} gives no mana.`
  const [high, low] = [totals[stat], totals[other]].map((n) => String(Math.round(n)))
  return high === low ? `Your INT and WIS are both ${high}: only one gives mana.` : `Your ${stat} is higher (${high} to ${low}), so ${other} gives no mana.`
}

const SIDES_WHY = 'Your whole character counts: gear, race, classes, Innate Eminence and the counted buffs.'

/** The board's line for classes that cast from both: which attribute gives the mana; `warn` when the one it gives none is the only Mana stat in a tier. */
export function manaBoardNote(board: TierBoard, mana: ManaVerdict | undefined): { text: string; why: string; warn: boolean } | undefined {
  if (mana === undefined || laneOf(board, 'MANA') === 'Off') return undefined
  return { text: higherText(mana.stat, mana.totals), why: SIDES_WHY, warn: board[`MANA_${mana.stat}`] === 'Off' }
}

/** The hover of a Mana chip whose attribute gives these classes no mana: what is left of it. */
export function noManaText(chip: ScoredChip, conv: Conversions): string | undefined {
  if (!isManaChip(chip) || perPointOf(chip, conv) > 0) return undefined
  const attribute = manaAttribute(chip)
  if (conv.idle?.stat === attribute) return `${higherText(otherMana(attribute))} This counts an item's plain Mana only.`
  return `Your classes get no mana from ${attribute}: this counts an item's plain Mana only.`
}

/** A Mana chip's menu: its own attribute, and that plain Mana counts once. `source` credits the client's own table. */
export function manaHint(chip: ManaChip, conv: Conversions, source: string): string {
  const attribute = manaAttribute(chip)
  const own = noManaText(chip, conv) ?? `Plain Mana, and ${perPointOf(chip, conv).toFixed(1)} mana a point of ${attribute} (the stat between 100 and 200). ${attribute} does nothing else for damage.${conv.idle === undefined ? '' : ` ${higherText(attribute)}`}${source}`
  const once = conv.idle === undefined ? 'With both Mana stats in a tier, plain Mana counts once, at the higher one; the other adds only its attribute.' : 'With both Mana stats in a tier, plain Mana counts once, at the higher tier.'
  return `${own} ${once} A cap or target is on all your Mana.`
}

/** The same for both chips in one lane, where the hover shows one Mana row. */
export function bothManaHint(conv: Conversions, source: string): string {
  const p = [conv.manaPerWis > 0 ? `WIS ${conv.manaPerWis.toFixed(1)}` : '', conv.manaPerInt > 0 ? `INT ${conv.manaPerInt.toFixed(1)}` : ''].filter((s) => s !== '')
  return p.length > 0
    ? `Includes ${p.join(' and ')} mana a point (the stat between 100 and 200). INT and WIS do nothing else for damage.${conv.idle === undefined ? '' : ` ${higherText(otherMana(conv.idle.stat))}`}${source}`
    : 'No picked class gets mana from INT or WIS.'
}

/** The Mana chips in a lane; both with neither in one. */
function placedMana(board: TierBoard): readonly ManaChip[] {
  const placed = MANA_CHIPS.filter((c) => board[c] !== 'Off')
  return placed.length === 0 ? MANA_CHIPS : placed
}

/** Which attribute gives the mana on the best gear, and on what is worn (its own totals, its own answer). */
export interface ManaSides {
  best: ManaVerdict
  worn?: ManaVerdict
}

/** The item stats the board's Mana is made of; both attributes with no board, only the one that gives mana when `mana` says which. */
export function manaStats(board: TierBoard | undefined, mana?: ManaSides): readonly GearStatKey[] {
  const placed = board === undefined ? MANA_CHIPS : placedMana(board)
  return ['MP', ...(['WIS', 'INT'] as const).filter((a) => placed.includes(`MANA_${a}`) && (mana === undefined || mana.best.stat === a))]
}

/** The lanes when the two chips differ. */
function lanesText(board: TierBoard): string | undefined {
  const placed = placedMana(board)
  if (placed.length === 1 || lowerMana(board) === undefined) return undefined
  const lanes = placed.map((c) => `${chipLabel(c)} is in ${board[c]}`).join(', ')
  return `All the Mana together. ${lanes}; plain Mana counts once, in ${laneOf(board, 'MANA')}.`
}

/** The Mana row where only the higher attribute gives mana: it is named, with why under it. */
function oneSideRow(board: TierBoard, { best, worn }: ManaSides): { label: string; labelWhy: string; labelNote: string } {
  const counted = board[`MANA_${best.stat}`] !== 'Off'
  const note = higherText(best.stat, best.totals)
  const wornNote = worn === undefined || worn.stat === best.stat ? '' : ` In what you wear ${worn.stat} is higher (${String(Math.round(worn.totals[worn.stat]))}), so the Worn column counts ${worn.stat}.`
  const lanes = lanesText(board)
  return { label: counted ? chipLabel(`MANA_${best.stat}`) : 'Mana (plain only)', labelWhy: `${SIDES_WHY}${wornNote}${lanes === undefined ? '' : ` ${lanes}`}`, labelNote: note }
}

/** The Mana row of the totals: one row, one total, one target; its hover says the lanes when the two chips differ. */
export function manaRowName(board: TierBoard, mana?: ManaSides): { label: string; labelWhy?: string; labelNote?: string } {
  if (mana !== undefined) return oneSideRow(board, mana)
  const placed = placedMana(board)
  const labelWhy = lanesText(board)
  return { label: chipLabel(placed.length === 1 ? placed[0] : 'MANA'), ...(labelWhy === undefined ? {} : { labelWhy }) }
}
