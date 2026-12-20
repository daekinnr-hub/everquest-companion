// gear/VoidMotePanel.tsx — where to spend a void mote (Void-Touched Potential, Void Fragment of the Beyond): the list the
// Void motes tab and the Mote calculator's Best use both draw (VoidMoteView.tsx).
//
// One row per WORN item below +11: what the next tier gains the chosen target, the hours of play
// it would otherwise cost, and where copies come from; above the list, where the motes on hand go
// and what a highlight means; beneath it, why. The ranking and every number are
// `shared/planner/voidMotes.ts` (the supply estimate is
// on each gear row, `itemSupply.ts`); the words are `voidMotePrefs.ts`; this file lays them out.
//
// It reads the same `plannerInventory` join the Gear tab's hover card does (`GearCompareData`), so
// both say one thing about the dump.
//
// IT FILLS ITS HOST (owner, 2026-11-19: as a 216 px box over the Gear tab's table it was a second
// list on a catalog page). The host gives it a height; the list scrolls inside and never grows the
// page. A host that wants it short bounds the box it sits in.

import { type JSX, useMemo } from 'react'
import {
  Box,
  Button,
  Link,
  ListSubheader,
  MenuItem,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography
} from '@mui/material'
import type { ClassAbbr } from '@shared/classCombo'
import { NO_VOID_HELD, type VoidHeld } from '@shared/moteCalcState'
import { BEYOND_STEP, voidHeldText, VOID_STEP } from '@shared/moteCalcText'
import { outputKind } from '@shared/outputs/kinds'
import type { SupplyKind } from '@shared/planner/itemSupply'
import { planSlotLabel } from '@shared/planner/types'
import {
  MOTE_ORDERS,
  MOTE_TARGET_STATS,
  isMoteReady,
  moteAdvice,
  motePlan,
  moteUnranked,
  planMotesOn,
  planTierOf,
  sortMoteAdvice,
  type MoteAdvice,
  type MoteHand,
  type MoteOrder,
  type MotePlanStep,
  type MoteTarget
} from '@shared/planner/voidMotes'
import { segmented } from '../combat/segmented'
import { ItemIcon, ITEM_ICON_DENSE_PX } from '../../lib/ItemIcon'
import { DonorName } from '../planner/PlannerChips'
import type { FitColumn, FitMetrics } from '../../lib/columnFit'
import { TABLE_WIDTH_KEYS } from '../../lib/columnResize'
import { ColumnResizeScope, useColumnWidths } from '../../lib/useColumnResize'
import { useColumnFit } from '../../lib/useColumnFit'
import { FitColGroup, fitTableSx } from '../../lib/FitColGroup'
import type { GearCompareData } from './gearData'
import { useManaSide } from './manaSide'
import {
  MOTE_ORDER_HINT,
  MOTE_ORDER_LABEL,
  MOTE_TARGET_ROLES,
  MOTES_ON_HAND,
  moteChangesText,
  moteEmptyText,
  moteGainHint,
  moteGainText,
  moteGateText,
  moteHand,
  moteHoursText,
  moteHoursTitle,
  moteLegendText,
  motePlanLine,
  motePlanReasons,
  moteSourceText,
  moteSourceTitle,
  moteTargetLabel,
  moteUnrankedText,
  type VoidMotePrefs
} from './voidMotePrefs'
import { namesUpNumbersDown, sortByColumn, TABLE_SORT_KEYS, type SortValue } from '@shared/tableSort'
import { SortHeadCell } from '../../lib/SortHeadCell'
import { useColumnSort, type ColumnSortSpec } from '../../lib/useTableSort'

/** The command, from the registry that owns its spelling (the hover card's rule). */
const INVENTORY_COMMAND = outputKind('inventory').command

/** The Fragment line: the 2026-12-10 patch notes ("Void Fragment of the Beyond now also functions like a Void
 *  Touched Potential, but can also break the Tier 11 barrier"); plans/2026-12-10-patch-check.md row 3. */
const HINT = 'Void-Touched Potential: three a week from raids, each skips a whole tier. A Void Fragment of the Beyond does the same, and also crosses +10 to +11.'

/** One clause per header (the tooltip diet). */
const HEAD: readonly { col: MoteCol; label: string; hint: string; align?: 'right' }[] = [
  { col: 'motes', label: 'Motes', hint: "How many of this week's motes go on this item; a dash means not yet" },
  { col: 'item', label: 'Item', hint: "A worn item and its next tier, or where this week's motes take it" },
  { col: 'slot', label: 'Slot', hint: 'Where your inventory dump says you wear it' },
  { col: 'gain', label: 'Gain', hint: 'What the next tier adds for your target', align: 'right' },
  { col: 'changes', label: 'Next tier', hint: 'Every stat the next tier changes' },
  { col: 'hours', label: 'Saves', hint: 'Hours of play the next tier costs without a void mote', align: 'right' },
  { col: 'source', label: 'Copies come from', hint: 'The easiest listed source, and what prices it' }
]

type MoteCol = 'motes' | 'item' | 'slot' | 'gain' | 'changes' | 'hours' | 'source'
// The rows start in the order the Order pick ranks them; a third click on a column returns to it.
const SORT: ColumnSortSpec<MoteCol> = {
  keys: ['motes', 'item', 'slot', 'gain', 'changes', 'hours', 'source'],
  initial: null,
  natural: namesUpNumbersDown<MoteCol>(['item', 'slot', 'changes', 'source'])
}

/** What each cell shows: the motes landing (a dash unknown), the gain (blank unknown), the texts. */
function moteValue(a: MoteAdvice, k: MoteCol, plan: readonly MotePlanStep[]): SortValue {
  if (k === 'motes') return planMotesOn(plan, a.cell) || (isMoteReady(a) ? 0 : null)
  if (k === 'item') return a.name
  if (k === 'slot') return planSlotLabel(a.cell)
  if (k === 'gain') return a.gain > 0 ? a.gain : null
  if (k === 'changes') return moteChangesText(a)
  return k === 'hours' ? a.hours : moteSourceText(a.supply)
}

/** A raid boss reads loudest: it is the source the owner's order puts first. */
const SOURCE_COLOR: Record<SupplyKind, string> = {
  raid: 'warning.main',
  raidZone: 'warning.light',
  quest: 'info.main',
  crafted: 'text.secondary',
  camp: 'text.secondary',
  unknown: 'text.disabled'
}

/** One line, clipped with an ellipsis at its column's edge (each clipped cell says it all on hover). */
const CELL = { py: 0.25, px: 1, fontSize: 12, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } as const

/**
 * THE COLUMNS FIT THEIR CONTENT (owner, 2026-12-12: "just allow things to increase to maximums if they need
 * to (set some max)"; `lib/columnFit.ts`). The table sized itself automatically until then, and the one
 * wrapping column (Next tier) gave up its room to every one-line column beside it: about 70 px wide, ten
 * lines tall, and "Copies come from" cut at the pane's edge. Now each column is as wide as its header and
 * its widest line over every row, up to its kind's max; Next tier takes what is left, never less than its
 * own fit, and wraps at its " · "; a narrow pane scrolls the table sideways.
 */
const MOTE_IDS: readonly MoteCol[] = ['motes', 'item', 'slot', 'gain', 'changes', 'hours', 'source']
/** `CELL`: 12 px text and 8 px padding a side, header and body alike. */
const MOTE_METRICS: FitMetrics = { size: 12, headSize: 12, headWeight: 500, pad: 16, headPad: 8 }
function moteFit(plan: readonly MotePlanStep[], target: MoteTarget): FitColumn<MoteAdvice>[] {
  const tier = (a: MoteAdvice): string => `+${String(a.tier)}→+${String(planTierOf(plan, a))}`
  return [
    { id: 'motes', label: 'Motes', kind: 'number', sortable: true, cell: (a) => String(planMotesOn(plan, a.cell) || '-') },
    { id: 'item', label: 'Item', kind: 'name', sortable: true, max: 360, extra: ITEM_ICON_DENSE_PX + 18, cell: (a) => [{ text: a.name, weight: 700 }, { text: tier(a), pad: 6 }, { text: 'Cost', pad: 6 }] },
    { id: 'slot', label: 'Slot', kind: 'place', sortable: true, cell: (a) => planSlotLabel(a.cell) },
    { id: 'gain', label: 'Gain', kind: 'number', sortable: true, cell: (a) => moteGainText(a, target) },
    { id: 'changes', label: 'Next tier', kind: 'text', sortable: true, cell: (a) => moteChangesText(a) },
    { id: 'hours', label: 'Saves', kind: 'number', sortable: true, cell: (a) => moteHoursText(a) },
    { id: 'source', label: 'Copies come from', kind: 'place', sortable: true, max: 200, cell: (a) => moteSourceText(a.supply) }
  ]
}

/** How many of one kind there are to spend. */
function HandPick({ label, title, value, onPick, testId }: { label: string; title: string; value: number; onPick: (n: number) => void; testId: string }): JSX.Element {
  return (
    <TextField select size="small" label={label} title={title} value={value} onChange={(e) => onPick(Number(e.target.value))} data-testid={testId} sx={{ width: 108, flexShrink: 0 }}>
      {MOTES_ON_HAND.map((n) => (
        <MenuItem key={n} value={n} dense>
          {n}
        </MenuItem>
      ))}
    </TextField>
  )
}

type HandProps = Pick<ControlsProps, 'motes' | 'setMotes' | 'held'>

/** One press for the inventory export's counts, on a line of its own: drawn while it holds some and the picks differ. */
function OwnHand({ motes, setMotes, held }: HandProps): JSX.Element | null {
  const hand = moteHand(motes, held)
  const most = MOTES_ON_HAND.length - 1
  const own: MoteHand = { touched: Math.min(most, held.touched ?? hand.touched), beyond: Math.min(most, held.beyond ?? hand.beyond) }
  if (own.touched + own.beyond === 0 || (own.touched === hand.touched && own.beyond === hand.beyond)) return null
  return (
    <Box sx={{ px: 0.5, flexShrink: 0 }}>
      <Button size="small" title="Plan with what your inventory export holds" onClick={() => setMotes({ ...motes, onHand: own.touched, beyond: own.beyond })} data-testid="gear-motes-own">
        {`${voidHeldText(held)}: use them`}
      </Button>
    </Box>
  )
}

/** The void motes to spend, by kind. */
function HandPicks({ motes, setMotes, held }: HandProps): JSX.Element {
  const hand = moteHand(motes, held)
  return (
    <>
      <HandPick label="Void-Touched" title={`How many ${VOID_STEP}s you have to spend`} value={hand.touched} onPick={(onHand) => setMotes({ ...motes, onHand })} testId="gear-motes-onhand" />
      <HandPick label="Void Fragments" title={`How many ${BEYOND_STEP} you have to spend`} value={hand.beyond} onPick={(beyond) => setMotes({ ...motes, beyond })} testId="gear-motes-beyond" />
    </>
  )
}

interface ControlsProps {
  motes: VoidMotePrefs
  setMotes: (next: VoidMotePrefs) => void
  /** the void motes the inventory export holds */
  held: VoidHeld
  /** Greyed while there is no list: a pick would change nothing on screen. */
  disabled: boolean
}

/**
 * The picks: how many void motes of each kind there are to spend, what a gain is measured in, and what the list
 * is ranked by. The count stays live with no list: it is a fact about the player, not the rows.
 */
function MoteControls({ motes, setMotes, held, disabled }: ControlsProps): JSX.Element {
  return (
    <>
      <HandPicks motes={motes} setMotes={setMotes} held={held} />
      <TextField
        select
        size="small"
        disabled={disabled}
        label="Gain for"
        value={motes.target}
        data-testid="gear-motes-target"
        title="What a mote should improve: a focus, or one stat"
        onChange={(e) => {
          setMotes({ ...motes, target: e.target.value as MoteTarget })
        }}
        sx={{ minWidth: 140, flexShrink: 0 }}
      >
        <ListSubheader>Focus</ListSubheader>
        {MOTE_TARGET_ROLES.map((t) => (
          <MenuItem key={t} value={t} dense>
            {moteTargetLabel(t)}
          </MenuItem>
        ))}
        <ListSubheader>One stat</ListSubheader>
        {MOTE_TARGET_STATS.map((t) => (
          <MenuItem key={t} value={t} dense>
            {moteTargetLabel(t)}
          </MenuItem>
        ))}
      </TextField>
      <ToggleButtonGroup
        size="small"
        exclusive
        disabled={disabled}
        data-testid="gear-motes-order"
        value={motes.order}
        onChange={(_e: unknown, v: MoteOrder | null) => {
          if (v !== null) setMotes({ ...motes, order: v })
        }}
        sx={segmented('quiet')}
      >
        {MOTE_ORDERS.map((o) => (
          <ToggleButton key={o} value={o} title={MOTE_ORDER_HINT[o]} data-testid={`gear-motes-order-${o}`}>
            {MOTE_ORDER_LABEL[o]}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
    </>
  )
}

interface RowProps {
  advice: MoteAdvice
  /** how many of the week's motes land on this item */
  picks: number
  /** the tier they leave it at; the next one when none do */
  to: number
  target: MoteTarget
  onOpenLoot?: (item: string) => void
  onCost?: (item: MoteItem) => void
}

/** The mote calculator on this row's item. */
function CostLink({ advice, onCost }: Pick<RowProps, 'advice' | 'onCost'>): JSX.Element | null {
  if (onCost === undefined) return null
  return (
    <Link component="button" variant="inherit" onClick={() => onCost({ name: advice.name, tier: advice.tier })} title="What the next tier takes in motes" data-testid="gear-motes-cost" sx={{ flexShrink: 0 }}>
      Cost
    </Link>
  )
}

function MoteRow({ advice, picks, to, target, onOpenLoot, onCost }: RowProps): JSX.Element {
  const changes = moteChangesText(advice)
  const opens = advice.opens === undefined ? '' : `opens the ${advice.opens} socket`
  const pick = picks > 0
  const gate = moteGateText(advice)
  const kind = advice.supply?.kind ?? 'unknown'
  return (
    <TableRow data-testid="gear-motes-row" data-pick={pick ? 'true' : 'false'} data-gate={advice.gate} selected={pick} sx={{ opacity: isMoteReady(advice) || pick ? 1 : 0.6 }}>
      <TableCell title={gate === '' ? undefined : gate} sx={{ ...CELL, color: pick ? 'primary.main' : 'text.disabled', fontWeight: pick ? 700 : 400 }}>
        {pick ? picks : isMoteReady(advice) ? '' : '-'}
      </TableCell>
      <TableCell sx={CELL}>
        <Stack direction="row" spacing={0.75} sx={{ alignItems: 'baseline', minWidth: 0 }}>
          <ItemIcon name={advice.name} size={ITEM_ICON_DENSE_PX} inline />
          <DonorName name={advice.name} onOpen={onOpenLoot} bold={pick} />
          <Box component="span" data-testid="gear-motes-tier" sx={{ color: 'text.secondary', flexShrink: 0 }}>
            +{advice.tier}→+{to}
          </Box>
          <CostLink advice={advice} onCost={onCost} />
        </Stack>
      </TableCell>
      <TableCell sx={{ ...CELL, color: 'text.secondary' }} title={planSlotLabel(advice.cell)}>{planSlotLabel(advice.cell)}</TableCell>
      <TableCell align="right" data-testid="gear-motes-gain" sx={{ ...CELL, color: 'success.light' }}>
        {moteGainText(advice, target)}
      </TableCell>
      {/* Wraps: a jewel moves a dozen stats, and a cut-off list hid the half that decides. */}
      <TableCell data-testid="gear-motes-changes" sx={{ ...CELL, whiteSpace: 'normal', overflow: 'visible', color: 'text.secondary' }}>
        {opens !== '' && (
          <Box component="span" data-testid="gear-motes-opens" sx={{ color: 'primary.main', mr: 0.75 }}>
            {opens}
          </Box>
        )}
        {changes}
      </TableCell>
      <TableCell align="right" data-testid="gear-motes-hours" title={moteHoursTitle(advice)} sx={CELL}>
        {moteHoursText(advice)}
      </TableCell>
      <TableCell data-testid="gear-motes-source" title={moteSourceTitle(advice.supply)} sx={{ ...CELL, color: SOURCE_COLOR[kind] }}>
        {moteSourceText(advice.supply)}
      </TableCell>
    </TableRow>
  )
}

interface ListProps {
  /** the rows, in the order picked */
  list: readonly MoteAdvice[]
  /** the week's plan: always the Recommended one, whatever the order */
  plan: readonly MotePlanStep[]
  motes: VoidMotePrefs
  hand: MoteHand
  classes: readonly ClassAbbr[]
  onOpenLoot?: (item: string) => void
  onCost?: (item: MoteItem) => void
}

/** The table, with the line that says what its highlights mean above it. */
function MoteList({ list, plan, motes, hand, classes, onOpenLoot, onCost }: ListProps): JSX.Element {
  const legend = moteLegendText(motes.order, plan)
  const reasons = motePlanReasons(plan, motes.target, hand)
  const sort = useColumnSort(TABLE_SORT_KEYS.voidMotes, SORT)
  const rows = useMemo(() => sortByColumn(list, sort.sort, (a, k) => moteValue(a, k, plan), (a) => a.name), [list, sort.sort, plan])
  const fitCols = useMemo(() => moteFit(plan, motes.target), [plan, motes.target])
  const widths = useColumnWidths(TABLE_WIDTH_KEYS.voidMotes)
  const fit = useColumnFit(fitCols, list, MOTE_METRICS, widths.user)
  return (
    <>
      {/* What the highlight means, said under every sort (Malkil, 2026-11-23). */}
      {legend !== '' && (
        <Typography variant="caption" data-testid="gear-motes-legend" sx={{ color: 'text.secondary', px: 1, pb: 0.5, flexShrink: 0 }}>
          {legend}
        </Typography>
      )}
      <Box data-testid="gear-motes-list" sx={{ flexGrow: 1, minHeight: 0, overflow: 'auto' }}>
        <ColumnResizeScope widths={widths} cols={fitCols} ids={MOTE_IDS} flex="changes" fit={fit} metrics={MOTE_METRICS} testId="gear-motes">
          <Table size="small" stickyHeader sx={fitTableSx(fit)}>
            <FitColGroup ids={MOTE_IDS} fit={fit} flex="changes" />
            <TableHead>
              <TableRow>
                {HEAD.map((h) => (
                  <SortHeadCell key={h.label} col={h.col} state={sort} title={h.col === 'gain' ? moteGainHint(motes.target, classes) : h.hint} align={h.align} sx={{ ...CELL, color: 'text.secondary' }} testid={`gear-motes-sort-${h.col}`}>
                    {h.label}
                  </SortHeadCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((a) => (
                <MoteRow key={a.cell} advice={a} picks={planMotesOn(plan, a.cell)} to={planTierOf(plan, a)} target={motes.target} onOpenLoot={onOpenLoot} onCost={onCost} />
              ))}
            </TableBody>
          </Table>
        </ColumnResizeScope>
      </Box>
      {/* Why the motes go where they do, one line an item (Malkil, 2026-11-23): outside the scroller,
          so it stays in sight under a long list. */}
      {reasons.length > 0 && (
        <Box data-testid="gear-motes-why" sx={{ px: 1, pt: 0.5, flexShrink: 0, borderTop: 1, borderColor: 'divider' }}>
          {reasons.map((line) => (
            <Typography key={line} variant="caption" component="p" data-testid="gear-motes-why-line" sx={{ color: 'text.secondary', m: 0 }}>
              {line}
            </Typography>
          ))}
        </Box>
      )}
    </>
  )
}

/** The item a row's "Cost" is asked for. */
export interface MoteItem {
  name: string
  tier: number
}

export interface VoidMotePanelProps {
  /** what is worn, and the corpus by key — the hover card's own join */
  compare: GearCompareData
  /** the item data's own read (`useGearIndex`): until it settles no worn item finds its row */
  indexReady: boolean
  indexRefused: boolean
  /** the gear area's class picks, for the focus scores' class gate */
  classes: readonly ClassAbbr[]
  motes: VoidMotePrefs
  setMotes: (next: VoidMotePrefs) => void
  /** the void motes the inventory export holds */
  held?: VoidHeld
  onOpenLoot?: (item: string) => void
  /** a row's "Cost": the mote calculator on that item; no link without it */
  onCost?: (item: MoteItem) => void
}

export default function VoidMotePanel({ compare, indexReady, indexRefused, classes, motes, setMotes, held = NO_VOID_HELD, onOpenLoot, onCost }: VoidMotePanelProps): JSX.Element {
  const { equipped, byKey } = compare
  const hosts = useMemo(() => [...equipped.values()], [equipped])
  const manaStat = useManaSide(classes)
  const { touched, beyond } = moteHand(motes, held)
  const hand = useMemo(() => ({ touched, beyond }), [touched, beyond])
  const opts = useMemo(() => ({ target: motes.target, classes, manaStat, hand }), [motes.target, classes, manaStat, hand])
  const list = useMemo(() => sortMoteAdvice(moteAdvice(hosts, byKey, opts), motes.order), [hosts, byKey, opts, motes.order])
  const plan = useMemo(() => motePlan(hosts, byKey, opts, hand), [hosts, byKey, opts, hand])
  const unranked = useMemo(() => moteUnranked(hosts, byKey), [hosts, byKey])

  return (
    <Box
      data-testid="gear-motes"
      sx={{ display: 'flex', flexDirection: 'column', flexGrow: 1, minHeight: 0, border: 1, borderColor: 'divider', borderRadius: 1 }}
    >
      {/* The row WRAPS: at the minimum window with larger text the two picks ran out of the panel and
          the page scrolled sideways. The plan line takes what is left of the first line (basis 0),
          so in a wide window nothing moves and the picks drop to a second line only when they must. */}
      <Stack direction="row" spacing={1.5} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap', px: 1, py: 0.75, flexShrink: 0, rowGap: 0.75 }}>
        <Typography variant="subtitle2" sx={{ flexShrink: 0 }}>
          Void motes
        </Typography>
        {/* The week's answer first; the list under it is the working. */}
        <Typography
          variant="body2"
          data-testid="gear-motes-plan"
          title={list.length === 0 ? HINT : `${motePlanLine(plan, hand)}. ${HINT}`}
          noWrap
          sx={{ flex: '1 1 0', minWidth: 160 }}
        >
          {list.length === 0 ? 'One lifts a worn item a full tier' : motePlanLine(plan, hand)}
        </Typography>
        <MoteControls motes={motes} setMotes={setMotes} held={held} disabled={list.length === 0} />
      </Stack>
      <OwnHand motes={motes} setMotes={setMotes} held={held} />
      {list.length === 0 ? (
        <Typography variant="body2" data-testid="gear-motes-empty" sx={{ color: 'text.secondary', px: 1, pb: 1 }}>
          {moteEmptyText({
            indexReady,
            indexRefused,
            hasRows: byKey.size > 0,
            inventoryReady: compare.ready,
            hasDump: compare.hasDump,
            unranked: unranked.length,
            command: INVENTORY_COMMAND
          })}
        </Typography>
      ) : (
        <MoteList list={list} plan={plan} motes={motes} hand={hand} classes={classes} onOpenLoot={onOpenLoot} onCost={onCost} />
      )}
      {/* A worn piece with no row in the item data is named, never dropped in silence. */}
      {unranked.length > 0 && (
        <Typography variant="caption" data-testid="gear-motes-unranked" sx={{ color: 'text.secondary', px: 1, py: 0.5, flexShrink: 0 }}>
          {moteUnrankedText(unranked)}
        </Typography>
      )}
    </Box>
  )
}
