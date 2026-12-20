// factions/FactionRaisePanel.tsx — what an opened faction row shows: the WAYS TO RAISE it, behind one switch
// (owner, 2026-12-04: "B with a BOTH or ALL option (if we end up with a 3rd way to raise factions in the
// future? perhaps purchasable things in the shop?)").
//
// The switch is Best ways | All | Quests N | Kills N, and it is the FIRST thing the opened row shows; the choice is
// one for the tab (shared/factionRaiseWays.ts), so picking Kills once shows kills on every row opened after. All
// draws each way as its own section, in `RAISE_WAYS` order. A third way is one more entry in `RAISE_WAYS` and one
// more entry in `SECTIONS` below; nothing else here changes. The quests that COST the faction fold shut under the
// Quests section (FactionWorkPanel.tsx `FactionCostsFold`).
//
// "BEST WAYS", the first tab and the default (FactionWaysList.tsx; Malkil's idea, owner 2026-12-07): the quests and
// the kills on one list, fewest repeats first, each opening the Faction Planner. It reads the same filtered inputs as
// the sections. It was a fold ABOVE the switch until the owner, 2026-12-07: "ways to max was confusing me because it
// was above the ALL | QUEST | KILL".

import { type JSX } from 'react'
import { Box, Stack, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material'
import type { HeldCounts } from '@shared/types'
import { raiseSegments, sanitizeRaiseView, waysIn, type RaiseWay } from '@shared/factionRaiseWays'
import FactionKillsSection from './FactionKillsSection'
import FactionWaysList from './FactionWaysList'
import FactionWorkPanel, { FactionCostsFold, type WorkPanelLinks } from './FactionWorkPanel'
import type { FactionWork } from './factionQuests'
import type { RaiseContext } from './useFactionKills'

export interface RaisePanelProps {
  /** the faction's own name, as the dump spells it */
  name: string
  /** its work, narrowed by the quest filters */
  work: FactionWork | null
  held?: HeldCounts
  /** the faction's `factionNameKey` */
  selfKey?: string
  links: WorkPanelLinks
  raise: RaiseContext
  /** its kills after the filters; null while the mob catalog loads */
  killCount: number | null
  /** points from the live standing to the faction's cap: the Ways list's repeats (none at max) */
  toMax?: number
}

/** Each way's section: its heading and its body. A new way to raise adds its entry here. */
const SECTIONS: Readonly<Record<RaiseWay, { heading: string; body: (p: RaisePanelProps) => JSX.Element }>> = {
  quests: {
    heading: 'Quests that raise it',
    body: (p) => (
      <>
        <FactionWorkPanel work={p.work} held={p.held} selfKey={p.selfKey} links={p.links} buyOf={p.raise.buyOf} />
        <FactionCostsFold work={p.work} held={p.held} selfKey={p.selfKey} links={p.links} />
      </>
    )
  },
  kills: {
    heading: 'Kills that raise it',
    body: (p) => <FactionKillsSection faction={p.name} ctx={p.raise} links={p.links} />
  }
}

/** The Best ways tab: the Ways list, or the plain fact when there is nothing left to raise. */
function BestWays(p: RaisePanelProps): JSX.Element {
  if (p.toMax === undefined || p.toMax <= 0) {
    return (
      <Typography variant="body2" data-testid="factions-ways-maxed" sx={{ color: 'success.main', py: 0.5 }}>
        At maximum. Nothing left to raise.
      </Typography>
    )
  }
  return <FactionWaysList name={p.name} toMax={p.toMax} work={p.work} raise={p.raise} links={p.links} {...(p.links.onPlan === undefined ? {} : { onPlan: p.links.onPlan })} />
}

export default function FactionRaisePanel(p: RaisePanelProps): JSX.Element {
  const segments = raiseSegments({ quests: p.work?.raise.length ?? 0, kills: p.killCount })
  const view = p.raise.view
  return (
    <Stack spacing={0.5} sx={{ py: 1 }} data-testid="factions-raise">
      <ToggleButtonGroup
        exclusive
        size="small"
        value={view}
        aria-label="ways to raise this faction"
        data-testid="factions-raise-switch"
        onChange={(_e, v: unknown) => {
          if (v !== null) p.raise.onView(sanitizeRaiseView(v))
        }}
        sx={{ alignSelf: 'flex-start' }}
      >
        {segments.map((s) => (
          <ToggleButton key={s.view} value={s.view} data-testid={`factions-raise-${s.view}`} sx={{ textTransform: 'none', py: 0.25, px: 1.5 }}>
            {s.label}
            {s.count !== null && (
              <Box component="span" sx={{ ml: 0.75, color: 'text.secondary', fontVariantNumeric: 'tabular-nums' }}>
                {s.count}
              </Box>
            )}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
      {/* Best ways: every quest and mob on one list, fewest repeats to max first (Malkil's idea, owner 2026-12-07). */}
      {view === 'best' && <BestWays {...p} />}
      {waysIn(view).map((way) => (
        <Box key={way} component="section" data-testid={`factions-raise-section-${way}`}>
          <Typography variant="caption" component="h3" sx={{ color: 'text.secondary', fontWeight: 600, display: 'block', mt: 0.5 }}>
            {SECTIONS[way].heading}
          </Typography>
          {SECTIONS[way].body(p)}
        </Box>
      ))}
    </Stack>
  )
}
