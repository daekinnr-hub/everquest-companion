// quests/QuestPlanHere.tsx — "This zone" on the plan page and every quest page (owner, 2026-12-08: "need a ZONE
// I'M in filter here also", then on a quest page "where is the this zone thing???"; the rules are
// shared/quests/questPlanHere.ts). The zone is the log's, the same one the quest overlay's
// publisher reads (`useModule('character').zone` through `questOverlayHere`), so the plan follows the
// character as they zone. The hook gives the graph to draw; the line says which zone and how many steps;
// the empty state names the nearest zone with open steps (the zone graph loads only then).

import { type JSX, type ReactNode, useMemo } from 'react'
import { Box, Link } from '@mui/material'
import type { CharacterSnap } from '@shared/types'
import type { QuestGraph } from '@shared/quests/questGraphTypes'
import { questOverlayHere } from '@shared/quests/questOverlayZones'
import { questNoZoneText } from '@shared/quests/questOverlayTree'
import { questPlanHere, questPlanHereEmpty, questPlanHereLine, questPlanNearestZone } from '@shared/quests/questPlanHere'
import type { QuestNpcIndex } from '@shared/quests/types'
import { useModule } from '../../lib/useModule'
import { useZoneGraph } from '../maps/useZoneTravel'
import { setQuestViewPrefs } from './questViewPrefs'

export interface PlanHere {
  /** the graph to draw: the input, or only its steps in the zone */
  graph: QuestGraph
  /** This zone is chosen */
  on: boolean
  /** the player's zone, the zone table's spelling; undefined while the log has not said */
  here: string | undefined
  /** steps in the zone; null when nothing is filtered */
  shown: number | null
  noZone: number
}

/** The plan's or the quest's graph with This zone applied (off, or no zone known yet: the graph as it is). */
export function useQuestPlanHere(graph: QuestGraph, on: boolean, npcs: QuestNpcIndex): PlanHere {
  const here = questOverlayHere(useModule<CharacterSnap>('character')?.zone)
  return useMemo(() => {
    if (!on || here === undefined) return { graph, on, here, shown: null, noZone: 0 }
    const r = questPlanHere(graph, here, npcs)
    return { graph: r.graph, on, here, shown: r.shown, noZone: r.noZone }
  }, [graph, on, here, npcs])
}

const dim = { color: 'text.secondary', fontSize: 12 }

function ShowAll({ label }: { label: string }): JSX.Element {
  return (
    <Link component="button" type="button" color="secondary" onClick={() => setQuestViewPrefs({ thisZone: false })} data-testid="quest-here-show-all" sx={{ fontSize: 12, verticalAlign: 'baseline' }}>
      {label}
    </Link>
  )
}

/** "Steps in The Overthere: 4 · 6 steps with no fixed zone", at the end of the Graph / List row. */
export function QuestHereLine({ h }: { h: PlanHere }): JSX.Element | null {
  if (!h.on) return null
  if (h.here === undefined) {
    return (
      <Box data-testid="quest-here-line" data-known="false" sx={dim}>
        The app does not know your zone yet: it reads it from your log when you zone.
      </Box>
    )
  }
  const noZone = questNoZoneText(h.noZone)
  return (
    <Box data-testid="quest-here-line" data-known="true" data-zone={h.here} sx={dim}>
      {questPlanHereLine(h.here, h.shown ?? 0)}
      {noZone === '' ? '' : ` · ${noZone}`} · <ShowAll label="every zone" />
    </Box>
  )
}

/** The steps pane (`children`), or, when This zone leaves no step while some are drawn without it (`hidden`:
 *  Hide complete took them all, and the pane says "All done" itself), the empty state. */
export function QuestHereEmpty({ h, plan, hidden, full, npcs, children }: { h: PlanHere; plan: boolean; hidden: boolean; full: QuestGraph; npcs: QuestNpcIndex; children: ReactNode }): JSX.Element {
  if (h.here === undefined || h.shown !== 0 || hidden) return <>{children}</>
  return <HereEmpty here={h.here} plan={plan} full={full} npcs={npcs} />
}

/** No step in this zone: say so, with the nearest zone that has open steps and a way back to every zone. */
function HereEmpty({ here, plan, full, npcs }: { here: string; plan: boolean; full: QuestGraph; npcs: QuestNpcIndex }): JSX.Element {
  const zones = useZoneGraph()
  const near = useMemo(() => questPlanNearestZone(full, here, npcs, zones), [full, here, npcs, zones])
  return (
    <Box data-testid="quest-here-empty" sx={{ bgcolor: 'background.paper', border: 1, borderColor: 'divider', borderRadius: 2, px: 1.75, py: 1.5 }}>
      <Box sx={{ fontWeight: 600 }}>{questPlanHereEmpty(here, near, plan)}</Box>
      <Box sx={{ ...dim, mt: 0.5 }}>
        <ShowAll label="Show every zone" />
      </Box>
    </Box>
  )
}
