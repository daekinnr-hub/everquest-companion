import { useMemo, type JSX } from 'react'
import { Stack, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material'
import type { GuidePick } from '@shared/levelingGuide'
import type { GuideJourneyTimeRow } from '@shared/guideJourneyTime'
import { fmtDuration } from '@shared/durationText'
import { namesUpNumbersDown, sortByColumn, TABLE_SORT_KEYS } from '@shared/tableSort'
import { useColumnSort, type ColumnSortSpec } from '../../../lib/useTableSort'
import { SortHeadCell } from '../../../lib/SortHeadCell'

type Col = 'zone' | 'time'
const SORT: ColumnSortSpec<Col> = { keys: ['zone', 'time'], initial: null, natural: namesUpNumbersDown<Col>(['zone']) }
const ms = (hours: number): number => hours * 3_600_000

/** The selected range's zones and the run's time in each (PR #25), unfinished levels included. */
export default function GuideJourneyTime({ time, col, pick, timeLabel = 'active' }: {
  timeLabel?: 'active' | 'real'
  time: { hours: number; rows: GuideJourneyTimeRow[] }
  col: string
  pick: GuidePick
}): JSX.Element {
  const sort = useColumnSort(TABLE_SORT_KEYS.guideJourneyTime, SORT)
  const rows = useMemo(() => sortByColumn(time.rows, sort.sort, (row, key) => (key === 'zone' ? row.zone : row.hours)), [time.rows, sort.sort])
  const mode = pick === 'S' ? 'solo' : pick === 'G' ? 'group' : 'solo + group'
  return (
    <Stack spacing={0.5} data-testid="guide-journey-time">
      <Typography variant="subtitle2">
        Run {timeLabel} time · Levels {col}: {fmtDuration(ms(time.hours))} ({mode})
      </Typography>
      <Typography variant="caption" color="text.secondary">
        Includes the current unfinished level. Zone filters apply; rate minimums and Best only do not hide time. Either totals solo and group time here, not their rates.
      </Typography>
      <Table size="small" aria-label={`Run ${timeLabel} time for levels ${col}`}>
        <TableHead>
          <TableRow>
            <SortHeadCell col="zone" state={sort}>Zone</SortHeadCell>
            <SortHeadCell col="time" state={sort} align="right">{timeLabel === 'real' ? 'Real time' : 'Active time'}</SortHeadCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.zone}>
              <TableCell>{row.zone}</TableCell>
              <TableCell align="right">{fmtDuration(ms(row.hours))}</TableCell>
            </TableRow>
          ))}
          {rows.length === 0 && (
            <TableRow>
              <TableCell colSpan={2}>No recorded {timeLabel} time in this range.</TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </Stack>
  )
}
