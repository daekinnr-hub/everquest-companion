// One row of the Auction House tab's By item list, memoized (owner ask, 2026-10-11: typing in the search froze the tab
// for half a second). Measured in the real renderer on 1,353 rows: a keystroke re-rendered every
// row twice, once for the urgent render that shows the character and once for the deferred one
// that filters, and the first alone blocked the main thread for 500 ms. With the row memoized on
// primitive props and the same `BazaarItem` object, a row that stays in the list costs nothing on
// either render, and the sparkline is computed once per item rather than per paint.

import { type JSX, memo, useMemo } from 'react'
import { Chip, Stack, TableCell, TableRow } from '@mui/material'
import { formatPlat, isOwn, offersIn, sparkline, type BazaarItem, type OwnTrade } from '@shared/bazaar'
import { ownPriceText } from '@shared/auctionItems'
import { coinText } from '@shared/auctionLedger'
import { SourceTag } from './AuctionCells'
import { dayText } from './auctionText'
import { BazaarSparkline } from './BazaarChart'
import { ItemIcon, PickName, priceOf } from './BazaarItemCells'
import { Move } from './BazaarMove'

export const SPARK_DAYS = 30
/** Every row is this tall (measured in the real renderer on 1,353 rows: 53 px, every one), which is what lets the list be windowed. */
export const ROW_HEIGHT = 53
/** The Item cell's content, in px: with the list's tight padding the columns fit the default window. */
const ITEM_CELL_MAX = 180

/** The spacer rows that reserve the full scroll height, so only a screenful of rows is mounted (lib/useWindowedRows). */
export function BazaarPadRow({ height, columns }: { height: number; columns: number }): JSX.Element | null {
  if (height <= 0) return null
  return (
    <TableRow style={{ height }}>
      <TableCell colSpan={columns} sx={{ p: 0, border: 0 }} />
    </TableRow>
  )
}

interface Props {
  item: BazaarItem
  /** The last day of the 30-day trend: today. */
  endDay: string
  /** Which side's columns are drawn. */
  own: boolean
  chat: boolean
  picked: boolean
  iconId: number | undefined
  wished: boolean
  /** What the watch chip says (`rowWatchChip`), or null with no watch. A string, so the memo holds. */
  chip: string | null
  /** Picks this row by its key; one callback for every row, so the memo holds. */
  onPick: (key: string) => void
}

const platOrBlank = (pp: number | null): string => (pp === null ? '' : formatPlat(pp))

/** What the player got and paid for his last one, and what a merchant pays, for one each. */
function OwnCells({ item }: { item: BazaarItem }): JSX.Element {
  const last = (trades: readonly OwnTrade[] | undefined): string => (trades?.[0] === undefined ? '' : ownPriceText(trades[0]))
  return (
    <>
      <TableCell align="right">{last(item.own?.sold)}</TableCell>
      <TableCell align="right">{last(item.own?.paid)}</TableCell>
      <TableCell align="right">{item.own?.merchant == null ? '' : coinText(item.own.merchant)}</TableCell>
    </>
  )
}

/** What trade chat asks and offers. */
function ChatCells({ item }: { item: BazaarItem }): JSX.Element {
  const price = (pp: number | null): string => (pp === null ? '' : priceOf(item, pp))
  return (
    <>
      <TableCell align="right">{price(item.asking)}</TableCell>
      <TableCell align="right">{price(item.askingAvg)}</TableCell>
      <TableCell align="right">{price(item.askingPredicted)}</TableCell>
      <TableCell align="right">
        <Move f={item.askingMove} />
      </TableCell>
      <TableCell align="right">{price(item.offered)}</TableCell>
      <TableCell align="right">{offersIn(item) || ''}</TableCell>
    </>
  )
}

function ItemRow({ item, endDay, own, chat, picked, iconId, wished, chip, onPick }: Props): JSX.Element {
  const spark = useMemo(() => sparkline(item.points, endDay, SPARK_DAYS), [item, endDay])
  const tiers = item.combined?.tiers.length ?? 1
  return (
    <TableRow hover selected={picked} onClick={() => onPick(item.key)} sx={{ cursor: 'pointer', height: ROW_HEIGHT }} data-testid={`bazaar-row-${item.key}`}>
      <TableCell sx={{ fontWeight: picked ? 700 : 400 }}>
        {/* A bounded box, so a long name or a two-sided watch chip cannot push the last columns off the list. */}
        <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', flexWrap: 'nowrap', minWidth: 0, maxWidth: ITEM_CELL_MAX }}>
          <ItemIcon iconId={iconId} />
          <PickName item={item.item} tier={item.combined === undefined ? item.tier : 0} onPick={() => onPick(item.key)} />
          {item.combined !== undefined && (
            <Chip size="small" variant="outlined" label={item.combined.tiers.every((t) => t.tier === 0) ? 'not seen upgraded' : `${tiers} tiers at +${item.combined.at}`} sx={{ height: 18, fontSize: 10, flexShrink: 0 }} />
          )}
          {wished && <Chip size="small" variant="outlined" color="secondary" label="♥ wish" sx={{ height: 18, fontSize: 10, flexShrink: 0 }} data-testid="bazaar-wish-chip" />}
          {chip !== null && <Chip size="small" color="info" label={chip} title={chip} sx={{ height: 18, fontSize: 10, flexShrink: 0, maxWidth: 96 }} data-testid="bazaar-watch-chip" />}
        </Stack>
      </TableCell>
      <TableCell>
        <Stack direction="row" spacing={0.5}>
          {isOwn(item) && <SourceTag src="ah" short />}
          {offersIn(item) > 0 && <SourceTag src="chat" short />}
        </Stack>
      </TableCell>
      <TableCell>
        <BazaarSparkline sell={spark.sell} buy={spark.buy} own={item.own} endDay={endDay} />
      </TableCell>
      {own && <OwnCells item={item} />}
      {chat && <ChatCells item={item} />}
      <TableCell align="right">{platOrBlank(item.volume)}</TableCell>
      <TableCell align="right" sx={{ color: 'text.secondary', whiteSpace: 'nowrap' }}>
        {dayText(item.lastDay)}
      </TableCell>
    </TableRow>
  )
}

export const BazaarItemRow = memo(ItemRow)
