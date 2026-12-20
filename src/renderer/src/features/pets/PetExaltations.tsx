// pets/PetExaltations.tsx: the Pet Den's Exaltations section (owner, 2026-12-04: "build out the
// exaltations work too"). What the pet wears comes first, from its `/pet inventory check`; Best
// gear's picks that are not on the pet are their own card below it (owner, 2026-12-06: the section
// "seems to show the items that are RECOMMENDED and not the items that are on the pet"; it showed
// Best gear's picks by default behind a view switch). Each pet item's sockets and what sits in them where the app can know it,
// the owned Proc Exaltations the pet can fire per weapon, the Proc Exaltations to go get, the worn
// exaltations ranked for the pet. The in-game checks that would settle the unverified rules are in the
// plan's "Open tests", not on the player's screen (owner, 2026-12-05).
// The pet's own sockets come from a bag readout or a note by hand (owner, 2026-12-05;
// PetSocketsRead.tsx, PetSocketNote.tsx). Derivations: shared/pets/petExalt*.ts, petSockets.ts.
// Plan: plans/2026-12-04-pets-tab.md. The wanted focus effects on the pet's gear (2026-12-17):
// PetExaltationsWanted.tsx, the Character tab's picker over the pet's open Focus sockets.

import { useMemo, type JSX } from 'react'
import { Box, Paper, Stack, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material'
import { PET_SOCKET_KINDS, socketEffect, socketText, socketVerdict, type PetExaltItem, type PetSocket, type PetSocketKind } from '@shared/pets/petExalt'
import { namesUpNumbersDown, sortByColumn, TABLE_SORT_KEYS, type SortValue } from '@shared/tableSort'
import { useColumnSort, type ColumnSortSpec } from '../../lib/useTableSort'
import { SortHeadCell } from '../../lib/SortHeadCell'
import { Tooltip } from '../../lib/Tooltip'
import { CellLink } from '../../lib/CellLink'
import { CopyPlace, ItemName, PetCheck } from './petsBits'
import { PetExaltationsProcs, TONE_COLOR } from './PetExaltationsProcs'
import { PetExaltationsWorn } from './PetExaltationsWorn'
import { PetExaltationsWish } from './PetExaltationsWish'
import { PetExaltationsWanted } from './PetExaltationsWanted'
import { usePetExalt } from './PetExaltationsData'
import { NotedFrom, PetSocketNote } from './PetSocketNote'
import { PetSocketsRead } from './PetSocketsRead'
import type { PetsData } from './usePets'
import type { PetSocketsApi } from './usePetSockets'

type Col = 'order' | 'slot' | 'item' | PetSocketKind
const SORT: ColumnSortSpec<Col> = { keys: ['order', 'slot', 'item', ...PET_SOCKET_KINDS], initial: null, natural: namesUpNumbersDown<Col>(['slot', 'item', 'order', ...PET_SOCKET_KINDS]) }
const sockOf = (it: PetExaltItem, k: PetSocketKind): PetSocket | undefined => it.sockets.find((s) => s.kind === k)
const valueOf = (it: PetExaltItem, k: Col): SortValue => {
  if (k === 'order') return it.order
  if (k === 'slot') return it.slot
  if (k === 'item') return it.cand.label
  const s = sockOf(it, k)
  return s ? socketText(s) : null
}

interface CellProps {
  it: PetExaltItem
  s: PetSocket | undefined
  petLevel: number | null
  api: PetSocketsApi
}

function SocketCell({ it, s, petLevel, api }: CellProps): JSX.Element {
  if (s === undefined) return <TableCell />
  const v = socketVerdict(s.kind, socketEffect(s).effect, petLevel)
  const c = s.content
  const dim = c.state === 'empty' || c.state === 'closed' || c.state === 'unknown' || (c.state === 'noted' && c.exaltation === null)
  // A pet copy's open socket: what sits in it can be set by hand (the check names no exaltations).
  const copy = it.cand.onPet && c.state !== 'closed' ? it.cand.sockets : undefined
  return (
    <TableCell data-testid={`pets-exalt-socket-${s.kind}`} sx={{ fontSize: 12, minWidth: 120 }}>
      <Box sx={{ color: dim ? 'text.secondary' : 'text.primary' }}>
        {socketText(s)}
        {copy && <PetSocketNote at={{ item: it.cand.label, nth: copy.nth, kind: s.kind }} noted={c.state === 'noted' ? c : undefined} api={api} />}
      </Box>
      {c.state === 'noted' && <NotedFrom noted={c} />}
      {v && (
        <Tooltip title={v.tip}>
          <Box component="span" sx={{ fontSize: 11, color: TONE_COLOR[v.tone] }}>{v.text}</Box>
        </Tooltip>
      )}
    </TableCell>
  )
}

function SocketsTable({ items, petLevel, api, testid = 'pets-exalt-sockets' }: { items: PetExaltItem[]; petLevel: number | null; api: PetSocketsApi; testid?: string }): JSX.Element {
  const sort = useColumnSort(TABLE_SORT_KEYS.petsExalt, SORT)
  const rows = useMemo(() => sortByColumn(items, sort.sort, valueOf, (it) => it.cand.label), [items, sort.sort])
  const head = (c: Col, label: string, right = false): JSX.Element => (
    <SortHeadCell col={c} state={sort} align={right ? 'right' : 'left'} testid={`pets-exalt-sort-${c}`}>{label}</SortHeadCell>
  )
  return (
    <Box sx={{ overflowX: 'auto' }}>
      <Table size="small" data-testid={testid} sx={{ '& .MuiTableCell-root': { px: 1 } }}>
        <TableHead>
          <TableRow>
            {head('order', 'Pet slot', true)}
            {head('slot', 'Wears')}
            {head('item', 'Item')}
            {PET_SOCKET_KINDS.map((k) => head(k, k))}
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((it) => (
            <TableRow key={it.cand.id} data-testid="pets-exalt-row">
              <TableCell align="right" sx={{ color: 'text.secondary' }}>{it.order}</TableCell>
              <TableCell sx={{ color: 'text.secondary' }}>{it.slot}</TableCell>
              <TableCell>
                <ItemName label={it.cand.label} />
                <Box sx={{ fontSize: 11, color: 'text.secondary' }}>{it.cand.onPet ? 'On your pet' : <CopyPlace label={it.cand.label} where={it.cand.where} />}</Box>
              </TableCell>
              {PET_SOCKET_KINDS.map((k) => (
                <SocketCell key={k} it={it} s={sockOf(it, k)} petLevel={petLevel} api={api} />
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Box>
  )
}

/** Best gear's picks that are not on the pet, apart from what it wears: what to give it, with their sockets. */
function Recommended({ items, petLevel, api, onOpenGear }: { items: PetExaltItem[]; petLevel: number | null; api: PetSocketsApi; onOpenGear?: () => void }): JSX.Element | null {
  if (items.length === 0) return null
  return (
    <Paper variant="outlined" sx={{ p: 2 }} data-testid="pets-exalt-recommended">
      <Stack direction="row" sx={{ gap: 1.5, alignItems: 'baseline', flexWrap: 'wrap', mb: 1 }}>
        <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>Recommended by Best gear, not on your pet</Typography>
        {onOpenGear && <CellLink text="Best gear" onOpen={onOpenGear} />}
      </Stack>
      <SocketsTable items={items} petLevel={petLevel} api={api} testid="pets-exalt-recommended-sockets" />
    </Paper>
  )
}

export function PetExaltations({ d, onOpenGear }: { d: PetsData; onOpenGear?: () => void }): JSX.Element {
  const x = usePetExalt(d)
  const petLevel = x.ac.petLevel
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }} data-testid="pets-exaltations">
      <Paper variant="outlined" sx={{ p: 2 }}>
        <Stack direction="row" sx={{ gap: 1.5, alignItems: 'baseline', flexWrap: 'wrap', mb: 1 }}>
          <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>Exaltations on your pet&apos;s gear</Typography>
          <Typography variant="caption" color="text.secondary">{petLevel === null ? 'Pick a pet under Gear to know its level.' : `Pet level ${String(petLevel)}.`}</Typography>
        </Stack>
        <PetSocketsRead d={d} />
        {x.onPet ? (
          x.items.length === 0 ? (
            <Typography variant="body2" color="text.secondary" data-testid="pets-exalt-none">Your pet wears nothing.</Typography>
          ) : (
            <SocketsTable items={x.items} petLevel={petLevel} api={d.sockets} />
          )
        ) : (
          <Typography variant="body2" color="text.secondary" data-testid="pets-exalt-none">
            No pet gear read yet: type <PetCheck />. The cards below read Best gear&apos;s picks until then.
          </Typography>
        )}
      </Paper>
      <Recommended items={x.recommended} petLevel={petLevel} api={d.sockets} onOpenGear={onOpenGear} />
      <PetExaltationsWanted x={x} classes={d.classesByHand ? d.mine : null} />
      <PetExaltationsProcs procs={x.procs} petLevel={petLevel} worthOf={x.worthOf} onOpenGear={onOpenGear} />
      <PetExaltationsWish wish={x.wish} era={x.wishEra} petLevel={petLevel} />
      <PetExaltationsWorn worn={x.worn} rows={x.wornExaltations} mode={d.mode} />
    </Box>
  )
}
