// chat/ChatTable.tsx — the Chat tab's message table: Time, Channel, Who, Message, every column sortable (the
// shared header rule, `SortHeadCell` + `useColumnSort`), windowed so a General channel's tens of thousands of lines
// scroll without mounting them (`useWindowedRows`; the rows are one line high, so a long message ends in "…" and
// its whole text is the cell's hover). A name is a button: it filters the table to that player.
//
// THE TEXT IS OTHER PLAYERS' WORDS. It is drawn as React text nodes only (the search highlight is pieces of
// text, `highlightParts`; an item link a span around the message's own characters), never as markup, and the hover
// is the browser's own plain-text title.

import { createContext, memo, useContext, useRef, type JSX } from 'react'
import { Box, Link, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material'
import { chatKey, chatKeyLabel, highlightParts, type ChatRow } from '@shared/chat'
import { maskProfanity } from '@shared/chatNoise'
import { SortHeadCell } from '../../lib/SortHeadCell'
import type { ColumnSortState } from '../../lib/useTableSort'
import { useWindowedRows } from '../../lib/useWindowedRows'
import { formatDateTime } from '../../lib/formatDate'
import { KnownItemTooltip } from '../../lib/KnownItemTooltip'
import { useChatItemSpans } from './useChatItemSpans'
import type { ChatCol } from './chatSort'

const ROW_HEIGHT = 30
const FIXED_TABLE = { tableLayout: 'fixed' } as const
const FIXED_ROW = {
  height: ROW_HEIGHT,
  '& td': {
    py: 0,
    height: ROW_HEIGHT,
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis'
  }
} as const

/** Each channel its in-game chat colour, muted for the dark theme (the mockup's palette). */
const CHANNEL_COLOR: Record<string, string> = {
  tell: '#d58cff',
  group: '#6fb3ff',
  guild: '#5fdc6a',
  raid: '#ff9f5a',
  say: '#e8e8ea',
  ooc: '#5fd0c8',
  shout: '#ff7a7a',
  auction: '#5fdc6a'
}

export function channelColor(key: string): string {
  return CHANNEL_COLOR[key] ?? '#7fd1a8'
}

/** The search hits of one piece of text, as text pieces (a hit is a <mark>). */
function Highlighted({ text, q }: { text: string; q: string }): JSX.Element {
  return (
    <>
      {highlightParts(text, q).map((p, i) =>
        p.hit ? (
          <Box
            key={i}
            component="mark"
            sx={{
              bgcolor: 'rgba(217, 178, 95, 0.45)',
              color: 'inherit',
              borderRadius: 0.5,
              px: 0.125
            }}
          >
            {p.text}
          </Box>
        ) : (
          p.text
        )
      )}
    </>
  )
}

const LINK_SX = {
  textDecoration: 'underline dotted',
  textUnderlineOffset: 2,
  '&:hover': { textDecoration: 'underline' }
} as const

/**
 * The text, its search hits marked (as text), its profanity masked when the switch is on, and every item name in
 * it a link: the usual item hover card, and a click opens the item's window (owner, 2026-12-06, T1: "attempt to
 * link all, but only do it for actively shown text"). The names come from main for this message only, while it is
 * drawn (useChatItemSpans.ts). Still text nodes only: a link is a span around the message's own characters.
 */
export function ChatText({ text, q, clean }: { text: string; q: string; clean: boolean }): JSX.Element {
  const shown = clean ? maskProfanity(text) : text
  const spans = useChatItemSpans(text)
  const openItem = useContext(ChatItemOpen)
  if (spans.length === 0) return <Highlighted text={shown} q={q} />
  const out: JSX.Element[] = []
  let at = 0
  for (const s of spans) {
    if (s.start > at) out.push(<Highlighted key={`t${String(at)}`} text={shown.slice(at, s.start)} q={q} />)
    out.push(
      <KnownItemTooltip key={`i${String(s.start)}`} name={s.name} clickThrough>
        <Box
          component="span"
          data-testid="chat-item-link"
          onClick={openItem === null ? undefined : () => openItem(s.name)}
          sx={{ ...LINK_SX, cursor: openItem === null ? 'default' : 'pointer' }}
        >
          <Highlighted text={shown.slice(s.start, s.end)} q={q} />
        </Box>
      </KnownItemTooltip>
    )
    at = s.end
  }
  if (at < shown.length) out.push(<Highlighted key={`t${String(at)}`} text={shown.slice(at)} q={q} />)
  return <>{out}</>
}

/** What a click on an item name in a message does: the Chat tab opens the item's window; absent, hover only. */
export const ChatItemOpen = createContext<((item: string) => void) | null>(null)

function PadRow({ height }: { height: number }): JSX.Element | null {
  if (height <= 0) return null
  return (
    <TableRow style={{ height }}>
      <TableCell colSpan={4} sx={{ p: 0, border: 0 }} />
    </TableRow>
  )
}

const ChatTableRow = memo(function ChatTableRow({ row, q, clean, onWho }: { row: ChatRow; q: string; clean: boolean; onWho: (name: string) => void }): JSX.Element {
  const key = chatKey(row)
  const shown = clean ? maskProfanity(row.m) : row.m
  return (
    <TableRow hover data-testid="chat-row" data-channel={key} sx={FIXED_ROW}>
      <TableCell sx={{ color: 'text.secondary', fontVariantNumeric: 'tabular-nums' }}>
        {formatDateTime(row.t, {
          month: 'numeric',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit'
        })}
      </TableCell>
      <TableCell sx={{ color: channelColor(key) }}>{chatKeyLabel(key)}</TableCell>
      <TableCell>
        <Link
          component="button"
          underline="hover"
          onClick={() => onWho(row.w)}
          title={`Show only ${row.w}`}
          data-testid="chat-who"
          sx={{
            fontWeight: 600,
            color: 'text.primary',
            verticalAlign: 'baseline'
          }}
        >
          {row.w}
        </Link>
        {row.to !== undefined && (
          <>
            {' → '}
            <Link
              component="button"
              underline="hover"
              onClick={() => onWho(row.to ?? '')}
              title={`Show only ${row.to}`}
              sx={{
                fontWeight: 600,
                color: 'text.primary',
                verticalAlign: 'baseline'
              }}
            >
              {row.to}
            </Link>
          </>
        )}
      </TableCell>
      <TableCell title={shown} data-testid="chat-message">
        <ChatText text={row.m} q={q} clean={clean} />
      </TableCell>
    </TableRow>
  )
})

export function ChatTable({ rows, sort, q, clean, onWho }: { rows: readonly ChatRow[]; sort: ColumnSortState<ChatCol>; q: string; clean: boolean; onWho: (name: string) => void }): JSX.Element {
  const scrollRef = useRef<HTMLDivElement>(null)
  const win = useWindowedRows({
    count: rows.length,
    rowHeight: ROW_HEIGHT,
    scrollRef
  })
  return (
    <Box
      ref={scrollRef}
      data-testid="chat-scroll"
      sx={{
        overflow: 'auto',
        maxHeight: 'calc(100vh - 230px)',
        minHeight: 200,
        border: 1,
        borderColor: 'divider',
        borderRadius: 1,
        overscrollBehavior: 'contain'
      }}
    >
      <Table size="small" stickyHeader sx={FIXED_TABLE} data-testid="chat-table">
        <TableHead>
          <TableRow>
            <SortHeadCell col="t" state={sort} sx={{ width: 150 }} testid="chat-sort-t">
              Time
            </SortHeadCell>
            <SortHeadCell col="c" state={sort} sx={{ width: 110 }} testid="chat-sort-c">
              Channel
            </SortHeadCell>
            <SortHeadCell col="w" state={sort} sx={{ width: 170 }} testid="chat-sort-w">
              Who
            </SortHeadCell>
            <SortHeadCell col="m" state={sort} testid="chat-sort-m">
              Message
            </SortHeadCell>
          </TableRow>
        </TableHead>
        <TableBody>
          <PadRow height={win.topPad} />
          {rows.slice(win.start, win.end).map((r) => (
            <ChatTableRow key={r.i} row={r} q={q} clean={clean} onWho={onWho} />
          ))}
          <PadRow height={win.bottomPad} />
        </TableBody>
      </Table>
      {rows.length === 0 && (
        <Typography variant="body2" data-testid="chat-empty" sx={{ color: 'text.secondary', p: 2 }}>
          No chat matches. Clear filters to see everything.
        </Typography>
      )}
    </Box>
  )
}
