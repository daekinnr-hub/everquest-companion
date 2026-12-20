// The Maps tab's SIDEBAR — the way you find anything on a map: what the wiki says lives in this
// zone, what the map file itself labels, and what every other installed zone labels. One box over
// all three, click to light it up on the map.
//
// IT IS THE DEFAULT EXPERIENCE, and the toolbar carries no search of its own. The bar used to
// hold a `Search labels…` box with a This zone / All zones toggle beside it, which asked the user
// to choose an authority before typing and then answered in a fourth list somewhere else on
// screen. One box, three labelled sections, is the same corpus with the choice removed.
//
// THREE SECTIONS BECAUSE THERE ARE THREE SCOPES, and blurring them would be the unlabelled
// inference the world-model laws forbid. "Named mobs" is the committed wiki catalog joined to
// this zone; "Map labels" is the parser's own `MapData.points` — the same points already drawn
// on the surface, never re-parsed; "Other zones" is SOMEWHERE ELSE, which is a different MAP and
// not a different part of this one, and says so by living under its own heading. The first two
// scopes are this map and rank first by simply being above; the third is the rest of the world.
//
// THE THIRD SECTION CARRIES TWO AUTHORITIES AND NAMES BOTH PER ROW (JOS-135): the installed map
// packs' label text (`maps:search` with no zone) and the wiki bestiary matched on mob name. They
// are ranked into one list because they answer one question, and every row states its zone, its
// kind and what it can and cannot tell you — so a wiki claim never reads as a map fact.
//
// THE HONEST BIT IS THE PIN AFFORDANCE. Roughly four in five catalog pages state coordinates;
// the rest say "Various" or "?" (MEASURED, 2026-08-04: 6,283 of 7,866 state at least one). A mob
// with no stated position is STILL LISTED — it lives here, and that is the fact the pane exists
// to carry — but it has no pin mark, it is not clickable, and the header chip says how many of
// the listed mobs are placeable at all. There is no zone-centre fallback and there must never be
// one (world-model law 1).
//
// PURELY PRESENTATIONAL. Query, filtering and selection live in `useMapPane` one level up,
// because the SURFACE pins the same filtered rows this list shows: one derivation, two readers,
// never a frame out of step.
//
// FIXED HEIGHT, OWN SCROLLER (AGENTS.md: "a growing list lives in a FIXED-height scroll box").
// All three sections share one `flexGrow:1; minHeight:0; overflow:auto` column, so 343 mobs
// scroll inside the pane instead of pushing the map out of the window.
//
// THE PANE DOES NOT EXIST WHEN IT IS OFF. MapBody renders nothing rather than a zero-width box,
// so the map's flex child is the only thing in the row and the ResizeObserver sees one clean
// resize on close — no width animation, no fixed-size arithmetic, nothing that could feed back
// into its own measurement. Closing it is this pane's own button; reopening is the affordance
// MapBody floats over the map, because a control that hides a panel has to live somewhere the
// panel is not.

import { memo, useContext, useMemo, useRef, type JSX, type ReactNode, type RefObject } from 'react'
import {
  Box,
  Chip,
  IconButton,
  List,
  ListItemButton,
  ListItemText,
  Paper,
  Stack,
  TextField,
  Typography
} from '@mui/material'
import CloseIcon from '@mui/icons-material/Close'
import { mobKey } from '@shared/mobKey'
import type { CrossZoneRow, JumpTarget } from './crossZone'
// A row's caption and its page door live next door (the file is at the line ceiling).
import { PANE_ROW_HEIGHT, PinMark, SectionHead, WithRowActions, captionSlot, nameSlot, rowCaption, rowNote, type RowActions } from './MapMobPaneRow'
import { HitSection } from './MapPaneHits'
import type { FitColumn, FitMetrics } from '../../lib/columnFit'
import { useColumnFit } from '../../lib/useColumnFit'
import { MapTrackedSection } from './MapTrackedSection'
import type { ZoneTrack } from './useZoneTrack'
import type { CrawlMode } from './useCrawlMode'
import {
  MAX_PINS,
  isLocatable,
  type LabelPaneRow,
  type MapPaneRow,
  type MobPaneRow,
  type PaneCounts
} from './mobPins'
import type { MobTarget } from '../mobs/mobTarget'
import { Tooltip } from '../../lib/Tooltip'
import { useWindowedRows } from '../../lib/useWindowedRows'
// The Zone page's mob card and Loot here (owner, 2026-12-14; requirements/map-improvements.md).
import { CARD_DOOR, MobRowName, PinnedMobCard, UpgradeMark, cardAt, type PinnedCard } from './MapMobCard'
import { MapLootHere, PaneViewToggle } from './MapLootHere'
import { MapZoneDrops } from './MapZoneDrops'
import { HideJunkChip, NamedOnlyChip, PlaceModeNote, PlaceUnknownMark, ZonePlaceContext } from './zonePlace'
import { HideUnnamedChip, PaneHiddenNotes } from './MapPaneHidden'
import { MapsClearFilters } from './MapsClearFilters'
import { RowPortrait } from './MobPortrait'
import type { PaneView } from './useMapData'
import { FilterChip } from '../../components/FilterChip'

/** The pane's narrowest width. `flexShrink:0` so the map, not the list, absorbs a window resize. */
export const PANE_WIDTH = 268
/**
 * …AND IT GROWS TO ITS NAMES, up to `PANE_MAX_WIDTH` (owner, 2026-12-12: "just allow things to increase to
 * maximums if they need to (set some max)"). At a fixed 268 px a row's four buttons left a name about 100 px
 * ("Forager Gri…", "giant water…"); now the pane is as wide as the zone's longest name and level (or its
 * caption, the line under it) plus a row's fixed parts, measured in the app's font (`lib/columnFit.ts`),
 * and the map takes what is left. The bound grew by the row's 42 px picture when the picture came (review 2026-12-16:
 * six Chardok names cut, "Royal Sarnak H…", once the picture took its room); a name past it ellipsises and its card
 * says it whole.
 */
export const PANE_MAX_WIDTH = 360 + 42
/** A row's fixed parts: the button's padding (16 a side), the pin (18) and the gaps (6, 6), the four action
 *  buttons (25 each, 4 after), the pane's border and scrollbar, and a mob's 36 px picture with its gap (MobPortrait.tsx). */
const ROW_CHROME = 32 + 18 + 12 + 104 + 14 + 42
/** Text only: the gaps are in `ROW_CHROME`. */
const PANE_METRICS: FitMetrics = { size: 14, headSize: 14, headWeight: 400, pad: 0, headPad: 0 }
const PANE_FIT: readonly FitColumn<MapPaneRow>[] = [
  { id: 'name', label: '', kind: 'name', cell: (r) => r.name },
  { id: 'level', label: '', kind: 'number', size: 12, cell: (r) => (r.kind === 'mob' ? (r.level ?? '') : '') },
  { id: 'note', label: '', kind: 'text', size: 12, cell: (r) => rowNote(r) ?? '' }
]

/** The pane's width for a zone's rows: its widest line plus the row's fixed parts, between the two bounds. */
function usePaneWidth(mobs: readonly MapPaneRow[], labels: readonly MapPaneRow[]): number {
  const rows = useMemo(() => [...mobs, ...labels], [mobs, labels])
  const { widths: w } = useColumnFit(PANE_FIT, rows, PANE_METRICS)
  const line = Math.max((w.name ?? 0) + (w.level ?? 0) + 6, w.note ?? 0)
  return Math.min(PANE_MAX_WIDTH, Math.max(PANE_WIDTH, line + ROW_CHROME))
}

export interface MapMobPaneProps {
  /** Null ⇒ no zone is open, which the mob section states rather than showing an empty list. */
  zoneName: string | null
  /** Is a map actually DRAWN? The label section says which kind of nothing it is showing. */
  hasMap: boolean
  mobs: readonly MobPaneRow[]
  labels: readonly LabelPaneRow[]
  /** Matches in every OTHER zone, map labels and wiki mobs alike, under their own heading. */
  hits: readonly CrossZoneRow[]
  counts: PaneCounts
  query: string
  onQuery: (q: string) => void
  selectedId: string | null
  onSelect: (row: MapPaneRow) => void
  /** A cross-zone hit was clicked: change zone, then centre on it when it named a spot. */
  onHit: (to: JumpTarget) => void
  /** Row id → the wish-list drops that mob carries — the surface's pins read the SAME map. */
  wishes: ReadonlyMap<string, readonly string[]>
  /** Open the mob's own page (the Mobs tab drill-in). Absent ⇒ no mob row carries a page button —
   *  neither this zone's rows nor the cross-zone hits, which are the same catalog rows. */
  onOpenMob?: (target: MobTarget) => void
  /** Open an item's Loot drill-down. Absent ⇒ a wished drop's name is plain text, no affordance. */
  onOpenLoot?: (name: string) => void
  /** The Gear area's Best in slot tab (the Loot here upgrades note's link). */
  onOpenBis?: (() => void) | undefined
  /** The drawn pin set hit its ceiling — said out loud rather than quietly trimmed. */
  pinsCapped: boolean
  /** The track list for this map, the /waypoint copy, and the centring a tracked row's click does. */
  track: ZoneTrack
  /** Crawl mode's switch and the mobs killed this visit, whose rows are dimmed. */
  crawl: CrawlMode
  onCopy: RowActions['onCopy']
  onCenter: (x: number, y: number) => void
  onClose: () => void
  /** Every mob row of the zone, unfiltered: Loot here names its mobs from these. */
  allMobs: readonly MobPaneRow[]
  /** The mob list or Loot here, and the toggle between them. */
  view: PaneView
  onView: (view: PaneView) => void
  /** The mob card pinned open (one at a time), and the doors that open and close it. */
  card: PinnedCard | null
  onCard: (card: PinnedCard) => void
  onCloseCard: () => void
}

/** What one row renders from, every entry a primitive or a held reference, so `memo` holds. */
interface RowProps {
  row: MapPaneRow
  selected: boolean
  wished?: readonly string[] | undefined
  /** Crawl mode: you killed this mob on this visit, so the row is dimmed. */
  crawled: boolean
  tracked: boolean
  auto: boolean
  /** On the Timers tab; undefined for a label row, which carries no timer button. */
  timed?: boolean | undefined
  onToggleTrack: RowActions['onToggleTrack']
  onToggleTimer?: RowActions['onToggleTimer'] | undefined
  onCopy: RowActions['onCopy']
  onSelect: (row: MapPaneRow) => void
  onOpenMob?: ((target: MobTarget) => void) | undefined
  onOpenLoot?: ((name: string) => void) | undefined
  /** This row's card is the pinned one: its quick card stays shut. */
  pinned: boolean
  onCard: (card: PinnedCard) => void
}

/** A mob row is a card door (MapMobCard.tsx `CARD_DOOR`): its click pins its card, never closes the pinned one. */
const cardDoor = (row: MapPaneRow): Record<string, string> => (row.kind === 'mob' ? { [CARD_DOOR]: '' } : {})

// Memoized on its primitives: a zone's few hundred rows used to rebuild their action object and
// re-render on every pane render (a keystroke, a selection, a track toggle); now a row redraws
// only when something it shows moved. Fixed height (PANE_ROW_HEIGHT) so the section can window.
const Row = memo(function Row(p: RowProps): JSX.Element {
  const { row, selected, wished, crawled, onSelect, onOpenMob, onOpenLoot, pinned, onCard } = p
  const locatable = isLocatable(row)
  const level = row.kind === 'mob' ? row.level : undefined
  const button = (
    <ListItemButton
      dense
      disabled={!locatable}
      selected={selected}
      data-testid={row.kind === 'mob' ? 'maps-pane-mob' : 'maps-pane-label'}
      data-crawled={crawled ? 'true' : undefined}
      {...cardDoor(row)}
      onClick={(e) => {
        onSelect(row)
        // A mob row's click also pins its card (MapMobCard.tsx): ring the pin, read the card.
        const c = cardAt(row, e.currentTarget)
        if (c !== null) onCard(c)
      }}
      sx={{ gap: 0.75, alignItems: 'center', height: PANE_ROW_HEIGHT, py: 0, ...(crawled ? { opacity: 0.4 } : {}) }}
    >
      <PinMark locatable={locatable} wished={wished != null && wished.length > 0} />
      <RowPortrait row={row} />
      <ListItemText
        primary={<MobRowName row={row} locatable={locatable} pinned={pinned} onCard={onCard} />}
        secondary={rowCaption(row, wished, onOpenLoot)}
        // A mob's name is its card's anchor, which says all this; a label keeps the plain hover.
        title={row.kind === 'mob' ? undefined : [row.name, rowNote(row)].filter((t) => t != null && t !== '').join(': ')}
        sx={{ my: 0 }}
        slotProps={{ primary: nameSlot(row), secondary: captionSlot(row) }}
      />
      {row.kind === 'mob' && (
        <>
          <UpgradeMark mob={row.name} />
          <PlaceUnknownMark id={row.id} />
        </>
      )}
      {level !== undefined && level !== '' && (
        <Typography variant="caption" sx={{ color: 'text.disabled', flexShrink: 0 }}>
          {level}
        </Typography>
      )}
    </ListItemButton>
  )
  const onOpen = row.kind === 'mob' && onOpenMob != null ? () => { onOpenMob({ mob: row.name, entry: row.entry }) } : undefined
  const actions: RowActions = {
    tracked: p.tracked,
    auto: p.auto,
    onToggleTrack: p.onToggleTrack,
    onCopy: p.onCopy,
    ...(p.timed === undefined ? {} : { timed: p.timed, onToggleTimer: p.onToggleTimer })
  }
  return (
    <WithRowActions row={row} actions={actions} onOpen={onOpen}>
      {button}
    </WithRowActions>
  )
})

/** Crawl mode's switch (competitor-quick-wins, 2026-10-29): off by default, useCrawlMode.ts. */
function CrawlChip({ crawl }: { crawl: CrawlMode }): JSX.Element {
  return (
    <FilterChip label="Crawl mode" on={crawl.on} onChange={crawl.toggle} title="Dim the mobs you killed here until you leave the zone." testId="maps-pane-crawl" />
  )
}

/**
 * One titled section with its own list. An empty section still renders its title and says why.
 *
 * WINDOWED INSIDE THE SHARED SCROLLER: the three sections scroll as one column (the file header),
 * so each windows its own rows against the pane's scroll box through `anchorRef` — the slice is
 * counted from the section's own first row. A zone's 600 mobs and labels therefore mount a
 * screenful of rows, not 600 rows of three buttons each; the 300-row cap the sections used to
 * carry is gone with the reason for it.
 */
function Section({
  title,
  note,
  rows,
  selectedId,
  onSelect,
  wishes,
  onOpenMob,
  onOpenLoot,
  track,
  onCopy,
  scrollRef,
  crawled,
  empty,
  cardId,
  onCard,
  under
}: {
  /** Under the heading: what the list's rules keep off it (the mob section's PaneHiddenNotes). */
  under?: ReactNode
  /** The pinned card's row id, and the door that pins one. */
  cardId: string | null
  onCard: (card: PinnedCard) => void
  title: string
  note: string
  rows: readonly MapPaneRow[]
  selectedId: string | null
  /** The track list and the /waypoint copy every row's buttons act on. */
  track: ZoneTrack
  onCopy: RowActions['onCopy']
  /** The pane's one scroll box, which every section windows against. */
  scrollRef: RefObject<HTMLDivElement | null>
  onSelect: (row: MapPaneRow) => void
  wishes?: ReadonlyMap<string, readonly string[]>
  /** Crawl mode's killed-this-visit mobs (`mobKey`s); the mob section only. */
  crawled?: ReadonlySet<string>
  onOpenMob?: ((target: MobTarget) => void) | undefined
  onOpenLoot?: ((name: string) => void) | undefined
  empty: string
}): JSX.Element {
  const anchorRef = useRef<HTMLDivElement>(null)
  const win = useWindowedRows({ count: rows.length, rowHeight: PANE_ROW_HEIGHT, scrollRef, anchorRef })
  return (
    <Stack spacing={0.5} sx={{ mb: 1 }}>
      <SectionHead title={title} note={note} />
      {under}
      {rows.length > 0 ? (
        <div ref={anchorRef}>
          <div style={{ height: win.topPad }} />
          <List dense disablePadding>
            {rows.slice(win.start, win.end).map((r) => (
              <Row
                key={r.id}
                row={r}
                selected={r.id === selectedId}
                wished={wishes?.get(r.id)}
                crawled={crawled != null && crawled.size > 0 && crawled.has(mobKey(r.name))}
                tracked={track.ids.has(r.id)}
                auto={track.autoIds.has(r.id)}
                timed={r.kind === 'mob' ? track.isTimed(r.name) : undefined}
                onToggleTrack={track.toggle}
                onToggleTimer={r.kind === 'mob' ? track.toggleTimer : undefined}
                onCopy={onCopy}
                onSelect={onSelect}
                onOpenMob={onOpenMob}
                onOpenLoot={onOpenLoot}
                pinned={r.id === cardId}
                onCard={onCard}
              />
            ))}
          </List>
          <div style={{ height: win.bottomPad }} />
        </div>
      ) : (
        <Typography variant="caption" sx={{ color: 'text.disabled', px: 1, pb: 0.5 }}>
          {empty}
        </Typography>
      )}
    </Stack>
  )
}

/** The mob list's sections: what you track, the zone's named mobs, its map labels, and the other zones' matches. */
function MobLists({ props, scrollRef }: { props: MapMobPaneProps; scrollRef: RefObject<HTMLDivElement | null> }): JSX.Element {
  const { zoneName, hasMap, mobs, labels, hits, counts, query } = props
  const { selectedId, onSelect, onHit, wishes, onOpenMob, onOpenLoot } = props
  const hid = useContext(ZonePlaceContext).paneHidden
  const allHidden = hid !== undefined && hid.unnamed + hid.notOut + hid.releases > 0
  return (
    <>
        <MapTrackedSection track={props.track} onCopy={props.onCopy} onCenter={props.onCenter} />
        <PlaceModeNote />
        <Section
          title="Named mobs"
          note="wiki"
          under={<PaneHiddenNotes />}
          rows={mobs}
          selectedId={selectedId}
          onSelect={onSelect}
          track={props.track}
          onCopy={props.onCopy}
          scrollRef={scrollRef}
          wishes={wishes}
          crawled={props.crawl.killed}
          onOpenMob={onOpenMob}
          onOpenLoot={onOpenLoot}
          cardId={props.card?.row.id ?? null}
          onCard={props.onCard}
          empty={
            zoneName == null
              ? 'No zone is open.'
              : counts.mobs === 0
                ? allHidden ? 'Every mob here is hidden: Show above lists them.' : 'The mob catalog has no rows for this zone.'
                : 'No mob matches.'
          }
        />
        <Section
          title="Map labels"
          note="this map"
          rows={labels}
          selectedId={selectedId}
          onSelect={onSelect}
          track={props.track}
          onCopy={props.onCopy}
          scrollRef={scrollRef}
          cardId={null}
          onCard={props.onCard}
          empty={
            !hasMap
              ? 'No map is open.'
              : counts.labels === 0
                ? 'This map has no label points.'
                : 'No label matches.'
          }
        />
        <HitSection query={query} hits={hits} onHit={onHit} onOpenMob={onOpenMob} />
    </>
  )
}

// Memoized: the map's pan and zoom re-render everything above it every frame, and a zone's few
// hundred rows of buttons must not redraw with them (owner, 2026-10-13: dragging was unusable).
export default memo(function MapMobPane(props: MapMobPaneProps): JSX.Element {
  const { mobs, labels, counts, query, onQuery } = props
  const { onSelect, onOpenLoot, pinsCapped, onClose } = props
  const scrollRef = useRef<HTMLDivElement>(null)
  const width = usePaneWidth(mobs, labels)
  return (
    <Paper
      variant="outlined"
      data-testid="maps-pane"
      sx={{
        width,
        flexShrink: 0,
        display: 'flex',
        flexDirection: 'column',
        minHeight: 0,
        overflow: 'hidden'
      }}
    >
      <Box sx={{ p: 1, pb: 0.75, flexShrink: 0 }}>
        <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center' }}>
          <TextField
            size="small"
            fullWidth
            placeholder={props.view === 'mobs' ? 'Find a mob or label…' : 'Find an item or mob…'}
            value={query}
            onChange={(e) => {
              onQuery(e.target.value)
            }}
            slotProps={{ htmlInput: { 'data-testid': 'maps-pane-search' } }}
          />
          <Tooltip title="Hide this panel">
            <IconButton size="small" data-testid="maps-pane-close" onClick={onClose}>
              <CloseIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        </Stack>
        <Stack direction="row" spacing={0.5} sx={{ flexWrap: 'wrap', mt: 0.75 }} useFlexGap>
          <Tooltip
            title={`${String(counts.located)} of ${String(counts.mobs)} mobs here state a position`}
          >
            <Chip
              size="small"
              variant="outlined"
              data-testid="maps-pane-counts"
              label={`${String(counts.located)}/${String(counts.mobs)} placed`}
            />
          </Tooltip>
          <Chip size="small" variant="outlined" label={`${String(counts.labels)} labels`} />
          <CrawlChip crawl={props.crawl} />
          <PaneViewToggle view={props.view} onView={props.onView} />
          <HideJunkChip />
          <NamedOnlyChip />
          <HideUnnamedChip />
          <MapsClearFilters />
          {pinsCapped && (
            <Tooltip title="Narrow the search to see the rest">
              <Chip
                size="small"
                color="warning"
                variant="outlined"
                data-testid="maps-pane-capped"
                label={`first ${String(MAX_PINS)} pinned`}
              />
            </Tooltip>
          )}
        </Stack>
      </Box>

      <Box ref={scrollRef} sx={{ flexGrow: 1, minHeight: 0, overflow: 'auto' }} data-testid="maps-pane-scroll">
        {props.view === 'loot' ? (
          <MapLootHere query={query} mobs={props.allMobs} onMob={(row, el) => { onSelect(row); const c = cardAt(row, el); if (c !== null) props.onCard(c) }} onOpenLoot={onOpenLoot} onOpenBis={props.onOpenBis} />
        ) : props.view === 'drops' ? (
          <MapZoneDrops query={query} mobs={props.allMobs} wishes={props.wishes} onMob={(row, el) => { onSelect(row); const c = cardAt(row, el); if (c !== null) props.onCard(c) }} onOpenLoot={onOpenLoot} />
        ) : (
          <MobLists props={props} scrollRef={scrollRef} />
        )}
      </Box>
      {props.card !== null && <PinnedMobCard card={props.card} onClose={props.onCloseCard} onOpenLoot={onOpenLoot} />}
    </Paper>
  )
})
