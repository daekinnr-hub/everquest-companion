// collections/useCollected.ts — THE PIECES IN THE COLLECTION BOOK, for every screen that says "you own it"
// (plans/2026-12-08-collections-owned-items.md, shared/owned.ts). The export never names a piece in the book,
// so this joins the three sources that say it is there:
//   - the book, from main (`collectionsCatalogue`: the install's Resources/Collection*.txt), asked once per
//     window and kept (main re-reads the files only when one moved, so a remount repaints at once);
//   - which pages are done, from the achievements export OR the log (`pageDoneOf`);
//   - which pieces the log says Auto-collect stored in the book (the `collectionLog` module), in at once;
//   - the export's own rows, so a piece taken back out (it shows in the export again) is not in the book.
// Each join is kept for the window (lib/kept.ts), so the many readers of what is owned (and every revisit of
// a tab) share one answer instead of walking the book again each.
// `useGearOwnership` reads it and adds the pieces as `collection` rows (`withCollection`), so Gear, BiS, Plan,
// Effects, Gaps and Collections all see them; Pets adds them as a carry lane (`collectionCarryRows`).

import { useEffect, useState } from 'react'
import { EMPTY_CATALOGUE, type CollectionsPayload } from '@shared/collections/catalogue'
import { heldByItemFromEntries } from '@shared/collections/held'
import { collectedItems, pageDoneOf, type CollectedItem } from '@shared/collections/view'
import { ACHIEVEMENT_LOG_MODULE, type AchievementLogSnap } from '@shared/achievementLog'
import { COLLECTION_LOG_MODULE, loggedCollected, loggedTiers, type CollectionLogSnap } from '@shared/collectionLog'
import type { OwnershipPayload } from '@shared/planner/ownership'
import { tiersFromStorages } from '@shared/collections/tierSeen'
import { useHeldProgress } from '../posky/progressStore'
import { useAchievementBook } from '../achievements/useAchievementBook'
import { useModule } from '../../lib/useModule'
import { kept, type Kept } from '../../lib/kept'

const NO_PAYLOAD: CollectionsPayload = { catalogue: EMPTY_CATALOGUE, dir: null, writtenAt: null, missing: [] }

/** The last catalogue this window read: a remount paints with it while it asks again. */
let lastCatalogue: CollectionsPayload | null = null

/** A reply that says what the held catalogue says keeps the held object, so nothing joined on it is worked out again. */
function sharedCatalogue(reply: CollectionsPayload): CollectionsPayload {
  if (lastCatalogue === null || JSON.stringify(lastCatalogue) !== JSON.stringify(reply)) lastCatalogue = reply
  return lastCatalogue
}

/** The collections book from the install; `ready` once the first read settled (a failed read is an empty book). */
export function useCollectionsCatalogue(): { ready: boolean; payload: CollectionsPayload } {
  const [state, setState] = useState<{ ready: boolean; payload: CollectionsPayload }>(() =>
    lastCatalogue === null ? { ready: false, payload: NO_PAYLOAD } : { ready: true, payload: lastCatalogue }
  )
  useEffect(() => {
    let alive = true
    window.eq.collectionsCatalogue().then(
      (reply) => {
        const payload = sharedCatalogue(reply)
        if (alive) setState((prev) => (prev.ready && prev.payload === payload ? prev : { ready: true, payload }))
      },
      () => {
        if (alive) setState((prev) => (prev.ready ? prev : { ready: true, payload: NO_PAYLOAD }))
      }
    )
    return () => {
      alive = false
    }
  }, [])
  return state
}

const JOINS = {
  seen: { last: null } as Kept<ReturnType<typeof tiersFromStorages>>,
  logged: { last: null } as Kept<ReturnType<typeof loggedCollected>>,
  loggedTiers: { last: null } as Kept<ReturnType<typeof loggedTiers>>,
  pageDone: { last: null } as Kept<ReturnType<typeof pageDoneOf>>,
  collected: { last: null } as Kept<CollectedItem[]>
}

/** The pieces in the book, given the export's own payload (before any collection row), each with the +N the
 *  newest older export that named it stated (plan Q6), or none: unknown. */
export function useCollectedItems(own: OwnershipPayload): CollectedItem[] {
  const { payload } = useCollectionsCatalogue()
  const { book } = useAchievementBook()
  const logged = useModule<AchievementLogSnap>(ACHIEVEMENT_LOG_MODULE)
  // The +N history main keeps in userData (storageSnapshots.ts `tiersSeen`), one store per app profile.
  const [progress] = useHeldProgress()
  const storages = progress?.inventoryStorages
  const seen = kept(JOINS.seen, [storages], () => tiersFromStorages(storages))
  const stored = useModule<CollectionLogSnap>(COLLECTION_LOG_MODULE)
  const autoCollected = kept(JOINS.logged, [stored], () => loggedCollected(stored))
  const autoTiers = kept(JOINS.loggedTiers, [stored], () => loggedTiers(stored))
  const pageDone = kept(JOINS.pageDone, [payload, book, logged], () => pageDoneOf(payload.catalogue.pages, book, logged))
  return kept(JOINS.collected, [payload, own, pageDone, seen, autoCollected, autoTiers], () =>
    collectedItems(payload.catalogue, heldByItemFromEntries(payload.catalogue, own.entries), pageDone, { tiers: seen, logged: autoCollected, loggedTiers: autoTiers })
  )
}
