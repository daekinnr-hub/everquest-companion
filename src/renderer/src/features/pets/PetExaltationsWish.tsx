// pets/PetExaltationsWish.tsx: Proc Exaltations to go get (owner, 2026-12-04): items whose proc the
// pet can fire at its level, that fit the pet's weapons, whose exaltation you do not own, doing at
// least as much for the pet as the best you own, best first (shared/pets/petExaltWish.ts). Where each drops (the mob opens on Mobs,
// the zone on Maps, both copyable); Add puts the item on the app's Wish list.

import { useContext, useMemo, type JSX } from 'react'
import { Box, Paper, Stack, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material'
import { ownedItemText, type ProcWish, type ProcWishRow } from '@shared/pets/petExaltWish'
import { namesUpNumbersDown, sortByColumn, TABLE_SORT_KEYS, type SortValue } from '@shared/tableSort'
import { useColumnSort, type ColumnSortSpec } from '../../lib/useTableSort'
import { SortHeadCell } from '../../lib/SortHeadCell'
import { CellLink } from '../../lib/CellLink'
import { dropMobTarget, dropZoneTarget } from '../gear/dropLinks'
import { useWishlist } from '../wishlist/useWishlist'
import WishToggle from '../wishlist/WishToggle'
import { wishFromGear } from '../wishlist/wishSearch'
import { CopyButton } from '../combat/CopyButton'
import { ItemName, PetsNavContext } from './petsBits'
import { EraFilterChip } from '../../components/EraFilterChip'
import { HiddenByFiltersNote } from '../../components/HiddenByFiltersNote'
import type { PetExaltData } from './PetExaltationsData'

type Col = 'item' | 'proc' | 'does' | 'needs' | 'fits' | 'mob' | 'zone' | 'wish'
// `does` sorts by the list's own order (best for the pet first), so it goes up like a name.
const SORT: ColumnSortSpec<Col> = { keys: ['item', 'proc', 'does', 'needs', 'fits', 'mob', 'zone', 'wish'], initial: null, natural: namesUpNumbersDown<Col>(['item', 'proc', 'does', 'fits', 'mob', 'zone']) }

/** What a column sorts by: the list's own rank (best for the pet first) and the Wish list marks come in. */
interface SortCtx {
  rank: ReadonlyMap<string, number>
  wished: ReadonlySet<string>
}
const VALUE_OF: Record<Col, (r: ProcWishRow, c: SortCtx) => SortValue> = {
  item: (r) => r.row.name,
  proc: (r) => r.effect.name,
  does: (r, c) => c.rank.get(r.row.key) ?? 0,
  needs: (r) => r.effect.reqLevel ?? 0,
  fits: (r) => r.fits.join(' '),
  mob: (r) => r.row.dropMobs?.[0] ?? null,
  zone: (r) => r.row.dropZones?.[0] ?? null,
  wish: (r, c) => (c.wished.has(r.row.key) ? 1 : 0)
}

function Drops({ r }: { r: ProcWishRow }): JSX.Element {
  const nav = useContext(PetsNavContext)
  const mob = r.row.dropMobs?.[0]
  const zone = r.row.dropZones?.[0]
  const zoneTarget = zone ? dropZoneTarget(zone) : null
  const where = [mob, zone].filter(Boolean).join(', ')
  return (
    <>
      <TableCell>
        {mob ? (nav.openMob ? <CellLink text={mob} onOpen={() => nav.openMob?.(dropMobTarget(mob, r.row.dropPages?.[0] ?? ''))} /> : mob) : <Typography variant="caption" color="text.secondary">not on a mob page</Typography>}
        {r.ownedItem && <Box sx={{ fontSize: 11, color: 'success.main' }}>{ownedItemText(r.ownedItem)}</Box>}
      </TableCell>
      <TableCell sx={{ whiteSpace: 'nowrap' }}>
        {zone && zoneTarget && nav.openZone ? <CellLink text={zone} onOpen={() => nav.openZone?.(zoneTarget)} /> : (zone ?? '')}
        {where && <CopyButton getText={() => `${r.row.name} - ${where}`} title="Copy where it drops" />}
      </TableCell>
    </>
  )
}

export function PetExaltationsWish({ wish, era, petLevel }: { wish: ProcWish; era: PetExaltData['wishEra']; petLevel: number | null }): JSX.Element {
  const wishes = useWishlist()
  const wished = useMemo(() => new Set(wishes.list.entries.map((e) => e.itemKey)), [wishes.list])
  const sort = useColumnSort(TABLE_SORT_KEYS.petsExaltWish, SORT)
  const rows = useMemo(() => {
    const c: SortCtx = { rank: new Map(wish.rows.map((r, i) => [r.row.key, i])), wished }
    return sortByColumn(wish.rows, sort.sort, (r, k: Col) => VALUE_OF[k](r, c), (r) => r.row.name)
  }, [wish.rows, sort.sort, wished])
  const head = (c: Col, label: string, right = false): JSX.Element => (
    <SortHeadCell col={c} state={sort} align={right ? 'right' : 'left'} testid={`pets-exalt-wish-sort-${c}`}>{label}</SortHeadCell>
  )
  const best = wish.bestOwned
  const owned = best ? `The best you own for the pet's weapons: ${best.exaltation} (${best.effect.name}${best.worth.text ? `, ${best.worth.text}` : ''}).` : "You own none that fits the pet's weapons."
  return (
    <Paper variant="outlined" sx={{ p: 2 }} data-testid="pets-exalt-wish">
      <Stack direction="row" sx={{ gap: 1.5, alignItems: 'baseline', flexWrap: 'wrap', mb: 1 }}>
        <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>Proc Exaltations to go get</Typography>
        {/* The Pet Den's one Era choice, the same chip as on Best in slot (owner, 2026-12-14), its "not out yet" row too. */}
        <EraFilterChip tab="pets" later={!era.eraOnly} onLater={(later) => era.setEraOnly(!later)} place="exalt" />
        <HiddenByFiltersNote count={era.notOut} reason="not out yet" onShow={() => era.setEraOnly(false)} testId="pets-exalt-wish-not-out-hidden" />
        <Typography variant="caption" color="text.secondary">{`${petLevel === null ? "Procs of any level (the pet's level is not known)" : `Procs the pet fires at level ${String(petLevel)}`} that fit its weapons and you do not own, doing at least as much as the best you own, best for the pet first. ${owned}`}</Typography>
      </Stack>
      {rows.length === 0 ? (
        <Typography variant="body2" color="text.secondary">Nothing to go get: no proc the pet fires does more than the best you own.</Typography>
      ) : (
        <Box sx={{ overflow: 'auto', maxHeight: 420 }}>
          <Table size="small" stickyHeader data-testid="pets-exalt-wish-table">
            <TableHead>
              <TableRow>{head('item', 'Item')}{head('proc', 'Proc')}{head('does', 'Does')}{head('needs', 'Needs', true)}{head('fits', 'Fits pet slot')}{head('mob', 'Drops from')}{head('zone', 'Zone')}{head('wish', 'Wish list')}</TableRow>
            </TableHead>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.row.key} data-testid="pets-exalt-wish-row">
                  <TableCell><ItemName label={r.row.name} /></TableCell>
                  <TableCell>{r.effect.name}</TableCell>
                  <TableCell sx={{ color: 'text.secondary', fontSize: 12 }}>{r.worth.text}</TableCell>
                  <TableCell align="right">{r.effect.reqLevel ?? ''}</TableCell>
                  <TableCell sx={{ color: 'text.secondary' }}>{r.fits.join(', ')}</TableCell>
                  <Drops r={r} />
                  <TableCell>
                    <WishToggle
                      name={r.row.name}
                      wished={wished.has(r.row.key)}
                      compact
                      testId="pets-exalt-wish-toggle"
                      onToggle={() => (wished.has(r.row.key) ? wishes.remove(r.row.key) : wishes.add(wishFromGear(r.row, Date.now())))}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Box>
      )}
    </Paper>
  )
}
