// CrawlStrip — the Dungeon Crawl line on the Overview's zone strip, and the past-runs dialog behind
// it (owner, 2026-12-04: "Build out a kill tracker for DC (Dungeon Crawls) that shows how many
// kills out of how many required. Make sure that GUARD KILLS count. (Pets of NPCs killed don't
// count)").
//
// Inside a crawl instance the strip says `Dungeon Crawl: 23 / 37 kills` with the zone and tier; the
// hover lists who made the kills, the NPC pets left out and what the needed count rests on. Outside
// one, a small "Crawl runs" button stays only once a crawl has been finished. Either opens the
// completed runs, a sortable table. Inside, the line ends with the zone's rares slain this run
// (`Rares 3 of 4`, owner 2026-12-08: "which rare am I missing") and the hover lists them
// (shared/crawlRares.ts). All of it is shared/crawlKills.ts and crawlRares.ts; this file draws.
// For the three dev names only, the "Crawl hit 100%" mark and its Copy sit beside the line and the
// kept marks under the runs (CrawlMarkControls.tsx, shared/crawlMark.ts).

import { useMemo, useState, type JSX } from 'react'
import {
  Box,
  Button,
  Dialog,
  DialogContent,
  DialogTitle,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Tooltip,
  Typography
} from '@mui/material'
import {
  CRAWL_KILLS_MODULE,
  CRAWL_RUN_SORT_KEYS,
  asCrawlKillsSnap,
  crawlDuration,
  crawlRunRows,
  crawlStatus,
  sortCrawlRunRows,
  type CrawlRunRow,
  type CrawlRunSortKey,
  type CrawlStatus
} from '@shared/crawlKills'
import { crawlRareNote, type CrawlRareTally } from '@shared/crawlRares'
import { namesUpNumbersDown, TABLE_SORT_KEYS } from '@shared/tableSort'
import { useModule } from '../../lib/useModule'
import { SortHeadCell } from '../../lib/SortHeadCell'
import { useColumnSort, type ColumnSortSpec } from '../../lib/useTableSort'
import { useCrawlRares } from './useCrawlRares'
import { CrawlMarkButtons, CrawlMarkHistory, useCrawlMarks } from './CrawlMarkControls'

const SORT: ColumnSortSpec<CrawlRunSortKey> = {
  keys: CRAWL_RUN_SORT_KEYS,
  initial: null,
  natural: namesUpNumbersDown<CrawlRunSortKey>(['zone', 'tier'])
}

const HEADS: readonly (readonly [CrawlRunSortKey, string, boolean])[] = [
  ['zone', 'Zone', false],
  ['tier', 'Tier', false],
  ['instance', 'Instance', true],
  ['kills', 'Kills', true],
  ['fragments', 'Fragments', true],
  ['chest', 'From chest', true],
  ['zoneMs', 'Zone time', true],
  ['durationMs', 'Elapsed', true],
  ['doneTs', 'Finished', true]
]

const finished = (ts: number): string =>
  new Date(ts).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

function RunsTable({ rows }: { rows: readonly CrawlRunRow[] }): JSX.Element {
  const sort = useColumnSort(TABLE_SORT_KEYS.crawlRuns, SORT)
  const sorted = useMemo(() => sortCrawlRunRows(rows, sort.sort), [rows, sort.sort])
  return (
    <Table size="small" data-testid="crawl-runs-table" sx={{ '& th, & td': { px: 1.25, fontVariantNumeric: 'tabular-nums' } }}>
      <TableHead>
        <TableRow>
          {HEADS.map(([col, label, right]) => (
            <SortHeadCell key={col} col={col} state={sort} align={right ? 'right' : undefined} testid={`crawl-runs-sort-${col}`}>
              {label}
            </SortHeadCell>
          ))}
        </TableRow>
      </TableHead>
      <TableBody>
        {sorted.map((r) => (
          <TableRow key={r.key} data-testid="crawl-runs-row">
            <TableCell>{r.zone}</TableCell>
            <TableCell>{r.tier}</TableCell>
            <TableCell align="right">{r.instance ?? '-'}</TableCell>
            <TableCell align="right">{r.needed === null ? String(r.kills) : `${String(r.kills)} / ${String(r.needed)}`}</TableCell>
            <TableCell align="right" sx={{ color: r.fragments ? 'primary.light' : 'text.secondary', fontWeight: 600 }}>
              {r.tiers || (r.fragments ?? '-')}
            </TableCell>
            <TableCell align="right">{r.chest ?? '-'}</TableCell>
            <TableCell align="right">{r.zoneMs === null ? '-' : crawlDuration(r.zoneMs)}</TableCell>
            <TableCell align="right">{crawlDuration(r.durationMs)}</TableCell>
            <TableCell align="right">{finished(r.doneTs)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

/** The zone's rares in the hover: each ticked once slain this run, with where its name came from. */
function RaresHover({ t }: { t: CrawlRareTally }): JSX.Element {
  return (
    <Box data-testid="crawl-strip-rares" sx={{ mt: 0.5 }}>
      <Typography variant="caption" component="div" sx={{ fontWeight: 600 }}>
        {t.text}
      </Typography>
      {t.rows.map((r) => (
        <Typography key={r.key} variant="caption" component="div">
          {`${r.killed ? '✓' : '○'} ${r.name}: ${crawlRareNote(r)}`}
        </Typography>
      ))}
    </Box>
  )
}

function Hover({ s, rares }: { s: CrawlStatus; rares: CrawlRareTally | null }): JSX.Element {
  return (
    <Box data-testid="crawl-strip-hover">
      <Typography variant="caption" component="div" sx={{ fontWeight: 600 }}>
        {s.title}
      </Typography>
      {s.reward && <Typography variant="caption" component="div">{s.reward}</Typography>}
      {s.zoneTime && <Typography variant="caption" component="div">{s.zoneTime} in zone</Typography>}
      {s.breakdown.map((r) => (
        <Typography key={r.label} variant="caption" component="div">
          {`${r.label}: ${String(r.n)}`}
        </Typography>
      ))}
      <Typography variant="caption" component="div" sx={{ mt: 0.5 }}>
        {s.note}
      </Typography>
      {rares !== null && rares.total > 0 && <RaresHover t={rares} />}
    </Box>
  )
}

/** The strip's Dungeon Crawl item: the live count inside an instance, else the runs button. */
export function CrawlStrip(): JSX.Element | null {
  const raw = useModule<unknown>(CRAWL_KILLS_MODULE)
  const snap = useMemo(() => asCrawlKillsSnap(raw), [raw])
  const status = useMemo(() => crawlStatus(snap), [snap])
  const rows = useMemo(() => crawlRunRows(snap.runs), [snap.runs])
  const [open, setOpen] = useState(false)
  const inside = status?.inside === true
  const rares = useCrawlRares(inside ? snap.live : null)
  const marks = useCrawlMarks(inside ? snap.live : null)
  if (!inside && rows.length === 0) return null
  return (
    <>
      {inside ? (
        <Tooltip title={<Hover s={status} rares={rares} />} placement="bottom-start">
          <Button
            size="small"
            data-testid="crawl-strip"
            onClick={() => setOpen(true)}
            sx={{ minWidth: 0, py: 0, px: 0.75, lineHeight: 1.4, flexShrink: 0, whiteSpace: 'nowrap', textTransform: 'none' }}
          >
            {`${status.text}, ${status.title}${rares !== null && rares.total > 0 ? ` · ${rares.text}` : ''}`}
          </Button>
        </Tooltip>
      ) : null}
      {inside && <CrawlMarkButtons m={marks} done={snap.live?.doneTs !== undefined} />}
      {inside ? null : (
        <Button
          size="small"
          data-testid="crawl-strip-runs"
          onClick={() => setOpen(true)}
          sx={{ minWidth: 0, py: 0, px: 0.75, lineHeight: 1.4, flexShrink: 0, whiteSpace: 'nowrap', textTransform: 'none' }}
        >
          Crawl runs
        </Button>
      )}
      <Dialog open={open} onClose={() => setOpen(false)} maxWidth="lg" fullWidth>
        <DialogTitle>Dungeon Crawl runs</DialogTitle>
        <DialogContent dividers>
          {rows.length === 0 ? (
            <Typography variant="body2" sx={{ color: 'text.secondary' }}>
              No finished crawl yet.
            </Typography>
          ) : (
            <>
              <Typography variant="body2" sx={{ color: 'text.secondary', mb: 1 }}>
                Fragments include chest rewards. Zone time excludes time away from the instance. Both clocks stop at completion.
              </Typography>
              <RunsTable rows={rows} />
            </>
          )}
          <CrawlMarkHistory m={marks} />
        </DialogContent>
      </Dialog>
    </>
  )
}
