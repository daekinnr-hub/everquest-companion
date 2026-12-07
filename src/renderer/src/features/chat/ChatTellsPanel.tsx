// chat/ChatTellsPanel.tsx — the Chat tab's docked panel (owner, 2026-12-06: "start with a simple tells panel they
// can include what they want like maybe they want tells, group and guild, but no say or general or shout. Reuse the
// same docking panels we have on the quests page"). It IS the Quests tab's panel (lib/DockPanel.tsx): resized by
// its edge, docked on the right, below or full width, and remembered (chatPrefs.ts `panel`).
//
// What it shows is the player's pick of channels, newest at the bottom, the last PANEL_ROWS messages; tells,
// group and guild to start. The noise filter never touches these channels, and the panel ignores the table's
// search and "Who" filter on purpose: it is the conversation, the table is the search.

import { useDeferredValue, useEffect, useMemo, useRef, useState, type JSX } from 'react'
import { Box, IconButton, Stack, Typography } from '@mui/material'
import CloseIcon from '@mui/icons-material/Close'
import { chatKey, chatKeyLabel, panelRows, type ChatRow } from '@shared/chat'
import { DockModeButtons, DockPanel } from '../../lib/DockPanel'
import { TagChip } from '../../lib/TagChip'
import { SearchField } from '../../lib/SearchField'
import { normalizeQuery } from '../../lib/search'
import { Tooltip } from '../../lib/Tooltip'
import { formatTime } from '../../lib/formatDate'
import type { ChatPanelPrefs } from './chatPrefs'
import { ChatText } from './ChatTable'
import { useChannelColor } from './useChatColors'

/** The newest messages the panel draws; older ones are in the table. */
export const PANEL_ROWS = 300

function Message({ row, clean }: { row: ChatRow; clean: boolean }): JSX.Element {
  const key = chatKey(row)
  const channelColor = useChannelColor()
  const mine = row.w === 'You'
  const head = row.to === undefined ? row.w : `You → ${row.to}`
  return (
    <Box
      data-testid="chat-panel-message"
      data-channel={key}
      sx={{
        alignSelf: mine ? 'flex-end' : 'flex-start',
        maxWidth: '92%',
        px: 1,
        py: 0.5,
        borderRadius: 2,
        bgcolor: mine ? 'action.selected' : 'action.hover',
        borderLeft: 3,
        borderColor: channelColor(key)
      }}
    >
      <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block' }}>
        <Box component="span" sx={{ color: channelColor(key) }}>
          {chatKeyLabel(key)}
        </Box>{' '}
        · {head} · {formatTime(row.t)}
      </Typography>
      <Typography variant="body2" sx={{ wordBreak: 'break-word' }}>
        <ChatText text={row.m} q="" clean={clean} mine={row.w === 'You'} />
      </Typography>
    </Box>
  )
}

export function ChatTellsPanel({
  rows,
  keys,
  prefs,
  onPrefs,
  clean
}: {
  rows: readonly ChatRow[]
  /** every chip key the loaded chat has, for the picker */
  keys: readonly { key: string; label: string; count: number }[]
  prefs: ChatPanelPrefs
  onPrefs: (next: ChatPanelPrefs) => void
  clean: boolean
}): JSX.Element {
  // the panel's own search (owner, 2026-12-06: "where are the filters for the tells section?"): for this panel only
  const [query, setQuery] = useState('')
  const q = normalizeQuery(useDeferredValue(query))
  const shown = useMemo(() => panelRows(rows, prefs.keys, PANEL_ROWS, q), [rows, prefs.keys, q])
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
          <IconButton size="small" aria-label="Close the panel" onClick={() => onPrefs({ ...prefs, open: false })} data-testid="chat-panel-close">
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
      <Stack spacing={0.75} data-testid="chat-panel-feed">
        {shown.length === 0 && (
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            {q === '' ? 'Nothing on these channels yet.' : 'Nothing on these channels matches the search.'}
          </Typography>
        )}
        {shown.map((r) => (
          <Message key={r.i} row={r} clean={clean} />
        ))}
        <div ref={end} />
      </Stack>
    </DockPanel>
  )
}
