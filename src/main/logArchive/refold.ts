// main/logArchive/refold.ts — FOLD A SEGMENT'S ARCHIVE AGAIN (steps 5.4 and 5.5).
//
// Decompresses the archive into a temp folder laid out as an install (`<root>/Logs/eqlog_….txt`),
// keeping exactly the bytes the segment's totals were taken from: an archive can be longer than
// its segment (phase 3's capture window), and those extra lines are not in the totals. The bytes
// must hash to the segment's own SHA-256, or nothing is folded.
//
// THE CLIENT'S TABLES ARE COPIED BESIDE IT when the caller names where they are. The engine looks
// for `spells_us.txt` two folders up from the log, so a temp folder without them is an install
// without a client. Which files is `resolveSpellFiles`'s answer (another language's
// `spells_<suffix>.txt` when `spells_us.txt` is missing, owner 2026-11-23); each is staged under its
// `_us` name, so the staged install reads the same files the live one does.
//
// The temp folder is removed afterwards, whatever happened. Electron-free: the caller names the
// binary, the tables and the defines.

import { createHash } from 'node:crypto'
import { copyFileSync, createReadStream, createWriteStream, existsSync, mkdirSync, mkdtempSync, rmdirSync, rmSync } from 'node:fs'
import { basename, join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { createGunzip } from 'node:zlib'
import { CAPTURED_MODULES } from '../../shared/logArchive/modules'
import { segmentLogName, type Segment, type SegmentLog } from '../../shared/logArchive/segment'
import { foldWithSecondEngine, type SecondFold, type SecondFoldRequest } from './secondEngine'
import { resolveSpellFiles } from '../resist/spellFiles'
import { readLogPrefix } from './logPrefix'
import type { StashedBucket } from './engineBuckets'

/** The client files the engine reads beside an install's `Logs` folder: each source, and the name it is staged as. */
function tables(from: string): [source: string, staged: string][] {
  const files = resolveSpellFiles(from)
  return [
    [files.table, 'spells_us.txt'],
    [files.str, 'spells_us_str.txt'],
    [files.dbstr, 'dbstr_us.txt']
  ]
}

/** A full fold of a 250 MB log took 55 s; ten minutes is a hung engine, not a slow one. */
const FOLD_TIMEOUT_MS = 10 * 60_000

export interface RefoldDeps {
  bin: string
  spawn: SecondFoldRequest['spawn']
  /** The EverQuest folder to copy the client's tables from, or null to fold without them. */
  tablesRoot: string | null
  defines: SecondFoldRequest['defines']
  clock: SecondFoldRequest['clock']
  /** Where the temp folder is made. */
  workRoot: string
}

export type RefoldResult =
  | { ok: true; fold: SecondFold; stageMs: number; tables: number }
  | { ok: false; reason: string }

/** The live log's name, read back off the archive's (`backup.ts archiveName`); one rule, in the shared segment file. */
export { segmentLogName as liveLogName } from '../../shared/logArchive/segment'

/** Write the first `bytes` bytes of the archive to `dest`; answers their SHA-256 and length. */
async function gunzipPrefix(archive: string, dest: string, bytes: number): Promise<{ sha256: string; bytes: number }> {
  const h = createHash('sha256')
  const out = createWriteStream(dest)
  // A write that fails (a full temp drive) never drains; the wait has to end on the error instead.
  const failed = new Promise<never>((_, reject) => out.once('error', reject))
  failed.catch(() => undefined)
  let n = 0
  for await (const chunk of createReadStream(archive).pipe(createGunzip())) {
    const take = (chunk as Buffer).subarray(0, Math.max(0, bytes - n))
    if (take.length === 0) break
    h.update(take)
    n += take.length
    if (!out.write(take)) await Promise.race([new Promise<void>((r) => out.once('drain', () => r())), failed])
  }
  if (out.errored !== null) throw out.errored
  await new Promise<void>((resolve, reject) => out.end((err?: Error | null) => (err ? reject(err) : resolve())))
  return { sha256: h.digest('hex'), bytes: n }
}

function copyTables(from: string | null, root: string): number {
  if (from === null) return 0
  let n = 0
  for (const [source, staged] of tables(from)) {
    if (!existsSync(source)) continue
    copyFileSync(source, join(root, staged))
    n++
  }
  return n
}

/** Lay the segment's log out in `root` as an install. Answers the log path, or why not. */
export async function stageSegmentLog(segment: Segment, root: string, tablesRoot: string | null): Promise<{ logPath: string; tables: number } | { reason: string }> {
  if (segment.archivePath === null || !existsSync(segment.archivePath)) return { reason: 'its archive is missing' }
  mkdirSync(join(root, 'Logs'), { recursive: true })
  const logPath = join(root, 'Logs', segmentLogName(segment))
  const got = await gunzipPrefix(segment.archivePath, logPath, segment.log.bytes)
  if (got.bytes !== segment.log.bytes || got.sha256 !== segment.log.sha256) {
    return { reason: 'its archive does not hold the lines its totals were taken from' }
  }
  return { logPath, tables: copyTables(tablesRoot, root) }
}

/** The shared parent goes too, unless another refold is using it. */
function removeIfEmpty(dir: string): void {
  try {
    rmdirSync(dir)
  } catch {
    // Not empty, or already gone.
  }
}

/** Run `body` in a fresh temp folder under `deps.workRoot`, removed afterwards whatever happened; a throw is a refusal. */
async function inWorkRoot<T>(deps: RefoldDeps, body: (root: string) => Promise<T | { ok: false; reason: string }>): Promise<T | { ok: false; reason: string }> {
  mkdirSync(deps.workRoot, { recursive: true })
  const root = mkdtempSync(join(deps.workRoot, 'refold-'))
  try {
    return await body(root)
  } catch (err) {
    return { ok: false, reason: (err as Error).message }
  } finally {
    rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
    removeIfEmpty(deps.workRoot)
  }
}

/** The second engine's request for a staged log of `bytes` bytes, read whole (`only` absent) or for some modules. */
function foldRequest(deps: RefoldDeps, logPath: string, bytes: number, only?: readonly string[]): SecondFoldRequest {
  return {
    bin: deps.bin,
    spawn: deps.spawn,
    logPath,
    bytes,
    modules: only ?? CAPTURED_MODULES,
    defines: deps.defines,
    clock: deps.clock,
    timeoutMs: FOLD_TIMEOUT_MS,
    respawnHistory: only === undefined,
    fights: only === undefined
  }
}

/**
 * Fold a segment's archived lines in a second engine and read every module back. `only` names the modules to read
 * instead (the Chat tab reads `chat`, which no segment captures: main/logArchive/chatArchive.ts); then the fight
 * list and the respawn history are not read either.
 */
export function refoldSegment(segment: Segment, deps: RefoldDeps, only?: readonly string[]): Promise<RefoldResult> {
  return inWorkRoot(deps, async (root) => {
    const began = Date.now()
    const staged = await stageSegmentLog(segment, root, deps.tablesRoot)
    if ('reason' in staged) return { ok: false, reason: staged.reason }
    const stageMs = Date.now() - began
    const fold = await foldWithSecondEngine(foldRequest(deps, staged.logPath, segment.log.bytes, only))
    return { ok: true, fold, stageMs, tables: staged.tables }
  })
}

// ---------------------------------------------------------------------------------------------
// ONE LIVE LOG ON ITS OWN (a character with several names, Rulers of Kunark aliases, 2026-12-08).
//
// The running engine folds every name's log as one history, so a capture of it is never one log's
// segment (capture.ts `refused`). Instead the first `bytes` bytes of ONE name's log are copied into a
// temp install under the log's own file name (so the fold's own name is that name's) and folded alone
// in a second engine: the segment then describes exactly the bytes the archive moves out of that file.
//
// `use` RUNS WHILE THAT ENGINE STILL RUNS: the caller builds the segment and moves the log there, right
// after the fold, so the time the game could write to the log between the copy and the move is the
// fold's, not the minute the buckets take. A `use` that has run is always answered, whatever fails
// after it: it may have moved the log.
//
// ITS RESIST AND MESSAGE BUCKETS COME FROM THAT FOLD TOO. The running engine's bucket for the character
// holds every name's lines and cannot be split, so the second engine is given a state folder of its own
// in the temp install, filed under the character's key; once it has written it (`buckets.wait`, its
// first write lands on the 60th live beat) the bucket is read (`buckets.take`) and kept beside the
// segment as the single-name archive keeps the running engine's (engineBuckets.ts).

/** Reading the second engine's own resist and message files (engineBuckets.ts `waitForEngineWrite`, `takeBuckets`). */
export interface BucketReads {
  wait: (stateDir: string) => Promise<unknown>
  take: (stateDir: string, key: string) => Record<string, StashedBucket>
}

export interface LogAloneDeps extends RefoldDeps {
  /** The character's key (`characterId`), which the fold files its buckets under. */
  character: string
  /** Absent: no state folder, no buckets (Back up keeps none). */
  buckets?: BucketReads
}

/** What `use` answered, and the fold's buckets (none when not asked for, or not written). */
export type LogAloneResult<T> = { ok: true; value: T; buckets: Record<string, StashedBucket> } | { ok: false; reason: string }

/** Copy the first `bytes` bytes of the live log into `root` as an install, under its own name. The game only
 *  appends, so those bytes never change while it writes on; the identity is read off the copy. */
export async function stageLivePrefix(logPath: string, bytes: number, root: string, tablesRoot: string | null): Promise<{ logPath: string; log: SegmentLog; tables: number }> {
  mkdirSync(join(root, 'Logs'), { recursive: true })
  const staged = join(root, 'Logs', basename(logPath))
  if (bytes > 0) await pipeline(createReadStream(logPath, { start: 0, end: bytes - 1 }), createWriteStream(staged))
  // Rejects when the copy is short: the log was not the file it was a moment ago.
  const log = await readLogPrefix(staged, bytes)
  return { logPath: staged, log, tables: copyTables(tablesRoot, root) }
}

/** Fold bytes [0, `bytes`) of one live log alone in a second engine, hand `use` what it read while the engine runs,
 *  then take its buckets when asked. */
export async function foldLogAlone<T>(logPath: string, bytes: number, deps: LogAloneDeps, use: (log: SegmentLog, fold: SecondFold) => Promise<T>): Promise<LogAloneResult<T>> {
  let used: { value: T } | null = null
  const r = await inWorkRoot(deps, async (root) => {
    const staged = await stageLivePrefix(logPath, bytes, root, deps.tablesRoot)
    const reads = deps.buckets
    const stateDir = join(root, 'state')
    if (reads !== undefined) mkdirSync(stateDir)
    const state = reads === undefined ? {} : { stateDir, characterKey: deps.character }
    const beforeStop = async (fold: SecondFold): Promise<void> => {
      used = { value: await use(staged.log, fold) }
      if (reads !== undefined) await reads.wait(stateDir)
    }
    await foldWithSecondEngine({ ...foldRequest(deps, staged.logPath, bytes), ...state, beforeStop })
    return { ok: true as const, buckets: reads === undefined ? {} : reads.take(stateDir, deps.character) }
  })
  const done = used as { value: T } | null
  if (done !== null) return { ok: true, value: done.value, buckets: r.ok ? r.buckets : {} }
  return r.ok ? { ok: false, reason: 'the second engine gave nothing to read' } : r
}
