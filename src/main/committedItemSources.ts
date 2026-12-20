// committedItemSources.ts - the committed mob catalog inverted to item -> drop sources
// (`shared/itemSources.buildSourceIndex`), built on first ask and kept for the process. Shared by
// the gear index and the Loot rows' era marks (`itemLookup.itemMarks`).

import { readCorpus } from './data/corpusFiles'
import type { MobData } from '../shared/types'
import { buildSourceIndex, type SourceIndex } from '../shared/itemSources'

let COMMITTED_SOURCES: SourceIndex | null = null

export function committedSources(): SourceIndex {
  if (COMMITTED_SOURCES !== null) return COMMITTED_SOURCES
  // Read through `unknown`: the JSON's inferred type changes with the data (a refreshed catalog's rows infer as any[]), and this reads the same either way.
  const mobsRaw: unknown = readCorpus('mobs')
  COMMITTED_SOURCES = buildSourceIndex((mobsRaw as MobData).mobs)
  return COMMITTED_SOURCES
}
