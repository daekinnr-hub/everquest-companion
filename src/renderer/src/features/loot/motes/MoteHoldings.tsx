// motes/MoteHoldings.tsx — what the player holds of one family: the Currencies section's own counts, a box a grade.
// Typing over one is a what-if kept in the calculator alone; one press puts the read counts back.

import type { JSX } from 'react'
import { Box, Button, Stack, Typography } from '@mui/material'
import { MOTE_GRADES } from '@shared/moteCalc'
import { heldCounts, MOTE_COUNT_MAX, putBackCounts, typeCount, type HeldCounts, type MoteFeed } from '@shared/moteCalcState'
import DraftNumberField from '../../../components/DraftNumberField'
import { ViewToggle, type ViewChoiceOption } from '../../../components/ViewToggle'
import { formatDateTime } from '../../../lib/formatDate'
import { setMoteCalc, useMoteCalc, useMoteFeed } from './moteStore'

/** A typed text as a whole number in 0..max; undefined while it is not one. */
export const wholeUpTo =
  (max: number) =>
  (text: string): number | undefined => {
    const n = Math.floor(Number(text))
    return text.trim() === '' || !Number.isFinite(n) ? undefined : Math.min(max, Math.max(0, n))
  }

const FAMILIES: readonly ViewChoiceOption<'m' | 'f'>[] = [
  { value: 'm', label: 'Motes', testId: 'mote-family-m' },
  { value: 'f', label: 'Fragments', testId: 'mote-family-f' }
]

/** Motes | Fragments, the family every count and step is in. */
export function FamilyToggle(): JSX.Element {
  const { fam } = useMoteCalc()
  return <ViewToggle label="Motes or fragments" value={fam} options={FAMILIES} onChange={(f) => setMoteCalc((s) => ({ ...s, fam: f, picks: {} }))} />
}

/** One grade's box. */
export function HeldBox({ grade, held, feed }: { grade: number; held: HeldCounts; feed: MoteFeed }): JSX.Element {
  const unknown = held.known[grade] === null
  return (
    <DraftNumberField
      size="small"
      variant="outlined"
      value={held.counts[grade]}
      parse={wholeUpTo(MOTE_COUNT_MAX)}
      delayMs={200}
      onCommit={(n) => setMoteCalc((s) => typeCount(s, feed, grade, n))}
      title={unknown ? 'Not read from your Currencies window: counted as 0' : undefined}
      slotProps={{
        htmlInput: { min: 0, max: MOTE_COUNT_MAX, inputMode: 'numeric', 'aria-label': `${MOTE_GRADES[grade]}, how many you hold`, 'data-testid': `mote-held-${String(grade)}` }
      }}
      sx={{ width: 78, '& input': { textAlign: 'right', py: 0.5, color: unknown ? 'text.disabled' : undefined, fontVariantNumeric: 'tabular-nums' } }}
    />
  )
}

const NOT_READ = 'Not read yet. Open Storage > Currencies in the game and press Read screen, or type them.'

/** Where the counts are from, and the press that drops the typed ones. */
export function HeldFrom({ held, feed }: { held: HeldCounts; feed: MoteFeed }): JSX.Element {
  const read = feed.at === undefined ? NOT_READ : `From your Currencies window, ${formatDateTime(feed.at)}`
  return (
    <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
      <Typography variant="caption" sx={{ color: held.typed ? 'warning.main' : 'text.secondary' }} data-testid="mote-held-from">
        {held.typed ? 'Your own numbers, typed over' : read}
      </Typography>
      {held.typed && (
        <Button size="small" onClick={() => setMoteCalc(putBackCounts)} title={read} data-testid="mote-held-put-back">
          Put back my counts
        </Button>
      )}
    </Stack>
  )
}

/** The ten boxes, two across beside the step table, more where the panel is wide. */
export function MoteHoldings(): JSX.Element {
  const state = useMoteCalc()
  const feed = useMoteFeed()
  const held = heldCounts(state, feed)
  return (
    <Box data-testid="mote-holdings">
      <Typography variant="subtitle2">{`${state.fam === 'm' ? 'Motes' : 'Fragments'} you hold`}</Typography>
      <HeldFrom held={held} feed={feed} />
      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(148px, 1fr))', columnGap: 1.5, rowGap: 0.75, mt: 0.75 }}>
        {MOTE_GRADES.map((g, i) => (
          <Stack key={g} direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
            <Typography variant="body2" title={g === 'Plain' ? `${state.fam === 'm' ? 'Mote' : 'Fragment'} of Potential` : undefined}>
              {g}
            </Typography>
            <HeldBox key={state.fam} grade={i} held={held} feed={feed} />
          </Stack>
        ))}
      </Box>
    </Box>
  )
}
