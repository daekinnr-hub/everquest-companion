// quests/QuestSayCommands.tsx — a quest step's say line as a `/say` chip to copy (owner, 2026-12-08: "give me a copy
// command for the text to say"). The app's command chip (lib/GameCommand.tsx) with the short label `/say`: a click puts
// `/say <the words>` on the clipboard (shared/quests/questSay.ts builds it), the hover names the whole command and whom
// to target first (/say reaches only the targeted NPC), and says "Copied" for a moment. One chip per say line the step
// holds. Its click stops here, so a chip inside a row or tile button never opens the step.

import type { JSX } from 'react'
import { Box } from '@mui/material'
import { questSayCopiesOf } from '@shared/quests/questSay'
import { GameCommand } from '../../lib/GameCommand'

/** `lines`: the step's say lines in order (`questNodeSays`: its own words, else the page's say lines to its NPC). */
export function QuestSayCommands({ lines, npc }: { lines: readonly string[]; npc?: string | undefined }): JSX.Element | null {
  const copies = questSayCopiesOf(lines, npc)
  if (copies.length === 0) return null
  const several = copies.length > 1
  return (
    <Box
      component="span"
      data-testid="quests-say-copies"
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      sx={several ? { display: 'inline-flex', flexWrap: 'wrap', minWidth: 0, maxWidth: '100%', alignItems: 'baseline' } : { display: 'inline-flex', flexShrink: 0, alignItems: 'baseline' }}
    >
      {copies.map((c, i) => (
        <GameCommand key={`${String(i)}:${c.phrase}`} cmd={c.command} label={several ? `/say ${String(i + 1)}` : '/say'} tip={`${c.command} · ${c.tip}`} testId="quests-say-copy" />
      ))}
    </Box>
  )
}
