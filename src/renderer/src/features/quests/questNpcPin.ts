// quests/questNpcPin.ts — where the NPC panel's "Show on map" takes an NPC (owner, 2026-12-04, asked
// whether it should ring the NPC's pin the way the Tradeskills merchants do: "sure why not"; audit
// 2026-12-03-new-tabs-cross-links A5): the Zone map on that NPC's own pin, ringed and centred
// (`appRouting.openMapAt`), or null, and the panel opens the NPC's zone alone as before.
//
// THE PIN IS THE MAPS TAB'S OWN. `maps/mapFocus.ts pinTarget` decides, under the Maps tab's era switch:
// the mob page's stated position (`|location`, (y, x) as /loc prints it: WIKI.md) is what the Zone map
// already draws, and nothing new is drawn. A quest page's own giver loc is not a pin and stays text, as a
// recipe guide's merchant loc does (Tradeskills); a common spawn, a page that names several zones, or a
// mob out of era has no pin, and the zone link stands.
//
// WHICH PAGE THE NAME IS. The quest pack names the page when a loose spelling found it
// (`QuestNpcInfo.page`); otherwise the name is the page title, a redirect the catalog lists as
// `otherNames`, or the in-game name several pages can share. Every row any of those finds is tried, and
// the link is offered only when exactly ONE of them has a pin on the NPC's zone map: two pinned pages
// for one name would be a guess.

import type { EraAsk } from '@shared/eraView'
import type { MobEntry } from '@shared/types'
import type { QuestNpcInfo } from '@shared/quests/types'
// RELATIVE value imports, the rule for node-tested pure modules (mapFocus.ts): tests/zoneLinkOpener.test.mts.
import { pinTarget, type MapFocus } from '../maps/mapFocus'
import { MOB_CATALOG } from '../mobs/mobSearch'
import { mobRowsNamed } from '../mobs/mobNameIndex'

/** Every catalog row the NPC's name may be: the page the pack named, then the name as any title or in-game name. */
function rowsFor(name: string, info: QuestNpcInfo, catalog: readonly MobEntry[]): Set<MobEntry> {
  const named = info.page === undefined ? [] : mobRowsNamed(info.page, catalog)
  return new Set([...named, ...mobRowsNamed(name, catalog)])
}

/**
 * The Zone map ask for a quest NPC's pin, or null when the Maps tab would draw no pin for it on the
 * NPC's (first) zone. `eraOnly` is the Maps tab's "Current era only" switch; `catalog` is injectable
 * for the node tests, callers pass nothing.
 */
export function questNpcPin(name: string, info: QuestNpcInfo | undefined, eraOnly: EraAsk, catalog: readonly MobEntry[] = MOB_CATALOG): MapFocus | null {
  const zone = info?.zones?.[0]
  if (info === undefined || info.noPage === true || zone === undefined) return null
  const rows = rowsFor(name, info, catalog)
  const found = new Map<string, MapFocus>()
  for (const row of rows) {
    const target = pinTarget(row, zone, eraOnly)
    if (target !== null) found.set(target.page, target)
  }
  return found.size === 1 ? ([...found.values()][0] ?? null) : null
}
