// components/OutputKindChips.tsx — SEVERAL `/outputfile` kinds on one line, each as its command chip and its own age
// (owner, 2026-12-07, the Factions tab remake: "the data line names BOTH exports, as copy chips with their own ages").
//
// The single-kind line (OutputKindLine.tsx over OutputFileLine.tsx) states one command, a clause and the age. A
// surface fed by two exports drew two such lines, the second only while its file was missing. This draws every
// kind a surface eats in one compact row: the command chip (lib/GameCommand.tsx: a click copies it), what it feeds
// in two words, and the file's age, warning-coloured only when the file is newer than what the app read (the
// stale rule of lib/outputFreshness.ts). The registry (`useOutputStatus`) supplies the command and the age, so no
// command string is typed here.

import { type JSX, useEffect, useState } from 'react'
import { Paper, Stack, Typography } from '@mui/material'
import type { OutputKindId } from '@shared/outputs/kinds'
import { formatDateTime } from '../lib/formatDate'
import { GameCommand } from '../lib/GameCommand'
import { outputAgeLabel, outputIsStale, outputUpdatedMillis } from '../lib/outputFreshness'
import { useOutputStatus } from './OutputKindLine'

/** How often the ages re-render (OutputFileLine's tick). */
const AGE_TICK_MS = 60_000

export interface OutputKindChip {
  kind: OutputKindId
  /** what it feeds, in a word or two: "standings", "race unlocks" */
  what: string
  /** when this app last read the dump, for the stale warning; omitted when the surface does not track it */
  loadedAt?: number | null
}

/** One kind: its command chip, what it feeds, and its age. Nothing until the registry answers. */
function KindChip({ chip, now, testId }: { chip: OutputKindChip; now: number; testId: string }): JSX.Element | null {
  const { status, ready } = useOutputStatus(chip.kind)
  if (!ready || status === null) return null
  const at = outputUpdatedMillis(status.updatedAt ?? undefined)
  const stale = outputIsStale(at, chip.loadedAt ?? undefined)
  return (
    <Stack direction="row" spacing={0.75} sx={{ alignItems: 'baseline' }} data-testid={`${testId}-${chip.kind}`}>
      <GameCommand cmd={status.command} tip={status.why.replace(/\.$/, '')} testId={`${testId}-${chip.kind}-command`} />
      <Typography
        variant="caption"
        title={at === undefined ? undefined : formatDateTime(at)}
        data-testid={`${testId}-${chip.kind}-age`}
        sx={{ color: stale ? 'warning.main' : 'text.secondary', whiteSpace: 'nowrap' }}
      >
        {chip.what} · {stale ? 'newer file, not read yet' : outputAgeLabel(at, now)}
      </Typography>
    </Stack>
  )
}

/** The row: a short lead, then each kind's chip. */
export default function OutputKindChips({
  lead,
  kinds,
  testId
}: {
  /** the row's first words, e.g. "Your data comes from" */
  lead: string
  kinds: readonly OutputKindChip[]
  testId: string
}): JSX.Element {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), AGE_TICK_MS)
    return () => clearInterval(t)
  }, [])
  return (
    <Paper variant="outlined" data-testid={testId} sx={{ px: 1.25, py: 0.75, mb: 1 }}>
      <Stack direction="row" spacing={2} useFlexGap sx={{ alignItems: 'baseline', flexWrap: 'wrap' }}>
        <Typography variant="caption" sx={{ color: 'text.secondary' }} title="Type one in game any time to refresh it. The app notices the file by itself.">
          {lead}
        </Typography>
        {kinds.map((k) => (
          <KindChip key={k.kind} chip={k} now={now} testId={testId} />
        ))}
      </Stack>
    </Paper>
  )
}
