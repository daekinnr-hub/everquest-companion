// quests/useQuestGrab.ts - the Grab from bank list (shared/quests/questGrab.ts) for a quest page, the plan page and the
// Quest overlay's feed: the graph with every quest before it opened (questGraphHooks.ts `useGrabGraph`), the evidence the
// steps read, and the newest export's rows.

import { useMemo } from 'react'
import type { QuestGraph } from '@shared/quests/questGraphTypes'
import type { QuestEvidence, QuestProgressState } from '@shared/quests/types'
import { questCountKey } from '@shared/quests/questEvidence'
import { questGrab } from '@shared/quests/questGrab'
import { NO_GRAB, type QuestGrab } from '@shared/quests/questGrabList'
import type { CarryRow } from '@shared/carryAll'
import { useCharacterSheet } from '../character/useCharacterSheet'
import type { QuestTabData } from './questData'
import { useGrabGraph } from './questGraphHooks'

const NO_ROWS: readonly CarryRow[] = []

export interface QuestGrabAsk {
  /** the quest's page; null for the plan */
  page: string | null
  /** the graph on screen; null when there is none */
  graph: QuestGraph | null
  data: QuestTabData
  progress: QuestProgressState
  evidence: QuestEvidence
}

export function useQuestGrab(x: QuestGrabAsk): QuestGrab {
  const { data, evidence } = x
  const graph = useGrabGraph(x)
  const rows = useCharacterSheet().sheet?.carry.rows ?? NO_ROWS
  return useMemo(
    () => (graph === null ? NO_GRAB : questGrab({ graph, items: data.items, rows, inventory: evidence.inventory, itemKey: questCountKey, questName: (page) => data.byPage.get(page)?.name })),
    [graph, data.items, data.byPage, rows, evidence.inventory]
  )
}
