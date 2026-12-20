// IPC: A CLASS'S HP AND MANA AT A LEVEL, from the install's `Resources/basedata.txt` (shared/classPools.ts has the
// file's columns and what the owner's log settled about them).
//
// READ FROM THE PLAYER'S OWN INSTALL, the way `spells_us.txt` and the Collection tables are: the numbers follow the
// player's patch and nothing of the game's is copied into this repo or shipped. Found and read through
// `gameTextFile.ts` (the one way to read a game file), kept by the file's own stamp: a re-ask costs one stat, and a
// patched file is read again without a restart.
//
// NEVER REJECTS: no file (no install found, a client without it) or a file with no row answers `NO_CLASS_POOLS`, and
// Best in slot keeps the classic formulas.

import { ipcMain } from 'electron'
import { join } from 'node:path'
import { IPC } from '../../shared/ipc'
import { BASEDATA_FILE, NO_CLASS_POOLS, parseBaseData, type ClassPoolsPayload } from '../../shared/classPools'
import { findGameFile, readGameText, sameStamp, type GameFileStamp } from '../gameTextFile'
import { effectiveEqRoot } from '../log/config'

let memo: { path: string; stamp: GameFileStamp; payload: ClassPoolsPayload } | null = null

/** The table under `resourcesDir`, or none. Exported for tests of the file handling. */
export async function readClassPools(resourcesDir: string): Promise<ClassPoolsPayload> {
  const found = await findGameFile(resourcesDir, BASEDATA_FILE)
  if (!found.ok) return NO_CLASS_POOLS
  if (memo !== null && memo.path === found.path && sameStamp(memo.stamp, found.stamp)) return memo.payload
  const read = await readGameText(found.path)
  if (!read.ok) return NO_CLASS_POOLS
  const rows = parseBaseData(read.text)
  const stamp = `${String(read.stamp.mtimeMs)}|${String(read.stamp.size)}`
  const payload: ClassPoolsPayload = rows.length === 0 ? NO_CLASS_POOLS : { rows, file: found.path, stamp }
  memo = { path: found.path, stamp: read.stamp, payload }
  return payload
}

export function registerClassPoolsIpc(): void {
  ipcMain.handle(IPC.classPools, (): Promise<ClassPoolsPayload> => readClassPools(join(effectiveEqRoot(), 'Resources')))
}
