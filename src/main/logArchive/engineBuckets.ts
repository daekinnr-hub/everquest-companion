// main/logArchive/engineBuckets.ts — RESIST AND LEARNED-MESSAGE HISTORY ACROSS AN ARCHIVE (step 5.2).
//
// The engine keeps `resist-ledger.json` and `message-overlay.json` in the app's data folder, one
// bucket per character. At every attach it empties the attached character's bucket and rebuilds it
// from the log; every other key is seeded and written back unchanged, and every reader pools all
// keys (step 5.1). After an archive the character's bucket shrinks to the fresh log, so this file
// files the archived log's share under a key of its own, `archive:<segment id>`.
//
// WHEN THE BUCKET IS TAKEN, AND WHY NOT AT THE LAUNCH. The copy must hold the archived log's lines
// and nothing else. By the next launch the file no longer does: the engine keeps tailing after the
// move, adds the fresh log's lines to the same bucket and writes it back every minute. Copied then,
// those lines would count twice, once in the copy and once in the next fold of the fresh log. So the
// bucket is READ at the archive, after the capture and before the log is moved, and kept beside the
// segment as `<id>.buckets.json`. It is not written into the engine's files then, because the engine
// owns them while it runs, and a whole write of its store drops a key it was not seeded with. The next launch puts
// it in before the engine is told where its files are (`placeArchivedBuckets`), once: a key that is
// already there is left as it is.
//
// THE FILE MUST BE THIS ATTACH'S WRITE. A file written by an earlier attach can still hold an older
// log's lines under this character. `settle` waits, before the capture, for the engine's next write
// of either file (or its journal), at most 65 s: the engine writes on every 60th beat and the first write of an
// attach always lands, so when neither file changes in that time, a write beat passed with nothing
// new to say and the files already hold this attach's buckets. A second archive of one character in
// one run keeps nothing, because the attach still running holds both logs' lines.
//
// What this misses: what the engine learned after its last write and before the move, under a
// minute. It never counts a line twice.
//
// A RESTORED SEGMENT (step 3.6) is no longer sealed and its lines are back in the live log, so the
// next launch, which the restore itself starts, takes its key out again and deletes its stash.
//
// THE FORMAT IS THE CREATOR'S. Only the two versions below are touched; a file of any other version,
// or one that does not parse, is left alone. Writes are temp + fsync + rename (`writeFileDurable`).
//
// AND EACH FILE MAY HAVE A JOURNAL BESIDE IT (2026-12-05, `dataServer/stateJournal.ts`): the engine
// appends what changed instead of rewriting the whole file every minute. Every read here goes
// through `readEngineState`, which applies it; a write here (before the engine attaches) writes the
// amended file whole and takes the journal away, since the file now says what it said.

import { existsSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type { SegmentState } from '../../shared/logArchive/segment'
import { dropJournal, journalPath, LEDGER_SHAPE, OVERLAY_SHAPE, readEngineState, type StateShape } from '../dataServer/stateJournal'
import { writeFileDurable } from '../telemetry/durableWrite'
import { segmentPath } from './segmentStore'

/** The two files, the version of each this build knows (`resist/store.ts RESIST_LEDGER_VERSION`,
 *  `data/overlayPersistence.ts OVERLAY_REGISTER_VERSION`), where a bucket keeps its counts, and
 *  the shape its journal is replayed in (`dataServer/stateJournal.ts`). */
export const ENGINE_FILES: readonly { name: string; version: number; counts: 'rows' | 'messages'; shape: StateShape }[] = [
  { name: 'resist-ledger.json', version: 3, counts: 'rows', shape: LEDGER_SHAPE },
  { name: 'message-overlay.json', version: 2, counts: 'messages', shape: OVERLAY_SHAPE }
]

const SUFFIX = '.buckets.json'

/** Never `baseline` or `log`, and never a character's (`name_server` has no colon). */
export function archiveKey(segmentId: string): string {
  return `archive:${segmentId}`
}

type Source = Record<string, unknown> & { key: string }

interface EngineFile {
  version: number
  sources: Source[]
}

/** One bucket as it was read at an archive, with the file version it was read under. */
export interface StashedBucket {
  version: number
  source: Source
}

/** `<id>.buckets.json`: the character's bucket from each file, taken at the archive. */
export interface BucketStash {
  v: 1
  segmentId: string
  character: string
  buckets: Record<string, StashedBucket>
}

function stashPath(dir: string, segmentId: string): string {
  return segmentPath(dir, segmentId).replace(/\.segment\.json$/, SUFFIX)
}

/** The file amended by its journal, only when it parses and is the version this build knows. */
function knownFile(userData: string, f: (typeof ENGINE_FILES)[number]): EngineFile | null {
  const read = readEngineState(join(userData, f.name), f.shape)
  return read !== null && read.doc.version === f.version ? read.doc : null
}

/** Write one engine file whole, and take its journal away: the file says what the journal did. */
function writeEngineFile(userData: string, f: (typeof ENGINE_FILES)[number], file: EngineFile): void {
  const path = join(userData, f.name)
  writeFileDurable(userData, path, JSON.stringify(file))
  dropJournal(path)
}

/** The character's non-empty bucket from each file this build can read. */
export function takeBuckets(userData: string, character: string): Record<string, StashedBucket> {
  const out: Record<string, StashedBucket> = {}
  for (const f of ENGINE_FILES) {
    const src = knownFile(userData, f)?.sources.find((s) => s.key === character)
    const counts = src?.[f.counts]
    if (src !== undefined && Array.isArray(counts) && counts.length > 0) out[f.name] = { version: f.version, source: src }
  }
  return out
}

export interface WaitDeps {
  now: () => number
  sleep: (ms: number) => Promise<void>
  /** A file's modified time in ms, or null when it is not there. */
  mtime: (path: string) => number | null
}

const WAIT: WaitDeps = {
  now: () => Date.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  mtime: (path) => {
    try {
      return statSync(path).mtimeMs
    } catch {
      return null
    }
  }
}

/** Wait for the engine's next write of either file, up to `limitMs`. True when one was seen. `since`: a write after
 *  this instant counts (default: now); 0 takes any file there, for a fresh state folder whose first write is awaited. */
export async function waitForEngineWrite(userData: string, deps: WaitDeps = WAIT, limitMs = 65_000, since?: number): Promise<boolean> {
  const start = deps.now()
  const after = since ?? start
  // A write is the whole file or a record appended to its journal.
  const paths = ENGINE_FILES.flatMap((f) => [join(userData, f.name), journalPath(join(userData, f.name))])
  for (;;) {
    if (paths.some((p) => (deps.mtime(p) ?? -Infinity) > after)) {
      // The two files are written one after the other on the same beat.
      await deps.sleep(500)
      return true
    }
    if (deps.now() - start >= limitMs) return false
    await deps.sleep(1000)
  }
}

/** Characters whose log was moved during this run: their attach holds the archived lines too. */
const movedThisRun = new Set<string>()

/** This character's log was moved during this run, so the engine still holds its archived lines:
 *  the card's "one archive per run" (preflight.ts `archivedThisRun`), which is per character. */
export function wasMovedThisRun(character: string): boolean {
  return movedThisRun.has(character)
}

/** Test seam: a fresh run. */
export function resetArchiveBucketsForTests(): void {
  movedThisRun.clear()
}

/**
 * The rotation's three moments, in order: `settle` before the capture, `take` after it and before
 * the move, `keep` once the move has happened (or was interrupted after it, which recovery finishes).
 */
export interface ArchiveBuckets {
  settle: () => Promise<void>
  take: () => void
  keep: (dir: string, segmentId: string, moved: boolean) => void
}

export function archiveBuckets(userData: string, character: string, wait: WaitDeps = WAIT): ArchiveBuckets {
  const skip = movedThisRun.has(character)
  let taken: Record<string, StashedBucket> = {}
  return {
    settle: async () => {
      if (!skip) await waitForEngineWrite(userData, wait)
    },
    take: () => {
      if (!skip) taken = takeBuckets(userData, character)
    },
    keep: (dir, segmentId, moved) => {
      if (moved) keepBucketStash(dir, segmentId, character, taken)
    }
  }
}

/**
 * A moved log's buckets, kept beside its segment as `<id>.buckets.json` for the next launch to place,
 * and the character noted as moved this run. The single-name archive keeps what it read off the
 * running engine (`archiveBuckets`); a character with several names keeps what the second engine that
 * folded that one log wrote (refold.ts `foldLogAlone`).
 */
export function keepBucketStash(dir: string, segmentId: string, character: string, taken: Record<string, StashedBucket>): void {
  movedThisRun.add(character)
  if (Object.keys(taken).length === 0) return
  const stash: BucketStash = { v: 1, segmentId, character, buckets: taken }
  try {
    writeFileDurable(dir, stashPath(dir, segmentId), JSON.stringify(stash))
  } catch {
    // The archive itself is done; only this history is not carried over.
  }
}

function readStash(dir: string, name: string): BucketStash | null {
  try {
    const s = JSON.parse(readFileSync(join(dir, name), 'utf8')) as BucketStash
    if (s.v === 1 && typeof s.segmentId === 'string' && typeof s.buckets === 'object') return s
  } catch {
    // Not ours to repair; it is left where it is.
  }
  return null
}

/** Change one engine file through `edit`, which returns false for "leave it". Known version only. */
function editFile(userData: string, f: (typeof ENGINE_FILES)[number], edit: (file: EngineFile) => boolean): boolean {
  const file = knownFile(userData, f)
  if (file === null || !edit(file)) return false
  writeEngineFile(userData, f, file)
  return true
}

/**
 * THE TWO ENGINE FILES, EACH PARSED AT MOST ONCE PER LAUNCH CHECK (efficiency review 2026-12-03 #7).
 * Every stash used to re-read and re-write both files (19 MB and 4 MB on the owner's PC, once per
 * stash). Now a file is parsed on first need, edited in memory, and written once at the end, only
 * when something changed. A file that is missing, does not parse or is another version is null, and
 * is left alone exactly as `editFile` leaves it.
 */
class EngineFiles {
  private readonly loaded = new Map<string, { file: EngineFile | null; changed: boolean }>()
  constructor(private readonly userData: string) {}

  private entry(f: (typeof ENGINE_FILES)[number]): { file: EngineFile | null; changed: boolean } {
    let e = this.loaded.get(f.name)
    if (e === undefined) {
      e = { file: knownFile(this.userData, f), changed: false }
      this.loaded.set(f.name, e)
    }
    return e
  }

  /** `editFile`'s contract, in memory: `edit` returns false for "leave it". Known version only. */
  edit(f: (typeof ENGINE_FILES)[number], edit: (file: EngineFile) => boolean): boolean {
    const e = this.entry(f)
    if (e.file === null || !edit(e.file)) return false
    e.changed = true
    return true
  }

  /** True when every known file already holds `key`: nothing of a stash under it can be placed. */
  allHold(key: string): boolean {
    return ENGINE_FILES.every((f) => this.entry(f).file?.sources.some((s) => s.key === key) ?? true)
  }

  /** Write each changed file once. */
  flush(): void {
    for (const f of ENGINE_FILES) {
      const e = this.loaded.get(f.name)
      if (e?.changed === true && e.file !== null) writeEngineFile(this.userData, f, e.file)
    }
  }
}

/** Put a sealed segment's buckets in, under its own key. A key already there is not copied again. */
function place(files: EngineFiles, stash: BucketStash): number {
  const key = archiveKey(stash.segmentId)
  let n = 0
  for (const f of ENGINE_FILES) {
    const b = stash.buckets[f.name]
    if (b?.version !== f.version) continue
    const placed = files.edit(f, (file) => {
      if (file.sources.some((s) => s.key === key)) return false
      file.sources.push({ ...b.source, key })
      return true
    })
    if (placed) n++
  }
  return n
}

/** Take every key `drop` names out of both files. How many files changed. */
function removeKeys(userData: string, drop: (key: string) => boolean): number {
  let n = 0
  for (const f of ENGINE_FILES) {
    const changed = editFile(userData, f, (file) => {
      const before = file.sources.length
      file.sources = file.sources.filter((s) => !drop(s.key))
      return file.sources.length !== before
    })
    if (changed) n++
  }
  return n
}

/** A restored segment: take its key out of both files. Its stash is forgotten once they are written. */
function withdraw(files: EngineFiles, stash: BucketStash): void {
  const key = archiveKey(stash.segmentId)
  for (const f of ENGINE_FILES) {
    files.edit(f, (file) => {
      const before = file.sources.length
      file.sources = file.sources.filter((s) => s.key !== key)
      return file.sources.length !== before
    })
  }
}

export interface PlaceDeps {
  on: () => boolean
  /** The folder the engine's two files are in (`userData`). */
  userData: string
  /** The archive folder. */
  dir: string
  /** A segment's state; null when there is no such segment, or when an interrupted archive of it
   *  is still to be finished (its stash is then left for the launch that seals it). */
  stateOf: (segmentId: string) => SegmentState | null
  note: (line: string) => void
}

/**
 * At launch, before the engine is told where its files are.
 *
 * WITH THE SWITCH OFF every carried key is taken out of both files, so the tabs show what the live
 * log alone gives (the README's switch rule). The archive folder is not opened and the stashes stay,
 * so turning the switch back on adds them again at the next launch through the ordinary copy.
 */
export function placeArchivedBuckets(deps: PlaceDeps): void {
  if (!deps.on()) {
    if (removeKeys(deps.userData, (k) => k.startsWith(archiveKey(''))) > 0) {
      deps.note('log archive: Summarize and archive log is off, so carried resist and message history was taken out')
    }
    return
  }
  if (!existsSync(deps.dir)) return
  const files = new EngineFiles(deps.userData)
  const withdrawn: string[] = []
  for (const name of readdirSync(deps.dir)) {
    if (!name.endsWith(SUFFIX)) continue
    // ALREADY PLACED, THE EVERY-LAUNCH CASE: a sealed segment whose key both files hold has nothing
    // left to copy, so its stash (12 MB for one of the owner's) is not read at all. The id is the
    // file's name, which is how `stashPath` writes it.
    const named = name.slice(0, -SUFFIX.length)
    if (deps.stateOf(named) === 'sealed' && files.allHold(archiveKey(named))) continue
    const stash = readStash(deps.dir, name)
    if (stash === null) continue
    const state = deps.stateOf(stash.segmentId)
    if (state === 'sealed') {
      const n = place(files, stash)
      if (n > 0) deps.note(`log archive: kept resist and message history from ${stash.segmentId} (${n} file(s))`)
    } else if (state !== null) {
      withdraw(files, stash)
      withdrawn.push(stash.segmentId)
      deps.note(`log archive: ${stash.segmentId} was put back, so its resist and message history was taken out again`)
    }
  }
  files.flush()
  // After the write, so a write that fails keeps the stash and the next launch withdraws again.
  for (const id of withdrawn) rmSync(stashPath(deps.dir, id), { force: true })
}
