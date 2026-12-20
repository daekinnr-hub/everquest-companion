// dropObs/service.ts — the drop-database submission, wired to Electron: the saved state in userData,
// the password through safeStorage, the loot the engine serves, and a drain that runs only as the
// player chose (docs/community/requirements/drop-db-submit.md).
//
// OFF BY DEFAULT. Nothing here touches the network until the player saves a Bot password and either
// presses Save and sign in or picks a way to send. Three modes (shared/dropObs.ts): Off; Send in the
// background, where the drain sends whatever is ready as the player plays; and Only when I press
// Send, where the drain sends only during a run the player started with Send now, and that run ends
// when nothing is left (or sending stops). A run lives in memory: closing the app ends it, and a
// batch it left in flight goes again at the next press. While reports wait, a batch goes every 30 s,
// a steady trickle, never more than the wiki's hourly allowance in any hour (drain.ts, PACING);
// otherwise the drain wakes every 30 s and does nothing while it is off, between runs in manual mode,
// stopped, or waiting out a backoff.
//
// WHERE THE LOOT COMES FROM: `serveModuleSnapshot('loot')`, the same full read every loot window
// gets (the live log's rows, plus archived history when Keep log history is on). The kills (since
// 2026-11-29) come from `progression`'s credited-kill columns, checked against the `kills` module's
// mob list (killRows.ts), read the same way. The character and server are the attached log's
// (`eqlog_<Character>_<server>.txt`, session.ts). The player names a corpse or a kill is never sent
// for: every character in the Logs folder and the group roster's members. Each event carries the wiki
// page our committed data names for its zone, NPC and item when it names one for certain (titles.ts),
// and the stamp of that data (`catalogVersion`).
//
// THE CHARACTER NAME (owner, 2026-12-17): sent only while the player's credit switch is on
// (`setDropObsCreditName`, off by default), as `characterName` on each event of a batch built then
// (drain.ts, THE CHARACTER NAME). The name is the one the events were read for (the attached log's
// character, `readEvents`), so a batch never carries another character's name.

import { app, safeStorage } from 'electron'
import { join } from 'node:path'
import { logInfo, logWarn } from '../errorLog'
import { serveModuleSnapshot } from '../dataServer/serveShim'
import { getActiveCharacter } from '../session'
import { listCharacters } from '../log/config'
import { itemDbRecords, itemDbScrapedAt } from '../itemLookup'
import { mobCatalog } from '../mobLookupLocal'
import wikiPagesJson from '../data/wikiPages.json'
import { LOOT_MODULE } from '../../shared/lootFrame'
import { KEPT_SHOWN, type DropObsKeptItem, type DropObsMode, type DropObsReply, type DropObsStatus } from '../../shared/dropObs'
import { createObsClient, WikiRefusal, WikiUncertain } from './client'
import {
  batchSpacingMs,
  drainOnce,
  hourlyOf,
  IDLE_RECHECK_MS,
  newStatusCache,
  readyEvents,
  sendMsLeft,
  startDrainLoop,
  stillIdle,
  type DrainDeps,
  type DrainLoop,
  type DrainOutcome,
  type IdleMark
} from './drain'
import { moveCount } from '../gapSourceMoves'
import { KILL_ID_PREFIX, LIMITS, type ObsEvent, type LootRowIn } from './events'
import { createEventCache } from './eventCache'
import { killedMobKeys, killRows } from './killRows'
import { createTitleResolver, type TitleResolver } from './titles'
import { forgetSignInFields, loadStateAndMark, saveSignInErased, saveState, saveStep, signOutFields, type DiskMark, type ObsState } from './state'

/** Sessions that stopped on an assertion start fresh at the next launch: a lapsed session, not a fault. */
const LAUNCH_CLEARS = new Set(['assertuserfailed', 'assertnameduserfailed'])

const client = createObsClient({ fetch: (url, init) => globalThis.fetch(url, init) })
const cache = newStatusCache()
let file: string | null = null
let state: ObsState | null = null
/** What the files on disk hold of `state` (state.ts `DiskMark`). */
let onDisk: DiskMark | null = null
let loop: DrainLoop | null = null
let running = false
/** Manual mode: a Send press is working through what was waiting. */
let pushing = false
/** Bumped by Sign out, Delete and Save: a sign-in that was under way when one came is dropped. */
let signInGen = 0

function st(): ObsState {
  if (state === null) {
    file = join(app.getPath('userData'), 'wiki-observations.json')
    const loaded = loadStateAndMark(file)
    state = loaded.state
    onDisk = loaded.mark
    if (state.stopped !== null && LAUNCH_CLEARS.has(state.stopped.code)) state.stopped = null
  }
  return state
}

/** The whole state written: a player's action (sign-in, mode, forget) or a newly proved name. */
function save(): void {
  if (file === null || state === null) return
  try {
    onDisk = saveState(file, state)
  } catch (err) {
    logWarn('[drop observations] could not save wiki-observations.json:', err instanceof Error ? err.message : String(err))
  }
}

/** The drain's saves, twice a batch: the new delivered IDs appended and the small step file
 *  (state.ts, THREE FILES), not the whole multi-megabyte file each time. */
function saveDrainStep(): void {
  if (file === null || state === null) return
  try {
    onDisk = onDisk === null ? saveState(file, state) : saveStep(file, state, onDisk)
  } catch (err) {
    logWarn('[drop observations] could not save wiki-observations.json:', err instanceof Error ? err.message : String(err))
  }
}

async function credentials(): Promise<{ username: string; password: string } | null> {
  const s = st()
  const enc = s.passwordEnc
  if (s.username === '' || enc === '' || !(await safeStorage.isAsyncEncryptionAvailable())) return null
  try {
    const out = await safeStorage.decryptStringAsync(Buffer.from(enc, 'base64'))
    // Deleted or changed while it was decrypting: never write the old one back.
    if (s.passwordEnc !== enc) return null
    // The OS rotated its key: store the password under the new one.
    if (out.shouldReEncrypt) {
      const again = (await safeStorage.encryptStringAsync(out.result)).toString('base64')
      if (s.passwordEnc !== enc) return null
      s.passwordEnc = again
      save()
    }
    return { username: s.username, password: out.result }
  } catch {
    return null
  }
}

const isRow = (r: unknown): r is LootRowIn =>
  r !== null && typeof r === 'object' && typeof (r as LootRowIn).ts === 'number' && typeof (r as LootRowIn).item === 'string'

/** The player's own characters and the group's members, lower-cased: never an NPC. */
async function playerNames(): Promise<Set<string>> {
  const names = new Set(listCharacters().map((c) => c.name.toLowerCase()))
  const roster = await serveModuleSnapshot('roster')
  const members = (roster?.state as { members?: unknown } | undefined)?.members
  if (Array.isArray(members)) {
    for (const m of members) {
      const name = (m as { name?: unknown }).name
      if (typeof name === 'string') names.add(name.toLowerCase())
    }
  }
  return names
}

/** The wiki's zone pages: the `Zones` category of the committed page index (wikiPages.json). */
function zonePages(): string[] {
  const pages = (wikiPagesJson as unknown as { pages?: { title?: unknown; categories?: unknown }[] }).pages ?? []
  return pages.filter((p) => typeof p.title === 'string' && Array.isArray(p.categories) && p.categories.includes('Zones')).map((p) => p.title as string)
}

/** Built on the first read, from the committed data: nothing is built while nothing is sent or shown. */
let titles: TitleResolver | null = null
function titleResolver(): TitleResolver {
  titles ??= createTitleResolver({ items: itemDbRecords(), mobs: mobCatalog(), zonePages: zonePages() })
  return titles
}

/** The app's wiki data, by the stamp of the refresh that wrote it (the same stamp the Gear tab's
 *  "wiki data from" shows). */
const catalogVersion = (): string => `everquest-companion-wiki/${itemDbScrapedAt()}`

/** The player's own kills (killRows.ts); none when either snapshot cannot be read. */
async function readKills(): Promise<ReturnType<typeof killRows>> {
  const [progression, kills] = await Promise.all([serveModuleSnapshot('progression'), serveModuleSnapshot('kills')])
  return killRows(progression?.state ?? null, killedMobKeys(kills?.state ?? null))
}

/** The events built so far, extended only by the rows a read adds (eventCache.ts): a full build of
 *  the owner's history held main about 1.2 s, once per batch (2026-12-05). */
const eventCache = createEventCache()

/** The events a read found, and the character they are (the name the credit switch would send). */
interface EventsRead {
  events: ObsEvent[]
  character: string
}

/** Every sendable event in the loot and kills the engine serves, newest first; null when the loot
 *  cannot be read (kills that cannot be read are simply none this time). */
async function readEvents(): Promise<EventsRead | null> {
  const ch = getActiveCharacter()
  if (ch === null) return null
  const snap = await serveModuleSnapshot(LOOT_MODULE)
  if (snap === null || !Array.isArray(snap.state)) return null
  const rows = (snap.state as unknown[]).filter(isRow)
  const kills = await readKills()
  const ctx = { server: ch.server, character: ch.name, names: ch.aliases ?? [], players: await playerNames(), now: Date.now(), titles: titleResolver(), catalogVersion: catalogVersion() }
  return { events: await eventCache.events(rows, ctx, kills), character: ch.name }
}

/** The modules a new event can come from without its cursor moving nothing else would (drain.ts
 *  `IdleMark`): the loot rows, the kills list a credited kill is checked against, and the roster
 *  whose members are never named. `progression` moves every second of play and is left out. */
const EVENT_CURSORS = [LOOT_MODULE, 'kills', 'roster']

/** What the events depend on that a cursor tells: the event cursors and the attached character. */
function readKey(): string {
  const ch = getActiveCharacter()
  return `${String(moveCount(EVENT_CURSORS))}\n${ch === null ? '' : `${ch.name}\t${ch.server}`}`
}

/**
 * The last events read and the cursors they were read at. The drain's step and the card's status
 * (the title-bar item asks every 30 s, the open card every 5 s) answer from it while no event cursor
 * has moved; until 2026-12-05 the status read the ledger again on a 10 s memo, with nothing waiting
 * too. Read again every IDLE_RECHECK_MS regardless, for drain.ts `IdleMark`'s reasons (a cursor
 * missed while the engine restarts, a credited kill a beat after its cursor, the history switch).
 */
let eventsMemo: { at: number; key: string; read: EventsRead } | null = null

async function currentEvents(): Promise<EventsRead | null> {
  // Taken BEFORE the read: a cursor that moves during it makes the next key differ, never hides.
  const key = readKey()
  if (eventsMemo !== null && eventsMemo.key === key && Date.now() - eventsMemo.at < IDLE_RECHECK_MS) return eventsMemo.read
  const read = await readEvents()
  eventsMemo = read === null ? null : { at: Date.now(), key, read }
  return read
}

/** The newest refused reports, newest first, for the card's list. */
function keptItems(s: ObsState): DropObsKeptItem[] {
  return Object.values(s.kept)
    .map((k) => ({ item: k.item, npc: k.npc, ...(k.kill === true ? { kill: true as const } : {}), observedAt: k.observedAt, code: k.code }))
    .sort((a, b) => (a.observedAt < b.observedAt ? 1 : a.observedAt > b.observedAt ? -1 : 0))
    .slice(0, KEPT_SHOWN)
}

const clientVersion = (): string => `everquest-companion/${app.getVersion()}`

/** One step's outcome booked: the signed-in name a batch proved, and a line in the app's log. */
function noteOutcome(s: ObsState, outcome: DrainOutcome, before: { delivered: number; kept: number }): void {
  if (outcome === 'retry' || outcome === 'stopped') {
    logInfo(`[drop observations] ${outcome}: ${s.lastError ?? '?'}`)
    return
  }
  // A step is 'waiting' only when its turn has not come (a step not yet due never runs): the hour
  // is full, or the 30 s since the last batch are not up after a restart or a Sign in again.
  if (outcome === 'waiting') {
    logInfo(`[drop observations] waiting for the spacing or the wiki's hourly allowance; the next batch goes at ${new Date(s.nextAttemptAt).toISOString()}`)
    return
  }
  if (outcome !== 'sent' && outcome !== 'kept') return
  // A batch the wiki answered proves the sign-in: the card shows who it is.
  const who = client.account()?.name
  if (who !== undefined && who !== s.signedInAs) {
    s.signedInAs = who
    save()
  }
  logInfo(`[drop observations] batch booked: ${String(s.delivered.length - before.delivered)} delivered, ${String(Object.keys(s.kept).length - before.kept)} kept for review`)
}

/** Outcomes that end a manual run: nothing left, a stop only the player can clear, nothing to read. */
const RUN_ENDS = new Set<DrainOutcome>(['idle', 'stopped', 'no-data', 'off'])

const modeOf = (s: ObsState): DropObsMode => (!s.enabled ? 'off' : s.manual ? 'manual' : 'background')

/** The last step that found nothing ready (drain.ts `stillIdle`). */
let idleMark: IdleMark | null = null

/** What an idle step read, as one string: the cursors, the character and what is booked. */
function idleKey(s: ObsState): string {
  return [readKey(), s.delivered.length, Object.keys(s.kept).length].join('\n')
}

async function tick(): Promise<void> {
  const s = st()
  if (running || !s.enabled || (s.manual && !pushing) || s.stopped !== null || Date.now() < s.nextAttemptAt) return
  // Taken BEFORE the read: a cursor that moves during it makes the next key differ, never hides.
  const key = s.inFlight === null ? idleKey(s) : null
  if (key !== null && stillIdle(idleMark, key, Date.now())) {
    // The outcome the read would have had: 'idle', which ends a manual run (RUN_ENDS).
    pushing = false
    return
  }
  running = true
  try {
    await step(s, key)
  } finally {
    running = false
  }
}

/** One drain step: read the events (none while a batch is in flight), send, book. `key` is
 *  `idleKey` when the events are read, null when they are not. */
async function step(s: ObsState, key: string | null): Promise<void> {
  const read = s.inFlight === null ? await currentEvents() : { events: [], character: '' }
  const events = read === null ? null : read.events
  const nothingReady = key !== null && events !== null && readyEvents(s, events).length === 0
  // The switch is read when the batch is built (drain.ts), for the character these events are.
  const creditName = (): string | null => (s.creditName && read !== null && read.character !== '' ? read.character : null)
  const deps: DrainDeps = { state: s, save: saveDrainStep, client, events: () => events, credentials, clientVersion: clientVersion(), now: Date.now, cache, creditName }
  const before = { delivered: s.delivered.length, kept: Object.keys(s.kept).length }
  const outcome = await drainOnce(deps)
  idleMark = nothingReady && outcome === 'idle' ? { key, at: Date.now() } : null
  noteOutcome(s, outcome, before)
  if (RUN_ENDS.has(outcome)) pushing = false
}

/** Start the background drain. Called once at startup; it sends nothing while the switch is off. */
export function startDropObsDrain(): void {
  if (loop !== null) return
  loop = startDrainLoop(tick, st, Date.now)
}

/** Step soon rather than at the next scheduled moment (a mode change, a Send press). */
const kick = (ms: number): void => loop?.kick(ms)

/** How long what is left takes at the drain's pace, from now: the wait for a retry, then the batches
 *  it needs, one every 30 s (wider when the wiki announces fewer an hour), within the wiki's hour
 *  (drain.ts `sendMsLeft`). */
function msLeft(s: ObsState, ready: number | null): number | null {
  if (ready === null) return null
  const limits = cache.status?.limits
  const perBatch = Math.min(LIMITS.events, Math.max(1, limits?.events ?? LIMITS.events))
  const batches = Math.ceil(ready / perBatch) + (s.inFlight === null ? 0 : 1)
  if (batches === 0) return 0
  const now = Date.now()
  const hourly = hourlyOf(limits)
  const from = Math.max(now, s.nextAttemptAt, s.lastSubmitAt + batchSpacingMs(hourly))
  return from - now + sendMsLeft(batches, s.recentBatches, hourly, from)
}

/** What is waiting and what went, kills among them (a kill's ID starts `eqck-`). */
function counts(s: ObsState, events: ObsEvent[] | null): Pick<DropObsStatus, 'ready' | 'readyKills' | 'delivered' | 'deliveredKills'> {
  const ready = events === null ? null : readyEvents(s, events)
  return {
    ready: ready === null ? null : ready.length,
    readyKills: ready === null ? null : ready.filter((e) => e.kind === 'kill').length,
    delivered: s.delivered.length,
    deliveredKills: s.delivered.filter((id) => id.startsWith(KILL_ID_PREFIX)).length
  }
}

export async function dropObsStatus(): Promise<DropObsStatus> {
  const s = st()
  const events = (await currentEvents())?.events ?? null
  const counted = counts(s, events)
  return {
    mode: modeOf(s),
    sendingNow: s.enabled && s.manual && pushing,
    username: s.username,
    hasPassword: s.passwordEnc !== '',
    encryptionAvailable: await safeStorage.isAsyncEncryptionAvailable(),
    ...counted,
    inFlight: s.inFlight?.events.length ?? 0,
    kept: Object.keys(s.kept).length,
    lastError: s.lastError,
    stopped: s.stopped?.message ?? null,
    nextAttemptAt: s.nextAttemptAt > Date.now() ? s.nextAttemptAt : 0,
    lastSuccessAt: s.lastSuccessAt,
    msLeft: msLeft(s, counted.ready),
    signedInAs: s.signedInAs,
    keptItems: keptItems(s),
    creditName: s.creditName,
    creditAs: getActiveCharacter()?.name ?? ''
  }
}

/** A failed sign-in, in words the player can act on. */
function signInFailure(code: string): string {
  switch (code) {
    case 'eqc-login-failed':
    case 'eoz-login':
      return 'The wiki did not accept that user name and password. Copy both again from the Bot passwords page (the user name has an @ in it).'
    case 'eoz-email':
      return 'Your wiki account needs a confirmed email address first (wiki Preferences → Email).'
    case 'eoz-blocked':
      return 'This wiki account is blocked.'
    case 'permissiondenied':
      return 'This Bot password is missing the grant. On the Bot passwords page, tick "Submit attributed gameplay observations" and save.'
    case 'eoz-disabled':
      return 'The wiki is not taking loot reports right now. Try again later.'
    case 'maxlag':
      return 'The wiki is busy right now. Try again in a minute.'
    default:
      return code.startsWith('eqc-network') || code.startsWith('eqc-http') ? 'Could not reach the wiki. Check your internet connection and try again.' : `Sign-in failed (${code}).`
  }
}

async function reply(ok: boolean, message: string): Promise<DropObsReply> {
  return { ok, message, status: await dropObsStatus() }
}

/** Save the Bot password. An empty password keeps the one saved before. */
export async function saveDropObsAccount(username: string, password: string): Promise<DropObsReply> {
  const s = st()
  const name = username.trim()
  if (name === '') return reply(false, 'Enter the Bot password user name (it looks like Name@Label).')
  if (password !== '' && !(await safeStorage.isAsyncEncryptionAvailable())) return reply(false, 'This computer cannot encrypt a saved password, so it was not saved.')
  if (password === '' && s.passwordEnc === '') return reply(false, 'Enter the Bot password.')
  // A changed sign-in has not worked yet: the card asks again before it shows a name.
  if (name !== s.username || password !== '') s.signedInAs = ''
  signInGen += 1
  s.username = name
  if (password !== '') s.passwordEnc = (await safeStorage.encryptStringAsync(password)).toString('base64')
  s.stopped = null
  client.forget()
  cache.status = null
  save()
  return reply(true, 'Saved.')
}

/** A sign-in that has never worked, or one that stopped, is tried before anything is sent, so the
 *  player learns at once rather than from a stop thirty seconds later. Null when it is fine. */
async function signInFirst(s: ObsState): Promise<DropObsReply | null> {
  if (s.signedInAs !== '' && s.stopped === null) return null
  const test = await testDropObs()
  return test.ok ? null : test
}

const MODE_SAID: Record<DropObsMode, string> = {
  off: 'Off. Nothing is sent.',
  background: 'Sending in the background. Your loot and kills go to the wiki as you play, newest first.',
  manual: 'Nothing is sent until you press Send now.'
}

/** The player's choice. Background signs in first and stays as it was if that fails. */
export async function setDropObsMode(mode: DropObsMode): Promise<DropObsReply> {
  const s = st()
  if (mode === 'background') {
    const failed = await signInFirst(s)
    if (failed !== null) return failed
  }
  s.enabled = mode !== 'off'
  s.manual = mode === 'manual'
  pushing = false
  save()
  if (mode === 'background') kick(1000)
  return reply(true, MODE_SAID[mode])
}

/** The credit switch (owner, 2026-12-17): the character's name goes with each batch built while it is
 *  on; off, a batch in flight loses its name before it goes again (drain.ts). Sends nothing itself. */
export async function setDropObsCreditName(on: boolean): Promise<DropObsReply> {
  const s = st()
  s.creditName = on
  save()
  return reply(true, on ? 'Your character name goes with your reports from now on.' : 'Your character name is no longer sent.')
}

/** Manual mode's button: send everything waiting at the drain's pace (a batch every 30 s, drain.ts,
 *  PACING), then stop. */
export async function sendDropObsNow(): Promise<DropObsReply> {
  const s = st()
  if (!s.enabled || !s.manual) return reply(false, 'Choose "Only when I press Send" first.')
  const failed = await signInFirst(s)
  if (failed !== null) return failed
  pushing = true
  kick(500)
  return reply(true, 'Sending. It carries on while the app is open, then stops.')
}

/** Sign out (owner, 2026-12-07): the loot sender's wiki session ends and sending turns off, so the
 *  drain does not sign straight back in; the saved user name and password stay, so Sign in needs no
 *  retyping. The Publish session is ended beside it (ipc/dropObs.ts). */
export async function signOutDropObs(): Promise<DropObsReply> {
  const s = st()
  signInGen += 1
  signOutFields(s)
  pushing = false
  client.forget()
  cache.status = null
  save()
  return reply(true, 'Signed out. Sending is off. Your Bot password is still saved, so signing in again needs no retyping.')
}

/** Delete stored credentials (owner, 2026-12-07): the user name, the encrypted password and the
 *  account name removed from every file this module writes (state.ts `saveSignInErased` checks the
 *  files after), sending off. What the wiki already took stays booked, so signing in again never
 *  sends it twice. The Publish session is ended beside it (ipc/dropObs.ts). */
export async function forgetDropObsAccount(): Promise<DropObsReply> {
  const s = st()
  signInGen += 1
  forgetSignInFields(s)
  pushing = false
  client.forget()
  cache.status = null
  if (file !== null) {
    try {
      onDisk = saveSignInErased(file, s)
    } catch (err) {
      // The message names a file, never a value.
      logWarn('[drop observations] could not delete the saved sign-in:', err instanceof Error ? err.message : String(err))
      return reply(false, `The sign-in is gone from the app, but its file could not be cleaned (${err instanceof Error ? err.message : 'write failed'}). Close the app and delete wiki-observations.json from the app's data folder.`)
    }
  }
  return reply(true, 'Stored credentials deleted. No Bot user name or password is kept on this computer. Nothing is sent.')
}

/** Sign in and ask the wiki's status: the account name and whether the drop database takes reports. */
export async function testDropObs(): Promise<DropObsReply> {
  const gen = signInGen
  const creds = await credentials()
  if (creds === null) return reply(false, 'Save the Bot password first.')
  const s = st()
  try {
    client.forget()
    const account = await client.signIn(creds.username, creds.password)
    const status = await client.status()
    if (gen !== signInGen) {
      client.forget()
      return await reply(false, 'The saved sign-in changed while signing in. Sign in again if you still want to.')
    }
    cache.status = status.enabled && status.available ? status : null
    cache.at = Date.now()
    s.stopped = null
    s.failures = 0
    s.nextAttemptAt = 0
    s.lastError = null
    s.signedInAs = account.name
    save()
    const ok = status.enabled && status.available
    if (ok) return await reply(true, `Signed in as ${account.name}. The wiki is taking loot reports.`)
    return await reply(false, `Signed in as ${account.name}, but the wiki is not taking loot reports right now. Try again later.`)
  } catch (e) {
    client.forget()
    const code = e instanceof WikiRefusal || e instanceof WikiUncertain ? e.code : 'eqc-error'
    return reply(false, signInFailure(code))
  }
}
