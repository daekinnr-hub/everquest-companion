// collections/CollectionsParts.tsx — the Collections tab's smaller pieces: the chapter list, the
// chapter reward box, the search with its hits, the legend, and the Simple list look. They draw
// views shared/collections/view.ts derived; nothing here filters or counts.

import { type JSX } from 'react'
import { Box, Button, TextField, Typography } from '@mui/material'
import { HELD_LABELS, heldLine, moveInHint, type HeldPlace } from '@shared/collections/held'
import { collectionCopyLine } from '@shared/owned'
import { chapterAchievementName, type CollectionHit } from '@shared/collections/search'
import type { BookView, ChapterView, PageView } from '@shared/collections/view'
import { ItemIcon, ITEM_ICON_DENSE_PX } from '../../lib/ItemIcon'
import { KnownItemTooltip } from '../../lib/KnownItemTooltip'
import { PLACE_COLOR } from './CollectionCase'
import { useItemOpenProps } from './collectionsOpen'
import { ClearFilters } from '../../lib/ClearFilters'

export const GOLD = '#d9b25f'

function ChapterButton({ c, on, onSelect }: { c: ChapterView; on: boolean; onSelect: (id: number) => void }): JSX.Element {
  return (
    <Box
      component="button"
      type="button"
      role="tab"
      aria-selected={on}
      data-testid="collections-chapter"
      onClick={() => onSelect(c.chapter.id)}
      sx={{
        textAlign: 'left', display: 'flex', flexDirection: 'column', gap: 0.5, p: '7px 10px', borderRadius: '8px', cursor: 'pointer',
        font: 'inherit', color: on ? 'text.primary' : 'text.secondary', background: on ? 'rgba(255,255,255,.04)' : 'transparent',
        border: `1px solid ${on ? GOLD : 'rgba(255,255,255,.12)'}`
      }}
    >
      <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1 }}>
        <span>{c.chapter.title}</span>
        <Box component="span" sx={{ fontVariantNumeric: 'tabular-nums', color: 'text.secondary' }}>{`${c.held}/${c.total}`}</Box>
      </Box>
      <Box sx={{ height: 6, borderRadius: 3, background: 'rgba(255,255,255,.1)', overflow: 'hidden' }}>
        <Box sx={{ height: '100%', width: `${c.total ? (100 * c.held) / c.total : 0}%`, background: '#5fbf72', opacity: 0.8 }} />
      </Box>
      {c.done === true && <Typography variant="caption" sx={{ color: GOLD }}>Chapter done</Typography>}
    </Box>
  )
}

export function ChapterList({ books, selected, onSelect }: { books: readonly BookView[]; selected: number | null; onSelect: (id: number) => void }): JSX.Element {
  return (
    <Box role="tablist" aria-label="Chapters" sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }} data-testid="collections-chapters">
      {books.map((b) => (
        <Box key={b.book.id} sx={{ display: 'contents' }}>
          <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 600, mt: 1 }}>{b.book.title}</Typography>
          {b.chapters.map((c) => <ChapterButton key={c.chapter.id} c={c} on={c.chapter.id === selected} onSelect={onSelect} />)}
        </Box>
      ))}
    </Box>
  )
}

/** The chapter's reward: the real achievement; the reward itself is not in the game's files. */
export function RewardBox({ c }: { c: ChapterView }): JSX.Element {
  return (
    <Box data-testid="collections-reward" sx={{ border: '1px solid rgba(217,178,95,.4)', borderRadius: '8px', p: 1.25, background: 'linear-gradient(90deg,rgba(217,178,95,.14),rgba(217,178,95,.03))' }}>
      <Typography variant="body2" sx={{ fontWeight: 700 }}>
        {`Chapter reward: ${chapterAchievementName(c.chapter.title)}`}
        <Box component="span" sx={{ fontWeight: 400, color: 'text.secondary' }}>{` (${c.held} of ${c.total} held${c.done ? ', done' : ''})`}</Box>
      </Typography>
      <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block' }}>
        {`Complete every page of ${c.chapter.title} in the ${c.bookTitle} Collections book. The game's files name this achievement but not its reward; the reward shows here once the game states it. Pages have no reward of their own.`}
      </Typography>
    </Box>
  )
}

const HIT_WORD = { reward: 'Reward', page: 'Page', item: 'Item' } as const

export function SearchBox({ query, onQuery, hits, onPick }: { query: string; onQuery: (q: string) => void; hits: readonly CollectionHit[]; onPick: (h: CollectionHit) => void }): JSX.Element {
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
      <TextField
        size="small"
        value={query}
        onChange={(e) => onQuery(e.target.value)}
        placeholder="Search items, pages and rewards"
        slotProps={{ htmlInput: { 'aria-label': 'Search items, pages and rewards', 'data-testid': 'collections-search' } }}
        sx={{ maxWidth: 380 }}
      />
      <ClearFilters view="collections" />
      {query.trim().length >= 2 && (
        <Box data-testid="collections-hits" sx={{ maxHeight: 260, overflow: 'auto', border: '1px solid rgba(255,255,255,.12)', borderRadius: '8px', p: 0.5 }}>
          {hits.length === 0 && <Typography variant="caption" sx={{ color: 'text.secondary', p: 1, display: 'block' }}>No item, page or reward matches.</Typography>}
          {hits.map((h) => (
            <Button key={`${h.kind}-${h.pageId ?? ''}-${h.itemId ?? h.chapterId}`} onClick={() => onPick(h)} fullWidth sx={{ justifyContent: 'space-between', textTransform: 'none', color: 'text.primary', gap: 2 }}>
              <span>
                <b>{HIT_WORD[h.kind]}</b>
                {` ${h.label}`}
              </span>
              <Box component="span" sx={{ color: 'text.secondary', fontSize: 12 }}>{h.where}</Box>
            </Button>
          ))}
        </Box>
      )}
    </Box>
  )
}

const LEGEND: readonly HeldPlace[] = ['collection', 'worn', 'bag', 'bank', 'depot']

export function Legend(): JSX.Element {
  return (
    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: '6px 14px', fontSize: 12, color: 'text.secondary', alignItems: 'center' }}>
      {LEGEND.map((pl) => (
        <Box key={pl} component="span" sx={{ display: 'inline-flex', gap: 0.75, alignItems: 'center' }}>
          <Box component="i" sx={{ width: 10, height: 10, borderRadius: '2px', background: PLACE_COLOR[pl] }} />
          {pl === 'depot' ? "Depot / Dragon's Hoard / key ring" : HELD_LABELS[pl]}
        </Box>
      ))}
      <Box component="span" sx={{ display: 'inline-flex', gap: 0.75, alignItems: 'center' }}>
        <Box component="i" sx={{ width: 10, height: 10, borderRadius: '2px', border: '1px solid #9aa0ad' }} />
        Missing
      </Box>
      <span>In collection: the page is complete in your achievements export or your log. On your pet is not in the inventory file.</span>
    </Box>
  )
}

/** The Simple list look: each page a list of its slots in the game's order. */
export function PageList({ pv }: { pv: PageView }): JSX.Element | null {
  if (pv.shown.length === 0) return null
  return (
    <Box data-testid="collections-page" data-page-id={pv.page.id} sx={{ border: '1px solid rgba(255,255,255,.12)', borderRadius: '8px', p: 1.25, display: 'flex', flexDirection: 'column', gap: 0.5 }}>
      <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
        <b>{pv.page.title}</b>
        <Box component="span" sx={{ color: 'text.secondary', fontVariantNumeric: 'tabular-nums' }}>{`${pv.held}/${pv.total}`}</Box>
      </Box>
      {pv.shown.map((v) => (
        <ListRow key={v.item.slotId} v={v} />
      ))}
    </Box>
  )
}

/** One Simple list row: hover shows the item card, a click opens the item as on every older tab. */
function ListRow({ v }: { v: PageView['shown'][number] }): JSX.Element {
  const open = useItemOpenProps(v.item.name)
  const hint = moveInHint(v.copies)
  const extra = hint ?? collectionCopyLine(v.copies)
  return (
    <KnownItemTooltip name={v.item.name} clickThrough extra={extra ? <span>{extra}</span> : undefined}>
      <Box {...open} data-testid="collections-row" data-item-id={v.item.itemId} tabIndex={0} sx={{ display: 'grid', gridTemplateColumns: '10px minmax(0,1fr) auto', gap: 1, alignItems: 'center', px: 0.75, py: 0.5, borderRadius: '6px', cursor: open.onClick ? 'pointer' : undefined, '&:hover': { background: 'rgba(255,255,255,.03)' } }}>
        <Box component="i" sx={{ width: 10, height: 10, borderRadius: '2px', background: v.place ? PLACE_COLOR[v.place] : 'transparent', border: v.place ? 0 : '1px solid #9aa0ad' }} />
        <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: v.place ? 'text.primary' : 'text.secondary' }}>
          <ItemIcon name={v.item.name} size={ITEM_ICON_DENSE_PX} inline sx={{ mr: 0.75 }} />
          {v.item.name}
        </Box>
        <Box component="span" sx={{ fontSize: 12, whiteSpace: 'nowrap', color: v.place ? PLACE_COLOR[v.place] : 'text.secondary' }}>{heldLine(v.copies)}</Box>
        {hint && <Typography variant="caption" data-testid="collections-move-in" sx={{ gridColumn: '2 / 4', color: 'text.secondary', mt: '-2px' }}>{hint}</Typography>}
      </Box>
    </KnownItemTooltip>
  )
}
