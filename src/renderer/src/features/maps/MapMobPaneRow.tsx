// MapMobPaneRow.tsx — the pieces of ONE sidebar row that are not the row itself: its caption
// (the facts note and the wish-list clause) and the page door wrapped around it.
//
// Split out of MapMobPane.tsx when that file reached the repo's 400-code-line factoring ceiling —
// the LootChrome precedent (JOS-160): nothing here changed in the move except where it lives.
// The seam is the one the file already had: MapMobPane owns the sections, the rows and the
// header; this file owns what a row SAYS under its name and how it opens a page. `rowCaption`
// returns a node rather than a string because the wished drop names inside it are links.

import type { JSX, ReactNode } from 'react'
import { Box, IconButton, ListItem, Stack, Typography } from '@mui/material'
import PlaceIcon from '@mui/icons-material/Place'
import OpenInNewIcon from '@mui/icons-material/OpenInNew'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import BookmarkIcon from '@mui/icons-material/Bookmark'
import BookmarkBorderIcon from '@mui/icons-material/BookmarkBorder'
import AlarmIcon from '@mui/icons-material/Alarm'
import AlarmAddIcon from '@mui/icons-material/AlarmAdd'
import type { MapPaneRow } from './mobPins'
import { coordText, type CopySpot } from './waypoint'
import { TRACK_COLOR } from './mapTrack'
// The app's one item-name link span (dotted underline, hand only when routed) — the same node the
// gear table, the wish list and the plan draw, so a wished drop here reads and routes like theirs.
import { DonorName } from '../planner/PlannerChips'
import { Tooltip } from '../../lib/Tooltip'
import { KnownItemTooltip } from '../../lib/KnownItemTooltip'

/**
 * The one-line "and what else does this row know" text. Null when it knows nothing extra.
 *
 * The two "no pin" reasons are DIFFERENT FACTS and are said differently: a page that stated
 * nothing, and a page that stated a position but named several zones so it cannot be attributed
 * to this map. Collapsing them into one message would misreport the second as missing data.
 * The wish-list clause joins it on the same caption, but is built in `rowCaption` — its item
 * names are links, so it is a node, not a string.
 */
export function rowNote(row: MapPaneRow): string | null {
  if (row.kind !== 'mob') return null
  if (row.unattributable) return `position stated, but the page lists ${String(row.zoneCount)} zones`
  if (row.pins.length === 0) return 'no location on the wiki page'
  if (row.pins.length > 1) return `${String(row.pins.length)} spawn points`
  return null
}

/**
 * The wish-list clause of a row's caption: "drops X, Y (wish list)" with each name a Loot link.
 *
 * `stopPropagation` (only when routed) so the click opens the item, not the row's pin — and
 * `pointerEvents:'auto'` because an unlocatable mob's row button is DISABLED, which turns pointer
 * events off for the whole subtree: the mob has no spot on this map, but its drop still has a page.
 * Each name hovers with the click-through item card (owner ask, 2026-10-03: no bare item names).
 */
function WishDrops({ names, onOpenLoot }: { names: readonly string[]; onOpenLoot?: ((name: string) => void) | undefined }): JSX.Element {
  return (
    <Box
      component="span"
      onClick={onOpenLoot == null ? undefined : (e) => { e.stopPropagation() }}
      sx={onOpenLoot == null ? undefined : { pointerEvents: 'auto' }}
    >
      {'drops '}
      {names.map((n, i) => (
        <Box component="span" key={n}>
          {i > 0 && ', '}
          <KnownItemTooltip name={n} clickThrough>
            <span>
              <DonorName name={n} onOpen={onOpenLoot} />
            </span>
          </KnownItemTooltip>
        </Box>
      ))}
      {' (wish list)'}
    </Box>
  )
}

/** The caption under a row's name: the facts note, the wish clause, both, or nothing. */
export function rowCaption(
  row: MapPaneRow,
  wished: readonly string[] | undefined,
  onOpenLoot: ((name: string) => void) | undefined
): ReactNode {
  const note = rowNote(row)
  const hasWish = wished != null && wished.length > 0
  if (note == null && !hasWish) return null
  return (
    <>
      {/* Its own hover (review 2026-12-16: "2 spawn points" lines cut at 1280), live even on a disabled row, whose
          button turns pointer events off; the wish clause's names keep their item cards, so the hover is the note's. */}
      {note != null && (
        <Box component="span" title={note} sx={{ pointerEvents: 'auto' }}>
          {note}
        </Box>
      )}
      {note != null && hasWish && ' - '}
      {hasWish && <WishDrops names={wished} onOpenLoot={onOpenLoot} />}
    </>
  )
}

/**
 * Every this-zone row is this tall, so the sections can window (useWindowedRows is fixed-height):
 * a name line and a caption line (20 px each, both `noWrap`) with the dense button's padding.
 */
export const PANE_ROW_HEIGHT = 48

const CAPTION_SLOT = { variant: 'caption', noWrap: true } as const

/**
 * The caption line's props. One line in a fixed-height row (`PANE_ROW_HEIGHT`), so a caption wider than the pane's
 * max width ellipsizes ("position stated, but the page lists 2 zones" does, at any window width). A mob's caption is
 * then said whole by its card, marked `data-hover-card` as the Gear table's long names are (tests/e2e/clipGuards.mts):
 * the card's "Where:" line is this `rowNote` and its drops carry the wish-list marks. The card opens on the name
 * (MapMobCard.tsx `MobRowName`), which takes the pointer even on a disabled row. A label's caption keeps the row's
 * plain title.
 */
export function captionSlot(row: MapPaneRow): typeof CAPTION_SLOT | (typeof CAPTION_SLOT & { 'data-hover-card': 'mob' }) {
  return row.kind === 'mob' ? { ...CAPTION_SLOT, 'data-hover-card': 'mob' } : CAPTION_SLOT
}

const NAME_SLOT = { variant: 'body2', noWrap: true } as const

/** The name line's props: a mob's name past the pane's max width ellipsises and its card (which opens on it) says it
 *  whole, marked `data-hover-card` as the caption is; a label's name keeps the row's plain title. */
export function nameSlot(row: MapPaneRow): typeof NAME_SLOT | (typeof NAME_SLOT & { 'data-hover-card': 'mob' }) {
  return row.kind === 'mob' ? { ...NAME_SLOT, 'data-hover-card': 'mob' } : NAME_SLOT
}

/** What a row's action buttons act on: copy its /waypoint, put it on the track list. */
export interface RowActions {
  tracked: boolean
  /** Tracked because the Timers tab watches it; the bookmark cannot untrack it. */
  auto?: boolean
  /** On the Timers tab, and the button that adds or removes it (mob rows only). */
  timed?: boolean
  onToggleTimer?: (row: MapPaneRow) => void
  onToggleTrack: (row: MapPaneRow) => void
  onCopy: (p: CopySpot, what?: string) => void
}

/** Add the mob to Timers (and track it), or take it off Timers. */
function TimerButton({ timed, onClick }: { timed: boolean; onClick: () => void }): JSX.Element {
  return (
    <Tooltip title={timed ? 'On the Timers tab - click to remove the timer' : 'Add a respawn timer (also tracks it on the map)'}>
      <IconButton size="small" data-testid="maps-pane-timer" aria-pressed={timed} onClick={onClick}>
        {timed ? <AlarmIcon sx={{ fontSize: 15, color: TRACK_COLOR }} /> : <AlarmAddIcon sx={{ fontSize: 15 }} />}
      </IconButton>
    </Tooltip>
  )
}

function trackTip(a: RowActions): string {
  if (a.auto === true) return 'Tracked because it is on the Timers tab; remove the timer to untrack'
  return a.tracked ? 'Stop tracking' : 'Track: ring it on the map and show it on the Map pins overlay'
}

/** Where a row's copy goes: a label's own point with its elevation, a mob's first spawn point with
 *  the height its page stated and its name (the player's own /loc beside it can give a height). */
function copyTarget(row: MapPaneRow): CopySpot | null {
  if (row.kind === 'label') return { x: row.point.x, y: row.point.y, z: row.point.z }
  const first = row.pins[0]
  if (first === undefined) return null
  return { x: first.x, y: first.y, ...(first.z === undefined ? {} : { z: first.z }), mob: row.name }
}

/** Wraps a row's button with its actions: copy /waypoint and track (map-waypoints) when the row
 *  has a spot, and the mob-page door — all OUTSIDE the button, so a row whose jump or pin is
 *  disabled (no map, no stated spot) still offers the page, which is live regardless. */
export function WithRowActions({
  row,
  actions,
  onOpen,
  children
}: {
  row: MapPaneRow
  actions: RowActions
  onOpen?: (() => void) | undefined
  children: ReactNode
}): JSX.Element {
  const target = copyTarget(row)
  if (target == null && onOpen == null) return <>{children}</>
  // The buttons sit IN the row's flex line, after the row button, never floated over it: floated,
  // they covered the level column (owner, 2026-10-13). Dimmed until the row is hovered or focused.
  return (
    <ListItem disablePadding sx={{ height: PANE_ROW_HEIGHT, '&:hover .row-acts, & .row-acts:focus-within': { opacity: 1 } }}>
      <Box sx={{ flexGrow: 1, minWidth: 0, display: 'flex' }}>{children}</Box>
      <Stack direction="row" className="row-acts" sx={{ alignItems: 'center', flexShrink: 0, opacity: 0.45, pr: 0.5 }}>
          {target != null && (
            <Tooltip title={`Copy the /waypoint command for this spot ${coordText(target)}`}>
              <IconButton size="small" data-testid="maps-pane-copy" onClick={() => { actions.onCopy(target, row.name) }}>
                <ContentCopyIcon sx={{ fontSize: 14 }} />
              </IconButton>
            </Tooltip>
          )}
          {target != null && (
            <Tooltip title={trackTip(actions)}>
              <IconButton
                size="small"
                data-testid="maps-pane-track"
                aria-pressed={actions.tracked}
                onClick={() => { actions.onToggleTrack(row) }}
              >
                {actions.tracked ? <BookmarkIcon sx={{ fontSize: 15, color: TRACK_COLOR }} /> : <BookmarkBorderIcon sx={{ fontSize: 15 }} />}
              </IconButton>
            </Tooltip>
          )}
          {row.kind === 'mob' && actions.onToggleTimer != null && (
            <TimerButton timed={actions.timed === true} onClick={() => { actions.onToggleTimer?.(row) }} />
          )}
          {onOpen != null && (
            <Tooltip title="Open this mob's page">
              <IconButton size="small" data-testid="maps-pane-open-mob" onClick={onOpen}>
                <OpenInNewIcon sx={{ fontSize: 15 }} />
              </IconButton>
            </Tooltip>
          )}
      </Stack>
    </ListItem>
  )
}

/** The mob-page door alone, for the cross-zone rows: a waypoint only paths inside your own zone,
 *  so a row from another map carries no copy or track. */
export function WithPageDoor({ onOpen, children }: { onOpen: () => void; children: ReactNode }): JSX.Element {
  return (
    <ListItem disablePadding secondaryAction={
      <Tooltip title="Open this mob's page">
        <IconButton size="small" edge="end" data-testid="maps-pane-open-mob" onClick={onOpen}>
          <OpenInNewIcon sx={{ fontSize: 15 }} />
        </IconButton>
      </Tooltip>
    }>
      {children}
    </ListItem>
  )
}

/** The pin affordance: present exactly when the row has a real coordinate behind it. `wished`
 *  swaps it into the wish lane (`success.main`) — the same rule the surface's pins paint by,
 *  and its own tone because the /loc crosshair owns `info` (MapMobPins.tsx header). */
export function PinMark({ locatable, wished }: { locatable: boolean; wished?: boolean }): JSX.Element {
  return (
    <Box sx={{ width: 18, display: 'flex', justifyContent: 'center', flexShrink: 0, pt: 0.25 }}>
      {locatable ? (
        <PlaceIcon
          data-testid="maps-pane-pin"
          sx={{ fontSize: 15, color: wished === true ? 'success.main' : 'warning.main' }}
        />
      ) : (
        // Deliberately EMPTY, not a greyed pin: a dimmed marker still reads as "there is a
        // position here, somewhere", and there is not.
        <Box sx={{ width: 15 }} />
      )}
    </Box>
  )
}

/** The heading that names an AUTHORITY. Every list in this pane sits under exactly one. */
export function SectionHead({ title, note }: { title: string; note: string }): JSX.Element {
  return (
    <Stack direction="row" spacing={0.75} sx={{ alignItems: 'baseline', px: 1 }}>
      <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 600 }}>
        {title}
      </Typography>
      <Typography variant="caption" sx={{ color: 'text.disabled' }} noWrap>
        {note}
      </Typography>
    </Stack>
  )
}
