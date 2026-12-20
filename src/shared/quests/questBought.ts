// quests/questBought.ts: what the log saw paid for an item, by the Quests tab's counting key. The
// Factions tab asks it for every turn-in item of every quest that raises a faction, so the purchases
// are keyed once per list instead of being cleaned and walked again for each item.

import type { BoughtRow } from '../crafting'
import { perObject } from '../gapMemo'
import { questCountKey } from './questEvidence'

/** The purchases by counting key; of two that share one, the first listed. */
const byKey = perObject((bought: readonly BoughtRow[]): ReadonlyMap<string, BoughtRow> => {
  const out = new Map<string, BoughtRow>()
  for (const b of bought) {
    const key = questCountKey(b.item)
    if (!out.has(key)) out.set(key, b)
  }
  return out
})

/** The newest purchase of the item the log saw, matched by the Quests tab's counting key. */
export function boughtOf(item: string, bought: readonly BoughtRow[] | undefined): BoughtRow | undefined {
  return bought === undefined ? undefined : byKey(bought).get(questCountKey(item))
}
