// dropObs/state.ts — what the drop-database submission keeps on this machine, in userData
// (`wiki-observations.json` and two files beside it, THREE FILES below): the switch, the credit
// switch (the character's name with each report, 2026-12-17), the Bot
// password's user name and its encrypted password, the IDs the wiki took, the events it refused
// or found in conflict (kept for review with their
// codes), the batch in flight, the retry schedule, when the last batch went out (so a restart or a
// Sign in again never sends the next sooner than the spacing), and the batches the wiki's hourly
// allowance may still count (drain.ts, PACING). Electron-free: the encryption is the caller's
// (safeStorage), this file only holds its output as base64.
//
// Written atomically (temp file, flushed, then rename), so a crash mid-write leaves the last good file. A file
// that cannot be read or parsed starts the default state: nothing is sent until the player turns the
// switch on again, and a resend of what was delivered is a duplicate on the wiki's side.
//
// THREE FILES SINCE 2026-12-05 (SSD wear; docs/community/audits/2026-12-05-perf-check.md). The drain
// saves twice a batch, and the whole file (3.27 MB of delivered IDs on the owner's machine, growing
// for ever) was rewritten each time: about 785 MB an hour while a backlog drains. Now:
//   - `wiki-observations.json`, the whole state as before (an older build reads it unchanged), plus
//     `base`, a stamp of this write. Written by `saveState`: every player action (sign-in, mode,
//     forget) and every COMPACT_AFTER_IDS delivered IDs.
//   - `wiki-observations.delivered.txt`, the IDs delivered since then, one a line, appended.
//   - `wiki-observations.step.json`, every field but `delivered`, with the `base` it continues,
//     rewritten by `saveStep` at each drain save (a few KB, the batch in flight included).
// `loadState` reads the whole file, takes the step file's fields when its `base` is the whole
// file's (otherwise the whole file is newer: a crash mid-compaction, or an older build wrote it),
// and adds every appended ID it does not hold yet. An appended ID is always one the wiki took, so
// adding one can never resend or lose anything; the append goes before the step file, so a crash
// between them keeps the ID and resends the batch, which the wiki answers as a duplicate. A torn last
// line (no newline) is not read.

import { appendFileSync, closeSync, existsSync, fsyncSync, openSync, readdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'fs'
import { basename, dirname, join } from 'path'
import type { ObservationBatch } from './events'

export interface KeptEvent {
  /** The wiki's code: `conflict`, a rejection code, or the batch's error code. */
  code: string
  observedAt: string
  npc: string
  /** '' for a kill. */
  item: string
  /** A kill report; absent for loot (and in every file written before kills were sent). */
  kill?: true
}

/** A batch the wiki may have stored: its ID and when its answer came back (or the try ended). */
export interface BatchStamp {
  id: string
  at: number
}

/** More stamps than this are never kept: the wiki's hour holds 120 by default, 30 s apart (a bound
 *  far above any real hour, so a hand-edited or foreign file cannot grow without end). */
const MAX_STAMPS = 3600

export interface ObsState {
  version: 1
  enabled: boolean
  username: string
  /** safeStorage ciphertext, base64; '' when no password is saved. */
  passwordEnc: string
  /** IDs the wiki accepted or already held. Never sent again. */
  delivered: string[]
  /** Refused or conflicting events, by ID, kept for review. Never sent again by this slice. */
  kept: Record<string, KeptEvent>
  /** The batch sent without a definite answer yet: retried exactly as it is, never rebuilt. */
  inFlight: ObservationBatch | null
  nextAttemptAt: number
  failures: number
  lastError: string | null
  lastSuccessAt: number
  /** Sending stopped until the player fixes it or signs in again. */
  stopped: { code: string; message: string } | null
  /** The wiki account the saved Bot password last signed in as; '' until a sign-in has worked. */
  signedInAs: string
  /** With `enabled`: send only when the player presses Send, never by itself. Files from before
   *  this existed read false, so a switch that was on stays the background trickle it was. */
  manual: boolean
  /** The batches sent in the last hour or so, oldest first: the wiki allows `hourlyBatches` new ones
   *  an account an hour, counted over a rolling hour. Files from before this existed read none. */
  recentBatches: BatchStamp[]
  /** When the newest submit went out (epoch ms; 0 before the first): written before the POST and
   *  again once it has gone, so the next batch waits the spacing from it even across a restart, a
   *  crash mid-submit or a Sign in again. Files from before this existed read 0. */
  lastSubmitAt: number
  /** The player's consent to send their character's name with each report (`characterName`),
   *  owner 2026-12-17. Off by default; files from before this existed read false. Read when a batch
   *  is built and before a batch in flight goes again (drain.ts), so turning it off stops it at once. */
  creditName: boolean
}

export function defaultState(): ObsState {
  return {
    version: 1,
    enabled: false,
    username: '',
    passwordEnc: '',
    delivered: [],
    kept: {},
    inFlight: null,
    nextAttemptAt: 0,
    failures: 0,
    lastError: null,
    lastSuccessAt: 0,
    stopped: null,
    signedInAs: '',
    manual: false,
    recentBatches: [],
    lastSubmitAt: 0,
    creditName: false
  }
}

const isObj = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v)

/** A parsed file as a state, every field checked; anything off falls back to its default. */
export function asState(raw: unknown): ObsState {
  const d = defaultState()
  if (!isObj(raw) || raw.version !== 1) return d
  const num = (v: unknown, dflt: number): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : dflt)
  const s = (v: unknown): string => (typeof v === 'string' ? v : '')
  const batch = isObj(raw.inFlight) && typeof raw.inFlight.batchId === 'string' && Array.isArray(raw.inFlight.events) ? (raw.inFlight as unknown as ObservationBatch) : null
  const stopped = isObj(raw.stopped) && typeof raw.stopped.code === 'string' ? { code: raw.stopped.code, message: s(raw.stopped.message) } : null
  const stamps = Array.isArray(raw.recentBatches)
    ? raw.recentBatches.filter((b): b is BatchStamp => isObj(b) && typeof b.id === 'string' && typeof b.at === 'number' && Number.isFinite(b.at)).slice(-MAX_STAMPS)
    : []
  return {
    version: 1,
    enabled: raw.enabled === true,
    username: s(raw.username),
    passwordEnc: s(raw.passwordEnc),
    delivered: Array.isArray(raw.delivered) ? raw.delivered.filter((x): x is string => typeof x === 'string') : [],
    kept: isObj(raw.kept) ? (raw.kept as Record<string, KeptEvent>) : {},
    inFlight: batch,
    nextAttemptAt: num(raw.nextAttemptAt, 0),
    failures: num(raw.failures, 0),
    lastError: typeof raw.lastError === 'string' ? raw.lastError : null,
    lastSuccessAt: num(raw.lastSuccessAt, 0),
    stopped,
    signedInAs: s(raw.signedInAs),
    manual: raw.manual === true,
    recentBatches: stamps.map((b) => ({ id: b.id, at: b.at })),
    lastSubmitAt: num(raw.lastSubmitAt, 0),
    creditName: raw.creditName === true
  }
}

/** Delivered IDs appended since the last whole write before that write comes again: at 100 a
 *  batch, one whole write about every 25 minutes of draining. */
export const COMPACT_AFTER_IDS = 5000

/** What the files on disk hold: the whole file's stamp, the `delivered` array they hold all of
 *  (`count` entries of it), and how many IDs the append file has. */
export interface DiskMark {
  readonly base: string
  readonly delivered: readonly string[]
  readonly count: number
  readonly appended: number
}

const stepFile = (file: string): string => file.replace(/\.json$/i, '') + '.step.json'
const appendFile = (file: string): string => file.replace(/\.json$/i, '') + '.delivered.txt'

function readJson(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    return null
  }
}

/** The appended IDs: every whole line (a torn last one is not read), blanks and spaces skipped. */
function appendedIds(file: string): string[] {
  let text: string
  try {
    text = readFileSync(appendFile(file), 'utf8')
  } catch {
    return []
  }
  const lines = text.split('\n')
  lines.pop()
  return lines.filter((l) => l !== '' && !/\s/.test(l))
}

/** The state the files hold, and what they hold of it (see the header). */
export function loadStateAndMark(file: string): { state: ObsState; mark: DiskMark } {
  const raw = readJson(file)
  const base = isObj(raw) && typeof raw.base === 'string' ? raw.base : ''
  let state = asState(raw)
  const step = readJson(stepFile(file))
  if (base !== '' && isObj(step) && step.base === base) state = asState({ ...step, version: 1, delivered: state.delivered })
  const appended = appendedIds(file)
  const held = new Set(state.delivered)
  for (const id of appended) {
    if (held.has(id)) continue
    held.add(id)
    state.delivered.push(id)
  }
  return { state, mark: { base, delivered: state.delivered, count: state.delivered.length, appended: appended.length } }
}

export function loadState(file: string): ObsState {
  return loadStateAndMark(file).state
}

/** Temp file beside it, flushed to the disk, then rename: a torn write never sits under the real
 *  name, and a rename that outlives a power cut never points at an unwritten file. */
function writeWhole(path: string, text: string): void {
  const tmp = `${path}.${String(process.pid)}.tmp`
  try {
    const fd = openSync(tmp, 'w')
    try {
      writeFileSync(fd, text, 'utf8')
      fsyncSync(fd)
    } finally {
      closeSync(fd)
    }
    renameSync(tmp, path)
  } catch (err) {
    removeQuietly(tmp)
    throw err
  }
}

function removeQuietly(path: string): void {
  try {
    unlinkSync(path)
  } catch {
    // nothing to clean up
  }
}

let stamps = 0

/** The whole state in one file; the step and append files it now holds are removed. */
export function saveState(file: string, state: ObsState): DiskMark {
  stamps += 1
  const base = `${String(Date.now())}-${String(process.pid)}-${String(stamps)}`
  writeWhole(file, JSON.stringify({ ...state, base }))
  removeQuietly(stepFile(file))
  removeQuietly(appendFile(file))
  return { base, delivered: state.delivered, count: state.delivered.length, appended: 0 }
}

/**
 * A drain save: the delivered IDs since `mark` appended, then every other field in the step file.
 * The whole file instead when the files cannot continue (no stamp yet, `delivered` replaced or
 * shorter) or the append file has reached COMPACT_AFTER_IDS. Returns what the files now hold.
 */
export function saveStep(file: string, state: ObsState, mark: DiskMark): DiskMark {
  if (mark.base === '' || mark.delivered !== state.delivered || mark.count > state.delivered.length) return saveState(file, state)
  const fresh = state.delivered.slice(mark.count)
  if (mark.appended + fresh.length > COMPACT_AFTER_IDS) return saveState(file, state)
  if (fresh.length > 0) appendFileSync(appendFile(file), fresh.map((id) => `${id}\n`).join(''), 'utf8')
  const { delivered: _whole, ...rest } = state
  writeWhole(stepFile(file), JSON.stringify({ ...rest, base: mark.base }))
  return { ...mark, count: state.delivered.length, appended: mark.appended + fresh.length }
}

// ---- The saved sign-in: Sign out and Delete stored credentials (owner, 2026-12-07; requirements/drop-db-submit.md) ----

/** Sign out: the account the sign-in proved is gone and sending is off (otherwise the drain would
 *  sign straight back in); the saved user name and encrypted password stay for the next Sign in. */
export function signOutFields(s: ObsState): void {
  s.signedInAs = ''
  s.enabled = false
  s.manual = false
}

/** Delete stored credentials: the user name, the encrypted password and the proved account name
 *  gone, sending off. What the wiki already took stays booked, so a later sign-in never resends it. */
export function forgetSignInFields(s: ObsState): void {
  signOutFields(s)
  s.username = ''
  s.passwordEnc = ''
  s.stopped = null
  s.lastError = null
  s.failures = 0
  s.nextAttemptAt = 0
}

/** Temp files a crashed write left beside the whole or the step file (`writeWhole`): they may hold
 *  an older sign-in. */
function strayTemps(file: string): string[] {
  const owners = [basename(file), basename(stepFile(file))].map((n) => n.toLowerCase())
  try {
    return readdirSync(dirname(file))
      .filter((n) => {
        const m = /^(.*)\.\d+\.tmp$/i.exec(n)
        return m !== null && owners.includes((m[1] ?? '').toLowerCase())
      })
      .map((n) => join(dirname(file), n))
  } catch {
    return []
  }
}

/** A sign-in field is still set in this file. */
function holdsSignIn(path: string): boolean {
  const raw = readJson(path)
  return isObj(raw) && (['username', 'passwordEnc', 'signedInAs'] as const).some((k) => typeof raw[k] === 'string' && raw[k] !== '')
}

/**
 * The state, its sign-in already cleared (`forgetSignInFields`), written whole and flushed; the step
 * file and any stray temp file removed; then checked. THROWS, naming the file (never a value), when
 * a file this module writes still holds a user name, a password or an account name.
 */
export function saveSignInErased(file: string, state: ObsState): DiskMark {
  if (state.username !== '' || state.passwordEnc !== '' || state.signedInAs !== '') throw new Error('the sign-in was not cleared before the save')
  const mark = saveState(file, state)
  for (const tmp of strayTemps(file)) removeQuietly(tmp)
  // A step file saveState could not remove still holds the old fields: overwrite it with the cleared
  // ones (its stamp '' is never a whole file's, so a load never reads it).
  if (existsSync(stepFile(file))) {
    const { delivered: _whole, ...rest } = state
    writeWhole(stepFile(file), JSON.stringify({ ...rest, base: '' }))
  }
  const left = [...[file, stepFile(file)].filter(holdsSignIn), ...strayTemps(file)]
  if (left.length > 0) throw new Error(`the saved sign-in is still in ${left.map((p) => basename(p)).join(', ')}`)
  return mark
}
