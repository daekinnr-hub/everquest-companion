// MotesCard — motes this session, per hour, by tier, and in this zone (plan quick win 5), then the
// Fragments of Potential the same way (Kunark readiness P0 #1, 2026-11-29), worded as the XP overlay
// words them ("Major frag") and never added to the mote count. The XP overlay's rates
// (`potentialRates`) over the session slice; `motesCard` (shared/overviewCards.ts) does the
// counting, this file only words it.

import type { JSX } from 'react'
import { useMemo } from 'react'
import { Box, Stack, Typography } from '@mui/material'
import { motesCard, type MoteTierRow } from '@shared/overviewCards'
import { formatDropRate } from '../../lib/formatRate'
import { DashCard, QuietNote } from '../combat/combatShared'
import { NONE } from '../leveling/rangeStatsRows'
import { OpenTabButton } from './OpenTabButton'
import { SessionCaption, SessionHeadline, ZoneLine } from './SessionStat'
import { useOverviewSession } from './useOverviewSession'
import { ItemIcon } from '../../lib/ItemIcon'

const rateText = (n: number | null): string | null => (n === null ? null : formatDropRate(n))

/** The zone line's amount: the motes, and the fragments after them when there are any. */
const zoneAmount = (motes: number, frags: number): string =>
  frags > 0 ? `${motes.toLocaleString()} (+${frags.toLocaleString()} frag)` : motes.toLocaleString()

function TierRow({ row, fragment = false }: { row: MoteTierRow; fragment?: boolean }): JSX.Element {
  return (
    <Stack
      direction="row"
      spacing={1}
      data-testid={fragment ? 'overview-fragment-tier' : 'overview-mote-tier'}
      title={row.item}
      sx={{ alignItems: 'baseline', minWidth: 0 }}
    >
      <ItemIcon name={row.item} size={16} inline />
      <Typography variant="body2" noWrap sx={{ minWidth: 0 }}>
        {fragment ? `${row.tier} frag` : row.tier}
      </Typography>
      <Box sx={{ flexGrow: 1 }} />
      <Typography variant="body2" sx={{ flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}>
        {row.drops.toLocaleString()}
      </Typography>
    </Stack>
  )
}

export function MotesCard({ onOpenLoot }: { onOpenLoot: () => void }): JSX.Element {
  const args = useOverviewSession()
  const view = useMemo(() => motesCard(args), [args])
  const frags = view.fragments
  return (
    <DashCard
      title="Motes"
      testId="overview-motes"
      right={<OpenTabButton label="Open Loot" testId="overview-open-motes" onOpen={onOpenLoot} />}
    >
      {view.session.count === 0 && frags.session.count === 0 ? (
        <QuietNote>No motes or fragments looted this session - each tier you loot is counted here.</QuietNote>
      ) : (
        <>
          <SessionCaption />
          <SessionHeadline amount={view.session.count.toLocaleString()} rate={rateText(view.session.perHour)} testId="overview-motes" />
          <Box sx={{ mt: 0.75 }}>
            {view.tiers.map((t) => (
              <TierRow key={t.item} row={t} />
            ))}
            {frags.tiers.map((t) => (
              <TierRow key={t.item} row={t} fragment />
            ))}
          </Box>
          {frags.session.count > 0 && (
            <Typography variant="caption" noWrap data-testid="overview-fragments" sx={{ color: 'text.secondary', minWidth: 0, mt: 0.5 }}>
              Fragments: {frags.session.count.toLocaleString()} · {rateText(frags.session.perHour) ?? NONE}
            </Typography>
          )}
          {view.zone !== null && (
            <ZoneLine
              zone={view.zone.name}
              amount={zoneAmount(view.zone.count, frags.zone?.count ?? 0)}
              rate={rateText(view.zone.perHour)}
              testId="overview-motes-zone"
            />
          )}
        </>
      )}
    </DashCard>
  )
}
