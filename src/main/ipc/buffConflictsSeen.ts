// IPC: the local buff conflict map (fork #13; rules in shared/buffConflictsSeen.ts).
//
// WHY MAIN FILES IT AND NOT THE ENGINE. The engine's `buffConflicts` module already reads the
// blocked lines, and counts every (spell, blocker) over the whole log it read (`pairs`, with
// `since`, the log clock of its first line). Persisting from the engine would mean a third file on
// the `stateDir` handover (`dataServer/artifactOwner.ts`), its seed on `session.attach`, and the
// archive stash (`logArchive/engineBuckets.ts`): a protocol change for a map of a few dozen pairs.
// The engine re-reads the whole log on every start, so main only has to file what it reports under
// the log it came from: one bucket per (log file name, first line's clock), REPLACED on every
// refresh, and every other bucket (another character, a log since archived) kept. A log that is
// archived starts a new bucket, as its first line changes. So no line is counted twice, except
// the lines between an archive and the next launch, which the old bucket also holds until then.
//
// WHEN. Every minute, and on each ask, once the engine says its read is live (a fold still
// catching up holds part of the log, and would shrink the bucket until it finished), and only when
// the module's cursor moved or the log changed since the map was last filed (main counts every
// cursor it is sent, `gapSourceMoves.ts`): a quiet minute asks the engine nothing. It never reads the
// log itself. The write is the resist ledger's: durable, coalesced on identical bytes, quiet on a
// full disk.
//
// BACKFILL is the engine's re-read: the first launch with this build files the attached log's
// whole history, and each other character's as it is attached. Archived logs are not re-read
// (gigabytes on the owner's machine, for a map the live logs fill in a session or two).

import { app, ipcMain } from 'electron'
import { basename, join } from 'node:path'
import { IPC } from '../../shared/ipc'
import type { BuffConflictsSnap } from '../../shared/buffConflicts'
import { poolSeenBlocks, withEngineSnap, type SeenBlockPair, type SeenBlocksFile } from '../../shared/buffConflictsSeen'
import { SEEN_BLOCKS_FILE, loadSeenBlocksFile, seenBlocksJson } from '../buffConflictsSeenFile'
import { engineSaidLive } from '../dataServer/logReadState'
import { serveModuleSnapshot } from '../dataServer/serveShim'
import { logError, logInfo } from '../errorLog'
import { moveCount } from '../gapSourceMoves'
import { createLedgerWriter } from '../resist/ledgerFile'
import { getActiveLogPath } from '../store'

const REFRESH_MS = 60_000
const MODULE = 'buffConflicts'

/** The log and the module's cursor count the map was last filed at: a tick with neither moved asks
 *  the engine nothing. */
let filedAt: { logPath: string; moves: number } | null = null

let file: SeenBlocksFile | null = null
const writer = createLedgerWriter()

function seenPath(): string {
  return join(app.getPath('userData'), SEEN_BLOCKS_FILE)
}

function current(): SeenBlocksFile {
  if (file !== null) return file
  const load = loadSeenBlocksFile(seenPath())
  if (load.notice !== undefined) logInfo(`[buffConflictsSeen] ${load.notice}`)
  file = load.file
  return file
}

/** File the engine's newest pairs under the attached log, and write the map when it changed. */
async function refresh(): Promise<void> {
  const logPath = getActiveLogPath()
  if (logPath === undefined || !engineSaidLive()) return
  // Read before the ask: a cursor that moves while it is out is filed on the next tick.
  const moves = moveCount([MODULE])
  if (filedAt !== null && filedAt.logPath === logPath && filedAt.moves === moves) return
  const snap = (await serveModuleSnapshot(MODULE))?.state as BuffConflictsSnap | undefined
  const next = withEngineSnap(current(), basename(logPath.replace(/\\/g, '/')), snap)
  if (next === null) return
  file = next
  const out = await writer.writeAsync(app.getPath('userData'), seenPath(), seenBlocksJson(next))
  if (out.status === 'failed') {
    if (out.report === true) logError('main:buffConflictsSeen', { message: `${SEEN_BLOCKS_FILE} write failed`, err: out.err })
    return
  }
  // 'busy' (a write already running) and 'paused' (the backoff after a failure) wrote nothing:
  // leave filedAt alone so the next tick tries again.
  if (out.status !== 'written' && out.status !== 'unchanged') return
  filedAt = { logPath, moves }
}

async function seenNow(): Promise<SeenBlockPair[]> {
  try {
    await refresh()
  } catch (err) {
    logInfo('[buffConflictsSeen] refresh failed; answering from the file', err)
  }
  return poolSeenBlocks(current())
}

export function registerBuffConflictsSeenIpc(): void {
  ipcMain.handle(IPC.buffConflictsSeen, () => seenNow())
  setInterval(() => {
    void refresh().catch(() => undefined)
  }, REFRESH_MS).unref()
}
