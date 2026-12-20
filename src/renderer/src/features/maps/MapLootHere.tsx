// MapLootHere.tsx — "LOOT HERE", the sidebar's second view (owner, 2026-12-14: "a suggested loot here based on the
// mobs"; requirements/map-improvements.md). Every drop of every mob in the zone, ranked for the current character by
// shared/lootHere.ts: Upgrades for you, On your lists, Notable drops.
//
// IT LIVES IN THE SIDEBAR, beside the mob list, because the two answer one question from two ends ("what is here")
// and point at each other: a mob in a loot row opens that mob's card and rings its pin, and the mob list carries the
// upgrade marker. The travel row above the map cannot take it: its height is set by its fold alone (BRANCH_NOTES,
// Maps), and a list there would move the map.
//
// Each row: the item (the app's item card on hover, the Loot tab on click), its gain or why it is listed, its slot,
// and the mobs that drop it here. The sidebar's search box narrows these rows too (item and mob names).

import { useMemo, useState, type JSX, type ReactNode } from 'react'
import { Box, Button, Link, Stack, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material'
import { upgradeTitle, type LootHereRow } from '@shared/lootHere'
import { goodBadVar } from '@shared/goodBad'
import { PLACE_MODE_LABEL } from '@shared/zonePlace'
import { HiddenByFiltersNote } from '../../components/HiddenByFiltersNote'
import OutputKindLine from '../../components/OutputKindLine'
import { CellLink } from '../../lib/CellLink'
import { ItemIcon, ITEM_ICON_DENSE_PX } from '../../lib/ItemIcon'
import { KnownItemTooltip } from '../../lib/KnownItemTooltip'
import { Tooltip } from '../../lib/Tooltip'
import { DonorName } from '../planner/PlannerChips'
import { CARD_DOOR } from './MapMobCard'
import { filterPaneRows, type MobPaneRow } from './mobPins'
import type { PaneView } from './useMapData'
import { packMobKey, useZoneLoot } from './useZoneLootHere'
import { useMapsEraShowAll } from './MapPaneHidden'
import { savePlaceMode, usePlaceMode } from './zonePlace'

/** Notable drops shown before "Show all". */
const NOTABLE_FIRST = 25
/** Mobs named on a row before "+N more". */
const MOBS_SHOWN = 3

const GOOD = goodBadVar('good', '#66bb6a')

/** "PRIMARY SECONDARY" as "Primary/Secondary". */
function slotWords(slot: string | undefined): string | null {
  if (slot === undefined || slot.trim() === '') return null
  return slot
    .trim()
    .split(/\s+/)
    .map((w) => w.charAt(0) + w.slice(1).toLowerCase())
    .join('/')
}

/** Why the row is listed, on its right: the gain, the list, or the Notable rule's word. */
function Reason({ row }: { row: LootHereRow }): JSX.Element | null {
  const up = row.marks.upgrade
  if (up !== undefined) {
    return (
      <Typography variant="caption" data-testid="maps-loot-gain" title={upgradeTitle(row.name, up)} sx={{ color: GOOD, flexShrink: 0, whiteSpace: 'nowrap' }}>
        {`▲ +${up.gain.toFixed(1)} over your ${up.slot}`}
      </Typography>
    )
  }
  const words = [row.marks.wish === true && 'wish list', row.marks.quest === true && 'quest', row.marks.collection === true && 'collection', row.notable === 'raid' && 'raid', row.notable === 'named' && 'named'].filter((w) => w !== false)
  if (words.length === 0) return null
  return (
    <Typography variant="caption" sx={{ color: 'text.secondary', flexShrink: 0, whiteSpace: 'nowrap' }}>
      {words.join(' · ')}
    </Typography>
  )
}

/** One dropper: a listed mob opens its card and rings its pin; a common one is its plain name. */
function Dropper({ m, first, byKey, onMob }: { m: LootHereRow['mobs'][number]; first: boolean; byKey: ReadonlyMap<string, MobPaneRow>; onMob: (row: MobPaneRow, el: Element) => void }): JSX.Element {
  const paneRow = byKey.get(m.key)
  return (
    <Box component="span" {...{ [CARD_DOOR]: '' }}>
      {!first && ', '}
      {/* The link is focused by its own click (or Enter): the card opens beside it. */}
      {paneRow === undefined ? m.name : <CellLink text={m.name} onOpen={() => { onMob(paneRow, document.activeElement ?? document.body) }} />}
    </Box>
  )
}

/** The mobs that drop it: the first few, then "+N more", which lists the rest on hover and opens them on a click. */
function Droppers({ row, byKey, onMob }: { row: LootHereRow; byKey: ReadonlyMap<string, MobPaneRow>; onMob: (row: MobPaneRow, el: Element) => void }): JSX.Element {
  const [all, setAll] = useState(false)
  const shown = all ? row.mobs : row.mobs.slice(0, MOBS_SHOWN)
  const rest = row.mobs.slice(MOBS_SHOWN)
  return (
    <>
      {shown.map((m, i) => (
        <Dropper key={m.key} m={m} first={i === 0} byKey={byKey} onMob={onMob} />
      ))}
      {rest.length > 0 && (
        <>
          {' '}
          <Tooltip title={all ? '' : rest.map((m) => m.name).join(', ')}>
            <Link component="button" variant="caption" data-testid="maps-loot-more-mobs" onClick={() => { setAll(!all) }} sx={{ verticalAlign: 'baseline' }}>
              {all ? 'fewer' : `+${String(rest.length)} more`}
            </Link>
          </Tooltip>
        </>
      )}
    </>
  )
}

function LootRow({ row, byKey, onMob, onOpenLoot }: { row: LootHereRow; byKey: ReadonlyMap<string, MobPaneRow>; onMob: (row: MobPaneRow, el: Element) => void; onOpenLoot?: ((name: string) => void) | undefined }): JSX.Element {
  const slot = slotWords(row.slot)
  return (
    <Box data-testid="maps-loot-row" data-item={row.name} sx={{ px: 1, py: 0.4 }}>
      <Stack direction="row" spacing={0.75} sx={{ alignItems: 'baseline', minWidth: 0 }}>
        <Box sx={{ minWidth: 0, flexGrow: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          <ItemIcon name={row.name} size={ITEM_ICON_DENSE_PX} inline sx={{ mr: 0.5 }} />
          <KnownItemTooltip name={row.name} clickThrough>
            <Typography component="span" variant="body2">
              <DonorName name={row.name} onOpen={onOpenLoot} noTitle />
            </Typography>
          </KnownItemTooltip>
        </Box>
        <Reason row={row} />
      </Stack>
      <Typography variant="caption" component="div" sx={{ color: 'text.secondary' }}>
        {slot !== null && `${slot} · `}
        <Droppers row={row} byKey={byKey} onMob={onMob} />
      </Typography>
    </Box>
  )
}

function Section({ title, note, testId, rows, total, empty, children, ...row }: { title: string; note: ReactNode; testId: string; rows: readonly LootHereRow[]; total?: number; empty: ReactNode; children?: ReactNode; byKey: ReadonlyMap<string, MobPaneRow>; onMob: (row: MobPaneRow, el: Element) => void; onOpenLoot?: ((name: string) => void) | undefined }): JSX.Element {
  return (
    <Box data-testid={testId} sx={{ mb: 1 }}>
      <Stack sx={{ px: 1 }}>
        <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 600, whiteSpace: 'nowrap' }}>
          {`${title} (${String(total ?? rows.length)})`}
        </Typography>
        <Typography variant="caption" sx={{ color: 'text.disabled', lineHeight: 1.3 }}>
          {note}
        </Typography>
      </Stack>
      {rows.length === 0 ? (
        <Box sx={{ px: 1, color: 'text.disabled', typography: 'caption' }}>{empty}</Box>
      ) : (
        rows.map((r) => <LootRow key={r.key} row={r} byKey={row.byKey} onMob={row.onMob} onOpenLoot={row.onOpenLoot} />)
      )}
      {children}
    </Box>
  )
}

/** Each loot row's search text: the item and its mobs, lowercased once per answer. */
function searchable(rows: readonly LootHereRow[]): (LootHereRow & { searchKey: string })[] {
  return rows.map((r) => ({ ...r, searchKey: `${r.name} ${r.mobs.map((m) => m.name).join(' ')}`.toLowerCase() }))
}

export function MapLootHere({ query, mobs, onMob, onOpenLoot, onOpenBis }: {
  /** The sidebar's search box: it narrows these rows by item and mob name. */
  query: string
  /** The sidebar's mob rows, so a mob named here can open its card. */
  mobs: readonly MobPaneRow[]
  onMob: (row: MobPaneRow, el: Element) => void
  onOpenLoot?: ((name: string) => void) | undefined
  /** The Gear area's Best in slot tab. Absent ⇒ the upgrades note names it in plain text. */
  onOpenBis?: (() => void) | undefined
}): JSX.Element {
  const { loot, hasDump, ready } = useZoneLoot()
  const mode = usePlaceMode()
  const showEras = useMapsEraShowAll()
  const [allNotable, setAllNotable] = useState(false)
  const byKey = useMemo(() => new Map(mobs.map((m) => [packMobKey(m.name), m])), [mobs])
  const lists = useMemo(() => ({ upgrades: searchable(loot.upgrades), lists: searchable(loot.lists), notable: searchable(loot.notable) }), [loot])
  const upgrades = filterPaneRows(lists.upgrades, query)
  const onLists = filterPaneRows(lists.lists, query)
  const notable = filterPaneRows(lists.notable, query)
  const shownNotable = allNotable ? notable : notable.slice(0, NOTABLE_FIRST)
  const row = { byKey, onMob, onOpenLoot }
  if (!ready) return <Typography variant="caption" sx={{ color: 'text.disabled', px: 1 }} data-testid="maps-loot-reading">Reading this zone&apos;s loot&hellip;</Typography>
  return (
    <Box data-testid="maps-loot-here" sx={{ pt: 0.5 }}>
      <Section title="Upgrades for you" testId="maps-loot-upgrades"
        note={onOpenBis === undefined ? 'Check Best in Slot tab' : <>Check <CellLink text="Best in Slot" onOpen={onOpenBis} /> tab</>} rows={upgrades} {...row}
        empty={hasDump ? 'Nothing here beats what you wear on your Best in slot board.' : <OutputKindLine kind="inventory" why="to compare drops with what you wear" quiet testId="maps-loot-dump-line" />} />
      <Section title="On your lists" note="wish list, quest plan" testId="maps-loot-lists" rows={onLists} empty="Nothing here is on your wish list or still needed by your quest plan." {...row} />
      <Section title="Notable drops" note="magic items of raid and named mobs" testId="maps-loot-notable" rows={shownNotable} total={notable.length} empty="No raid or named mob here drops a magic item." {...row}>
        {notable.length > NOTABLE_FIRST && (
          <Button size="small" sx={{ ml: 0.5 }} data-testid="maps-loot-notable-all" onClick={() => { setAllNotable(!allNotable) }}>
            {allNotable ? 'Show fewer' : `Show all ${String(notable.length)}`}
          </Button>
        )}
      </Section>
      <Stack direction="row" spacing={1} useFlexGap sx={{ px: 1, pb: 1, flexWrap: 'wrap' }}>
        <HiddenByFiltersNote count={loot.hidden} reason="Era chip" onShow={showEras} testId="maps-loot-hidden" title="Drops only mobs the Maps Era chip leaves out carry; Show lists every release and what is not out yet" />
        <HiddenByFiltersNote count={loot.viewHidden} reason={`not in this view (${PLACE_MODE_LABEL[mode]})`} onShow={() => { savePlaceMode('all') }} testId="maps-loot-view-hidden" title="Drops only mobs the toolbar's Raid / Normal choice leaves out carry; Show picks All" />
      </Stack>
    </Box>
  )
}

/** The sidebar's views: the zone's mobs, its loot ranked for you (MapLootHere.tsx, 2026-12-14), or every drop by mob
 *  (MapZoneDrops.tsx, 2026-12-15). */
export function PaneViewToggle({ view, onView }: { view: PaneView; onView: (view: PaneView) => void }): JSX.Element {
  return (
    <ToggleButtonGroup
      size="small"
      exclusive
      value={view}
      onChange={(_e, next: PaneView | null) => {
        if (next !== null) onView(next)
      }}
      sx={{ '& .MuiToggleButton-root': { py: 0, px: 1, height: 24, fontSize: 12, textTransform: 'none' } }}
    >
      <ToggleButton value="mobs" data-testid="maps-pane-view-mobs">Mobs</ToggleButton>
      <ToggleButton value="loot" data-testid="maps-pane-view-loot">Loot here</ToggleButton>
      <ToggleButton value="drops" data-testid="maps-pane-view-drops" title="Every drop of the zone for the toolbar's All / Normal / Raid choice, by mob">Drops by mob</ToggleButton>
    </ToggleButtonGroup>
  )
}
