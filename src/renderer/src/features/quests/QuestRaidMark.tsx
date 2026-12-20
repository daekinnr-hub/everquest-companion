// quests/QuestRaidMark.tsx — the step's "Raid target: needs a raid (instance)" mark, on the step panel (a line under the
// focus block) and the step list (inline, after the row's words). Owner Q50, 2026-12-08: "yes" to "Should a quest step
// that needs a raid (e.g. Queen Velazul Di`zok for your Warrior epic's Ancient Blade) say so on the step? (from the
// wiki only)". The words come from shared/quests/questRaidMark.ts; the overlay says it as its own short text.

import type { JSX } from 'react'
import { Box } from '@mui/material'
import type { QuestGraphNode } from '@shared/quests/questGraphTypes'
import { questRaidLine } from '@shared/quests/questRaidMark'

export function QuestRaidMark({ n, inline = false }: { n: Pick<QuestGraphNode, 'raid'>; inline?: boolean }): JSX.Element | null {
  const line = questRaidLine(n)
  if (line === '') return null
  return (
    <Box
      component="span"
      data-testid={inline ? 'quest-list-raid' : 'quest-node-raid'}
      sx={{ display: inline ? 'inline' : 'block', color: 'warning.main', fontWeight: 600, fontSize: inline ? 11 : 12, ...(inline ? { ml: 1 } : { mt: 0.75 }) }}
    >
      {line}
    </Box>
  )
}
