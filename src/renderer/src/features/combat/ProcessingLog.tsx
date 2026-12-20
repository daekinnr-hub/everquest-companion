// The Combat tab's classification-ring readout — the append-only "Combat log" card at the
// bottom of the view. Split out of CombatView.tsx.

import { memo, useEffect, useMemo, useRef } from 'react'
import { Box } from '@mui/material'
import { DashCard, QuietNote } from './combatShared'
import { formatTime } from '../../lib/formatDate'
import { isAtBottom } from './followScroll'
import { occurrenceKeys } from '../../lib/rowKeys'
import type { ClassifiedLine } from '@shared/combat'
import { FilterChip } from '../../components/FilterChip'

const ROLE_COLOR: Record<string, string> = {
  you: '#d9b25f',
  pet: '#6fb3d2',
  enemy: '#cf6679',
  info: '#9aa0aa',
  dropped: '#e0554f'
}

// One classification-ring line. Memoized by value so that on each tick only the
// newly-appended lines mount — the ~150 stable prior lines skip re-render. A plain div, not a
// `Box sx`: 150 of them per poll each paid for an sx resolve. The colour falls back to the log
// box's `text.primary` (set once on the box below) for a role with no entry here.
const LINE_STYLE = { display: 'flex', gap: 8, lineHeight: 1.5 } as const

const LogLine = memo(
  function LogLine({ l }: { l: ClassifiedLine }): React.JSX.Element {
    return (
      <div style={{ ...LINE_STYLE, color: ROLE_COLOR[l.role] }}>
        <span style={{ color: 'var(--mui-palette-text-disabled)', opacity: 0.7 }}>{formatTime(l.ts)}</span>
        <span style={{ minWidth: 62, opacity: 0.8 }}>{l.cat}</span>
        <span style={{ whiteSpace: 'pre-wrap' }}>{l.text}</span>
      </div>
    )
  },
  (p, n) => p.l.ts === n.l.ts && p.l.cat === n.l.cat && p.l.role === n.l.role && p.l.text === n.l.text
)

export function ProcessingLog({
  lines,
  showUnparsed,
  setShowUnparsed
}: {
  lines: ClassifiedLine[]
  showUnparsed: boolean
  setShowUnparsed: (v: boolean) => void
}): React.JSX.Element {
  const ref = useRef<HTMLDivElement>(null)
  // FOLLOW ONLY FROM THE BOTTOM (JOS-95). This used to scroll unconditionally on every append,
  // so during a live tail a reader could never scroll up — the next line yanked them back. The
  // reader's position is measured BEFORE the append moved anything (scroll events), and an
  // append only chases the bottom for a reader who was already there.
  const following = useRef(true)
  useEffect(() => {
    const el = ref.current
    if (el && following.current) el.scrollTop = el.scrollHeight
  }, [lines])
  // KEYED BY CONTENT, NOT POSITION (efficiency review, 2026-12-03). The ring is a sliding window:
  // once full, every append drops the oldest line, so an index in the key shifted every line's key
  // and all 150 remounted per poll. The lines carry no sequence number, so the key is the line
  // itself plus a repeat count (lib/rowKeys.ts).
  const keys = useMemo(() => occurrenceKeys(lines, (l) => `${String(l.ts)}|${l.cat}|${l.role}|${l.text}`), [lines])
  // FIXED height, not minHeight (Task #56): this card's body is an append-only ring that grows
  // to 150 lines. As `flex: 0 0 auto` it sized to that CONTENT and — being unshrinkable —
  // squeezed the entire dashboard down to its `minHeight: 0`, so a few seconds after the live
  // tail started the Combat tab was JUST a scrolling log. The ring scrolls inside a fixed box.
  return (
    <DashCard
      title="Combat log"
      right={
        <FilterChip label="Show unparsed" on={showUnparsed} onChange={setShowUnparsed} testId="combat-log-unparsed" />
      }
      height={220}
      shrinkTo={110}
    >
      <Box
        ref={ref}
        data-testid="combat-log"
        onScroll={(e) => {
          const el = e.currentTarget
          following.current = isAtBottom(el.scrollTop, el.scrollHeight, el.clientHeight)
        }}
        sx={{
          overflow: 'auto',
          flexGrow: 1,
          minHeight: 0,
          fontFamily: '"Consolas","Courier New",monospace',
          fontSize: 11,
          color: 'text.primary'
        }}
      >
        {/* true under a finished fight too (the visual review, 2026-12-12): the card shows lines as they are written */}
        {lines.length === 0 && <QuietNote>No new combat lines yet. They show here as your log writes them.</QuietNote>}
        {lines.map((l, i) => (
          <LogLine key={keys[i]} l={l} />
        ))}
      </Box>
    </DashCard>
  )
}
