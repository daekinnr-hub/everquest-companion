// quests/QuestBrowse.tsx — the browse screen: search, filters, chips, the count, the rows, and the
// "Plan (N)" door when the plan holds quests. The list itself is `browseQuests` (shared), so this
// file only draws it.

import type { CharacterSnap } from '@shared/types'
import { questOverlayHere } from '@shared/quests/questOverlayZones'
import { questsHere, questZoneIndex } from '@shared/quests/questHere'
import { kept, type Kept } from '../../lib/kept'
import { useModule } from '../../lib/useModule'
import { type JSX, useCallback, useDeferredValue, useMemo } from 'react'
import { Box, Button, Link, Stack, Typography } from '@mui/material'
import { AreaTitle } from '../../components/AreaTitle'
import type { ClassAbbr } from '@shared/classCombo'
import { questsOfReleases } from '@shared/questEra'
import { useEraShowAll, useEraView } from '../../lib/useEraFilter'
import { EMPTY_QUEST_FILTERS, browseQuests, questFacets, questFiltersActive, type QuestFilters } from '@shared/quests/questBrowse'
import { questReleasesHidden } from '@shared/quests/questBrowseHidden'
import { SearchField } from '../../lib/SearchField'
import { useMetVersion } from '../../lib/useMetInLog'
import { QuestBrowseList } from './QuestBrowseList'
import { QUEST_SORT_KEYS, questSortNatural, sortQuestRows, type QuestSortKey } from '@shared/quests/questBrowseSort'
import { TABLE_SORT_KEYS } from '@shared/tableSort'
import { useColumnSort, type ColumnSortSpec } from '../../lib/useTableSort'
import { QuestFilterRow, QuestFlagChips } from './QuestFilterControls'
import { setQuestPanelOpen } from './questViewPrefs'
import type { QuestTabData } from './questData'
import { EQLWIKI_HOME } from '@shared/wiki'
import { QuestEpicsBanner } from './QuestEpicsBanner'
import { QuestHiddenLine } from './QuestHiddenLine'

/** The line the Epic chip shows while the epics' era is not in (Malkil, relayed by the owner, 2026-12-01). */
export const EPICS_ARRIVE = 'Epic quests arrive with Rulers of Kunark as information becomes available.'

export const PAGE_ROWS = 40

/** The list starts in `browseQuests`' order (pins, search rank, name); a third click returns to it. */
const QUEST_SORT: ColumnSortSpec<QuestSortKey> = { keys: QUEST_SORT_KEYS, initial: null, natural: questSortNatural }

export interface QuestBrowseProps {
  data: QuestTabData
  filters: QuestFilters
  onFilters: (f: QuestFilters) => void
  limit: number
  onLimit: (n: number) => void
  /** the favorite (pinned) quest pages */
  pins: readonly string[]
  /** the plan's quest pages (the row's plan button) */
  plan: readonly string[]
  /** progress has not arrived: the plan buttons wait */
  planBusy: boolean
  onTogglePlan: (page: string, planned: boolean) => void
  planCount: number
  myClasses: readonly ClassAbbr[]
  onOpenQuest: (page: string) => void
  onTogglePin: (page: string) => void
  onOpenPlan: () => void
}

/** With an empty plan the Plan door is the epic keep list's (its one place to configure, the Plan
 *  page's foot; owner, 2026-12-04): it opens that page with the list's fold open. None while the
 *  progress is still unknown, so the door does not change its mind. */
function Header({ planCount, planBusy, onOpenPlan }: { planCount: number; planBusy: boolean; onOpenPlan: () => void }): JSX.Element {
  return (
    <Stack direction="row" spacing={2} useFlexGap sx={{ flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', mb: 1.25 }}>
      <AreaTitle title="Quests" caption="Look up any quest on the wiki: where to start, what to say, what to fetch." />
      {planCount > 0 && (
        <Button variant="outlined" onClick={onOpenPlan} data-testid="quests-open-plan" sx={{ borderRadius: 4 }}>
          Plan ({planCount}) →
        </Button>
      )}
      {planCount === 0 && !planBusy && (
        <Button
          color="inherit"
          size="small"
          onClick={() => {
            setQuestPanelOpen('planEpics', true)
            onOpenPlan()
          }}
          data-testid="quests-open-epics"
          title="The epic items the app warns you to keep: turn it off or untick what you don't need"
          sx={{ borderRadius: 4, color: 'text.secondary' }}
        >
          Epic keep list →
        </Button>
      )}
    </Stack>
  )
}

function EmptyLine({ total, here, noFavorites }: { total: number; here: string | undefined; /** Favorites only is on and nothing is starred */ noFavorites: boolean }): JSX.Element {
  const words =
    total === 0
      ? 'This build carries no quest data.'
      : noFavorites
        ? 'No favorite quests yet. Star a quest to make it a favorite.'
        : here !== undefined
          ? `No quest in the list has anything in ${here}.`
          : 'No quest matches. Clear a filter or try another word.'
  return (
    <Typography variant="body2" data-testid="quests-no-match" sx={{ color: 'text.secondary', py: 3, textAlign: 'center' }}>
      {words}
    </Typography>
  )
}

/** The player's zone as the zone tables name it (the overlay publisher's own source and identity):
 *  undefined until the log has said where the player is. It follows zoning. */
function usePlayerZone(): string | undefined {
  return questOverlayHere(useModule<CharacterSnap>('character')?.zone)
}

/** "Also show what is not out yet": the facets count the out-of-era quests too. */
const NEVER = (): boolean => false

const FACETS: Kept<ReturnType<typeof questFacets>> = { last: null }
const ZONE_INDEX: Kept<ReturnType<typeof questZoneIndex>> = { last: null }

export function QuestBrowse(p: QuestBrowseProps): JSX.Element {
  const { filters, onFilters, onLimit } = p
  const met = useMetVersion()
  // `met` moves with the eras in play (a release date, Preferences > Expansions): the list follows.
  // The tab's Era chip leaves out the quests of a release it unticks; its "Also show what is not out yet" is the
  // filters' `later` (an out-of-era quest is the list's own business, `browseQuests`).
  const later = filters.later === true
  const era = useEraView('quests', later)
  const showAllEras = useEraShowAll('quests')
  const all = p.data.quests
  const quests = useMemo(() => questsOfReleases(all, era), [all, era])
  const { details } = p.data
  const showWikiDeleted = filters.showWikiDeleted === true
  // Kept across visits (lib/kept.ts): the data is the session's one load, so a revisit with the same
  // eras and toggle takes the last answer instead of rebuilding both indexes (7–27 and 8–19 ms).
  const facets = kept(FACETS, [quests, details, showWikiDeleted, met, later], () => questFacets(quests, later ? NEVER : undefined, { details, showWikiDeleted }))
  const deferred = useDeferredValue(filters)
  const { pins, myClasses } = p
  const planPages = p.plan
  const planSet = useMemo(() => new Set(planPages), [planPages])
  const here = usePlayerZone()
  // the per-zone index is built once per data load; a zone change or a keystroke is a lookup
  const { items, npcs } = p.data
  const zoneIndex = kept(ZONE_INDEX, [quests, details, items, npcs], () => questZoneIndex({ quests, details, items, npcs }))
  const hereQuests = useMemo(() => (here === undefined ? undefined : questsHere(zoneIndex, here)), [zoneIndex, here])
  const { result, releases } = useMemo(() => {
    void met
    const ctx = { details, pins, myClasses, ...(hereQuests === undefined ? {} : { hereQuests }) }
    return { result: browseQuests(quests, deferred, ctx), releases: questReleasesHidden(all, quests, deferred, ctx) }
  }, [all, quests, details, deferred, pins, myClasses, met, hereQuests])
  const sort = useColumnSort(TABLE_SORT_KEYS.quests, QUEST_SORT)
  // the whole filtered list is sorted, then paged by the list's limit
  const rows = useMemo(() => sortQuestRows(result.rows, sort.sort, planSet), [result.rows, sort.sort, planSet])
  const set = useCallback(
    (patch: Partial<QuestFilters>) => {
      onFilters({ ...filters, ...patch })
      onLimit(PAGE_ROWS)
    },
    [filters, onFilters, onLimit]
  )
  // "Show not in game" is a remembered view choice, not a narrowing filter: Clear leaves it alone
  const clear = useCallback(() => set({ ...EMPTY_QUEST_FILTERS, query: filters.query, showWikiDeleted: filters.showWikiDeleted === true }), [set, filters.query, filters.showWikiDeleted])
  return (
    <Box data-testid="quests-browse">
      <Header planCount={p.planCount} planBusy={p.planBusy} onOpenPlan={p.onOpenPlan} />
      <QuestEpicsBanner epicsShown={filters.epic} onShowEpics={() => set({ epic: true })} />
      <SearchField
        query={filters.query}
        onChange={(query) => set({ query })}
        placeholder="Quest, NPC, zone or item…"
        testid="quests-search"
        clearTestid="quests-search-clear"
        ariaLabel="Search quests"
        clearLabel="Clear the search"
        sx={{ width: '100%', '& input': { fontSize: 16 } }}
      />
      <QuestFilterRow f={filters} facets={facets} set={set} />
      <QuestFlagChips f={filters} set={set} myClasses={p.myClasses} active={questFiltersActive(filters)} onClear={clear} notInGame={result.notInGame ?? 0} here={here} />
      {filters.epic && result.locked > 0 && (
        <Box data-testid="quests-epics-note" sx={{ bgcolor: 'background.paper', border: 1, borderColor: 'divider', borderLeft: 3, borderLeftColor: 'primary.main', borderRadius: 1.5, px: 1.5, py: 1, mt: 1, fontSize: 13 }}>
          {EPICS_ARRIVE}
        </Box>
      )}
      <Typography variant="caption" component="div" data-testid="quests-count" sx={{ color: 'text.secondary', my: 0.75 }}>
        {result.rows.length} of {result.scope} quests
      </Typography>
      <QuestHiddenLine result={result} releases={releases} onShowLater={() => set({ later: true })} onShowReleases={showAllEras} onShowEpics={() => set({ epic: true })} />
      {result.rows.length === 0 ? (
        <EmptyLine total={p.data.quests.length} here={filters.hereOnly ? here : undefined} noFavorites={filters.favorites && pins.length === 0} />
      ) : (
        <QuestBrowseList rows={rows} sort={sort} limit={p.limit} onShowMore={() => onLimit(p.limit + 60)} onOpen={p.onOpenQuest} onTogglePin={p.onTogglePin} plan={planSet} planBusy={p.planBusy} onTogglePlan={p.onTogglePlan} />
      )}
      <Typography variant="caption" component="div" sx={{ color: 'text.secondary', mt: 2.5, pt: 1.25, borderTop: 1, borderColor: 'divider' }}>
        {/* the site linked, opened the way every wiki link is (owner, 2026-12-05: "link the eqlwiki.com on this comment at the bottom") */}
        Quests from{' '}
        <Link href={EQLWIKI_HOME} target="_blank" rel="noreferrer" color="secondary" data-testid="quests-foot-wiki">
          eqlwiki.com
        </Link>{' '}
        quest pages ({p.data.quests.length} in the app), refreshed by the wiki data update.
      </Typography>
    </Box>
  )
}
