// loot/itemPage/ItemZones.tsx — WHERE IT DROPS FOR YOU, AND HOW OFTEN (JOS-78), then the zones only the wiki adds.
//
// PRESENTATION ONLY: every number arrives worked out by `shared/lootRates.ts`. Its two honesty rules show here:
//   • a null rate is `NONE`, never '0.00': no active time is not a measured zero;
//   • a rate never appears without the active span it was measured over (the Time column). One drop in five minutes is a
//     true 12 an hour and a very small sample, and the column beside it is what says so.
// The first eight zones, then "Show all N".

import { useMemo, type JSX } from 'react'
import { Box, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material'
import { countOf, type WikiZone } from '@shared/itemPage'
import type { ItemZoneRow } from '@shared/lootRates'
import { namesUpNumbersDown, sortByColumn, TABLE_SORT_KEYS, type SortValue } from '@shared/tableSort'
import { ShowAllButton } from '../../../components/ShowAllButton'
import { SortHeadCell } from '../../../lib/SortHeadCell'
import { TagChip } from '../../../lib/TagChip'
import { useColumnSort, type ColumnSortSpec } from '../../../lib/useTableSort'
import { fmtDuration } from '../../leveling/levelChartGeometry'
import { ACTIVE_TIME_TITLE, NONE } from '../../leveling/rangeStatsRows'
import { ROWS_SHOWN } from './ItemDroppers'
import type { ItemView, SetItemView } from './itemView'
import { ItemPanel, LaterChip, Nothing, ZoneName, type ItemPageDoors } from './parts'

const CELL_SX = { py: 0.75, px: 0.75, fontSize: 13, verticalAlign: 'top', '&:first-of-type': { pl: 0 }, '&:last-of-type': { pr: 0 } } as const
/** Only the sorted column keeps room for its arrow: the zones' names need it more. */
const HEAD_SX = { ...CELL_SX, fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap', '& .MuiTableSortLabel-root:not(.Mui-active) .MuiTableSortLabel-icon': { display: 'none' } } as const
const NUM_SX = { ...CELL_SX, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' } as const

/** The names take what the numbers leave. */
const ZONE_SX = { ...CELL_SX, width: '99%' } as const

type ZoneCol = 'zone' | 'drops' | 'rate' | 'active'
/** Every column sorts (owner, 2026-12-03); the rows start most drops first, as `itemZoneRows` serves them. */
const ZONE_SORT: ColumnSortSpec<ZoneCol> = { keys: ['zone', 'drops', 'rate', 'active'], initial: { key: 'drops', dir: 'desc' }, natural: namesUpNumbersDown<ZoneCol>(['zone']) }
const zoneValue = (r: ItemZoneRow, key: ZoneCol): SortValue =>
  key === 'zone' ? r.zone : key === 'drops' ? r.drops : key === 'rate' ? r.dropsPerHourActive : r.activeMs > 0 ? r.activeMs : null

function ZoneRow({ row, doors }: { row: ItemZoneRow; doors: ItemPageDoors }): JSX.Element {
  const rate = row.dropsPerHourActive
  return (
    <TableRow hover data-testid="item-zone-row">
      <TableCell sx={ZONE_SX}>
        <ZoneName zone={row.zone} doors={doors} />
      </TableCell>
      <TableCell align="right" sx={NUM_SX}>
        {row.drops.toLocaleString()}
      </TableCell>
      <TableCell align="right" sx={NUM_SX} data-testid="item-zone-rate" title={rate === null ? 'No active time recorded in this zone.' : undefined}>
        {rate === null ? NONE : rate.toFixed(2)}
      </TableCell>
      <TableCell align="right" sx={{ ...NUM_SX, color: 'text.secondary' }}>
        {row.activeMs > 0 ? fmtDuration(row.activeMs) : NONE}
      </TableCell>
    </TableRow>
  )
}

function MyZones({ rows: served, view, setView, doors }: Pick<ItemZonesProps, 'rows' | 'view' | 'setView' | 'doors'>): JSX.Element {
  const sort = useColumnSort(TABLE_SORT_KEYS.itemZones, ZONE_SORT)
  const rows = useMemo(() => sortByColumn(served, sort.sort, zoneValue, (r) => r.zone), [served, sort.sort])
  const head = (col: ZoneCol, label: string, title?: string): JSX.Element => (
    <SortHeadCell col={col} state={sort} testid={`item-zone-sort-${col}`} align={col === 'zone' ? 'left' : 'right'} sx={HEAD_SX} title={title}>
      {label}
    </SortHeadCell>
  )
  return (
    <>
      <Table size="small">
        <TableHead>
          <TableRow>
            {head('zone', 'Zone')}
            {head('drops', 'Drops')}
            {head('rate', 'Per hour')}
            {head('active', 'Time', ACTIVE_TIME_TITLE)}
          </TableRow>
        </TableHead>
        <TableBody>
          {(view.zones ? rows : rows.slice(0, ROWS_SHOWN)).map((r) => (
            <ZoneRow key={r.key} row={r} doors={doors} />
          ))}
        </TableBody>
      </Table>
      <ShowAllButton all={view.zones} total={rows.length} cap={ROWS_SHOWN} noun="zones" less="Show fewer" testId="item-zones-all" onToggle={() => { setView({ zones: !view.zones }) }} />
    </>
  )
}

/** The zones the wiki's droppers live in and the player never looted it in. */
function OtherZones({ zones, view, setView, doors }: { zones: readonly WikiZone[] } & Pick<ItemZonesProps, 'view' | 'setView' | 'doors'>): JSX.Element {
  return (
    <Box data-testid="item-wiki-zones">
      <Box sx={{ display: 'flex', flexWrap: 'wrap', columnGap: 2, rowGap: 0.25 }}>
        {(view.wikiZones ? zones : zones.slice(0, ROWS_SHOWN)).map((z) => (
          <Typography key={z.zone} variant="body2" component="span" data-testid="item-wiki-zone">
            <ZoneName zone={z.zone} doors={doors} />
            <Typography variant="caption" component="span" sx={{ color: 'text.secondary' }}>{` ${countOf(z.mobs, 'mob')}`}</Typography>
            <LaterChip later={z.later} />
          </Typography>
        ))}
      </Box>
      <ShowAllButton all={view.wikiZones} total={zones.length} cap={ROWS_SHOWN} noun="zones" less="Show fewer" testId="item-wiki-zones-all" onToggle={() => { setView({ wikiZones: !view.wikiZones }) }} />
    </Box>
  )
}

export interface ItemZonesProps {
  rows: readonly ItemZoneRow[]
  /** the record reached below the analytics window: some rows have counts but no span */
  clipped: boolean
  /** the player has a loot line for this item */
  looted: boolean
  wiki: readonly WikiZone[]
  view: ItemView
  setView: SetItemView
  doors: ItemPageDoors
}

/** Your zones with their rates, then the wiki's others. Never looted, the wiki's zones are the whole panel. */
export function ItemZones({ rows, clipped, looted, wiki, view, setView, doors }: ItemZonesProps): JSX.Element {
  if (!looted) {
    return (
      <ItemPanel title="Where it drops" testId="item-zone-table">
        {wiki.length === 0 ? <Nothing>No zone the wiki knows of.</Nothing> : <OtherZones zones={wiki} view={view} setView={setView} doors={doors} />}
      </ItemPanel>
    )
  }
  const hint = (
    <Typography variant="caption" sx={{ color: 'text.secondary' }} title={ACTIVE_TIME_TITLE}>
      per hour you were active there
    </Typography>
  )
  return (
    <ItemPanel title="Where it drops for you" aside={hint} testId="item-zone-table">
      {rows.length === 0 ? <Nothing>No zone recorded for your drops of this item.</Nothing> : <MyZones rows={rows} view={view} setView={setView} doors={doors} />}
      {clipped && <TagChip variant="outlined" color="warning" label="older drops reach past the analytics window" sx={{ mt: 0.75 }} />}
      {wiki.length > 0 && (
        <Box sx={{ mt: 1.25 }}>
          <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 600, display: 'block', mb: 0.25 }}>
            The wiki also lists it in
          </Typography>
          <OtherZones zones={wiki} view={view} setView={setView} doors={doors} />
        </Box>
      )}
    </ItemPanel>
  )
}
