// QuestEverAcquired.tsx — the side panel's "Looted 3 times · last Nov 12, 2026 (Permafrost Keep)" (owner,
// 2026-12-06: "someway to say like total looted? This way i know if i ever acquired the item or not?", "in the side
// panel"). The words are shared/quests/questEverAcquired.ts; this reads the snapshots and draws one line per item.
// Information only: it never changes held, done or ready.

import { type JSX, useMemo } from 'react'
import { Box } from '@mui/material'
import type { ProgressionSnap } from '@shared/types'
import { CRAFTING_MODULE, type CraftingSnap } from '@shared/crafting'
import { questCountKey } from '@shared/quests/questEvidence'
import { NEVER_ACQUIRED_LINE, everAcquiredLine, otherAcquiredFrom } from '@shared/quests/questEverAcquired'
import type { QuestEvidence } from '@shared/quests/types'
import { useModule } from '../../lib/useModule'

/** One line per item the step names (a step yielding several items names each); "Never looted" when the log never shows one. */
export function QuestEverAcquired({ items, evidence }: { items: readonly string[]; evidence: QuestEvidence }): JSX.Element | null {
  const crafting = useModule<CraftingSnap>(CRAFTING_MODULE)
  const progression = useModule<ProgressionSnap>('progression')
  // folded once per snapshot (a few hundred rows), never per render or per item
  const other = useMemo(() => otherAcquiredFrom(crafting, progression, questCountKey), [crafting, progression])
  const lines = items.flatMap((item) => {
    const k = questCountKey(item)
    return [{ item, line: everAcquiredLine(evidence.looted[k], other[k]) ?? NEVER_ACQUIRED_LINE }]
  })
  if (lines.length === 0) return null
  return (
    <Box data-testid="quest-node-ever" sx={{ color: 'text.secondary', fontSize: 12, mt: 0.75 }}>
      {lines.map(({ item, line }) => (
        <Box key={item} data-item={item}>
          {items.length > 1 ? `${item}: ${line}` : line}
        </Box>
      ))}
    </Box>
  )
}
