// pets/PetsWish.tsx: the pet wishlist (owner F4, 2026-12-04): what the pets could use that the
// character does not own, biggest gain over the best owned copy first, with where it drops (the
// mob opens on Mobs, the zone on Maps, both with a Back). Add puts it on the app's own Wish list,
// so it shows on the Wish list tab and the World map's Wish list layer.

import { useContext, useMemo, type JSX } from 'react'
import { Box, Paper, Stack, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material'
import { petWishHidden, petWishRows, filterPetWish, type PetWishRow } from '@shared/pets/petWish'
import { wornCandidates } from '@shared/pets/petPlan'
import { namesUpNumbersDown, sortByColumn, TABLE_SORT_KEYS, type SortValue } from '@shared/tableSort'
import { useColumnSort, type ColumnSortSpec } from '../../lib/useTableSort'
import { SortHeadCell } from '../../lib/SortHeadCell'
import { CellLink } from '../../lib/CellLink'
import { useGearIndex } from '../gear/gearData'
import { EraFilterChip } from '../../components/EraFilterChip'
import { HiddenByFiltersNote } from '../../components/HiddenByFiltersNote'
import { usePetEra } from './usePetEra'
import { dropMobTarget, dropZoneTarget } from '../gear/dropLinks'
import { useWishlist } from '../wishlist/useWishlist'
import WishToggle from '../wishlist/WishToggle'
import { wishFromGear } from '../wishlist/wishSearch'
import { CopyButton } from '../combat/CopyButton'
import { ItemName, PetsNavContext, type PetsFilter } from './petsBits'
import type { PetsData } from './usePets'
import { MUI_TABLE_METRICS, type FitColumn } from '../../lib/columnFit'
import { TABLE_WIDTH_KEYS } from '../../lib/columnResize'
import { ColumnResizeScope, useColumnWidths } from '../../lib/useColumnResize'
import { useColumnFit } from '../../lib/useColumnFit'
import { FitColGroup, fitTableSx } from '../../lib/FitColGroup'

type Col = 'item' | 'wears' | 'score' | 'gain' | 'mob' | 'zone' | 'wish'
const SORT: ColumnSortSpec<Col> = { keys: ['item', 'wears', 'score', 'gain', 'mob', 'zone', 'wish'], initial: null, natural: namesUpNumbersDown<Col>(['item', 'wears', 'mob', 'zone']) }

/** Each column as wide as its header and widest cell, up to its kind's max (`lib/columnFit.ts`, owner 2026-12-12). */
const WISH_IDS: readonly Col[] = ['item', 'wears', 'score', 'gain', 'mob', 'zone', 'wish']
/** The copy button after a zone (24) and the compact wish button (66, "Remove"). */
const COPY_PX = 28
const WISH_FIT: readonly FitColumn<PetWishRow>[] = [
  { id: 'item', label: 'Item', kind: 'name', sortable: true, cell: (r) => r.row.name },
  { id: 'wears', label: 'Wears', kind: 'place', sortable: true, cell: (r) => r.slot },
  { id: 'score', label: 'Score', kind: 'number', sortable: true, cell: (r) => String(Math.round(r.score)) },
  { id: 'gain', label: 'Gain', kind: 'number', sortable: true, cell: (r) => `+${String(Math.round(r.gain))}` },
  { id: 'mob', label: 'Drops from', kind: 'place', sortable: true, cell: (r) => r.row.dropMobs?.[0] ?? 'not on a mob page' },
  { id: 'zone', label: 'Zone', kind: 'place', sortable: true, extra: COPY_PX, cell: (r) => r.row.dropZones?.[0] ?? '' },
  { id: 'wish', label: 'Wish list', kind: 'control', sortable: true, extra: 66 }
]

function DropCells({ r }: { r: PetWishRow }): JSX.Element {
  const nav = useContext(PetsNavContext)
  const mob = r.row.dropMobs?.[0]
  const zone = r.row.dropZones?.[0]
  const zoneTarget = zone ? dropZoneTarget(zone) : null
  const where = [mob, zone].filter(Boolean).join(', ')
  return (
    <>
      <TableCell>
        {mob ? (nav.openMob ? <CellLink text={mob} onOpen={() => nav.openMob?.(dropMobTarget(mob, r.row.dropPages?.[0] ?? ''))} /> : mob) : <Typography variant="caption" color="text.secondary">not on a mob page</Typography>}
      </TableCell>
      <TableCell sx={{ whiteSpace: 'nowrap' }}>
        {zone && zoneTarget && nav.openZone ? <CellLink text={zone} onOpen={() => nav.openZone?.(zoneTarget)} /> : (zone ?? '')}
        {where && <CopyButton getText={() => `${r.row.name} - ${where}`} title="Copy where it drops" />}
      </TableCell>
    </>
  )
}

export function PetsWish({ d, filter }: { d: PetsData; filter: PetsFilter }): JSX.Element {
  const index = useGearIndex()
  // The Pet Den's one Era choice (its chip on Best in slot and on this card, `usePetEra`).
  const era = usePetEra()
  const wishes = useWishlist()
  const wished = useMemo(() => new Set(wishes.list.entries.map((e) => e.itemKey)), [wishes.list])
  const owned = useMemo(() => [...d.storage, ...wornCandidates(d.worn)], [d.storage, d.worn])
  const all = useMemo(
    () => petWishRows({ index: index.rows, owned, rule: d.setup.rule, ctx: d.setup.ctx, mode: d.mode, hidden: era.hidden }),
    [index.rows, owned, d.setup, d.mode, era.hidden]
  )
  // Nothing is hidden without a way back (owner, 2026-12-15): how many Current era alone keeps off this list.
  const notOut = useMemo(
    () => (era.eraOnly ? petWishHidden({ index: index.rows, owned, rule: d.setup.rule, ctx: d.setup.ctx, mode: d.mode, hidden: era.hidden }, era.releasesOnly) : 0),
    [era, index.rows, owned, d.setup, d.mode]
  )
  const sort = useColumnSort(TABLE_SORT_KEYS.petsWish, SORT)
  const rows = useMemo(() => {
    const valueOf = (r: PetWishRow, k: Col): SortValue =>
      k === 'item' ? r.row.name : k === 'wears' ? r.slot : k === 'score' ? r.score : k === 'gain' ? r.gain : k === 'mob' ? (r.row.dropMobs?.[0] ?? null) : k === 'zone' ? (r.row.dropZones?.[0] ?? null) : wished.has(r.row.key) ? 1 : 0
    return sortByColumn(filterPetWish(all, filter.slot, filter.query), sort.sort, valueOf, (r) => r.row.name)
  }, [all, filter, sort.sort, wished])
  const head = (c: Col, label: string, right = false): JSX.Element => (
    <SortHeadCell col={c} state={sort} align={right ? 'right' : 'left'} testid={`pets-wish-sort-${c}`}>{label}</SortHeadCell>
  )
  const widths = useColumnWidths(TABLE_WIDTH_KEYS.petsWish)
  const fit = useColumnFit(WISH_FIT, all, MUI_TABLE_METRICS, widths.user)
  return (
    <Paper variant="outlined" sx={{ p: 2 }} data-testid="pets-wish">
      <Stack direction="row" sx={{ gap: 1.5, alignItems: 'baseline', flexWrap: 'wrap', mb: 1 }}>
        <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>Pet wishlist</Typography>
        {/* The Pet Den's one Era choice, the same chip as on Best in slot (owner, 2026-12-14), its "not out yet" row too. */}
        <EraFilterChip tab="pets" later={!era.eraOnly} onLater={(later) => era.setEraOnly(!later)} place="wish" />
        <Typography variant="caption" color="text.secondary">{`Go get these: better for the pet than anything you own for that slot (${d.mode === 'tank' ? 'Tank' : 'Damage'}), ${String(rows.length)} shown`}</Typography>
        <HiddenByFiltersNote count={notOut} reason="not out yet" onShow={() => era.setEraOnly(false)} testId="pets-wish-not-out-hidden" />
      </Stack>
      <Box sx={{ overflow: 'auto', maxHeight: 480 }}>
        <ColumnResizeScope widths={widths} cols={WISH_FIT} ids={WISH_IDS} flex="item" fit={fit} testId="pets-wish">
          <Table size="small" stickyHeader data-testid="pets-wish-table" sx={fitTableSx(fit)}>
            <FitColGroup ids={WISH_IDS} fit={fit} flex="item" />
            <TableHead>
              <TableRow>{head('item', 'Item')}{head('wears', 'Wears')}{head('score', 'Score', true)}{head('gain', 'Gain', true)}{head('mob', 'Drops from')}{head('zone', 'Zone')}{head('wish', 'Wish list')}</TableRow>
            </TableHead>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.row.key} data-testid="pets-wish-row">
                  <TableCell><ItemName label={r.row.name} /></TableCell>
                  <TableCell sx={{ color: 'text.secondary' }}>{r.slot}</TableCell>
                  <TableCell align="right">{Math.round(r.score)}</TableCell>
                  <TableCell align="right" sx={{ color: 'success.main' }}>{`+${String(Math.round(r.gain))}`}</TableCell>
                  <DropCells r={r} />
                  <TableCell>
                    <WishToggle
                      name={r.row.name}
                      wished={wished.has(r.row.key)}
                      compact
                      testId="pets-wish-toggle"
                      onToggle={() => (wished.has(r.row.key) ? wishes.remove(r.row.key) : wishes.add(wishFromGear(r.row, Date.now())))}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </ColumnResizeScope>
      </Box>
    </Paper>
  )
}
