// loot/itemPage/ItemFacts.tsx — the player's own totals for the item on one quiet line, and the looted-over-time bars.

import { useMemo, type JSX } from 'react'
import { Box, Stack, Typography } from '@mui/material'
import { lootBins, lootedNote } from '@shared/itemPage'
import type { LootEvent } from '@shared/types'
import { formatDate } from '../../../lib/formatDate'
import { ItemPanel, Nothing } from './parts'

export const dayOf = (ts: number): string => formatDate(ts, { month: 'short', day: 'numeric' })

function Fact({ value, word, note, testId }: { value: number; word: string; note?: string | undefined; testId: string }): JSX.Element {
  return (
    <Typography variant="body1" component="span" data-testid={testId}>
      <Box component="span" sx={{ color: 'primary.main', fontSize: 20, fontVariantNumeric: 'tabular-nums', mr: 0.25 }}>
        {value.toLocaleString()}
      </Box>
      {` ${word}`}
      {note !== undefined && (
        <Typography variant="caption" component="span" sx={{ color: 'text.secondary' }}>
          {` (${note})`}
        </Typography>
      )}
    </Typography>
  )
}

/** Looted, mobs, zones and the last time. `period`: the Loot list's time or zone pick, when these counts are cut to one. */
export function ItemFacts({ looted, mobs, zones, period }: { looted: readonly LootEvent[]; mobs: number; zones: number; period?: string | undefined }): JSX.Element {
  const last = useMemo(() => lootBins(looted, 1)?.to, [looted])
  return (
    <ItemPanel testId="item-facts">
      {looted.length === 0 ? (
        <Nothing>{period === undefined ? 'You have not looted this yet.' : 'None looted.'}</Nothing>
      ) : (
        <Stack direction="row" useFlexGap sx={{ flexWrap: 'wrap', alignItems: 'baseline', columnGap: 3.5, rowGap: 0.5 }}>
          <Fact value={looted.length} word="looted" note={lootedNote(looted)} testId="item-fact-looted" />
          <Fact value={mobs} word={mobs === 1 ? 'mob' : 'mobs'} testId="item-fact-mobs" />
          <Fact value={zones} word={zones === 1 ? 'zone' : 'zones'} testId="item-fact-zones" />
          {last !== undefined && (
            <Typography variant="body2" component="span" sx={{ color: 'text.secondary' }}>
              last {dayOf(last)}
            </Typography>
          )}
        </Stack>
      )}
      {period !== undefined && (
        <Typography variant="caption" data-testid="item-facts-period" sx={{ color: 'text.secondary' }}>
          {`Counted over ${period}, as picked on the Loot list.`}
        </Typography>
      )}
    </ItemPanel>
  )
}

const BINS = 32
const W = 640
const H = 48

/** The loots over the stretch between the first and the last, in 32 bars; nothing before the second loot. */
export function LootedOverTime({ looted }: { looted: readonly LootEvent[] }): JSX.Element | null {
  const bins = useMemo(() => lootBins(looted, BINS), [looted])
  if (bins === null || bins.from === bins.to) return null
  const bw = W / BINS
  return (
    <ItemPanel title="Looted over time" testId="item-over-time">
      <svg viewBox={`0 0 ${String(W)} ${String(H)}`} width="100%" height={H} preserveAspectRatio="none" role="img" aria-label="Looted over time" style={{ display: 'block' }}>
        {bins.counts.map((c, i) => {
          const h = Math.max(1, (c / bins.max) * (H - 2))
          return <rect key={i} x={i * bw + 1} y={H - h} width={bw - 2} height={h} fill="var(--mui-palette-primary-main, #d9b25f)" opacity={c > 0 ? 0.9 : 0.2} />
        })}
      </svg>
      <Stack direction="row" sx={{ justifyContent: 'space-between' }}>
        {[bins.from, bins.to].map((t, i) => (
          <Typography key={i} variant="caption" sx={{ color: 'text.secondary' }}>
            {formatDate(t)}
          </Typography>
        ))}
      </Stack>
    </ItemPanel>
  )
}
