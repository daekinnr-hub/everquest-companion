// chat/ChatView.tsx — the Chat tab (owner, 2026-12-06, after upstream PR #42's idea; the mockup he approved): every
// chat message the log holds, searchable, by channel, sortable, with a docked panel for the conversations that
// matter (ChatTellsPanel), a noise filter he can edit and a profanity filter he can turn on (shared/chatNoise.ts).
//
// BUILT FROM THE APP'S PARTS (RULES.md 21): SearchField + the deferred-filter pattern (lib/search.ts), TagChip
// channel chips, ClearFilters, SortHeadCell + useColumnSort, useWindowedRows, DockPanel, formatDate. The search, the
// channels and the "Who" filter are view filters (`useFilterState`), so Clear filters and Back work as everywhere.
//
// The rows are the engine's `chat` module (chat.rs), read at most once a second while the tab is open
// (`useHeldModule`): a busy General channel moves the module every few seconds. Chat never leaves the machine.

import { useDeferredValue, useMemo, useState, type JSX } from 'react'
import { Box, Button, FormControlLabel, Stack, Switch, Typography } from '@mui/material'
import ForumIcon from '@mui/icons-material/Forum'
import { CHAT_MODULE, chatKeyCounts, chatSearchText, filterChat, isMine, type ChatRow, type ChatSnap } from '@shared/chat'
import { filterMentions, isNameKind, mentionCounts, readMentionKinds, youPattern, type MentionKind } from '@shared/chatMentions'
import type { CharacterSnap } from '@shared/types'
import { withoutNoise } from '@shared/chatNoise'
import { dockRoom } from '@shared/dockPanel'
import { sortByColumn, TABLE_SORT_KEYS } from '@shared/tableSort'
import { useHeldModule, useModule } from '../../lib/useModule'
import { SearchField } from '../../lib/SearchField'
import { normalizeQuery } from '../../lib/search'
import { ClearFilters } from '../../lib/ClearFilters'
import { TagChip } from '../../lib/TagChip'
import { useColumnSort } from '../../lib/useTableSort'
import { useFilterState } from '../../lib/useViewHistory'
import { useDockWide } from '../../lib/DockPanel'
import { ChatItemOpen, ChatTable } from './ChatTable'
import { ItemDrillDown } from '../mobs/MobDropRow'
import { ChatTellsPanel } from './ChatTellsPanel'
import { ChatNoiseDialog } from './ChatNoiseDialog'
import { CHAT_SORT, chatTie, chatValue } from './chatSort'
import { useChatNoise, useChatPanel, useChatProfanity } from './chatPrefs'
import { useChatSource } from './useChatSource'
import { ChatColorsContext, useChatColorsFromGame } from './useChatColors'
import { ChatSourcePicker } from './ChatSourcePicker'
import { ChatMentionContext } from './chatMentionContext'
import { QuickFilterChips } from './QuickFilterChips'
import { useChatNameBits } from './useChatMentions'

const NO_HIDDEN: string[] = []
const NO_KINDS: MentionKind[] = []

const ROW_LABEL_SX = { color: 'text.secondary', minWidth: 92, flexShrink: 0, pt: 0.25 } as const
const NO_ROWS: ChatRow[] = []

function ChannelChips({ counts, hidden, onHidden }: { counts: readonly { key: string; label: string; count: number }[]; hidden: readonly string[]; onHidden: (next: string[]) => void }): JSX.Element {
  return (
    <Stack direction="row" useFlexGap spacing={0.75} role="group" aria-label="Channels" data-testid="chat-channels" sx={{ flexWrap: 'wrap' }}>
      {counts.map((c) => {
        const on = !hidden.includes(c.key)
        return (
          <TagChip
            key={c.key}
            size="clickable"
            label={on ? `${c.label} ${c.count.toLocaleString()}` : `− ${c.label} ${c.count.toLocaleString()}`}
            variant={on && c.count > 0 ? 'filled' : 'outlined'}
            disabled={c.count === 0}
            aria-pressed={on}
            title={on ? `Click to leave out ${c.label}` : `${c.label} is left out: click to show it again`}
            // a left-out channel reads as "not": struck through, so "not group, not guild" is plain to see
            sx={on || c.count === 0 ? undefined : { textDecoration: 'line-through', opacity: 0.75 }}
            onClick={() => onHidden(on ? [...hidden, c.key] : hidden.filter((k) => k !== c.key))}
            data-testid={`chat-channel-${c.key}`}
          />
        )
      })}
    </Stack>
  )
}

export default function ChatView(): JSX.Element {
  const snap = useHeldModule<ChatSnap>(CHAT_MODULE, 1_000)
  const [rules, setRules] = useChatNoise()
  const [clean, setClean] = useChatProfanity()
  const [panel, setPanel] = useChatPanel()
  const [noiseOpen, setNoiseOpen] = useState(false)
  // an item name clicked in a message: its window (the Loot tab's item dialog, as every item surface opens)
  const [item, setItem] = useState<string | null>(null)
  const [query, setQuery] = useFilterState('chat', 'q', '')
  const [hidden, setHidden] = useFilterState<string[]>('chat', 'hidden', NO_HIDDEN)
  const [who, setWho] = useFilterState('chat', 'who', '')
  const [source, setSource] = useFilterState('chat', 'source', 'live')
  const [hideMine, setHideMine] = useFilterState('chat', 'mine', false)
  const [quickRaw, setQuick] = useFilterState<MentionKind[]>('chat', 'quick', NO_KINDS)
  const quick = useMemo(() => readMentionKinds(quickRaw), [quickRaw])
  const character = useModule<CharacterSnap>('character')?.character
  const you = useMemo(() => youPattern(character?.name), [character?.name])
  const colors = useChatColorsFromGame()
  const sort = useColumnSort(TABLE_SORT_KEYS.chat, CHAT_SORT)
  const deferredQ = normalizeQuery(useDeferredValue(query))

  const live = snap?.rows ?? NO_ROWS
  const { list, rows: all, reading, failed } = useChatSource(source, live)
  const quiet = useMemo(() => withoutNoise(all, rules), [all, rules])
  const texts = useMemo(() => quiet.rows.map(chatSearchText), [quiet])
  const counts = useMemo(() => chatKeyCounts(quiet.rows), [quiet])
  // the selection before the quick filters: what their counts are counted over
  const base = useMemo(() => filterChat(quiet.rows, texts, { hidden, q: deferredQ, who, hideMine }), [quiet, texts, hidden, deferredQ, who, hideMine])
  const baseRows = useMemo(() => base.map((r) => ({ row: r, m: r.m, mine: isMine(r) })), [base])
  const baseTexts = useMemo(() => base.map((r) => r.m), [base])
  // the name chips ask main only once one of them is on (useChatMentions.ts)
  const nameAsked = quick.some(isNameKind)
  const names = useChatNameBits(baseTexts, nameAsked)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `names.version` is the signal that main's answers landed
  const mention = useMemo(() => mentionCounts(baseRows, names.bitsOf, you), [baseRows, you, names.version])
  const shown = useMemo(() => {
    const kept = filterMentions(baseRows, quick, names.bitsOf, you).map((x) => x.row)
    return sortByColumn(kept, sort.sort, chatValue, chatTie)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `names.version` is the signal that main's answers landed
  }, [baseRows, quick, you, names.version, sort.sort])
  const marks = useMemo(() => ({ active: new Set(quick), you }), [quick, you])

  const wide = useDockWide()
  const room = panel.open ? dockRoom(panel.layout, wide, window.innerWidth) : 0

  return (
    <ChatColorsContext.Provider value={colors}>
    <ChatMentionContext.Provider value={marks}>
    <ChatItemOpen.Provider value={setItem}>
      <Box sx={{ pr: `${String(room)}px` }} data-testid="chat-view">
        {/* the picker, the search, the filters and the chips stay at the top while the page scrolls (owner,
            2026-12-06: "these items need to always be at the top") */}
        <Box data-testid="chat-toolbar" sx={{ position: 'sticky', top: 0, zIndex: 3, bgcolor: 'background.default', pb: 0.5 }}>
        <ChatSourcePicker list={list} source={source} onSource={setSource} reading={reading} failed={failed} />
        <Stack direction="row" useFlexGap spacing={1.5} sx={{ mb: 1, alignItems: 'center', flexWrap: 'wrap' }}>
          <SearchField
            query={query}
            onChange={setQuery}
            placeholder="Search chat: words or a name"
            testid="chat-search"
            testidOnRoot
            clearTestid="chat-search-clear"
            clearLabel="Clear the search"
            sx={{ minWidth: 260, flexGrow: 1, maxWidth: 380 }}
          />
          {who !== '' && <TagChip size="clickable" label={`Who: ${who}`} onDelete={() => setWho('')} data-testid="chat-who-chip" />}
          <ClearFilters view="chat" />
          <Button size="small" variant="outlined" onClick={() => setNoiseOpen(true)} data-testid="chat-noise-open">
            Noise filter
            {quiet.hidden > 0 ? ` (${quiet.hidden.toLocaleString()} hidden)` : ''}
          </Button>
          <FormControlLabel control={<Switch size="small" checked={hideMine} onChange={(e) => setHideMine(e.target.checked)} data-testid="chat-hide-mine" />} label="Hide mine" />
          <FormControlLabel control={<Switch size="small" checked={clean} onChange={(e) => setClean(e.target.checked)} data-testid="chat-profanity" />} label="Profanity filter" />
          {!panel.open && (
            <Button size="small" startIcon={<ForumIcon />} onClick={() => setPanel({ ...panel, open: true })} data-testid="chat-panel-open">
              Chat panel
            </Button>
          )}
          <Typography variant="caption" sx={{ color: 'text.secondary', ml: 'auto' }} data-testid="chat-count">
            {snap === null ? 'Reading your log…' : `${shown.length.toLocaleString()} of ${quiet.rows.length.toLocaleString()} messages`}
          </Typography>
        </Stack>
        {/* labelled rows (owner, 2026-12-06: "Channels: (Tells: 0) (Group 0) etc.... Quick Filters: (Mentions Item)
            (Mentions NPC) (Mentions Zone) etc?") */}
        <Stack direction="row" useFlexGap spacing={1} sx={{ mb: 0.75, alignItems: 'flex-start' }}>
          <Typography variant="caption" sx={ROW_LABEL_SX}>Channels:</Typography>
          <ChannelChips counts={counts} hidden={hidden} onHidden={setHidden} />
        </Stack>
        <Stack direction="row" useFlexGap spacing={1} sx={{ mb: 1, alignItems: 'flex-start' }}>
          <Typography variant="caption" sx={ROW_LABEL_SX}>Quick filters:</Typography>
          <QuickFilterChips on={quick} onChange={(k) => setQuick(readMentionKinds(k))} counts={mention.counts} unanswered={nameAsked ? mention.unanswered : null} />
        </Stack>
        </Box>
        <ChatTable rows={shown} sort={sort} q={deferredQ} clean={clean} onWho={setWho} />
        {panel.open && <ChatTellsPanel rows={quiet.rows} keys={counts} prefs={panel} onPrefs={setPanel} clean={clean} />}
        <ChatNoiseDialog open={noiseOpen} rules={rules} onRules={setRules} onClose={() => setNoiseOpen(false)} />
        {item !== null && <ItemDrillDown item={item} onClose={() => setItem(null)} />}
      </Box>
    </ChatItemOpen.Provider>
    </ChatMentionContext.Provider>
    </ChatColorsContext.Provider>
  )
}
