// factions/FactionControls.tsx — the tab's filters: one always-visible row (search, class, Hide maxed, Hide
// untouched, Unlocks a race, the shown-of-total count) and the rest under "More filters" (owner, 2026-12-07, the
// remake). Split out of FactionsView.tsx at the measured file ceiling (split, never ratchet).

import { type JSX } from 'react'
import {
  Box,
  Button,
  Collapse,
  Link,
  MenuItem,
  Stack,
  TableCell,
  TableHead,
  TableRow,
  TableSortLabel,
  TextField,
  Typography
} from '@mui/material'
import { CLASS_ABBRS, type ClassAbbr } from '@shared/classCombo'
import { classDisplayName } from '@shared/spellLevels'
import { EQUIP_SLOTS } from '@shared/planner/types'
import ChipMultiSelect from '../../components/ChipMultiSelect'
import { FilterChip } from '../../components/FilterChip'
import type { RowSort, SortKey } from './factionDerive'
import type { SlotFilter } from './factionFilters'
import { useUnlockLink } from '../../lib/unlockLink'
import { ClearFilters } from '../../lib/ClearFilters'
import { useRawPref } from '../combat/useCombatPrefs'

/** The table's header: every column sorts (Faction, Ignore, Regard, Standing, On the ladder). */
export function FactionTableHead({
  sort,
  onSort
}: {
  sort: RowSort
  onSort: (key: SortKey) => void
}): JSX.Element {
  const cell = (key: SortKey, label: string, align?: 'right'): JSX.Element => (
    <TableCell align={align} sortDirection={sort.key === key ? sort.dir : false} sx={{ whiteSpace: 'nowrap' }}>
      <TableSortLabel
        active={sort.key === key}
        direction={sort.key === key ? sort.dir : 'asc'}
        onClick={() => {
          onSort(key)
        }}
        data-testid={`factions-sort-${key}`}
      >
        {label}
      </TableSortLabel>
    </TableCell>
  )
  return (
    <TableHead>
      <TableRow>
        {cell('name', 'Faction')}
        {cell('ignore', 'Ignore')}
        {cell('regard', 'Regard')}
        {cell('standing', 'Standing', 'right')}
        {cell('ladder', 'On the ladder')}
      </TableRow>
    </TableHead>
  )
}

/** The WORK filters' props. The class picker sits on the bar's first row (`FilterBar`); the rest are "More filters". */
export interface WorkFilterProps {
  classes: ClassAbbr[]
  onClasses: (v: ClassAbbr[]) => void
  slot: SlotFilter
  onSlot: (v: SlotFilter) => void
  coinOnly: boolean
  onCoinOnly: (on: boolean) => void
  repeatableOnly: boolean
  onRepeatableOnly: (on: boolean) => void
  favoritesOnly: boolean
  onFavoritesOnly: (on: boolean) => void
  cleanOnly: boolean
  onCleanOnly: (on: boolean) => void
  /** how many factions carry the don't-care mark — the clean chip's label says it */
  dontCareCount: number
}

/** How many of the work filters under "More filters" are on: the toggle says so, so a hidden filter is never silent. */
export function moreWorkActive(w: WorkFilterProps): number {
  return [w.slot !== 'ANY', w.coinOnly, w.repeatableOnly, w.favoritesOnly, w.cleanOnly].filter(Boolean).length
}

/** The WORK filters under "More filters": which slot the gear rewards must fill, gold, repeatable, favorites, clean.
 *  `ANY` on the slot deliberately keeps quests with no gear rewards at all (factionFilters.ts). */
function WorkFilterControls({
  slot,
  onSlot,
  coinOnly,
  onCoinOnly,
  repeatableOnly,
  onRepeatableOnly,
  favoritesOnly,
  onFavoritesOnly,
  cleanOnly,
  onCleanOnly,
  dontCareCount
}: WorkFilterProps): JSX.Element {
  return (
    <>
      <TextField
        select
        size="small"
        label="Reward slot"
        value={slot}
        onChange={(e) => {
          onSlot(e.target.value as SlotFilter)
        }}
        slotProps={{ htmlInput: { 'data-testid': 'factions-slot-filter' } }}
        sx={{ width: 160 }}
      >
        <MenuItem value="ANY">Any reward</MenuItem>
        {EQUIP_SLOTS.map((s) => (
          <MenuItem key={s} value={s}>
            {s}
          </MenuItem>
        ))}
      </TextField>
      {/* The pure DONATION quests — a stated coin turn-in and nothing to farm first: the
          walk-up-with-2-gold faction work the guard quests are famous for. */}
      <FilterChip
        label="Gold only"
        on={coinOnly}
        onChange={onCoinOnly}
        testId="factions-coin-only"
      />
      <FilterChip
        label="Repeatable only"
        on={repeatableOnly}
        onChange={onRepeatableOnly}
        testId="factions-repeatable-only"
      />
      {/* The player's own marks (owner, 2026-12-04): the quests starred on their lines here or in the
          Quests tab, one stored list (shared/quests/questFavorites.ts). */}
      <FilterChip
        label="Favorites only"
        on={favoritesOnly}
        onChange={onFavoritesOnly}
        title="Only the quests you starred as favorites, here or in the Quests tab"
        testId="factions-favorites-only"
      />
      {/* THE EASY-RAISE HUNT (owner ask, 2026-10-12): only quests whose every stated loss lands
          on a faction marked don't-care. Marks are made by clicking a faction on any quest's
          receipt, or on an expanded faction's own line. */}
      <FilterChip
        label={`No loss I care about (${String(dontCareCount)} don't care)`}
        on={cleanOnly}
        onChange={onCleanOnly}
        title="Only quests and kills whose losses all cost you nothing: factions you marked don't care, factions not in your faction export, and factions already at -2000. Click a faction on a quest's receipt to mark it."
        testId="factions-clean-only"
      />
    </>
  )
}

/** Where classes and deities open instead, said once under the race hunt so nobody looks for a
 *  class toggle here: no faction line exists for either (shared/unlocks/unlockRules.generated.ts).
 *  The word is a link to the Unlocks tab while the app publishes one. */
function OtherUnlocksNote(): JSX.Element {
  const open = useUnlockLink()
  return (
    <Typography variant="caption" sx={{ color: 'text.secondary' }} data-testid="factions-other-unlocks">
      No faction opens a class or a deity; see{' '}
      {open === null ? (
        'Unlocks'
      ) : (
        <Link
          component="button"
          variant="caption"
          underline="hover"
          onClick={() => {
            open()
          }}
        >
          Unlocks
        </Link>
      )}
      .
    </Typography>
  )
}

/** The race-gate controls: the hunt chip (the gates are the rulebook's, so it works before any
 *  achievements dump) and — only while it is on — its two refinements: the still-needed chip
 *  that drops settled gates (which needs the dump, and says so), and the race picker that keeps
 *  only the picked races' gates. Split out of `FilterBar` at the 100-line function ceiling. */
function RaceGateSwitches({
  toggles,
  unlockers,
  unlocksKnown,
  raceOptions
}: {
  toggles: {
    unlocksOnly: boolean
    onUnlocksOnly: (on: boolean) => void
    unlocksPending: boolean
    onUnlocksPending: (on: boolean) => void
    races: string[]
    onRaces: (v: string[]) => void
  }
  unlockers: number
  unlocksKnown: boolean
  raceOptions: readonly string[]
}): JSX.Element {
  return (
    <>
      <FilterChip
        label="Unlocks a race"
        count={unlockers}
        on={toggles.unlocksOnly}
        onChange={toggles.onUnlocksOnly}
        testId="factions-unlocks-only"
      />
      {/* The refinement, offered only while the gate hunt is on: drop the gates this character
          has already settled (the ✓ ones stay visible by default for the friend case). Which
          gates are settled is the achievements dump's knowledge and nothing else's. */}
      {toggles.unlocksOnly && (
        <FilterChip
          label="Still needed"
          on={toggles.unlocksPending}
          onChange={toggles.onUnlocksPending}
          disabled={!unlocksKnown}
          title={unlocksKnown ? undefined : 'Needs your achievements: type /outputfile achievements in game.'}
          testId="factions-unlocks-pending"
        />
      )}
      {toggles.unlocksOnly && <OtherUnlocksNote />}
      {/* WHICH race: the dump's own race list as a closed pick, empty meaning every race. A
          player working toward one unlock wants that race's factions and nothing else on the
          table; a friend helping wants the same list for the friend's race. */}
      {toggles.unlocksOnly && (
        <ChipMultiSelect
          options={raceOptions}
          value={toggles.races}
          onChange={toggles.onRaces}
          label="Race"
          placeholder="Any race"
          minWidth={200}
          testId="factions-race-filter"
        />
      )}
    </>
  )
}

/** The windows the moved-recently filter offers, in minutes. */
const RECENT_WINDOWS: readonly { min: number; label: string }[] = [
  { min: 15, label: '15 min' },
  { min: 30, label: '30 min' },
  { min: 60, label: '1 hour' },
  { min: 180, label: '3 hours' }
]

/** The "what am I working on" filter (owner ask, 2026-10-13): only the factions the log moved
 *  inside the window, and the window's picker beside it while it is on. */
function RecentSwitch({
  toggles,
  count
}: {
  toggles: {
    recentOnly: boolean
    onRecentOnly: (on: boolean) => void
    recentMinutes: number
    onRecentMinutes: (min: number) => void
  }
  count: number
}): JSX.Element {
  return (
    <>
      <FilterChip
        label="Moved recently"
        count={count}
        on={toggles.recentOnly}
        onChange={toggles.onRecentOnly}
        title="Only factions that moved in this time. Each shows how many times and by how much."
        testId="factions-recent-only"
      />
      {toggles.recentOnly && (
        <TextField
          select
          size="small"
          label="Within"
          value={toggles.recentMinutes}
          onChange={(e) => {
            toggles.onRecentMinutes(Number(e.target.value))
          }}
          slotProps={{ htmlInput: { 'data-testid': 'factions-recent-window' } }}
          sx={{ width: 120 }}
        >
          {RECENT_WINDOWS.map((w) => (
            <MenuItem key={w.min} value={w.min}>
              {w.label}
            </MenuItem>
          ))}
        </TextField>
      )}
    </>
  )
}

/** Where "More filters" being open is remembered (a promise to every install: never rename). */
export const MORE_FILTERS_KEY = 'eq.factions.moreFilters'

/** The bar's own props: the search and the row toggles (the controller's `bar` bundle). */
export interface FilterBarProps {
  query: string
  onQuery: (q: string) => void
  toggles: {
    hideUntouched: boolean
    onHideUntouched: (on: boolean) => void
    hideMaxed: boolean
    onHideMaxed: (on: boolean) => void
    unlocksOnly: boolean
    onUnlocksOnly: (on: boolean) => void
    unlocksPending: boolean
    onUnlocksPending: (on: boolean) => void
    races: string[]
    onRaces: (v: string[]) => void
    rewardsOnly: boolean
    onRewardsOnly: (on: boolean) => void
    recentOnly: boolean
    onRecentOnly: (on: boolean) => void
    recentMinutes: number
    onRecentMinutes: (min: number) => void
  }
  counts: { untouched: number; maxed: number; unlockers: number; recent: number; shown: number; total: number }
  /** the achievements dump's races, verbatim — the race picker's closed list (empty without one) */
  raceOptions: readonly string[]
  /** false until an achievements dump has been loaded — the race filter's whole data source */
  unlocksKnown: boolean
  /** how many rows are expanded — the collapse-all affordance shows only while any are */
  expandedCount: number
  onCollapseAll: () => void
}

/** The "More filters" toggle: remembered open or shut, and it counts the filters it hides that are on. */
function MoreToggle({ open, onOpen, active }: { open: boolean; onOpen: (on: boolean) => void; active: number }): JSX.Element {
  return (
    <Button
      size="small"
      variant="outlined"
      aria-expanded={open}
      onClick={() => onOpen(!open)}
      data-testid="factions-more-filters"
      sx={{ textTransform: 'none', py: 0, minWidth: 0, color: active > 0 ? 'primary.main' : 'text.secondary', borderColor: 'divider' }}
    >
      {open ? 'Fewer filters ▴' : `More filters${active > 0 ? ` (${String(active)} on)` : ''} ▾`}
    </Button>
  )
}

/** The rest of the bar's first row: the right-hand end, collapse all and the shown-of-total count. */
function BarEnd({ counts, expandedCount, onCollapseAll }: Pick<FilterBarProps, 'counts' | 'expandedCount' | 'onCollapseAll'>): JSX.Element {
  return (
    <>
      <ClearFilters view="factions" />
      <Box sx={{ flexGrow: 1 }} />
      {expandedCount > 0 && (
        <Button
          size="small"
          variant="text"
          onClick={onCollapseAll}
          data-testid="factions-collapse-all"
          sx={{ minWidth: 0, px: 0.75, py: 0, textTransform: 'none', color: 'text.secondary' }}
        >
          Collapse all ({expandedCount})
        </Button>
      )}
      <Typography variant="caption" sx={{ color: 'text.secondary' }} data-testid="factions-count">
        {counts.shown} of {counts.total}
      </Typography>
    </>
  )
}

/**
 * The filters (owner, 2026-12-07, the remake): search, class, Hide maxed, Hide untouched and Unlocks a race always
 * on the first row; the rest under "More filters", remembered open or shut (`MORE_FILTERS_KEY`).
 */
export function FilterBar({ work, ...bar }: FilterBarProps & { work: WorkFilterProps }): JSX.Element {
  const { query, onQuery, toggles, counts } = bar
  const [rawMore, setRawMore] = useRawPref(MORE_FILTERS_KEY)
  const more = rawMore === 'on'
  const hiddenOn = moreWorkActive(work) + Number(toggles.rewardsOnly) + Number(toggles.recentOnly)
  return (
    <Box sx={{ mb: 1 }}>
      <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
        <TextField
          size="small"
          placeholder="Search factions, quests, items…"
          value={query}
          onChange={(e) => {
            onQuery(e.target.value)
          }}
          slotProps={{ htmlInput: { 'data-testid': 'factions-search' } }}
          sx={{ width: 260 }}
        />
        <ChipMultiSelect
          options={CLASS_ABBRS}
          value={work.classes}
          onChange={work.onClasses}
          label="Class"
          placeholder="Any class"
          optionLabel={classDisplayName}
          minWidth={200}
          testId="factions-class-filter"
        />
        <FilterChip label="Hide maxed" count={counts.maxed} on={toggles.hideMaxed} onChange={toggles.onHideMaxed} testId="factions-hide-maxed" />
        <FilterChip label="Hide untouched" count={counts.untouched} on={toggles.hideUntouched} onChange={toggles.onHideUntouched} testId="factions-hide-untouched" />
        {/* Only the factions still GATING a race unlock — each row's chip says which race. */}
        <RaceGateSwitches toggles={toggles} unlockers={counts.unlockers} unlocksKnown={bar.unlocksKnown} raceOptions={bar.raceOptions} />
        <MoreToggle open={more} onOpen={(on) => setRawMore(on ? 'on' : null)} active={hiddenOn} />
        <BarEnd counts={counts} expandedCount={bar.expandedCount} onCollapseAll={bar.onCollapseAll} />
      </Stack>
      <Collapse in={more} unmountOnExit>
        <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap', pt: 1 }} data-testid="factions-more-row">
          <WorkFilterControls {...work} />
          {/* The search's SCOPE: rewards-only finds the quest that GRANTS an item instead of everything that consumes one. */}
          <FilterChip label="Rewards only" on={toggles.rewardsOnly} onChange={toggles.onRewardsOnly} testId="factions-rewards-only" />
          <RecentSwitch toggles={toggles} count={counts.recent} />
        </Stack>
      </Collapse>
    </Box>
  )
}
