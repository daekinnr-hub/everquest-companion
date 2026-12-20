// main/owned/ownedFor.ts — THE OWNED SEAM ON THE MAIN SIDE, for a reader main serves by itself (Gaps, All
// characters: other characters' exports, read in main). The renderer's seam (`useGearOwnership` ->
// `withCollection`, shared/owned.ts) needs the window's achievement log; another character has none here, so
// a page is done from that character's own achievements export (`pageDoneOf` with no log; no `collectionLog`
// either, so a piece Auto-collect stored counts here once its page's achievement is in the export), and a piece's +N
// from that character's stored snapshots (`tiersFromStorages`). The owner, 2026-12-08: "if we are ignoring
// collection items that could help yes fix".
//
// Never call this for the payload the renderer wraps itself (ipc/planner.ts `gearOwnership`): the book would
// be added twice.

import { join } from 'node:path'
import { heldByItemFromEntries } from '../../shared/collections/held'
import { tiersFromStorages } from '../../shared/collections/tierSeen'
import { collectedItems, pageDoneOf } from '../../shared/collections/view'
import { withCollection } from '../../shared/owned'
import type { StorageSnapshots } from '../../shared/outputs/storageSnapshots'
import { ownershipPayload, type OwnershipPayload } from '../../shared/planner/ownership'
import { readCollections } from '../ipc/collections'
import { effectiveEqRoot } from '../log/config'
import { loadInventoryDump } from '../outputs'
import { loadAchievementBook } from '../outputs/achievementBook'

/** A character's inventory export as the ownership payload, with the pieces in its collection book added. */
export function ownedPayloadFor(name: string, server: string, storages: StorageSnapshots | undefined): OwnershipPayload {
  const payload = ownershipPayload(loadInventoryDump(name, server))
  const { catalogue } = readCollections(join(effectiveEqRoot(), 'Resources'))
  if (catalogue.items.length === 0) return payload
  const pageDone = pageDoneOf(catalogue.pages, loadAchievementBook(name, server), null)
  const held = heldByItemFromEntries(catalogue, payload.entries)
  return withCollection(payload, collectedItems(catalogue, held, pageDone, { tiers: tiersFromStorages(storages) }))
}
