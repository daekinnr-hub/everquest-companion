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
import { Box, Button, FormControlLabel, Stack, Switch, ToggleButton, ToggleButtonGroup, Typography, useMediaQuery } from '@mui/material'
import ForumIcon from '@mui/icons-material/Forum'
import StarIcon from '@mui/icons-material/Star'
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
import { useChatGap, useChatNoise, useChatPanel, useChatProfanity, type ChatPanelPrefs } from './chatPrefs'
import { ChatPeopleContext, useChatPeople } from './ChatPeople'
import { useChatSource } from './useChatSource'
import { ChatColorsContext, useChatColorsFromGame } from './useChatColors'
import { ChatSourcePicker } from './ChatSourcePicker'
import { ChatMentionContext } from './chatMentionContext'
import { QuickFilterChips } from './QuickFilterChips'
import { useChatNameBits } from './useChatMentions'
import { Tooltip } from '../../lib/Tooltip'
import { CHAT_GAP_CHOICES, chatGapChoiceLabel, readChatGap, type ChatGapMinutes } from '@shared/chatGroups'
import { FilterChip } from '../../components/FilterChip'

const NO_HIDDEN: string[] = []

/** Below this window width the docked panel squeezed the table to a third of the page (the visual review, 2026-12-12:
 *  340 px at a 1000 px window, no Message column): there it opens over the page as a drawer, from the toolbar's
 *  "Chat panel" button, and closes again; a wider window keeps it docked beside the table. */
const DRAWER_BELOW = '(max-width:1149.95px)'

interface ChatPanelPlace {
  /** the panel is on screen */
  shown: boolean
  /** the room the page leaves on its right for it (none while it is a drawer) */
  room: number
  open: () => void
  /** the drawer's own close; undefined while docked (the panel's close then turns the docked panel off) */
  close?: () => void
}

/** Where the panel is: docked beside the table on a wide window, a drawer over the page on a narrow one, opened for this
 *  visit only so it never covers the table on arrival (its docked choice and open state are kept as they are). */
function useChatPanelPlace(panel: ChatPanelPrefs, setPanel: (next: ChatPanelPrefs) => void): ChatPanelPlace {
  const wide = useDockWide()
  const drawer = useMediaQuery(DRAWER_BELOW) && panel.layout.mode === 'side'
  const [drawerOpen, setDrawerOpen] = useState(false)
  if (drawer) return { shown: drawerOpen, room: 0, open: () => setDrawerOpen(true), close: () => setDrawerOpen(false) }
  return { shown: panel.open, room: panel.open ? dockRoom(panel.layout, wide, window.innerWidth) : 0, open: () => setPanel({ ...panel, open: true }) }
}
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

/** The gap setting (owner, 2026-12-07, the grouping mockup): a pause longer than this is a divider in the panel and
 *  a band in the table. */
function GapPicker({ gap, onGap }: { gap: ChatGapMinutes; onGap: (next: ChatGapMinutes) => void }): JSX.Element {
  return (
    <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
      <Tooltip title="A pause longer than this starts a new group under a divider in the panel, and a gap band in the table (sorted by time)">
        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
          Gap
        </Typography>
      </Tooltip>
      <ToggleButtonGroup
        size="small"
        exclusive
        value={gap}
        onChange={(_e, v: unknown) => {
          if (v !== null) onGap(readChatGap(v))
        }}
        aria-label="Gap setting"
        data-testid="chat-gap"
      >
        {CHAT_GAP_CHOICES.map((m) => (
          <ToggleButton key={m} value={m} sx={{ py: 0.25 }} data-testid={`chat-gap-${String(m)}`}>
            {chatGapChoiceLabel(m)}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
    </Stack>
  )
}

export default function ChatView(): JSX.Element {
  const snap = useHeldModule<ChatSnap>(CHAT_MODULE, 1_000)
  const [rules, setRules] = useChatNoise()
  const [clean, setClean] = useChatProfanity()
  const [panel, setPanel] = useChatPanel()
  const [gap, setGap] = useChatGap()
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
  const { people, popover } = useChatPeople(character)
  const you = useMemo(() => youPattern(character?.name), [character?.name])
  const colors = useChatColorsFromGame()
  const sort = useColumnSort(TABLE_SORT_KEYS.chat, CHAT_SORT)
  const deferredQ = normalizeQuery(useDeferredValue(query))

  const live = snap?.rows ?? NO_ROWS
  const { list, rows: all, reading, failed } = useChatSource(source, live, setSource)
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

  const place = useChatPanelPlace(panel, setPanel)

  return (
    <ChatColorsContext.Provider value={colors}>
    <ChatPeopleContext.Provider value={people}>
    <ChatMentionContext.Provider value={marks}>
    <ChatItemOpen.Provider value={setItem}>
      <Box sx={{ pr: `${String(place.room)}px` }} data-testid="chat-view">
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
          <FilterChip label="Hide mine" on={hideMine} onChange={setHideMine} title="Leave out the lines you wrote" testId="chat-hide-mine" />
          {/* a setting, not a filter: it masks words and leaves no line out, so it is a switch */}
          <FormControlLabel control={<Switch size="small" checked={clean} onChange={(e) => setClean(e.target.checked)} data-testid="chat-profanity" />} label="Profanity filter" />
          <GapPicker gap={gap} onGap={setGap} />
          <Button size="small" variant="outlined" startIcon={<StarIcon />} onClick={(e) => people.edit('', e.currentTarget)} data-testid="chat-people-open">
            People markers
          </Button>
          {!place.shown && (
            <Button size="small" startIcon={<ForumIcon />} onClick={place.open} data-testid="chat-panel-open">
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
        <ChatTable rows={shown} sort={sort} q={deferredQ} clean={clean} onWho={setWho} gapMinutes={gap} />
        {place.shown && (
          <ChatTellsPanel rows={quiet.rows} keys={counts} prefs={panel} onPrefs={setPanel} clean={clean} gapMinutes={gap} {...(place.close === undefined ? {} : { onClose: place.close })} />
        )}
        <ChatNoiseDialog open={noiseOpen} rules={rules} onRules={setRules} onClose={() => setNoiseOpen(false)} />
        {item !== null && <ItemDrillDown item={item} onClose={() => setItem(null)} />}
        {popover}
      </Box>
    </ChatItemOpen.Provider>
    </ChatMentionContext.Provider>
    </ChatPeopleContext.Provider>
    </ChatColorsContext.Provider>
  )
}
