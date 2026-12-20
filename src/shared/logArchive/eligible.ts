// shared/logArchive/eligible.ts — WHICH SEALED SEGMENTS MAY BE SHOWN (step 1.2).
//
// This rule is the whole defence against counting anything twice. A segment is shown only when:
//
//   1. it belongs to the attached character, and is sealed;
//   2. the live log does not begin with it (the head fingerprints differ);
//   3. the live log's first line is not earlier than the segment's last line;
//   4. it was not sealed during the current engine attach (the engine still holds those lines);
//   5. no other shown segment already holds the same lines.
//
// Rule 5 is the one the plan did not spell out: two captures of the same log, taken a week apart,
// share a head. The later one contains the earlier, so only the longer is shown. Two segments
// that overlap in time but share no head are a stranger case (a log edited by hand); the later is
// held back and the player is told.
//
// A CHARACTER WITH SEVERAL NAMES (Rulers of Kunark aliases) has one log per name, all folded as one,
// and archives each name's log on its own (2026-12-08). Rule 2 holds against every log the engine
// folds: whatever it read is never shown again. Rules 3 and 5 compare TIMES, and the names' logs
// interleave in time by nature (one name played in the morning, the other at noon, the first again at
// night), so they compare a segment only with its own name's log and its own name's archives
// (`segmentLogName`): the game writes a name's lines into that name's file only, so another name's
// log or archive cannot hold them. A log that names no file (`LiveLog.name` absent) is every
// segment's own, which is the one-name rule as it always was.
//
// Pure: the caller reads the live log's head and passes it in.

import { sameLogName, segmentLogName, type Segment } from './segment'

/** Why a sealed segment of this character is not being shown. */
export type HeldReason =
  | 'live-log-contains-it'
  | 'overlaps-live-log'
  | 'sealed-this-attach'
  | 'contained-in-a-later-archive'
  | 'overlaps-another-archive'

export interface Held {
  id: string
  reason: HeldReason
}

export interface LiveLog {
  /** SHA-256 (hex) of the live log's first `n` bytes, or null when it is shorter than `n`. */
  headSha256: (n: number) => string | null
  /** The live log's first line stamp (`logStampKey`), or null for an empty log. */
  firstStamp: string | null
  /** The log's file name (`eqlog_<Name>_<server>.txt`): rule 3 holds a segment back only against its
   *  own name's log. Absent: the log is every segment's own (one log, the rule before aliases). */
  name?: string
}

export interface EligibleInput {
  segments: readonly Segment[]
  character: string
  live: LiveLog
  /**
   * The character's other logs the engine folds with the live one (Rulers of Kunark aliases,
   * `priorLogs`). Rule 2 holds a segment back against each of them as against the live log (whatever
   * the engine read is never shown again from an archive), and rule 3 against the one of its own name.
   */
  alsoFolded?: readonly LiveLog[]
  sealedThisAttach: ReadonlySet<string>
}

export interface Eligible {
  /** Oldest first: the order every merge rule folds in. */
  shown: Segment[]
  held: Held[]
}

function byStart(a: Segment, b: Segment): number {
  return a.log.firstStamp.localeCompare(b.log.firstStamp) || a.log.bytes - b.log.bytes
}

/** The log is the one the segment was archived from (`LiveLog.name`). */
function ownLog(s: Segment, live: LiveLog): boolean {
  return live.name === undefined || sameLogName(segmentLogName(s), live.name)
}

/** Rules 2 and 3 for one segment, against one log the engine folds: rule 3 only against its own name's log. */
function foldedReason(s: Segment, live: LiveLog): HeldReason | null {
  if (live.headSha256(s.log.headBytes) === s.log.headSha256) return 'live-log-contains-it'
  if (!ownLog(s, live)) return null
  const first = live.firstStamp
  if (first !== null && first < s.log.lastStamp) return 'overlaps-live-log'
  return null
}

/** Rules 2 to 4 for one segment, against the live log and every other log folded with it. */
function liveReason(s: Segment, input: EligibleInput): HeldReason | null {
  if (input.sealedThisAttach.has(s.id)) return 'sealed-this-attach'
  for (const live of [input.live, ...(input.alsoFolded ?? [])]) {
    const reason = foldedReason(s, live)
    if (reason !== null) return reason
  }
  return null
}

function sameLog(a: Segment, b: Segment): boolean {
  const n = Math.min(a.log.headBytes, b.log.headBytes)
  return n === a.log.headBytes && n === b.log.headBytes && a.log.headSha256 === b.log.headSha256
}

/** Rule 5: keep the longest capture of each log, then refuse what overlaps in time an archive of the same name's log. */
function dedupe(candidates: Segment[], held: Held[]): Segment[] {
  const kept: Segment[] = []
  for (const s of candidates) {
    const twin = kept.findIndex((k) => sameLog(k, s))
    if (twin >= 0) {
      const [shorter, longer] = kept[twin].log.bytes <= s.log.bytes ? [kept[twin], s] : [s, kept[twin]]
      held.push({ id: shorter.id, reason: 'contained-in-a-later-archive' })
      kept[twin] = longer
      continue
    }
    kept.push(s)
  }
  kept.sort(byStart)
  const shown: Segment[] = []
  // The newest shown archive of each name's log (one name: the newest shown, as always).
  const lastOf = new Map<string, Segment>()
  for (const s of kept) {
    const name = segmentLogName(s).toLowerCase()
    const prev = lastOf.get(name)
    if (prev !== undefined && s.log.firstStamp < prev.log.lastStamp) {
      held.push({ id: s.id, reason: 'overlaps-another-archive' })
      continue
    }
    shown.push(s)
    lastOf.set(name, s)
  }
  return shown
}

/**
 * The live log is one the player put back: it begins with an archive of this character whose
 * record a Put back returned to `backed-up` (actions.ts restoreNow). Automatic archiving waits for
 * such a log until Archive now (preflight.ts `autoArchiveDue`). Nothing extra is stored: archiving
 * it again leaves a fresh log, which begins with no archive.
 */
export function putBackInLive(segments: readonly Segment[], character: string, live: LiveLog): boolean {
  return segments.some((s) => s.character === character && s.state === 'backed-up' && live.headSha256(s.log.headBytes) === s.log.headSha256)
}

/** The segments to show for the attached character, and why each other sealed one is not. */
export function eligibleSegments(input: EligibleInput): Eligible {
  const held: Held[] = []
  const candidates: Segment[] = []
  const mine = input.segments.filter((s) => s.character === input.character && s.state === 'sealed')
  for (const s of [...mine].sort(byStart)) {
    const reason = liveReason(s, input)
    if (reason === null) candidates.push(s)
    else held.push({ id: s.id, reason })
  }
  return { shown: dedupe(candidates, held), held }
}
