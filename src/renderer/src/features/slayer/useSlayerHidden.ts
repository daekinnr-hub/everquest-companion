// slayer/useSlayerHidden.ts — how many zones each of the plan's rules keeps off "Where to go" (NOTHING IS HIDDEN
// WITHOUT A WAY BACK, owner 2026-12-15; the counting is shared/slayer/slayerHidden.ts's). One pass over the catalog's
// counting mobs per change of the counters or the options, kept across visits like the plans themselves.

import { useMemo } from 'react'
import type { PlanOptions } from '@shared/slayer/slayerPlan'
import { slayerHidden, type SlayerHidden } from '@shared/slayer/slayerHidden'
import { kept, type Kept } from '../../lib/kept'
import { slayerCatalog } from './slayerData'
import type { CounterRow } from './slayerRows'

const HIDDEN: Kept<SlayerHidden> = { last: null }

/** The counts for the ranking's counters: the picked ones, or every open one with nothing picked. */
export function useSlayerHidden(picked: readonly CounterRow[], open: readonly CounterRow[], opts: PlanOptions): SlayerHidden {
  const rows = picked.length === 0 ? open : picked
  return useMemo(
    () =>
      kept(HIDDEN, [JSON.stringify(rows.map((r) => r.counter)), opts.maxLevel, opts.outOfEra, opts.noFactionHits, opts.met, opts.era], () =>
        slayerHidden(
          slayerCatalog(),
          rows.map((r) => r.target),
          opts
        )
      ),
    [rows, opts]
  )
}
