// quests/QuestStepsSection.tsx — "What to do" on a quest page: the quest's step graph (built once in
// QuestsView and handed down, so the node panel reads the same nodes), where its steps came from, the
// quests that need its reward, and the ticks a page edit left behind. The section itself is
// QuestWhatToDo, which the plan page shares.

import { type JSX, useMemo } from 'react'
import type { QuestEntry } from '@shared/types'
import type { QuestDetail, QuestEvidence, QuestProgressState } from '@shared/quests/types'
import { questStepsProvenance } from '@shared/quests/questPageView'
import { buildQuestGraph } from '@shared/quests/questGraph'
import { questCountKey } from '@shared/quests/questEvidence'
import type { QuestGraph } from '@shared/quests/questGraphTypes'
import { questOldSteps, questStepCount, readQuestGraphState } from '@shared/quests/questGraphView'
import { questAlsoMentioned, questItemsNeeded } from '@shared/quests/questPlan'
import type { QuestTabData } from './questData'
import { useQuestColors } from './questColors'
import { QuestAlsoMentioned, QuestHeldExportNotice, QuestStillToGet } from './QuestPlanParts'
import { QuestWhatToDo } from './QuestWhatToDo'
import { useQuestViewPrefs } from './questViewPrefs'
import { useQuestGrab } from './useQuestGrab'

export interface QuestStepsSectionProps {
  quest: QuestEntry
  detail: QuestDetail | undefined
  data: QuestTabData
  progress: QuestProgressState
  evidence: QuestEvidence
  onOpenItem: (name: string) => void
  onOpenNpc: (name: string) => void
  onOpenZone: (zone: string) => void
  onOpenQuest: (page: string) => void
  /** the page's own state (open nodes, view mode, group by zone), restored by Back / Forward */
  pageState: Readonly<Record<string, unknown>>
  onPageState: (patch: Record<string, unknown>) => void
  /** the side panel on a graph node */
  onOpenNode: (key: string) => void
  /** clear an old tick (null) */
  setTick: (keys: readonly string[], value: boolean | null) => void
  /** the quest's graph as QuestsView built it; built here when absent */
  graph?: QuestGraph
}

const SPARSE_NOTE = "Built from the page's item list only, in no order. A Checklist on the wiki page turns this into steps."

/** The sparse note; when the page states no hand-ins the item list may hold items it only mentions. */
function sparseNoteFor(detail: QuestDetail | undefined): string {
  if (detail?.handIns !== undefined && detail.handIns.length > 0) return SPARSE_NOTE
  return "Built from the items the page names (it does not say which are handed in), in no order. A Checklist on the wiki page turns this into steps."
}

/** The handed-down graph (QuestsView's, with the page's earlier quests opened), or one built from the section's own props. */
function useOwnGraph(p: QuestStepsSectionProps): QuestGraph {
  const { graph, quest, data, progress, evidence, pageState } = p
  const rawOpen = pageState.open
  const { combineYields, optionalSteps } = useQuestViewPrefs()
  return useMemo(
    () =>
      graph ??
      buildQuestGraph({
        quests: [quest],
        catalog: (page) => data.byPage.get(page),
        details: data.details,
        items: data.items,
        npcs: data.npcs,
        open: readQuestGraphState({ open: rawOpen }).open,
        progress,
        evidence,
        options: { countKey: questCountKey, combineYields, optionalSteps }
      }),
    [graph, quest, data, progress, evidence, rawOpen, combineYields, optionalSteps]
  )
}

export function QuestStepsSection(p: QuestStepsSectionProps): JSX.Element {
  const graph = useOwnGraph(p)
  const colors = useQuestColors()
  const { quest, data, progress, setTick } = p
  const quests = useMemo(() => [quest], [quest])
  const oldSteps = useMemo(() => questOldSteps(progress, graph, [quest.page]), [progress, graph, quest])
  const needed = useMemo(() => questItemsNeeded(graph, [], data.items), [graph, data])
  const mentioned = useMemo(() => questAlsoMentioned(p.detail?.mentioned, needed), [p.detail, needed])
  const grab = useQuestGrab({ page: quest.page, graph, data, progress, evidence: p.evidence })
  const prov = questStepsProvenance(p.detail)
  const steps = questStepCount(graph)
  return (
    <>
      <QuestWhatToDo
        title="What to do"
        graph={graph}
        data={data}
        quests={quests}
        caution={graph.sparse ? '' : prov.caution}
        {...(prov.partialNote === undefined ? {} : { warnNote: prov.partialNote })}
        {...(graph.sparse ? { sparseNote: sparseNoteFor(p.detail) } : {})}
        grab={{ list: grab, title: quest.name, onOpenItem: p.onOpenItem }}
        pageState={p.pageState}
        onPageState={p.onPageState}
        onOpenNode={p.onOpenNode}
        onOpenQuest={p.onOpenQuest}
        oldSteps={oldSteps}
        onClearOld={(key) => setTick([key], null)}
      />
      <QuestStillToGet rows={needed} data={data} colors={colors} onOpenItem={p.onOpenItem} title="Items needed" empty="The page names no items for this quest." testId="quest-items-needed" />
      <QuestHeldExportNotice rows={needed} nothingLeft={steps.total > 0 && steps.done === steps.total} />
      <QuestAlsoMentioned names={mentioned} data={data} onOpenItem={p.onOpenItem} />
    </>
  )
}
