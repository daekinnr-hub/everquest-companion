// collections/useCollections.ts — the Collections tab's three sources, joined:
//   - the book, from main (`collectionsCatalogue`: the install's Resources/Collection*.txt; useCollected.ts);
//   - where the character in play holds each item, from the one ownership read every screen shares
//     (`useGearOwnership`: their newest `/outputfile inventory` dump, re-asked when main picks up a
//     rewritten dump, with a done page's pieces the dump names nowhere already added as `collection` rows,
//     shared/owned.ts), so this tab and the Gear, Plan, Pets and Gaps screens say the same thing;
//   - which chapters are done, from the achievements dump (`Collections: <chapter>`), re-asked by
//     useAchievementBook when that dump is re-read, OR from the log's completion of that achievement
//     (the `achievementLog` module, which also files the client's `You have completed the collection
//     chapter <chapter>.`), so a chapter finished after the export reads done (`chapterDoneOf`).
// The tab is keyed by character (App.tsx), so a character switch remounts it and asks again.

import { useMemo } from 'react'
import type { CollectionsPayload } from '@shared/collections/catalogue'
import { heldByItemFromEntries, type HeldCopy } from '@shared/collections/held'
import { chapterDoneOf } from '@shared/collections/view'
import { ACHIEVEMENT_LOG_MODULE, type AchievementLogSnap } from '@shared/achievementLog'
import { useAchievementBook } from '../achievements/useAchievementBook'
import { useGearOwnership } from '../gear/gearData'
import { useModule } from '../../lib/useModule'
import { useCollectionsCatalogue } from './useCollected'

export interface CollectionsData {
  /** the first catalogue read has settled */
  ready: boolean
  payload: CollectionsPayload
  /** itemId -> copies; a done page's pieces read "In collection" (shared/owned.ts) */
  held: ReadonlyMap<number, readonly HeldCopy[]>
  /** the inventory dump's own time, or null when there is none */
  dumpedAt: number | null
  /** chapterId -> done (true/false), the dump OR the log; absent when neither says */
  chapterDone: ReadonlyMap<number, boolean>
  achievementsReadAt: number | null
}

export function useCollections(): CollectionsData {
  const { ready, payload } = useCollectionsCatalogue()
  const own = useGearOwnership().payload
  const { book, readAt } = useAchievementBook()
  const logged = useModule<AchievementLogSnap>(ACHIEVEMENT_LOG_MODULE)
  const held = useMemo(() => heldByItemFromEntries(payload.catalogue, own.entries), [own, payload])
  const chapterDone = useMemo(() => chapterDoneOf(payload.catalogue.chapters, book, logged), [book, logged, payload])
  const dumped = own.loadedAt ? Date.parse(own.loadedAt) : NaN
  return { ready, payload, held, dumpedAt: Number.isFinite(dumped) ? dumped : null, chapterDone, achievementsReadAt: readAt }
}
