// maps/MapVoidlings — the Maps tab's Voidlings view (owner, 2026-12-08, Kunark launch: voidlings, the NPC whose
// hail opens a raid instance, are the most-asked "where is it" of the day). One row per zone: where your own log
// met a voidling (the newest `/loc` beside it, when you typed one), what it opened, and the wiki's own words;
// then the "for the wiki" export, the Voidling locations table to paste on the wiki, its edit link above it. The
// app writes nothing to the wiki. Rows come from `useVoidlingSpots` (shared/voidlings.ts), the same spots the World
// map's V and the zone map's badge read.

import { useMemo, useState, type JSX } from 'react'
import { Box, Button, Chip, Link, Paper, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material'
import { VOIDLING_SOURCE_LABEL, VOIDLING_WIKI_EDIT, VOIDLING_WIKI_PAGE, voidlingDay, voidlingWikiTable, type VoidlingSpot } from '@shared/voidlings'
import { catalogZoneCounts, wikiZoneLink, wikiZoneNamer } from '@shared/gapWikiZone'
import { wikiPageUrl } from '@shared/wiki'
import { namesUpNumbersDown, sortByColumn, TABLE_SORT_KEYS, type SortValue } from '@shared/tableSort'
import { SortHeadCell } from '../../lib/SortHeadCell'
import { useColumnSort, type ColumnSortSpec } from '../../lib/useTableSort'
import { CopyLoc } from '../../components/CopyLoc'
import { copyText } from '../../lib/clipboard'
import { MOB_CATALOG } from '../mobs/mobSearch'
import { useVoidlingSpots } from './useVoidlings'
import { useMapsEra } from './useMapData'
import { listedHere } from '@shared/eraView'
import { HiddenByFiltersNote } from '../../components/HiddenByFiltersNote'
import { useEraShowAll } from '../../lib/useEraFilter'

const TINY = { height: 18, fontSize: 10, '& .MuiChip-label': { px: 0.6 } } as const

type VoidCol = 'zone' | 'loc' | 'opens' | 'source' | 'seen'
// The spots start in their own order (seen in your log, newest first; the wiki's after, A to Z).
const SORT: ColumnSortSpec<VoidCol> = { keys: ['zone', 'loc', 'opens', 'source', 'seen'], initial: null, natural: namesUpNumbersDown<VoidCol>(['zone', 'loc', 'opens', 'source']) }

function value(s: VoidlingSpot, k: VoidCol): SortValue {
  if (k === 'zone') return s.zone
  if (k === 'loc') return s.loc === undefined ? undefined : `${String(Math.round(s.loc[0]))}, ${String(Math.round(s.loc[1]))}`
  if (k === 'opens') return s.raids[0] ?? s.instances[0]
  if (k === 'source') return s.lastTs !== undefined ? 'your log' : s.seed.length > 0 ? 'seed' : 'wiki'
  return s.lastTs ?? (s.seedLast === '' ? undefined : Date.parse(s.seedLast))
}

function Sources({ s }: { s: VoidlingSpot }): JSX.Element {
  return (
    <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap' }}>
      {s.lastTs !== undefined && <Chip size="small" sx={TINY} color="success" variant="outlined" label={VOIDLING_SOURCE_LABEL.log} />}
      {s.seed.length > 0 && <Chip size="small" sx={TINY} variant="outlined" label={VOIDLING_SOURCE_LABEL.seed} title="Where the app's maintainer met this voidling; the wiki's words win once it has the spot." data-testid="voidling-seed-chip" />}
      {s.wiki.map((w) => (
        <Chip key={`${w.page}|${w.note}`} size="small" sx={TINY} variant="outlined" label={`wiki: ${w.page}`} title={w.note} component="a" href={wikiPageUrl(w.page)} target="_blank" rel="noopener noreferrer" clickable />
      ))}
    </Box>
  )
}

function Row({ s, onPick }: { s: VoidlingSpot; onPick: (zone: string) => void }): JSX.Element {
  const short = s.short
  const opens = s.raids.length > 0 ? s.raids.join(', ') : s.instances.join(', ')
  const words = s.wiki.find((w) => w.raid !== undefined)?.note
  return (
    <TableRow hover data-testid="voidling-row" data-zone={s.zone}>
      <TableCell>
        {short === undefined ? (
          s.zone
        ) : (
          <Link component="button" underline="hover" onClick={() => onPick(short)} title="Open this zone's map" sx={{ textAlign: 'left' }}>
            {s.zone}
          </Link>
        )}
        {s.era === 'kunark' && <Chip size="small" sx={{ ...TINY, ml: 0.5 }} label="Kunark" />}
      </TableCell>
      <TableCell>
        {s.loc !== undefined ? (
          <CopyLoc loc={{ ns: Math.round(s.loc[0]), ew: Math.round(s.loc[1]), z: Math.round(s.loc[2]) }} mob="Voidling" zone={s.zone} what="Voidling" testId="voidling-loc" />
        ) : (
          <Typography variant="caption" sx={{ color: 'text.secondary' }} title={words}>
            {words ?? 'no /loc yet'}
          </Typography>
        )}
      </TableCell>
      <TableCell>{opens}</TableCell>
      <TableCell>
        <Sources s={s} />
      </TableCell>
      <TableCell sx={{ whiteSpace: 'nowrap' }}>{s.lastTs !== undefined ? voidlingDay(s.lastTs) : s.seedLast === '' ? '' : `${s.seedLast} (maintainer)`}</TableCell>
    </TableRow>
  )
}

function ForTheWiki({ spots }: { spots: readonly VoidlingSpot[] }): JSX.Element {
  const text = useMemo(() => voidlingWikiTable(spots, wikiZoneNamer(catalogZoneCounts(MOB_CATALOG)), wikiZoneLink), [spots])
  const [copied, setCopied] = useState<boolean | null>(null)
  return (
    <Paper variant="outlined" sx={{ p: 1.5, display: 'grid', gap: 1 }} data-testid="voidlings-wiki">
      <Typography variant="subtitle2">For the wiki</Typography>
      <Typography variant="body2">
        Edit the{' '}
        <Link href={VOIDLING_WIKI_EDIT} target="_blank" rel="noopener noreferrer" data-testid="voidlings-wiki-edit">
          {VOIDLING_WIKI_PAGE} page
        </Link>{' '}
        and paste this table. The app writes nothing to the wiki.
      </Typography>
      <Box>
        <Button
          size="small"
          variant="outlined"
          data-testid="voidlings-wiki-copy"
          onClick={() => {
            void copyText(text).then(setCopied)
          }}
        >
          {copied === true ? 'Copied' : copied === false ? 'Copy failed' : 'Copy wikitext'}
        </Button>
      </Box>
      {/* Wrapped on screen, never in what Copy takes (`text`): a wikitext line is a whole table row, so whiteSpace pre made
          the box 536 px wider than the pane (2026-12-17). */}
      <Box component="pre" data-testid="voidlings-wiki-text" sx={{ m: 0, p: 1, fontSize: 11, bgcolor: 'action.hover', borderRadius: 1, overflow: 'auto', maxHeight: 220, whiteSpace: 'pre-wrap' }}>
        {text}
      </Box>
    </Paper>
  )
}

export default function MapVoidlings({ onPick }: { onPick: (zone: string) => void }): JSX.Element {
  const spots = useVoidlingSpots()
  const sort = useColumnSort(TABLE_SORT_KEYS.mapsVoidlings, SORT)
  const era = useMapsEra()
  const showAllEras = useEraShowAll('maps')
  // The table for the wiki below keeps every spot; this one says how many the Era chip leaves out.
  const listed = listedHere(spots, era)
  const rows = sortByColumn(listed, sort.sort, value, (s) => s.zone)
  return (
    <Box sx={{ display: 'grid', gap: 1.5, overflow: 'auto', minHeight: 0 }} data-testid="maps-voidlings">
      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
        Where a voidling stands: zones where your own log met one (hail it, or hear it speak), the spots the app&apos;s maintainer found in his own log, and what the wiki&apos;s pages say. Your log comes first, then the wiki, then the maintainer&apos;s spots. Type /loc beside a voidling and the spot is kept too.
      </Typography>
      <HiddenByFiltersNote count={spots.length - listed.length} reason="unticked releases" onShow={showAllEras} testId="voidlings-era-hidden" title="Show ticks every release in the Era chip" />
      <Table size="small" stickyHeader>
        <TableHead>
          <TableRow>
            <SortHeadCell col="zone" state={sort} testid="voidlings-sort-zone">
              Zone
            </SortHeadCell>
            <SortHeadCell col="loc" state={sort} testid="voidlings-sort-loc">
              Location
            </SortHeadCell>
            <SortHeadCell col="opens" state={sort} testid="voidlings-sort-opens">
              Opens
            </SortHeadCell>
            <SortHeadCell col="source" state={sort} testid="voidlings-sort-source">
              Source
            </SortHeadCell>
            <SortHeadCell col="seen" state={sort} testid="voidlings-sort-seen">
              Last seen
            </SortHeadCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((s) => (
            <Row key={s.zone} s={s} onPick={onPick} />
          ))}
        </TableBody>
      </Table>
      <ForTheWiki spots={spots} />
    </Box>
  )
}
