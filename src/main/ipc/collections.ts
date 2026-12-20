// IPC: THE COLLECTIONS BOOK (plans/2026-12-02-collections.md) — the five caret tables the game
// client keeps in `<install>/Resources` (`CollectionBooks/Chapters/Pages/ItemPages/Items.txt`),
// parsed by shared/collections/catalogue.ts.
//
// READ FROM THE PLAYER'S OWN INSTALL, the way `spells_us.txt` is: the files follow the player's
// patch, and nothing of the game's is copied into this repo. (Source question to the owner,
// 2026-12-02: read the install, or copy the tables at build time; built as the first while the
// answer is pending. Only this file changes if the answer is the second.)
//
// KEPT BY THE FILES' OWN MTIMES: every ask stats the five files and re-parses only when one moved,
// so a game patch is picked up without a restart, and a re-render costs five stats.
//
// NEVER REJECTS: a missing file is named in `missing` and the tab says so.

import { statSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ipcMain } from 'electron'
import { IPC } from '../../shared/ipc'
import {
  COLLECTION_ACHIEVEMENTS_FILE,
  COLLECTION_FILE_NAMES,
  EMPTY_CATALOGUE,
  parseCollectionCatalogue,
  type CollectionFiles,
  type CollectionsPayload
} from '../../shared/collections/catalogue'
import { effectiveEqRoot } from '../log/config'

let memo: { key: string; payload: CollectionsPayload } | null = null

/** Read (or reuse) the catalogue under `resourcesDir`. Exported for tests of the file handling. */
export function readCollections(resourcesDir: string): CollectionsPayload {
  const stamps: string[] = []
  const missing: string[] = []
  let newest = 0
  for (const name of Object.values(COLLECTION_FILE_NAMES)) {
    try {
      const st = statSync(join(resourcesDir, name))
      stamps.push(`${name}:${st.mtimeMs}:${st.size}`)
      newest = Math.max(newest, st.mtimeMs)
    } catch {
      missing.push(name)
    }
  }
  // The achievements table is optional (it names the pages' achievements, plans/2026-12-08-patch-check.md):
  // stamped when present, never "missing".
  let achievements: string | undefined
  try {
    const st = statSync(join(resourcesDir, COLLECTION_ACHIEVEMENTS_FILE))
    stamps.push(`achievements:${st.mtimeMs}:${st.size}`)
  } catch {
    // no table: pages read done by their title's achievement name
  }
  const key = `${resourcesDir}|${stamps.join('|')}`
  if (memo?.key === key) return memo.payload
  let payload: CollectionsPayload
  if (missing.length > 0) {
    payload = { catalogue: EMPTY_CATALOGUE, dir: null, writtenAt: null, missing }
  } else {
    try {
      const files = Object.fromEntries(
        Object.entries(COLLECTION_FILE_NAMES).map(([role, name]) => [role, readFileSync(join(resourcesDir, name), 'utf8')])
      ) as unknown as CollectionFiles
      try {
        achievements = readFileSync(join(resourcesDir, COLLECTION_ACHIEVEMENTS_FILE), 'utf8')
      } catch {
        achievements = undefined
      }
      if (achievements !== undefined) files.achievements = achievements
      payload = { catalogue: parseCollectionCatalogue(files), dir: resourcesDir, writtenAt: new Date(newest).toISOString(), missing: [] }
    } catch {
      payload = { catalogue: EMPTY_CATALOGUE, dir: null, writtenAt: null, missing: Object.values(COLLECTION_FILE_NAMES) }
    }
  }
  memo = { key, payload }
  return payload
}

export function registerCollectionsIpc(): void {
  ipcMain.handle(IPC.collectionsCatalogue, (): CollectionsPayload => readCollections(join(effectiveEqRoot(), 'Resources')))
}
