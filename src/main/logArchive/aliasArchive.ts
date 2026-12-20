// main/logArchive/aliasArchive.ts — A CHARACTER WITH SEVERAL NAMES IS ARCHIVED ONE NAME'S LOG AT A TIME (2026-12-08).
//
// Rulers of Kunark aliases: one character, several names, each name writing its own
// `eqlog_<Name>_<server>.txt`, and the engine folds them all as one history (`priorLogs`, slice B). A
// capture of that running engine describes the merged stream, never one log, so it is refused
// (capture.ts `refused`). The owner's ask (2026-12-08): "automatic archiving needs to remain in effect
// somehow". So each name's log is archived on its own:
//
//   1. its length now is taken and exactly those bytes of that one file are folded alone in a second
//      engine (capture.ts `captureLogAlone`, refold.ts `foldLogAlone`), with its resist and message
//      buckets from that fold's own state folder, read after the move;
//   2. as soon as the fold is read, the log must still have that length (`unchanged`); a log the game
//      wrote to meanwhile is left for a quiet moment, because those lines would be in the archive but in
//      no total (the running engine read them, the next launch would not). The window is the fold's
//      time (seconds for a log of a few MB, about 20 s per 100 MB), not the bucket wait's minute;
//   3. the move is the single-name archive's own (rotate.ts `rotateLog`: journal, rename, verified
//      copy, seal, recovery), so the file becomes `eqlog_<Name>_<server>_<from>_to_<to>.log.gz` and the
//      segment describes the bytes it moved out of that file and nothing else.
//
// ORDER: the other names' logs first (the game is not writing them, so they hold still), the name in
// play last. One log failing never stops the others, except an archive interrupted after its move: the
// journal names one archive at a time, so nothing else is moved until the next launch finishes it.
//
// SHOWN ONCE (eligible.ts): an archive sealed now is held back while this attach runs (the running
// engine still holds its lines), and shown from the next attach, when the engine folds what is left
// of every name's log. Rule 2 holds an archive back against every name's log; rules 3 and 5 compare its
// times with its own name's log and archives only, since the names' logs interleave in time.

import { basename } from 'node:path'
import { sameLogName, segmentLogName, type Segment } from '../../shared/logArchive/segment'
import type { AloneCapture } from './capture'
import type { StashedBucket } from './engineBuckets'
import type { RotateResult } from './rotate'

/** The name in a log's file name (`eqlog_<Name>_<server>.txt`), or the file name when it is not one. */
export function nameOfLog(path: string): string {
  const file = basename(path)
  return /^eqlog_(.+)_[^_]+\.txt$/i.exec(file)?.[1] ?? file
}

export interface GroupLog {
  path: string
  bytes: number
}

/**
 * The character's logs in the order they are archived: the other names' logs first, the attached one (the name in
 * play) last. A log that cannot be read counts as empty.
 */
export function groupLogsInOrder(livePath: string, priorLogs: readonly string[], size: (path: string) => number | null): GroupLog[] {
  return [...priorLogs, livePath].map((path) => ({ path, bytes: size(path) ?? 0 }))
}

export interface EachLogDeps {
  /** One log's segment from a fold of it alone, handed to `use` while that fold's engine runs (capture.ts `captureLogAlone`). */
  capture: <T>(logPath: string, use: (segment: Segment) => Promise<T>) => Promise<AloneCapture<T>>
  /** The log still has the length its segment was taken at (capture.ts `sameLength`). */
  unchanged: (logPath: string, segment: Segment) => boolean
  /** The single-name archive's move (rotate.ts `rotateLog`). */
  rotate: (logPath: string, segment: Segment) => Promise<RotateResult>
  /** After a move, finished (`sealed`) or interrupted after the rename (null): keep its buckets, note it. */
  moved: (segment: Segment, buckets: Record<string, StashedBucket>, sealed: Segment | null) => void
}

export interface LogOutcome {
  path: string
  /** Set when the log was archived. */
  archived?: Segment
  /** Why it was not, or why its archive stopped after the move (`interrupted`). */
  reason?: string
  interrupted?: boolean
}

/** Why a log written to during its read is not moved. */
export const WRITTEN_MEANWHILE = 'the game wrote to it while it was being read, so it is left for a quiet moment'

async function archiveOne(path: string, deps: EachLogDeps): Promise<LogOutcome> {
  // The move runs as soon as the fold is read, while its engine still runs: the game had only the fold's time to write.
  // No await from the length check to the rename inside rotateLog: keep it that way.
  const cap = await deps.capture(path, async (segment) => (deps.unchanged(path, segment) ? { segment, r: await deps.rotate(path, segment) } : null))
  if (!cap.ok) return { path, reason: cap.reason }
  if (cap.value === null) return { path, reason: WRITTEN_MEANWHILE }
  const { segment, r } = cap.value
  // The buckets are read after the move, from the same fold: kept even when the finish was interrupted (recovery finishes it).
  if (r.ok || r.logTouched) deps.moved(segment, cap.buckets, r.ok ? r.segment : null)
  return r.ok ? { path, archived: r.segment } : { path, reason: r.reason, interrupted: r.logTouched }
}

/** Archive each log in turn; an archive interrupted after its move stops the rest. */
export async function archiveEachLog(paths: readonly string[], deps: EachLogDeps): Promise<LogOutcome[]> {
  const out: LogOutcome[] = []
  for (const path of paths) {
    const o = await archiveOne(path, deps)
    out.push(o)
    if (o.interrupted === true) break
  }
  return out
}

function said(o: LogOutcome): string {
  const name = nameOfLog(o.path)
  if (o.archived !== undefined) {
    const gap = o.archived.gapLines ?? 0
    const extra = gap > 0 ? ` (${gap} line(s) written during the move are in the archive but not in the totals)` : ''
    return `${name}'s log was archived to ${o.archived.archivePath ?? 'the archive folder'}${extra}.`
  }
  const why = (o.reason ?? '').replace(/\.$/, '')
  return o.interrupted === true ? `${name}'s archive was interrupted: ${why}.` : `${name}'s log was not archived: ${why}.`
}

/** The reply in the player's words, one sentence per name, and the reason to keep when one was interrupted. */
export function eachLogReply(outcomes: readonly LogOutcome[]): { ok: boolean; message: string; interrupted: string | null } {
  if (outcomes.length === 0) return { ok: false, message: 'Not archived: none of this character’s logs has lines yet. Nothing has changed.', interrupted: null }
  const lines = outcomes.map(said).join(' ')
  const stopped = outcomes.find((o) => o.interrupted === true)
  if (stopped !== undefined) return { ok: false, message: `Interrupted: ${lines}`, interrupted: stopped.reason ?? null }
  if (outcomes.every((o) => o.archived === undefined)) return { ok: false, message: `Not archived: ${lines} Nothing has changed.`, interrupted: null }
  return { ok: true, message: `${lines} Your history is kept.`, interrupted: null }
}

/**
 * Where a Put back of archive `id` goes for a character with several names: in front of its own name's log, and only
 * the newest archive of that name (the single-name rule, per name). Joining it in front of another name's log would
 * make one file of two names.
 */
export function putBackTarget(sealed: readonly Segment[], id: string, logs: readonly string[]): { segment: Segment; path: string } | { reason: string } {
  const segment = sealed.find((s) => s.id === id)
  if (segment === undefined) return { reason: 'Only the newest archived log can be put back.' }
  const name = segmentLogName(segment)
  const newest = sealed.filter((s) => sameLogName(segmentLogName(s), name)).sort((x, y) => y.log.lastStamp.localeCompare(x.log.lastStamp))[0]
  if (newest?.id !== id) return { reason: `Only the newest archived log of ${nameOfLog(name)} can be put back.` }
  const path = logs.find((p) => sameLogName(basename(p), name))
  return path === undefined ? { reason: `${nameOfLog(name)} has no log in the game's folder to put it back in front of.` } : { segment, path }
}
