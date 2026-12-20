// gear/bisText.ts — WHAT THE BEST IN SLOT TAB SAYS: every word and number on it, pure, so the tests read
// them without a window (plans/2026-11-24-bis-sheet.md "Version 2 design"; mockup v2 is the reference).

import { isGearStatKey, type GearRow, type GearStatKey } from '../../../../shared/planner/gear'
import { boardStats, chipGroup, chipLabel, isManaChip, isRatioChip, isSplitResist, laneOf, lowerMana, scoredChips, MANA_CHIPS, RANKED_TIERS, type BoardStat, type FoldedStat, type ScoredChip, type TierBoard, type TierChip, type TierSetup } from '../../../../shared/planner/tierChips'
import { onBoard, statOnBoard, type ChipValues, type Conversions, type ItemBudget, type TierModel, type TierTerm } from '../../../../shared/planner/tierWeights'
import type { OffHand } from '../../../../shared/planner/meleeModel'
import { planSlotLabel, type PlanSlotId } from '../../../../shared/planner/types'
import type { CapRules } from '../../../../shared/planner/bisCaps'
import { notCountedText, type OutsideStats } from '../../../../shared/planner/statOutside'
import { aimLabel } from '../../../../shared/planner/aimStats'
import { countedAmount, isAttribute, type Attribute, type StatCap } from '../../../../shared/planner/statCaps'
import { ITEM_MERGE_MAX_TIER } from '../../../../shared/itemStats'
import { skillModsText, type SkillMod } from '../../../../shared/planner/skillMod'
import { isSkillModMeasured, skillModScoreText } from '../../../../shared/planner/skillModWorth'
import { skillModPairs, type SkillModPart } from '../../../../shared/planner/bisSkillMods'
import type { GearOwnershipMap } from './gearOwnership'
import { bothManaHint, manaAttribute, manaHint, manaParts, manaRowName, manaStats, type ManaSides } from './bisManaText'
import { mainHandText, offHandText } from './bisWeaponText'

export { mainHandText, offHandText, weaponSkillText } from './bisWeaponText'

/** The reference image's lane colours (sampled, plan "The images"); Off is the app's grey. */
export const LANE_COLOUR: Readonly<Record<string, string>> = {
  S: '#ff7f7f',
  A: '#ffbf7f',
  B: '#ffdf7f',
  C: '#ffff7f',
  D: '#bfff7f',
  F: '#7fff7f',
  Off: '#5a5f6b'
}

/** The lane's dark ink and its tray, from the same image. */
export const LANE_INK = '#1b1c17'
export const LANE_TRAY = '#1a1b16'

/** A chip's value as the board writes it: ratios to two places, haste as a percent, resists as an average. */
export function chipValueText(chip: ScoredChip, v: number): string {
  if (isRatioChip(chip)) return v.toFixed(2)
  if (chip === 'HASTE') return `${String(Math.round(v))}%`
  if (chip === 'RESISTS') return `${v > 0 ? '+' : ''}${v.toFixed(1)} avg`
  const n = Math.round(v)
  return n > 0 ? `+${String(n)}` : String(n)
}

/** The short name, without the "(with STA)" a chip label carries. */
export function shortLabel(chip: ScoredChip): string {
  return chipLabel(chip).replace(/ \(.*\)$/, '')
}

/** A term's or a row's short name: the Mana chip in the lower lane, which counts its attribute alone, is `WIS inside Mana`. */
const countedLabel = (chip: ScoredChip, attributeOnly: boolean | undefined): string => (attributeOnly === true && isManaChip(chip) ? `${manaAttribute(chip)} inside Mana` : shortLabel(chip))

/** A ratio's parts in a reason: `(0.55 + 0.25 damage bonus)` in the main hand, `(0.55 x 52% off hand)` in the off hand. */
function ratioParts(term: Pick<TierTerm, 'ratio'>): string {
  const r = term.ratio
  if (r === undefined) return ''
  if (r.weight < 1) return ` (${r.plain.toFixed(2)} x ${String(Math.round(r.weight * 100))}% off hand)`
  return r.bonus > 0 ? ` (${r.plain.toFixed(2)} + ${r.bonus.toFixed(2)} damage bonus)` : ''
}

/**
 * The Skill mods chip's menu words (owner, 2026-12-13): the Plan tab's estimate, priced at the stand-in stat's
 * own tier on this board (`planner/bisSkillMods.ts`).
 */
const SKILL_MOD_HINT =
  'A combat skill mod counts as points of the stat it stands in for, as on the Plan tab (Offense 5% as 11 Attack, about 5% more melee damage, tested in game; Defense, Dodge, Parry, Block and Riposte as AC; a melee weapon skill as Attack; Archery and Throwing as DEX while Ranged ratio is in a tier; Channeling as Mana, by the attribute your classes cast from; Backstab as Backstab), at that stat\'s own tier. In C it counts exactly that; each tier up or down scales it as it does any stat. Unassigned leaves skill mods out. All but Offense are estimates until tested in game.'

/** A card's note when its score counts skill mods: the Plan hover's words, capitalised. Undefined when none count. */
export function skillModNote(mods: readonly SkillMod[] | undefined): string | undefined {
  if (mods === undefined || mods.length === 0) return undefined
  const text = skillModScoreText(mods)
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** A stand-in's amount: whole points, a tenth below one (0.3 AC is not nothing). */
function amountNumber(v: number): string {
  const a = Math.abs(v)
  return a >= 0.95 ? String(Math.round(a)) : a.toFixed(1)
}

/** What a skill mod counts as, in its stand-in's points: `≈ +1 AC`. */
export function skillModAmountText(amount: number, chip: ScoredChip): string {
  return `\u2248 ${amount < 0 ? '\u2212' : '+'}${amountNumber(amount)} ${shortLabel(chip)}`
}

/** `Block 3%`: a mod as the card names it, before what it counts as. */
const modName = (p: Pick<SkillModPart, 'mod'>): string => `${p.mod.skill} ${String(p.mod.percent)}%`

/**
 * THE CARD'S AND THE RUNNER-UP'S SKILL MOD LINE (owner, 2026-12-14, on a runner-up that said only "skill mods est.":
 * *"i don't see what the skill mod is doing"*): each mod with the stand-in points it counts as at the Skill mods chip's
 * tier, `Block 3% ≈ +1 AC (est.)` (no `est.` on the measured Offense), joined. Undefined when none counts.
 */
export function skillModLabel(parts: readonly SkillModPart[]): string | undefined {
  if (parts.length === 0) return undefined
  return parts.map((p) => `${modName(p)} ${skillModAmountText(p.amount, p.chip)}${isSkillModMeasured(p.mod.skill) ? '' : ' (est.)'}`).join(', ')
}

/** One reason in a cell: `HP +69 (STA 7)`, `Mana +248 (INT 15)` (only the attribute that gives mana, `TierTerm.mana`; `WIS inside Mana +90 (WIS 15)` for a Mana chip in the lower lane), `DEX +9`, `1H ratio 0.80 (0.55 + 0.25 damage bonus)`. */
export function termText(row: Pick<GearRow, 'stats'>, term: Pick<TierTerm, 'chip' | 'stat' | 'value' | 'ratio' | 'counted' | 'mods' | 'attributeOnly' | 'mana'>): string {
  return `${statedText(row, term)}${term.counted === undefined ? '' : `, counts ${String(Math.round(term.counted))}`}`
}

/** The reason without its cap note. */
function statedText(row: Pick<GearRow, 'stats'>, term: Pick<TierTerm, 'chip' | 'stat' | 'value' | 'ratio' | 'mods' | 'attributeOnly' | 'mana'>): string {
  // The Skill mods chip states no number of its own: the mods themselves, marked as an estimate where one is.
  if (term.chip === 'SKILL_MOD') return `${skillModsText(term.mods)}${term.mods?.every((m) => isSkillModMeasured(m.skill)) === true ? '' : ' (estimate)'}`
  // A target's stat stands on its own: `STA +15`, not the HP it gives.
  if (term.stat !== undefined) return `${aimLabel(term.stat)} ${chipValueText(term.chip, term.value)}`
  const base = `${countedLabel(term.chip, term.attributeOnly)} ${chipValueText(term.chip, term.value)}`
  if (isRatioChip(term.chip)) return `${base}${ratioParts(term)}`
  const { STA } = row.stats
  if (term.chip === 'HP' && STA !== undefined && STA !== 0) return `${base} (STA ${String(STA)})`
  const parts = manaParts(row.stats, term.chip, term.mana)
  return parts.length > 0 ? `${base} (${parts.join(', ')})` : base
}

/** After the HP and Mana hints when main read the game's own class table (`hpPools` set): which HP pools count, and the credit. */
const poolWords = (conv: Conversions): readonly [pools: string, source: string] =>
  conv.hpPools === undefined ? ['', ''] : [conv.hpPools.length > 1 ? ` (the two largest HP pools count, ${conv.hpPools.join(' and ')})` : '', " From your EverQuest's own class table (basedata.txt), found through TrioForge."]

/** What a chip's menu explains: how the game turns it into something, for the classes picked. `offHand` words the 1H ratio's off hand. */
export function chipHint(chip: ScoredChip, conv: Conversions, level: number, offHand?: OffHand): string | undefined {
  if (chip === 'HP') return `Includes STA: 1 STA is ${conv.hpPerSta.toFixed(1)} HP for your classes at level ${String(level)}${poolWords(conv)[0]}.${poolWords(conv)[1]}`
  if (chip === 'MANA') return bothManaHint(conv, poolWords(conv)[1])
  if (isManaChip(chip)) return manaHint(chip, conv, poolWords(conv)[1])
  if (chip === 'STR') return 'Melee hit and damage. Does nothing for a bow in Legends.'
  if (chip === 'DEX') return 'Bow damage (archery uses DEX in place of STR), proc rate, ranger archery crits.'
  if (chip === 'AGI') return 'Avoidance up to 200; below 75 it costs AC.'
  if (chip === 'RESISTS') return 'The average of fire, cold, magic, disease and poison. About 6 points is 1% resist.'
  if (chip === 'SKILL_MOD') return SKILL_MOD_HINT
  if (chip === 'HASTE') return 'Haste does not stack: only your highest worn haste counts. A slot is credited only for haste above what your other slots already give. While Haste is in a tier the sheet always keeps one good haste item, at least three quarters of the best haste that can count, unless every class picked is a pure caster (ENC, MAG, NEC, WIZ); in Unassigned it keeps none.'
  return weaponHint(chip, level, offHand)
}

/** The weapon chips' hints: the wiki's damage bonus and off hand (2026-12-12), and why DMG bonus scores nothing. */
function weaponHint(chip: ScoredChip, level: number, offHand: OffHand | undefined): string | undefined {
  if (chip === 'RATIO_RANGED') return "A bow's plain DMG/delay: archery uses the main hand's damage bonus, not the bow's (eqlwiki Game Mechanics). Never counted in an Any slot."
  if (chip === 'RATIO_2H') return `${mainHandText(level)} Never counted in an Any slot.`
  if (chip === 'RATIO_1H') return `${mainHandText(level)}${offHand === undefined ? '' : ` ${offHandText(offHand)}`} Never counted in an Any slot.`
  if (chip === 'DMG_BONUS') return `Not scored: an item page's "Dmg Bon" is the item window's bonus for the viewer's level, which every weapon of that hand and delay gets. The 1H and 2H ratios count the damage bonus for every weapon instead.`
  return undefined
}

/** "A good endgame item carries +6; that much counts as 1 x the lane." */
export function unitText(chip: TierChip, unit: number): string {
  if (chip === 'SKILL_MOD') return 'No unit of its own: a mod counts as points of the stat it stands in for, in that stat\'s unit.'
  if (isSplitResist(chip)) return `Each resist counts a fifth of Resists: ${chipValueText(chip, Number(unit.toPrecision(3)))} counts as 1 x the lane.`
  return `A good endgame item carries ${chipValueText(chip, Number(unit.toPrecision(3)))}; that much counts as 1 x the lane.`
}

export type Tone = 'good' | 'warn' | 'plain'

/**
 * THE BUDGET IS OUR OWN ESTIMATE AND RANKS NOTHING (owner, 2026-11-24: *"Don't use this weird
 * calculation you invented, you can show it but don't use it"*). No public formula exists
 * (agent/MEASURED.md); it is the item's stats in units against the median item of its slot and
 * drop level, shown in the hover only, and the words say so.
 */
export function budgetText(b: ItemBudget | undefined): { text: string; tone: Tone } | undefined {
  if (b === undefined) return undefined
  const pct = Math.round(b.ratio * 100)
  const tone: Tone = pct >= 130 ? 'good' : pct < 80 ? 'warn' : 'plain'
  return { text: `Stat budget estimate: ${String(pct)}% of a typical ${b.band} ${b.slot.toLowerCase()} (our own estimate; it does not change the ranking)`, tone }
}

/** Why an item's haste counted less than it states: only the highest worn haste counts. Undefined when it all counted. */
export function hasteNote(stated: number | undefined, counted: number, otherHaste: number): string | undefined {
  if (stated === undefined || stated <= 0 || counted >= stated) return undefined
  const head = `Haste ${String(Math.round(stated))}%`
  if (otherHaste <= 0) return `${head}: ${String(Math.round(counted))}% counts (the haste cap)`
  return counted > 0
    ? `${head}: only ${String(Math.round(counted))}% counts, another slot gives ${String(Math.round(otherHaste))}% (haste does not stack)`
    : `${head}: does not count, another slot gives ${String(Math.round(otherHaste))}% (haste does not stack)`
}

/** Why AMMO holds this arrow: a bow is in Range, and arrows rank by damage. */
export function arrowText(row: Pick<GearRow, 'stats' | 'elementalDmg'>): string {
  const elemental = row.elementalDmg === undefined || row.elementalDmg === 0 ? '' : `, elemental ${String(row.elementalDmg)} (counts half)`
  return `Arrow for your bow, best damage first: DMG ${String(row.stats.DMG ?? 0)}${elemental}`
}

/** The Diff column: what changes if the best item replaces the worn one. `=` when nothing does. */
export function diffText(d: number, o: { places?: number; unit?: string } = {}): string {
  const size = Math.abs(d).toFixed(o.places ?? 0)
  return Number(size) === 0 ? '=' : `${d > 0 ? '+' : '\u2212'}${size}${o.unit ?? ''}`
}

/** A Diff of two values as they are written (rounded to `places` first), so the column always adds up to what is beside it. */
export function writtenDiffText(best: number, worn: number, o: { places?: number; unit?: string } = {}): string {
  const places = o.places ?? 0
  const shown = (v: number): number => Math.round(v * 10 ** places) / 10 ** places
  return diffText(shown(best) - shown(worn), { places, unit: o.unit })
}

/** A chip's Diff. */
function chipDiffText(chip: StatKey | ScoredChip, best: number, worn: number): string {
  return writtenDiffText(best, worn, { places: chip.startsWith('RATIO_') ? 2 : chip === 'RESISTS' ? 1 : 0, unit: chip === 'HASTE' ? '%' : '' })
}

/** What the slider note needs of a worn copy: its real tier, its Amplification, and whether the item data knows it. */
export interface WornTier {
  tier?: number
  amplified?: boolean
  row?: object
}

/** The tier both items are read at: `Both at +5, amplified (the slider)`. */
export function plusHead(plus: number, amplified = false): string {
  return `Both at +${String(plus)}${amplified ? ', amplified' : ''} (the slider)`
}

/**
 * Which tier the numbers are at, the tier each worn copy really is when that differs, and at +11 whose
 * Amplification counts (the slider's box for the candidate, the dump for a worn copy). One worn copy on the
 * Best in slot hover; one per place on the Gear tab's.
 */
export function plusNote(plus: number, worn: WornTier | undefined | readonly (WornTier | undefined)[], amplified = false): string {
  const list: readonly (WornTier | undefined)[] = isWornList(worn) ? worn : [worn]
  const known = list.filter((w): w is WornTier => w?.row !== undefined)
  const tiers = [...new Set(known.map((w) => w.tier ?? 0).filter((t) => t !== plus))].map((t) => `+${String(t)}`)
  const tier = tiers.length === 0 ? '' : `; you wear yours at ${tiers.join(' and ')}`
  const amps = [...new Set(known.map((w) => ampNote(plus, w, amplified)))].join('')
  return `${plusHead(plus, amplified)}${tier}${amps}.`
}

const isWornList = (w: WornTier | undefined | readonly (WornTier | undefined)[]): w is readonly (WornTier | undefined)[] => Array.isArray(w)

/** At +11, whose Amplification Exaltation counts: the slider's box for the candidate, the dump for the worn copy. */
function ampNote(plus: number, worn: WornTier, amplified: boolean): string {
  if (plus <= ITEM_MERGE_MAX_TIER) return ''
  if (worn.amplified === true) return '; yours is amplified, by the exaltation in its own Amplification slot'
  if (!amplified) return ''
  return (worn.tier ?? 0) > ITEM_MERGE_MAX_TIER ? '; yours has its Amplification slot empty, so it is not amplified' : '; yours is read un-amplified (no Amplification slot below +11)'
}

/** One line of the hover's compare: a stat, the best item's value, the worn item's, the change and who is ahead. */
export interface CompareRow {
  chip: ScoredChip
  label: string
  best: string
  worn: string
  /** best less worn, signed */
  diff: string
  /** which side holds more of it */
  ahead: 'best' | 'worn' | 'same'
  /** the table's row key when `chip` is not one (a skill mod's row) */
  key?: string
  /** a skill mod's row that is an estimate, drawn as one (every skill but Offense) */
  estimate?: boolean
  /** the row's hover */
  title?: string
}

/** One side's percent of a skill: `+3%`, `-` when the item states none. */
function modPercent(side: { percent: number } | undefined): string {
  if (side === undefined) return '-'
  return `${side.percent < 0 ? '' : '+'}${String(side.percent)}%`
}

/**
 * THE HOVER'S SKILL MOD ROWS (owner, 2026-12-14): one per skill either item states, `Block (est.)` (`Offense`, measured), each
 * side's percent and the Diff in stand-in points at the Skill mods chip's tier (`≈ +1 AC`): `skillModParts`' amounts, the score's own.
 */
export function skillModRows(best: readonly SkillModPart[], worn: readonly SkillModPart[]): CompareRow[] {
  return skillModPairs(best, worn).map((pair) => {
    const d = (pair.best?.amount ?? 0) - (pair.worn?.amount ?? 0)
    const same = Math.abs(d) < 0.05
    const measured = isSkillModMeasured(pair.skill)
    const counts = pair.parts.map((p) => `${modName(p)} counts as ${countedText(p.amount)} ${shortLabel(p.chip)}`)
    return {
      chip: 'SKILL_MOD',
      key: `SKILL_MOD:${pair.skill.toLowerCase()}`,
      ...(measured ? { label: pair.skill } : { label: `${pair.skill} (est.)`, estimate: true }),
      best: modPercent(pair.best),
      worn: modPercent(pair.worn),
      diff: same ? '=' : skillModAmountText(d, pair.chip),
      ahead: same ? 'same' : d > 0 ? 'best' : 'worn',
      title: `${measured ? 'Tested in game' : 'Estimate'}: ${[...new Set(counts)].join('; ')}`
    }
  })
}

/**
 * The stats on the board (not Unassigned) that either item states, best lane first. Haste reads the
 * percent each would COUNT in this loadout; ratios are left to `ratioShown`, the caller's
 * does-it-swing-here verdict.
 */
export function compareRows(
  best: ChipValues,
  worn: ChipValues,
  setup: TierSetup,
  /**
   * `ratioShown`: the does-it-swing-here verdict. `best`/`worn`: the two items, so HP and Mana cells carry the `(STA 15)` /
   * `(WIS 24, INT 24)` the cards do. `mods`: each side's skill mods on this board (`skillModParts`), drawn as rows at the
   * Skill mods chip's lane. `mana`: the attribute that gives these classes mana (`TierTerm.mana`).
   */
  items: { ratioShown: (chip: ScoredChip) => boolean; best?: Pick<GearRow, 'stats'>; worn?: Pick<GearRow, 'stats'>; mods?: { best: readonly SkillModPart[]; worn: readonly SkillModPart[] }; mana?: TierTerm['mana'] }
): CompareRow[] {
  const ratioShown = items.ratioShown
  const low = lowerMana(setup.board)
  const [bestOf, wornOf] = [best, worn].map((side) => (c: ScoredChip) => onBoard(side, c, low))
  const chips = scoredChips(setup).filter(
    (c) => laneOf(setup.board, c) !== 'Off' && (bestOf(c) !== undefined || wornOf(c) !== undefined) && (!isRatioChip(c) || ratioShown(c))
  )
  const rank = (c: ScoredChip): number => RANKED_TIERS.indexOf(laneOf(setup.board, c) as never)
  chips.sort((a, b) => rank(a) - rank(b))
  const cell = (item: Pick<GearRow, 'stats'> | undefined, chip: ScoredChip, v: number | undefined): string => {
    if (v === undefined) return '-'
    const value = chipValueText(chip, v)
    if (item === undefined) return value
    // termText is the one place the annotation is worded; what it adds after the plain value is the suffix
    const full = termText(item, { chip, value: v, mana: items.mana })
    const plain = `${shortLabel(chip)} ${value}`
    return full.startsWith(plain) ? `${value}${full.slice(plain.length)}` : value
  }
  const rows: CompareRow[] = chips.map((chip) => {
    const b = bestOf(chip) ?? 0
    const w = wornOf(chip) ?? 0
    const eps = isRatioChip(chip) ? 0.005 : 0.05
    return {
      chip,
      label: countedLabel(chip, chip === low),
      best: cell(items.best, chip, bestOf(chip)),
      worn: cell(items.worn, chip, wornOf(chip)),
      diff: chipDiffText(chip, b, w),
      ahead: Math.abs(b - w) < eps ? 'same' : b > w ? 'best' : 'worn'
    }
  })
  const mods = items.mods === undefined || setup.board.SKILL_MOD === 'Off' ? [] : skillModRows(items.mods.best, items.mods.worn)
  if (mods.length === 0) return rows
  // At the Skill mods chip's lane: after every stat in a lane above it or the same.
  const at = rows.findIndex((r) => rank(r.chip) > rank('SKILL_MOD'))
  return at === -1 ? [...rows, ...mods] : [...rows.slice(0, at), ...mods, ...rows.slice(at)]
}

/** Under the compare table: the card's own "Includes STA: ..." line, when an HP or Mana cell carries attributes. */
export function compareHints(rows: readonly CompareRow[], conv: Conversions, level: number | undefined): string[] {
  if (level === undefined) return []
  const hints: string[] = []
  for (const chip of ['HP', 'MANA', ...MANA_CHIPS] as const) {
    if (!rows.some((r) => r.chip === chip && (r.best.includes('(') || r.worn.includes('(')))) continue
    const h = chipHint(chip, conv, level)
    if (h !== undefined) hints.push(h)
  }
  return hints
}

export function cellLabel(cell: PlanSlotId): string {
  return planSlotLabel(cell)
}

/** Copies this character owns, by item key: every wearable copy the dump names. */
export function ownedCopies(map: GearOwnershipMap | null): Map<string, number> {
  const out = new Map<string, number>()
  if (map === null) return out
  for (const [key, o] of map) {
    const n = o.facts.reduce((sum, f) => sum + f.count, 0)
    if (n > 0) out.set(key, n)
  }
  return out
}

/** A loadout's value per stat on the board: summed, haste the best single one (down to the item haste cap), ratios left out. */
export function loadoutTotals(rows: readonly Pick<GearRow, 'stats'>[], model: TierModel, { board, split }: Pick<TierSetup, 'board' | 'split'>, hasteCap?: number): Partial<Record<BoardStat, number>> {
  const totals: Partial<Record<BoardStat, number>> = {}
  const chips = boardStats(split).filter((c) => !isRatioChip(c))
  for (const row of rows) {
    const values = model.valuesOf(row)
    for (const chip of chips) {
      const v = statOnBoard(values, chip, board)
      if (v === undefined) continue
      totals[chip] = chip === 'HASTE' ? Math.max(totals.HASTE ?? v, v) : (totals[chip] ?? 0) + v
    }
  }
  if (totals.HASTE !== undefined && hasteCap !== undefined && totals.HASTE > hasteCap) totals.HASTE = hasteCap
  return totals
}

/** "Race, classes and Innate Eminence 99, buffs 118 (Harnessing of Spirit, Rage IX)": one attribute's points that are not gear. */
export function outsideText(attr: Attribute, o: OutsideStats): string {
  const own = `${o.race ?? 'The least any race starts with (your log has not stated the race)'}, your classes and Innate Eminence: ${String(Math.round(o.own[attr] ?? 0))}`
  const buffs = o.buffs[attr]
  const skipped = notCountedText([attr], o)
  if (buffs === undefined || buffs === 0) return `${own}.${skipped}`
  return `${own}. Buffs: ${String(Math.round(buffs))} (${[...new Set(o.from[attr] ?? [])].join(', ')}).${skipped}`
}

/** THE AC ROW'S UNIT (owner, 2026-12-14): AC as an item or a spell states it, not the inventory window's. */
export const ITEM_AC_NOTE = 'AC here is item AC, the "AC: N" an item and the "Increase AC by N" a buff state, not the AC your inventory window shows.'

/** The stat a capped chip's surplus sits in: HP's is STA, Mana's the attribute that gives it. */
function surplusLabel(chip: ScoredChip, rules: CapRules): string {
  if (chip === 'HP') return 'STA'
  if (isManaChip(chip)) return manaAttribute(chip)
  return chip === 'MANA' ? (rules.folded?.find((f) => f.chip === 'MANA')?.attr ?? 'WIS/INT') : shortLabel(chip)
}

/** 28.5 -> "28.5", 10 -> "10": a counted amount to one place. */
export const countedText = (n: number): string => String(Math.round(n * 10) / 10)

/**
 * In the hover, for one item that runs past a cap: how much of each stat counts, and why. The amounts,
 * because an item is usually only PARTLY past it ("STR counts 20%" read as all of it; owner's hover,
 * 2026-12-12, where 3 of 31 were).
 */
export function pastCapText(name: string, terms: readonly Pick<TierTerm, 'chip' | 'value' | 'counted' | 'attributeOnly'>[], rules: CapRules | undefined): string | undefined {
  const over = terms.filter((t) => t.counted !== undefined)
  if (over.length === 0 || rules === undefined) return undefined
  const rate = (chip: ScoredChip): number => rules.caps.get(chip)?.over ?? rules.folded?.find((f) => f.chip === chip)?.cap.over ?? 0
  const words = over.map((t) => `${countedText(t.counted ?? 0)} of its ${countedText(t.value)} ${countedLabel(t.chip, t.attributeOnly)} (${surplusLabel(t.chip, rules)} past your cap ${rate(t.chip) > 0 ? `counts ${String(Math.round(rate(t.chip) * 100))}%` : 'counts nothing'})`)
  return `${name}: the sheet counts ${words.join(', ')}.`
}

/** One item's capped terms for `capsLine`: `who` names it when both items are cut (`next best`, `worn`). */
export interface CapsSide {
  who: string
  name: string
  terms: readonly Pick<TierTerm, 'chip' | 'value' | 'counted' | 'attributeOnly'>[]
}

/**
 * THE HOVER'S CAP LINE, SHORT (owner, 2026-12-14, on a hover with "too much going on"): `Caps: counts 100 of 171 HP,
 * 6 of 31 STR`, the side named unless it is the hovered item alone (`sides[0]`); the long why (`pastCapText`, the rate past the cap)
 * is the line's hover. Undefined when no cap cut anything.
 */
export function capsLine(sides: readonly CapsSide[], rules: CapRules | undefined): { text: string; title: string } | undefined {
  const cut = sides.filter((s) => s.terms.some((t) => t.counted !== undefined))
  if (cut.length === 0 || rules === undefined) return undefined
  const part = (s: CapsSide): string =>
    `${cut.length > 1 || s !== sides[0] ? `${s.who} ` : ''}counts ${s.terms
      .filter((t) => t.counted !== undefined)
      .map((t) => `${String(Math.round(t.counted ?? 0))} of ${String(Math.round(t.value))} ${countedLabel(t.chip, t.attributeOnly)}`)
      .join(', ')}`
  const title = cut.map((s) => pastCapText(s.name, s.terms, rules)).filter((t): t is string => t !== undefined).join(' ')
  return { text: `Caps: ${cut.map(part).join('; ')}`, title }
}

/** What a totals row is about: a board chip, or (aiming for targets) an attribute the board folds away. */
export type StatKey = BoardStat | FoldedStat

export interface TotalsRow {
  chip: StatKey
  label: string
  /** the stat's own hover: on AC, that it is item AC (`ITEM_AC_NOTE`) */
  labelWhy?: string
  /** a few words under the stat: which attribute gives the mana, and why */
  labelNote?: string
  tier: string
  best: string
  worn: string
  /** the points that are not gear: the buffs', and on an attribute race, classes and Innate Eminence too */
  outside?: string
  /** the same as a number, for sorting and the cap */
  outsideN?: number
  /** Best in slot plus `outside`: "best with buffs" */
  withBuffs: string
  /** what of it counts, when it is past the cap: "569 counts, past 553 a point counts 20%" */
  withBuffsWhy?: string
  /** where they come from, in words */
  outsideWhy?: string
  cap: string
  capped: boolean
  /** the target (the board's cap) as a number, for the Target column's input */
  capValue?: number
  /** the default cap that applies when no target is set (510 on the attributes) */
  capDefault?: number
  /** the worn total has reached the target */
  wornReached: boolean
  /** best less worn, signed; `=` for none */
  diff: string
  /** who holds more; 'same' too when both are at the cap, where more is worth little */
  ahead: 'best' | 'worn' | 'same'
  /** the target's standing while the sheet aims for it: `18 short`, and `most possible: 492` where no gear reaches it */
  aim?: { reached: boolean; idle: boolean; note: string; most?: string }
  /** how full the cap is with the best gear (and, on an attribute, all that is not gear), 0 to 1; absent with no cap */
  fill?: number
}

export function totalText(chip: StatKey, v: number | undefined): string {
  if (v === undefined) return '-'
  if (chip === 'HASTE') return `${String(Math.round(v))}%`
  return chip === 'RESISTS' ? v.toFixed(1) : String(Math.round(v))
}

/** An attribute's cap as a rule for the whole character; the worn caps (End regen) are the gear's alone. */
const ruleOf = (chip: BoardStat, cap: number | undefined, over: number): StatCap | undefined => (cap === undefined || !isAttribute(chip) ? undefined : { value: cap, over })

/** The change from worn to best. */
export function changeOf(chip: StatKey, best: number, worn: number, bothFull: boolean): Pick<TotalsRow, 'diff' | 'ahead'> {
  const diff = chipDiffText(chip, best, worn)
  return { diff, ahead: bothFull || diff === '=' ? 'same' : best > worn ? 'best' : 'worn' }
}

/** How full a cap is. */
export const fillOf = (total: number, cap: number | undefined): Pick<TotalsRow, 'fill'> => (cap === undefined || cap <= 0 ? {} : { fill: Math.min(1, total / cap) })

/** A row's two buff columns: what is not gear, and the gear plus that. */
function withBuffsOf(chip: BoardStat, best: number | undefined, { n, why }: { n: number; why?: string }, rule: StatCap | undefined): Pick<TotalsRow, 'outside' | 'outsideN' | 'outsideWhy' | 'withBuffs' | 'withBuffsWhy'> {
  const total = (best ?? 0) + n
  return {
    ...(n === 0 ? {} : { outside: `${n > 0 ? '+' : ''}${totalText(chip, n)}`, outsideN: n }),
    outsideWhy: why,
    withBuffs: best === undefined && n === 0 ? '-' : totalText(chip, total),
    withBuffsWhy: overCapText(total, rule)
  }
}

/** What the totals are held to: the default cap per chip, and the attribute points that are not gear. */
export interface TotalsCaps {
  defaults?: Partial<Record<BoardStat, number>>
  outside?: OutsideStats
  /** what the counted buffs give, per chip (`loadoutTotals` of `OutsideStats.buffStats`) */
  buffs?: Partial<Record<BoardStat, number>>
  /** what a point past a default cap is worth (the soft cap's fifth); 0 = nothing */
  over?: number
  /** classes that cast from both INT and WIS: which one gives the mana, on the best gear and on the worn */
  mana?: ManaSides
}

/** A totals row's name and its hover. */
function rowName(stat: BoardStat, board: TierBoard, mana: ManaSides | undefined): Pick<TotalsRow, 'label' | 'labelWhy' | 'labelNote'> {
  return stat === 'MANA' ? manaRowName(board, mana) : { label: chipLabel(stat), ...(stat === 'AC' ? { labelWhy: ITEM_AC_NOTE } : {}) }
}

/** The item stats a board stat is made of: which buffs' names go with it. */
function statsOfChip(chip: StatKey, board?: TierBoard, mana?: ManaSides): readonly GearStatKey[] {
  if (chip === 'HP') return ['HP', 'STA']
  if (chip === 'MANA') return manaStats(board, mana)
  if (chip === 'RESISTS') return ['SV_ALL', 'SV_FIRE', 'SV_COLD', 'SV_MAGIC', 'SV_DISEASE', 'SV_POISON']
  return isGearStatKey(chip) ? [chip] : []
}

/**
 * "Buffs: Rage IX, Guardian IV. Not counted: Shroud of the Spirits (AC +26), not scribed.": which buffs give a row's
 * stat and which suggested ones are not counted; `keys` when they are not the chip's own. The AC row adds its unit.
 */
export function buffWords(keys: readonly GearStatKey[] | undefined, chip: StatKey, outside: OutsideStats): string {
  const stats = keys ?? statsOfChip(chip)
  const names = [...new Set(stats.flatMap((k) => outside.from[k] ?? []))]
  const counted = names.length === 0 ? '' : `Buffs: ${names.join(', ')}.`
  return `${counted}${notCountedText(stats, outside)}${chip === 'AC' ? ` ${ITEM_AC_NOTE}` : ''}`.trim()
}

/** The points beside the gear for one row, with their words: a row no counted buff gives still names the skipped ones. */
function besideGear(chip: BoardStat, board: TierBoard, { outside, buffs, mana }: Pick<TotalsCaps, 'outside' | 'buffs' | 'mana'>): { n: number; why?: string } {
  if (outside === undefined) return chip === 'AC' ? { n: 0, why: ITEM_AC_NOTE } : { n: 0 }
  if (isAttribute(chip)) return { n: Math.round(outside.total[chip] ?? 0), why: outsideText(chip, outside) }
  const n = buffs?.[chip] ?? 0
  const why = buffWords(statsOfChip(chip, board, mana), chip, outside)
  return why === '' ? { n } : { n, why }
}

/** Past a cap, how much of the whole total counts. */
function overCapText(total: number, cap: StatCap | undefined): string | undefined {
  if (cap === undefined || total <= cap.value) return undefined
  const rate = cap.over > 0 ? `a point counts ${String(Math.round(cap.over * 100))}%` : 'a point counts nothing'
  return `${String(Math.round(countedAmount(total, cap)))} counts: past ${String(cap.value)} ${rate}.`
}

/**
 * The totals table: the stats on the board that the loadout or the worn gear states, best lane first. A
 * target wins over a default cap. An attribute's cap holds the WHOLE character: gear plus `outside`.
 */
export function totalsRows(
  best: Partial<Record<BoardStat, number>>,
  worn: Partial<Record<BoardStat, number>>,
  setup: TierSetup,
  { defaults = {}, outside, buffs, over = 0, mana }: TotalsCaps = {}
): TotalsRow[] {
  const chips = boardStats(setup.split).filter(
    (c) => !isRatioChip(c) && laneOf(setup.board, c) !== 'Off' && (best[c] !== undefined || worn[c] !== undefined || buffs?.[c] !== undefined || setup.caps[c] !== undefined)
  )
  const rank = (c: BoardStat): number => RANKED_TIERS.indexOf(laneOf(setup.board, c) as never)
  chips.sort((a, b) => rank(a) - rank(b))
  return chips.map((chip) => {
    const cap = setup.caps[chip] ?? defaults[chip]
    const { n, why } = besideGear(chip, setup.board, { outside, buffs, mana })
    const reaches = (gear: number | undefined): boolean => cap !== undefined && (gear ?? 0) + (isAttribute(chip) ? n : 0) >= cap
    const capped = reaches(best[chip])
    const rule = ruleOf(chip, cap, cap === defaults[chip] ? over : 0)
    return {
      chip,
      ...rowName(chip, setup.board, mana),
      tier: laneOf(setup.board, chip),
      best: totalText(chip, best[chip]),
      worn: totalText(chip, worn[chip]),
      ...withBuffsOf(chip, best[chip], { n, why }, rule),
      cap: cap === undefined ? '' : `${String(cap)}${capped ? ' capped' : ''}`,
      capped,
      ...(setup.caps[chip] === undefined ? {} : { capValue: setup.caps[chip] }),
      ...(defaults[chip] === undefined ? {} : { capDefault: defaults[chip] }),
      wornReached: reaches(worn[chip]),
      ...changeOf(chip, best[chip] ?? 0, worn[chip] ?? 0, capped && reaches(worn[chip])),
      ...fillOf((best[chip] ?? 0) + (isAttribute(chip) ? n : 0), cap)
    }
  })
}

/** Chip colour family on the board, from its group. */
export function chipFamily(chip: TierChip): 'weapon' | 'resist' | 'pool' | 'plain' {
  const g = chipGroup(chip)
  return g === 'weapons' ? 'weapon' : g === 'resists' ? 'resist' : g === 'pools' ? 'pool' : 'plain'
}
