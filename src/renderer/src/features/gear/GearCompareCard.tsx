// gear/GearCompareCard.tsx — HOVER AN ITEM AND SEE IT AGAINST WHAT YOU WEAR (JOS-338, JOS-344; one card in
// Best in slot's look since 2026-12-12).
//
// THE ONE DOOR. Every compare card this app draws comes through `GearRowCompare` below — the gear
// table's rows and, since JOS-344, the Exaltations browser's donor names — and that wrapper always
// passes the safe mode: the `SkyItemCard` pattern (JOS-181), for the same reason. "These cards
// cannot eat a click, and cannot open where a human will not see them" has to be a property of ONE
// file rather than of whoever edits `GearTable` or `EffectRows` next. `tests/gearCompare.test.mts`
// derives both halves from the tree.
//
// ---------------------------------------------------------------------------
// THE JOS-344 BUG, MEASURED BEFORE IT WAS FIXED — READ THIS BEFORE TOUCHING THE MODIFIERS
// ---------------------------------------------------------------------------
//
// The owner's report was that hovering a gear row showed NOTHING. It was not "nothing": the card
// was in the DOM, fully rendered, with the right words in it — and drawn 3 pixels from the right
// edge of a 1268px window, 99% of it past the glass. The e2e that shipped it only ever asked
// whether the node existed and what it said, which is exactly how an off-screen card ships.
//
// THE MEASUREMENT (headless run, default window, the Thelvorn row):
//     viewport            1268 × 848
//     the anchored <tr>   left 237 → right 1251      (the row is the FULL WIDTH of the table)
//     the popper          translate(1251px, 255px), 356 wide → right edge 1607
//     the card itself     left 1265 → right 1520      ⇒ 3px of it inside the window
//
// THE MECHANISM, and it is one inverted pair of axis names. Popper's `preventOverflow` calls the
// axis it slides along the MAIN one, and `getMainAxisFromPlacement` returns `'x'` for `top`/
// `bottom` placements and `'y'` for everything else. So for the `right-start` card JOS-338 wrote:
//   * `mainAxis` is the VERTICAL axis, and it was left ENABLED — the opposite of guarantee 1,
//   * `altAxis` is the HORIZONTAL one, and it was DISABLED — which switched off the only thing
//     that could have pulled the card back on screen,
//   * `flip` was off, so it could not escape left either.
// The old header says the reverse of both in prose ("for a right-placed popper the ALT axis is the
// vertical one"); the prose was wrong, the code did what the prose said rather than what it meant,
// and the anchor — a full-width `<TableRow>` whose right edge IS the window's right edge — turned
// that into a card nobody could see. The corrected modifiers live in lib/clickThroughHover.ts (since
// the 2026-11-27 audit, shared with KnownItemTooltip's click-through card) and are source-regex pins
// in tests/clickThroughCardAxes.test.mts, so the next edit that flips one turns a unit test red.
//
// ---------------------------------------------------------------------------
// THE ANCHORING LAW THAT REPLACES IT (JOS-344) — three guarantees, all structural
// ---------------------------------------------------------------------------
//
//   1. IT OPENS BELOW ITS ROW WHEN IT FITS, ABOVE WHEN IT DOES NOT, AND NEVER LEAVES THE WINDOW.
//      `bottom-start` — which is JOS-181's own click-through placement, arrived at there for this
//      same shape of defect — puts the card's TOP-LEFT corner at the anchor's BOTTOM-LEFT corner.
//      For a bottom-placed popper `mainAxis` is the HORIZONTAL axis and `altAxis` the vertical, so
//      the card is CLAMPED sideways to stay inside the window. Until 2026-12-03 `flip` was off and
//      `altAxis` too, so the card could never move up and a card on the last rows ran off the
//      window's bottom. The owner's standing rule of that day ("popup's should not be allowed to go
//      off the screen, they should go up or at least be bound by the screen") replaced that: the
//      mode now takes the app's popup modifiers (lib/popupBounds.ts), so the card flips above its
//      row when it does not fit below, slides on both axes, and scrolls when taller than the window.
//      The JOS-127/JOS-143 guarantee (a toolbar above the list stays usable) is now carried by
//      guarantees 2 and 3 alone: a card over a toolbar takes no click and is gone on the press.
//      THE BRIEF ASKED FOR THE NAME CELL OR THE POINTER AS THE ANCHOR; this is neither, and the
//      reason is worth writing down. What made the card invisible was the row's RIGHT edge, and
//      `bottom-start` does not read it — it reads the row's LEFT edge, which is the name cell's
//      left edge, one pixel for one pixel, with no DOM coupling between this file and the table's
//      cell structure and no virtual-anchor plumbing to keep in step with two host surfaces. The
//      donor rows get the identical treatment for free: their anchor is the NAME itself.
//
//      THE PRICE JOS-181 PAID, retired 2026-12-03: a card anchored on a row near the window's
//      BOTTOM used to be clipped by the bottom edge rather than flipping above its row. It flips
//      now (the owner's popup rule above).
//
//   2. IT HOLDS NO POINTER EVENTS. `disableInteractive` already leaves MUI's popper at
//      `pointer-events: none`; it is written out as well, because a library default is somebody
//      else's decision and this one IS the defect. It is also what makes the JOS-143 regression
//      test meaningful: `document.elementFromPoint` skips a pointer-events-none node, so the
//      toolbar, the wish heart (JOS-335), the name's Loot link and — since JOS-344 — the donor
//      row's Add button all still answer for their own centres with the card open.
//
//   3. IT CLOSES ON POINTERDOWN, ANYWHERE, IN THE CAPTURE PHASE — so the card is gone before the
//      Select the user just aimed at opens its own option list over the same band.
//
// Guarantees 1 to 3 are written once, in lib/clickThroughHover.ts (audit 2026-11-27, dup-ui-b-3):
// KnownItemTooltip's click-through card is the same mode for the same reason.
//
// Plus the SpellCard leave discipline (JOS-293): `enterDelay` so dragging the pointer across thirty
// dense rows opens nothing, and a short `leaveDelay` so it goes with the pointer.
//
// ---------------------------------------------------------------------------
// ONE CARD, BEST IN SLOT'S (owner, 2026-12-12)
// ---------------------------------------------------------------------------
//
// "lets conslidate and clean up this comparison page to use the same one we have built on the gear best in
// slot": the two-card pair (item left, equipped right, gain/lose lines) became Best in slot's hover. Read top
// to bottom it is Worn, then this item, then the table, whose columns read left to right Worn, This item,
// Diff ("WORN -> Best order on things"): BisCompare's `WornPart` and `CompareLine`, BisParts' `CompareTable`.
// A place per choice (`gearCompare.compareChoices`): a ring or a both-hands one-hander has one table per
// place, a two-hander one table against both hands. When there are several places, each table is captioned
// with the worn copy it replaces and the place ("In place of Wu's Fist of Mastery +11 (amplified) · Primary",
// owner 2026-12-12: "why not just say the item directly at the spot, instead of saying primary and secondary")
// and the Worn lines at the top go, since the captions carry them. Every word is gearCompare.ts's or bisText's.
// The renderer holds the whole corpus (`useGearIndex`), so a hover costs no IPC; the card's body runs only
// for the open hover (MUI mounts a title only while it is open), never per row.

import { cloneElement, useState, type JSX, type MouseEvent, type ReactElement } from 'react'
import { Box, Stack, Typography } from '@mui/material'
import { wornLine } from '@shared/planner/wornEffect'
import type { GearRow } from '@shared/planner/gear'
import { outputKind } from '@shared/outputs/kinds'
import { LootedByYou } from '../../lib/lootedByYou'
import { CARD_TIP_SX, Tooltip } from '../../lib/Tooltip'
import { CLICK_THROUGH_POPPER, useCloseOnPointerDown } from '../../lib/clickThroughHover'
import { CARD_MONO, CARD_TEXT } from '../../lib/hoverCards'
import { WornNotes, WornPart } from './BisCompare'
import { CompareLine, CompareTable } from './BisParts'
import { IN_PLACE_OF, TWO_HAND_NOTE, TWO_HAND_TITLE, compareChoices, dumpFreshnessText, gearCompareRows, placeCaption, sliderText, sliderTitle, thisItemName, type CompareChoice } from './gearCompare'
import { GearSourceCard } from './GearSourceCard'
import type { GearCompareData } from './gearData'

/** The item column's header: what the worn copy is compared against (Best in slot's is the pick's own label). */
export const THIS_ITEM = 'This item'

/** The command, from the registry that owns its spelling — never re-typed into a literal. */
const INVENTORY_COMMAND = outputKind('inventory').command

/** Best in slot's hover surface (BisParts' `TIP_SLOT`), drawn by the card since the tooltip itself stays transparent. */
const CARD_SX = { ...CARD_TIP_SX, borderRadius: 1, px: 1, py: 0.75, minWidth: 260, maxWidth: 'min(400px, calc(100vw - 24px))' } as const

/** The Source cell's card keeps the surface it was built with (owner, 2026-12-12). */
const SOURCE_SURFACE: React.CSSProperties = {
  maxWidth: 340,
  background: 'rgba(15,16,23,0.98)',
  border: '1px solid #5fe08a',
  borderRadius: 6,
  padding: 8,
  fontFamily: CARD_MONO,
  color: CARD_TEXT,
  boxShadow: '0 6px 20px rgba(0,0,0,0.6)'
}

const NOTE_SX = { color: 'text.secondary' } as const

/** The worn line(s) of one choice: one place, or a two-hander's two hands, named. Several places are captioned instead (`ChoicePlace`). */
function ChoiceWorn({ choice, named }: { choice: CompareChoice; named: boolean }): JSX.Element {
  return (
    <>
      {choice.places.map((p) => (
        <Box key={p.cell} data-testid="gear-compare-worn" data-cell={p.cell} data-equipped={p.host?.key}>
          <WornPart worn={p.worn} same={choice.same} label={named ? `Worn (${p.label}):` : 'Worn:'} fromHands={p.fromHands} />
        </Box>
      ))}
    </>
  )
}

/** One choice's table (none when the item is the one worn there, or the worn copy is unknown). */
function ChoiceTable({ choice }: { choice: CompareChoice }): JSX.Element | null {
  if (choice.rows.length === 0) return null
  return (
    <Box data-testid="gear-compare-table" data-cell={choice.places.map((p) => p.cell).join(' ')}>
      <CompareTable rows={choice.rows} head={THIS_ITEM} />
      {choice.twoHand && <Typography variant="caption" component="div" sx={NOTE_SX} title={TWO_HAND_TITLE} data-testid="gear-compare-twohand">{TWO_HAND_NOTE}</Typography>}
    </Box>
  )
}

/**
 * One place of several (a ring, a one-hander for either hand): captioned with the worn copy it replaces and the
 * place (`placeCaption`, owner 2026-12-12), which stands in for that place's Worn line, then its table.
 */
function ChoicePlace({ choice }: { choice: CompareChoice }): JSX.Element {
  const p = choice.places[0]
  const caption = placeCaption(p)
  return (
    <Box sx={{ pt: 0.5 }}>
      <Stack data-testid="gear-compare-worn" data-cell={p.cell} data-equipped={p.host?.key}>
        <CompareLine label={IN_PLACE_OF} name={caption.name} after={caption.slot} />
        <WornNotes worn={p.worn} same={choice.same} />
      </Stack>
      <ChoiceTable choice={choice} />
    </Box>
  )
}

/** The dump's side of the card when it has nothing to compare: not read yet (silent), or never exported (the command). */
function NoDump({ data }: { data: GearCompareData }): JSX.Element | null {
  if (!data.ready || data.hasDump) return null
  return (
    <Typography variant="caption" data-testid="gear-compare-nodump">
      No /outputfile inventory for this character yet: type <Box component="span" sx={{ fontWeight: 600 }}>{INVENTORY_COMMAND}</Box> in game to compare with what you wear.
    </Typography>
  )
}

/** The item's worn effect, when it adds a stat or is not known (`wornEffect.wornLine`): the table above shows the item's own stats. */
function WornEffectLine({ row }: { row: GearRow }): JSX.Element | null {
  const line = wornLine(row.worn)
  return line === undefined ? null : <Typography variant="caption" sx={{ color: 'text.secondary' }} data-testid="gear-compare-worn-effect">{`${line} (counts in Best)`}</Typography>
}

/** The hover: the item against what is worn where it would go, in Best in slot's look. */
export function GearCompare({ row, data }: { row: GearRow; data: GearCompareData }): JSX.Element {
  const choices = compareChoices(row, data)
  const several = choices.length > 1
  const { full } = data.state
  return (
    <Box data-testid="gear-compare-card" data-item-key={row.key} sx={CARD_SX}>
      <Stack spacing={0.5}>
        <NoDump data={data} />
        {!several && choices.map((c) => <ChoiceWorn key={c.places[0].cell} choice={c} named={c.twoHand} />)}
        <CompareLine label={`${THIS_ITEM}:`} name={thisItemName(row.name, data.state)} />
        {choices.length === 0 ? (
          <Box data-testid="gear-compare-table" data-cell="">
            <CompareTable rows={gearCompareRows(row.stats, undefined)} head={THIS_ITEM} />
          </Box>
        ) : several ? (
          choices.map((c) => <ChoicePlace key={c.places[0].cell} choice={c} />)
        ) : (
          choices.map((c) => <ChoiceTable key={c.places[0].cell} choice={c} />)
        )}
        <WornEffectLine row={row} />
        <Typography variant="caption" sx={{ color: 'text.disabled' }} title={sliderTitle(data.state, choices)} data-testid="gear-compare-slider" data-simulated={full > 0 ? 'true' : undefined}>
          {sliderText(data.state)}
        </Typography>
        {data.ready && data.hasDump && (
          <Typography variant="caption" sx={{ color: 'text.disabled' }} data-testid="gear-compare-freshness">
            {dumpFreshnessText(data.exportedAt)}
          </Typography>
        )}
        <LootedByYou item={row.name} fontSize={12} />
      </Stack>
    </Box>
  )
}

/**
 * The chrome, hoisted to module scope — the JOS-206 finding, which `MOB_CARD_SLOT_PROPS` states in
 * full: a fresh `slotProps` with a nested `sx` per render is real reconciliation cost across a list
 * of anchors, and this card hangs off EVERY mounted row of a windowed 6,766-row table.
 *
 * The tooltip contributes no padding, no background and no width cap — the card draws its own
 * surface and states its own ceiling. The popper is the shared click-through mode
 * (lib/clickThroughHover.ts, audit 2026-11-27): guarantees 1 and 2, the measured modifiers and
 * `pointerEvents: 'none'`, in one copy with KnownItemTooltip's click-through card.
 */
const COMPARE_SLOT_PROPS = {
  popper: CLICK_THROUGH_POPPER,
  tooltip: { sx: { p: 0, bgcolor: 'transparent', maxWidth: 'none' } }
} as const

/** Marks the one cell of an anchor whose hover is the source card instead of the comparison (GearTable's Source cell). */
export const SOURCE_CELL_PROPS = { 'data-source-cell': '' } as const

/** The marked cell the pointer is in, or null for anywhere else on the anchor. */
function sourceCellAt(e: MouseEvent): HTMLElement | null {
  return e.target instanceof Element ? e.target.closest<HTMLElement>('[data-source-cell]') : null
}

export interface GearRowCompareProps {
  row: GearRow
  data: GearCompareData
  /**
   * THE ANCHOR, and since JOS-344 there are two shapes of it: the gear table's whole `<TableRow>`,
   * and the Exaltations browser's donor NAME. Only its bottom-LEFT corner is read (see guarantee
   * 1), so a full-width row and a 120px name behave identically — both open the card under the
   * name the pointer is on.
   */
  children: ReactElement
}

/**
 * Hover an item → the comparison. The ONE door (see the header).
 *
 * `enterDelay` is longer than the spell card's 250ms on purpose: the anchors here are dense list
 * rows, so a pointer crossing the list on its way to the scrollbar passes over a dozen of them and
 * must open none. `enterNextDelay` keeps that true after the first card has opened.
 *
 * ON THE SOURCE CELL THE SAME POPPER SAYS WHERE THE ITEM COMES FROM (owner, 2026-12-12), under that
 * cell, and the comparison waits for the pointer to leave it: still one popper per row, in the same safe
 * mode. The row re-renders only when the pointer enters or leaves the cell.
 */
export function GearRowCompare({ row, data, children }: GearRowCompareProps): JSX.Element {
  // Guarantee 3: gone on the first pointerdown anywhere, capture phase (the shared mode's hook).
  // Controlled state is the only way to say that; MUI's own hover lifecycle still drives onOpen/onClose.
  const controlled = useCloseOnPointerDown()
  const [sourceCell, setSourceCell] = useState<HTMLElement | null>(null)
  return (
    <Tooltip
      {...controlled}
      title={sourceCell === null ? <GearCompare row={row} data={data} /> : <GearSourceCard row={row} surface={SOURCE_SURFACE} />}
      placement="bottom-start"
      disableInteractive
      enterDelay={350}
      enterNextDelay={350}
      leaveDelay={60}
      slotProps={sourceCell === null ? COMPARE_SLOT_PROPS : { ...COMPARE_SLOT_PROPS, popper: { ...CLICK_THROUGH_POPPER, anchorEl: sourceCell } }}
    >
      {cloneElement(children as ReactElement<{ onMouseOver?: (e: MouseEvent) => void }>, {
        onMouseOver: (e) => {
          setSourceCell(sourceCellAt(e))
        }
      })}
    </Tooltip>
  )
}
