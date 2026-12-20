// shared/itemUse.ts — WHAT A HELD ITEM IS FOR (the Inventory tab, fork #34, 2026-12-16): the facts main
// answers for a whole export at once (`items:rowFacts`, main/itemRowFacts.ts) and the rule that turns them
// into the tab's use buttons. Pure.
//
// "NO KNOWN USE" IS A CLAIM SOMEBODY DESTROYS AN ITEM ON, so it is said only when the item has a wiki page
// and neither the page nor any other page the app holds gives it a job: no epic, Plane of Sky quest, other
// quest, recipe (its own page's list, or another page's recipe naming it), slot, effect, spell to scribe, bag
// space, quest that rewards it, or a note saying something. A note that itself says "No known use" is no job.
// Measured on the owner's 2026-12-15 export (1,245 names): the page's quests, recipes and slot alone left 93
// non-scroll names "no known use", among them his unlock tokens, dungeon keys, potions and storage bags.
//
// A QUEST THAT ONLY HANDS THE ITEM OUT IS NOT A USE (`rewardOf`): it tells where the item came from.

import type { Era } from './planner/era'
import type { Tradeskill } from './tradeskills'

/** One mob that drops the item, with the first zone stated for it. */
export interface ItemRowDrop {
  mob: string
  zone?: string
}

/** What main says about one held name (` +N` kept: the stats are read at it). */
export interface ItemRowFacts {
  /** the wiki data holds its page (a spell scroll: its spell's page) */
  page: boolean
  /** the Plane of Sky tests that take it, by name */
  skyQuests: string[]
  /** the other quests that take it, by name */
  quests: string[]
  /** its window says QUEST ITEM and it is not worn (205 pieces of gear carry the flag with no quest named) */
  questItem?: true
  /** quests that only hand it out */
  rewardOf: string[]
  /** what it is a material of, by name */
  recipes: string[]
  /** the wiki files it as a tradeskill ingredient, recipe named or not */
  ingredient?: true
  tradeskills: Tradeskill[]
  /** what else its page says it does, when none of the above: "Gear", "Spell scroll", "Bag", an effect */
  other?: string
  /** the page's own note, when that is all it says */
  note?: string
  slot?: string
  /** the classes that can wear it, as class codes; absent for ALL, NONE or a list the page spells unclearly (fork #43's class check) */
  classes?: string[]
  ac?: number
  dmg?: number
  delay?: number
  stats?: string
  flags: string[]
  eras: Era[]
  drops: ItemRowDrop[]
  /** the page's `|merchant_value`, in copper (0: `absolutely nothing`); absent when the page gives none */
  merchantValue?: number
}

/** The use buttons, in order. */
export const ITEM_USES = ['epic', 'sky', 'quest', 'tradeskill', 'none', 'nopage'] as const
export type ItemUse = (typeof ITEM_USES)[number]

export const ITEM_USE_LABEL: Readonly<Record<ItemUse, string>> = {
  epic: 'Epic',
  sky: 'Plane of Sky',
  quest: 'Quest',
  tradeskill: 'Tradeskill',
  none: 'No known use',
  nopage: 'Not on the wiki'
}

/** A note that says the writer found no use ("No known use.", "Purpose unknown?"). */
const NO_USE_NOTE = /no (?:other )?known (?:\w+ )?(?:use|purpose)|purpose (?:is )?unknown/i

/** Does the page's note give the item a job (or might it)? */
export function noteSaysSomething(note: string | undefined): boolean {
  return note !== undefined && note.trim() !== '' && !NO_USE_NOTE.test(note)
}

/** What the renderer knows that main does not: the epic list. */
export interface UseContext {
  epic: boolean
  /** is this quest one of the epics that take the item (the Epic tag says it already)? */
  isEpicQuest: (quest: string) => boolean
}

/** The quests that take the item besides its epics. */
export function otherQuests(f: Pick<ItemRowFacts, 'quests'>, ctx: Pick<UseContext, 'isEpicQuest'>): string[] {
  return f.quests.filter((q) => !ctx.isEpicQuest(q))
}

/** Every use of the item, in `ITEM_USES` order; empty when it has only an `other` (worn gear, a bag). */
export function usesOf(f: ItemRowFacts, ctx: UseContext): ItemUse[] {
  const out: ItemUse[] = []
  if (ctx.epic) out.push('epic')
  if (f.skyQuests.length > 0) out.push('sky')
  if (otherQuests(f, ctx).length > 0 || (f.questItem === true && out.length === 0)) out.push('quest')
  if (f.recipes.length > 0 || f.ingredient === true) out.push('tradeskill')
  if (!f.page) out.push('nopage')
  else if (out.length === 0 && f.other === undefined) out.push('none')
  return out
}
