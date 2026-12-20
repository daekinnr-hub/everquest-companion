// posky/CleanupList.tsx — THE FIFTH SKY TAB (JOS-389, rebuilt JOS-401): what you could destroy,
// and what it costs.
//
// The model is `cleanup.ts` and every sentence on a row comes out of it, so this file is a table,
// one control and the caveat above them. What it draws:
//
//   THE CAVEAT, ALWAYS. An `Alert severity="warning"` that cannot be dismissed. That is a
//   deliberate exception to the tooltip-and-caveat diet (AGENTS.md) rather than a lapse: the diet
//   is about defensive source-caveating on screens that state facts, and this screen states
//   ADVICE — the owner asked for the warning in his own words and asked for it to stay up, on the
//   argument that a player who deletes the wrong thing cannot undo it in the game.
//
//   ONE TABLE ROW PER ITEM, biggest stack first: the name, how many, where the dump says they
//   are, and one reason line. The other half of the decision (every turn-in the item feeds, how
//   many times it has been run, what it pays, whether the bags are good for another run) sits
//   behind the row's "Why" toggle.
//
//   SAFE FIRST, KEEP BEHIND A TOGGLE (owner, 2026-12-02: "a button at top to [hide not turned in]
//   so I don't see all this noise"; "the cleanup should be about what is SAFE to clean up"). The
//   rows split by `groupCleanupRows`: an item with a full set for another turn-in is worth keeping
//   and is shown, in its own section under the safe ones, only while "Show items worth keeping"
//   is on (off by default, remembered). The per-quest lines were the noise; they are one click
//   away on each row.
//
// WHAT LEFT, AND WHY (JOS-401, owner report on his own character):
//
//   "I DESTROYED THESE" IS GONE, with its undo strip and the local state behind it. It existed
//   because this app believed the log could not see a destruction — a belief `reconcile.ts` stated
//   in prose and this file repeated. The log has been printing `You successfully destroyed <N>
//   <Item>.` all along (356 lines of the owner's), it is parsed now, and the held counts subtract
//   it. A button asking a player to hand-state a fact the log states is a button that can only be
//   wrong or redundant. The pencil on the quest row (`ItemOverrides.tsx`) stays as the escape hatch
//   for what the log genuinely cannot see — a trade, a bank deposit into a window no dump opened.
//   This row's Held cell carries the same pencil (`HandCountCell`, upstream #73).
//
//   "REFRESH FROM INVENTORY" IS GONE. The Sky tab has followed the export file by itself since
//   JOS-268 (`inventory:autoReloaded`, which `useCharacterSheet` re-asks on); JOS-389 added a
//   manual re-read anyway, on this tab alone. Every other Sky surface is live and so is this one.
//   The count-source control STAYS — that is the strategy the reader picks, not a refresh.
//
// NO POPPER except the item card (JOS-143 / JOS-181). Every name here — the item and every reward —
// is an `ItemNameLink` (QuestItemsTable.tsx), which mounts `SkyItemCard`: hover explains, click
// opens the Loot drill-down. That is the standing idiom for an item name on this tab, and using it
// rather than a second local wrapper is what makes the reward name hoverable at all, which is the
// other half of the owner's report. `tests/tooltipCursor.test.mts` holds this file to it.

import { type JSX, useCallback, useMemo, useState } from 'react'
import {
  Alert,
  Box,
  Button,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography
} from '@mui/material'
import type { CountSource, ItemCountOverride } from '@shared/types'
import { itemOverridesByKey } from '@shared/itemOverrides'
import { HandCountCell, OverrideChip, OverrideSummaryChip, type SetItemCount } from './ItemOverrides'
import { InventorySource } from './QuestFilterBar'
import { ItemNameLink } from './QuestItemsTable'
import { useCharacterSheet } from '../character/useCharacterSheet'
import { useBoolPref } from '../combat/useCombatPrefs'
import { observedTierOf, useItemTiers } from '../../lib/ObservedItemWindow'
import type { QuestProgress } from './useProgress'
import { SortHeadCell } from '../../lib/SortHeadCell'
import { useColumnSort, type ColumnSortSpec } from '../../lib/useTableSort'
import { namesUpNumbersDown, sortByColumn, TABLE_SORT_KEYS, type SortValue } from '@shared/tableSort'
import {
  CLEANUP_CAVEAT,
  CLEANUP_HAND_HIDDEN_LEAD,
  CLEANUP_HAND_HINT,
  CLEANUP_KEEP_HEADING,
  CLEANUP_NONE_SAFE,
  CLEANUP_SHOW_KEEP_HINT,
  cleanupHandHiddenFor,
  cleanupRowsFor,
  decisionLine,
  dumpLocationsFrom,
  groupCleanupRows,
  handHiddenLabel,
  keepReasonLine,
  locationsLine,
  questsToggleLabel,
  rewardTierLine,
  safeCountLine,
  safeReasonLine,
  setsLine,
  showKeepLabel,
  timesLine,
  turnInHeading,
  type CleanupHandHidden,
  type CleanupRow,
  type CleanupTurnIn,
  type DumpLocations
} from './cleanup'
import { FilterChip } from '../../components/FilterChip'

/** Nothing anywhere claims to know where an item is. Module-scope so it is identity-stable. */
export const NO_DUMP_LOCATIONS: DumpLocations = {}

/** "Show items worth keeping", the one-bit view pref ('1'/'0'). Absent means OFF: the default
 *  view is the safe rows only. Private, like the Quests tab's hide boxes (not in share bundles). */
const SHOW_KEEP_KEY = 'eq.posky.cleanupShowKeep'

export interface CleanupListProps {
  quests: QuestProgress[]
  countSource: CountSource
  onCountSource: (s: CountSource) => void
  inventoryLoadedAt: number | null
  /** an item name → the Loot tab's drill-down; absent leaves the names hoverable but unlinked */
  onOpenLoot?: (item: string) => void
  /** the hand-stated counts in force, and the store call that states or clears one */
  itemOverrides: readonly ItemCountOverride[]
  setItemCount: (name: string, count: number | null) => Promise<void>
}

/** One quest this item feeds, and the case for keeping the item instead of destroying it. */
function TurnInLine({
  t,
  tier,
  onOpenLoot
}: {
  t: CleanupTurnIn
  tier: number | undefined
  onOpenLoot?: (item: string) => void
}): JSX.Element {
  const sets = setsLine(t)
  const owned = rewardTierLine(t.reward, tier)
  const keep = t.sets >= 1
  return (
    <Box data-testid="posky-cleanup-turnin" data-sets={t.sets} sx={{ py: 0.4 }}>
      <Typography variant="body2" sx={{ color: 'text.secondary' }} component="div">
        {turnInHeading(t)} {'· '}
        {timesLine(t)}
        {t.reward ? (
          <>
            {' · reward: '}
            {/* The wrapper is a HANDLE, not a style: both names on this row are the same
                component and therefore the same testid, and the e2e's subject is specifically the
                REWARD's hover (the owner's third ask). A `:nth-of-type` would pin the answer to
                the cell layout instead of to the thing being asserted. */}
            <Box component="span" data-testid="posky-cleanup-reward">
              <ItemNameLink name={t.reward} onOpenLoot={onOpenLoot} />
            </Box>
          </>
        ) : null}
        {owned ? ` · ${owned}` : ''}
      </Typography>
      {/* THE ONE LINE ON THE ROW THAT TAKES A SIDE, so it gets its own line and its own colour. */}
      <Typography
        variant="body2"
        component="div"
        sx={{ color: keep ? 'warning.main' : 'text.secondary' }}
      >
        {decisionLine(t)}
        {sets ? `, ${sets}` : ''}
      </Typography>
    </Box>
  )
}

/** The inner box of a row's first three cells; see the note on the row. */
const STICKY = { position: 'sticky', top: 0 } as const

/** One item: the name, the count, where it sits, its reason, and (on demand) the quests it feeds. */
function CleanupItemRow({
  row,
  verdict,
  tierOf,
  onOpenLoot,
  override,
  onSetItemCount
}: {
  row: CleanupRow
  verdict: 'safe' | 'keep'
  tierOf: (reward: string | undefined) => number | undefined
  onOpenLoot?: (item: string) => void
  override?: ItemCountOverride
  onSetItemCount: SetItemCount
}): JSX.Element {
  const keep = verdict === 'keep'
  const [open, setOpen] = useState(false)
  return (
    <TableRow
      data-testid="posky-cleanup-row"
      data-item={row.name}
      data-count={row.quantity}
      data-verdict={verdict}
    >
      {/* The first three cells' contents are STICKY inside their cell: a row with its quest list
          open can be taller than the pane, and scrolled part-way its name, count and places used
          to sit above the fold, leaving a row that read as quest lines with no item (owner's
          screenshot, 2026-12-02). */}
      <TableCell sx={{ verticalAlign: 'top', fontWeight: 600 }}>
        {/* No `row` for the card's drop roster: a Cleanup row is keyed by the counting key and can
            be claimed by several quests with different stated `where`s, so there is no ONE quest
            row to build it from. The card still draws the item window and what else it is for. */}
        <Box sx={STICKY}>
          <ItemNameLink name={row.name} onOpenLoot={onOpenLoot} />
        </Box>
      </TableCell>
      <TableCell data-testid="posky-cleanup-qty" sx={{ verticalAlign: 'top' }}>
        <Box sx={STICKY}>
          <HandCountCell
            name={row.name}
            held={row.quantity}
            override={override}
            onSetItemCount={onSetItemCount}
          >
            <span>x{row.quantity}</span>
          </HandCountCell>
        </Box>
      </TableCell>
      <TableCell
        data-testid="posky-cleanup-where"
        sx={{ verticalAlign: 'top', color: 'text.secondary' }}
      >
        <Box sx={STICKY}>{locationsLine(row.locations)}</Box>
      </TableCell>
      <TableCell sx={{ verticalAlign: 'top' }}>
        <Typography
          variant="body2"
          component="div"
          data-testid="posky-cleanup-reason"
          sx={{ color: keep ? 'warning.main' : 'text.secondary' }}
        >
          {keep ? keepReasonLine(row) : safeReasonLine(row)}
        </Typography>
        <Button
          size="small"
          variant="text"
          data-testid="posky-cleanup-why"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          sx={{ px: 0.5, minWidth: 0, textTransform: 'none' }}
        >
          {questsToggleLabel(row.turnIns.length, open)}
        </Button>
        {open
          ? row.turnIns.map((t) => (
              <TurnInLine key={t.questKey} t={t} tier={tierOf(t.reward)} onOpenLoot={onOpenLoot} />
            ))
          : null}
      </TableCell>
    </TableRow>
  )
}

type CleanupCol = 'item' | 'held' | 'where' | 'why'
/** Every column sorts (owner, 2026-12-03); the rows start as `cleanup.ts` orders them (biggest stack first). */
const CLEANUP_SORT: ColumnSortSpec<CleanupCol> = { keys: ['item', 'held', 'where', 'why'], initial: null, natural: namesUpNumbersDown<CleanupCol>(['item', 'where', 'why']) }

/** One group of rows as a table: the safe ones, or the worth-keeping ones. */
function CleanupTable({
  rows,
  verdict,
  testId,
  tierOf,
  onOpenLoot,
  overrides,
  onSetItemCount
}: {
  rows: readonly CleanupRow[]
  verdict: 'safe' | 'keep'
  testId: string
  tierOf: (reward: string | undefined) => number | undefined
  onOpenLoot?: (item: string) => void
  overrides: Readonly<Record<string, ItemCountOverride>>
  onSetItemCount: SetItemCount
}): JSX.Element {
  const sort = useColumnSort(TABLE_SORT_KEYS.skyCleanup, CLEANUP_SORT)
  const sorted = useMemo(() => {
    const value = (row: CleanupRow, key: CleanupCol): SortValue =>
      key === 'item' ? row.name : key === 'held' ? row.quantity : key === 'where' ? locationsLine(row.locations) : verdict === 'keep' ? keepReasonLine(row) : safeReasonLine(row)
    return sortByColumn(rows, sort.sort, value, (row) => row.name)
  }, [rows, sort.sort, verdict])
  return (
    <Table size="small" data-testid={testId}>
      <TableHead>
        <TableRow>
          <SortHeadCell col="item" state={sort} testid="posky-cleanup-sort-item">
            Item
          </SortHeadCell>
          <SortHeadCell col="held" state={sort} testid="posky-cleanup-sort-held">
            Held
          </SortHeadCell>
          <SortHeadCell col="where" state={sort} testid="posky-cleanup-sort-where">
            Where
          </SortHeadCell>
          <SortHeadCell col="why" state={sort} testid="posky-cleanup-sort-why">
            Why
          </SortHeadCell>
        </TableRow>
      </TableHead>
      <TableBody>
        {sorted.map((row) => (
          <CleanupItemRow
            key={row.key}
            row={row}
            verdict={verdict}
            tierOf={tierOf}
            onOpenLoot={onOpenLoot}
            override={overrides[row.key]}
            onSetItemCount={onSetItemCount}
          />
        ))}
      </TableBody>
    </Table>
  )
}

/**
 * THE ITEMS A HAND-SET COUNT TOOK OFF THE TABLE, each as the chip that takes the count back.
 *
 * A row at 0 is not drawn, and the row is where that chip lives, so without this line a 0 typed
 * on the wrong row could not be undone from this tab. Which items are on it is `cleanup.ts`'s.
 */
function HandHiddenLine({
  hidden,
  onSetItemCount
}: {
  hidden: readonly CleanupHandHidden[]
  onSetItemCount: SetItemCount
}): JSX.Element | null {
  if (hidden.length === 0) return null
  return (
    <Stack
      direction="row"
      spacing={1}
      useFlexGap
      data-testid="posky-cleanup-hand-hidden"
      sx={{ alignItems: 'center', flexWrap: 'wrap', mb: 2 }}
    >
      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
        {CLEANUP_HAND_HIDDEN_LEAD}
      </Typography>
      {hidden.map((h) => (
        <OverrideChip
          key={h.key}
          o={h.override}
          label={handHiddenLabel(h)}
          testId="posky-cleanup-hand-hidden-chip"
          onClear={() => onSetItemCount(h.name, null)}
        />
      ))}
    </Stack>
  )
}

/**
 * THE TAB.
 *
 * The dump's locations are read HERE rather than in `PoskyView` on purpose: they decide nothing
 * about which rows exist (that is the turn-in rule and the held counts alone), so the tab's COUNT
 * can be derived without asking main for the sheet, and a player who never opens Cleanup never
 * pays for the read. `useCharacterSheet` re-asks on every `inventory:autoReloaded`, so the places
 * follow the file by themselves — which is the whole reason this tab needs no reload button.
 */
export default function CleanupList({
  quests,
  countSource,
  onCountSource,
  inventoryLoadedAt,
  onOpenLoot,
  itemOverrides,
  setItemCount
}: CleanupListProps): JSX.Element {
  const { sheet } = useCharacterSheet()
  const tiers = useItemTiers()
  const overrides = useMemo(() => itemOverridesByKey(itemOverrides), [itemOverrides])
  const onSetItemCount = useCallback<SetItemCount>(
    (name, count) => {
      void setItemCount(name, count)
    },
    [setItemCount]
  )

  const locations = useMemo(() => dumpLocationsFrom(sheet?.carry.rows), [sheet])
  const rows = useMemo(() => cleanupRowsFor(quests, locations), [quests, locations])
  const { safe, keep } = useMemo(() => groupCleanupRows(rows), [rows])
  const [showKeep, setShowKeep] = useBoolPref(SHOW_KEEP_KEY, false)
  const hidden = useMemo(() => cleanupHandHiddenFor(quests, overrides), [quests, overrides])
  const tierOf = useCallback(
    (reward: string | undefined) => (reward ? observedTierOf(tiers, reward) : undefined),
    [tiers]
  )
  const tableProps = { tierOf, onOpenLoot, overrides, onSetItemCount }

  return (
    <Box
      data-testid="posky-cleanup"
      sx={{ flexGrow: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}
    >
      <Alert severity="warning" data-testid="posky-cleanup-caveat" sx={{ mb: 2 }}>
        {CLEANUP_CAVEAT}
      </Alert>
      <Stack direction="row" spacing={2} useFlexGap sx={{ alignItems: 'center', mb: 2 }}>
        {/* A row zeroed by hand is gone from the table; this is the trace it leaves on the tab. */}
        <OverrideSummaryChip overrides={itemOverrides} hint={CLEANUP_HAND_HINT} />
        <FilterChip label={showKeepLabel(keep.length)} on={showKeep} onChange={setShowKeep} title={CLEANUP_SHOW_KEEP_HINT} disabled={keep.length === 0} testId="posky-cleanup-show-keep" />
        <Box sx={{ flexGrow: 1 }} />
        <InventorySource
          countSource={countSource}
          onCountSource={onCountSource}
          inventoryLoadedAt={inventoryLoadedAt}
        />
      </Stack>
      {/* The take-back chips scroll WITH the list. Above it they had no height limit: 30 zeroed
          items made seven lines of chips and left the list less than one row at the minimum window. */}
      <Box data-testid="posky-cleanup-scroll" sx={{ flexGrow: 1, overflow: 'auto' }}>
        <HandHiddenLine hidden={hidden} onSetItemCount={onSetItemCount} />
        {rows.length === 0 ? (
          <Typography sx={{ color: 'text.secondary' }} data-testid="posky-cleanup-empty">
            Nothing here to destroy - every Sky item you are holding is still wanted by a quest you
            have not turned in.
          </Typography>
        ) : (
          <>
            {safe.length === 0 ? (
              <Typography sx={{ color: 'text.secondary', mb: 1 }} data-testid="posky-cleanup-none-safe">
                {CLEANUP_NONE_SAFE}
              </Typography>
            ) : (
              <>
                <Typography
                  variant="body2"
                  data-testid="posky-cleanup-count"
                  sx={{ color: 'text.secondary', mb: 1 }}
                >
                  {safeCountLine(safe.length)}
                </Typography>
                <CleanupTable rows={safe} verdict="safe" testId="posky-cleanup-safe" {...tableProps} />
              </>
            )}
            {showKeep && keep.length > 0 ? (
              <Box data-testid="posky-cleanup-keep" sx={{ mt: 3 }}>
                <Typography variant="subtitle2" sx={{ color: 'warning.main', mb: 1 }}>
                  {CLEANUP_KEEP_HEADING} ({keep.length})
                </Typography>
                <CleanupTable rows={keep} verdict="keep" testId="posky-cleanup-keep-table" {...tableProps} />
              </Box>
            ) : null}
          </>
        )}
      </Box>
    </Box>
  )
}
