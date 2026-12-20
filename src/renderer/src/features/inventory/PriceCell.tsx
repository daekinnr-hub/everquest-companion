// inventory/PriceCell.tsx — THE INVENTORY TAB'S PRICE CELLS (owner, 2026-12-17: "so 4 columns (hideable): VENDOR | WIKI |
// BAZAAR | Manual"; shared/itemPrice.ts says what each holds): the price for one, empty when the column knows none, and
// where it came from and the stack's worth on hover. The Manual cell types his own price in place: a click opens the
// field, Enter or leaving it keeps it, Escape leaves it as it was, an empty field takes it off. It is kept in the
// Auction House watchlist, so the Auction House tab's watch panel shows the same price.

import { type JSX, type KeyboardEvent, useRef, useState } from 'react'
import { InputBase, TableCell } from '@mui/material'
import EditOutlined from '@mui/icons-material/EditOutlined'
import { formatPlatExact, platFieldCommit } from '@shared/bazaar'
import { NO_PRICE_FACTS, priceCell, priceTitle, type PriceColumn } from '@shared/itemPrice'
import { SOCKET_LANE, type JudgedItem } from './heldItems'

/** px the Manual cell draws beside its words: the pencil and its gap. */
export const PRICE_EXTRA = 18

function PriceInput({ start, onDone }: { start: string; onDone: (text: string | null) => void }): JSX.Element {
  const [text, setText] = useState(start)
  // Once: the blur that follows Enter or Escape (the field leaving the page) must not answer again.
  const ended = useRef(false)
  const end = (v: string | null): void => {
    if (ended.current) return
    ended.current = true
    onDone(v)
  }
  const key = (e: KeyboardEvent): void => {
    if (e.key === 'Enter') end(text)
    else if (e.key === 'Escape') end(null)
  }
  return (
    <InputBase
      autoFocus
      value={text}
      placeholder="e.g. 2.5k"
      onChange={(e) => setText(e.target.value)}
      onKeyDown={key}
      onBlur={() => end(text)}
      onClick={(e) => e.stopPropagation()}
      inputProps={{ 'aria-label': 'Your price for one', 'data-testid': 'inventory-price-input' }}
      sx={{ fontSize: 13, width: '100%', borderBottom: 1, borderColor: 'primary.main', '& input': { p: 0, textAlign: 'right' } }}
    />
  )
}

/** His own price, typed in place. */
function ManualCell({ it, onSet }: { it: JudgedItem; onSet: (name: string, price: number | null) => void }): JSX.Element {
  const [editing, setEditing] = useState(false)
  const f = it.prices ?? NO_PRICE_FACTS
  const typed = f.typed
  const done = (text: string | null): void => {
    setEditing(false)
    if (text === null) return
    // Text that is not a price changes nothing; an empty field takes his price off.
    const next = platFieldCommit(text)
    if (next !== undefined && next !== typed) onSet(it.item, next)
  }
  return (
    <TableCell
      align="right"
      data-testid="inventory-price-manual"
      title={editing ? undefined : priceTitle(f, 'manual', it.count)}
      onClick={(e) => {
        e.stopPropagation()
        setEditing(true)
      }}
      sx={{ fontSize: 13, cursor: 'text', color: 'primary.main', '&:hover .price-edit': { opacity: 0.7 } }}
    >
      {editing ? (
        <PriceInput start={typed === null ? '' : formatPlatExact(typed)} onDone={done} />
      ) : (
        <>
          {priceCell(f, 'manual')}
          <EditOutlined className="price-edit" sx={{ fontSize: 14, ml: 0.5, verticalAlign: 'middle', opacity: 0, color: 'text.secondary' }} />
        </>
      )}
    </TableCell>
  )
}

export function PriceCell({ it, col, onSet }: { it: JudgedItem; col: PriceColumn; onSet: (name: string, price: number | null) => void }): JSX.Element {
  // A socket's content has no price: it goes with the item it is in.
  if (it.lane === SOCKET_LANE || it.prices === undefined) return <TableCell data-testid={`inventory-price-${col}`} />
  if (col === 'manual') return <ManualCell it={it} onSet={onSet} />
  return (
    <TableCell align="right" data-testid={`inventory-price-${col}`} title={priceTitle(it.prices, col, it.count)} sx={{ fontSize: 13 }}>
      {priceCell(it.prices, col)}
    </TableCell>
  )
}
