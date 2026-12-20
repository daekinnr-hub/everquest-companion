// The difficulty as a small tag: `lib/tierChip.ts`'s D0-D4 colours and label on `lib/TagChip.tsx`'s
// geometry. First drawn on the Timers tab's clocks (owner, 2026-12-14: its zone view holds every tier
// "+0 through +4", so each clock says which one it is). No tooltip of its own: on the Timers tab it
// sits inside a row whose hover is the mob's card, and the zone line beside it names the tier.

import type { JSX } from 'react'
import { TagChip } from './TagChip'
import { tierStyle } from './tierChip'

export function DifficultyChip({ tier, testId }: { tier: number; testId?: string }): JSX.Element {
  const s = tierStyle(tier)
  return (
    <TagChip
      label={s.label}
      aria-label={s.long}
      data-testid={testId}
      data-tier={s.label}
      sx={{ bgcolor: s.bg, color: s.fg, fontWeight: 700 }}
    />
  )
}
