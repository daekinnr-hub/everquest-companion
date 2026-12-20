// shared/gapPageEra.ts — the era a Gaps row's Copy wiki page writes and what it stands on, for the details
// pane's Classic / Kunark choice beside Copy (owner, 2026-12-10; the rule: shared/wikiPageEra.ts). Each
// domain's era comes from the same facts its page is built from (wikiPage.ts), so the choice shows what
// Copy writes.

import type { KillMap } from './kills'
import type { GapDomain, GapRow } from './gaps'
import type { LootEvent } from './types'
import { questLogOf } from './gapQuests'
import { questPageEra } from './gapQuestPage'
import { itemPageParts, mobFacts, pageContext, wikiPageText, type MobSightings, type PageContext, type PageExtras } from './wikiPage'
import { bannerEraOf, firstSeenOf, itemPageEra, npcPageEra, pickPageEra, type PageEraPick } from './wikiPageEra'

const npcEra = (row: GapRow, c: PageContext): PageEraPick => npcPageEra(mobFacts(row, [], c.kills, { ...c.seen, zoneName: c.zoneName }))

/** Each page domain's era: the item's, the NPC's, the spell's, the quest draft's. */
const ERA_OF: Partial<Record<GapDomain, (row: GapRow, c: PageContext) => PageEraPick>> = {
  item: (row, c) => itemPageEra(itemPageParts(row, c)),
  mob: npcEra,
  merchant: npcEra,
  spell: (row) => pickPageEra([], firstSeenOf(row).firstSeen),
  quest: (row) => questPageEra(questLogOf(row) ?? { npcs: [], steps: [], reruns: 0 })
}

/**
 * The era on the row's page; undefined when its Copy writes no whole page (lines to add, a field, a
 * redirect): its text opens with no banner. `kills` must be a `killIndex` result, as `wikiPageText` asks.
 */
export function wikiPageEra(row: GapRow, loot: readonly LootEvent[], kills: KillMap, seen: MobSightings & PageExtras = {}): PageEraPick | undefined {
  if (bannerEraOf(wikiPageText(row, loot, kills, seen)) === undefined) return undefined
  return ERA_OF[row.domain]?.(row, pageContext(loot, kills, seen))
}
