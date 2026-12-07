// logArchive/exportKeep.ts — an archive keeps the character's `/outputfile` exports and per-storage held counts.
//
// Owner, 2026-12-06: "when we archive a log, it needs to save off the last inventory export, and, the last
// hoard/tradeskill depot info". The game rewrites `<Name>_<server>-Inventory.txt` whole on every run and keeps no
// history (MEASURED.md "A field export keeps the bank"), so an export taken with the Dragon's Hoard open was lost the
// moment a later one was taken without it.
//
// On archiving (`rotateNow`, the manual archive and the automatic one at 100 MB) this writes, beside the segment:
//   <id>.inventory.txt     a byte copy of the character's inventory export, its mtime kept on the copy
//   <id>.spellbook.txt / <id>.faction.txt / <id>.achievements.txt   the same for those exports, when they exist
//   <id>.storages.json     the app's per-storage snapshot (shared/outputs/archivedStorages.ts), each storage with the
//                          time of the export it came from
// and on every inventory read `withArchivedStorages` fills the storages the live state never held from the newest
// archived snapshot that has them. Every file is named `<segment id>.<what>`, so whatever removes an archive by its id
// removes these with it (the app has no archive delete today; a player's own clean-up of companion-archive by name
// takes them together).
//
// No Electron, no store: the caller resolves the files, the snapshots and the folder (tests/archiveExports.test.mts).

import { copyFileSync, existsSync, readdirSync, readFileSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { fillMissingStorages, parseArchivedStorages, type ArchivedStorages } from '../../shared/outputs/archivedStorages'
import type { HeldStorage, StorageSnapshots } from '../../shared/outputs/storageSnapshots'

/** The exports an archive copies: the inventory is the one the owner asked for, the rest come along for free. */
export const KEPT_EXPORT_KINDS = ['inventory', 'spellbook', 'faction', 'achievements'] as const
export type KeptExportKind = (typeof KEPT_EXPORT_KINDS)[number]

export const keptExportPath = (dir: string, id: string, kind: KeptExportKind): string => join(dir, `${id}.${kind}.txt`)
export const keptStoragesPath = (dir: string, id: string): string => join(dir, `${id}.storages.json`)

export interface KeepInput {
  /** the character id the segment belongs to */
  character: string
  /** each kind's export file for this character, or null/absent when there is none */
  files: Partial<Record<KeptExportKind, string | null>>
  /** the live per-storage snapshots (`ProgressState.inventoryStorages`) */
  storages: StorageSnapshots | undefined
  now: number
}

export interface KeepResult {
  copied: KeptExportKind[]
  storages: HeldStorage[]
}

/** Write through a temp name so a crash never leaves half a file under the real one. */
function writeAtomic(path: string, text: string): void {
  const tmp = `${path}.tmp`
  writeFileSync(tmp, text, 'utf8')
  renameSync(tmp, path)
}

/** A byte copy that keeps the source's modification time (the export's own age). */
function copyKeepingTime(from: string, to: string): number {
  const mtime = statSync(from).mtime
  const tmp = `${to}.tmp`
  copyFileSync(from, tmp)
  utimesSync(tmp, mtime, mtime)
  renameSync(tmp, to)
  return mtime.getTime()
}

/** Keep the exports and the storages beside segment `id`. Each file is kept or not on its own; one failure costs
 *  only that file, and is thrown to the caller after the rest are written. */
export function keepArchiveExports(dir: string, id: string, input: KeepInput): KeepResult {
  const copied: KeptExportKind[] = []
  let inventoryFile: ArchivedStorages['inventoryFile'] = null
  const errors: string[] = []
  for (const kind of KEPT_EXPORT_KINDS) {
    const file = input.files[kind]
    if (file === null || file === undefined || !existsSync(file)) continue
    try {
      const mtimeMs = copyKeepingTime(file, keptExportPath(dir, id, kind))
      copied.push(kind)
      if (kind === 'inventory') inventoryFile = { name: basename(file), mtimeMs }
    } catch (err) {
      rmSync(`${keptExportPath(dir, id, kind)}.tmp`, { force: true })
      errors.push(`${kind}: ${(err as Error).message}`)
    }
  }
  const storages = input.storages ?? {}
  const kept: ArchivedStorages = { v: 1, character: input.character, segmentId: id, keptAt: input.now, inventoryFile, storages }
  writeAtomic(keptStoragesPath(dir, id), `${JSON.stringify(kept)}\n`)
  if (errors.length > 0) throw new Error(`kept the storages, but not every export (${errors.join('; ')})`)
  return { copied, storages: Object.keys(storages) as HeldStorage[] }
}

/** Every archived storages file of this character in `dir`; unreadable or foreign files are skipped. */
export function archivedStoragesFor(dir: string, character: string): ArchivedStorages[] {
  let names: string[]
  try {
    names = readdirSync(dir)
  } catch {
    return []
  }
  const out: ArchivedStorages[] = []
  for (const name of names) {
    if (!name.endsWith('.storages.json')) continue
    try {
      const kept = parseArchivedStorages(readFileSync(join(dir, name), 'utf8'))
      if (kept !== null && kept.character === character) out.push(kept)
    } catch {
      // A file that cannot be read is no evidence: skip it.
    }
  }
  return out
}

/** The live snapshots with the storages they never held filled from this character's archives. */
export function withArchivedStorages(
  dir: string,
  character: string,
  live: StorageSnapshots | undefined
): { storages: StorageSnapshots | undefined; restored: HeldStorage[] } {
  return fillMissingStorages(live, archivedStoragesFor(dir, character))
}
