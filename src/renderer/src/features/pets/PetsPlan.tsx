// pets/PetsPlan.tsx: "Best gear from your storage": your slot count filled by the pet's own
// score (Damage or Tank, shared/pets/petScore.ts), each pick against what the pet wears now, what
// to take out, the give order, and the proc swaps a pet weapon needs (best for the pet first,
// shared/pets/petProcWorth.ts, the same order as the Exaltations proc card).

import { useMemo, type JSX } from 'react'
import { Box, FormControlLabel, Paper, Stack, Switch, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material'
import { goodBadVar } from '@shared/goodBad'
import { placedOfPicks, planValue } from '@shared/pets/petPlan'
import { planIsCurrent, planRows, procSwaps, takeOuts, type PlanRow, type ProcSwap } from '@shared/pets/petPlanView'
import { placeText } from '@shared/pets/petPlan'
import { actionSentence } from '@shared/owned'
import { worthWords, type ProcWorthOf } from '@shared/pets/petProcWorth'
import { namesUpNumbersDown, sortByColumn, TABLE_SORT_KEYS, type SortValue } from '@shared/tableSort'
import { FilterChip } from '../../components/FilterChip'
import { useColumnSort, type ColumnSortSpec } from '../../lib/useTableSort'
import { SortHeadCell } from '../../lib/SortHeadCell'
import { Tooltip } from '../../lib/Tooltip'
import { CopyPlace, ItemCell, PetCheck, PetModeToggle, SCORE_TIP } from './petsBits'
import { ExaltLink } from './PetExaltationsProcs'
import { usePetProcScale, useProcWorth } from './PetExaltationsData'
import { usePetPlan } from './usePetPlan'
import { MUI_TABLE_METRICS, type FitColumn, type FitWidths } from '../../lib/columnFit'
import { TABLE_WIDTH_KEYS } from '../../lib/columnResize'
import { ColumnResizeScope, useColumnWidths, type ColumnWidths } from '../../lib/useColumnResize'
import { useColumnFit } from '../../lib/useColumnFit'
import { FitColGroup, fitTableSx } from '../../lib/FitColGroup'
import type { PetsData } from './usePets'

type PlanCol = 'order' | 'slot' | 'item' | 'from' | 'score' | 'vs' | 'todo'
const PLAN_SORT: ColumnSortSpec<PlanCol> = { keys: ['order', 'slot', 'item', 'from', 'score', 'vs', 'todo'], initial: null, natural: namesUpNumbersDown<PlanCol>(['slot', 'item', 'from', 'todo', 'order']) }
const planValueOf = (r: PlanRow, k: PlanCol): SortValue =>
  k === 'order' ? r.order : k === 'slot' ? r.pick.slot : k === 'item' ? r.pick.cand.label : k === 'from' ? r.pick.cand.where : k === 'score' ? r.score : k === 'vs' ? r.vsNow : r.todo

function Big({ label, value, color, testid }: { label: string; value: string; color?: string; testid: string }): JSX.Element {
  return (
    <Box>
      <Typography variant="caption" color="text.secondary">{label}</Typography>
      <Typography sx={{ fontSize: 26, fontWeight: 700, fontVariantNumeric: 'tabular-nums', color }} data-testid={testid}>{value}</Typography>
    </Box>
  )
}

/** Owner, 2026-12-06: the guide by default, so an updated guide is followed; the logs' measure on request. */
const MEASURED_DW_TIP = "Off hand: the Pet Guide's Dual Wield % by default. Ticked, it uses how often pets really swung the off hand in logs instead. Pet facts shows both."

const signed = (n: number): string => `${n >= 0 ? '+' : ''}${String(Math.round(n))}`
/** Gains and losses in the good / bad colours (blue / orange with Colorblind-friendly colours on). */
const LOSS = goodBadVar('bad', '#f2665c')
const TODO_COLOR: Record<PlanRow['todo'], string> = { Keep: 'text.secondary', 'Swap in': 'success.main', Add: 'success.main' }

/**
 * THE COLUMNS FIT THEIR CONTENT (owner, 2026-12-12: "just allow things to increase to maximums if they need
 * to (set some max)"; `lib/columnFit.ts`): the table sized itself in a half-width card, and its headers went
 * to three lines ("Give / the / pet") and its names to one word a line. Now each column is as wide as its
 * header and its widest cell, up to its kind's max; the item name takes what is left. The card beside
 * Your pets steps below it when the two do not fit side by side (PetsView, `planCardPx`).
 */
const PLAN_IDS: readonly PlanCol[] = ['order', 'slot', 'item', 'from', 'score', 'vs', 'todo']
const PLAN_FIT: readonly FitColumn<PlanRow>[] = [
  { id: 'order', label: 'Pet slot', kind: 'number', sortable: true, cell: (r) => String(r.order) },
  { id: 'slot', label: 'Wears', kind: 'place', sortable: true, cell: (r) => r.pick.slot },
  { id: 'item', label: 'Give the pet', kind: 'name', sortable: true, cell: (r) => r.pick.cand.label },
  { id: 'from', label: 'From', kind: 'place', sortable: true, cell: (r) => (r.pick.cand.onPet ? 'On pet' : r.pick.cand.where) },
  { id: 'score', label: 'Score', kind: 'number', sortable: true, cell: (r) => String(Math.round(r.score)) },
  { id: 'vs', label: 'vs now', kind: 'number', sortable: true, cell: (r) => (r.vsNow === null ? '' : signed(r.vsNow)) },
  { id: 'todo', label: 'Do', kind: 'text', sortable: true, cell: (r) => (r.todo === 'Keep' ? 'Take out' : r.todo) }
]
/** The plan card's padding (16 a side) and border: what it adds to its table. */
const CARD_PX = 34
/** The width the Best gear card wants: its table's columns, or the card's controls when there is no table. */
export const planCardPx = (fit: FitWidths): number => Math.max(460, fit.total + CARD_PX)

function PlanTable({ rows, outs, petLevel, fit, widths }: { rows: PlanRow[]; outs: ReturnType<typeof takeOuts>; petLevel: number | null; fit: FitWidths; widths: ColumnWidths }): JSX.Element {
  const sort = useColumnSort(TABLE_SORT_KEYS.petsPlan, PLAN_SORT)
  const shown = useMemo(() => sortByColumn(rows, sort.sort, planValueOf, (r) => r.pick.cand.label), [rows, sort.sort])
  const head = (col: PlanCol, label: string, right = false): JSX.Element => (
    <SortHeadCell col={col} state={sort} align={right ? 'right' : 'left'} testid={`pets-plan-sort-${col}`}>{label}</SortHeadCell>
  )
  return (
    <Box sx={{ overflowX: 'auto' }}>
      <ColumnResizeScope widths={widths} cols={PLAN_FIT} ids={PLAN_IDS} flex="item" fit={fit} testId="pets-plan">
        <Table size="small" data-testid="pets-plan" sx={fitTableSx(fit)}>
          <FitColGroup ids={PLAN_IDS} fit={fit} flex="item" />
          <TableHead>
            <TableRow>{head('order', 'Pet slot', true)}{head('slot', 'Wears')}{head('item', 'Give the pet')}{head('from', 'From')}{head('score', 'Score', true)}{head('vs', 'vs now', true)}{head('todo', 'Do')}</TableRow>
          </TableHead>
          <TableBody>
            {shown.map((r) => (
              <TableRow key={r.pick.cand.id} data-testid="pets-plan-row">
                <TableCell align="right" sx={{ color: 'text.secondary' }}>{r.order}</TableCell>
                <TableCell sx={{ color: 'text.secondary' }}>{r.pick.slot}</TableCell>
                <TableCell><ItemCell cand={r.pick.cand} label={r.pick.cand.label} petLevel={petLevel} /></TableCell>
                <TableCell>{r.pick.cand.onPet ? <Typography variant="body2" color="text.secondary">On pet</Typography> : <CopyPlace label={r.pick.cand.label} where={r.pick.cand.where} />}</TableCell>
                <TableCell align="right">{Math.round(r.score)}</TableCell>
                <TableCell align="right" sx={{ color: r.vsNow === null ? undefined : r.vsNow >= 0 ? 'success.main' : LOSS }}>{r.vsNow === null ? '' : signed(r.vsNow)}</TableCell>
                <TableCell sx={{ color: TODO_COLOR[r.todo] }}>
                  {r.todo}
                  {r.pick.cand.note && (
                    <Tooltip title={r.pick.cand.note.why}>
                      <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }} data-testid="pets-plan-take-out">{actionSentence(r.pick.cand.note)}</Typography>
                    </Tooltip>
                  )}
                </TableCell>
              </TableRow>
            ))}
            {outs.map((w) => (
              <TableRow key={`out:${w.slotWord}:${w.label}`} sx={{ opacity: 0.75 }} data-testid="pets-plan-out">
                <TableCell />
                <TableCell sx={{ color: 'text.secondary' }}>{w.slotWord}</TableCell>
                <TableCell><ItemCell cand={w.candidate} label={w.label} petLevel={petLevel} /></TableCell>
                <TableCell sx={{ color: 'text.secondary' }}>On pet</TableCell>
                <TableCell />
                <TableCell />
                <TableCell sx={{ color: LOSS }}>Take out</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </ColumnResizeScope>
    </Box>
  )
}

function ProcSwaps({ swaps, worthOf }: { swaps: ProcSwap[]; worthOf: ProcWorthOf }): JSX.Element | null {
  if (swaps.length === 0) return null
  return (
    <Box sx={{ mt: 1.5, border: '1px solid rgba(224,169,74,.5)', borderRadius: 2, p: 1.25 }} data-testid="pets-proc-swaps">
      {swaps.map((s) => (
        <Box key={s.slot} sx={{ mb: 0.5 }}>
          <Typography variant="body2">{`${s.weapon}: its proc ${s.proc} needs level ${String(s.needs)}. Proc Exaltations you own that the pet can fire, best for the pet first:`}</Typography>
          {s.exaltations.length === 0 ? (
            <Typography variant="caption" color="text.secondary">None in your storage.</Typography>
          ) : (
            s.exaltations.map((g) => (
              <Typography key={`${g.name}:${g.location}`} variant="caption" sx={{ display: 'block' }}>
                {`${g.name}${g.copies > 1 ? ` x${String(g.copies)}` : ''} (${g.effect}${worthWords(worthOf(g.effect))}${g.reqLevel === undefined ? '' : `, level ${String(g.reqLevel)}`}) `}
                <CopyPlace label={`${g.name} (Exaltation)`} where={placeText(g)} />
                {g.inUse ? '  in use there' : ''}
              </Typography>
            ))
          )}
        </Box>
      ))}
      <ExaltLink />
    </Box>
  )
}

export function PetsPlan({ d }: { d: PetsData }): JSX.Element {
  const { ctx, rule, petLevel } = d.setup
  const { current, picks, slots: n } = usePetPlan(d)
  const view = useMemo(() => {
    const rows = planRows(picks, d.worn, { mode: d.mode, ctx, rule })
    const outs = d.gear ? takeOuts(picks, d.worn) : []
    return {
      rows,
      outs,
      same: d.gear !== null && planIsCurrent(rows, outs),
      now: planValue(current, d.mode, ctx),
      plan: planValue(picks, d.mode, ctx),
      picks,
      placed: placedOfPicks(picks)
    }
  }, [current, picks, d.worn, d.mode, d.gear, ctx, rule])
  const exaltationNames = useMemo(() => [...new Set(d.exaltations.map((g) => g.effect))].sort(), [d.exaltations])
  const worthOf = useProcWorth(exaltationNames, usePetProcScale(d, view.placed))
  const swaps = useMemo(() => procSwaps(view.picks, d.exaltations, petLevel, worthOf), [view.picks, d.exaltations, petLevel, worthOf])
  const widths = useColumnWidths(TABLE_WIDTH_KEYS.petsPlan)
  const fit = useColumnFit(PLAN_FIT, view.rows, MUI_TABLE_METRICS, widths.user)
  return (
    // Beside Your pets while both fit, below it when they do not (PetsView's flex row wraps it).
    <Paper variant="outlined" sx={{ p: 2, flex: `1 1 ${String(planCardPx(fit))}px`, minWidth: 0 }} data-testid="pets-best">
      <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>Best gear from your storage</Typography>
      <Stack direction="row" sx={{ gap: 2, alignItems: 'center', flexWrap: 'wrap', my: 1 }}>
        <PetModeToggle mode={d.mode} onMode={d.setMode} testId="pets-mode" />
        <FilterChip label="Include what I wear" on={d.includeWorn} onChange={d.setIncludeWorn} testId="pets-include-worn" />
        <Tooltip title={MEASURED_DW_TIP}>
          <FormControlLabel control={<Switch size="small" checked={d.measuredDw} onChange={(e) => d.setMeasuredDw(e.target.checked)} data-testid="pets-measured-dw" />} label="Use measured off-hand swings instead" />
        </Tooltip>
      </Stack>
      <Tooltip title={SCORE_TIP[d.mode]}>
        <Stack direction="row" sx={{ gap: 4, flexWrap: 'wrap', mb: 1, width: 'fit-content' }}>
          <Big label="Now" value={String(Math.round(view.now))} testid="pets-score-now" />
          <Big label={`With these ${String(n)}`} value={String(Math.round(view.plan))} color="success.main" testid="pets-score-plan" />
          <Big label="Change" value={signed(view.plan - view.now)} color="#d9b25f" testid="pets-score-change" />
        </Stack>
      </Tooltip>
      {view.same ? (
        <Typography variant="body2" sx={{ color: 'success.main' }} data-testid="pets-plan-best">Your pet&apos;s gear is already the best from your storage.</Typography>
      ) : (
        <PlanTable rows={view.rows} outs={view.outs} petLevel={petLevel} fit={fit} widths={widths} />
      )}
      <ProcSwaps swaps={swaps} worthOf={worthOf} />
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1.5 }}>
        Give the Primary weapon first, then the Secondary, or the pet will not dual wield. One item per slot: with two, the pet wears the higher AC. Then type <PetCheck />.
      </Typography>
    </Paper>
  )
}
