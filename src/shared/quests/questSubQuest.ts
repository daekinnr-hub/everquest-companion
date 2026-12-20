// shared/quests/questSubQuest.ts — a quest's sub-quests inside its own step tree (Malkil, 2026-12-05, Magician Epic
// Quest: "Both Quest for Broom of Trilon and Quest for Shovel of Ponz should include a link to the sub quests", "should
// check as complete if you have the Broom of Trilon in your inventory", "For these two sub quests the 'Talk to Vira'
// steps are optional"). Pure; questStepTree.ts applies it.
//
// A sub-quest is a quest whose reward is this quest's only way to an item a step takes (`rewardQuestOf`): the graph
// already draws that item as the sub-quest's node (`leafNode`, `q:<page>`). Three page shapes point at it:
//   * "Quest for [[Shovel of Ponz]]." (also "Quest for the Soulfire first, ...", "Complete quest for The Fiery Avenger,
//     which ..."): the line IS that node, so it links the sub-quest and reads done when the reward is held.
//   * "Keep the broom and shovel that drop in Najena" (a needs-only line): an item the sub-quest takes is no input of the
//     next hand-in (the Akksstaff turn-in never takes A Broom); the line is a note on the sub-quest's node.
//   * "Get the Shovel of Ponz and Broom of Trilon quests from Vira": a talk to the sub-quest's giver starts that
//     sub-quest, whose own page carries its talk: optional here.

import type { QuestEntry } from '../types'
import { giverName, rewardQuestOf, type TemplateCtx } from './questTemplate'

const lower = (s: string): string => s.toLowerCase()

/** The X of "Quest for X" ("Complete quest for X, which ...", "Quest for X first, ending with ..."); a line with more
 *  to do than the quest (a comma, a full stop, "first") keeps only the name before it. */
const QUEST_FOR = /^\s*(?:complete\s+(?:the\s+)?)?quest\s+for\s+(.+?)\s*(?:[,.;:(]|\s+first\b|$)/i

export function questForName(text: string): string | undefined {
  const m = QUEST_FOR.exec(text)
  const name = m?.[1]?.trim()
  return name === undefined || name === '' ? undefined : name
}

/** `name` as the quest's steps spell it among `taken` (case aside; a leading "the" on either side). */
export function takenSpelling(name: string, taken: readonly string[]): string | undefined {
  const bare = (s: string): string => lower(s).replace(/^the\s+/, '')
  return taken.find((t) => bare(t) === bare(name))
}

/**
 * The item a "Quest for X" line names, as the quest's steps spell it (`taken`), or undefined. The line is an `other`,
 * an `item` receiving only X (2026-12-09, Magician Epic's override), or a get needing only X (`kind` null: 2026-12-10,
 * the next override wrote "Quest for Shovel of Ponz" that way).
 */
export function questForItem(
  s: { text: string; receives?: readonly string[]; needs?: readonly { item: string }[] },
  kind: string | null,
  taken: readonly string[]
): string | undefined {
  const receives = s.receives ?? []
  const needs = (s.needs ?? []).map((g) => g.item)
  const needsOnly = kind === null && needs.length > 0 && receives.length === 0
  const named = kind === 'other' || kind === 'item' || needsOnly ? questForName(s.text) : undefined
  if (named === undefined) return undefined
  const own = (r: string): boolean => takenSpelling(r, [named]) !== undefined
  return [...receives, ...(needsOnly ? needs : [])].every(own) ? takenSpelling(named, taken) : undefined
}

/** The sub-quest an item comes from, with its giver (the catalog's first giver, lower-cased). */
export function subQuestOf(item: string, page: string, ctx: TemplateCtx): { page: string; item: string; giver?: string } | undefined {
  const q = rewardQuestOf(item, page, ctx)
  if (q === undefined) return undefined
  const giver = giverName(ctx.catalog(q)?.giver)
  return giver === undefined ? { page: q, item } : { page: q, item, giver: lower(giver) }
}

/**
 * A line that tells the player to get a sub-quest from its giver ("Get the Shovel of Ponz and Broom of Trilon quests
 * from Vira"): it says quest, names one of `subs` (its reward or its page) and the step's NPC is that sub-quest's giver.
 * A talk that asks about something else ("Ask Trantor Everhot about dwarven wire") is no such line.
 */
export function startsSubQuestLine(text: string, npc: string, subs: readonly { page: string; item: string; giver?: string }[]): boolean {
  return startedSubQuests(text, npc, subs).length > 0
}

/** The pages of the sub-quests such a line starts, each once, in `subs` order; [] for any other line. The talk is heard
 *  when each one's own start talk is (questTalk.ts, owner 2026-12-06). */
export function startedSubQuests(text: string, npc: string, subs: readonly { page: string; item: string; giver?: string }[]): string[] {
  if (!/\bquests?\b/i.test(text)) return []
  const t = lower(text)
  // the item's head noun names it too ("Talk to Vira for the Shovel and Broom quests", 2026-12-10's override): the NPC
  // is the sub-quest's giver and the line says quest, so "shovel" is the Shovel of Ponz quest
  const head = (item: string): string => lower(item).split(/\s+of\s+/)[0].replace(/^(?:the|a|an)\s+/, '')
  const names = (q: { page: string; item: string }): boolean =>
    t.includes(lower(q.item)) || t.includes(lower(q.page)) || (head(q.item).length >= 4 && new RegExp(`\\b${head(q.item).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(t))
  const pages = subs.filter((q) => q.giver === lower(npc) && names(q)).map((q) => q.page)
  return [...new Set(pages)]
}

/** Whether quest `q` takes `item` in (its catalog's required items). */
export function subQuestTakes(q: Pick<QuestEntry, 'requiredItems'> | undefined, item: string): boolean {
  return (q?.requiredItems ?? []).some((r) => lower(r) === lower(item))
}
