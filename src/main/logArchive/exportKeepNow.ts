// logArchive/exportKeepNow.ts — exportKeep.ts wired to the app: the character's export files, its stored
// per-storage snapshots, the archive folder and the log. The caller passes the character, so this module never
// imports the session (session.ts calls `storagesBeforeRead`).

import { join } from 'node:path'
import { findOutputFile } from '../outputs'
import { characterId, eqLogsDir } from '../log/config'
import { readProgress } from '../store'
import { logInfo } from '../errorLog'
import { HELD_STORAGE_LABEL, type StorageSnapshots } from '../../shared/outputs/storageSnapshots'
import type { CharacterRef } from '../../shared/types'
import { KEPT_EXPORT_KINDS, keepArchiveExports, withArchivedStorages } from './exportKeep'

/** On archiving: keep the character's exports and per-storage counts beside segment `id`, only when the character
 *  still in play is the one archived (`expected`, its character id). Never throws. */
export function keepExportsBeside(dir: string, id: string, c: CharacterRef | null, expected: string): void {
  if (c === null || characterId(c) !== expected) return
  try {
    const files = Object.fromEntries(KEPT_EXPORT_KINDS.map((k) => [k, findOutputFile(k, c.name, c.server)]))
    const charId = characterId(c)
    const r = keepArchiveExports(dir, id, { character: charId, files, storages: readProgress(charId).inventoryStorages, now: Date.now() })
    const what = r.copied.length === 0 ? 'no export to copy' : `copied ${r.copied.join(', ')}`
    logInfo(`[everquest-companion] log archive: kept the exports of ${id} (${what}; storages: ${r.storages.join(', ') || 'none'})`)
  } catch (err) {
    logInfo(`[everquest-companion] log archive: the exports of ${id} were not all kept: ${(err as Error).message}`)
  }
}

/** Before an inventory read: the stored snapshots, with the storages they never held filled from the archives
 *  ("Dragon's Hoard" from the newest archived export that had it, at that export's time). */
export function storagesBeforeRead(charId: string): StorageSnapshots | undefined {
  const live = readProgress(charId).inventoryStorages
  try {
    const { storages, restored } = withArchivedStorages(join(eqLogsDir(), 'companion-archive'), charId, live)
    if (restored.length > 0) {
      logInfo(`[everquest-companion] inventory: ${restored.map((s) => HELD_STORAGE_LABEL[s]).join(', ')} taken from an archived export`)
    }
    return storages
  } catch {
    return live
  }
}
