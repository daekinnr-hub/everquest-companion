// quests/QuestEraMark.tsx — the step's "Out of era: the page marks this part Velious" mark, on the step panel (a line
// under the focus block) and the step list (inline, after the row's words), after the raid mark (QuestRaidMark.tsx):
// `QuestStepFlags` draws the two.
// Owner yes, 2026-12-17: a part a quest page tags with its own era (`{{Velious Era Inline}}`) is marked, never hidden.
// The words and the era rule are shared/quests/questStepEra.ts.

import type { JSX } from 'react'
import { QuestRaidMark } from './QuestRaidMark'
import { Box } from '@mui/material'
import type { QuestGraphNode } from '@shared/quests/questGraphTypes'
import { questStepEraLine } from '@shared/quests/questStepEra'

/** The step's raid mark, then its era mark; each draws nothing when it does not apply. */
export function QuestStepFlags({ n, inline = false }: { n: Pick<QuestGraphNode, 'raid' | 'era'>; inline?: boolean }): JSX.Element {
  return (
    <>
      <QuestRaidMark n={n} inline={inline} />
      <QuestEraMark n={n} inline={inline} />
    </>
  )
}

export function QuestEraMark({ n, inline = false }: { n: Pick<QuestGraphNode, 'era'>; inline?: boolean }): JSX.Element | null {
  const line = questStepEraLine(n)
  if (line === '') return null
  return (
    <Box
      component="span"
      data-testid={inline ? 'quest-list-era' : 'quest-node-era'}
      sx={{ display: inline ? 'inline' : 'block', color: 'warning.main', fontWeight: 600, fontSize: inline ? 11 : 12, ...(inline ? { ml: 1 } : { mt: 0.75 }) }}
    >
      {line}
    </Box>
  )
}
