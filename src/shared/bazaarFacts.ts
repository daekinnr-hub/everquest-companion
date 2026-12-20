// shared/bazaarFacts.ts — which items the Auction House tab's Hide No Drop, Tradeskill, Quest, Class and Item
// type filters keep, read off each item's marks (shared/itemKnowledge.ts) and trade facts (main/itemTradeFacts.ts) as the tab holds them. Here rather than in
// the renderer because the renderer never filters served data (owner ruling 4).

export type ItemKind = 'spell' | 'weapon' | 'worn' | 'trade' | 'other'

/** The Item type choices, in the order the filter lists them. */
export const ITEM_KIND_LABEL: Record<ItemKind, string> = {
  spell: 'Spell scrolls',
  weapon: 'Weapons',
  worn: 'Worn gear',
  trade: 'Tradeskill items',
  other: 'Everything else'
}
export const ITEM_KINDS = Object.keys(ITEM_KIND_LABEL) as ItemKind[]

/** What main answers per item name (`bazaar:facts`). */
export interface ItemTradeFacts {
  kind: ItemKind
  /** Class codes, `ALL` for every class; empty when the data names none. */
  classes: readonly string[]
}

/** What the filters read of an item: the `items:marks` fields the tab keeps, and its trade facts once they land. */
export interface BazaarFacts extends Partial<ItemTradeFacts> {
  /** The wiki's No Drop, No Trade or NODROP flag. */
  noTrade: boolean
  /** The tradeskills it is an ingredient of or made by, one spelling each (shared/tradeskills.ts). */
  tradeskills: readonly string[]
  /** The known quests that use it. */
  quests: readonly string[]
}

/** The filters that ask what an item is; '' asks nothing. */
export interface FactsFilter {
  hideNoTrade: boolean
  tradeskill: string
  /** Part of a quest name, any case. */
  quest: string
  /** A class code that can use it. */
  cls?: string
  kind?: ItemKind | ''
}

/** Whether any of the filters is on, so the list needs a keep at all. */
export function factsAsked(f: FactsFilter): boolean {
  return f.hideNoTrade || asksWhatItIs(f)
}

/** Whether a filter asks what the item is, which a sale with no item name cannot answer. */
export function asksWhatItIs(f: FactsFilter): boolean {
  return f.tradeskill !== '' || f.quest.trim() !== '' || (f.cls ?? '') !== '' || (f.kind ?? '') !== ''
}

/** Whether Hide No Drop keeps it off. */
function noDrop(facts: BazaarFacts | undefined, f: FactsFilter, traded: boolean): boolean {
  return f.hideNoTrade && !traded && facts?.noTrade === true
}

/** Who can use it and what sort of thing it is. */
function useAndKind(facts: BazaarFacts | undefined, f: FactsFilter): boolean {
  const cls = f.cls ?? ''
  if (cls !== '' && !(facts?.classes ?? []).some((c) => c === cls || c === 'ALL')) return false
  return (f.kind ?? '') === '' || facts?.kind === f.kind
}

/**
 * Whether an item's facts pass the filters. An item the DB does not know (undefined) passes Hide
 * No Drop, which only leaves out what the wiki marks, and fails the others, which ask
 * for something the item is known to be. `traded`: the player bought, sold or listed it himself, so a
 * No Drop mark on its page is wrong and hides none of it.
 */
export function factsPass(facts: BazaarFacts | undefined, f: FactsFilter, traded = false): boolean {
  if (noDrop(facts, f, traded)) return false
  if (f.tradeskill !== '' && !(facts?.tradeskills.includes(f.tradeskill) ?? false)) return false
  if (!useAndKind(facts, f)) return false
  const quest = f.quest.trim().toLowerCase()
  return quest === '' || (facts?.quests.some((q) => q.toLowerCase().includes(quest)) ?? false)
}

/** The Quest box's choices: every known quest of `names`, once each, in alphabetical order. */
export function questNamesOf(names: readonly string[], factsOf: (name: string) => BazaarFacts | undefined): string[] {
  const out = new Set<string>()
  for (const n of names) for (const q of factsOf(n)?.quests ?? []) out.add(q)
  return [...out].sort((a, b) => a.localeCompare(b))
}
