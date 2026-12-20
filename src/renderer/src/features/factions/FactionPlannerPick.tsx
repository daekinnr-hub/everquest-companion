// factions/FactionPlannerPick.tsx — the Faction Planner's two pickers, "Raise [Faction] by [Quest or mob]" (owner,
// 2026-12-07: "I should be able to change the faction, quest/mob from the 2 drop downs, i only see 1"; the approved
// mockup's "Raise [faction] by [way]"). Drawn under the breadcrumb, over the card.
//
//   Faction        every faction the character can still raise (not at max) that has at least one way, searchable;
//                  a pick plans that faction's best way (the first of its Ways list: fewest repeats)
//   Quest or mob   every way that raises the picked faction, in the Ways list's order (shared/factionWays.ts), each
//                  with its kind, name, raise and repeats to max; a pick plans it
//
// Either pick replaces the planner's target (the `planner` part of the tab's history entry), so the breadcrumb, the
// card and the real quest or mob page below all follow. The ways are the Ways list's own (`waysOf`), over the work
// filters (not the search, which narrows only the list) and the kill filters.

import type { HTMLAttributes, JSX, Key } from 'react'
import { useMemo } from 'react'
import { Autocomplete, Box, Stack, TextField, Typography } from '@mui/material'
import { bareWay, isPlannedWay, plannerBestTarget, plannerFactionOptions, plannerTargetOf, plannerWayOptions, wayOptionWords, type PlannerFactionOption, type PlannerTarget } from '@shared/factionPlanner'
import type { FactionWay } from '@shared/factionWays'
import { sameFaction } from '@shared/quests/questFactionNames'
import { TagChip } from '../../lib/TagChip'
import type { RowDerived } from './factionDerive'
import type { FactionRowVm } from './useFactionRows'
import type { RaiseContext } from './useFactionKills'
import { useFactionWays, waysOf } from './FactionWaysList'
import { plannableWays } from '@shared/factionLogWays'

/** What MUI hands `renderOption`, with its `any`-typed `key` pinned to what it actually is. */
type OptionProps = HTMLAttributes<HTMLLIElement> & { key: Key }

const small = { fontSize: 13, color: 'text.secondary' } as const

export interface PlannerPickProps {
  target: PlannerTarget
  /** the Factions tab's live rows */
  rows: readonly FactionRowVm[] | null
  /** each row's work after the work filters (not the search) */
  derived: ReadonlyMap<number, RowDerived>
  raise: RaiseContext
  /** each row's kill count after the kill filters; null while the mob catalog loads */
  killCounts: ReadonlyMap<number, number> | null
  onPlan: (t: PlannerTarget) => void
}

const kindChip = (kind: FactionWay['kind']): JSX.Element => (
  <TagChip label={kind} variant="outlined" color={kind === 'quest' ? 'primary' : 'default'} sx={{ mr: 0.75 }} />
)

function FactionOption({ props, o }: { props: HTMLAttributes<HTMLLIElement>; o: PlannerFactionOption }): JSX.Element {
  return (
    <li {...props} data-testid="planner-faction-option">
      <Stack direction="row" spacing={1} sx={{ justifyContent: 'space-between', width: '100%', minWidth: 0 }}>
        <Typography variant="body2" noWrap>
          {o.faction}
        </Typography>
        <Typography variant="caption" sx={{ color: 'text.secondary', whiteSpace: 'nowrap' }}>
          {o.ways === 0 ? 'no way' : `${String(o.ways)} way${o.ways === 1 ? '' : 's'}`}
        </Typography>
      </Stack>
    </li>
  )
}

function WayOption({ props, w }: { props: HTMLAttributes<HTMLLIElement>; w: FactionWay }): JSX.Element {
  return (
    <li {...props} data-testid="planner-way-option" data-kind={w.kind} data-page={w.page}>
      <Stack direction="row" spacing={1} sx={{ justifyContent: 'space-between', alignItems: 'center', width: '100%', minWidth: 0 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', minWidth: 0 }}>
          {kindChip(w.kind)}
          <Typography variant="body2" noWrap>
            {w.name}
          </Typography>
        </Box>
        <Typography variant="caption" sx={{ color: 'success.main', fontWeight: 600, whiteSpace: 'nowrap' }}>
          {wayOptionWords(w)}
        </Typography>
      </Stack>
    </li>
  )
}

/** The row behind `faction` (matched past spelling). */
const rowOf = (rows: readonly FactionRowVm[] | null, faction: string): FactionRowVm | undefined => rows?.find((r) => sameFaction(r.name, faction))

export default function FactionPlannerPick(p: PlannerPickProps): JSX.Element {
  const { target, rows, derived, raise, killCounts, onPlan } = p
  const row = rowOf(rows, target.faction)
  const factions = useMemo(
    () => plannerFactionOptions((rows ?? []).map((r) => ({ name: r.name, toMax: r.toMax, ways: (derived.get(r.id)?.work?.raise.length ?? 0) + (killCounts?.get(r.id) ?? 0) })), target.faction),
    [rows, derived, killCounts, target.faction]
  )
  const ways = useFactionWays({ name: target.faction, toMax: row?.toMax ?? 0, work: row === undefined ? null : (derived.get(row.id)?.work ?? null), raise })
  // a kill only the player's log saw has no wiki page to plan from: the planner offers the wiki's ways
  const wayOpts = useMemo(() => plannerWayOptions(plannableWays(ways), target), [ways, target])
  // both lists always hold the target (plannerFactionOptions / plannerWayOptions keep it); the fallbacks only satisfy the types
  const faction = factions.find((o) => sameFaction(o.faction, target.faction)) ?? { faction: target.faction, ways: 0 }
  const way = wayOpts.find((w) => isPlannedWay(w, target)) ?? bareWay(target)
  const pickFaction = (f: string): void => {
    const r = rowOf(rows, f)
    if (r === undefined) return
    const next = plannerBestTarget(r.name, plannableWays(waysOf({ name: r.name, toMax: r.toMax, work: derived.get(r.id)?.work ?? null, raise })))
    if (next !== undefined) onPlan(next)
  }
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap', rowGap: 1, mb: 1.5 }} data-testid="planner-pick">
      <Typography sx={small}>Raise</Typography>
      <Autocomplete
        size="small"
        autoHighlight
        openOnFocus
        disableClearable
        options={factions}
        value={faction}
        isOptionEqualToValue={(a, b) => a.faction === b.faction}
        getOptionLabel={(o) => o.faction}
        onChange={(_e, next: PlannerFactionOption) => {
          if (!sameFaction(next.faction, target.faction)) pickFaction(next.faction)
        }}
        renderOption={(props: OptionProps, o) => {
          const { key, ...rest } = props
          return <FactionOption key={key} props={rest} o={o} />
        }}
        noOptionsText="No faction matches."
        sx={{ width: 300 }}
        renderInput={(params) => (
          <TextField {...params} label="Faction" placeholder="Find a faction…" slotProps={{ ...params.slotProps, htmlInput: { ...params.slotProps.htmlInput, 'data-testid': 'planner-faction' } }} />
        )}
      />
      <Typography sx={small}>by</Typography>
      <Autocomplete
        size="small"
        autoHighlight
        openOnFocus
        disableClearable
        options={wayOpts}
        value={way}
        isOptionEqualToValue={(a, b) => isPlannedWay(a, b)}
        getOptionLabel={(w) => w.name}
        onChange={(_e, next: FactionWay) => {
          if (!isPlannedWay(next, target)) onPlan(plannerTargetOf(target.faction, next))
        }}
        renderOption={(props: OptionProps, w) => {
          const { key, ...rest } = props
          return <WayOption key={key} props={rest} w={w} />
        }}
        noOptionsText="No quest or mob matches."
        sx={{ width: 420 }}
        renderInput={(params) => (
          <TextField
            {...params}
            label="Quest or mob"
            placeholder="Find a quest or mob…"
            slotProps={{
              ...params.slotProps,
              input: { ...params.slotProps.input, startAdornment: kindChip(target.kind) },
              htmlInput: { ...params.slotProps.htmlInput, 'data-testid': 'planner-way' }
            }}
          />
        )}
      />
      <Typography sx={{ ...small, color: 'success.main', fontWeight: 600 }} data-testid="planner-way-words">
        {wayOptionWords(way)}
      </Typography>
    </Stack>
  )
}
