// BossView — the raid-progression roster: search, filters, and the sectioning toggle. The cards
// and the two section kinds live in BossSections.tsx; this file owns the state above them.
//
// The "Recently considered" strip that used to live here MOVED to the Mobs tab in Task #64.
// It lodged here because this tab already answered the other mob question ("which named things
// have I killed") and a con strip needed a roof; Mobs is its actual module home. This tab is
// about RAID PROGRESSION again — and its cards now route to the same mob page everything else
// does, instead of opening a modal only this tab knew how to open.

import { type JSX, type ReactNode, useCallback, useDeferredValue, useMemo, useState } from 'react'
import {
  Box,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography
} from '@mui/material'
import { getBossData } from '../../data'
import { useBossKills } from './useBossKills'
import { useRaidListKills } from './useRaidListKills'
import type { BossKill, TargetStatus } from './bossStatus'
import { CategorySection, LoadoutSections, type SectionProps } from './BossSections'
import { listNameFit, listRowFixedPx } from './BossListRow'
import { useColumnFit } from '../../lib/useColumnFit'
import type { FitMetrics } from '../../lib/columnFit'
import { BossBoard } from './BossBoard'
import type { PanelProps } from './BossDetailPanel'
import { BOSS_DENSITIES, BOSS_DENSITY_KEY, BOSS_LAYOUT_KEY, LIST_COLUMN, SHOW_MINIS_LABEL, minisSearchNote, parseBossDensity, parseBossLayout, rosterOfMinis, zoneSections, type BossDensity, type BossLayout } from './raidBoard'
import { useShowMinis } from './useShowMinis'
import { BoardHiddenNotes } from './BoardHiddenNotes'
import { untilReset, hasCreditedAmbiguousKill, type LockoutWindow, type TierLock } from './lockout'
import { useLockoutWeek } from './useLockoutWeek'
import { useWeekClears, type WeekClearsApi } from './useWeekClears'
import { bossClearKey } from './weekClears'
import { defeatedThisWeek, everDefeated, filterRoster } from './rosterFilter'
import { useHiddenRoster } from './useHiddenTargets'
import { byEra, erasInPlay, targetEra } from './raidEras'
import { expansionInPlay } from '@shared/eraScope'
import { useMetVersion } from '../../lib/useMetInLog'
import { EraPanel, useEraOpen } from './EraPanel'
import type { RaidEra } from '@shared/types'
import type { MobTarget } from '../mobs/mobTarget'
import type { ZoneShort } from '@shared/maps'
import Confetti from '../../lib/Confetti'
import { useFilterState, useHistoryState } from '../../lib/useViewHistory'
import { ClearFilters } from '../../lib/ClearFilters'
import { useEraView } from '../../lib/useEraFilter'
import { EraFilterChip } from '../../components/EraFilterChip'
import { FilterChip, FilterChips } from '../../components/FilterChip'
import { ViewToggle } from '../../components/ViewToggle'

/**
 * The two readings of the same roster (JOS-74). OVERALL is the default: it is the view this tab
 * has always been, everything you have ever killed. THIS WEEK is the loot-lockout view: of those
 * kills, the ones inside the current lockout window (lockout.ts).
 *
 * IT IS PERSISTED NOW (JOS-152), and JOS-74 said the opposite in this very comment: "deliberately
 * NOT persisted - the roster's job is progression, so a new session opens on progression." That
 * was a guess about who the tab is for, and a reporter (01KZM0T1YNREY466752BQZVFBR) corrected it:
 * a raid coordinator opens this tab to run a week, so the week view IS their progression and the
 * app threw it away on every trip to another tab. Owner disposition 2026-08-09: remember the
 * selected tab. The mechanism is JOS-90's, for JOS-90's reason - `App`'s `ViewContent` mounts
 * exactly one feature view at a time, so plain `useState` here does not survive leaving the tab,
 * let alone a restart, and a stored key is one promise for both.
 */
type Mode = 'overall' | 'week'

const MODE_KEY = 'eq.bosses.mode'

/**
 * The stored mode. An absent key is the DEFAULT (overall), never a claim the user chose it, and
 * anything that is not one of the two words reads as the default too - a hand-edited or
 * future-written value degrades to the view this tab has always opened on rather than to a blank
 * screen. Same shape as `useStoredSort` on the Sky tab.
 */
function loadMode(): Mode {
  const v = localStorage.getItem(MODE_KEY)
  return v === 'week' || v === 'overall' ? v : 'overall'
}

const bosses = getBossData()

/**
 * The tally before the kill records answer. This tab is the first reader of `kills` (the
 * always-mounted detector reads `met`), so there is a moment with no statuses at all, and counting
 * them would claim `0 / 0 defeated`. `useModule`'s null also covers an engine with nothing to say
 * on this launch, so the words are "waiting", which stays true there, and not "loading".
 */
const NO_ROSTER_YET = 'Waiting for kill data…'

/**
 * The toolbar's tally line — the denominator every filter is measured against (see the roster
 * note in BossView), folded outside the component because the view is at the measured
 * per-function ceiling and this is a pure sentence over inputs the view already owns.
 */
function tallyLine(
  mode: Mode,
  roster: TargetStatus[],
  lockOf: (s: TargetStatus) => TierLock[],
  week: LockoutWindow
): string {
  const n = tallyCount(mode, roster, lockOf)
  // Cleared is not closed (owner, 2026-12-12): a raid runs again once a day, for less loot until the weekly reset.
  if (mode === 'week') return `${n} / ${roster.length} cleared this week · full loot back in ${untilReset(week)}, less loot until then · green rung = cleared`
  return `${n} / ${roster.length} defeated · badge = highest instance tier`
}

/** The tally's numerator in the mode's reading: locked this week, or ever defeated. Each era panel counts its own. */
function tallyCount(mode: Mode, roster: TargetStatus[], lockOf: (s: TargetStatus) => TierLock[]): number {
  return mode === 'week' ? roster.filter((s) => lockOf(s).length > 0).length : roster.filter((s) => s.killed).length
}

/**
 * One era panel's cards: the progression sections in the era's order, or the loadout sections. The same
 * filtered roster either way, cut to this era (`list`); a panel the filters emptied says so.
 */
function EraRoster({
  era,
  list,
  byLoadout,
  keep,
  section,
  listWidth
}: {
  era: RaidEra
  list: TargetStatus[]
  byLoadout: boolean
  keep: ((s: TargetStatus) => boolean) | undefined
  section: Omit<SectionProps, 'list'>
  /** List layout: the narrowest a column of rows may be (`useListWidth`) */
  listWidth: number
}): JSX.Element {
  if (list.length === 0) {
    return (
      <Typography variant="body2" sx={{ color: 'text.secondary', px: 0.5, pb: 1 }}>
        No targets match.
      </Typography>
    )
  }
  // THE CHIP REACHES THE CARDS, NOT ONLY THE TARGETS (JOS-237). Sectioning by loadout splits a
  // target into one card per tier run, so filtering the roster alone would leave a card describing
  // kills that took no lockout this week sitting under "Defeated this week" — grey, chipped `open`,
  // and drawn only because ANOTHER of the target's runs was cleared. The same predicate, applied at
  // the same grain the cards are.
  return (
    <EraFlow layout={section.layout} density={section.density} listWidth={listWidth}>
      {byLoadout ? (
        <LoadoutSections {...section} list={list} keep={keep} />
      ) : (
        zoneSections(era, list).map(({ category, rows }) => <CategorySection key={category} {...section} category={category} list={rows} />)
      )}
    </EraFlow>
  )
}

/**
 * How an era's sections share the width. LIST: zones flow into as many columns as fit beside the detail
 * panel, a zone never split across two. TILE: zone boxes pack side by side, so one-boss zones share a row.
 */
function EraFlow({ layout, density, listWidth, children }: { layout: BossLayout; density: BossDensity; listWidth: number; children: ReactNode }): JSX.Element {
  const roomy = density === 'comfortable' || density === 'large'
  if (layout === 'list') {
    // LIST_COLUMN (raidBoard.ts; BRANCH_NOTES has the column counts these widths give), widened to the longest
    // name (`useListWidth`); a roster narrower than one column scrolls sideways (BossBoard), never cuts a name.
    return <Box sx={{ columnWidth: listWidth, columnGap: roomy ? '22px' : '18px', minWidth: listWidth }}>{children}</Box>
  }
  return <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: roomy ? '14px 22px' : '10px 18px', alignItems: 'flex-start', minWidth: 0 }}>{children}</Box>
}

/** Text only: the row's parts are in `listRowFixedPx`. */
const NAME_METRICS: FitMetrics = { size: 14, headSize: 14, headWeight: 400, pad: 0, headPad: 0 }

/** List layout's column width: LIST_COLUMN, or the longest name and a row's fixed parts when that is wider (one-line sizes). */
function useListWidth(statuses: readonly TargetStatus[], density: BossDensity): number {
  const cols = useMemo(() => [listNameFit(density)], [density])
  const fit = useColumnFit(cols, statuses, NAME_METRICS)
  const tall = density === 'comfortable' || density === 'large'
  return tall ? LIST_COLUMN[density] : Math.max(LIST_COLUMN[density], (fit.widths.name ?? 0) + listRowFixedPx(density))
}

/** The two remembered drawing choices: TILE | LIST (owner-approved redesign, 2026-12-11; Tile first since 2026-12-15), then the density. */
interface ViewChoice {
  layout: BossLayout
  onLayoutChange: (l: BossLayout | null) => void
  /** the size every boss is drawn at, the same four in both layouts */
  density: BossDensity
  onDensityChange: (d: BossDensity | null) => void
}

/** How the cards are sectioned: by the zones of each era, or by the class loadout the kills were made with. */
const SECTION_OPTIONS = [
  { value: 'zone', label: 'By zone', testId: 'boss-by-zone' },
  { value: 'loadout', label: 'By class loadout', testId: 'boss-by-loadout' }
] as const

const DENSITY_LABEL: Record<BossDensity, string> = { compact: 'Compact', medium: 'Medium', comfortable: 'Comfortable', large: 'Large' }

function ViewToggles({ view }: { view: ViewChoice }): JSX.Element {
  return (
    <>
      <ToggleButtonGroup
        data-testid="boss-layout"
        size="small"
        exclusive
        value={view.layout}
        onChange={(_e, v: BossLayout | null) => view.onLayoutChange(v)}
        title="How the roster is drawn (remembered)"
      >
        {/* Tile first, the default (owner, 2026-12-15: "flip the order so tile is before list") */}
        <ToggleButton data-testid="boss-layout-tile" value="tile">
          Tile
        </ToggleButton>
        <ToggleButton data-testid="boss-layout-list" value="list">
          List
        </ToggleButton>
      </ToggleButtonGroup>
      <ToggleButtonGroup data-testid="boss-density" size="small" exclusive value={view.density} onChange={(_e, v: BossDensity | null) => view.onDensityChange(v)}>
        {BOSS_DENSITIES.map((d) => (
          <ToggleButton key={d} data-testid={`boss-density-${d}`} value={d}>
            {DENSITY_LABEL[d]}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
    </>
  )
}

// Mode / search / defeated-only / grouping / layout / density, plus the running tally on the right.
function BossToolbar({
  mode,
  onModeChange,
  query,
  onQueryChange,
  filters,
  view,
  tally
}: {
  mode: Mode
  onModeChange: (m: Mode | null) => void
  query: string
  onQueryChange: (q: string) => void
  /** The filters, bundled so the toolbar keeps a readable parameter list. */
  filters: {
    defeatedOnly: boolean
    onDefeatedOnlyChange: (v: boolean) => void
    byLoadout: boolean
    onByLoadoutChange: (v: boolean) => void
    /** "Show mini bosses" (owner, 2026-12-15): off leaves the minis out; `minisNote` says when a search shows some anyway. */
    showMinis: boolean
    onShowMinisChange: (v: boolean) => void
    minisNote: string | null
    /** "N hidden: mini bosses · Show" and "N hidden: unticked releases · Show" (BoardHiddenNotes). */
    notes: ReactNode
    /** How many targets are hidden (issue #32). Zero ⇒ the chip is not drawn at all. */
    hiddenCount: number
    showHidden: boolean
    onShowHiddenChange: (v: boolean) => void
  }
  view: ViewChoice
  tally: string
}): JSX.Element {
  return (
    <Stack direction="row" spacing={2} sx={{ alignItems: 'center', flexWrap: 'wrap' }} useFlexGap>
      <ToggleButtonGroup
        data-testid="boss-mode"
        size="small"
        exclusive
        value={mode}
        onChange={(_e, v: Mode | null) => onModeChange(v)}
      >
        <ToggleButton data-testid="boss-mode-overall" value="overall">
          Overall
        </ToggleButton>
        <ToggleButton data-testid="boss-mode-week" value="week">
          This week
        </ToggleButton>
      </ToggleButtonGroup>
      <TextField
        size="small"
        label="Search target"
        value={query}
        onChange={(e) => onQueryChange(e.target.value)}
        sx={{ minWidth: 200 }}
      />
      <ClearFilters view="bosses" />
      <ViewToggle
        label="Sections"
        value={filters.byLoadout ? 'loadout' : 'zone'}
        options={SECTION_OPTIONS}
        onChange={(v) => filters.onByLoadoutChange(v === 'loadout')}
      />
      <FilterChips>
        <EraFilterChip tab="bosses" later={false} />
        {/* THE LABEL FOLLOWS THE MODE (JOS-237). The chip filters on what "defeated" means in the view you are
            standing in (rosterFilter.ts), so on the week view it must SAY so: "Defeated only" beside a roster of
            this week's clears reads as the all-time filter it used to be. */}
        <FilterChip label={mode === 'week' ? 'Defeated this week' : 'Defeated only'} on={filters.defeatedOnly} onChange={filters.onDefeatedOnlyChange} testId="boss-defeated-only" />
        <FilterChip
          label={SHOW_MINIS_LABEL}
          on={filters.showMinis}
          onChange={filters.onShowMinisChange}
          title={`${SHOW_MINIS_LABEL}: off (the default) shows the raid bosses alone, and every count follows; a search still finds a mini boss.`}
          testId="boss-show-minis"
        />
        {/* The hide flag's peek (issue #32): drawn only while something IS hidden, with the count, because the
            number is the whole reason to flip it. While on, hidden cards render dimmed with their restore control;
            the set itself moves only on the card's own button. */}
        {filters.hiddenCount > 0 && <FilterChip label="Hidden" count={filters.hiddenCount} on={filters.showHidden} onChange={filters.onShowHiddenChange} testId="boss-show-hidden" />}
      </FilterChips>
      {filters.minisNote !== null && (
        <Typography data-testid="boss-minis-note" variant="caption" sx={{ color: 'text.secondary', whiteSpace: 'nowrap' }}>
          {filters.minisNote}
        </Typography>
      )}
      {filters.notes}
      <ViewToggles view={view} />
      <Box sx={{ flexGrow: 1 }} />
      <Typography data-testid="boss-tally" variant="body2" sx={{ color: 'text.secondary' }}>
        {tally}
      </Typography>
    </Stack>
  )
}

/**
 * The two remembered drawing choices, each a localStorage key read once on mount: the layout
 * (`eq.bossView`, default Tile - the look the tab had) and the density (`eq.bossDensity`, default
 * Comfortable since 2026-12-15; four sizes, smallest to biggest, the same in both layouts). A null is MUI
 * re-clicking the active button: not a choice, so nothing is written.
 */
function useBoardView(): ViewChoice {
  const [layout, setLayout] = useState<BossLayout>(() => parseBossLayout(localStorage.getItem(BOSS_LAYOUT_KEY)))
  const [density, setDensity] = useState<BossDensity>(() => parseBossDensity(localStorage.getItem(BOSS_DENSITY_KEY)))
  return {
    layout,
    onLayoutChange: (l) => {
      if (!l) return
      localStorage.setItem(BOSS_LAYOUT_KEY, l)
      setLayout(l)
    },
    density,
    onDensityChange: (d) => {
      if (!d) return
      localStorage.setItem(BOSS_DENSITY_KEY, d)
      setDensity(d)
    }
  }
}

/**
 * The per-card manual base-rung bundle for the week view (section 2a). Module scope so BossView's
 * body stays inside its line budget; the component wraps it in `useMemo` for a stable identity.
 * `canMarkBase` gates on a credited open-world/unknown kill THIS week; `baseTs` / `onToggleBase`
 * are the live mark and its toggle, keyed by the roster's name identity.
 */
function weekManualClear(
  weekClears: WeekClearsApi,
  week: LockoutWindow
): {
  baseTs: (s: TargetStatus) => number | undefined
  canMarkBase: (s: TargetStatus) => boolean
  onToggleBase: (s: TargetStatus) => void
} {
  return {
    baseTs: (s) => weekClears.liveBaseTs(bossClearKey(s.target.name), week),
    canMarkBase: (s) => weekClears.canToggle && hasCreditedAmbiguousKill(s.tiers, week),
    onToggleBase: (s) => weekClears.toggle(bossClearKey(s.target.name), week)
  }
}

/** The detail panel's props as one object until one of them moves, so the memoized panel stands still. */
function usePanel(p: PanelProps): PanelProps {
  return useMemo(() => p, [p.statuses, p.roster, p.needs, p.showMinis, p.lockOf, p.manualClear, p.hiddenOf, p.onToggleHidden, p.onOpenMob, p.onOpenMapZone]) // eslint-disable-line react-hooks/exhaustive-deps
}

/**
 * @param onOpenMob  route a roster card to the app-wide mob page (the Mobs tab). This view no
 *                   longer owns a detail surface of its own — one mob, one page, everywhere.
 * @param onOpenMapZone  the Maps tab at a zone: the detail panel's voidling "Show on map".
 */
export default function BossView({ onOpenMob, onOpenMapZone }: { onOpenMob: (t: MobTarget) => void; onOpenMapZone?: (zone: ZoneShort) => void }): JSX.Element {
  const [mode, setMode] = useState<Mode>(loadMode)
  // The search and the unstored switches ride the history entry a link leaves (lib/viewHistory.ts).
  const [query, setQuery] = useFilterState('bosses', 'query', '')
  const [defeatedOnly, setDefeatedOnly] = useFilterState('bosses', 'defeatedOnly', false)
  // Sectioning: progression category (the default — it is what the roster is for) or the class
  // loadout you were running. A DISPLAY choice; nothing about the kills themselves changes.
  const [byLoadout, setByLoadout] = useHistoryState('bosses', 'byLoadout', false)
  // Mini bosses off by default (owner, 2026-12-15): out of the roster, so out of every count below too.
  const [showMinis, setShowMinis] = useShowMinis()
  const view = useBoardView()
  // Names of bosses currently flashing, and the id of the active confetti burst.
  const [flashing, setFlashing] = useState<Set<string>>(new Set())
  const [burst, setBurst] = useState<number | null>(null)

  // Any live roster-boss kill CREDITED to you (incl. a repeat at the same/lower tier,
  // Task #24): fire confetti over the view and flash the boss card for ~3s. The kills
  // module (via useBossKills) already gates out the historical baseline, so this only
  // fires for kills that happen while the app is open — and only for kills the log paid
  // you for, so a stranger's open-world kill still fills in the card without a party.
  // The bossDefeat *sound* rides
  // the same predicate from App's always-mounted detector, so the two agree on every
  // kill and the alert's cooldown stops the pair double-playing.
  // The payload carries the kill's own tier (JOS-165); this surface wants only WHICH target,
  // because the card it flashes goes on saying the highest-ever tier a card is right to say.
  const onKill = useCallback(({ status }: BossKill) => {
    setBurst((n) => (n ?? 0) + 1)
    setFlashing((prev) => new Set(prev).add(status.target.name))
    window.setTimeout(() => {
      setFlashing((prev) => {
        const next = new Set(prev)
        next.delete(status.target.name)
        return next
      })
    }, 3000)
  }, [])

  const { statuses: logStatuses } = useBossKills(bosses.targets, { onKill })
  // The game's own raid list (the achievements export) adds the kills the log never saw, at D?, on Overall only.
  const statuses = useRaidListKills(logStatuses, mode === 'overall')
  // ERA PANELS (owner, 2026-12-11, replacing the 2026-12-03 era tabs): every era on one page, newest first,
  // each folding on its own header (EraPanel.tsx). Kill detection, the toolbar and its tally read every era.
  const eraOpen = useEraOpen()
  // Hidden targets (issue #32): the persisted set, the unpersisted peek, and the visible
  // roster the tally reads. The bundle's doc (useHiddenTargets.ts) carries the rules.
  const { hidden, showHidden, setShowHidden, roster: visibleRoster } = useHiddenRoster(statuses)
  // An era step left out of Preferences > Expansions hides that era's panel and leaves the tally (owner, 2026-12-11).
  useMetVersion()
  // The toolbar's Era menu does the same for this tab alone (owner, 2026-12-12); a panel's fold stays its own.
  const eraOff = useEraView('bosses', false).off
  const eraPanels = erasInPlay(expansionInPlay).filter((e) => !eraOff.has(e))
  // `needs` keeps the minis: the summary's need lists never hide one (coordinator, 2026-12-15); `roster` is what counts.
  const needs = useMemo(() => visibleRoster.filter((s) => eraPanels.includes(targetEra(s.target))), [visibleRoster, eraPanels.join()]) // eslint-disable-line react-hooks/exhaustive-deps
  const roster = useMemo(() => rosterOfMinis(needs, showMinis), [needs, showMinis])

  // The week's clock, and it is the ONLY one on this view: the ladder, the chips, the tally and
  // — since JOS-237 — the "Defeated only" filter all read this same window. Idle on OVERALL.
  const { week, lockOf } = useLockoutWeek(mode === 'week')

  // The manual base-rung clear (section 2a): one per-card bundle for the week view. `useMemo` only
  // for a stable identity — the reads inside are cheap (per boss per render, fine at roster scale).
  const weekClears = useWeekClears()
  const manualClear = useMemo(() => (mode === 'week' ? weekManualClear(weekClears, week) : undefined), [mode, week, weekClears])

  /**
   * WHAT THE CHIP FILTERS ON, and the whole of JOS-237 (rosterFilter.ts carries the argument).
   * The all-time flag is right for the OVERALL roster and wrong for the week view, which is about
   * this reset week and nothing else — so the predicate is the mode's, not the roster's.
   */
  const defeated = useMemo(() => (mode === 'week' ? defeatedThisWeek(lockOf) : everDefeated), [mode, lockOf])

  // Typing echoes at once; the entries follow (the standing search rule).
  const asked = useDeferredValue(query)
  const filtered = useMemo(
    () => filterRoster(statuses, { query: asked, defeatedOnly, defeated, hidden: hidden.keys, showHidden, showMinis }),
    [statuses, asked, defeatedOnly, defeated, hidden.keys, showHidden, showMinis]
  )

  const filteredByEra = useMemo(() => byEra(filtered), [filtered])
  const rosterByEra = useMemo(() => byEra(roster), [roster])

  // The tally counts the ROSTER, never `filtered` — the denominator the filters are measured
  // against, so it must not move when a switch is flipped. Since issue #32 the roster is the
  // VISIBLE one (useHiddenRoster): a hidden target leaves the denominator too. Each era panel's
  // `x/n` is the same count over that era's part of the roster.
  const loaded = statuses.length > 0
  const tally = loaded ? tallyLine(mode, roster, lockOf, week) : NO_ROSTER_YET
  const eraCount = (era: RaidEra): string | null =>
    loaded ? `${String(tallyCount(mode, rosterByEra[era], lockOf))}/${String(rosterByEra[era].length)}` : null
  const weekly = mode === 'week' ? { lockOf, manualClear } : undefined
  const section = {
    layout: view.layout,
    density: view.density,
    flashing,
    onOpenMob,
    hiddenOf: hidden.has,
    onToggleHidden: hidden.toggle,
    ...weekly
  }

  const listWidth = useListWidth(statuses, view.density)
  const panel = usePanel({ statuses, roster, needs, showMinis, hiddenOf: hidden.has, onToggleHidden: hidden.toggle, onOpenMob, onOpenMapZone, ...weekly })

  // `data-week-clears-ready` (week view only): whether useWeekClears has learned the character. A
  // rung is markable only when it is `true`, so an e2e that finds no markable rung can tell
  // "nothing eligible this week" (fine) from "the store never bootstrapped" (Critical 1 regressed).
  const weekClearsReady = mode === 'week' ? String(weekClears.canToggle) : undefined
  return (
    <Stack data-testid="boss-view" data-week-clears-ready={weekClearsReady} spacing={1.5} sx={{ height: '100%', position: 'relative', width: '100%', minWidth: 0, maxWidth: '100%', contain: 'inline-size' }}>
      {burst != null && <Confetti key={burst} onDone={() => setBurst(null)} />}
      <BossToolbar
        mode={mode}
        onModeChange={(m) => {
          // A null `m` is MUI re-clicking the active button in an exclusive group: it is not a
          // choice, so it neither changes the view nor rewrites the stored one.
          if (!m) return
          localStorage.setItem(MODE_KEY, m)
          setMode(m)
        }}
        query={query}
        onQueryChange={setQuery}
        filters={{
          defeatedOnly,
          onDefeatedOnlyChange: setDefeatedOnly,
          byLoadout,
          onByLoadoutChange: setByLoadout,
          showMinis,
          onShowMinisChange: setShowMinis,
          minisNote: minisSearchNote(filtered, showMinis),
          notes: <BoardHiddenNotes statuses={statuses} filter={{ query: asked, defeatedOnly, defeated, hidden: hidden.keys, showHidden, showMinis }} panels={eraPanels} onShowMinis={() => setShowMinis(true)} />,
          hiddenCount: hidden.size,
          showHidden,
          onShowHiddenChange: setShowHidden
        }}
        view={view}
        tally={tally}
      />

      <BossBoard
        layout={view.layout}
        panel={panel}
      >
        {eraPanels.map((era) => (
          <EraPanel key={era} era={era} count={eraCount(era)} open={eraOpen.open[era]} onToggle={() => eraOpen.toggle(era)}>
            {loaded && (
              <EraRoster
                era={era}
                list={filteredByEra[era]}
                byLoadout={byLoadout}
                keep={defeatedOnly ? defeated : undefined}
                section={section}
                listWidth={listWidth}
              />
            )}
          </EraPanel>
        ))}
      </BossBoard>
    </Stack>
  )
}
