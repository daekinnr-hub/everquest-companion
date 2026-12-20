// The quest `stepNote` (questsSteps.mts) opens: THE FIRST QUEST, IN CATALOG ORDER, THAT THE TAB LISTS AND WHOSE
// GRAPH CARRIES A STEP NOTE, read from the shipped pack at run time.
//
// Five quests were pinned there until 2026-12-14, when the wiki had dropped the notes of the first ones and the step
// waited out 5 s on each, every run. A note on a step that draws no node of its own (a `get` folded into its item, a
// `travel` line) is not drawn, so the pick asks the app's own graph; and it takes only a quest the browse list shows
// under its default filters, since `openQuest` searches for it there.
//
// A data lookup (which quest's graph carries a step note), never a second copy of the model: what the window then
// draws is the app's own answer, asserted on screen. Its own file, loaded by `stepNote` alone, so the specs that
// import questsSteps.mts do not read the pack.

import questDetailsJson from '../../src/renderer/src/data/eqlegends/questDetails.json'
import questItemsJson from '../../src/renderer/src/data/eqlegends/questItems.json'
import questNpcsJson from '../../src/renderer/src/data/eqlegends/questNpcs.json'
import questsJson from '../../src/renderer/src/data/eqlegends/quests.json'
import { browseQuests, EMPTY_QUEST_FILTERS } from '../../src/shared/quests/questBrowse'
import { buildQuestEvidence, questCountKey } from '../../src/shared/quests/questEvidence'
import { buildQuestGraph } from '../../src/shared/quests/questGraph'
import { hydrateQuestPack, type QuestPackFiles } from '../../src/shared/quests/questPackCodec'
import type { QuestEntry } from '../../src/shared/types'

/** The page name, or null when the shipped pack has no such quest. */
export function firstNotedQuest(): string | null {
  const files: QuestPackFiles = { details: questDetailsJson as never, items: questItemsJson as never, npcs: questNpcsJson as never, quests: questsJson.quests }
  const pack = hydrateQuestPack(files)
  const catalog = new Map<string, QuestEntry>(files.quests.map((q) => [q.page, q as QuestEntry]))
  const evidence = buildQuestEvidence({ held: {}, turnIns: [], loot: [], standings: {}, itemKey: questCountKey })
  for (const q of catalog.values()) {
    if (!(pack.details[q.page]?.steps ?? []).some((s) => (s.note ?? '') !== '')) continue
    if (browseQuests([q], { ...EMPTY_QUEST_FILTERS, query: q.page }, { details: pack.details, pins: [], myClasses: [] }).rows.length !== 1) continue
    const graph = buildQuestGraph({
      quests: [q],
      catalog: (p) => catalog.get(p),
      details: pack.details,
      items: pack.items,
      npcs: pack.npcs,
      progress: { ticks: {}, plan: [], pins: [] },
      evidence,
      options: { countKey: questCountKey }
    })
    if (graph.nodes.some((n) => (n.note ?? '') !== '')) return q.page
  }
  return null
}
