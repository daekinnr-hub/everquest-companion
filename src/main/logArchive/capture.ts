// main/logArchive/capture.ts — RECORD A SEGMENT FROM THE RUNNING ENGINE (step 2.1).
//
// Reads only. Asks the engine where it has read to (`session.health`), takes every module's
// snapshot, and asks again. If the read position moved in between, a line landed mid-capture and
// the snapshots may straddle it, so the capture is thrown away and taken again (a few times, then
// it gives up and says so). The segment then describes exactly bytes [0, offset) of the log, which
// the game never changes because it only appends.
//
// REFUSES, WITH THE REASON, when the switch is off, no character is attached, the engine is not
// live on this log, or the attached character is not the one the caller started with.
//
// FIGHTS (step 4.7, ruling 0.4): every fight's summary is taken inside the same before/after pair
// as the modules, so it describes the same bytes. The breakdown is not kept; the archive holds it.
// An engine that cannot give the list leaves the segment without `fights`, as before step 4.7.
//
// RESPAWN HISTORY (step 4.14, `respawnHistory.ts`) is read AFTER the pair has held, never inside
// it: it is a couple of dozen engine round trips, and inside the pair any line the game writes
// meanwhile would throw the whole capture away, so an archive during busy play would keep failing.
// Read after, it is kept only if the log still has not moved; otherwise the segment goes without
// it, and the refresh at the next launch takes it from the archive instead. Taken after the
// modules, the `respawn` snapshot shows the player's own watch list, not a batch of the reader's.

import { CAPTURED_MODULES } from '../../shared/logArchive/modules'
import type { SegmentSummary } from '../../shared/combat'
import type { FactionLines } from '../../shared/factionLogEngine'
import type { RespawnRow } from '../../shared/respawn'
import { SEGMENT_VERSION, type Segment, type SegmentLog, type SegmentModule } from '../../shared/logArchive/segment'
import { captureRead, readFailure } from './captureReads'
import type { LogAloneResult } from './refold'
import type { SecondFold } from './secondEngine'
import type { StashedBucket } from './engineBuckets'

export interface EngineHealth {
  status: string
  mark?: { log: string; offset: number }
  events?: number
}

export interface Attached {
  character: string
  logPath: string
}

export interface CaptureDeps {
  on: () => boolean
  /** Why this character cannot be captured although the switch is on (several logs folded as one:
   *  `MERGED_LOGS_NOT_ARCHIVED`), or null. Absent: nothing stops it. */
  refused?: () => string | null
  attached: () => Attached | null
  health: () => Promise<EngineHealth>
  /** One module's served snapshot, or null when the engine has no such module. */
  snapshot: (module: string) => Promise<SegmentModule | null>
  /** Every fight's summary, uncapped (`capturedFights`), or null when the engine has none to give. */
  fights: () => Promise<SegmentSummary[] | null>
  /**
   * Every faction line the engine read (`factionLog/lines`), for the archive's faction ledger
   * (factionLedgerFile.ts). Taken inside the pair, so it stands for the captured bytes; null, or a
   * read that fails, only means the ledger is read from the log as before: never a refusal.
   */
  factionLines?: () => Promise<FactionLines | null>
  /** Every remembered mob's learned respawn rows, given the modules just taken; null when unread. */
  respawnHistory?: (modules: Record<string, SegmentModule>) => Promise<RespawnRow[] | null>
  readPrefix: (path: string, bytes: number) => Promise<SegmentLog>
  producedBy: () => Segment['producedBy']
}

/** `factionLines`: the engine's faction lines for the segment's bytes, kept out of the segment (the
 *  archive builds its ledger from them); null when the engine gave none. */
export type CaptureResult = { ok: true; segment: Segment; factionLines: FactionLines | null } | { ok: false; reason: string }

const TRIES = 4

function samePath(a: string, b: string): boolean {
  return a.replace(/\\/g, '/').toLowerCase() === b.replace(/\\/g, '/').toLowerCase()
}

/** Why the engine's answer cannot be captured from, or null when it can. */
function healthProblem(h: EngineHealth, logPath: string): string | null {
  if (h.status !== 'live') return `the engine is still ${h.status === 'folding' ? 'reading the log' : h.status}; try again in a minute`
  if (h.mark === undefined || !samePath(h.mark.log, logPath)) return 'the engine is not reading this character’s log'
  if (h.mark.offset <= 0) return 'the log is empty; there is nothing to keep yet'
  return null
}

async function snapshotAll(deps: CaptureDeps): Promise<Record<string, SegmentModule>> {
  const modules: Record<string, SegmentModule> = {}
  for (const id of CAPTURED_MODULES) {
    const snap = await captureRead(id, deps.snapshot(id))
    if (snap !== null) modules[id] = snap
  }
  return modules
}

/** The segment's id and file name: character, first line, and length, all safe file-name text. */
export function segmentId(character: string, log: SegmentLog): string {
  const when = log.firstStamp.replace(/[-: ]/g, '') || 'nostamp'
  return `${character.replace(/[^a-z0-9_]/gi, '')}-${when}-${log.bytes}`
}

interface Taken {
  modules: Record<string, SegmentModule>
  fights: SegmentSummary[] | null
  respawnHistory: RespawnRow[] | null
  factionLines: FactionLines | null
}

/** The modules and the fights, inside the before/after pair. */
async function takeAll(deps: CaptureDeps): Promise<Taken> {
  const modules = await snapshotAll(deps)
  const fights = await captureRead('the fight list', deps.fights())
  const factionLines = (await deps.factionLines?.().catch(() => null)) ?? null
  return { modules, fights, respawnHistory: null, factionLines }
}

/** The engine read nothing between the two health answers. */
function unmoved(before: EngineHealth, now: EngineHealth): boolean {
  return now.mark?.offset === before.mark?.offset && now.events === before.events
}

/** The respawn history, after the pair; null unless the log is still where the pair saw it. */
async function historyIfStill(deps: CaptureDeps, before: EngineHealth, modules: Record<string, SegmentModule>): Promise<RespawnRow[] | null> {
  if (deps.respawnHistory === undefined) return null
  const rows = await deps.respawnHistory(modules)
  const now = await deps.health()
  return unmoved(before, now) ? rows : null
}

function toSegment(producedBy: Segment['producedBy'], character: string, log: SegmentLog, t: Taken): Segment {
  return {
    v: SEGMENT_VERSION,
    id: segmentId(character, log),
    character,
    state: 'captured',
    log,
    producedBy,
    archivePath: null,
    modules: t.modules,
    ...(t.fights === null ? {} : { fights: t.fights }),
    ...(t.respawnHistory === null ? {} : { respawnHistory: t.respawnHistory })
  }
}

/** The character and log the caller started with, if it named one, are still the attached ones. */
function stillAttached(deps: CaptureDeps, expected: Attached | undefined): boolean {
  if (expected === undefined) return true
  const now = deps.attached()
  return now !== null && now.character === expected.character && samePath(now.logPath, expected.logPath)
}

/** Why nothing may be captured at all: the switch is off, or the character is refused (`refused`). */
function refusal(deps: CaptureDeps): CaptureResult | null {
  if (!deps.on()) return { ok: false, reason: 'Summarize and archive log is off' }
  const refused = deps.refused?.() ?? null
  return refused === null ? null : { ok: false, reason: refused.replace(/\.$/, '') }
}

const CHANGED: CaptureResult = { ok: false, reason: 'the character changed while the archive was getting ready' }

/**
 * Take one consistent capture, in state `captured`. Nothing is written here.
 *
 * `expected` is the character the caller read before a wait of its own (the archive waits up to
 * 65 s for the engine, engineBuckets.ts). A capture of anyone else is refused, at the start and
 * again once every read is done, so the caller never moves one character's log behind another's
 * capture.
 */
export async function captureSegment(deps: CaptureDeps, expected?: Attached): Promise<CaptureResult> {
  const no = refusal(deps)
  if (no !== null) return no
  const a = deps.attached()
  if (a === null) return { ok: false, reason: 'no character is attached' }
  if (!stillAttached(deps, expected)) return CHANGED
  for (let i = 0; i < TRIES; i++) {
    const before = await deps.health()
    const problem = healthProblem(before, a.logPath)
    if (problem !== null) return { ok: false, reason: problem }
    // A read that failed refuses the capture: nothing is moved with a module missing (captureReads.ts).
    const taken = await takeAll(deps).catch(readFailure)
    if ('ok' in taken) return taken
    if (!unmoved(before, await deps.health())) continue
    const log = await deps.readPrefix(a.logPath, before.mark?.offset ?? 0)
    const respawnHistory = await historyIfStill(deps, before, taken.modules)
    if (!stillAttached(deps, expected)) return CHANGED
    return { ok: true, segment: toSegment(deps.producedBy(), a.character, log, { ...taken, respawnHistory }), factionLines: taken.factionLines }
  }
  return { ok: false, reason: 'the log kept growing while it was being read; try again in a quiet moment' }
}

// ---------------------------------------------------------------------------------------------
// ONE LOG ON ITS OWN (a character with several names, Rulers of Kunark aliases, 2026-12-08).
//
// The running engine folds all of the character's logs as one, so `captureSegment` refuses it. This
// capture never asks the running engine: it takes the log's length now, folds exactly those bytes of
// that one file in a second engine (refold.ts `foldLogAlone`) and builds the segment from that fold,
// so the segment describes the bytes the archive will move out of that file and nothing else.
//
// REFUSED, WITH THE REASON, when the switch is off, the log cannot be read or is empty, the second
// fold fails, or it lacks a module the running engine serves (nothing is moved with a module missing,
// as `captureReads.ts` rules for the capture above). Otherwise the segment goes to `use` while the
// second engine still runs; the archive checks there that the log still has that length
// (`sameLength`) and moves it at once, so a log the game wrote to during the fold is never moved: the
// lines written meanwhile would be in the archive but in no total.

/** What a capture of one log on its own needs. */
export interface AloneDeps {
  on: () => boolean
  /** The file's length now, or null when it cannot be read. */
  size: (path: string) => number | null
  /** Fold bytes [0, bytes) of the log alone, its buckets filed under `character`, handing `use` what it read while the
   *  second engine runs (refold.ts `foldLogAlone`). */
  fold: <T>(logPath: string, bytes: number, character: string, use: (log: SegmentLog, fold: SecondFold) => Promise<T>) => Promise<LogAloneResult<T>>
  /** The captured modules the running engine serves; a fold lacking one is refused. */
  required: () => readonly string[]
  producedBy: () => Segment['producedBy']
}

export type AloneCapture<T> = { ok: true; value: T; buckets: Record<string, StashedBucket> } | { ok: false; reason: string }

/** The segment of a fold, or why it cannot stand for the log. */
function aloneSegment(deps: AloneDeps, character: string, log: SegmentLog, fold: SecondFold): Segment | { reason: string } {
  const missing = deps.required().filter((m) => !Object.hasOwn(fold.modules, m))
  if (missing.length > 0) return { reason: `the read of this log on its own did not give ${missing.join(', ')}` }
  const taken: Taken = { modules: fold.modules, fights: fold.fights ?? null, respawnHistory: fold.respawnHistory ?? null, factionLines: null }
  return toSegment(deps.producedBy(), character, log, taken)
}

/** Take one log's segment, in state `captured`, from a second engine's fold of it alone, and hand it to `use` while that
 *  engine still runs. Nothing is written here. */
export async function captureLogAlone<T>(deps: AloneDeps, character: string, logPath: string, use: (segment: Segment) => Promise<T>): Promise<AloneCapture<T>> {
  if (!deps.on()) return { ok: false, reason: 'Summarize and archive log is off' }
  const bytes = deps.size(logPath)
  if (bytes === null) return { ok: false, reason: 'the log could not be read' }
  if (bytes <= 0) return { ok: false, reason: 'the log is empty; there is nothing to keep yet' }
  const r = await deps.fold(logPath, bytes, character, async (log, fold) => {
    const segment = aloneSegment(deps, character, log, fold)
    return 'reason' in segment ? segment : { used: await use(segment) }
  })
  if (!r.ok) return r
  return 'reason' in r.value ? { ok: false, reason: r.value.reason } : { ok: true, value: r.value.used, buckets: r.buckets }
}

/** The log still has the length its segment was taken at: nothing was written to it since. */
export function sameLength(deps: Pick<AloneDeps, 'size'>, logPath: string, segment: Segment): boolean {
  return deps.size(logPath) === segment.log.bytes
}
