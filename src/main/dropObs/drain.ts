// dropObs/drain.ts — one step of the background drain: sign in when needed, check the wiki's status,
// send ONE batch (the one in flight, exactly as it was, or the next newest-first batch), and book the
// receipt. Electron-free; the client, the events and the save are handed in, so the tests drive it
// with a stubbed fetch and an in-memory state.
//
// PACING (the requirements file, 2026-12-05 trickle row): a steady trickle, one batch per step and
// at most one every 30 s, spread evenly (an hour over the wiki's `hourlyBatches`, 120 by default,
// announced by `operation=status`; never closer than 30 s, so a wiki announcing more does not make
// us faster). The owner, 2026-12-05: "I was fine with us trickling them in. I don't want to overwhelm
// his API, so as long as we are following rules sure but we shouldn't burst a bagillion messages in
// a short time span and overload him". The gap runs from when the last submit WENT OUT
// (`lastSubmitAt`, saved, so a restart, a crash mid-submit or a Sign in again never sends the next
// sooner), and the timer waits exactly what is left of it (`startDrainLoop`): a slow answer does not
// add a second 30 s, and an answer slower than the whole gap lets the next go a moment after it.
// On top of the spacing, never more than `hourlyBatches` new batches in any hour, counted over a
// rolling hour as the wiki counts them (`ObservationRepository::store`; `allowanceAt`): the batches
// the wiki may still count are kept in the state (`recentBatches`), so a restart does not spend the
// hour twice. At the 30 s spacing the hour binds only when the wiki's own count could run ahead of
// ours (a resend of a batch it may hold, a restart). History: until 2026-11-28 one batch a minute (a
// timer bug); then one every 30 s; on 2026-12-05 a burst was merged (the next batch as soon as the
// receipt booked, up to the hour's 120, as Eye of Zomm does) and replaced the same day, before any
// release, by this trickle on the owner's word. The ceiling is the same 12,000 reports an hour.
// After a rate-limit, capacity, maxlag or network failure the next attempt waits 1, 2, 4 ...
// minutes, capped at an hour (or the server's Retry-After, when longer). A refusal that only the
// player can fix (not signed in, no confirmed email, blocked, no permission, the wiki's storage
// turned off) stops sending and says why, until the player presses Sign in again.
//
// NO DUPLICATES: a batch is saved before it is sent and resent exactly (the same ID, the same events,
// byte for byte) until a receipt books it, so a lost answer is counted once on the wiki's side (an
// exact resend of a stored batch returns its receipt); an event goes into a new batch only when it
// is not delivered, not kept and not in the batch in flight (`readyEvents`); event and batch IDs are
// hashes of their content (events.ts), so a resend after a reinstall is a duplicate, never a second
// report.
//
// THE RECEIPT (the spec): every ID sent appears exactly once across accepted, duplicates, conflicts
// and rejected, for the same batch and account; otherwise nothing is booked and the batch is retried
// as it was. Only accepted and duplicates count as delivered; conflicts and rejections are kept with
// their codes. A batch refused whole (`eoz-invalid-batch`, `eoz-batch-conflict`) is kept whole.
//
// THE CHARACTER NAME (owner, 2026-12-17, "sure" to an opt-in credit switch; the spec: "only with
// explicit consent ... and only when authenticated status advertises
// limits.optionalEventFields:["characterName"]"): decided when a batch is built, from the switch as it
// is then (`creditName` in the deps), so every batch built after the switch goes off carries no name.
// The one exception to "resent exactly": a batch in flight that carries a name while the switch is
// off (or the wiki no longer advertises the field) has the name taken off before it goes again, under
// a new batch ID (`unnamedBatch`), so a name never leaves after the player withdrew it. Its event IDs
// stay, so nothing is counted twice; if the wiki had already stored the named copy, those events come
// back as conflicts and are kept, and that copy keeps its name (stored reports are never changed).
// Turning it on never touches a batch already built: that one goes again exactly, without a name.

import { creditName, legacyIdsOf, nextBatch, unnamedBatch, type ObsEvent, type ObservationBatch } from './events'
import { WikiRefusal, WikiUncertain, type Account, type ObsClient, type ObsLimits, type StatusReply, type SubmitReply } from './client'
import type { BatchStamp, KeptEvent, ObsState } from './state'

/** At most one batch this often: an hour over the wiki's default 120. Never narrower. */
export const BATCH_SPACING_MS = 30_000
/** ...and never sooner than this after its answer came back: a due time already past when the step
 *  ends would read as nothing scheduled, and the timer would wait a whole idle poll (an answer slower
 *  than the whole gap). */
export const NEXT_STEP_MIN_MS = 250
/** The drain's timer wakes this often when nothing is scheduled (idle, off, between manual runs). */
export const IDLE_POLL_MS = 30_000
/** The wiki's default `hourlyBatches`, used until a status announces the live one. */
export const DEFAULT_HOURLY_BATCHES = 120
const HOUR_MS = 60 * 60_000
/** A batch leaves our hour this long after the wiki's: the wiki stamps it in whole seconds before it
 *  answers, and the drain stamps it when the answer came back (or the try ended). Only durations are
 *  compared on either side, so a clock that is off does not matter. */
export const WINDOW_SLACK_MS = 2000
/** What a step adds to the spacing, for the time-left estimate: the timer's slack and the loot read
 *  before the submit (the installed app's gaps were 30.3 to 30.8 s at the 30 s pace, WIKI.md). */
export const STEP_OVERHEAD_MS = 500
/** The drain's timer fires this long after a batch is due, never before: a timer a hair early would
 *  find nothing due and wait a whole poll. */
export const TIMER_SLACK_MS = 50
const BACKOFF_BASE_MS = 60_000
const BACKOFF_CAP_MS = 60 * 60_000
/** A server's Retry-After is kept up to a day (Eye of Zomm's bound too); the doubling stops at an hour. */
const RETRY_AFTER_CAP_MS = 24 * HOUR_MS
/** A status answer is trusted this long before it is asked again. */
const STATUS_TTL_MS = 15 * 60_000

/** Refusals that stop sending until the player fixes them. */
const STOP_CODES: Record<string, string> = {
  'eoz-login': 'The wiki did not sign you in. Check the Bot password and press Sign in again.',
  'eoz-email': 'Your wiki account needs a confirmed email address before it can send loot.',
  'eoz-blocked': 'Your wiki account is blocked.',
  permissiondenied: 'This Bot password is missing the grant. On the wiki\'s Bot passwords page, tick "Submit attributed gameplay observations", save, and press Sign in again.',
  'eoz-disabled': 'The wiki is not taking loot reports right now. Press Sign in again later to check.',
  'eqc-login-failed': 'Sign-in failed. Check the Bot password user name and password.',
  'eqc-no-password': 'No Bot password is saved.',
  // The spec: an assertion failure stops the pending operation; the player signs in again.
  assertuserfailed: 'The wiki signed this session out. Press Sign in again.',
  assertnameduserfailed: 'The wiki session belongs to another account. Press Sign in again.'
}

/** Codes that refuse the whole batch: its events are kept for review, not retried. */
const BATCH_REFUSALS = new Set(['eoz-invalid-batch', 'eoz-batch-conflict'])

export interface DrainDeps {
  state: ObsState
  save: () => void
  client: ObsClient
  /** Every sendable event, newest first; null when the loot cannot be read right now. */
  events: () => ObsEvent[] | null
  /** The saved Bot password, decrypted; null when none. */
  credentials: () => Promise<{ username: string; password: string } | null>
  clientVersion: string
  now: () => number
  /** The last status answer and when it came; owned by the caller, kept across steps. */
  cache: StatusCache
  /** The name the credit switch sends right now, read when a batch is built: null (or absent) when
   *  the switch is off or no character is attached. */
  creditName?: () => string | null
}

export interface StatusCache {
  at: number
  status: StatusReply | null
}

export const newStatusCache = (): StatusCache => ({ at: -Infinity, status: null })

export type DrainOutcome = 'off' | 'stopped' | 'waiting' | 'no-data' | 'idle' | 'sent' | 'kept' | 'retry'

/** A state's booked IDs as last counted: how many delivered and kept IDs the set holds. */
interface BookedHeld {
  delivered: string[]
  deliveredSeen: number
  kept: Record<string, KeptEvent>
  keptSeen: number
  ids: Set<string>
}

const bookedHeld = new WeakMap<ObsState, BookedHeld>()

/**
 * The IDs already booked one way or the other. Kept per state and topped up (2026-12-05: a fresh set
 * of the owner's 69,000 delivered IDs on every drain step and status read cost about 30 ms): an ID is
 * only ever added, `delivered` by a push (`bookReceipt`) and `kept` by a new key (`bookReceipt`,
 * `fail`). A replaced array or object, or one that shrank, counts again from nothing. The set is
 * read, never changed, by the caller.
 */
export function bookedIds(state: ObsState): ReadonlySet<string> {
  const keptKeys = Object.keys(state.kept)
  const held = bookedHeld.get(state)
  if (held?.delivered === state.delivered && held.kept === state.kept && held.deliveredSeen <= state.delivered.length && held.keptSeen <= keptKeys.length) {
    for (let i = held.deliveredSeen; i < state.delivered.length; i++) held.ids.add(state.delivered[i])
    if (held.keptSeen < keptKeys.length) for (const id of keptKeys) held.ids.add(id)
    held.deliveredSeen = state.delivered.length
    held.keptSeen = keptKeys.length
    return held.ids
  }
  const ids = new Set([...state.delivered, ...keptKeys])
  bookedHeld.set(state, { delivered: state.delivered, deliveredSeen: state.delivered.length, kept: state.kept, keptSeen: keptKeys.length, ids })
  return ids
}

/** The events not yet booked, under their ID or any of their legacy IDs (events.ts `legacyIdsOf`:
 *  an ID once hashed the character's name, so a report sent before 2026-12-10 is booked under that). */
export function readyEvents(state: ObsState, events: readonly ObsEvent[]): ObsEvent[] {
  const booked = bookedIds(state)
  const inFlight = new Set(state.inFlight?.events.map((e) => e.id) ?? [])
  const taken = (id: string): boolean => booked.has(id) || inFlight.has(id)
  return events.filter((e) => !taken(e.id) && !legacyIdsOf(e).some(taken))
}

/** The wiki's hourly allowance: the announced `hourlyBatches` (a whole number, at least 1, as the
 *  wiki's own `max(1, (int) ...)`), else its default. */
export function hourlyOf(limits: Pick<ObsLimits, 'hourlyBatches'> | null | undefined): number {
  const hourly = limits?.hourlyBatches ?? 0
  return hourly > 0 ? Math.max(1, Math.floor(hourly)) : DEFAULT_HOURLY_BATCHES
}

/** The gap between two batches for an hourly allowance (`hourlyOf`): 30 s, or wider when the wiki
 *  announces fewer than 120 an hour, so the hour's batches spread evenly over it. */
export function batchSpacingMs(hourly: number): number {
  return Math.max(BATCH_SPACING_MS, Math.ceil(HOUR_MS / hourly))
}

/** When a stamped batch has surely left the wiki's hour. */
const leavesAt = (b: BatchStamp): number => b.at + HOUR_MS + WINDOW_SLACK_MS

/** The batches the wiki may still count at `now`, oldest first. */
export function inHour(recent: readonly BatchStamp[], now: number): BatchStamp[] {
  return recent.filter((b) => leavesAt(b) > now).sort((a, b) => a.at - b.at)
}

/** When a new batch may go by the hourly allowance: `now` while the hour has room, else the moment
 *  enough of its batches have left it. */
export function allowanceAt(recent: readonly BatchStamp[], hourly: number, now: number): number {
  const hour = inHour(recent, now)
  return hour.length < hourly ? now : leavesAt(hour[hour.length - hourly])
}

/** A batch the wiki may have stored, stamped once by its ID: a retry keeps the LATER time, so the
 *  drain's hour never ends before the wiki's. Stamps that left the hour are dropped. */
export function stampBatch(state: ObsState, batchId: string, at: number): void {
  const kept = inHour(state.recentBatches, at).filter((b) => b.id !== batchId)
  const prior = state.recentBatches.find((b) => b.id === batchId)
  kept.push({ id: batchId, at: Math.max(at, prior?.at ?? at) })
  state.recentBatches = kept.sort((a, b) => a.at - b.at)
}

/**
 * How long `batches` more take from `from` at the drain's pace: one every `batchSpacingMs` (plus what
 * a step adds), each also waiting for room in the wiki's hour (a file whose hour is full, from before
 * a restart). The card's time left (service.ts); `from` is when the first may go.
 */
export function sendMsLeft(batches: number, recent: readonly BatchStamp[], hourly: number, from: number): number {
  const spacing = batchSpacingMs(hourly)
  const times = inHour(recent, from).map((b) => b.at)
  let first = 0
  let t = from
  for (let i = 0; i < batches; i++) {
    if (i > 0) t += spacing + STEP_OVERHEAD_MS
    while (first < times.length && times[first] + HOUR_MS + WINDOW_SLACK_MS <= t) first++
    if (times.length - first >= hourly) {
      t = times[times.length - hourly] + HOUR_MS + WINDOW_SLACK_MS
      while (first < times.length && times[first] + HOUR_MS + WINDOW_SLACK_MS <= t) first++
    }
    times.push(t)
  }
  return t - from
}

/** When the next batch may go: one spacing after the last submit went out, never from when its
 *  answer came back (a slow answer adds nothing), and, for a batch the hour has not counted, not
 *  before the wiki's hour has room. */
function nextTurn(d: DrainDeps, hourly: number, counted = false): number {
  const room = counted ? -Infinity : allowanceAt(d.state.recentBatches, hourly, d.now())
  return Math.max(d.state.lastSubmitAt + batchSpacingMs(hourly), room)
}

/** When the step after a submit is due: its turn, and a moment after now at the soonest (a due time
 *  already past would read as nothing scheduled and wait a whole idle poll). */
const dueAfterSubmit = (d: DrainDeps, hourly: number): number => Math.max(nextTurn(d, hourly), d.now() + NEXT_STEP_MIN_MS)

/** 1, 2, 4 ... minutes, capped at an hour, or the server's Retry-After when that is longer: the
 *  server is never asked again sooner than it said (until 2026-12-05 a Retry-After past an hour was
 *  cut to the hour). */
export function backoffMs(failures: number, retryAfterMs: number | null): number {
  const exp = Math.min(BACKOFF_CAP_MS, BACKOFF_BASE_MS * 2 ** Math.max(0, failures - 1))
  return Math.max(exp, Math.min(RETRY_AFTER_CAP_MS, retryAfterMs ?? 0))
}

/** The receipt checked against the batch and account: null when it may be booked, else why not. */
export function receiptProblem(reply: SubmitReply, batch: ObservationBatch, account: Account): string | null {
  if (reply.batchId !== batch.batchId) return 'eqc-receipt-batch'
  if (reply.account.name !== account.name) return 'eqc-receipt-account'
  const sent = new Set(batch.events.map((e) => e.id))
  const seen = new Set<string>()
  for (const id of [...reply.accepted, ...reply.duplicates, ...reply.conflicts, ...reply.rejected.map((r) => r.id)]) {
    if (!sent.has(id) || seen.has(id)) return 'eqc-receipt-ids'
    seen.add(id)
  }
  return seen.size === sent.size ? null : 'eqc-receipt-incomplete'
}

const keptOf = (e: ObsEvent, code: string): KeptEvent =>
  e.kind === 'kill' ? { code, observedAt: e.observedAt, npc: e.npc, item: '', kill: true } : { code, observedAt: e.observedAt, npc: e.npc, item: e.item }

/** Book a checked receipt: delivered, kept, and the batch no longer in flight. */
export function bookReceipt(state: ObsState, batch: ObservationBatch, reply: SubmitReply): void {
  const byId = new Map(batch.events.map((e) => [e.id, e]))
  state.delivered.push(...reply.accepted, ...reply.duplicates)
  const issues: [string, string][] = [...reply.conflicts.map((id): [string, string] => [id, 'conflict']), ...reply.rejected.map((r): [string, string] => [r.id, r.code])]
  for (const [id, code] of issues) {
    const e = byId.get(id)
    if (e !== undefined) state.kept[id] = keptOf(e, code)
  }
  state.inFlight = null
}

async function signedInStatus(d: DrainDeps): Promise<StatusReply> {
  if (d.client.account() === null) {
    const creds = await d.credentials()
    if (creds === null) throw new WikiRefusal('eqc-no-password', 'no Bot password saved')
    await d.client.signIn(creds.username, creds.password)
    d.cache.status = null
  }
  if (d.cache.status !== null && d.now() - d.cache.at < STATUS_TTL_MS) return d.cache.status
  const st = await d.client.status()
  if (!st.enabled) throw new WikiRefusal('eoz-disabled', 'observation storage is turned off')
  if (!st.available) throw new WikiUncertain('eoz-schema-unavailable')
  d.cache.status = st
  d.cache.at = d.now()
  return st
}

/** A failed attempt booked: a stop, a batch kept whole, or a retry later. `submitted`: the batch whose
 *  submit went out, if it did. With no definite answer the wiki may have stored it, so the hour counts
 *  it; a definite refusal (rate limit, capacity, a refused batch, a token) stored nothing. */
function fail(d: DrainDeps, e: unknown, submitted: string | null): DrainOutcome {
  const s = d.state
  if (submitted !== null && e instanceof WikiUncertain) stampBatch(s, submitted, d.now())
  const code = e instanceof WikiRefusal || e instanceof WikiUncertain ? e.code : 'eqc-error'
  s.lastError = code
  const limits = d.cache.status?.limits
  d.cache.status = null
  if (code in STOP_CODES) {
    s.stopped = { code, message: STOP_CODES[code] }
    d.client.forget()
    d.save()
    return 'stopped'
  }
  if (BATCH_REFUSALS.has(code) && s.inFlight !== null) {
    for (const ev of s.inFlight.events) s.kept[ev.id] = keptOf(ev, code)
    s.inFlight = null
    // The trickle goes on at its pace: a refusal of every batch (a bug of ours) is seen, not spent.
    s.nextAttemptAt = dueAfterSubmit(d, hourlyOf(limits))
    d.save()
    return 'kept'
  }
  // badtoken that survived its one refresh: a fresh session next time.
  if (code === 'badtoken') d.client.forget()
  s.failures++
  s.nextAttemptAt = d.now() + backoffMs(s.failures, e instanceof WikiUncertain ? e.retryAfterMs : null)
  d.save()
  return 'retry'
}

/** Every submit waits one spacing after the last went out (after a restart or a Sign in again too);
 *  a batch the hour has not counted yet (a new one, or one in flight from before the stamps) also
 *  waits for room in the wiki's hour. True, with the next attempt booked, when it must wait. */
function waitForTurn(d: DrainDeps, hourly: number): boolean {
  const s = d.state
  const flying = s.inFlight?.batchId
  const counted = flying !== undefined && s.recentBatches.some((b) => b.id === flying)
  const at = nextTurn(d, hourly, counted)
  if (at <= d.now()) return false
  s.nextAttemptAt = at
  d.save()
  return true
}

/** The name a batch built now carries: the switch's, when the wiki's status lists `characterName`
 *  among the optional fields and the name qualifies (events.ts `creditName`); else none. */
export function nameToSend(d: Pick<DrainDeps, 'creditName'>, st: Pick<StatusReply, 'limits'>): string | undefined {
  if (st.limits.optionalEventFields?.includes('characterName') !== true) return undefined
  return creditName(d.creditName?.() ?? null)
}

/** `nameToSend`, after taking a withdrawn name off the batch in flight (THE CHARACTER NAME above). */
function nameForStep(d: DrainDeps, st: StatusReply): string | undefined {
  const name = nameToSend(d, st)
  if (name === undefined && d.state.inFlight !== null) d.state.inFlight = unnamedBatch(d.state.inFlight)
  return name
}

/** One drain step. Never throws. */
export async function drainOnce(d: DrainDeps): Promise<DrainOutcome> {
  const s = d.state
  if (!s.enabled) return 'off'
  if (s.stopped !== null) return 'stopped'
  if (d.now() < s.nextAttemptAt) return 'waiting'
  let ready: ObsEvent[] = []
  if (s.inFlight === null) {
    const all = d.events()
    if (all === null) return 'no-data'
    ready = readyEvents(s, all)
    if (ready.length === 0) return 'idle'
  }
  /** The batch whose submit went out (set when its POST leaves): an uncertain end may still have
   *  stored it. */
  let submitted: string | null = null
  try {
    const st = await signedInStatus(d)
    const hourly = hourlyOf(st.limits)
    const name = nameForStep(d, st)
    if (waitForTurn(d, hourly)) return 'waiting'
    s.inFlight ??= nextBatch(ready, d.clientVersion, st.limits, name)
    if (s.inFlight === null) return 'idle'
    const batch = s.inFlight
    // Saved the moment its POST leaves, BEFORE the request: an answer lost to a crash or a timeout
    // resends this exact batch, and a restart waits the spacing from this moment.
    const reply = await d.client.submit(batch, (at) => {
      submitted = batch.batchId
      s.lastSubmitAt = at
      d.save()
    })
    stampBatch(s, batch.batchId, d.now())
    const problem = receiptProblem(reply, batch, d.client.account() ?? st.account)
    if (problem !== null) throw new WikiUncertain(problem)
    bookReceipt(s, batch, reply)
    s.failures = 0
    s.lastError = null
    s.lastSuccessAt = d.now()
    s.nextAttemptAt = dueAfterSubmit(d, hourly)
    d.save()
    return 'sent'
  } catch (e) {
    return fail(d, e, submitted)
  }
}

/** How long the drain's timer waits after a step: until the next attempt is due (a hair after, see
 *  TIMER_SLACK_MS), or one idle poll when nothing is scheduled (idle, off, between manual runs). */
export function nextStepDelay(state: ObsState, now: number): number {
  const due = state.nextAttemptAt - now
  return due > 0 ? due + TIMER_SLACK_MS : IDLE_POLL_MS
}

/**
 * A step that found nothing ready, and what it read: the caller's key over the loot and kills
 * cursors, the character and the booked counts (service.ts). While the key holds, the next step
 * would read the same snapshots and find the same nothing, so it is skipped (efficiency review,
 * 2026-12-03: a 30 s re-read of loot, progression and kills with nothing new). The events are
 * still read again every IDLE_RECHECK_MS: a cursor can be missed while the engine restarts, a
 * credited kill can land a beat after its `kills` cursor, and the history merge follows a setting.
 */
export interface IdleMark {
  key: string
  at: number
}

export const IDLE_RECHECK_MS = 5 * 60_000

/** Whether a step may be skipped as idle: the mark's key unchanged and not yet due a re-read. */
export function stillIdle(mark: IdleMark | null, key: string, now: number): boolean {
  return mark !== null && mark.key === key && now - mark.at < IDLE_RECHECK_MS
}

export interface DrainLoop {
  /** Run a step after `ms` (sooner than the timer would): a mode change, a Send press. */
  kick(ms: number): void
  stop(): void
}

export interface LoopTimers {
  setTimeout: (fn: () => void, ms: number) => unknown
  clearTimeout: (t: unknown) => void
}

const realTimers: LoopTimers = {
  setTimeout: (fn, ms) => {
    const t = setTimeout(fn, ms)
    t.unref?.()
    return t
  },
  clearTimeout: (t) => clearTimeout(t as ReturnType<typeof setTimeout>)
}

/**
 * The drain's clock: run `step`, then wait exactly until the next attempt is due (`nextStepDelay`)
 * and run it again. One timer at a time; a timer that fires while a step is still working does
 * nothing, because that step schedules the next when it ends.
 */
export function startDrainLoop(step: () => Promise<void>, state: () => ObsState, now: () => number, timers: LoopTimers = realTimers): DrainLoop {
  let handle: unknown = null
  let busy = false
  let stopped = false
  const schedule = (ms: number): void => {
    if (stopped) return
    if (handle !== null) timers.clearTimeout(handle)
    handle = timers.setTimeout(() => void run(), ms)
  }
  async function run(): Promise<void> {
    handle = null
    if (busy) return
    busy = true
    try {
      await step()
    } catch {
      // A step books its own failures (drainOnce never throws); the clock keeps going regardless.
    } finally {
      busy = false
      schedule(nextStepDelay(state(), now()))
    }
  }
  schedule(nextStepDelay(state(), now()))
  return {
    kick: schedule,
    stop: () => {
      stopped = true
      if (handle !== null) timers.clearTimeout(handle)
      handle = null
    }
  }
}
