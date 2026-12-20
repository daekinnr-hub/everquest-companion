// shared/outputs/archivedStorages.ts — the per-storage held counts kept beside an archived log, and the fill of
// storages the live state never saw from them. Pure (tests/archivedStorages.test.mts).
//
// Owner, 2026-12-06, after his earlier hoard-open inventory export was lost (the game rewrites
// `<Name>_<server>-Inventory.txt` whole on every run, and the app kept only the newest read): "when we archive a log,
// it needs to save off the last inventory export, and, the last hoard/tradeskill depot info".
//
// So an archive writes `<segment id>.storages.json` (this file's shape) next to its `.log.gz`, and a copy of the
// export itself (`<segment id>.inventory.txt`; src/main/logArchive/exportKeep.ts). On every inventory read, a storage
// the live snapshots have never held (no Dragon's Hoard, no Tradeskill Depot: their rows are written only with their
// window open) is filled from the newest archived snapshot that has it, keeping THAT export's time, so the Exports
// menu says "Dragon's Hoard last seen 16 days ago" rather than nothing. A storage the live state has, even empty, is
// never overwritten: a newer export always wins.

import { HELD_STORAGES, type HeldStorage, type StorageSnapshot, type StorageSnapshots } from './storageSnapshots'

/** What an archive keeps: whose, which segment, when, the export file it copied, and the storages. */
export interface ArchivedStorages {
  v: 1
  /** the character id the segment belongs to (`characterId`: `drywrought_oggok`) */
  character: string
  segmentId: string
  /** epoch ms the archive wrote this */
  keptAt: number
  /** the inventory export copied beside it, or null when the character had none */
  inventoryFile: { name: string; mtimeMs: number } | null
  storages: StorageSnapshots
}

function isSnapshot(v: unknown): v is StorageSnapshot {
  if (typeof v !== 'object' || v === null) return false
  const s = v as { at?: unknown; counts?: unknown }
  if (typeof s.at !== 'number' || !Number.isFinite(s.at)) return false
  if (typeof s.counts !== 'object' || s.counts === null) return false
  return Object.values(s.counts).every((n) => typeof n === 'number' && Number.isFinite(n))
}

/** The kept storages, only the well-formed ones; a storage that does not parse is left out, never guessed. */
function snapshotsOf(v: unknown): StorageSnapshots {
  const out: StorageSnapshots = {}
  if (typeof v !== 'object' || v === null) return out
  for (const st of HELD_STORAGES) {
    const snap = (v as Record<string, unknown>)[st]
    if (isSnapshot(snap)) out[st] = { at: snap.at, counts: { ...snap.counts } }
  }
  return out
}

function inventoryFileOf(v: unknown): ArchivedStorages['inventoryFile'] {
  if (typeof v !== 'object' || v === null) return null
  const f = v as { name?: unknown; mtimeMs?: unknown }
  return typeof f.name === 'string' && typeof f.mtimeMs === 'number' ? { name: f.name, mtimeMs: f.mtimeMs } : null
}

/** A `<id>.storages.json` file's text, or null when it is not one (wrong version, no character, not JSON). */
export function parseArchivedStorages(text: string): ArchivedStorages | null {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return null
  }
  if (typeof raw !== 'object' || raw === null) return null
  const o = raw as Record<string, unknown>
  if (o.v !== 1 || typeof o.character !== 'string' || typeof o.segmentId !== 'string' || typeof o.keptAt !== 'number') return null
  return { v: 1, character: o.character, segmentId: o.segmentId, keptAt: o.keptAt, inventoryFile: inventoryFileOf(o.inventoryFile), storages: snapshotsOf(o.storages) }
}

/**
 * The live snapshots with every storage they lack filled from the archives: for each such storage, the archived
 * snapshot with the newest export time. `restored` names the storages filled, in reading order.
 */
export function fillMissingStorages(
  live: StorageSnapshots | undefined,
  archived: readonly ArchivedStorages[]
): { storages: StorageSnapshots | undefined; restored: HeldStorage[] } {
  const next: StorageSnapshots = { ...(live ?? {}) }
  const restored: HeldStorage[] = []
  for (const st of HELD_STORAGES) {
    if (next[st] !== undefined) continue
    // the key ring travels with the bags in every dump; a live `carried` stored before it was split holds it already
    if (st === 'keyring' && next.carried !== undefined) continue
    let best: StorageSnapshot | undefined
    for (const a of archived) {
      const snap = a.storages[st]
      if (snap !== undefined && (best === undefined || snap.at > best.at)) best = snap
    }
    if (best === undefined) continue
    next[st] = { at: best.at, counts: { ...best.counts } }
    restored.push(st)
  }
  if (restored.length === 0) return { storages: live, restored }
  return { storages: next, restored }
}
