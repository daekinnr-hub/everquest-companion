// AuctionItemLines — who is offering the picked item and what they said (owner ask, 2026-10-07), with the player's own
// trades of it in the same list. Every column sorts and a Who box narrows it to one person (owner ask, 2026-10-13);
// the lines and their order are the ledger's own (shared/auctionLedger.ts), and the sort is remembered across tab
// switches and restarts under the key the list has always had.

import { type JSX, useMemo, useState } from 'react'
import { Autocomplete, Box, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography } from '@mui/material'
import { DEFAULT_LEDGER_SORT, coinText, firstLedgerSortDir, ledgerBy, sortLedger, type LedgerLine, type LedgerSortKey } from '@shared/auctionLedger'
import { formatPlat, type DayQuote } from '@shared/bazaar'
import { repeatSpeakers, speakerAverages, type SpeakerAverage } from '@shared/bazaarQuotes'
import { TABLE_SORT_KEYS } from '@shared/tableSort'
import { SortHeadCell } from '../../lib/SortHeadCell'
import { useColumnSort, type ColumnSortSpec } from '../../lib/useTableSort'
import { DirText, SourceTag } from './AuctionCells'
import { whenText } from './auctionText'

/** Lines drawn at once; the CSV export carries every one. */
const SHOWN = 500

const SORT: ColumnSortSpec<LedgerSortKey> = { keys: ['when', 'who', 'src', 'dir', 'price', 'msg'], initial: DEFAULT_LEDGER_SORT, natural: firstLedgerSortDir }

const COLUMNS: readonly { key: LedgerSortKey; label: string; right?: true }[] = [
  { key: 'when', label: 'When' },
  { key: 'who', label: 'Who' },
  { key: 'src', label: 'Type' },
  { key: 'dir', label: 'Side' },
  { key: 'price', label: 'Price', right: true },
  { key: 'msg', label: 'What they said' }
]

/** `sells avg 3.2k (4 offers) · buys avg 143p (2 offers)`: a person's last (up to
 *  SPEAKER_AVG_LAST) priced offers for this item, each side apart. */
function averageText(a: SpeakerAverage | undefined): string {
  const parts: string[] = []
  const offers = (n: number): string => `${String(n)} offer${n === 1 ? '' : 's'}`
  if (a?.sell) parts.push(`sells avg ${formatPlat(a.sell.avg)} (${offers(a.sell.n)})`)
  if (a?.buy) parts.push(`buys avg ${formatPlat(a.buy.avg)} (${offers(a.buy.n)})`)
  return parts.join(' · ')
}

/** A combined item's tier rate and price tier: the Who averages read every quote at that tier. */
interface TierScale {
  rate: number
  at: number
}

/**
 * The Who box: each name carries its average over the person's last ten priced offers (owner ask, 2026-10-13), and
 * only people with two or more priced offers are offered; the others' lines still stand in the list.
 */
function WhoFilter({ quotes, who, onWho, scale }: { quotes: readonly DayQuote[]; who: string | null; onWho: (w: string | null) => void; scale?: TierScale }): JSX.Element | null {
  const averages = useMemo(() => speakerAverages(quotes, undefined, scale), [quotes, scale])
  const people = useMemo(() => repeatSpeakers(averages), [averages])
  if (people.length === 0) return null
  return (
    <Autocomplete
      size="small"
      options={people}
      value={who}
      onChange={(_e, v) => {
        onWho(v)
      }}
      sx={{ width: 220 }}
      slotProps={{ popper: { sx: { minWidth: 300 } } }}
      renderOption={(props, name) => (
        <li {...props} key={name}>
          <Stack sx={{ minWidth: 0 }}>
            <span>{name}</span>
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>
              {averageText(averages.get(name))}
            </Typography>
          </Stack>
        </li>
      )}
      renderInput={(params) => <TextField {...params} label="Who" placeholder="Everyone" />}
      data-testid="bazaar-quotes-who"
    />
  )
}

function priceText(r: LedgerLine): string {
  if (r.price === null) return '-'
  if (r.src === 'chat') return formatPlat(r.price)
  return `${coinText(r.price)}${(r.count ?? 1) > 1 ? ` x${String(r.count)}` : ''}`
}

function Line({ r }: { r: LedgerLine }): JSX.Element {
  return (
    <TableRow>
      <TableCell sx={{ whiteSpace: 'nowrap', color: 'text.secondary' }}>{whenText(r.day, r.at)}</TableCell>
      <TableCell sx={{ whiteSpace: 'nowrap' }}>{r.who ?? 'You'}</TableCell>
      <TableCell>
        <SourceTag src={r.src} />
      </TableCell>
      <TableCell>
        <DirText dir={r.dir} />
      </TableCell>
      <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
        {priceText(r)}
      </TableCell>
      <TableCell sx={{ color: 'text.secondary' }}>{r.msg}</TableCell>
    </TableRow>
  )
}

interface Props {
  /** The item's lines, oldest first. */
  lines: readonly LedgerLine[]
  /** Its chat offers, for the Who averages. */
  quotes: readonly DayQuote[]
  title: string
  scale?: TierScale
}

export default function AuctionItemLines({ lines, quotes, title, scale }: Props): JSX.Element | null {
  const sort = useColumnSort(TABLE_SORT_KEYS.bazaarQuotes, SORT)
  const [who, setWho] = useState<string | null>(null)
  const ordered = useMemo(() => sortLedger(ledgerBy(lines, who), sort.sort ?? DEFAULT_LEDGER_SORT), [lines, who, sort.sort])
  if (lines.length === 0) return null
  const shown = ordered.slice(0, SHOWN)
  return (
    <Box data-testid="bazaar-quotes">
      <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', mb: 0.5 }}>
        <Typography variant="subtitle2">
          {title}
          {ordered.length > shown.length ? ` (first ${String(shown.length)} of ${ordered.length.toLocaleString()}; Export CSV has them all)` : ''}
        </Typography>
        <WhoFilter quotes={quotes} who={who} onWho={setWho} scale={scale} />
      </Stack>
      <Box sx={{ maxHeight: 260, overflowY: 'auto' }}>
        <Table size="small" stickyHeader>
          <TableHead>
            <TableRow>
              {COLUMNS.map((c) => (
                <SortHeadCell key={c.key} col={c.key} state={sort} align={c.right === true ? 'right' : 'left'} testid={`bazaar-quotes-sort-${c.key}`}>
                  {c.label}
                </SortHeadCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {shown.map((r) => (
              <Line key={r.id} r={r} />
            ))}
          </TableBody>
        </Table>
      </Box>
    </Box>
  )
}
