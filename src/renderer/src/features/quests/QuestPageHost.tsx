// quests/QuestPageHost.tsx — THE Quests tab's quest page, drawn on another tab (the Faction Planner, Malkil's idea,
// owner 2026-12-07: "render the ACTUAL quest page ... not a re-drawing"). The same QuestPage with the same progress,
// held counts, graph and step panel; what a host supplies is what QuestsView supplies (questContexts.tsx, one copy):
// the contexts, the side panel (item, NPC, zone, step) and the full item card. Another quest's name opens it in the
// Quests tab (the app's door, lib/questPageLink.ts); the side panel is this host's own, not the Quests tab's.
//
// The host does not build the graph: the caller does (`useRouteGraph`), so it can read the same graph (the planner
// card reads its turn-in step).

import { type JSX, useState } from 'react'
import { Box } from '@mui/material'
import type { QuestEntry } from '@shared/types'
import { ItemDrillDown } from '../mobs/MobDropRow'
import { LogStillReadingNote } from '../../components/LogReadInline'
import { useQuestPageLink } from '../../lib/questPageLink'
import { QuestPage } from './QuestPage'
import { QuestSidePanel, type QuestPanelTarget } from './QuestSidePanel'
import type { QuestTabData } from './questData'
import type { RouteGraph } from './questGraphHooks'
import type { QuestTabProgress } from './questProgressSeam'
import { useQuestEvidenceServed } from './useQuestEvidence'
import { QuestContextProviders, useQuestLinks, useQuestPageContexts, type QuestDoors } from './questContexts'

export interface QuestPageHostProps extends QuestDoors {
  quest: QuestEntry
  data: QuestTabData
  prog: QuestTabProgress
  /** the quest's graph (`useRouteGraph` over `{ kind: 'quest', page }`) */
  rg: RouteGraph | null
  /** the page's own state (the graph's open nodes, view mode) and its patch */
  pageState: Readonly<Record<string, unknown>>
  patchPageState: (patch: Record<string, unknown>) => void
  onOpenLoot?: (item: string) => void
}

const NO_DOOR = (): void => undefined

export function QuestPageHost(p: QuestPageHostProps): JSX.Element {
  const evidenceServed = useQuestEvidenceServed()
  const [panel, setPanel] = useState<QuestPanelTarget | null>(null)
  const [fullItem, setFullItem] = useState<string | null>(null)
  const links = useQuestLinks(p, useQuestPageLink() ?? NO_DOOR, setPanel)
  const ctx = useQuestPageContexts({ data: p.data, prog: p.prog, rg: p.rg, panel, pageState: p.pageState, patchPageState: p.patchPageState, evidenceServed })
  const nodeCtx = ctx.nodeCtx
  return (
    <QuestContextProviders ctx={ctx}>
      <Box data-testid="quest-page-host">
        <LogStillReadingNote served={evidenceServed} />
        <QuestPage
          quest={p.quest}
          data={p.data}
          progress={p.prog.progress}
          evidence={p.prog.evidence}
          links={links}
          actions={p.prog}
          pageState={p.pageState}
          onPageState={p.patchPageState}
          onOpenNode={(key) => setPanel({ kind: 'node', name: key })}
          setTick={p.prog.setTick}
          {...(p.rg === null ? {} : { graph: p.rg.graph })}
        />
        {panel !== null && <QuestSidePanel target={panel} data={p.data} links={links} onClose={() => setPanel(null)} onFullItem={setFullItem} {...(nodeCtx === undefined ? {} : { nodeCtx })} />}
        {fullItem !== null && <ItemDrillDown item={fullItem} onClose={() => setFullItem(null)} onOpenLoot={p.onOpenLoot} />}
      </Box>
    </QuestContextProviders>
  )
}
