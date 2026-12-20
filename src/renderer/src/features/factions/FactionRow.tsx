// factions/FactionRow.tsx — one faction on the table: the standing row (name + signals, rung
// chip, live number with drift, the bar) and — expanded — the work panel beneath it. Split out
// of FactionsView.tsx at the measured file ceiling (split, never ratchet).
//
// MEMOIZED, ON STABLE PROPS (owner ask, 2026-10-11: no lag). Measured in the real renderer on the
// committed 185-faction dump: a keystroke re-rendered every row, and the first one blocked the
// main thread for 65-71 ms. The row object is the snapshot's own (useFactionRows.ts memoizes the
// fold), the derived entry is the base derivation's own for every row the query did not narrow
// (factionDerive.ts), the toggle is ONE callback that takes the id, and the links bundle is
// memoized in the controller — so a row that stays on the table costs nothing on a keystroke.
//
// ONE FIXED HEIGHT, so the table can be windowed (lib/useWindowedRows, the Loot ledger's way):
// the standing row is `ROW_HEIGHT` tall and never wraps — a long run of signals is clipped with
// an ellipsis rather than growing the row (measured before the fix: 67 rows at 30.5 px, 4 at
// 51.4 px because their chips wrapped). The collapsed work row is empty and 0 px tall.
// TWO FIXED LINES since the remake (owner, 2026-12-07): the name and its signals, then "Best: <way>, <cost>" (the
// opened row's Best ways ranking, factionBestWays.ts), each clipped to one line, so the height stays fixed.

import { type JSX, memo } from 'react'
import { Box, Checkbox, TableCell, TableRow, Typography } from '@mui/material'
import { TagChip } from '../../lib/TagChip'
import { HiddenByFiltersNote } from '../../components/HiddenByFiltersNote'
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown'
import KeyboardArrowUpIcon from '@mui/icons-material/KeyboardArrowUp'
import type { HeldCounts } from '@shared/types'
import { LadderBar, ladderTitle } from './FactionLadder'
import FactionRaisePanel from './FactionRaisePanel'
import type { WorkPanelLinks } from './FactionWorkPanel'
import type { RowDerived } from './factionDerive'
import type { FactionRowVm, RaceGate } from './useFactionRows'
import type { RaiseContext } from './useFactionKills'
import { noWayWords, type BestLine as BestLineVm } from './factionBestWays'

/** The work panel's link handlers plus the held counts its turn-in lists draw with. */
export interface WorkLinks extends WorkPanelLinks {
  held: HeldCounts
}

/** Every standing row is this tall (set on the row, measured in the real renderer), which is
 *  what lets the list be windowed. */
export const ROW_HEIGHT = 46
const COLUMNS = 5

/** The spacer rows that reserve the full scroll height, so only a screenful of rows is mounted
 *  (lib/useWindowedRows). */
export function FactionPadRow({ height }: { height: number }): JSX.Element | null {
  if (height <= 0) return null
  return (
    <TableRow style={{ height }}>
      <TableCell colSpan={COLUMNS} sx={{ p: 0, border: 0 }} />
    </TableRow>
  )
}

/** The name cell: the leftover width, two lines, each clipped with an ellipsis — never a third. */
const NAME_CELL = { py: 0.5, width: '100%', maxWidth: 0 } as const
const NAME_LINE = { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', lineHeight: '22px', height: 22 } as const
const BEST_LINE = { ...NAME_LINE, lineHeight: '16px', height: 16, pl: 2.5, fontSize: 12 } as const

/** The second line: the best way and its cost, "maxed" at the cap, or that no way is known. */
/** The best line's hover: the line, the wiki's sentence, where to buy, the loss. */
function bestTitle(best: BestLineVm): string {
  const at = best.buy?.at === undefined ? '' : `: buy at ${best.buy.at}`
  return [best.text, best.wiki === undefined ? null : `wiki pick: "${best.wiki}"`, best.buy === undefined ? null : `buyable${at}`, best.loss === undefined ? null : `loses ${best.loss} you care about`]
    .filter((t) => t !== null)
    .join(' · ')
}

/** The hover on "No known way to raise this". */
const NO_WAY_TITLE = 'No wiki quest or mob page raises this faction, and no kill in your log has raised it.'

/** No way listed: the mobs still loading, every way set aside by the filters (how many, and Show), or none known. */
function NoBestLine({ loading, hidden, onShow }: { loading: boolean; hidden: number; onShow: (() => void) | undefined }): JSX.Element {
  if (loading) return <Box sx={{ ...BEST_LINE, color: 'text.secondary' }} data-testid="factions-best">looking for ways…</Box>
  if (hidden <= 0) {
    return (
      <Box sx={{ ...BEST_LINE, color: 'text.secondary' }} data-testid="factions-best" title={NO_WAY_TITLE}>
        {noWayWords(hidden)}
      </Box>
    )
  }
  return (
    // the Show link switches filters, not the row: its click stays off the row's toggle
    <Box sx={{ ...BEST_LINE, color: 'text.secondary' }} data-testid="factions-best" onClick={(e) => e.stopPropagation()}>
      {noWayWords(hidden)}{' '}
      <HiddenByFiltersNote count={hidden} one="way" many="ways" dot {...(onShow === undefined ? {} : { onShow })} testId="factions-best-hidden" />
    </Box>
  )
}

function BestLine({ best, toMax, none }: { best: BestLineVm | null; toMax: number; none: { loading: boolean; hidden: number; onShow: (() => void) | undefined } }): JSX.Element {
  if (toMax <= 0) return <Box sx={{ ...BEST_LINE, color: 'success.main' }}>maxed</Box>
  if (best === null) return <NoBestLine {...none} />
  return (
    <Box sx={{ ...BEST_LINE, color: 'text.secondary' }} title={bestTitle(best)} data-testid="factions-best">
      {best.text}
      <BestMarks best={best} />
    </Box>
  )
}

/** The best line's marks after its text: wiki pick, buyable, the run's loss. */
function BestMarks({ best }: { best: BestLineVm }): JSX.Element {
  return (
    <>
      {best.log === true && (
        <Box component="span" data-testid="factions-best-log" sx={{ color: 'warning.main', ml: 0.75 }} title="No wiki page lists this kill for the faction: your log saw it raise it">
          · seen in your log
        </Box>
      )}
      {best.wiki !== undefined && (
        <Box component="span" data-testid="factions-best-wiki" sx={{ color: 'info.main', ml: 0.75 }}>
          · wiki pick
        </Box>
      )}
      {best.buy !== undefined && (
        <Box component="span" data-testid="factions-best-buyable" sx={{ color: 'success.main', ml: 0.75 }}>
          · buyable
        </Box>
      )}
      {best.loss !== undefined && (
        <Box component="span" data-testid="factions-best-loss" sx={{ color: 'error.main', ml: 0.75 }}>
          · {best.loss}
        </Box>
      )}
    </>
  )
}

/** The recent-window chip: how often the log moved this faction lately, and by how much. */
function RecentChip({ recent }: { recent: FactionRowVm['recent'] }): JSX.Element | null {
  if (recent === null) return null
  const when = new Date(recent.lastTs).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  const net = recent.net === 0 ? '' : ` ${recent.net > 0 ? '+' : ''}${String(recent.net)}`
  return (
    <TagChip
      variant="outlined"
      label={`${String(recent.hits)}x${net}`}
      title={`moved ${String(recent.hits)} times recently, net ${String(recent.net)}; last at ${when}`}
      data-testid="factions-recent"
      sx={{
        ml: 1,
        color: recent.net < 0 ? 'error.main' : 'success.main',
        borderColor: 'currentColor'
      }}
    />
  )
}

/** The hover behind a drifted number: both halves of the correction, and how sure it is. */
function driftTitle(row: FactionRowVm): string {
  const base = `export said ${String(row.dumpStanding)}; the log moved it ${row.drift > 0 ? '+' : ''}${String(row.drift)} since`
  return row.exact ? base : `${base} (at least: the log doesn't reach back to the export)`
}

/** "3 quests", "1 kill"; nothing for none. */
function Tally({ n, noun, testId }: { n: number; noun: string; testId?: string }): JSX.Element | null {
  if (n <= 0) return null
  return (
    <Typography component="span" variant="caption" data-testid={testId} sx={{ color: 'text.secondary', ml: 1 }}>
      {n} {noun}
      {n === 1 ? '' : 's'}
    </Typography>
  )
}

/** The ways-to-raise tallies: the attributed quest count, the home zone's silent count, and the kill count
 *  (owner, 2026-12-04: "N kills" beside "N quests"). Its own component to keep `NameSignals` inside the
 *  measured complexity ceiling. */
function QuestCounts({ work, kills }: { work: RowDerived['work']; kills: number | null }): JSX.Element | null {
  const raiseCount = work?.raise.length ?? 0
  const nearbyCount = work?.nearby.length ?? 0
  const killCount = kills ?? 0
  if (raiseCount === 0 && nearbyCount === 0 && killCount === 0) return null
  return (
    <>
      <Tally n={raiseCount} noun="quest" />
      <Tally n={killCount} noun="kill" testId="factions-kill-count" />
      {nearbyCount > 0 && (
        <Typography
          component="span"
          variant="caption"
          title={`quests in ${work?.homeZone ?? 'the home zone'}; the wiki doesn't say if they move this faction`}
          data-testid="factions-nearby-count"
          sx={{ ml: 0.75, color: 'text.disabled' }}
        >
          +{nearbyCount} in zone
        </Typography>
      )}
    </>
  )
}

/** "Ways (5)": every quest and mob that raises a faction not at max (Malkil's idea, owner 2026-12-07). A click
 *  falls through to the row, which opens on the Ways list (FactionWaysList.tsx). */
function WaysCount({ derived, kills, toMax }: { derived: RowDerived; kills: number | null; toMax: number }): JSX.Element | null {
  const n = (derived.work?.raise.length ?? 0) + (kills ?? 0)
  if (toMax <= 0 || n === 0) return null
  return (
    <TagChip
      variant="outlined"
      label={`Ways (${String(n)})`}
      title="Quests and mobs that raise it. Open the row for the best ones"
      data-testid="factions-ways-count"
      sx={{ ml: 1 }}
    />
  )
}

/** One gate in the chip: checked when settled, queried when the dump said nothing about it. */
function gateText(u: RaceGate): string {
  if (u.done === null) return `${u.race} ?`
  return u.done ? `${u.race} ✓` : u.race
}

/** The name cell's trailing signals: quest tallies, the race gate, gear value, the wishlist chip. */
function NameSignals({ derived, unlocks, kills, toMax }: { derived: RowDerived; unlocks: readonly RaceGate[]; kills: number | null; toMax: number }): JSX.Element {
  return (
    <>
      <QuestCounts work={derived.work} kills={kills} />
      <WaysCount derived={derived} kills={kills} toMax={toMax} />
      {/* THE RACE GATE: this faction must reach maximum before these races open. A gate you have
          already settled stays on the row wearing its check — a friend's Kerran still runs
          through Kerra Isle — and only a row with something PENDING keeps the loud color. */}
      {unlocks.length > 0 && (
        <TagChip
          color={unlocks.some((u) => u.done === false) ? 'info' : undefined}
          variant="outlined"
          label={`unlocks ${unlocks.map(gateText).join(', ')}`}
          title="Needed at max to unlock these races (✓ done on this character, ? not in your achievements export)"
          data-testid="factions-unlocks"
          sx={{ ml: 1, maxWidth: 320 }}
        />
      )}
      {derived.gear.length > 0 && (
        <Typography
          component="span"
          variant="caption"
          title={derived.gear.join(', ')}
          data-testid="factions-gear-count"
          sx={{ ml: 1, color: 'primary.main' }}
        >
          · {derived.gear.length} gear reward{derived.gear.length === 1 ? '' : 's'}
        </Typography>
      )}
      {/* THE LOUD ONE: this faction's quests reward something on YOUR wishlist. */}
      {derived.wished.length > 0 && (
        <TagChip
          color="warning"
          variant="outlined"
          label={`♥ ${derived.wished.join(', ')}`}
          title="on your wishlist"
          data-testid="factions-wishlist-hit"
          sx={{ ml: 1, fontWeight: 600, maxWidth: 320 }}
        />
      )}
    </>
  )
}

/** The don't-care mark as a checkbox on the row (owner ask, 2026-10-13): a faction no quest
 *  loses (Riptide Goblins) has no receipt to click, so the row itself carries it. */
function IgnoreBox({ factionKey, marked, links }: { factionKey: string; marked: boolean; links: WorkLinks }): JSX.Element {
  const toggle = links.onToggleDontCare
  // With no character yet the box is greyed and its hover says why. The hover sits on a wrapper:
  // a disabled MUI checkbox takes no pointer events, so its own title would never show.
  const blocked = links.dontCareBlocked ?? null
  return (
    <TableCell padding="none" align="center" sx={{ width: 64 }}>
      {toggle !== undefined && (
        <span
          title={blocked ?? 'Ignore: losses on this faction never count against a quest (No loss I care about)'}
          data-testid="factions-dont-care-cell"
          onClick={(e) => {
            e.stopPropagation()
          }}
        >
          <Checkbox
            size="small"
            checked={marked}
            disabled={blocked !== null}
            onChange={() => {
              toggle(factionKey)
            }}
            slotProps={{ input: { 'aria-label': 'ignore this faction' } }}
            data-testid="factions-dont-care-toggle"
            sx={{ p: 0.25 }}
          />
        </span>
      )}
    </TableCell>
  )
}

/**
 * One faction: the standing row, and — expanded — the work panel beneath it. EVERY row expands
 * (a faction with nothing on record answers with that fact rather than refusing the click); the
 * collapsed row's signals say where the work and the value are before anyone clicks.
 */
function FactionRow({
  row,
  derived,
  expanded,
  onToggle,
  links,
  raise,
  killCount,
  best,
  hiddenWays
}: {
  row: FactionRowVm
  /** the filtered work plus everything the row states about it (factionDerive.ts) */
  derived: RowDerived
  expanded: boolean
  /** toggles the row by its id; one callback for every row, so the memo holds */
  onToggle: (id: number) => void
  links: WorkLinks
  /** the ways-to-raise state, one object for every row */
  raise: RaiseContext
  /** this faction's kills after the filters; null while the mob catalog loads */
  killCount: number | null
  /** "Best: <way>, <cost>" and its marks (factionBestWays.ts `bestLineOf`); null when no way is known */
  best: BestLineVm | null
  /** the ways the filters set aside (every way before the filters, less those listed) */
  hiddenWays: number
}): JSX.Element {
  const dontCare = links.dontCare?.has(row.key) === true
  return (
    <>
      <TableRow
        hover
        data-testid={`factions-row-${String(row.id)}`}
        data-open={expanded ? 'true' : 'false'}
        onClick={() => {
          onToggle(row.id)
        }}
        sx={{ cursor: 'pointer', height: ROW_HEIGHT, '& > td': { borderBottom: expanded ? 'none' : undefined } }}
      >
        <TableCell sx={NAME_CELL}>
          <Box sx={NAME_LINE}>
          {expanded ? (
            <KeyboardArrowUpIcon sx={{ fontSize: 16, verticalAlign: 'text-bottom', mr: 0.5 }} />
          ) : (
            <KeyboardArrowDownIcon
              sx={{ fontSize: 16, verticalAlign: 'text-bottom', mr: 0.5, opacity: 0.5 }}
            />
          )}
          <Box
            component="span"
            sx={dontCare ? { color: 'text.disabled' } : undefined}
            title={dontCare ? "ignored: losses here never count against a quest" : undefined}
          >
            {row.name}
          </Box>
          <RecentChip recent={row.recent} />
          <NameSignals derived={derived} unlocks={row.unlocks} kills={killCount} toMax={row.toMax} />
          </Box>
          <BestLine best={best} toMax={row.toMax} none={{ loading: raise.index === null, hidden: hiddenWays, onShow: links.onShowWays }} />
        </TableCell>
        <IgnoreBox factionKey={row.key} marked={dontCare} links={links} />
        <TableCell sx={{ py: 0.5, width: 130, whiteSpace: 'nowrap' }}>
          <TagChip
            label={`≈ ${row.label}`}
            title="Estimate from your points. Race, class, deity and illusions change it: /con the NPC to be sure"
            data-testid="factions-tier"
            sx={{ color: row.color, borderColor: row.color }}
            variant="outlined"
          />
        </TableCell>
        <TableCell align="right" sx={{ py: 0.5, width: 130, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
          {/* The LIVE number; a row the log moved wears its drift, dump value on the hover. */}
          {row.drift !== 0 && (
            <Typography
              component="span"
              variant="caption"
              title={driftTitle(row)}
              data-testid="factions-drift"
              sx={{ color: row.drift > 0 ? 'success.main' : 'error.main', mr: 0.75 }}
            >
              {row.drift > 0 ? '+' : ''}
              {row.drift}
              {row.exact ? '' : '?'}
            </Typography>
          )}
          {row.standing}
        </TableCell>
        <TableCell sx={{ py: 0.5, width: 180 }}>
          <LadderBar standing={row.standing} title={ladderTitle(row.standing, row.toMax)} />
        </TableCell>
      </TableRow>
      {/* Mounted only while open: a collapsed row leaves nothing behind (owner report, 2026-10-13). */}
      {expanded && (
        <TableRow>
          <TableCell colSpan={COLUMNS} sx={{ py: 0 }}>
            <Box sx={{ pl: 3, pt: 1 }}>
              <FactionRaisePanel
                name={row.name}
                work={derived.work}
                held={links.held}
                selfKey={row.key}
                links={links}
                raise={raise}
                killCount={killCount}
                toMax={row.toMax}
              />
            </Box>
          </TableCell>
        </TableRow>
      )}
    </>
  )
}

export default memo(FactionRow)
