// factions/FactionsView.tsx — THE FACTION STANDINGS TAB (the third graduated
// `/outputfile` kind, 2026-09-05).
//
// WHAT THIS TAB IS. The `/outputfile faction` dump, drawn LIVE: one row per faction the server
// tracks, the dump's absolute number corrected by the log's own receipts since the file was
// written (`adjusted by N` sums on; a "could not possibly get any better/worse" line PINS the
// value at the cap whatever a stale file said — useFactionRows.ts / shared/factionLog.ts).
//
// Race unlocks head the tab because the server defines them AS faction work; each faction row
// expands into the quests that move it, with the home zone's receipt-silent quests labeled as
// exactly that. Sorting, searching (with the rewards-only scope), the class/slot/gold-only work
// filters and the race-gate filter all live in the controller.
//
// A RENDER SHELL, deliberately: every piece of state and derivation is
// useFactionsController.ts's, every child's props arrive pre-bundled, and the ceilings the
// previous shapes kept hitting stay unhit because there is nothing here to grow.
//
// THE LIST IS ITS OWN SCROLLER (AGENTS.md UI conventions): the view fills its height and the
// table scrolls in a bounded box rather than growing the page — and it is WINDOWED the Loot
// ledger's way (lib/useWindowedRows; owner ask, 2026-10-11: no lag): only the screenful of rows
// in view is mounted, two pad rows reserve the rest, so a dump of hundreds of factions mounts the
// same thirty-odd rows as one of seventy. While any row is EXPANDED the whole list is drawn
// instead: a work panel is as tall as its quests, which a fixed-row-height window cannot place,
// and the memoized rows (FactionRow.tsx) keep that path cheap on a keystroke.

import { type JSX, useMemo, useRef } from 'react'
import { Box, Stack, Table, TableBody, Typography } from '@mui/material'
import HandshakeIcon from '@mui/icons-material/Handshake'
import { LogStillReadingNote } from '../../components/LogReadInline'
import { useWindowedRows, type WindowedRows } from '../../lib/useWindowedRows'
import { OriginBack } from '../../lib/OriginBack'
import { useHistoryScroll } from '../../lib/useViewHistory'
import OutputKindChips from '../../components/OutputKindChips'
import { FactionTableHead, FilterBar } from './FactionControls'
import FactionQuickWins from './FactionQuickWins'
import { bestLineOf, type BestLine } from './factionBestWays'
import { useQuickWins, useWayTotals, useWaysById } from './useFactionBestWays'
import { LadderLegend } from './FactionLadder'
import FactionRow, { FactionPadRow, ROW_HEIGHT } from './FactionRow'
import RaceUnlocksPanel from './RaceUnlocksPanel'
import FactionPlannerPage from './FactionPlannerPage'
import { NO_DERIVED } from './factionDerive'
import { useFactionsController, type FactionsViewProps } from './useFactionsController'
import { GameCommand } from '../../lib/GameCommand'

/** The whole list as a window: what the table draws while any row is expanded (the header). Built
 *  over the hook's own slice, so whatever else the slice carries (a scroll position) rides along. */
function wholeList(win: WindowedRows, count: number): WindowedRows {
  return { ...win, start: 0, end: count, topPad: 0, bottomPad: 0, totalHeight: count * ROW_HEIGHT }
}

/** The never-run state. It names what the tab is FOR; the line above it names the command. */
function NoDump(): JSX.Element {
  return (
    <Stack spacing={1.5} sx={{ alignItems: 'center', justifyContent: 'center', py: 6, color: 'text.secondary' }}>
      <HandshakeIcon sx={{ fontSize: 44, opacity: 0.6 }} />
      <Typography variant="body2" data-testid="factions-empty" sx={{ maxWidth: 460, textAlign: 'center' }}>
        Type <GameCommand cmd="/outputfile faction" /> in game to see your real standing with every
        faction. The app notices the file by itself; type it again any time to refresh.
      </Typography>
    </Stack>
  )
}

export default function FactionsView(props: FactionsViewProps): JSX.Element {
  const c = useFactionsController(props)
  const scrollRef = useRef<HTMLDivElement>(null)
  // Where the list stood rides the history entry with the search and the open rows (lib/viewHistory.ts).
  useHistoryScroll('factions', 'scroll', scrollRef, c.all !== null)
  const win = useWindowedRows({ count: c.rows.length, rowHeight: ROW_HEIGHT, scrollRef })
  const slice = c.expanded.size === 0 ? win : wholeList(win, c.rows.length)
  const planning = c.planner !== null
  const waysById = useWaysById(c.all, c.baseDerived, c.kills)
  // every way before the filters: 0 is "no known way to raise this", more than listed is a count the filters hide
  const waysTotal = useWayTotals(c.all, c.kills)
  const wins = useQuickWins(c.all, waysById, c.links.dontCare)
  // one object per row per ways change, so a memoised row is not redrawn by a new but equal line
  const bestById = useMemo(() => {
    const out = new Map<number, BestLine | null>()
    for (const [id, ways] of waysById) out.set(id, bestLineOf(ways))
    return out
  }, [waysById])
  return (
    <Box
      data-testid="factions-view"
      sx={{ height: '100%', display: 'flex', flexDirection: 'column', p: 2, minHeight: 0 }}
    >
      {/* THE FACTION PLANNER over the list (Malkil's idea, owner 2026-12-07): the list stays mounted beneath it,
          hidden, so Back finds the faction open and the list where it was scrolled. */}
      {c.planner !== null && (
        <FactionPlannerPage
          target={c.planner}
          rows={c.all}
          raise={c.kills}
          derived={c.baseDerived}
          killCounts={c.killCounts}
          doors={{ onOpenLoot: props.onOpenLoot, onOpenMob: props.onOpenMob, onOpenMapZone: props.onOpenMapZone, onOpenMapAt: props.onOpenMapAt, onOpenTradeskills: props.onOpenTradeskills }}
          onPlan={c.openPlanner}
          onClose={c.closePlanner}
        />
      )}
      <Box sx={{ display: planning ? 'none' : 'flex', flexDirection: 'column', flexGrow: 1, minHeight: 0 }} data-testid="factions-list">
      {/* Only a link in from another tab parks an origin (appRouting `openFactions`); else nothing is drawn. */}
      {props.nav !== undefined && <OriginBack nav={props.nav} testId="factions-back" gapBelow />}
      {/* BOTH exports this tab eats, each a copy chip with its own age (owner, 2026-12-07, the remake). */}
      <OutputKindChips
        lead="Your data comes from"
        kinds={[
          { kind: 'faction', what: 'standings', loadedAt: c.readAt },
          { kind: 'achievements', what: 'race unlocks' }
        ]}
        testId="factions-freshness"
      />
      {/* While the log is read the standings are the dump's alone: its receipts are still coming
          (owner, 2026-12-05). The tab cannot tell an unread log from a quiet one, so it is told only
          while the read is under way. */}
      <LogStillReadingNote sx={{ mt: 1 }} />
      {c.all === null ? (
        <NoDump />
      ) : (
        <>
          <RaceUnlocksPanel races={c.raceUnlocks} rows={c.all} onFind={c.reveal} waysById={waysById} waysTotal={waysTotal} onPlan={c.openPlanner} {...(c.links.onShowWays === undefined ? {} : { onShowWays: c.links.onShowWays })} />
          <FactionQuickWins wins={wins} onOpen={c.openRow} />
          <FilterBar {...c.bar} work={c.work} />
          <LadderLegend />
          <Box
            ref={scrollRef}
            data-testid="factions-scroll"
            sx={{ flexGrow: 1, minHeight: 0, overflow: 'auto', overscrollBehavior: 'contain' }}
          >
            <Table size="small" stickyHeader data-testid="factions-table">
              <FactionTableHead sort={c.head.sort} onSort={c.head.onSort} />
              <TableBody>
                <FactionPadRow height={slice.topPad} />
                {c.rows.slice(slice.start, slice.end).map((row) => (
                  <FactionRow
                    key={row.id}
                    row={row}
                    derived={c.derivedById.get(row.id) ?? NO_DERIVED}
                    expanded={c.expanded.has(row.id)}
                    onToggle={c.toggleRow}
                    links={c.links}
                    raise={c.kills}
                    killCount={c.killCounts === null ? null : (c.killCounts.get(row.id) ?? 0)}
                    best={bestById.get(row.id) ?? null}
                    hiddenWays={(waysTotal.get(row.id) ?? 0) - (waysById.get(row.id)?.length ?? 0)}
                  />
                ))}
                <FactionPadRow height={slice.bottomPad} />
              </TableBody>
            </Table>
            {c.rows.length === 0 && (
              <Typography
                variant="body2"
                data-testid="factions-no-match"
                sx={{ color: 'text.secondary', py: 4, textAlign: 'center' }}
              >
                No faction matches that.
              </Typography>
            )}
          </Box>
        </>
      )}
      </Box>
    </Box>
  )
}
