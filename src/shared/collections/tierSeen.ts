// shared/collections/tierSeen.ts — THE +N OF A PIECE IN THE COLLECTION BOOK. The inventory export never names a
// piece in the book, so its +N is the one the newest older export that still named it stated (coordinator's
// ruling for the owner, 2026-12-08, plan Q6: "use the +N from the newest older inventory export that still
// named the piece; if none did, show it as unknown. Say in the hover which export it came from").
//
// The game rewrites one export file, so the history is the app's own: the per-storage snapshots main keeps in
// userData (`ProgressState.inventoryStorages`, shared/outputs/storageSnapshots.ts): every storage's newest export,
// the "probably moved" copies, and `tiersSeen`, the items no storage names any more with the +N and time of the
// newest snapshot that named them. One store per app profile, whatever page origin the renderer runs on.

import { namedTiers, type StorageSnapshots } from '../outputs/storageSnapshots'

/** One remembered piece: the highest +N the export stated (0 for a name with none), and the export's own time (ISO). */
export interface TierSeenEntry {
  tier: number
  at: string
}

/** item key (`ownershipKey` / `itemTierKey`) -> what the newest export naming it said. */
export type TierSeen = Readonly<Record<string, TierSeenEntry>>

/** The +N of every item the stored snapshots name or remember, by item key. */
export function tiersFromStorages(storages: StorageSnapshots | undefined): TierSeen {
  const out: Record<string, TierSeenEntry> = {}
  for (const [key, seen] of namedTiers(storages)) out[key] = { tier: seen.tier, at: new Date(seen.at).toISOString() }
  return out
}

/** A log line's time in the same words: "2026-12-08 21:42". */
export function seenLogWords(at: string): string {
  return seenExportWords(at).replace(/^your inventory export of /, '')
}

/** The export a remembered +N came from, in words for a hover: "your inventory export of 2026-12-08 10:33". */
export function seenExportWords(at: string): string {
  const d = new Date(at)
  if (Number.isNaN(d.getTime())) return 'an older inventory export'
  const two = (n: number): string => String(n).padStart(2, '0')
  return `your inventory export of ${String(d.getFullYear())}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`
}
