// plan/PlanHiddenLine.tsx — WHAT THE PLAN LEAVES OUT, SAID UNDER ITS BLURB (owner, 2026-12-15: "we need to make sure
// nothing is ever hidden if we don't have a filter to bring it back"; AGENTS.md "UI conventions"). The Deity chip and
// what it keeps out, then what the Era chip keeps out: "N hidden: not out yet or undated · Show" (its "Also show what
// is not out yet" row) and "N hidden: left out by the Era chip · Show" (Show ticks every release, review 2026-12-16).
// Drawn on a row of its own, where the header's one `nowrap` row has no room.
// Relative imports, no hooks: the unit tests draw it (`tests/planEraHidden.test.mts`). The chip's state is `planData.ts usePlanDeity`.

import type { JSX } from 'react'
import { Stack } from '@mui/material'
import { deityLabel } from '../../../../shared/planner/deity'
import type { PlanEraHidden } from '../../../../shared/planner/planEraHidden'
import { HiddenByFiltersNote } from '../../components/HiddenByFiltersNote'
import { FilterChip } from '../../components/FilterChip'

/** The Deity chip's state: the log's deity, the stored switch (on by default), and the deity that gates. */
export interface PlanDeity {
  known: string | null
  on: boolean
  setOn: (v: boolean) => void
  deity: string | null
}

/** While the log states a deity, a "Deity: X" chip that turns the rule off and on, and how many items it keeps out. */
function DeityPart({ god, hidden }: { god: PlanDeity; hidden: number }): JSX.Element | null {
  const { known, on, setOn } = god
  if (known === null) return null
  return (
    <>
      <FilterChip
        label={`Deity: ${deityLabel(known)}`}
        on={on}
        onChange={setOn}
        title={on ? 'Hiding items your deity cannot use. Click to show them.' : 'Click to hide items your deity cannot use.'}
        testId="plan-deity-toggle"
      />
      <HiddenByFiltersNote count={on ? hidden : 0} reason={`not for your deity (${deityLabel(known)})`} onShow={() => setOn(false)} testId="plan-deity-hidden" />
    </>
  )
}

export interface PlanHiddenLineProps {
  god: PlanDeity
  deityHidden: number
  era: PlanEraHidden
  /** the Era chip's Current era switch: false lists what is not out yet */
  setEraOnly: (on: boolean) => void
  /** ticks every release on the Era chip (useEraShowAll('plan')) */
  onShowReleases: () => void
}

/** The Deity chip and the counts; nothing at all while the deity is unknown and nothing is hidden. */
export function PlanHiddenLine({ god, deityHidden, era, setEraOnly, onShowReleases }: PlanHiddenLineProps): JSX.Element | null {
  if (god.known === null && era.notOut === 0 && era.releases === 0) return null
  return (
    <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'baseline', flexWrap: 'wrap', rowGap: 0.5, mb: 1, px: 0.5, flexShrink: 0 }} data-testid="plan-hidden-line">
      <DeityPart god={god} hidden={deityHidden} />
      <HiddenByFiltersNote
        count={era.notOut}
        reason="not out yet or undated"
        onShow={() => setEraOnly(false)}
        title="The Era chip's 'Also show what is not out yet' lists them."
        testId="plan-era-not-out-hidden"
      />
      <HiddenByFiltersNote count={era.releases} reason="left out by the Era chip" onShow={onShowReleases} title="Show ticks every release in the Era chip" testId="plan-era-releases-hidden" />
    </Stack>
  )
}
