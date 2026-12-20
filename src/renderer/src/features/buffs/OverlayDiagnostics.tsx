// buffs/OverlayDiagnostics.tsx — the Buffs tab's diagnostics table (read-only): each message the overlay reads, with
// its verdict. Split out of BuffsView.tsx, which sits at the 400-code-line ceiling. 'unknown' verdicts are hidden by
// default behind a "Hide unknown" chip, and the table lists the first 200 rows; NOTHING IS HIDDEN WITHOUT A WAY
// BACK (owner, 2026-12-15, AGENTS.md "UI conventions"), so each says how many it keeps off, with a Show (overlayRows.ts).

import type { JSX } from 'react'
import { useMemo, useState } from 'react'
import { Box, Chip, Collapse, IconButton, Paper, Stack, Table, TableBody, TableCell, TableHead, TableRow } from '@mui/material'
import ScienceOutlinedIcon from '@mui/icons-material/ScienceOutlined'
import type { MessageOverlay, OverlayMessage, OverlayVerdict } from '@shared/types'
import { namesUpNumbersDown, sortByColumn, TABLE_SORT_KEYS, type SortValue } from '@shared/tableSort'
import { MESSAGE_OVERLAY_MODULE } from '@shared/buffsMessageOverlay'
import { SortHeadCell } from '../../lib/SortHeadCell'
import { useColumnSort, type ColumnSortSpec } from '../../lib/useTableSort'
import { useModule } from '../../lib/useModule'
import { Tooltip } from '../../lib/Tooltip'
import { HiddenByFiltersNote } from '../../components/HiddenByFiltersNote'
import { useBoolPref } from '../combat/useCombatPrefs'
import { OVERLAY_ROW_CAP, overlayRows, type OverlayRows } from './overlayRows'
import { FilterChip } from '../../components/FilterChip'

/** Where "Hide unknown" is remembered (on by default: the unread messages are most of the list). */
const HIDE_UNKNOWN_KEY = 'eq.buffs.diagHideUnknown'

// Verdict → chip color + label for the overlay audit table (Task #36).
const VERDICT_COLOR: Record<OverlayVerdict, 'success' | 'info' | 'error' | 'default'> = {
  verified: 'success',
  shared: 'info',
  'contradicts-wiki': 'error',
  unknown: 'default'
}
const VERDICT_LABEL: Record<OverlayVerdict, string> = {
  verified: 'verified',
  shared: 'shared',
  'contradicts-wiki': 'contradicts wiki',
  unknown: 'unknown'
}

/**
 * Diagnostics table (read-only): per-message verdicts. Collapsed behind an
 * unobtrusive icon-button — no explanatory prose, just the data.
 */
export function OverlayDiagnostics(): JSX.Element {
  const [open, setOpen] = useState(false)
  return (
    <Box>
      <Stack direction="row" sx={{ alignItems: 'center' }} spacing={0.5}>
        <Box sx={{ flexGrow: 1 }} />
        <Tooltip title="Diagnostics">
          <IconButton size="small" onClick={() => setOpen((v) => !v)}>
            <ScienceOutlinedIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      </Stack>
      {/* Unmounted while closed, so the overlay is read only while the panel is open. */}
      <Collapse in={open} unmountOnExit>
        <OverlayTable />
      </Collapse>
    </Box>
  )
}

type MessageCol = 'text' | 'role' | 'verdict' | 'n' | 'spells'
const MESSAGE_SORT: ColumnSortSpec<MessageCol> = { keys: ['text', 'role', 'verdict', 'n', 'spells'], initial: null, natural: namesUpNumbersDown<MessageCol>(['text', 'role', 'verdict', 'spells']) }
function messageValue(m: OverlayMessage, k: MessageCol): SortValue {
  if (k === 'text' || k === 'role') return m[k]
  if (k === 'verdict') return VERDICT_LABEL[m.verdict]
  return k === 'n' ? m.total : m.spells[0]?.spell
}

/** "Hide unknown", and what it and the row cap keep off the table, each with its Show. */
function TableRules({ shown, hideUnknown, setHideUnknown, onShowAll }: { shown: OverlayRows; hideUnknown: boolean; setHideUnknown: (on: boolean) => void; onShowAll: () => void }): JSX.Element {
  return (
    <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', flexWrap: 'wrap' }} useFlexGap>
      <FilterChip label="Hide unknown" on={hideUnknown} onChange={setHideUnknown} testId="buff-messages-hide-unknown" />
      <HiddenByFiltersNote count={shown.unknown} reason="unknown" onShow={() => setHideUnknown(false)} testId="buff-messages-unknown-hidden" />
      <HiddenByFiltersNote count={shown.more} reason={`past the first ${String(OVERLAY_ROW_CAP)}`} onShow={onShowAll} testId="buff-messages-more" />
    </Stack>
  )
}

/** The overlay's table: its own module, apart from `buffs` (shared/buffsMessageOverlay.ts). */
function OverlayTable(): JSX.Element {
  const overlay = useModule<MessageOverlay>(MESSAGE_OVERLAY_MODULE)
  const sort = useColumnSort(TABLE_SORT_KEYS.buffMessages, MESSAGE_SORT)
  const [hideUnknown, setHideUnknown] = useBoolPref(HIDE_UNKNOWN_KEY, true)
  // The cap keeps a long log's table quick to draw; Show lifts it while the panel is open.
  const [capped, setCapped] = useState(true)
  const shown = useMemo(
    () => overlayRows(sortByColumn(overlay?.messages ?? [], sort.sort, messageValue, (m) => m.text), { hideUnknown, capped }),
    [overlay, sort.sort, hideUnknown, capped]
  )
  const rows = shown.rows
  const head = (col: MessageCol, text: string): JSX.Element => (
    <SortHeadCell col={col} state={sort} align={col === 'n' ? 'right' : undefined} testid={`buff-messages-sort-${col}`}>
      {text}
    </SortHeadCell>
  )
  return (
    <Paper variant="outlined" sx={{ mt: 1, p: 1, maxHeight: 380, overflow: 'auto' }}>
      <TableRules shown={shown} hideUnknown={hideUnknown} setHideUnknown={setHideUnknown} onShowAll={() => setCapped(false)} />
      <Table size="small" sx={{ '& td, & th': { py: 0.4, fontSize: 12 } }}>
        <TableHead>
          <TableRow>
            {head('text', 'Message')}
            {head('role', 'role')}
            {head('verdict', 'verdict')}
            {head('n', 'n')}
            {head('spells', 'spell(s) · count')}
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((m) => (
            <TableRow key={`${m.role}:${m.text}`} hover>
              <TableCell sx={{ fontFamily: 'monospace', maxWidth: 320 }}>{m.text}</TableCell>
              <TableCell sx={{ color: 'text.secondary' }}>{m.role}</TableCell>
              <TableCell>
                <Chip
                  size="small"
                  variant="outlined"
                  color={VERDICT_COLOR[m.verdict]}
                  label={VERDICT_LABEL[m.verdict]}
                  sx={{ height: 16, fontSize: 10, '& .MuiChip-label': { px: 0.5 } }}
                />
              </TableCell>
              <TableCell align="right">{m.total}</TableCell>
              <TableCell sx={{ color: 'text.secondary', maxWidth: 340 }}>
                {m.verdict === 'contradicts-wiki' && m.wikiConflict ? (
                  <Tooltip title={`wiki claims: "${m.wikiConflict.wikiText}"`}>
                    <span>
                      {m.spells.map((s) => `${s.spell}:${s.count}`).join(', ')}{' '}
                      <span style={{ opacity: 0.6 }}>(wiki ≠ observed)</span>
                    </span>
                  </Tooltip>
                ) : (
                  m.spells
                    .slice(0, 8)
                    .map((s) => `${s.spell}:${s.count}`)
                    .join(', ') + (m.spells.length > 8 ? ' …' : '')
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Paper>
  )
}
