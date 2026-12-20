// factions/FactionWaysList.tsx — "Ways (N)" on an opened faction row (Malkil's idea, owner-approved 2026-12-07): every
// quest and every mob that raises the faction on ONE list, fewest repeats to max first: the kind, the name (a click
// opens the Faction Planner on it), who and where, the raise per turn-in or kill, the repeats to max from the live
// standing, and what else it changes. The list is shared/factionWays.ts; its inputs are the panel's own: the quests
// after the quest filters (factionQuests.ts) and the kills after the kill filters (shared/factionKills.ts), so this
// list and the Quests / Kills sections below it never disagree about what raises the faction.
//
// THE "BEST WAYS" TAB of the opened row's switch, and its default (owner, 2026-12-07: "ways to max was confusing me
// because it was above the ALL | QUEST | KILL"); until then it was a fold above the switch.

import { type JSX, useMemo, useState } from 'react'
import { Box, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material'
import { lossWords, repeatsWords, waySortValue, type FactionWay, type WayBuy, type WayColumn, type WayLoss } from '@shared/factionWays'
import { sortByColumn, TABLE_SORT_KEYS, type SortDir } from '@shared/tableSort'
import { SortHeadCell } from '../../lib/SortHeadCell'
import { useColumnSort, type ColumnSortSpec } from '../../lib/useTableSort'
import type { PlannerTarget } from '@shared/factionPlanner'
import { TagChip } from '../../lib/TagChip'
import { CellLink } from '../../lib/CellLink'
import { HitList } from './FactionReceipt'
import { ShowAllButton } from '../../components/ShowAllButton'
import { type WorkPanelLinks } from './FactionWorkPanel'
import type { FactionWork } from './factionQuests'
import type { RaiseContext } from './useFactionKills'
import { waysFor, waysTotalFor } from './useFactionBestWays'
import { NO_KNOWN_WAY } from './factionBestWays'
import { HiddenByFiltersNote } from '../../components/HiddenByFiltersNote'
import { LogSeenChip, LogSeenNote } from './FactionLogSeen'

/** How many ways the list shows before "Show all N". */
export const WAYS_CAP = 10

const NATURAL_UP: ReadonlySet<WayColumn> = new Set(['way', 'repeats', 'also'])
/** No header clicked: the list's own order, fewest repeats first (the Kills table's arrangement). */
const WAY_SORT: ColumnSortSpec<WayColumn> = {
  keys: ['way', 'per', 'repeats', 'also'],
  initial: null,
  natural: (k): SortDir => (NATURAL_UP.has(k) ? 'asc' : 'desc')
}

const CELL = { py: 0.25, px: 0.5, fontSize: 13, verticalAlign: 'top' } as const
const HEAD = { py: 0.25, px: 0.5, fontSize: 12 } as const

export interface WaysListProps {
  /** the faction's name, as the dump spells it */
  name: string
  /** points from the live standing to the faction's cap */
  toMax: number
  /** its quests, narrowed by the quest filters */
  work: FactionWork | null
  raise: RaiseContext
  links: WorkPanelLinks
  /** open the planner on a way; absent: the names are plain text */
  onPlan?: (t: PlannerTarget) => void
}

/** Every way for one faction, from the panel's own inputs (the planner's Faction picker reads it for a new pick). */
export function waysOf(p: Pick<WaysListProps, 'name' | 'toMax' | 'work' | 'raise'>): FactionWay[] {
  return waysFor(p.raise, p.name, p.toMax, p.work?.raise ?? [])
}

/** `waysOf`, kept while its inputs hold. */
export function useFactionWays(p: Pick<WaysListProps, 'name' | 'toMax' | 'work' | 'raise'>): FactionWay[] {
  const { name, toMax, work, raise } = p
  return useMemo(() => waysOf({ name, toMax, work, raise }), [name, toMax, work, raise])
}

/** The "buyable" mark on a way whose turn-in items a merchant sells (shared/factionWays.ts, the ranking's first group). */
export function BuyableChip({ buy }: { buy: WayBuy }): JSX.Element {
  const at = buy.at === undefined ? 'a merchant sells every item' : `buy at ${buy.at}`
  return <TagChip label="buyable" color="success" variant="outlined" data-testid="factions-way-buyable" title={`Every turn-in item can be bought: ${at}`} sx={{ mr: 0.75 }} />
}

/** The "wiki pick" mark: the faction's own wiki page names this way as its best; the hover quotes the line (plain text). */
export function WikiPickChip({ line }: { line: string }): JSX.Element {
  return <TagChip label="wiki pick" color="info" variant="outlined" data-testid="factions-way-wiki" title={`The wiki: "${line}"`} sx={{ mr: 0.75 }} />
}

/** The run's loss on factions you care about, in the loss colour: "−6,720 on 4 factions". */
export function RunLoss({ loss }: { loss: WayLoss }): JSX.Element {
  return (
    <Box
      component="span"
      data-testid="factions-way-loss"
      title="Points lost on factions you care about over the whole run to max (not Ignored, in your faction export, above -2000)"
      sx={{ color: 'error.main', whiteSpace: 'nowrap' }}
    >
      {lossWords(loss)}
    </Box>
  )
}

/** A way's marks before its name: the kind, the wiki's pick, buyable, and a kill only the player's log saw. */
function WayMarks({ way, faction }: { way: FactionWay; faction: string }): JSX.Element {
  return (
    <>
      <TagChip label={way.kind} variant="outlined" sx={{ mr: 0.75 }} color={way.kind === 'quest' ? 'primary' : 'default'} />
      {way.wikiPick !== undefined && <WikiPickChip line={way.wikiPick} />}
      {way.buy !== undefined && <BuyableChip buy={way.buy} />}
      {way.logOnly === true && way.seen !== undefined && <LogSeenChip seen={way.seen} faction={faction} />}
    </>
  )
}

function WayRow({ way, faction, links, onPlan }: { way: FactionWay; faction: string; links: WorkPanelLinks; onPlan?: (t: PlannerTarget) => void }): JSX.Element {
  // a kill only the log saw has no wiki page for the planner to count from: its name is plain text
  const open = onPlan === undefined || way.logOnly === true ? null : () => onPlan({ faction, kind: way.kind, name: way.name, page: way.page })
  return (
    <TableRow data-testid="factions-way" data-kind={way.kind} data-page={way.page}>
      <TableCell sx={CELL}>
        <WayMarks way={way} faction={faction} />
        {open === null ? way.name : <CellLink text={way.name} onOpen={open} />}
        {way.where !== '' && (
          <Typography component="span" variant="caption" sx={{ color: 'text.secondary', ml: 0.75 }}>
            · {way.where}
          </Typography>
        )}
        {way.seen !== undefined && <LogSeenNote seen={way.seen} />}
      </TableCell>
      <TableCell sx={{ ...CELL, textAlign: 'right', color: 'success.main', fontWeight: 600, whiteSpace: 'nowrap' }}>{way.perWords}</TableCell>
      <TableCell sx={{ ...CELL, textAlign: 'right', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }} data-testid="factions-way-repeats" title={way.once === true ? 'a one-time quest: it raises the faction once' : undefined}>
        {repeatsWords(way)}
      </TableCell>
      <TableCell sx={{ ...CELL, fontSize: 12 }}>
        {way.loss !== undefined && (
          <Box sx={{ mb: 0.25 }}>
            run: <RunLoss loss={way.loss} />
          </Box>
        )}
        {way.also.length === 0 ? (
          <Box component="span" sx={{ color: 'text.disabled' }}>none</Box>
        ) : (
          <HitList hits={way.also.map((a) => ({ name: a.faction, key: a.key, up: a.up, words: a.words }))} links={links} />
        )}
      </TableCell>
    </TableRow>
  )
}

/** The empty list's sentence: still loading, nothing known at all, or every way set aside by the filters. */
function noWaysWords(loading: boolean, hidden: number): string {
  if (loading) return 'Loading the mobs…'
  if (hidden > 0) return 'No quest or mob raises it with these filters.'
  return `${NO_KNOWN_WAY}: no wiki quest or mob page raises it, and no kill in your log has.`
}

/** The list, fewest repeats first. Nothing when the faction is at max. */
export default function FactionWaysList(p: WaysListProps): JSX.Element | null {
  const listed = useFactionWays(p)
  const state = useColumnSort(TABLE_SORT_KEYS.factionWays, WAY_SORT)
  const ways = useMemo(() => sortByColumn(listed, state.sort, waySortValue, (w) => w.name), [listed, state.sort])
  const [all, setAll] = useState(false)
  const { raise, name } = p
  const hidden = useMemo(() => waysTotalFor(raise, name) - listed.length, [raise, name, listed.length])
  if (p.toMax <= 0) return null
  return (
    <Box data-testid="factions-ways" sx={{ pb: 0.5 }}>
      {ways.length === 0 && (
        <Typography variant="caption" component="div" sx={{ color: 'text.secondary' }} data-testid="factions-ways-none">
          {noWaysWords(p.raise.index === null, hidden)}
        </Typography>
      )}
      {ways.length > 0 && (
        <>
          <Typography variant="caption" component="div" sx={{ color: 'text.secondary' }} data-testid="factions-ways-caption">
            {p.toMax.toLocaleString('en-US')} points to max. The wiki's pick first, then buyable, then the least loss on factions you care about, then fewest repeats; click a name to plan it.
            {p.raise.index === null ? ' Loading the mobs…' : ''}
          </Typography>
          <Table size="small" sx={{ width: 'auto', minWidth: '70%' }} data-testid="factions-ways-table">
            <TableHead>
              <TableRow>
                <SortHeadCell col="way" state={state} sx={HEAD}>Quest or mob</SortHeadCell>
                <SortHeadCell col="per" state={state} align="right" sx={HEAD}>Per</SortHeadCell>
                <SortHeadCell col="repeats" state={state} align="right" sx={HEAD}>Repeats to max</SortHeadCell>
                <SortHeadCell col="also" state={state} sx={HEAD}>Also changes</SortHeadCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {(all ? ways : ways.slice(0, WAYS_CAP)).map((w) => (
                <WayRow key={`${w.kind}:${w.page}:${w.name}`} way={w} faction={p.name} links={p.links} {...(p.onPlan === undefined ? {} : { onPlan: p.onPlan })} />
              ))}
            </TableBody>
          </Table>
          <ShowAllButton all={all} total={ways.length} cap={WAYS_CAP} noun="ways" onToggle={() => setAll((v) => !v)} testId="factions-ways-all" />
        </>
      )}
      <Box>
        <HiddenByFiltersNote count={hidden} one="way" many="ways" {...(p.links.onShowWays === undefined ? {} : { onShow: p.links.onShowWays })} title="Quests and mobs the tab's filters set aside (quest filters, No loss I care about, Around my level)" testId="factions-ways-hidden" />
      </Box>
    </Box>
  )
}
