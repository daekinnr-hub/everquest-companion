// leveling/guide/GuideFilters.tsx — "Best only" (only each range's fastest zone), the player's
// minimums for the heatmap (owner, 2026-11-28: time
// in zone any / 5 / 10 / 15 min, levels gained any / 0.5 / 1 / 2 / 3; no fixed floor; 2026-11-29:
// Major Potential looted any / 3 / 5 / 10, default 3) and, over the
// player's own log, how levels/hr are shown: base rate or as recorded.

import type { JSX } from 'react'
import { MenuItem, Stack, TextField } from '@mui/material'
import {
  LEVEL_RATES,
  MIN_DROPS_CHOICES,
  MIN_LEVELS_CHOICES,
  MIN_MINUTES_CHOICES,
  type GuidePrefs,
  type LevelRate
} from '@shared/levelingGuide'
import { FilterChip } from '../../../components/FilterChip'

const RATE_LABEL: Record<LevelRate, string> = {
  base: 'base rate (reincarnation penalty and XP events removed)',
  raw: 'as recorded',
  next: 'my next climb (its reincarnation penalty)'
}

function Pick<T extends string | number>(props: {
  label: string
  value: T
  choices: readonly T[]
  text: (v: T) => string
  onPick: (v: T) => void
  testId: string
  width: number
}): JSX.Element {
  return (
    <TextField
      select
      size="small"
      label={props.label}
      value={props.value}
      onChange={(e) => {
        // MUI hands back the MenuItem's own value, a number here: compare as text on both sides, or no
        // number ever matches and the pick is dropped (owner, 2026-11-29: "the drop down closes but the
        // value never changes")
        const picked = e.target.value as string | number
        const v = props.choices.find((c) => String(c) === String(picked))
        if (v !== undefined) props.onPick(v)
      }}
      sx={{ width: props.width }}
      slotProps={{ htmlInput: { 'data-testid': props.testId } }}
    >
      {props.choices.map((c) => (
        <MenuItem key={String(c)} value={c}>
          {props.text(c)}
        </MenuItem>
      ))}
    </TextField>
  )
}

export default function GuideFilters({
  prefs,
  set,
  mine
}: {
  prefs: GuidePrefs
  set: (patch: Partial<GuidePrefs>) => void
  /** the player's own log is shown (the developer's route is already at base rate) */
  mine: boolean
}): JSX.Element {
  return (
    <Stack direction="row" spacing={1.5} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
      {/* The path alone (owner, 2026-11-28: "hide worse or hide not as good ... so i can focus on the
          leveling path only"): each range keeps only its fastest zone, by the view's own rate. */}
      <FilterChip
        label="Best only"
        on={prefs.bestOnly}
        onChange={(bestOnly) => {
          set({ bestOnly })
        }}
        title="Hide every zone that is not the fastest in its level range (with Show 2nd and 3rd best on, those stay too)"
        testId="guide-best-only"
      />
      {/* the runners-up (owner, 2026-11-29: "if I don't want to go to new seb it shows me the 2nd and
          3rd runner up"): same ranking and minimums as the star; Best only keeps them too */}
      <FilterChip
        label="Show 2nd and 3rd best"
        on={prefs.alternates}
        onChange={(alternates) => {
          set({ alternates })
        }}
        title="Mark the 2nd and 3rd fastest zone in each level range, for when you would rather not go to the best one. Best only keeps them on screen too."
        testId="guide-alternates"
      />
      <Pick
        label="Time in zone"
        value={prefs.minMinutes}
        choices={MIN_MINUTES_CHOICES}
        text={(m) => (m === 0 ? 'any' : `${String(m)}+ min`)}
        onPick={(m) => {
          set({ minMinutes: m })
        }}
        testId="guide-min-minutes"
        width={130}
      />
      {prefs.view === 'levels' && (
        <Pick
          label="Levels gained"
          value={prefs.minLevels}
          choices={MIN_LEVELS_CHOICES}
          text={(l) => (l === 0 ? 'any' : `${String(l)}+`)}
          onPick={(l) => {
            set({ minLevels: l })
          }}
          testId="guide-min-levels"
          width={130}
        />
      )}
      {/* a range is not won on two motes (owner, 2026-11-29: Permafrost Caverns on 2 in 8 min) */}
      {prefs.view === 'potential' && (
        <Pick
          label="Potential looted"
          value={prefs.minDrops}
          choices={MIN_DROPS_CHOICES}
          text={(n) => (n === 0 ? 'any' : `${String(n)}+`)}
          onPick={(n) => {
            set({ minDrops: n })
          }}
          testId="guide-min-drops"
          width={150}
        />
      )}
      {mine && prefs.view === 'levels' && (
        <Pick
          label="Show levels/hr as"
          value={prefs.rate}
          choices={LEVEL_RATES}
          text={(r) => RATE_LABEL[r]}
          onPick={(r) => {
            set({ rate: r })
          }}
          testId="guide-rate"
          width={360}
        />
      )}
    </Stack>
  )
}
