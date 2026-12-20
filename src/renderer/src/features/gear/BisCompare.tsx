// gear/BisCompare.tsx — THE HOVER ON A SLOT (owner, 2026-11-24: *"On hover of a slot, show the comparison
// between the recommended BiS item and the worn item. Along with the source (location/mob/crafted) to
// obtain it."*). Both items are scored the same way the card is (`cellScore`: this cell, haste counted
// only above what the other slots give), BOTH at the slider's +N: BisView's `useWorn` scales the worn
// row to the slider state the candidates use (owner, 2026-11-24: "apples to apples"), and the last line
// says so, naming the worn copy's real tier when it differs. The Gear tab's row hover (GearCompareCard.tsx) draws
// the same lines and table (owner, 2026-12-12: "use the same one we have built on the gear best in slot").
// The stat budget estimate lives here too, worded as our own estimate that ranks nothing.
//
// THE EYE LANDS ON THE TABLE (owner, 2026-12-14, on the CHEST hover: *"i don't see what the skill mod is doing, too much
// going on here"*). Each skill mod is a row of the table, its Diff in the stand-in's points (`≈ +1 AC`); a cap that
// cut something is one short line (`Caps: counts 100 of 171 HP`, the why as its hover). How a number was worked out
// (Includes STA, the hands' ratio models, the stat budget, the slider's tier line) waits behind Details: the app's
// tooltip diet (AGENTS.md) keeps a hover to what is, and the card is a hover.

import { useState, type JSX } from 'react'
import { Link, Stack, Typography } from '@mui/material'
import type { ClassAbbr } from '@shared/classCombo'
import { cellScore, type BisCell, type CellScore } from '@shared/planner/bisSheet'
import type { GearRow } from '@shared/planner/gear'
import { manaStatOf } from '@shared/planner/manaStat'
import type { TierSetup } from '@shared/planner/tierChips'
import { cellValues, itemBudget, modelOffHand, type TierModel } from '@shared/planner/tierWeights'
import { sourceMob, sourceText } from '@shared/planner/sourceText'
import { equipSlotOf, isAnyCell } from '@shared/planner/types'
import { weaponSkillGap } from '@shared/planner/meleeModel'
import { handSwingRow, handsWeaponLabel } from '@shared/planner/handsWeapon'
import { skillModParts, type SkillModBoard, type SkillModPart } from '@shared/planner/bisSkillMods'
import { budgetText, capsLine, compareHints, compareRows, hasteNote, mainHandText, offHandText, plusNote, weaponSkillText, type CompareRow, type Tone } from './bisText'
import { wornName, type WornCell } from './gearCompare'
import { pastTargetText } from './bisAimText'
import { CompareLine, CompareTable, SourceLine } from './BisParts'
import { statsWithWorn, wornLine } from '@shared/planner/wornEffect'

export type { WornCell } from './gearCompare'

export interface BisCompareProps {
  cell: BisCell
  worn: WornCell | undefined
  model: TierModel
  setup: TierSetup
  classes: readonly ClassAbbr[]
  /** the slider's tier both items are scored at */
  plus: number
  /** the slider's Amplified box is on (+11 only): the candidate is scored amplified */
  amplified?: boolean
  /** item haste that can still count (`itemHasteRoom`) */
  hasteRoom?: number
  /** the board's Level box: the STA/WIS/INT conversion note under the table is worded for it */
  level?: number
  /** the item's label: "Best:" for the slot's pick, "Next best:" when a runner-up is hovered */
  label?: string
  /** a bare hand swings the weapon worn in Hands (Celestial Fists; `gearCompare.handsSwingWorn`): that worn copy, the worn side then its swing */
  fromHands?: WornCell
}

const TONE_COLOUR: Readonly<Record<Tone, string>> = { good: 'success.main', warn: 'warning.main', plain: 'text.secondary' }

/** Everything the hover says, worked out before anything is drawn. */
interface CompareModel {
  wornScore?: CellScore
  /** the best item is the one worn */
  same: boolean
  rows: CompareRow[]
  /** behind Details: how a number was worked out */
  hints: string[]
  notes: string[]
  /** the short cap line and its why */
  caps?: { text: string; title: string }
  budget?: { text: string; tone: Tone }
}

/** Each side's skill mods as the score counts them (`skillModParts`): none while the sheet aims for targets, whose scores leave them out. */
function modsOf(cell: BisCell, pick: GearRow | undefined, worn: GearRow | undefined, board: SkillModBoard): { best: SkillModPart[]; worn: SkillModPart[] } | undefined {
  if (cell.aim !== undefined || cell.cell === 'AMMO') return undefined
  return { best: skillModParts(pick?.skillMods, board), worn: skillModParts(worn?.skillMods, board) }
}

/** The short cap line for the hovered item and the worn one (never while aiming: targets say their own). */
function capsOf(cell: BisCell, label: string | undefined, picked: CellScore | undefined, worn: { row: GearRow; score: CellScore | undefined } | undefined): CompareModel['caps'] {
  if (cell.aim !== undefined) return undefined
  const sides = [
    ...(cell.pick === undefined ? [] : [{ who: (label ?? 'Best:').replace(/:$/, '').toLowerCase(), name: cell.pick.row.name, terms: picked?.terms ?? [] }]),
    ...(worn === undefined ? [] : [{ who: 'worn', name: worn.row.name, terms: worn.score?.terms ?? [] }])
  ]
  return capsLine(sides, cell.rest?.rules)
}

/** The table: both items' values in this cell, and their skill mods. */
function tableRows({ cell, model, setup, classes }: Pick<BisCompareProps, 'cell' | 'model' | 'setup' | 'classes'>, wornRow: GearRow | undefined): CompareRow[] {
  const pick = cell.pick
  // Ratios as they count in THIS cell (`cellValues`: the main hand's with its damage bonus, the off hand's weighted); left out where they do not swing.
  const ctx = { model, slot: cell.cell, classes }
  return compareRows(pick === undefined ? {} : cellValues(pick.row, ctx), wornRow === undefined ? {} : cellValues(wornRow, ctx), setup, {
    ratioShown: () => true,
    best: pick?.row,
    worn: wornRow,
    mana: manaStatOf(model.conv) ?? null,
    mods: modsOf(cell, pick?.row, wornRow, { setup, units: model.units, conv: model.conv })
  })
}

function compareModel({ cell, worn, model, setup, classes, hasteRoom, level, label, fromHands }: BisCompareProps): CompareModel {
  const pick = cell.pick
  const wornRow = worn?.row ?? (fromHands?.row === undefined ? undefined : handSwingRow(fromHands.row))
  const wornScore = wornRow === undefined ? undefined : cellScore(wornRow, cell.cell, cell, { model, setup, classes, hasteRoom })
  const same = pick !== undefined && wornRow?.key === pick.row.key
  const rows = tableRows({ cell, model, setup, classes }, wornRow)
  const board = { model, setup, classes, hasteRoom }
  const picked = pick === undefined ? undefined : cellScore(pick.row, cell.cell, cell, board)
  const shownWorn = same ? undefined : wornRow
  const notes = compareNotes({ cell, wornRow: shownWorn, model }, picked, same ? undefined : wornScore)
  const caps = capsOf(cell, label, picked, shownWorn === undefined ? undefined : { row: shownWorn, score: wornScore })
  const hints = [...compareHints(rows, model.conv, level), ...ratioHint(rows, cell.cell, model)]
  return { wornScore, same, rows, hints, notes, caps, budget: pick === undefined ? undefined : budgetText(itemBudget(pick.row, model)) }
}

/** The lines under the table: an untrained weapon, targets the items run past, haste that does not count (either item's). */
function compareNotes({ cell, wornRow, model }: Pick<BisCompareProps, 'cell' | 'model'> & { wornRow: GearRow | undefined }, picked: CellScore | undefined, wornScore: CellScore | undefined): string[] {
  const pick = cell.pick
  const past = (name: string, terms: CellScore['terms']): string | undefined => (cell.aim === undefined ? undefined : pastTargetText(name, terms))
  return [
    untrainedNote(cell, model),
    pick === undefined ? undefined : past(pick.row.name, picked?.terms ?? []),
    wornRow === undefined ? undefined : past(wornRow.name, wornScore?.terms ?? []),
    pick === undefined ? undefined : hasteNote(statsWithWorn(pick.row).HASTE, pick.hasteCounted, cell.otherHaste),
    wornRow === undefined || wornScore === undefined ? undefined : hasteNote(statsWithWorn(wornRow).HASTE, wornScore.hasteCounted, cell.otherHaste),
    pick === undefined ? undefined : wornEffectNote(pick.row, pick.wornElsewhere === true),
    wornRow === undefined ? undefined : wornEffectNote(wornRow, false)
  ].filter((n): n is string => n !== undefined)
}

/** An item's worn effect under the table: its stats are in the rows above, or count once when another pick gives the same effect. */
function wornEffectNote(row: GearRow, elsewhere: boolean): string | undefined {
  const line = wornLine(row.worn)
  if (line === undefined) return undefined
  if (row.worn?.stats === undefined) return `${row.name}: ${line}`
  return `${row.name}: ${line}${elsewhere ? ' (another pick gives the same effect, so it counts once, there)' : ' (in the rows above)'}`
}

/** The untrained-weapon warning for the hovered item where it swings (never an Any cell; `meleeModel.weaponSkillGap`). */
function untrainedNote(cell: BisCell, model: TierModel): string | undefined {
  if (cell.pick === undefined || isAnyCell(cell.cell)) return undefined
  const gap = weaponSkillGap(cell.pick.row.skill, model.melee.skills)
  return gap === undefined ? undefined : weaponSkillText(gap)
}

/** Under the table when a hand's ratio is compared: why it is worth what it is in this hand (eqlwiki's Dual Wield model). */
function ratioHint(rows: readonly CompareRow[], cell: BisCell['cell'], model: TierModel): string[] {
  if (!rows.some((r) => r.chip === 'RATIO_1H' || r.chip === 'RATIO_2H')) return []
  const hand = equipSlotOf(cell)
  if (hand === 'SECONDARY') return [offHandText(modelOffHand(model))]
  return hand === 'PRIMARY' ? [mainHandText(model.melee.level)] : []
}

/** The worn line: the copy in the place (name, tier, Amplification), or that the place is bare. The Gear tab's hover names the place in `label`. */
export function WornPart({ worn, score, same, label = 'Worn:', fromHands }: { worn: WornCell | undefined; score?: number; same: boolean; label?: string; fromHands?: WornCell }): JSX.Element {
  // A bare hand swings the weapon worn in Hands (Celestial Fists; planner/handsWeapon.ts): say so, since its numbers fill the Worn column.
  const swings = fromHands === undefined ? '' : `: it swings ${handsWeaponLabel(wornName(fromHands))}`
  if (worn === undefined) return <Typography variant="caption" sx={{ color: 'text.secondary' }} data-testid="compare-worn-empty">{label === 'Worn:' ? 'Nothing worn here' : `${label} nothing worn there`}{swings} (from your last /outputfile inventory).</Typography>
  return (
    <>
      <CompareLine label={label} name={wornName(worn)} score={score} />
      <WornNotes worn={worn} same={same} />
    </>
  )
}

/** Under a worn line: the item data does not know the copy, or it is the hovered item (the Gear hover's per-place caption shares them). */
export function WornNotes({ worn, same }: { worn: WornCell | undefined; same: boolean }): JSX.Element {
  return (
    <>
      {worn !== undefined && worn.row === undefined && <Typography variant="caption" sx={{ color: 'text.secondary' }}>The item data does not know the worn item, so it cannot be scored.</Typography>}
      {same && <Typography variant="caption" sx={{ color: 'success.main' }}>You already wear this item here.</Typography>}
    </>
  )
}

/** Behind the Details toggle: how the numbers were worked out. Closed each time the hover opens. */
function Details({ lines }: { lines: readonly { text: string; colour: string }[] }): JSX.Element {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Link
        component="button"
        variant="caption"
        underline="hover"
        data-testid="bis-compare-details"
        aria-expanded={open}
        // The runner-up's hover sits in the open card: a click here must not reach the card and close it.
        onClick={(e) => {
          e.stopPropagation()
          setOpen(!open)
        }}
        sx={{ alignSelf: 'flex-start', color: 'text.secondary' }}
      >
        {open ? 'Hide details' : 'Details'}
      </Link>
      {open && lines.map((l) => (
        <Typography key={l.text} variant="caption" sx={{ color: l.colour }} data-testid="bis-compare-detail">{l.text}</Typography>
      ))}
    </>
  )
}

export default function BisCompare(props: BisCompareProps): JSX.Element {
  const { cell, worn } = props
  const pick = cell.pick
  const m = compareModel(props)
  const details = [
    ...(m.same ? [] : m.hints.map((h) => ({ text: h, colour: 'text.secondary' }))),
    ...(m.budget === undefined ? [] : [{ text: m.budget.text, colour: TONE_COLOUR[m.budget.tone] }]),
    { text: plusNote(props.plus, worn, props.amplified), colour: 'text.disabled' }
  ]
  return (
    <Stack spacing={0.5} sx={{ p: 0.5, minWidth: 260, maxWidth: 380 }} data-testid="bis-compare">
      <WornPart worn={worn} score={m.wornScore?.score} same={m.same} fromHands={props.fromHands} />
      {pick !== undefined && <CompareLine label={props.label ?? 'Best:'} name={pick.row.name} score={pick.score} />}
      {m.rows.length > 0 && !m.same && <CompareTable rows={m.rows} head={(props.label ?? 'Best:').replace(/:$/, '')} />}
      {m.caps !== undefined && (
        <Typography variant="caption" title={m.caps.title} sx={{ color: 'text.secondary' }} data-testid="bis-compare-caps">{m.caps.text}</Typography>
      )}
      {m.notes.map((n) => (
        <Typography key={n} variant="caption" sx={{ color: 'text.secondary' }}>{n}</Typography>
      ))}
      {pick !== undefined && <SourceLine text={sourceText(pick.row)} item={pick.row.name} mob={sourceMob(pick.row)} />}
      <Details lines={details} />
    </Stack>
  )
}
