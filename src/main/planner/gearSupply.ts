// planner/gearSupply.ts — the committed catalogs behind a gear row's `supply` (void mote ranking).
//
// Only the file reads live here; the folding is `shared/planner/supplyContext.ts` and the estimate
// `shared/planner/itemSupply.ts`. Built on the first gear index build and kept for the process.

import bossesJson from '../../renderer/src/data/eqlegends/bosses.json'
import dropGroupsJson from '../../renderer/src/data/eqlegends/dropGroups.json'
// The mob catalog is a file read on first use (data/corpusFiles.ts).
import { readCorpus } from '../data/corpusFiles'
import poskyJson from '../../renderer/src/data/eqlegends/posky.json'
import questsJson from '../../renderer/src/data/eqlegends/quests.json'
import respawnsJson from '../data/respawns.json'
import type { SourceIndex } from '../../shared/itemSources'
import { eraVersion } from '../../shared/metInLog'
import type { SupplyContext } from '../../shared/planner/itemSupply'
import { soleDroppers, type SoleDropItem } from '../../shared/planner/soleDroppers'
import { supplyContextOf, type SupplyData } from '../../shared/planner/supplyContext'
import type { ItemDbFile } from '../itemsDb'

let COMMITTED: { sources: SourceIndex; items: ItemDbFile | undefined; at: number; ctx: SupplyContext } | null = null

/** Not a Magic Item and no stat, save or effect: plain gear (`soleDroppers.ts`). No stat block is not plain: nothing is known. */
function plainGear(stats: ItemDbFile['items'][string]['stats']): boolean {
  if (stats === undefined) return false
  return !stats.flags.includes('Magic Item') && stats.stats.length === 0 && stats.saves.length === 0 && stats.effects.length === 0
}

/** One item page as the sole-dropper rule reads it. */
function soleDropItem(entry: ItemDbFile['items'][string]): SoleDropItem {
  return {
    name: entry.name ?? entry.page,
    slotted: (entry.stats?.slot ?? '').trim() !== '',
    plain: plainGear(entry.stats),
    crafted: entry.playerCrafted === true,
    gone: entry.doesNotExist === true,
    dropsFrom: entry.dropsFrom ?? []
  }
}

/** Each page once: a page with an `|itemname` alias sits under two keys. */
function* itemPages(items: ItemDbFile): Generator<SoleDropItem> {
  const seen = new Set<string>()
  for (const entry of Object.values(items.items)) {
    if (seen.has(entry.page)) continue
    seen.add(entry.page)
    yield soleDropItem(entry)
  }
}

let SOLE: { items: ItemDbFile; at: number; set: Set<string> } | null = null

/** The mobs that alone drop some piece of gear, over the committed item file (the Zone & loot overlay reads it too).
 *  Kept per `eraVersion()`: an out-of-era mob is no sole dropper, and the Dec 8 launch lifts the Kunark ones. */
export function committedSoleDroppers(items: ItemDbFile): Set<string> {
  const at = eraVersion()
  if (SOLE?.items === items && SOLE.at === at) return SOLE.set
  SOLE = { items, at, set: soleDroppers(itemPages(items), (readCorpus('mobs') as { mobs: SupplyData['mobs'] }).mobs) }
  return SOLE.set
}

/**
 * The committed files' lookups, for the source index the build is using; with the item file, the
 * mobs that alone drop some piece of gear (`soleDroppers`) too.
 */
export function committedSupplyContext(sources: SourceIndex, items?: ItemDbFile): SupplyContext {
  const at = eraVersion()
  if (COMMITTED?.sources === sources && COMMITTED.items === items && COMMITTED.at === at) return COMMITTED.ctx
  // Read through `unknown`: each JSON's inferred type changes with the data.
  const data: SupplyData = {
    mobs: (readCorpus('mobs') as { mobs: SupplyData['mobs'] }).mobs,
    respawns: (respawnsJson as unknown as { rows: SupplyData['respawns'] }).rows,
    targets: (bossesJson as unknown as { targets: SupplyData['targets'] }).targets,
    quests: (questsJson as unknown as { quests: SupplyData['quests'] }).quests,
    sky: (poskyJson as unknown as { quests: SupplyData['sky'] }).quests,
    groups: (dropGroupsJson as unknown as { groups: SupplyData['groups'] }).groups
  }
  const ctx = supplyContextOf(data, sources)
  if (items !== undefined) ctx.soleDroppers = committedSoleDroppers(items)
  COMMITTED = { sources, items, at, ctx }
  return COMMITTED.ctx
}
