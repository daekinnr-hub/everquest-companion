// leveling/guide/LevelingGuide.tsx — the Leveling tab's Guide section, also the Maps tab's
// "Leveling guide" (owner, 2026-11-28; requirements/leveling-zones.md). Where to level, farm gold
// and farm Major Potential, by level range.
//
// TWO SOURCES, ONE SET OF VIEWS (Part B1): the player's own log (`useLogGuide`) or the developer's
// route (`devRoute.ts`, final rates only). Both are the same row shapes, so every view below runs
// over either. "Auto" is the log when it has something to rank, else the developer's.
//
// THE ZONE FILTERS (Part B2) work on the rows before any view: hidden zones, the wishlist filter
// and merged versions (shared/levelingGuideZones.ts), so the heatmap, the route and the ranked list
// agree. Every number and ranking is shared code; this file owns the settings.
//
// SPEED (owner, 2026-11-29: "VERY SLOW to change between level, gold, and motes like 700ms to
// 1200ms slow", and the pickers "waiting for the animation in the drop down to finish"): the
// controls follow the settings at once; the tables follow a deferred copy (`useDeferredValue`), so a
// toggle or a menu answers first and the tables are worked out after, in a render React can pause.
// The heavy children are memoized on stable props, so the controls' own render skips them.

import { useCallback, useDeferredValue, useMemo, type JSX } from 'react'
import { Paper, Stack, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material'
import { atCapColumn, buildGuide, pickColumn, type GuideData, type GuideOptions, type GuidePrefs, type GuideTable } from '@shared/levelingGuide'
import { guideLogHasData, type GuideLog } from '@shared/levelingGuideLog'
import { filterGuideData, guideRaidZones, guideZoneNames, wishesFor, type GuideZoneFilter, type WishIndex } from '@shared/levelingGuideZones'
import type { Reincarnated } from '@shared/levelingGuideClimbs'
import type { SinceDays } from '@shared/levelingGuideRate'
import GuideTips from './GuideTips'
import GuideControls from './GuideControls'
import GuideFilters from './GuideFilters'
import GuideZoneBar from './GuideZoneBar'
import GuideHiddenLine from './GuideHiddenLine'
import GuideNextClimb from './GuideNextClimb'
import GuideRoute from './GuideRoute'
import GuideHeatmap from './GuideHeatmap'
import GuideRangeDetail from './GuideRangeDetail'
import GuideTokenCard from './GuideTokenCard'
import GuideClimbs from './GuideClimbs'
import { DEV_ROUTE, DEV_ROUTE_SPAN } from './devRoute'
import { useGuidePrefs } from './useGuidePrefs'
import { useLogGuide } from './useLogGuide'
import { useGuideWishes } from './useGuideWishes'
import { formatDate } from '../../../lib/formatDate'
import { getBossData } from '../../../data'
import { useGuideJourney } from './useGuideJourney'
import GuideJourneyControls from './GuideJourneyControls'
import { guideShowsOwnLog } from '@shared/guideJourney'
import GuideJourneyTime from './GuideJourneyTime'
import { guideJourneyHours, guideJourneyTime, guideJourneyTimeColumn, journeyBands, guideColumnAfterClick } from '@shared/guideJourneyTime'
import { useRowFlash } from './useRowFlash'
import { useEraShowAll, useEraView } from '../../../lib/useEraFilter'

const SUBTITLE: Record<GuidePrefs['view'], string> = {
  levels: 'Levels per hour of active killing, by zone and level range.',
  gold: 'Platinum per hour of active killing: coin from corpses plus loot that auto-sold on pickup.',
  potential: 'Fragments and Motes of Major Potential looted per hour of active killing, from corpses and Reward Chests.'
}

type SetPrefs = (patch: Partial<GuidePrefs>) => void

/** The raid bosses' zones (Vox, Nagafen, Cazic Thule, Innoruuk, Yael, Phinigel), for "Exclude raid instances". */
const RAID_ZONES = guideRaidZones(getBossData().targets)

interface TablesProps {
  timeSource?: GuideData
  timeLabel: 'active' | 'real'
  journey: boolean
  /** the source's rows, unfiltered */
  source: GuideData
  /** the settings as picked: the controls */
  prefs: GuidePrefs
  /** the settings the tables show: `prefs` deferred, a step behind while a change is worked out */
  shown: GuidePrefs
  set: SetPrefs
  mine: boolean
  wishes: WishIndex
  reincarnated: Reincarnated
}

/** The table with the at-cap column added when the run has time there and the view has none. */
function withRunCap(table: GuideTable, runHours: ReadonlyMap<string, ReadonlyMap<string, number>> | undefined): GuideTable {
  const cap = atCapColumn()
  if (runHours === undefined || table.columns.includes(cap)) return table
  return [...runHours.values()].some((cols) => cols.has(cap)) ? { ...table, columns: [...table.columns, cap] } : table
}

function GuideTables({ source, timeSource, timeLabel, prefs, shown, set, mine, wishes, reincarnated, journey }: TablesProps): JSX.Element {
  const { view, pick, by, kept, minMinutes, minLevels, minDrops, hidden, wishOnly, merge, excludeRaid, bestOnly, alternates } = shown
  // Best visit / Typical / Every visit over My log; the developer's route has final rates only
  const rateMode = mine ? shown.rateMode : 'all'
  // the tick answers at once and the tables follow, as the other settings do (SPEED in the header)
  const era = useDeferredValue(useEraView('leveling', false))
  const showAllEras = useEraShowAll('leveling')
  const names = useMemo(() => guideZoneNames(timeSource === undefined ? source : { ...source, gold: [...source.gold, ...timeSource.gold] }), [source, timeSource])
  const filter = useMemo((): GuideZoneFilter => ({ hidden, wishOnly, wishes, merge, excludeRaid, raidZones: RAID_ZONES, era }), [hidden, wishOnly, wishes, merge, excludeRaid, era])
  const data = useMemo(() => filterGuideData(source, filter), [source, filter])
  // the cap follows the date (50, 55 from Rulers of Kunark), read each render: a key, so the
  // columns move with it
  const capCol = atCapColumn()
  const options = useMemo(
    (): GuideOptions => ({ view, pick, by, kept, minHours: minMinutes / 60, minLevels, minDrops, bestOnly, alternates, rateMode }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- capCol: buildGuide reads the cap itself
    [view, pick, by, kept, minMinutes, minLevels, minDrops, bestOnly, alternates, rateMode, capCol]
  )
  const table = useMemo(() => buildGuide(data, options), [data, options])
  const timeData = useMemo(() => (timeSource === undefined ? data : filterGuideData(timeSource, filter)), [timeSource, data, filter])
  // the run's time, one walk of its rows per data change; the cell times, the heads' totals and the
  // range's table are all read from it
  const bands = useMemo(() => (journey ? journeyBands(timeData, by) : undefined), [journey, timeData, by])
  const runHours = useMemo(() => (bands !== undefined ? guideJourneyHours(bands, pick) : undefined), [bands, pick])
  // Levels has no at-cap column, but a run's time at the cap is time all the same: under a run the
  // grid gets that column, so the heads' totals add up to the note's active hours
  const grid = useMemo(() => withRunCap(table, runHours), [table, runHours])
  const col = bands !== undefined ? guideJourneyTimeColumn(bands, grid.columns, shown.col) : pickColumn(table, shown.col)
  const runTime = useMemo(() => (bands !== undefined && col !== null ? guideJourneyTime(bands, col, pick) : undefined), [bands, col, pick])
  const onSelect = useCallback(
    (next: string) => {
      set({ col: guideColumnAfterClick(col, next, 'head') })
    },
    [col, set]
  )
  // a cell keeps its range open and lights its zone in the range's list for 5 seconds, as the
  // heatmap lights its row (owner, 2026-12-07)
  const { flashed: litZone, flash: flashZone } = useRowFlash()
  const onPickCell = useCallback(
    (next: string, zone: string) => {
      set({ col: guideColumnAfterClick(col, next, 'cell') })
      flashZone(zone)
    },
    [col, set, flashZone]
  )
  const zoneWishes = useCallback((zone: string) => wishesFor(zone, wishes), [wishes])
  // the live list, not the deferred one: two quick hides must both stick
  const liveHidden = prefs.hidden
  const onHide = useCallback(
    (zone: string) => {
      if (!liveHidden.includes(zone)) set({ hidden: [...liveHidden, zone] })
    },
    [liveHidden, set]
  )
  const subtitle =
    view === 'gold' && kept ? `${SUBTITLE.gold.slice(0, -1)}, and loot kept valued at a best-faction vendor.` : SUBTITLE[view]
  return (
    // `minmax(0, 1fr)`: a bare grid column sizes to its widest child, so the 49-column heatmap (1 level
    // at a time) stretched the panel past the app's clipped edge and its own scroller never engaged
    // (owner, 2026-11-28: "scroll bar is missing ... 1 level at a time").
    <Paper
      variant="outlined"
      sx={{ p: 1.5, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 2, minWidth: 0 }}
      data-testid="guide-tables"
    >
      <Stack spacing={0.25}>
        <Typography variant="h6" component="h2" sx={{ fontSize: 18 }}>
          Where to farm
        </Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>
          {subtitle} Ranges are the levels you ding: 10-15 means dinging 11 through 15
          {view === 'levels' ? '' : `; "At ${capCol}" is time spent at level ${capCol}`}.
        </Typography>
      </Stack>
      <GuideControls prefs={prefs} set={set} rows={data} mine={mine} />
      <GuideFilters prefs={prefs} set={set} mine={mine} />
      {mine && prefs.view === 'levels' && prefs.rate === 'next' && <GuideNextClimb next={prefs.next} reincarnated={reincarnated} set={set} />}
      <GuideZoneBar names={names} prefs={prefs} set={set} />
      <GuideHiddenLine source={source} data={data} filter={filter} options={options} table={table} runHours={runHours} prefs={shown} set={set} onShowEra={showAllEras} />
      {view === 'levels' && <GuideRoute data={data} pick={pick} alternates={alternates} rateMode={rateMode} minHours={minMinutes / 60} />}
      <GuideHeatmap
        table={grid}
        runHours={runHours}
        timeLabel={timeLabel}
        view={view}
        pick={pick}
        sel={col}
        onSelect={onSelect}
        onPickCell={onPickCell}
        merged={merge}
        alternates={alternates}
        wishesFor={zoneWishes}
        onHide={onHide}
      />
      {col !== null && <GuideRangeDetail table={table} view={view} col={col} marks={alternates} runTime={runTime} timeLabel={timeLabel} lit={litZone} />}
      {runTime !== undefined && col !== null && <GuideJourneyTime timeLabel={timeLabel} time={runTime} col={col} pick={pick} />}
    </Paper>
  )
}

/** "since Oct 30 (last 30 days)" under a Since pick, else the log's first date. */
function spanWords(log: GuideLog, days: SinceDays): string {
  if (log.since === null) return ''
  return days === 0 ? `since ${formatDate(log.since)}` : `since ${formatDate(log.since, { month: 'short', day: 'numeric' })} (last ${String(days)} days)`
}

function SourceNote({ mine, log, days, scoped }: { mine: boolean; log: GuideLog; days: SinceDays; scoped: boolean }): JSX.Element {
  if (!mine) {
    return (
      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
        From the developer&apos;s own play ({DEV_ROUTE_SPAN ?? 'Aug-Nov 2026'}), worked out by the same code as My log. Levels are at base rate: the reincarnation XP penalty and
        XP-event boosts are taken out.
      </Typography>
    )
  }
  const { unknownBonus } = log
  return (
    <>
      <Typography variant="body2" sx={{ color: 'text.secondary' }} data-testid="guide-log-span">
        {log.since === null
          ? scoped
            ? 'No experience lines in the selected scope yet.'
            : 'Your log has no experience lines yet.'
          : `From your log ${spanWords(log, days)}: ${String(log.levelsMeasured)} levels measured, ${log.activeHours.toFixed(1)} active hours${log.levelsUnstated > 0 ? `, ${String(log.levelsUnstated)} levels not enough data (no experience line stated a percent)` : ''}. Archived logs are included while Summarize and archive log (Preferences) is on.`}
      </Typography>
      {unknownBonus.lines > 0 && (
        <Typography variant="body2" sx={{ color: 'warning.main' }} data-testid="guide-unknown-event">
          Unknown XP event, not divided out: {unknownBonus.lines} experience lines carry a bonus outside every event the app
          knows{unknownBonus.first === null ? '' : ` (first ${formatDate(unknownBonus.first)})`}, so their levels/hr include it.
        </Typography>
      )}
    </>
  )
}

/**
 * Which source the Guide shows, and whether the run applies. THE RUN IS MY LOG'S ONLY (owner,
 * 2026-12-06: "remove current trio from developers that makes no sense"): the developer's route has no
 * run of yours, so the switch, its scope and its columns all stay with My log. The checkbox keeps its
 * state, so going back to My log brings the run back.
 */
function useGuideSource(prefs: GuidePrefs, shown: GuidePrefs, journey: ReturnType<typeof useGuideJourney>): {
  own: ReturnType<typeof useLogGuide>; hasLog: boolean; mine: boolean; mineNow: boolean; journeyOn: boolean
} {
  const scope = journey.enabled && shown.source !== 'dev' ? journey.run?.startTs ?? null : undefined
  const own = useLogGuide(shown, scope, journey.timeMode)
  const hasLog = guideLogHasData(own.log)
  const mine = guideShowsOwnLog(shown.source, hasLog, shown.journey)
  return { own, hasLog, mine, mineNow: guideShowsOwnLog(prefs.source, hasLog, prefs.journey), journeyOn: journey.enabled && mine }
}

export default function LevelingGuide(): JSX.Element {
  const [prefs, set] = useGuidePrefs()
  const journey = useGuideJourney(prefs, set)
  // the tables, the log's rows and the cards below follow this one: see SPEED in the header
  const shown = useDeferredValue(prefs)
  const { own, hasLog, mine, mineNow, journeyOn } = useGuideSource(prefs, shown, journey)
  const wishes = useGuideWishes()
  return (
    <Stack spacing={2} sx={{ minWidth: 0 }} data-testid="leveling-guide">
      <GuideTips />
      <Paper variant="outlined" sx={{ p: 1.5, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 1, minWidth: 0 }}>
        <ToggleButtonGroup
          size="small"
          exclusive
          color="primary"
          value={mineNow ? 'log' : 'dev'}
          onChange={(_e, next: 'log' | 'dev' | null) => {
            // the run's checkbox is left as it is: hidden under the developer's route, back with My log
            if (next !== null) set({ source: next })
          }}
          sx={{ justifySelf: 'start' }}
        >
          <ToggleButton value="log" sx={{ py: 0.25 }} data-testid="guide-source-log">
            My log
          </ToggleButton>
          <ToggleButton value="dev" sx={{ py: 0.25 }} data-testid="guide-source-dev">
            Developer&apos;s route
          </ToggleButton>
        </ToggleButtonGroup>
        {/* the run never rewrites the other settings: grouping, rate and range stay the player's */}
        {mineNow && <GuideJourneyControls journey={journey} />}
        <SourceNote mine={mine} log={own.log} days={shown.since} scoped={journeyOn || shown.since !== 0} />
        {mine && !hasLog && (
          <Typography variant="body2" sx={{ color: 'text.disabled' }}>
            Nothing to rank yet: play a while with the log on, or look at the developer&apos;s route.
          </Typography>
        )}
      </Paper>
      <GuideTables
        journey={journeyOn}
        timeLabel={journey.timeMode}
        timeSource={own.elapsed}
        source={mine ? own.log.data : DEV_ROUTE}
        prefs={prefs}
        shown={shown}
        set={set}
        mine={mine}
        wishes={wishes}
        reincarnated={own.reincarnated}
      />
      <GuideTokenCard dc={mine ? own.crawls.rows : DEV_ROUTE.dc} mine={mine ? own.crawls : null} hidden={shown.hidden} />
      {mine && <GuideClimbs climbs={own.climbs} ranks={shown.climbRanks} set={set} />}
    </Stack>
  )
}
