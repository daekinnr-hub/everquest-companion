// chat/ChatTellsPanel.tsx — the Chat tab's docked panel (owner, 2026-12-06: "start with a simple tells panel they
// can include what they want like maybe they want tells, group and guild, but no say or general or shout. Reuse the
// same docking panels we have on the quests page"). It IS the Quests tab's panel (lib/DockPanel.tsx): resized by
// its edge, docked on the right, below or full width, and remembered (chatPrefs.ts `panel`).
//
// What it shows is the player's pick of channels, newest at the bottom, the last PANEL_ROWS messages; tells,
// group and guild to start. They are drawn as a phone chat (owner, 2026-12-07, the grouping mockup): one person's
// run of messages on one channel is one group, a header over stacked bubbles, yours on the right; a bubble's time
// is its hover, and a click shows it under the bubble; a divider marks a pause longer than the gap setting
// (shared/chatGroups.ts). The noise filter never touches these channels, and the panel ignores the table's
// search and "Who" filter on purpose: it is the conversation, the table is the search.

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type JSX } from 'react'
import { Box, IconButton, Stack, Typography } from '@mui/material'
import CloseIcon from '@mui/icons-material/Close'
import { chatKey, chatKeyLabel, panelRows, type ChatRow } from '@shared/chat'
import { DockModeButtons, DockPanel } from '../../lib/DockPanel'
import { TagChip } from '../../lib/TagChip'
import { SearchField } from '../../lib/SearchField'
import { normalizeQuery } from '../../lib/search'
import { Tooltip } from '../../lib/Tooltip'
import { formatDateTime, formatShortStamp, formatTime, localDayKey } from '../../lib/formatDate'
import { bubbleSpot, gapLabel, groupChat, minutesMs, type BubbleSpot, type ChatGroup } from '@shared/chatGroups'
import type { ChatPanelPrefs } from './chatPrefs'
import { ChatText } from './ChatTable'
import { useChannelColor } from './useChatColors'
import { ChatName } from './ChatPeople'

/** The newest messages the panel draws; older ones are in the table. */
export const PANEL_ROWS = 300

const HM = { hour: '2-digit', minute: '2-digit', hour12: false } as const
const STAMP = { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false } as const

/** A bubble's time: on hover, and under the bubble once clicked. */
const bubbleTime = (t: number): string => formatDateTime(t, STAMP)

/** The divider's words: the time a group starts after a gap ("18:52 · 18 min later"), with the date when the day
 *  changed; the top one, the date and time. */
function dividerText(g: ChatGroup): string {
  const t = g.rows[0].t
  if (g.prevT === null || g.gap === null) return formatShortStamp(t)
  const when = localDayKey(t) === localDayKey(g.prevT) ? formatTime(t, HM) : formatShortStamp(t)
  return `${when} · ${gapLabel(g.gap)} later`
}

/** The joined corners of a stacked bubble: rounded outside, tight where it meets its neighbours, on the speaker's
 *  side (left for theirs, right for yours). */
function corners(spot: BubbleSpot, mine: boolean): string {
  const big = '14px'
  const tight = '4px'
  if (spot === 'only') return big
  const top = spot === 'first' ? big : tight
  const bottom = spot === 'last' ? big : tight
  // top-left top-right bottom-right bottom-left
  return mine ? `${big} ${top} ${bottom} ${big}` : `${top} ${big} ${big} ${bottom}`
}

function Bubble({ row, spot, mine, color, clean, open, onToggle }: { row: ChatRow; spot: BubbleSpot; mine: boolean; color: string; clean: boolean; open: boolean; onToggle: (id: number) => void }): JSX.Element {
  return (
    <Tooltip title={bubbleTime(row.t)} placement={mine ? 'left' : 'right'}>
      <Box
        data-testid="chat-panel-message"
        data-channel={chatKey(row)}
        data-spot={spot}
        onClick={(e) => {
          // a click on an item name opens the item; anywhere else shows or hides the time
          if ((e.target as HTMLElement).closest('[data-testid="chat-item-link"]') !== null) return
          onToggle(row.i)
        }}
        sx={{
          mt: spot === 'only' || spot === 'first' ? 0 : '2px',
          px: 1.25,
          py: 0.5,
          border: 1,
          borderColor: mine ? `color-mix(in srgb, ${color} 40%, transparent)` : 'divider',
          borderLeft: mine ? undefined : `3px solid ${color}`,
          borderRight: mine ? `3px solid ${color}` : undefined,
          borderRadius: corners(spot, mine),
          bgcolor: mine ? `color-mix(in srgb, ${color} 18%, transparent)` : 'action.hover',
          wordBreak: 'break-word',
          maxWidth: '100%'
        }}
      >
        <Typography variant="body2" component="div">
          <ChatText text={row.m} q="" clean={clean} mine={mine} />
        </Typography>
        {open && (
          <Typography variant="caption" component="div" sx={{ color: 'text.secondary' }} data-testid="chat-panel-time">
            {bubbleTime(row.t)}
          </Typography>
        )}
      </Box>
    </Tooltip>
  )
}

/** One phone-chat group: a header (who, the channel; "You → Kamas · Tells" for yours) over its stacked bubbles. */
function Group({ group, clean, open, onToggle }: { group: ChatGroup; clean: boolean; open: ReadonlySet<number>; onToggle: (id: number) => void }): JSX.Element {
  const channelColor = useChannelColor()
  const color = channelColor(group.channel)
  const { mine } = group
  return (
    <>
      {group.divider && (
        <Typography
          variant="caption"
          data-testid="chat-panel-divider"
          sx={{ alignSelf: 'center', color: 'text.secondary', bgcolor: 'action.hover', borderRadius: 2.5, px: 1.25, py: 0.25, mt: 1.5, mb: 0.5 }}
        >
          {dividerText(group)}
        </Typography>
      )}
      <Box
        data-testid="chat-panel-group"
        data-channel={group.channel}
        data-mine={mine ? 'true' : undefined}
        sx={{ display: 'flex', flexDirection: 'column', alignItems: mine ? 'flex-end' : 'flex-start', alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '88%', mt: 1 }}
      >
        <Typography variant="caption" data-testid="chat-panel-group-head" sx={{ color: 'text.secondary', mx: 0.75, mb: 0.375 }}>
          {mine ? (
            group.to === undefined ? (
              'You'
            ) : (
              <>
                You → <ChatName name={group.to} />
              </>
            )
          ) : (
            <ChatName name={group.who} />
          )}{' '}
          ·{' '}
          <Box component="span" sx={{ color, fontWeight: 600 }}>
            {chatKeyLabel(group.channel)}
          </Box>
        </Typography>
        {group.rows.map((r, k) => (
          <Bubble key={r.i} row={r} spot={bubbleSpot(k, group.rows.length)} mine={mine} color={color} clean={clean} open={open.has(r.i)} onToggle={onToggle} />
        ))}
      </Box>
    </>
  )
}

export function ChatTellsPanel({
  rows,
  keys,
  prefs,
  onPrefs,
  clean,
  gapMinutes,
  onClose
}: {
  rows: readonly ChatRow[]
  /** every chip key the loaded chat has, for the picker */
  keys: readonly { key: string; label: string; count: number }[]
  prefs: ChatPanelPrefs
  onPrefs: (next: ChatPanelPrefs) => void
  clean: boolean
  /** the gap setting: a pause longer than this starts a new group under a divider */
  gapMinutes: number
  /** the close button's job when the panel is ChatView's narrow-window drawer; absent, it turns the docked panel off */
  onClose?: () => void
}): JSX.Element {
  // the panel's own search (owner, 2026-12-06: "where are the filters for the tells section?"): for this panel only
  const [query, setQuery] = useState('')
  const q = normalizeQuery(useDeferredValue(query))
  const shown = useMemo(() => panelRows(rows, prefs.keys, PANEL_ROWS, q), [rows, prefs.keys, q])
  const groups = useMemo(() => groupChat(shown, minutesMs(gapMinutes)), [shown, gapMinutes])
  // the bubbles whose time was clicked open, for this session
  const [open, setOpen] = useState<ReadonlySet<number>>(() => new Set())
  const toggleTime = useCallback((id: number) => {
    setOpen((was) => {
      const next = new Set(was)
      if (!next.delete(id)) next.add(id)
      return next
    })
  }, [])
  const end = useRef<HTMLDivElement>(null)
  const last = shown.at(-1)?.i
  // A new message scrolls the conversation to it, as a chat window does.
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' })
  }, [last])
  const toggle = (key: string): void =>
    onPrefs({
      ...prefs,
      keys: prefs.keys.includes(key) ? prefs.keys.filter((k) => k !== key) : [...prefs.keys, key]
    })
  return (
    <DockPanel layout={prefs.layout} onLayout={(layout) => onPrefs({ ...prefs, layout })} ariaLabel="Chat panel" testId="chat-panel">
      {/* the header, the channel chips and the search stay at the top while the messages scroll (owner, 2026-12-06:
          "these items need to always be at the top"). The panel's Paper scrolls and pads 14 px, so the strip sits at
          -14 px and fills that padding itself, and inherits the Paper's background so nothing shows through. */}
      <Box
        data-testid="chat-panel-head"
        sx={{ position: 'sticky', top: -14, zIndex: 2, background: 'inherit', mx: -2, px: 2, mt: -1.75, pt: 1.75, pb: 0.5, mb: 0.5, borderBottom: 1, borderColor: 'divider' }}
      >
      <Stack direction="row" spacing={1} sx={{ mb: 1, alignItems: 'center' }}>
        <Typography variant="subtitle2" sx={{ flexGrow: 1 }}>
          Chat panel
        </Typography>
        <DockModeButtons layout={prefs.layout} onLayout={(layout) => onPrefs({ ...prefs, layout })} testId="chat-panel" />
        <Tooltip title="Close the panel">
          <IconButton size="small" aria-label="Close the panel" onClick={() => (onClose === undefined ? onPrefs({ ...prefs, open: false }) : onClose())} data-testid="chat-panel-close">
            <CloseIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      </Stack>
      <Stack direction="row" useFlexGap spacing={0.5} sx={{ mb: 1, flexWrap: 'wrap' }} role="group" aria-label="Channels the panel shows" data-testid="chat-panel-channels">
        {keys.map((k) => (
          <TagChip
            key={k.key}
            size="clickable"
            label={k.label}
            variant={prefs.keys.includes(k.key) ? 'filled' : 'outlined'}
            aria-pressed={prefs.keys.includes(k.key)}
            onClick={() => toggle(k.key)}
            data-testid={`chat-panel-channel-${k.key}`}
          />
        ))}
      </Stack>
      <SearchField
        query={query}
        onChange={setQuery}
        placeholder="Search the panel"
        testid="chat-panel-search"
        testidOnRoot
        clearTestid="chat-panel-search-clear"
        clearLabel="Clear the panel search"
        sx={{ width: '100%', mb: 0.5 }}
      />
      </Box>
      <Box sx={{ display: 'flex', flexDirection: 'column' }} data-testid="chat-panel-feed">
        {shown.length === 0 && (
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            {q === '' ? 'Nothing on these channels yet.' : 'Nothing on these channels matches the search.'}
          </Typography>
        )}
        {groups.map((g) => (
          <Group key={g.id} group={g} clean={clean} open={open} onToggle={toggleTime} />
        ))}
        <div ref={end} />
      </Box>
    </DockPanel>
  )
}
