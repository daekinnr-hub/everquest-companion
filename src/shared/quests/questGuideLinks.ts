// quests/questGuideLinks.ts — what a wiki link in a quest's Wiki guide opens in the app (owner, 2026-12-07:
// "links are not obvious"): another quest the catalog holds (its page in the tab), an item the quest data
// knows (the item card), an NPC or mob the app has a page for (the Mobs tab), a zone the zone table knows
// (the Maps tab). Anything else is no app link (the screen leaves it a wiki name). Pure: the screen hands
// in its lookups (QuestWikiGuide.tsx), so the order and the spelling rules are tested on their own.
//
// THE ORDER is the specific before the general: a quest page, then an item (an item page is never a quest
// page), then an NPC (a mob page), then a zone (a zone named like an NPC is rare: the NPC wins, as on the
// wiki, where the page is the NPC's). The link's page is tried first, then its words ("[[A Dark Reaver|Dark
// Reaver]]": the item is "Dark Reaver"), each as written and then case-folded (the wiki's own pages differ
// in case: "SoulFire" and "Soulfire").

export type QuestGuideLinkKind = 'quest' | 'item' | 'npc' | 'zone'

export interface QuestGuideLink {
  kind: QuestGuideLinkKind
  /** the name the app knows it by (the catalog page, the item record, the mob's name, the zone's spelling) */
  name: string
}

/** One lookup: the app's own name for a spelling, or undefined. */
export type QuestGuideLookup = (name: string) => string | undefined

export interface QuestGuideLookups {
  quest: QuestGuideLookup
  item: QuestGuideLookup
  npc: QuestGuideLookup
  zone: QuestGuideLookup
}

/** A lookup over a record's keys: as written, then case-folded. */
export function keyLookup(keys: Iterable<string>): QuestGuideLookup {
  const all = new Set(keys)
  const folded = new Map<string, string>()
  for (const k of all) if (!folded.has(k.toLowerCase())) folded.set(k.toLowerCase(), k)
  return (name) => (all.has(name) ? name : folded.get(name.toLowerCase()))
}

const ORDER: readonly QuestGuideLinkKind[] = ['quest', 'item', 'npc', 'zone']

/** What a link opens, or undefined. `self` (the guide's own quest) is never a link to itself. */
export function questGuideLink(page: string, words: string, look: QuestGuideLookups, self?: string): QuestGuideLink | undefined {
  const spellings = [...new Set([page, words].map((s) => s.trim()).filter((s) => s !== ''))]
  for (const kind of ORDER) {
    for (const s of spellings) {
      const name = look[kind](s)
      if (name === undefined || (kind === 'quest' && name === self)) continue
      return { kind, name }
    }
  }
  return undefined
}
