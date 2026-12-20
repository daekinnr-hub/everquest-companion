// maps/MapZoneAdviceBar — the controls over the "Where to level" table: level, goal, search, fit.
//
// Owner (2026-09-12): *"need filters/search/sort"*. The sort is the table header's; everything
// else is here, in the Gear bar's idiom, so a reader who knows the Gear tab knows this one.
//
// TWO CONTROLS THAT LOOK DIFFERENT BECAUSE THEY BEHAVE DIFFERENTLY. The first cut drew the goal
// and the fit filter as two rows of identical chips, and the owner could not tell that one row was
// exclusive and the other pick-and-choose: *"it was not obvious that on level, a reach, easy,
// deadly were all clickable but the first three are mutually exclusive. Maybe it needs to be a
// drop down selection list like the classes is"*. So the goal is a SELECT - the one-of-N control,
// the Exaltations bar's "Group by" - and the fit filter is the classes picker itself
// (`ChipMultiSelect`), whose empty state says ALL out loud.
//
// THE LEVEL IS A FIELD, SEEDED WITH YOURS. The first cut typed it and started at 20, on the
// argument that half the reason anybody opens this list is to plan for someone ELSE - the level
// you will be next week, the friend, the alt. The owner's first question was why it was not his
// level (2026-09-14). So the view seeds it with the stated level and the field stays editable:
// planning for someone else is one edit away instead of everyone retyping their own number.
// `DEFAULT_QUERY.level` is therefore EMPTY - "nothing stated yet", which the empty-table text
// already explains - and the view, not this bar, is where the seed comes from.

import type { JSX } from 'react'
import { MenuItem, Stack, TextField, Typography } from '@mui/material'
import { moteGradeCap, type ZoneGoal } from '@shared/zoneAdvice'
import { GOALS, GOAL_ORDER } from './zoneAdviceUi'
import { EraFilterChip } from '../../components/EraFilterChip'

/** Everything the bar edits, as one object so the view holds one state and the bar one prop. */
export interface AdviceQuery {
  /** the level as typed - kept as text so an emptied field is empty rather than NaN */
  level: string
  goal: ZoneGoal
  search: string
}

export const DEFAULT_QUERY: AdviceQuery = { level: '', goal: 'exp', search: '' }

export default function MapZoneAdviceBar({
  query,
  onChange,
  count,
  levelCap
}: {
  query: AdviceQuery
  onChange: (next: AdviceQuery) => void
  /** rows on screen after every filter, for the count at the right */
  count: number
  /** the highest level the picker takes (today's cap) */
  levelCap: number
}): JSX.Element {
  const level = Number.parseInt(query.level, 10)
  return (
    <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap', mb: 1 }}>
      <TextField
        size="small"
        label="Level"
        value={query.level}
        onChange={(e) => {
          const typed = e.target.value.replace(/\D/g, '').slice(0, 2)
          onChange({ ...query, level: Number.parseInt(typed, 10) > levelCap ? String(levelCap) : typed })
        }}
        title={`Up to ${String(levelCap)}, today's level cap`}
        slotProps={{ htmlInput: { 'data-testid': 'zone-advice-level', inputMode: 'numeric' } }}
        sx={{ width: 80 }}
      />
      <TextField
        size="small"
        label="Search zones"
        value={query.search}
        data-testid="zone-advice-search"
        onChange={(e) => {
          onChange({ ...query, search: e.target.value })
        }}
        sx={{ minWidth: 160 }}
      />
      <TextField
        select
        size="small"
        label="Goal"
        value={query.goal}
        title={GOALS[query.goal].hint}
        onChange={(e) => {
          onChange({ ...query, goal: e.target.value as ZoneGoal })
        }}
        slotProps={{ htmlInput: { 'data-testid': 'zone-advice-goal' } }}
        sx={{ minWidth: 150 }}
      >
        {GOAL_ORDER.map((g) => (
          <MenuItem key={g} value={g} title={GOALS[g].hint} data-testid={`zone-advice-goal-${g}`}>
            {GOALS[g].label}
          </MenuItem>
        ))}
      </TextField>
      {/* Zones of the expansions ticked; the base game may be unticked here (owner, 2026-12-09: "If only
          one is toggled on, it will show zones only from that set"). */}
      <EraFilterChip tab="advice" later={false} />
      {Number.isFinite(level) && level > 0 && query.goal !== 'wish' && (
        <Typography variant="caption" sx={{ color: 'text.disabled' }}>
          {`motes cap at grade ${String(moteGradeCap(level))}`}
        </Typography>
      )}
      <Typography variant="caption" sx={{ color: 'text.disabled', ml: 'auto' }} data-testid="zone-advice-count">
        {`${String(count)} zones`}
      </Typography>
    </Stack>
  )
}
