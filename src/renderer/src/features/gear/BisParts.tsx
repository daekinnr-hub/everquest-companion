// gear/BisParts.tsx — THE PIECES OF A BEST IN SLOT SHEET, shared by the Gear tab's (BisCells.tsx,
// BisCompare.tsx) and the Pet Den's (pets/PetsBis.tsx; Malkil, 2026-12-12: "structured similar to the
// Gear BiS tab"): the card and its amber border, the item line with its wish list and exclude buttons (and
// the Gear tab's lock), the tags (BisTags.tsx), the next-best rows, and the hover's lines and compare table. What an item
// is worth and what the words say is each sheet's own.

import { createContext, useContext, useEffect, useMemo, useState, type DOMAttributes, type DragEvent, type JSX, type MouseEvent, type ReactNode } from 'react'
import { Box, IconButton, Link, Menu, MenuItem, Stack, Tooltip, Typography } from '@mui/material'
import AddIcon from '@mui/icons-material/Add'
import CheckIcon from '@mui/icons-material/Check'
import LockIcon from '@mui/icons-material/Lock'
import LockOutlinedIcon from '@mui/icons-material/LockOutlined'
import SwapHorizIcon from '@mui/icons-material/SwapHoriz'
import { goodBadTint } from '@shared/goodBad'
import type { GearRow } from '@shared/planner/gear'
import { SOURCE_NOT_STATED } from '@shared/planner/sourceText'
import { ItemIcon } from '../../lib/ItemIcon'
import { LootedByYou, useLootedWhere } from '../../lib/lootedByYou'
import { ItemPlaceChip, MobPlaceChips, useItemPlaceOf } from '../../lib/mobPlaces'
import { AlignedGrid } from '../../lib/AlignedGrid'
import { useMeasure } from '../../lib/useColumnFit'
import { CARD_TIP_SX } from '../../lib/Tooltip'
import { HoverQuiet, QuietSlot, useQuietHover, type QuietHover } from '../../lib/quietHover'
import { ExcludeButton } from './BisExcluded'
import type { ExcludedItems } from './excludedItems'
import type { BisWishes } from './useBisWishes'
import { SHEET_CARD_FLOOR, sheetCardMin, type CardLines } from './sheetCardWidth'
import type { CardTag } from './BisTags'

/** The hover's own surface: SOLID, not the theme's paper (the owner's screenshot showed the cards behind bleeding through). */
const TIP_SLOT = { tooltip: { sx: { ...CARD_TIP_SX, maxWidth: 400 } } }

// The tags (CardTag, ownedTag, CardTags) live in BisTags.tsx; the Pet Den's sheet still reads them from here.
export { CardTags, ownedTag, type CardTag } from './BisTags'

/** What every item on a sheet can do: open, go on the wish list, be excluded. */
export interface ItemDoors {
  wishes: BisWishes
  /** the items taken off the sheet, and the button that takes one off */
  excluded: ExcludedItems
  onOpenLoot?: (item: string) => void
}

/** The "+" (owner: *"Button with a + that on hover says "add to wishlist""*); a tick once it is on the list, which takes it off again. */
function WishButton({ row, wishes }: { row: GearRow; wishes: BisWishes }): JSX.Element | null {
  const { onToggle } = wishes
  if (onToggle === undefined) return null
  const wished = wishes.wished.has(row.key)
  return (
    <Tooltip title={wished ? 'On your wish list (click to take it off)' : 'Add to wishlist'}>
      <IconButton
        size="small"
        data-testid="bis-wish"
        aria-label={wished ? 'Remove from wish list' : 'Add to wishlist'}
        onClick={(e: MouseEvent) => {
          e.stopPropagation()
          onToggle(row, wished)
        }}
        sx={{ p: 0.25, color: wished ? 'success.main' : 'text.secondary' }}
      >
        {wished ? <CheckIcon sx={{ fontSize: 16 }} /> : <AddIcon sx={{ fontSize: 16 }} />}
      </IconButton>
    </Tooltip>
  )
}

/**
 * THE LOCK (owner, 2026-12-14: *"a Lock icon on each suggestion (primary and the 5 next bests) so someone can say no, i
 * want this item always in this slot"*): on a card's item and each Next best row of a sheet that locks (the Gear tab's).
 * `locked`: this item is the one locked in this card's slot.
 */
export interface LockDoor {
  locked: boolean
  onToggle: () => void
  /** why the button is greyed (no character yet); null when it works */
  blocked: string | null
}

export const LOCKED_TIP = 'Locked: always in this slot. Click to unlock'
export const LOCK_TIP = 'Lock: always put this item in this slot'

/** The lock: filled and in the primary colour while on, an outline while off. */
export function LockButton({ lock }: { lock: LockDoor }): JSX.Element {
  return (
    <Tooltip title={lock.blocked ?? (lock.locked ? LOCKED_TIP : LOCK_TIP)}>
      {/* The span carries the hover while the button is greyed. */}
      <span>
        <IconButton
          size="small"
          data-testid="bis-lock"
          data-locked={lock.locked ? 'true' : undefined}
          aria-label={lock.locked ? 'Unlock' : 'Lock in this slot'}
          aria-pressed={lock.locked}
          disabled={lock.blocked !== null}
          onClick={(e: MouseEvent) => {
            e.stopPropagation()
            lock.onToggle()
          }}
          sx={{ p: 0.25, color: lock.locked ? 'primary.main' : 'text.secondary' }}
        >
          {lock.locked ? <LockIcon sx={{ fontSize: 16 }} /> : <LockOutlinedIcon sx={{ fontSize: 16 }} />}
        </IconButton>
      </span>
    </Tooltip>
  )
}

/** A card's item: its icon, its name (the link), its buttons (wish list, exclude, and the lock where the sheet locks). */
export function ItemLine({ row, doors, lock }: { row: GearRow; doors: ItemDoors; lock?: LockDoor }): JSX.Element {
  return (
    <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', minWidth: 0 }} data-testid="bis-item-line">
      <ItemIcon name={row.name} />
      {/* ONLY THE NAME IS THE LINK (owner: *"if i'm clikcing to the RIGHT of the text for the item name, don't make
          that a hyperlink"*): the box takes the row's width, the link only its text, so a click beside the
          name falls through to the card and opens the next five. */}
      <Box sx={{ flex: 1 }}>
        <Link component="button" variant="body2" underline="hover" data-testid="bis-cell-item" onClick={(e: MouseEvent) => { e.stopPropagation(); doors.onOpenLoot?.(row.name) }} sx={{ fontWeight: 600, textAlign: 'left', maxWidth: '100%' }}>
          {row.name}
        </Link>
      </Box>
      <ItemButtons row={row} doors={doors} lock={lock} />
    </Stack>
  )
}

/** The item's buttons, in a `QuietSlot`: while the pointer is on one, the card's or the row's compare stays shut (owner, 2026-12-15). */
function ItemButtons({ row, doors, lock }: { row: GearRow; doors: ItemDoors; lock?: LockDoor }): JSX.Element {
  return (
    <QuietSlot gap={0.75}>
      <WishButton row={row} wishes={doors.wishes} />
      <ExcludeButton row={row} excluded={doors.excluded} />
      {lock !== undefined && <LockButton lock={lock} />}
    </QuietSlot>
  )
}

/**
 * The next five. `onInner` tells the card to hold its own hover back while one of the rows' is up.
 */
export function NextBestList({ label = 'Next best', empty, onInner, children }: { label?: string; empty: boolean; onInner: (on: boolean) => void; children: ReactNode }): JSX.Element {
  return (
    <Stack sx={{ borderTop: 1, borderColor: 'divider', pt: 0.5 }} spacing={0.25} data-testid="bis-cell-next" onMouseEnter={() => onInner(true)} onMouseLeave={() => onInner(false)}>
      <Typography variant="overline" sx={{ color: 'text.secondary' }}>{label}</Typography>
      {empty && <Typography variant="caption" sx={{ color: 'text.secondary' }}>None.</Typography>}
      {children}
    </Stack>
  )
}

/**
 * One next-best item; the one worn in this cell is highlighted (owner: *"it needs to indicate that row is
 * worn"*). Each row has its own hover comparing IT with what is worn (owner: *"when i hover over a next
 * best, can we compare that hovred next best item to what i'm wearing?"*). `mark` is the word a worn row
 * carries, `notes` the small words on the line under the name ("ratio 1.47", "untrained", "owned"). `badges`: card
 * tags said after the name in the mark's place (the "$" and the "?", `BisTags.nameBadges`), then the item's place chip
 * (Raid / Dungeon Crawl loot, `ItemPlaceChip`); sheetCardWidth.ts counts them with the name.
 */
export function NextBestRow({ row, mark, badges = [], score, compare, notes, doors, lock }: { row: GearRow; mark?: string; badges?: readonly CardTag[]; score: number; compare: JSX.Element; notes?: ReactNode; doors: ItemDoors; lock?: LockDoor }): JSX.Element {
  const on = mark !== undefined
  const hover = useQuietHover()
  const place = useItemPlaceOf()(row)
  return (
    <Tooltip placement="right-start" enterDelay={250} enterNextDelay={100} leaveDelay={80} open={hover.open} onOpen={hover.onOpen} onClose={hover.onClose} title={compare} slotProps={TIP_SLOT}>
      <Stack
        direction="row"
        spacing={0.75}
        data-testid="bis-next-row"
        data-worn={on ? 'true' : undefined}
        onMouseLeave={hover.onLeave}
        sx={{ alignItems: 'center', px: 0.5, mx: -0.5, borderRadius: 0.5, bgcolor: on ? goodBadTint('good', 'rgb(102, 187, 106)', 18) : undefined, outline: on ? '1px solid' : 'none', outlineColor: 'success.main' }}
      >
        <HoverQuiet.Provider value={hover.quiet}>
          <ItemIcon name={row.name} />
          {/* ONE LINE PER ROW (owner, 2026-12-12, names broken letter by letter, "Shiss / ar / Fangs": "we need to make
              sure this type of thing NEVER happens again!"; 2026-12-16, a name with its Raid chip wrapped to three lines):
              the name never wraps, never breaks inside a word, and ellipsises (its whole text on hover) only past the card's
              width, which is worked out to hold it (sheetCardWidth.ts); its marks and place chip never leave its line. The
              notes sit on a line of their own under it. */}
          <Box sx={{ flex: 1, minWidth: 0 }} data-testid="bis-next-name">
            <Typography variant="caption" component="div" sx={{ display: 'flex', alignItems: 'center', minWidth: 0 }}>
              <Box component="span" title={row.name} data-testid="bis-next-name-text" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>{row.name}</Box>
              <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', flexShrink: 0, whiteSpace: 'nowrap' }}>
                {on && <Box component="span" sx={{ ml: 0.5, color: 'success.main', fontWeight: 700 }}>{mark}</Box>}
                {badges.map((badge) => (
                  <Box key={badge.label} component="span" title={badge.title} data-testid={badge.testId} onMouseEnter={() => hover.quiet(true)} onMouseLeave={() => hover.quiet(false)} sx={{ ml: 0.5, color: 'text.secondary', fontWeight: 700 }}>{badge.label}</Box>
                ))}
                <ItemPlaceChip at={place} />
              </Box>
            </Typography>
            {notes ? <Stack direction="row" spacing={0.75} useFlexGap sx={{ flexWrap: 'wrap', lineHeight: 1.2 }} data-testid="bis-next-notes">{notes}</Stack> : null}
          </Box>
          <Typography variant="caption" sx={{ color: 'text.secondary', fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>{score.toFixed(1)}</Typography>
          <ItemButtons row={row} doors={doors} lock={lock} />
        </HoverQuiet.Provider>
      </Stack>
    </Tooltip>
  )
}

/** A slot with a suggested change is tinted as well as bordered, so the suggestions stand out in a row of cards (owner: *"can we change the background slightly too not just the border? this way the recomendations POP"*). */
function cardBorder(open: boolean, differs: boolean): { border: number; borderColor: string; p: string | number; bgcolor: string } {
  return { border: differs ? 2 : 1, borderColor: open ? 'primary.main' : differs ? 'warning.main' : 'divider', p: differs ? '7px' : 1, bgcolor: differs ? 'rgba(255, 167, 38, 0.13)' : 'background.paper' }
}

/**
 * A CARD THAT TRADES ITS ITEM WITH ANOTHER CARD'S (owner, 2026-12-13, the Best in slot sheet's Any slots): dragged onto
 * a card that may take it, with the browser's own drag and drop as the tier board's chips. Only a card the dragged one
 * may swap with takes the drop; any other gives no drop cursor. The header's swap button (`SwapMenu`) does the same
 * from a click or the keyboard, so nothing is drag-only.
 */
export interface CardMove {
  /** the card has somewhere to go: it can be dragged */
  draggable: boolean
  onDragStart: () => void
  onDragEnd: () => void
  /** a card is being dragged and may be dropped here */
  droppable: boolean
  onDrop: () => void
  /** the header's swap button */
  menu?: ReactNode
}

const MOVE_TYPE = 'text/plain'

/** The drag and drop handlers for a card; none without `move`. */
function moveHandlers(cell: string, move: CardMove | undefined, setOver: (on: boolean) => void): DOMAttributes<HTMLDivElement> & { draggable?: boolean } {
  if (move === undefined) return {}
  const drop = move.droppable
    ? {
        onDragOver: (e: DragEvent) => {
          e.preventDefault()
          e.dataTransfer.dropEffect = 'move'
          setOver(true)
        },
        onDragLeave: () => setOver(false),
        onDrop: (e: DragEvent) => {
          e.preventDefault()
          setOver(false)
          move.onDrop()
        }
      }
    : {}
  const drag = move.draggable
    ? {
        draggable: true,
        onDragStart: (e: DragEvent) => {
          e.dataTransfer.setData(MOVE_TYPE, cell)
          e.dataTransfer.effectAllowed = 'move'
          move.onDragStart()
        },
        onDragEnd: () => move.onDragEnd()
      }
    : {}
  return { ...drag, ...drop }
}

/** A drop target is outlined while a card is dragged, the one under the pointer brighter. */
function dropOutline(move: CardMove | undefined, over: boolean): { outline?: string; outlineColor?: string; outlineOffset?: number } {
  if (move?.droppable !== true) return {}
  return { outline: '2px dashed', outlineColor: over ? 'primary.light' : 'primary.main', outlineOffset: 2 }
}

/** One cell a card can trade with: its label and the item it holds. */
export interface SwapTarget {
  cell: string
  label: string
  item: string
}

/**
 * THE SWAP MENU SITS ABOVE THE HOVER (owner, 2026-12-14: *"I can't select swap because the hover keeps appearing
 * ontop"*). The card's compare hover is a Tooltip (z-index 1500) and a Menu sits at 1300, so the hover covered the
 * menu's items. The card hears here when its menu opens or closes and keeps its hover shut meanwhile; the menu is
 * drawn above any tooltip as a backstop.
 */
const SwapMenuOpen = createContext<((open: boolean) => void) | null>(null)

/** The card's swap button and its menu of the cells it can trade with (`CardMove`); nothing when there are none. */
export function SwapMenu({ targets, onPick }: { targets: readonly SwapTarget[]; onPick: (cell: string) => void }): JSX.Element | null {
  const [anchor, setOpenAnchor] = useState<HTMLElement | null>(null)
  const report = useContext(SwapMenuOpen)
  const setAnchor = (el: HTMLElement | null): void => {
    setOpenAnchor(el)
    report?.(el !== null)
  }
  if (targets.length === 0) return null
  return (
    <>
      <Tooltip title="Swap with another slot">
        <IconButton
          size="small"
          aria-label="Swap with another slot"
          aria-haspopup="menu"
          data-testid="bis-swap"
          onClick={(e: MouseEvent<HTMLElement>) => {
            e.stopPropagation()
            setAnchor(e.currentTarget)
          }}
          sx={{ p: 0.25, color: 'text.secondary' }}
        >
          <SwapHorizIcon sx={{ fontSize: 16 }} />
        </IconButton>
      </Tooltip>
      {/* React passes a portal's clicks up to the card, which would open its next five: stopped here. */}
      <Menu
        open={anchor !== null}
        anchorEl={anchor}
        onClose={() => setAnchor(null)}
        onClick={(e: MouseEvent) => e.stopPropagation()}
        data-testid="bis-swap-menu"
        sx={{ zIndex: (t) => t.zIndex.tooltip + 1 }}
      >
        {targets.map((t) => (
          <MenuItem
            key={t.cell}
            dense
            data-testid="bis-swap-target"
            data-cell={t.cell}
            onClick={() => {
              setAnchor(null)
              onPick(t.cell)
            }}
          >
            <Typography variant="body2">
              {`Swap with ${t.label}: `}
              <Box component="span" sx={{ fontWeight: 600 }}>{t.item}</Box>
            </Typography>
          </MenuItem>
        ))}
      </Menu>
    </>
  )
}

export interface SheetCardProps {
  /** the cell's id, for the specs */
  cell: string
  label: string
  score?: number
  /** THE DIFFERENCE BORDER (owner: *"do some sort of border if there is a suggested difference for the slot"*) */
  differs: boolean
  /** something is worn in the cell */
  worn: boolean
  open: boolean
  onToggle: () => void
  /** the hover: the item against what is worn */
  compare: JSX.Element
  /** the next five, drawn while the card is open */
  next: (onInner: (on: boolean) => void) => JSX.Element
  /** trading its item with another card's (`CardMove`); absent on a sheet that does not rearrange */
  move?: CardMove
  children: ReactNode
}

/**
 * The card's hover, kept shut while the pointer is on one of its buttons (`QuietSlot`: the swap button, the item's +,
 * Exclude and lock, a tag with a hover; owner, 2026-12-15), its swap menu is open, or a card is dragged (`SwapMenuOpen`;
 * owner, 2026-12-14). `inner`: the pointer is in the open card's Next best list, whose rows have hovers of their own.
 */
function useCardHover(move: CardMove | undefined, inner: boolean): QuietHover & { onMenu: (on: boolean) => void; onDrag: (on: boolean) => void } {
  const [menuOpen, setMenuOpen] = useState(false)
  const [dragging, setDragging] = useState(false)
  const base = useQuietHover(menuOpen || dragging || move?.droppable === true)
  const shut = (on: boolean, set: (on: boolean) => void): void => {
    set(on)
    if (on) base.onClose()
  }
  return {
    ...base,
    open: base.open && !inner,
    // The menu's backdrop takes the pointer, so the swap button never hears it leave: forget it was on the button.
    onMenu: (on) => {
      base.quiet(false)
      shut(on, setMenuOpen)
    },
    onDrag: (on) => shut(on, setDragging)
  }
}

/** The header's swap button, in a `QuietSlot` that tells the card's hover the pointer is on it. */
function SwapSlot({ menu, onMenu }: { menu: ReactNode; onMenu: (on: boolean) => void }): JSX.Element {
  return (
    <QuietSlot>
      <SwapMenuOpen.Provider value={onMenu}>{menu}</SwapMenuOpen.Provider>
    </QuietSlot>
  )
}

/** One card: its label and score, the item, the hover, and the next five on a click. */
export function SheetCard({ cell, label, score, differs, worn, open, onToggle, compare, next, move, children }: SheetCardProps): JSX.Element {
  const [inner, setInner] = useState(false)
  const [over, setOver] = useState(false)
  const hover = useCardHover(move, inner)
  // A list closed under the pointer never sends its mouse-leave; the card's hover must come back.
  useEffect(() => {
    if (!open) setInner(false)
  }, [open])
  const handlers = moveHandlers(cell, move, setOver)
  return (
    <Tooltip placement="right-start" enterDelay={350} enterNextDelay={200} leaveDelay={80} open={hover.open} onOpen={hover.onOpen} onClose={hover.onClose} title={compare} slotProps={TIP_SLOT}>
      <Box
        data-testid="bis-cell"
        data-cell={cell}
        data-differs={differs ? 'true' : undefined}
        data-worn={worn ? 'true' : undefined}
        data-drop={move?.droppable === true ? 'true' : undefined}
        onClick={onToggle}
        onMouseLeave={hover.onLeave}
        {...handlers}
        onDragStart={(e: DragEvent<HTMLDivElement>) => {
          hover.onDrag(true)
          handlers.onDragStart?.(e)
        }}
        onDragEnd={(e: DragEvent<HTMLDivElement>) => {
          hover.onDrag(false)
          handlers.onDragEnd?.(e)
        }}
        sx={{
          ...cardBorder(open, differs),
          ...dropOutline(move, over),
          borderRadius: 1,
          display: 'flex',
          flexDirection: 'column',
          gap: 0.25,
          minWidth: 0,
          cursor: 'pointer'
        }}
      >
        <HoverQuiet.Provider value={hover.quiet}>
          <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center' }}>
            <Typography variant="overline" sx={{ color: 'text.secondary', lineHeight: 1.4 }}>{label}</Typography>
            <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center' }}>
              {move?.menu !== undefined && <SwapSlot menu={move.menu} onMenu={hover.onMenu} />}
              {score !== undefined && <Typography variant="caption" sx={{ color: 'primary.main', fontVariantNumeric: 'tabular-nums' }}>{score.toFixed(1)}</Typography>}
            </Stack>
          </Stack>
          {children}
          {/* the open part: what lib/AlignedGrid.tsx lets hang below the card's row (GRID_EXTRA) */}
          {open && <Box data-grid-extra="true">{next(setInner)}</Box>}
        </HoverQuiet.Provider>
      </Box>
    </Tooltip>
  )
}

/**
 * The least card width for these cards' names (gear/sheetCardWidth.ts; owner, 2026-12-13, names squeezed onto three
 * lines beside the + and Exclude buttons): worked out once per change of the cards, in the theme's font, no DOM reads.
 */
export function useSheetCardMin(lines: readonly CardLines[]): number {
  const measure = useMeasure()
  return useMemo(() => sheetCardMin(lines, measure), [lines, measure])
}

/**
 * The cards' grid, one card open at a time. ALIGNED ROWS (owner, 2026-12-13, on the packed grid's staggered tops:
 * "ewwww ugly", "no longer aligned"), and THE OPEN CARD PUSHES ONLY ITS OWN COLUMN (2026-12-12, an open card's row
 * stretched its neighbours tall and empty: "some sort of stretch panel grid"): lib/AlignedGrid.tsx. Cards at least
 * `min` px wide (`useSheetCardMin`, never under 220).
 */
export function SheetGrid<T>({ cards, keyOf, card, min = SHEET_CARD_FLOOR }: { cards: readonly T[]; keyOf: (c: T) => string; card: (c: T, open: boolean, onToggle: () => void) => JSX.Element; min?: number }): JSX.Element {
  const [open, setOpen] = useState<string | null>(null)
  const items = cards.map((c) => {
    const key = keyOf(c)
    return { key, node: card(c, open === key, () => setOpen(open === key ? null : key)) }
  })
  return <AlignedGrid items={items} min={min} held={open} testId="bis-cells" />
}

// ---- the hover --------------------------------------------------------------------------------

/** An item in the hover: what it is to the card, its name, its score; `after`, quieter words after the name (the Gear hover's place, ` · Primary`). */
export function CompareLine({ label, name, score, after }: { label: string; name: string; score?: number; after?: string }): JSX.Element {
  return (
    <Stack direction="row" spacing={1} sx={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
      <Typography variant="caption" sx={{ minWidth: 0 }}>
        <Box component="span" sx={{ color: 'text.secondary' }}>{label} </Box>
        <Box component="span" sx={{ fontWeight: 600 }}>{name}</Box>
        {after !== undefined && <Box component="span" sx={{ color: 'text.secondary' }}>{after}</Box>}
      </Typography>
      {score !== undefined && <Typography variant="caption" sx={{ color: 'primary.main', fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>{score.toFixed(1)}</Typography>}
    </Stack>
  )
}

/** One stat of the compare table (bisText `CompareRow` is one). */
export interface StatPair {
  chip: string
  label: string
  best: string
  worn: string
  /** the change if the best item replaces the worn one, signed; `=` for none */
  diff: string
  ahead: 'best' | 'worn' | 'same'
  /** the row's hover: how a derived row is worked out (the Gear hover's Both hands) */
  title?: string
  /** the row's key when `chip` is not unique (one row per skill mod) */
  key?: string
  /** an estimate (a skill mod's row): drawn in italics, its Diff quieter */
  estimate?: boolean
}

/** A side's value as the table writes it: no sign and no "avg" (the Diff column carries the signs), 0 for a stat the item lacks. */
const sideText = (v: string): string => (v === '-' ? '0' : v.replace(/^\+/, '').replace(/ avg$/, ''))

/** Good for what a swap gains, bad for what it loses: the theme's tokens, so Preferences > Appearance's colorblind look recolours them. */
export const DIFF_COLOUR: Readonly<Record<StatPair['ahead'], string>> = { best: 'success.main', worn: 'error.main', same: 'text.disabled' }

/**
 * Worn, then best, then a Diff column, left to right as the change goes (owner, 2026-12-12: *"WORN -> Best order on
 * things"*) in the good / bad colours (owner, 2026-12-12: *"maybe we should
 * show stats on both, and a DIFF column and then GREEN/RED on which status change"*; he picked mockup A).
 */

export function CompareTable({ rows, head, against = 'Worn' }: { rows: readonly StatPair[]; head: string; against?: string }): JSX.Element {
  return (
    <Box component="table" sx={{ borderCollapse: 'collapse', '& td, & th': { fontSize: 12, py: 0.125, px: 0.75, textAlign: 'right' }, '& th': { color: 'text.secondary', fontWeight: 500 }, '& .stat': { textAlign: 'left' } }}>
      <thead>
        <tr>
          <th className="stat">Stat</th>
          <th>{against}</th>
          <th>{head}</th>
          <th>Diff</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <Box component="tr" key={r.key ?? r.chip} title={r.title} data-chip={r.chip} data-estimate={r.estimate === true ? 'true' : undefined} sx={r.estimate === true ? { fontStyle: 'italic' } : undefined}>
            <Box component="td" className="stat" sx={r.estimate === true ? { color: 'text.secondary' } : undefined}>{r.label}</Box>
            <Box component="td" sx={{ color: r.worn === '-' ? 'text.disabled' : undefined }}>{sideText(r.worn)}</Box>
            <Box component="td" sx={{ color: r.best === '-' ? 'text.disabled' : undefined }}>{sideText(r.best)}</Box>
            <Box component="td" data-testid="bis-diff" sx={{ color: DIFF_COLOUR[r.diff === '=' ? 'same' : r.ahead], fontWeight: r.diff === '=' ? 400 : r.estimate === true ? 500 : 700, fontVariantNumeric: 'tabular-nums' }}>{r.diff}</Box>
          </Box>
        ))}
      </tbody>
    </Box>
  )
}

/**
 * Where the item comes from, under the hover's table, and where you looted it. With no stated source, where you looted it
 * most is where to get it (owner, 2026-12-16: "Where to get it: Karnor's Castle · Enraged Pawbuster (your loot)").
 */
export function SourceLine({ text, item, mob }: { text: string; item: string; mob?: string }): JSX.Element {
  const yours = useLootedWhere(item)
  const fromLoot = text === SOURCE_NOT_STATED && yours !== undefined
  return (
    <Box sx={{ borderTop: 1, borderColor: 'divider', pt: 0.25 }}>
      <Typography variant="caption" component="div" data-testid="bis-source-line">
        <Box component="span" sx={{ color: 'text.secondary' }}>Where to get it: </Box>
        {fromLoot ? `${yours} (your loot)` : text}
        {!fromLoot && mob !== undefined && <MobPlaceChips mob={mob} />}
      </Typography>
      <LootedByYou item={item} fontSize={12} />
    </Box>
  )
}
