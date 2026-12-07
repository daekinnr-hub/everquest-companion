// pets/PetsPlan.tsx: "Best gear from your storage": your slot count filled by the pet's own
// score (Damage or Tank, shared/pets/petScore.ts), each pick against what the pet wears now, what
// to take out, the give order, and the proc swaps a pet weapon needs (best for the pet first,
// shared/pets/petProcWorth.ts, the same order as the Exaltations proc card).

import { useMemo, type JSX } from 'react'
import { Box, Checkbox, FormControlLabel, Paper, Stack, Switch, Table, TableBody, TableCell, TableHead, TableRow, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material'
import { goodBadVar } from '@shared/goodBad'
import type { PetMode } from '@shared/pets/petScore'
import { placedOfPicks, planValue } from '@shared/pets/petPlan'
import { planIsCurrent, planRows, procSwaps, takeOuts, type PlanRow, type ProcSwap } from '@shared/pets/petPlanView'
import { placeText } from '@shared/pets/petPlan'
import { worthWords, type ProcWorthOf } from '@shared/pets/petProcWorth'
import { namesUpNumbersDown, sortByColumn, TABLE_SORT_KEYS, type SortValue } from '@shared/tableSort'
import { useColumnSort, type ColumnSortSpec } from '../../lib/useTableSort'
import { SortHeadCell } from '../../lib/SortHeadCell'
import { Tooltip } from '../../lib/Tooltip'
import { CopyPlace, ItemCell, PetCheck } from './petsBits'
import { ExaltLink } from './PetExaltationsProcs'
import { usePetProcScale, useProcWorth } from './PetExaltationsData'
import { usePetPlan } from './usePetPlan'
import type { PetsData } from './usePets'

type PlanCol = 'order' | 'slot' | 'item' | 'from' | 'score' | 'vs' | 'todo'
const PLAN_SORT: ColumnSortSpec<PlanCol> = { keys: ['order', 'slot', 'item', 'from', 'score', 'vs', 'todo'], initial: null, natural: namesUpNumbersDown<PlanCol>(['slot', 'item', 'from', 'todo', 'order']) }
const planValueOf = (r: PlanRow, k: PlanCol): SortValue =>
  k === 'order' ? r.order : k === 'slot' ? r.pick.slot : k === 'item' ? r.pick.cand.label : k === 'from' ? r.pick.cand.where : k === 'score' ? r.score : k === 'vs' ? r.vsNow : r.todo

const SCORE_TIP: Record<PetMode, string> = {
  damage: 'Damage per pet round over a bare pet: weapon ratio, haste, STR, ATK, DEX',
  tank: 'Tank points: AC, HP, STA, AGI and resists'
}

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

function PlanTable({ rows, outs, petLevel }: { rows: PlanRow[]; outs: ReturnType<typeof takeOuts>; petLevel: number | null }): JSX.Element {
  const sort = useColumnSort(TABLE_SORT_KEYS.petsPlan, PLAN_SORT)
  const shown = useMemo(() => sortByColumn(rows, sort.sort, planValueOf, (r) => r.pick.cand.label), [rows, sort.sort])
  const head = (col: PlanCol, label: string, right = false): JSX.Element => (
    <SortHeadCell col={col} state={sort} align={right ? 'right' : 'left'} testid={`pets-plan-sort-${col}`}>{label}</SortHeadCell>
  )
  return (
    <Box sx={{ overflowX: 'auto' }}>
      <Table size="small" data-testid="pets-plan">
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
              <TableCell sx={{ color: TODO_COLOR[r.todo] }}>{r.todo}</TableCell>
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
          {s.gems.length === 0 ? (
            <Typography variant="caption" color="text.secondary">None in your storage.</Typography>
          ) : (
            s.gems.map((g) => (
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
  const gemNames = useMemo(() => [...new Set(d.gems.map((g) => g.effect))].sort(), [d.gems])
  const worthOf = useProcWorth(gemNames, usePetProcScale(d, view.placed))
  const swaps = useMemo(() => procSwaps(view.picks, d.gems, petLevel, worthOf), [view.picks, d.gems, petLevel, worthOf])
  return (
    <Paper variant="outlined" sx={{ p: 2 }} data-testid="pets-best">
      <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>Best gear from your storage</Typography>
      <Stack direction="row" sx={{ gap: 2, alignItems: 'center', flexWrap: 'wrap', my: 1 }}>
        <ToggleButtonGroup size="small" exclusive value={d.mode} onChange={(_, v: PetMode | null) => v && d.setMode(v)}>
          <ToggleButton value="damage" data-testid="pets-mode-damage">Damage</ToggleButton>
          <ToggleButton value="tank" data-testid="pets-mode-tank">Tank</ToggleButton>
        </ToggleButtonGroup>
        <FormControlLabel control={<Switch size="small" checked={d.includeWorn} onChange={(e) => d.setIncludeWorn(e.target.checked)} data-testid="pets-include-worn" />} label="Include what I wear" />
        <Tooltip title={MEASURED_DW_TIP}>
          <FormControlLabel control={<Checkbox size="small" checked={d.measuredDw} onChange={(e) => d.setMeasuredDw(e.target.checked)} data-testid="pets-measured-dw" />} label="Use measured off-hand swings instead" />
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
        <PlanTable rows={view.rows} outs={view.outs} petLevel={petLevel} />
      )}
      <ProcSwaps swaps={swaps} worthOf={worthOf} />
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1.5 }}>
        Give the Primary weapon first, then the Secondary, or the pet will not dual wield. One item per slot: with two, the pet wears the higher AC. Then type <PetCheck />.
      </Typography>
    </Paper>
  )
}
