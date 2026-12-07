// chat/QuickFilterChips.tsx — the Chat tab's "Quick filters:" row (owner, 2026-12-06: "Quick Filters: (Mentions
// Item) (Mentions NPC) (Mentions Zone) etc?"). Toggle chips, each with its count over the current selection; a chip
// on narrows the table (each one narrows further, as the channel chips and the search do). The name chips' counts
// come from main and show only once one of them has been switched on (useChatMentions.ts: nothing is asked before).

import type { JSX } from 'react'
import { Stack } from '@mui/material'
import { MENTION_CHIPS, isNameKind, type MentionKind } from '@shared/chatMentions'
import { TagChip } from '../../lib/TagChip'

export function QuickFilterChips({
  on,
  onChange,
  counts,
  unanswered
}: {
  on: readonly MentionKind[]
  onChange: (next: MentionKind[]) => void
  counts: Record<MentionKind, number>
  /** messages main has not answered yet, or null while no name chip has been switched on */
  unanswered: number | null
}): JSX.Element {
  return (
    <Stack direction="row" useFlexGap spacing={0.75} role="group" aria-label="Quick filters" data-testid="chat-quick" sx={{ flexWrap: 'wrap' }}>
      {MENTION_CHIPS.map((c) => {
        const active = on.includes(c.kind)
        const name = isNameKind(c.kind)
        // a name chip's count is known only once main has been asked; while it answers, the count so far and "…"
        const count = name && unanswered === null ? '' : ` ${counts[c.kind].toLocaleString()}${name && unanswered !== null && unanswered > 0 ? '…' : ''}`
        return (
          <TagChip
            key={c.kind}
            size="clickable"
            label={`${c.label}${count}`}
            variant={active ? 'filled' : 'outlined'}
            aria-pressed={active}
            title={name && unanswered === null ? `${c.hint}. Click to filter; the count appears once names are matched.` : `${c.hint}. Click to ${active ? 'stop filtering' : 'show only these'}.`}
            onClick={() => onChange(active ? on.filter((k) => k !== c.kind) : [...on, c.kind])}
            data-testid={`chat-quick-${c.kind}`}
          />
        )
      })}
    </Stack>
  )
}
