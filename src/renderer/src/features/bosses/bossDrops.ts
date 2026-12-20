// bosses/bossDrops.ts — ONE answer to "which of this boss's drops does the board show", for every reader
// (the List row's drops, the star, the gold i, "Needed for", the loot table, the Tile summary), so a row
// can never show a drop the panel hides (review, 2026-12-11).
//
// The list is main's mob lookup when it resolves the same page: its drops carry the item pages' era
// evidence (`MobDrop.eraTag` / `eraZones`, main/mobDropEra.ts), which a revamp needs - Cazic Thule's
// Fear-revamp table is "Plane of Fear" by zone and out of era by its pages. Until it answers (or when it
// resolves another page) the catalog's own list stands, with the catalog's zones as its only evidence.
// Either way the split is the mob page's (mobs/dropEra.ts splitDropsByEra), so the two never disagree.
// One lookup per page per window: the records are committed data plus your loot, cheap to keep.

import { useSyncExternalStore } from 'react'
import type { MobDrop } from '@shared/types'
import { splitDropsByEra } from '../mobs/dropEra'
import type { EraAsk } from '../../../../shared/eraView'

/** page → the era-annotated drops, or null when the lookup gave nothing usable for that page */
const DROPS = new Map<string, MobDrop[] | null>()
const ASKED = new Set<string>()
const subs = new Set<() => void>()
let queued = false
/** moves once per announcement: the board reads every landed page again (useBossFacts.ts) */
let landed = 0

/**
 * A landed lookup is stored at once and ANNOUNCED once a frame: ~40 answers arriving together make one
 * notification. The board alone listens, and only the entries whose page answered get a new reading
 * (bossReadings.ts), so never the whole board per answer.
 */
function settle(page: string, drops: MobDrop[] | null): void {
  DROPS.set(page, drops)
  if (queued) return
  queued = true
  window.requestAnimationFrame(() => {
    queued = false
    landed += 1
    for (const fn of [...subs]) fn()
  })
}

/** Ask for a page's drops, once per window; a target with no page has none to ask for. */
export function askDrops(page: string | undefined): void {
  if (page === undefined || ASKED.has(page)) return
  ASKED.add(page)
  window.eq
    .lookupMob(page)
    .then((k) => settle(page, k.page === page && k.dropsWiki?.length ? k.dropsWiki : null))
    .catch(() => settle(page, null))
}

function subscribe(fn: () => void): () => void {
  subs.add(fn)
  return () => {
    subs.delete(fn)
  }
}

/** The drops the board shows and the ones it leaves out as out of era, both in page order. */
export interface ShownDrops {
  shown: string[]
  out: string[]
}

/** This page's landed entry: undefined while asked, then the drops or null (both stable identities). */
export const landedDrops = (page: string | undefined): readonly MobDrop[] | null | undefined => (page === undefined ? undefined : DROPS.get(page))

/** The landed drops, else the catalog's own list, split by era. */
export function shownDrops(got: readonly MobDrop[] | null | undefined, catalog: readonly string[], era: EraAsk = true): ShownDrops {
  const split = splitDropsByEra(got ?? catalog.map((item) => ({ item })), era)
  return { shown: split.shown.map((d) => d.item), out: split.out.map((d) => d.item) }
}

/** Moves when lookups have landed since the last render. */
export const useDropsLanded = (): number => useSyncExternalStore(subscribe, () => landed)
