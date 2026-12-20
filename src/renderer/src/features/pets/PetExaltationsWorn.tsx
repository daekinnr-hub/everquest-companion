// pets/PetExaltationsWorn.tsx: the Exaltations section's worn card: the worn exaltation to put in each pet
// item's Worn socket, and every worn exaltation you own ranked by what its worn effect adds to the pet in
// the pet's own score (shared/pets/petExaltWorn.ts). Owner's ruling: worn stat effects show as
// helping; that a worn exaltation on pet gear counts is not verified (the plan's "Open tests").

import { useMemo, type JSX } from 'react'
import { Box, Paper, Stack, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material'
import { socketText } from '@shared/pets/petExalt'
import { statsText, type WornAdvice, type WornExaltationRow } from '@shared/pets/petExaltWorn'
import type { PetMode } from '@shared/pets/petScore'
import { namesUpNumbersDown, sortByColumn, TABLE_SORT_KEYS, type SortValue } from '@shared/tableSort'
import { useColumnSort, type ColumnSortSpec } from '../../lib/useTableSort'
import { SortHeadCell } from '../../lib/SortHeadCell'
import { CopyPlace, ItemName } from './petsBits'

const MODE_WORD: Record<PetMode, string> = { damage: 'Damage', tank: 'Tank' }
const round1 = (n: number): string => (Math.abs(n) < 10 ? n.toFixed(1) : String(Math.round(n)))

function Moves({ worn, mode }: { worn: WornAdvice[]; mode: PetMode }): JSX.Element {
  if (!worn.some((w) => w.best !== null)) {
    return <Typography variant="body2" color="text.secondary">No worn exaltation you own adds more to the pet than what its items hold now.</Typography>
  }
  return (
    <>
      {worn.map(({ item, best }) => best && (
        <Box key={item.cand.id} sx={{ mb: 1 }} data-testid="pets-exalt-worn-move">
          <Stack direction="row" sx={{ gap: 1, alignItems: 'baseline' }}>
            <ItemName label={item.cand.label} />
            <Typography variant="caption" color="text.secondary">{`${item.slot}, worn now: ${socketText(item.sockets.find((s) => s.kind === 'Worn') ?? item.sockets[0])}`}</Typography>
          </Stack>
          <Typography variant="body2">
            {`Put in ${best.exaltation.name} (Exaltation): ${best.effect.name} (${statsText(best.value.stats)}), ${MODE_WORD[mode]} +${round1(mode === 'tank' ? best.value.tank : best.value.damage)}. `}
            <CopyPlace label={`${best.exaltation.name} (Exaltation)`} where={best.exaltation.where} />
            {best.exaltation.host ? ` (take it out of ${best.exaltation.host.item})` : ''}
          </Typography>
        </Box>
      ))}
    </>
  )
}

type Col = 'gem' | 'effect' | 'gives' | 'damage' | 'tank' | 'fits' | 'where'
const SORT: ColumnSortSpec<Col> = { keys: ['gem', 'effect', 'gives', 'damage', 'tank', 'fits', 'where'], initial: null, natural: namesUpNumbersDown<Col>(['gem', 'effect', 'gives', 'fits', 'where']) }
const valueOf = (r: WornExaltationRow, k: Col): SortValue =>
  k === 'gem' ? r.exaltation.name : k === 'effect' ? r.effect.name : k === 'gives' ? statsText(r.value.stats) : k === 'damage' ? r.value.damage : k === 'tank' ? r.value.tank : k === 'fits' ? r.fits.join(' ') : r.exaltation.where

function RankTable({ rows }: { rows: WornExaltationRow[] }): JSX.Element {
  const sort = useColumnSort(TABLE_SORT_KEYS.petsExaltWorn, SORT)
  const shown = useMemo(() => sortByColumn(rows, sort.sort, valueOf, (r) => r.exaltation.name), [rows, sort.sort])
  const head = (c: Col, label: string, right = false): JSX.Element => (
    <SortHeadCell col={c} state={sort} align={right ? 'right' : 'left'} testid={`pets-exalt-worn-sort-${c}`}>{label}</SortHeadCell>
  )
  return (
    <Box sx={{ overflowX: 'auto' }}>
      <Table size="small" data-testid="pets-exalt-worn-table">
        <TableHead>
          <TableRow>{head('gem', 'Worn exaltation')}{head('effect', 'Effect')}{head('gives', 'Gives')}{head('damage', 'Damage', true)}{head('tank', 'Tank', true)}{head('fits', 'Fits pet slot')}{head('where', 'Where')}</TableRow>
        </TableHead>
        <TableBody>
          {shown.map((r) => (
            <TableRow key={r.exaltation.id} data-testid="pets-exalt-worn-row">
              <TableCell><ItemName label={`${r.exaltation.name} (Exaltation)`} /></TableCell>
              <TableCell>{r.effect.name}</TableCell>
              <TableCell sx={{ fontSize: 12 }}>{statsText(r.value.stats)}</TableCell>
              <TableCell align="right">{round1(r.value.damage)}</TableCell>
              <TableCell align="right">{round1(r.value.tank)}</TableCell>
              <TableCell sx={{ color: r.fits.length ? 'text.primary' : 'text.secondary' }}>{r.fits.length ? r.fits.join(', ') : 'none'}</TableCell>
              <TableCell><CopyPlace label={`${r.exaltation.name} (Exaltation)`} where={r.exaltation.where} /></TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Box>
  )
}

export function PetExaltationsWorn({ worn, rows, mode }: { worn: WornAdvice[]; rows: WornExaltationRow[]; mode: PetMode }): JSX.Element {
  return (
    <Paper variant="outlined" sx={{ p: 2 }} data-testid="pets-exalt-worn">
      <Stack direction="row" sx={{ gap: 1.5, alignItems: 'baseline', flexWrap: 'wrap', mb: 1 }}>
        <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>Worn exaltations</Typography>
        <Typography variant="caption" color="text.secondary">
          {`What each worn effect adds to the pet's score (${MODE_WORD[mode]} first), over the pet's items. Sight and breath effects add nothing a pet counts and are left off.`}
        </Typography>
      </Stack>
      <Moves worn={worn} mode={mode} />
      {rows.length > 0 && <RankTable rows={rows} />}
    </Paper>
  )
}
