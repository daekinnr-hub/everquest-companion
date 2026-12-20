// main/zoneLootPack.ts — the Zone & loot overlay's data for one zone (owner, 2026-11-28), built from
// the committed files main already holds: the mob catalog, the item data, the wiki respawns, the
// raid roster and the drop groups. Local only: nothing here reads the wiki. The last few zones are
// kept, because the overlay asks again on every zone line.

import bossesJson from '../renderer/src/data/eqlegends/bosses.json'
import dropGroupsJson from '../renderer/src/data/eqlegends/dropGroups.json'
import respawnsJson from './data/respawns.json'
import type { DropGroups } from '../shared/gapDrops'
import { mobOutOfEra } from '../shared/mobEra'
import { eraVersion } from '../shared/metInLog'
import { raidFactsOf } from '../shared/planner/itemSupply'
import type { RaidTarget } from '../shared/types'
import type { ZoneLootPack } from '../shared/zoneLoot'
import { buildZoneLootPack, zoneCatalogMobs, type ZoneLootItemFacts, type ZoneLootSources } from '../shared/zoneLootBuild'
// The corpus is a file read on first use, not an inlined import (data/corpusFiles.ts).
import { readCorpus } from './data/corpusFiles'
import { itemDb } from './itemLookup'
import { itemKey, knowledgeFromDb, type ItemDbFile } from './itemsDb'
import { withResearchedClasses } from './itemsResearch'
import { committedSoleDroppers } from './planner/gearSupply'
import { mobCatalog } from './mobLookupLocal'

let SOURCES: ZoneLootSources | null = null

function itemFacts(name: string): ZoneLootItemFacts | null {
  const entry = itemDb().get(itemKey(name))
  if (!entry) return null
  const k = withResearchedClasses(knowledgeFromDb(entry))
  return { stats: k.stats, recipes: (k.recipes?.length ?? 0) > 0, quest: k.quest || k.questUses.length > 0, lore: k.lore }
}

function sources(): ZoneLootSources {
  if (SOURCES) return SOURCES
  const respawns = new Map((respawnsJson as { rows: { key: string; text: string; seconds?: number }[] }).rows.map((r) => [r.key, r]))
  SOURCES = {
    item: itemFacts,
    respawn: (name) => respawns.get(name.trim().toLowerCase()) ?? null,
    raidMobs: raidFactsOf((bossesJson as unknown as { targets: RaidTarget[] }).targets).mobs,
    groups: (dropGroupsJson as unknown as { groups: DropGroups }).groups,
    outOfEra: mobOutOfEra,
    soleDroppers: committedSoleDroppers(readCorpus('items') as ItemDbFile)
  }
  return SOURCES
}

const KEPT = 4
const packs = new Map<string, ZoneLootPack>()
/** The `eraVersion()` the packs were built at: a box in Preferences > Expansions or a release date
 *  passing moves it (`shared/eraScope.ts`), and every pack's out-of-era marks with it. */
let packsAt = -1

/** The pack for the zone the log names; an empty pack for a blank zone. */
export function zoneLootPack(zoneRaw: string): ZoneLootPack {
  const at = eraVersion()
  if (at !== packsAt) {
    packs.clear()
    packsAt = at
    SOURCES = null // its sole droppers are an era answer too (gearSupply.ts committedSoleDroppers)
  }
  const hit = packs.get(zoneRaw)
  if (hit) return hit
  const pack = buildZoneLootPack(zoneRaw, zoneCatalogMobs(zoneRaw, mobCatalog()), sources())
  const oldest = packs.size >= KEPT ? packs.keys().next().value : undefined
  if (oldest !== undefined) packs.delete(oldest)
  packs.set(zoneRaw, pack)
  return pack
}
