// collections/CollectionsView.tsx — THE COLLECTIONS TAB (plans/2026-12-02-collections.md, mockup
// v5): the game's Collections book from the client's own files, every item marked with where the
// character in play holds it, as display cases or a simple list (a remembered choice), compact or
// not (remembered, for all and per case), with one search over items, pages and chapter rewards.
// Completed pages and chapters are hidden until Show completed is on (remembered; owner, 2026-12-08); the
// rail and the pages each say how many, with a Show (owner, 2026-12-15: nothing hidden without a way back),
// and Clear filters puts Show completed back off.
// Every count and filter comes from shared/collections/view.ts; this file draws.

import { type JSX, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { Box, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material'
import { searchCollections, type CollectionHit } from '@shared/collections/search'
import { chapterPages, collectionsSummary, hiddenChapters, hiddenCompleted, shownChapter, visibleBooks, visiblePages, type CollectionFilter, type PageView } from '@shared/collections/view'
import OutputKindLine from '../../components/OutputKindLine'
import { HiddenByFiltersNote } from '../../components/HiddenByFiltersNote'
import { CollectionCase, ItemCell } from './CollectionCase'
import { ChapterList, Legend, PageList, RewardBox, SearchBox } from './CollectionsParts'
import { isCompact, loadCompact, loadLook, loadShowCompleted, saveCompact, saveLook, saveShowCompleted, type CollectionsLook, type CompactPrefs } from './collectionsPrefs'
import { useCollections } from './useCollections'
import { CollectionItemOpenContext } from './collectionsOpen'
// The chapter, the filter, the search and the scroll ride the history entry a link leaves (lib/viewHistory.ts).
import { useHistoryScroll, useFilterState, useHistoryState, useResettable } from '../../lib/useViewHistory'
import { FilterChip } from '../../components/FilterChip'
import { ViewToggle, type ViewChoiceOption } from '../../components/ViewToggle'

const FILTERS: readonly ViewChoiceOption<CollectionFilter>[] = [
  { value: 'all', label: 'All', testId: 'collections-filter-all' },
  { value: 'miss', label: 'Missing', testId: 'collections-filter-miss' },
  { value: 'have', label: 'Have it', testId: 'collections-filter-have' },
  { value: 'spare', label: 'Spare copy', testId: 'collections-filter-spare' }
]
const gridSx = { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(318px, 1fr))', gap: 1.75, alignItems: 'start' } as const

function PageCase({ pv, prefs, onFold }: { pv: PageView; prefs: CompactPrefs; onFold: (k: string) => void }): JSX.Element {
  const key = `p${pv.page.id}`
  const body = pv.body.map((b) => <ItemCell key={b.view.item.slotId} view={b.view} at={b.spot} />)
  const rack = pv.rack.map((v) => <ItemCell key={v.item.slotId} view={v} />)
  const flat = [...pv.body.map((b) => <ItemCell key={b.view.item.slotId} view={b.view} />), ...rack]
  const left = pv.total - pv.held
  return (
    <CollectionCase pageId={pv.page.id} title={pv.page.title} tally={`${pv.held}/${pv.total}`} compact={isCompact(prefs, key)} onFold={() => onFold(key)}
      body={body} rack={rack} flat={flat} foot={pv.complete ? 'Page complete: in your collection' : `${left ? `${left} more to fill this page` : 'Page full'} · counts toward the chapter reward`} />
  )
}

function useTabState() {
  const [chapterId, setChapterId] = useHistoryState<number | null>('collections', 'chapter', null)
  const [look, setLookState] = useState<CollectionsLook>(loadLook)
  const [prefs, setPrefs] = useState<CompactPrefs>(loadCompact)
  const [filter, setFilter] = useFilterState<CollectionFilter>('collections', 'filter', 'all')
  const [query, setQuery] = useFilterState('collections', 'query', '')
  const [target, setTarget] = useState<CollectionHit | null>(null)
  const [showCompleted, setShowCompletedState] = useState<boolean>(loadShowCompleted)
  const setCompleted = (on: boolean): void => {
    setShowCompletedState(on)
    saveShowCompleted(on)
  }
  const toggleCompleted = (): void => setCompleted(!showCompleted)
  // Clear filters puts Show completed back off, its default.
  useResettable('collections', 'showCompleted', { value: showCompleted, defaults: false, reset: () => setCompleted(false) })
  const setLook = (l: CollectionsLook): void => {
    setLookState(l)
    saveLook(l)
  }
  const store = (next: CompactPrefs): void => {
    setPrefs(next)
    saveCompact(next)
  }
  const fold = (key: string): void => {
    const flipped = new Set(prefs.flipped)
    if (flipped.has(key)) flipped.delete(key)
    else flipped.add(key)
    store({ all: prefs.all, flipped })
  }
  const compactAll = (): void => store({ all: !prefs.all, flipped: new Set<string>() })
  return { chapterId, setChapterId, look, setLook, prefs, fold, compactAll, filter, setFilter, query, setQuery, target, setTarget, showCompleted, toggleCompleted }
}

function NoFiles({ missing }: { missing: readonly string[] }): JSX.Element {
  return (
    <Typography variant="body2" data-testid="collections-no-files" sx={{ color: 'text.secondary' }}>
      {`The game's collection files were not found in the install's Resources folder (${missing.join(', ')}). They arrived with the game's patch of Nov 30, 2026; check the EverQuest folder in Preferences.`}
    </Typography>
  )
}

/** Scrolls to the picked hit. Each pick stores a fresh object (`{ ...h }` at the SearchBox), so picking
 *  the same hit again, after scrolling away, scrolls again (review 2026-12-03). */
function useJump(target: CollectionHit | null): void {
  useEffect(() => {
    if (!target) return
    const sel = target.itemId !== undefined ? `[data-item-id="${target.itemId}"]` : target.pageId !== undefined ? `[data-page-id="${target.pageId}"]` : '[data-testid="collections-reward"]'
    document.querySelector(sel)?.scrollIntoView({ block: 'center' })
  }, [target])
}

function LookControls({ s }: { s: ReturnType<typeof useTabState> }): JSX.Element {
  return (
    <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
      <ToggleButtonGroup size="small" exclusive value={s.look} onChange={(_, v: CollectionsLook | null) => v && s.setLook(v)} aria-label="Look">
        <ToggleButton value="case" data-testid="collections-look-case">Display case</ToggleButton>
        <ToggleButton value="list" data-testid="collections-look-list">Simple list</ToggleButton>
      </ToggleButtonGroup>
      {s.look === 'case' && (
        <FilterChip label="Compact cases" on={s.prefs.all} onChange={s.compactAll} testId="collections-compact-all" />
      )}
    </Box>
  )
}

/** The filter buttons, Show completed, and the one line for hidden completed pages or an empty filter. */
function PagesHead({ s, shown, hidden }: { s: ReturnType<typeof useTabState>; shown: number; hidden: number }): JSX.Element {
  return (
    <>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, alignItems: 'center' }} role="group" aria-label="Show">
        <ViewToggle label="Which items" value={s.filter} options={FILTERS} onChange={s.setFilter} />
        <FilterChip label="Show completed" on={s.showCompleted} onChange={s.toggleCompleted} testId="collections-show-completed" />
      </Box>
      <Legend />
      <HiddenByFiltersNote count={hidden} reason={hidden === 1 ? 'completed page' : 'completed pages'} onShow={s.toggleCompleted} testId="collections-completed-hidden" />
      {shown === 0 && hidden === 0 && (
        <Typography variant="body2" data-testid="collections-filter-empty" sx={{ color: 'text.secondary' }}>
          {s.filter === 'miss' ? 'Every item in this chapter is held.' : 'Nothing in this chapter matches this filter.'}
        </Typography>
      )}
    </>
  )
}

/** `onOpenLoot`: an item's click opens the Loot drill-down, as on every older tab (audit 2026-12-03, A15). */
export default function CollectionsView({ onOpenLoot }: { onOpenLoot?: (item: string) => void }): JSX.Element {
  const d = useCollections()
  const { catalogue } = d.payload
  const s = useTabState()
  const summary = useMemo(() => collectionsSummary(catalogue, d.held, d.chapterDone), [catalogue, d.held, d.chapterDone])
  // Complete chapters leave the list with Show completed off; the one a search pick or the history opened stays.
  const keepChapter = s.target?.chapterId ?? s.chapterId
  const books = useMemo(() => visibleBooks(summary.books, s.showCompleted, keepChapter), [summary.books, s.showCompleted, keepChapter])
  const hiddenRail = useMemo(() => hiddenChapters(summary.books, s.showCompleted, keepChapter), [summary.books, s.showCompleted, keepChapter])
  const chapter = shownChapter(books, summary.chapters, s.chapterId)
  const all = useMemo(() => (chapter ? chapterPages(catalogue, chapter.chapter.id, d.held, s.filter) : []), [catalogue, chapter, d.held, s.filter])
  // A search pick keeps its own page on screen even when it is complete and hidden.
  const keep = s.target?.pageId
  const pages = useMemo(() => visiblePages(all, s.filter, s.showCompleted, keep), [all, s.filter, s.showCompleted, keep])
  const hidden = hiddenCompleted(all, s.filter, s.showCompleted, keep)
  // The box echoes s.query at once; the catalogue scan reads the DEFERRED text (AGENTS.md's search rule).
  const asked = useDeferredValue(s.query)
  const hits = useMemo(() => searchCollections(catalogue, asked), [catalogue, asked])
  useJump(s.target)
  const scrollRef = useRef<HTMLDivElement>(null)
  useHistoryScroll('collections', 'scroll', scrollRef, d.ready)
  return (
    <CollectionItemOpenContext.Provider value={onOpenLoot ?? null}>
    <Box ref={scrollRef} data-testid="collections-view" sx={{ height: '100%', overflow: 'auto', p: 2, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2, alignItems: 'baseline', justifyContent: 'space-between' }}>
        <OutputKindLine kind="inventory" why="Type it in game to mark where you hold each collection item." loadedAt={d.dumpedAt} testId="collections-freshness" />
        <Typography variant="body2" data-testid="collections-figures" sx={{ color: 'text.secondary' }}>
          {`${summary.held} of ${summary.total} items held · ${summary.done} of ${summary.chapters.length} chapters done`}
        </Typography>
      </Box>
      {d.ready && d.payload.missing.length > 0 && <NoFiles missing={d.payload.missing} />}
      {chapter && (
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '240px minmax(0,1fr)' }, gap: 1.75, alignItems: 'start' }}>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5, minWidth: 0 }}>
            <ChapterList books={books} selected={chapter.chapter.id} onSelect={(id) => s.setChapterId(id)} />
            <HiddenByFiltersNote count={hiddenRail} reason={hiddenRail === 1 ? 'completed chapter' : 'completed chapters'} onShow={s.toggleCompleted} testId="collections-chapters-hidden" />
          </Box>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.25, minWidth: 0 }}>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center', justifyContent: 'space-between' }}>
              <Typography variant="h6">{chapter.chapter.title}</Typography>
              <LookControls s={s} />
            </Box>
            <SearchBox query={s.query} onQuery={s.setQuery} hits={hits} onPick={(h) => { s.setChapterId(h.chapterId); s.setFilter('all'); s.setTarget({ ...h }) }} />
            <RewardBox c={chapter} />
            <PagesHead s={s} shown={pages.length} hidden={hidden} />
            {s.look === 'case' ? (
              <Box sx={gridSx}>{pages.map((pv) => <PageCase key={pv.page.id} pv={pv} prefs={s.prefs} onFold={s.fold} />)}</Box>
            ) : (
              <Box sx={gridSx}>{pages.map((pv) => <PageList key={pv.page.id} pv={pv} />)}</Box>
            )}
          </Box>
        </Box>
      )}
    </Box>
    </CollectionItemOpenContext.Provider>
  )
}
