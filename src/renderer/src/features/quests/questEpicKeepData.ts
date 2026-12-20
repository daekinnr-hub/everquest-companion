// quests/questEpicKeepData.ts - the epic keep list (shared/quests/questEpicKeep.ts) over the window's
// quest data: the list once per data load, and what it keeps for the player's choice and plan, kept
// while those stand. Read by the item warning (QuestItemWatcher.tsx), the Plan page's /advl Sell box,
// the Plan page's Epic keep list fold, and the Loot tab's epic chip and switch (useEpicOwners).

import {
  epicKeepIndex,
  epicOwnersIndex,
  questEpicList,
  type EpicKeepEpic,
  type EpicKeepIndex,
  type EpicKeepPrefs,
  type EpicOwnersIndex
} from '../../../../shared/quests/questEpicKeep'
import { questDataNow, useQuestData, type QuestTabData } from './questData'

const LISTS = new WeakMap<QuestTabData, readonly EpicKeepEpic[]>()

/** Every epic with its items, once per data load. */
export function epicListOf(data: QuestTabData): readonly EpicKeepEpic[] {
  const known = LISTS.get(data)
  if (known !== undefined) return known
  const list = questEpicList(data)
  LISTS.set(data, list)
  return list
}

let last: { list: readonly EpicKeepEpic[]; prefs: EpicKeepPrefs; plan: string; index: EpicKeepIndex } | null = null

/** What the list keeps for this choice and plan (quest pages): the last answer while they stand. */
export function epicIndexOf(data: QuestTabData, prefs: EpicKeepPrefs, plan: readonly string[]): EpicKeepIndex {
  const list = epicListOf(data)
  const planKey = plan.join('|')
  if (last !== null && last.list === list && last.prefs === prefs && last.plan === planKey) return last.index
  const index = epicKeepIndex(list, prefs, new Set(plan))
  last = { list, prefs, plan: planKey, index }
  return index
}

const OWNERS = new WeakMap<readonly EpicKeepEpic[], EpicOwnersIndex>()
const NO_OWNERS: EpicOwnersIndex = new Map()

/** Every epic item to its epics (the whole list: identification, not the keep choice), once per data load. */
export function epicOwnersOf(data: QuestTabData): EpicOwnersIndex {
  const list = epicListOf(data)
  const known = OWNERS.get(list)
  if (known !== undefined) return known
  const index = epicOwnersIndex(list)
  OWNERS.set(list, index)
  return index
}

/** The epic owners index for a view outside the Quests tab: empty until the quest data has loaded. */
export function useEpicOwners(): EpicOwnersIndex {
  const state = useQuestData()
  // the session's loaded object, not the snapshot copy, so the item warning's epic list is the same one
  const data = questDataNow()
  return state.loading || data === null ? NO_OWNERS : epicOwnersOf(data)
}
