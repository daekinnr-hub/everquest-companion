// shared/quests/questItemTags.ts — the tags an item wears in the Quests tab ("(Dropped) (Crafted)"),
// and the one-line "where" a graph node shows. Pure; relative imports only.
//
// Rules (plan, question 13): fixed order; "From this quest" when an earlier step of the same quest
// yields the item; Quest reward is shown only when the item has no other source.

import { QUEST_ITEM_SOURCE_ORDER } from './types'
import type { QuestItemInfo, QuestItemSourceKind } from './types'

export type QuestItemTag = QuestItemSourceKind | 'fromThisQuest' | 'none'

export const QUEST_ITEM_TAG_LABEL: Record<QuestItemTag, string> = {
  dropped: 'Dropped',
  purchased: 'Purchased',
  crafted: 'Crafted',
  questReward: 'Quest reward',
  foraged: 'Foraged',
  groundSpawn: 'Ground spawn',
  fromThisQuest: 'From this quest',
  none: 'No source data'
}

/** A list of an item's sources, headed by kind: the Quests tab's item panel and the Gear tab's Source hover. */
export const ITEM_SOURCE_TITLE: Record<QuestItemSourceKind, string> = {
  dropped: 'Dropped by',
  purchased: 'Sold by',
  crafted: 'Crafted',
  questReward: 'Quest reward from',
  foraged: 'Foraged',
  groundSpawn: 'Ground spawn'
}

/** The source kinds an item really has, in the fixed order, with the Quest-reward rule applied. */
export function questItemKinds(info: QuestItemInfo | undefined): QuestItemSourceKind[] {
  if (!info) return []
  const has = new Set<QuestItemSourceKind>(info.sources.map((s) => s.kind))
  for (const k of QUEST_ITEM_SOURCE_ORDER) if ((info.counts?.[k] ?? 0) > 0) has.add(k)
  const kinds = QUEST_ITEM_SOURCE_ORDER.filter((k) => has.has(k))
  return kinds.length > 1 ? kinds.filter((k) => k !== 'questReward') : kinds
}

/** Tags for one item. `fromThisQuest`: an earlier step of the quest on screen hands it to the player. */
export function questItemTags(info: QuestItemInfo | undefined, fromThisQuest = false): QuestItemTag[] {
  if (fromThisQuest) return ['fromThisQuest']
  const kinds = questItemKinds(info)
  return kinds.length ? kinds : ['none']
}

/** How many sources of a kind our data holds (the capped rows never undercount). */
export function questItemSourceCount(info: QuestItemInfo, kind: QuestItemSourceKind): number {
  return Math.max(info.counts?.[kind] ?? 0, info.sources.filter((s) => s.kind === kind).length)
}

const NO_TRADE = /no[ -]?(drop|trade)/i

/**
 * Holding this quest's reward proves the quest was done (the Sky tab's rewardInference.ts rule):
 * the item is NO DROP / No Trade, nothing drops, sells, crafts, forages or spawns it, and no other
 * quest rewards it. Anything less (no data, a tradeable reward, a second way in) proves nothing.
 */
export function rewardProvesQuest(info: QuestItemInfo | undefined, page: string): boolean {
  if (!info || !(info.flags ?? []).some((f) => NO_TRADE.test(f))) return false
  for (const k of QUEST_ITEM_SOURCE_ORDER) if (k !== 'questReward' && questItemSourceCount(info, k) > 0) return false
  const rewards = info.sources.filter((s) => s.kind === 'questReward')
  return rewards.every((s) => s.from === page) && questItemSourceCount(info, 'questReward') <= Math.max(1, rewards.length)
}

/** "Dropped · Xicotl +2", "Crafted · Brewing", "No source data": the first kind's first row. */
export function questItemSourceLine(info: QuestItemInfo | undefined): string {
  const kind = questItemKinds(info)[0]
  if (!info || !kind) return QUEST_ITEM_TAG_LABEL.none
  const row = info.sources.find((s) => s.kind === kind)
  const from = row?.from ?? (kind === 'crafted' ? info.recipe?.tradeskill : undefined)
  const more = questItemSourceCount(info, kind) - 1
  // "· 123 more", never "+123": the owner read "+123" as 123 looted (2026-12-06)
  return QUEST_ITEM_TAG_LABEL[kind] + (from ? ' · ' + from : '') + (from && more > 0 ? ` · ${String(more)} more` : '')
}
