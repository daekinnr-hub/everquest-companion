// main/logArchive/actions.ts — WHAT THE LOG ARCHIVE CARD CAN ASK FOR (steps 2.1 to 2.5, 3.2, 3.5, 3.6, 5.5).
//
// Every action checks the switch first and refuses while it is off; nothing here runs unless the
// player clicked for it. One action at a time. Each returns the outcome in plain words and the
// card's whole state afterwards.
//
// The engine ships with the app, so the app version names the parser that produced a segment.

import { app } from 'electron'
import { existsSync, statfsSync, statSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { engineRequest, engineServeReadiness } from '../dataServer/engineClientHost'
import { aliasNamesOf, attachGroupOf, characterId } from '../log/config'
import { parseLogName } from '../log/characterLogs'
import { getActiveCharacter } from '../session'
import { getLogArchivePrefs, logArchiveOn, setLogArchivePrefs } from '../storeLogArchive'
import { HELD_TEXT, type LogArchiveReply, type LogArchiveStatus, type SegmentRow } from '../../shared/logArchive/panel'
import { MERGED_LOGS_NOT_ARCHIVED, autoArchiveFailure, driveOf, rotateBlockers } from '../../shared/logArchive/preflight'
import type { Segment } from '../../shared/logArchive/segment'
import { CAPTURED_MODULES } from '../../shared/logArchive/modules'
import { archiveName, backupLog, sweepTemp } from './backup'
import { captureLogAlone, captureSegment, sameLength, type CaptureDeps } from './capture'
import { archiveBuckets, keepBucketStash, placeArchivedBuckets, wasMovedThisRun } from './engineBuckets'
import { archiveEachLog, eachLogReply, groupLogsInOrder, putBackTarget, type GroupLog } from './aliasArchive'
import { logWasPutBack } from './history'
import { liveHistory, logArchiveDir } from './liveHistory'
import { readLogPrefix } from './logPrefix'
import { engineCaptureReads, servedOrUnread, TOO_LARGE_REASON } from './captureReads'
import { liveTooLarge } from './liveTooLarge'
import { aloneCaptureDeps, refoldWithApp } from './refoldActions'
import { historyKeys, historyRowsOf, readRespawnHistory } from './respawnHistory'
import { writeFactionLedger, type LedgerSource } from './factionLedgerFile'
import { liveLogName } from './refold'
import { ledgerFileName } from '../../shared/factionLedger'
import { FACTION_LINES_PART, parseFactionLines, type FactionLines } from '../../shared/factionLogEngine'
import { logInfo } from '../errorLog'
import { pushWorldChanged } from '../dataServer/serveDeltas'
import type { RespawnRow } from '../../shared/respawn'
import { lacksLearned, refreshSegment, sweepRefreshLeftovers } from './refresh'
import { ARCHIVE_REREAD_EPOCH, needsReread, triedAt } from '../../shared/logArchive/rereadEpoch'
import { putBackLeftovers, readJournal, recoverRotation, recoveredNote, restoreLog, rotateLog, unfinishedReason, type RotateDeps } from './rotate'
import { listSegments, resolveArchivePath, writeSegment } from './segmentStore'
import { keepExportsBeside } from './exportKeepNow'
import { dumpAdvice } from './dumpAdvice'

let busy: string | null = null
/** Why this run could not finish an interrupted archive, for the card (`interruptedReason`). */
let notFinished: string | null = null
/** Why the last automatic archive stopped, for the character it was about (`autoFailed`); or what the
 *  launch recovery did with an archive it could not finish (null character: any, its record gone). */
let autoStopped: { character: string | null; text: string } | null = null
/** The captured modules the running engine serves, learned once it has caught up; null before. */
let engineModules: ReadonlySet<string> | null = null
/** The engine's respawn snapshot carries `learned` (see `lacksLearned`). */
let engineLearnsRespawn = false

function attached(): { character: string; logPath: string } | null {
  const c = getActiveCharacter()
  return c === null ? null : { character: characterId(c), logPath: c.logPath }
}

/** Step 4.14: every remembered mob's learned rows, read off the live engine with `respawn.history`,
 *  which leaves the player's watch list alone (app review 2026-12-13, architecture-4). */
async function liveRespawnHistory(modules: Parameters<NonNullable<CaptureDeps['respawnHistory']>>[0]): Promise<RespawnRow[] | null> {
  return readRespawnHistory(historyKeys(modules.kills?.state, modules.respawn?.state), {
    rows: async (keys) => historyRowsOf(await engineRequest('respawn.history', { keys }))
  })
}

/**
 * The attached character folds several logs as one (Rulers of Kunark aliases, `priorLogs`): the
 * running engine's state is not this one log's, so nothing is captured from it (owner's safe route,
 * 2026-12-08: never a merged capture written as one log's segment). Its logs are archived one at a
 * time from a second engine instead (`rotateEachLog`); this stays as the capture's own refusal.
 */
function attachedFoldsSeveralLogs(): boolean {
  return (attachGroupOf(getActiveCharacter()).priorLogs?.length ?? 0) > 0
}

/** The attached character's logs, the other names' first, when it has several names; null for one name. */
export function attachedGroupLogs(): GroupLog[] | null {
  const c = getActiveCharacter()
  const prior = attachGroupOf(c).priorLogs ?? []
  if (c === null || prior.length === 0) return null
  return groupLogsInOrder(c.logPath, prior, (path) => statSync(path, { throwIfNoEntry: false })?.size ?? null)
}

/** The captured modules the running engine serves (`learnEngineModules`): a read of one log alone must give each. */
const servedModules = (): string[] => [...(engineModules ?? [])]

const captureDeps: CaptureDeps = {
  on: () => logArchiveOn(),
  refused: () => (attachedFoldsSeveralLogs() ? MERGED_LOGS_NOT_ARCHIVED : null),
  attached,
  health: async () => engineRequest('session.health', {}),
  // `snapshot` and `fights`: a read that fails REJECTS (fork #9, captureReads.ts, where it is tested).
  ...engineCaptureReads(engineRequest),
  respawnHistory: liveRespawnHistory,
  readPrefix: readLogPrefix,
  producedBy: () => ({ app: app.getVersion(), engine: app.getVersion(), rereadEpoch: ARCHIVE_REREAD_EPOCH })
}

/** The archive's capture also takes every faction line the engine read, so its ledger is not a
 *  second read of the log (factionLedgerFile.ts). Back up writes no ledger and does not ask. */
const archiveCaptureDeps: CaptureDeps = {
  ...captureDeps,
  factionLines: async () => parseFactionLines((await engineRequest('module.snapshot', { module: FACTION_LINES_PART })).state)
}

/** Step 4.16: write a ledger; a failure is noted and costs only that stretch's faction lines. */
async function keepFactionLedger(dir: string, segmentId: string, source: LedgerSource): Promise<void> {
  try {
    const n = await writeFactionLedger(dir, segmentId, source)
    const how = n.fromEngine ? "from the engine's lines" : 'read from the log'
    logInfo(`[everquest-companion] log archive: kept ${n.events} faction line(s) of ${segmentId} (${how})`)
  } catch (err) {
    logInfo(`[everquest-companion] log archive: the faction lines of ${segmentId} were not kept: ${(err as Error).message}`)
  }
}

const rotateDeps: RotateDeps = {
  backup: backupLog,
  factionLedger: keepFactionLedger,
  writeSegment,
  readSegment: (dir, id) => listSegments(dir).segments.find((s) => s.id === id) ?? null
}

/** One archive's deps: its ledger from the engine's lines for the captured bytes, when it has them. */
function rotateDepsFor(segment: Segment, part: FactionLines | null): RotateDeps {
  if (part === null) return rotateDeps
  const engine = { bytes: segment.log.bytes, part }
  return { ...rotateDeps, factionLedger: (dir, id, source) => keepFactionLedger(dir, id, { ...source, engine }) }
}

function freeBytes(dir: string): number | null {
  try {
    const s = statfsSync(existsSync(dir) ? dir : dirname(dir))
    return s.bavail * s.bsize
  } catch {
    return null
  }
}

function row(s: Segment): SegmentRow {
  return {
    id: s.id,
    state: s.state,
    firstStamp: s.log.firstStamp,
    lastStamp: s.log.lastStamp,
    logBytes: s.log.bytes,
    gzBytes: s.archiveGzBytes ?? null,
    archivePath: s.archivePath,
    gapLines: s.gapLines ?? 0,
    app: s.producedBy.app,
    olderEngine: needsReread(s) || lacksModules(s)
  }
}

/** The segment was captured before this engine had one of its modules (a new tab's data), or lacks
 *  one of the extras (fights, step 4.7; respawn history, 4.14; the faction ledger, 4.16). */
function lacksModules(s: Segment): boolean {
  if (engineModules === null) return false
  if (lacksExtras(s)) return true
  if (engineLearnsRespawn && lacksLearned(s, ARCHIVE_REREAD_EPOCH)) return true
  return [...engineModules].some((m) => !Object.prototype.hasOwnProperty.call(s.modules, m))
}

/**
 * An extra is missing AND no refresh at this re-read epoch has tried yet (rereadEpoch.ts). A refresh
 * whose read of an extra failed keeps it missing and stamps `extrasTriedEpoch`, so a failing read costs
 * one refold per epoch, not one per launch; an archive made at this epoch that dropped its respawn
 * history (capture.ts) is still refreshed once.
 */
function lacksExtras(s: Segment): boolean {
  if (triedAt(s.extrasTriedEpoch)) return false
  const ledger = existsSync(join(logArchiveDir(), ledgerFileName(s.id)))
  return s.fights === undefined || s.respawnHistory === undefined || !ledger
}

/** Ask the engine which captured modules it serves. Once per run, after it has caught up. */
export async function learnEngineModules(): Promise<void> {
  const snaps = await Promise.all(
    CAPTURED_MODULES.map(async (m) => [m, await servedOrUnread(captureDeps.snapshot(m))] as const)
  )
  engineModules = new Set(snaps.filter(([, snap]) => snap !== null).map(([m]) => m))
  const respawn = snaps.find(([m]) => m === 'respawn')?.[1]?.state as { learned?: unknown } | undefined
  engineLearnsRespawn = Array.isArray(respawn?.learned)
}

/**
 * Refresh every kept history that lacks a module this engine serves, or was folded at an older
 * archive re-read epoch (rereadEpoch.ts, owner 2026-12-06: a raise, not every version), oldest first, so a new tab's data and every later fix reach logs archived before them
 * without the player coming back to the card (owner, 2026-10-06; 2026-10-18 for older versions: an
 * archive read by test.19 still listed pets and AA casts as unknown on the Gaps tab under test.26).
 * A refresh stamps the archive with this epoch, so it runs once per raise, not once per launch.
 */
export async function refreshLackingHistories(note: (line: string) => void): Promise<void> {
  const a = attached()
  if (!logArchiveOn() || a === null || engineModules === null) return
  const lacking = listSegments(logArchiveDir(), a.character).segments.filter(
    (s) => s.state === 'sealed' && s.archivePath !== null && (needsReread(s) || lacksModules(s))
  )
  for (const s of lacking.sort((x, y) => x.log.lastStamp.localeCompare(y.log.lastStamp))) {
    const r = await refreshHistory(s.id)
    note(`log archive (automatic refresh of ${s.id}): ${r.message}`)
  }
}

function liveLog(a: { logPath: string } | null): LogArchiveStatus['live'] {
  const st = a === null ? undefined : statSync(a.logPath, { throwIfNoEntry: false })
  if (a === null || st === undefined) return null
  return { path: a.logPath, bytes: st.size, modifiedMs: st.mtimeMs }
}

/** The attached log is one the player put back, so the automatic archive leaves it (autoArchive.ts). */
export function attachedLogPutBack(): boolean {
  const a = attached()
  return a !== null && logWasPutBack(logArchiveDir(), a.character, a.logPath)
}

/** The logs the player put back: the attached one, or for a character with several names any name's log. */
export function putBackLogs(): string[] {
  const a = attached()
  if (a === null) return []
  const paths = attachedGroupLogs()?.map((l) => l.path) ?? [a.logPath]
  return paths.filter((path) => logWasPutBack(logArchiveDir(), a.character, path))
}

function newestSealed(rows: SegmentRow[]): string | null {
  const sealed = rows.filter((r) => r.state === 'sealed').sort((x, y) => x.lastStamp.localeCompare(y.lastStamp))
  return sealed.length > 0 ? sealed[sealed.length - 1].id : null
}

/** The card's whole state. Reads the folder only while the switch is on. */
export function logArchiveStatus(): LogArchiveStatus {
  const dir = logArchiveDir()
  const on = getLogArchivePrefs().enabled
  const a = attached()
  const base: LogArchiveStatus = {
    enabled: on,
    dir,
    live: liveLog(a),
    segments: [],
    archived: [],
    newestSealedId: null,
    held: [],
    skipped: [],
    dumps: null,
    rotateBlockers: [],
    autoPaused: false,
    autoFailed: null,
    busy
  }
  return on ? fillOn(base, dir, a) : base
}

/** Why the last automatic archive stopped, when it was this character's log. */
function autoFailedFor(a: { character: string } | null): string | null {
  if (autoStopped === null || a === null) return null
  return autoStopped.character === null || autoStopped.character === a.character ? autoStopped.text : null
}

/** The running engine's capture's own rules: one archive per run, per character (engineBuckets.ts; another
 *  character's log is a fresh fold), and a log refused as too large. A character with several names is never captured
 *  off the running engine (aliasArchive.ts), so neither is its. */
function captureRunRules(a: { character: string; logPath: string } | null, group: GroupLog[] | null): { archivedThisRun: boolean; tooLarge: boolean } {
  if (group !== null) return { archivedThisRun: false, tooLarge: false }
  return { archivedThisRun: a !== null && wasMovedThisRun(a.character), tooLarge: liveTooLarge.known(a) }
}

function fillOn(base: LogArchiveStatus, dir: string, a: { character: string; logPath: string } | null): LogArchiveStatus {
  const listing = listSegments(dir, a?.character)
  // A character with several names: each name's log is archived on its own (aliasArchive.ts); the room is for every log.
  const group = attachedGroupLogs()
  const ctx = liveHistory.status()
  const journal = readJournal(dir)
  base.segments = listing.segments.map(row).sort((x, y) => x.firstStamp.localeCompare(y.firstStamp))
  base.archived = base.segments.filter((s) => s.state === 'sealed')
  base.newestSealedId = newestSealed(base.segments)
  base.held = (ctx?.held ?? []).map((h) => ({ id: h.id, text: HELD_TEXT[h.reason] }))
  base.skipped = listing.skipped
  const ref = base.live !== null ? parseLogName(base.live.path) : null
  base.dumps = base.live !== null ? dumpAdvice(base.live.path, base.live.modifiedMs, ref ? aliasNamesOf(ref) : undefined) : null
  base.autoPaused = putBackLogs().length > 0
  base.autoFailed = autoFailedFor(a)
  base.rotateBlockers = rotateBlockers({
    on: true,
    hasLog: base.live !== null,
    engineLive: engineServeReadiness().ok,
    sameDrive: a === null || driveOf(a.logPath) === driveOf(dir),
    freeBytes: freeBytes(dir),
    logBytes: group === null ? (base.live?.bytes ?? 0) : group.reduce((n, l) => n + l.bytes, 0),
    ...captureRunRules(a, group),
    interrupted: journal !== null,
    interruptedReason: journal === null ? null : notFinished,
    busy: busy !== null,
    putBackUnfinished: base.newestSealedId !== null && putBackLeftovers(dir).some((f) => f.startsWith(`${base.newestSealedId}.`))
  })
  return base
}

function reply(ok: boolean, message: string): LogArchiveReply {
  return { ok, message, status: logArchiveStatus() }
}

/** Run one action at a time, behind the switch. */
async function exclusive(label: string, fn: () => LogArchiveReply | Promise<LogArchiveReply>): Promise<LogArchiveReply> {
  if (!logArchiveOn()) return reply(false, 'Summarize and archive log is off.')
  if (busy !== null) return reply(false, `Busy: ${busy}.`)
  busy = label
  let r: LogArchiveReply
  try {
    r = await fn()
  } catch (err) {
    r = reply(false, (err as Error).message)
  } finally {
    busy = null
  }
  // The status in `r` was read while this action still held `busy`; read it again so the card
  // does not keep showing the action as running.
  return { ...r, status: logArchiveStatus() }
}

/** The switch. Turning it on or off changes what the tabs show, so the merge context is reset. */
export function setLogArchiveEnabled(enabled: boolean): LogArchiveReply {
  setLogArchivePrefs({ enabled })
  autoStopped = null
  liveHistory.forgetHistoryContext()
  // Open screens fetch again now, and the celebration watches re-seed instead of firing for history.
  pushWorldChanged()
  return reply(true, enabled ? 'Summarize and archive log is on.' : 'Summarize and archive log is off. Your archives stay where they are.')
}

/** Back up's capture for a character with several names: the attached log read on its own, no buckets. */
async function backupCapture(a: { character: string; logPath: string }): Promise<{ ok: true; segment: Segment } | { ok: false; reason: string }> {
  const r = await captureLogAlone(aloneCaptureDeps(false, captureDeps.producedBy, servedModules), a.character, a.logPath, (segment) => Promise.resolve(segment))
  return r.ok ? { ok: true, segment: r.value } : r
}

/** Steps 2.1 and 2.2: capture, then a verified compressed copy. The live log is only read. */
export function backupNow(): Promise<LogArchiveReply> {
  return exclusive('backing up the log', async () => {
    const dir = logArchiveDir()
    sweepTemp(dir)
    // A character with several names backs up the log of the name in play, read on its own (aliasArchive.ts).
    const a = attached()
    const alone = a !== null && attachedGroupLogs() !== null ? a : null
    const cap = alone !== null ? await backupCapture(alone) : await captureSegment(captureDeps)
    if (!cap.ok) return reply(false, `Not backed up: ${cap.reason}.`)
    const s = cap.segment
    // The same bytes captured again carry the same id; writing over a backup or a kept history
    // would take it off the tabs until it was kept a second time.
    const had = rotateDeps.readSegment(dir, s.id)
    if (had !== null && had.state !== 'captured') return reply(true, `Already backed up: ${had.archivePath ?? dir}.`)
    writeSegment(dir, s)
    const logPath = (alone ?? attached())?.logPath ?? ''
    const name = archiveName(basename(logPath), s.log.firstStamp, s.log.lastStamp)
    const b = await backupLog({ source: logPath, bytes: s.log.bytes, expectSha256: s.log.sha256, dir, name })
    if (!b.ok) return reply(false, `Not backed up: ${b.reason}. The capture is kept and can be backed up again.`)
    writeSegment(dir, {
      ...s,
      state: 'backed-up',
      archivePath: b.path,
      archiveSource: { bytes: b.bytes, sha256: b.sha256 },
      archiveGzBytes: b.gzBytes
    })
    return reply(true, `Backed up ${b.bytes.toLocaleString()} bytes to ${b.path}.`)
  })
}

/** Step 2.3: seal a backed-up segment so its history may be shown. */
export function keepHistory(id: string): Promise<LogArchiveReply> {
  return exclusive('keeping history', () => {
    const dir = logArchiveDir()
    const s = rotateDeps.readSegment(dir, id)
    if (s === null) return reply(false, 'That backup was not found.')
    if (s.state !== 'backed-up') return reply(false, s.state === 'sealed' ? 'That history is already kept.' : 'Back it up first.')
    writeSegment(dir, { ...s, state: 'sealed' })
    liveHistory.noteSealedThisAttach(id)
    return reply(true, 'Kept. It shows on the tabs once your current log no longer contains it.')
  })
}

/** Why the archive cannot start, or null. A log already refused as too large is asked about first,
 *  so it does not wait out the capture again. */
async function archiveBlocked(a: { character: string; logPath: string } | null): Promise<string | null> {
  // The size refusal is the running engine's capture's; a character with several names is never captured from it.
  if (a !== null && attachedGroupLogs() === null) await liveTooLarge.check(a)
  const blockers = logArchiveStatus().rotateBlockers.filter((b) => !b.startsWith('Another'))
  return blockers.length > 0 ? blockers.join(' ') : null
}

/**
 * A character with several names: each name's log on its own, the other names' first (aliasArchive.ts). The capture
 * never asks the running engine, so neither the bucket wait nor the one-archive-per-run rule of `rotateNow` applies.
 */
async function rotateEachLog(character: string, logs: readonly GroupLog[]): Promise<LogArchiveReply> {
  if (engineModules === null) await learnEngineModules()
  const dir = logArchiveDir()
  const alone = aloneCaptureDeps(true, captureDeps.producedBy, servedModules)
  const outcomes = await archiveEachLog(
    logs.map((l) => l.path),
    {
      capture: (path, use) => captureLogAlone(alone, character, path, use),
      unchanged: (path, segment) => sameLength(alone, path, segment),
      rotate: (path, segment) => rotateLog(path, dir, segment, rotateDeps),
      moved: (segment, buckets, sealed) => {
        keepBucketStash(dir, segment.id, character, buckets)
        if (sealed === null) return
        liveHistory.noteSealedThisAttach(sealed.id)
        keepExportsBeside(dir, sealed.id, getActiveCharacter(), character)
      }
    }
  )
  const r = eachLogReply(outcomes)
  if (r.interrupted !== null) notFinished = r.interrupted
  if (r.ok) autoStopped = null
  return reply(r.ok, r.message)
}

/**
 * Step 3.5: archive the live log and start a fresh one. The card has confirmed with the player. `pick` chooses which
 * of a several-name character's logs are archived (the automatic archive's); absent, every log with lines.
 */
export function rotateNow(pick?: (log: GroupLog) => boolean): Promise<LogArchiveReply> {
  return exclusive('archiving the log', async () => {
    const a = attached()
    const blocked = await archiveBlocked(a)
    if (blocked !== null) return reply(false, blocked)
    if (a === null) return reply(false, 'No character log is attached.')
    const group = attachedGroupLogs()
    return group !== null ? rotateEachLog(a.character, group.filter(pick ?? ((l) => l.bytes > 0))) : rotateAttachedLog(a)
  })
}

/** One name's character: capture the running engine, then move its log (steps 3.5, 5.2). */
async function rotateAttachedLog(a: { character: string; logPath: string }): Promise<LogArchiveReply> {
  // Step 5.2: resist and message history is read between the capture and the move (engineBuckets.ts).
  const buckets = archiveBuckets(app.getPath('userData'), a.character)
  await buckets.settle()
  // The wait can outlast a character switch: only `a`'s capture may stand behind a move of `a`'s log.
  const cap = await captureSegment(archiveCaptureDeps, a)
  if (!cap.ok) {
    if (cap.reason === TOO_LARGE_REASON) await liveTooLarge.remember(a)
    return reply(false, `Not archived: ${cap.reason}. Nothing has changed.`)
  }
  const dir = logArchiveDir()
  // No await from the capture's last check to the rename inside rotateLog: keep it that way.
  buckets.take()
  const r = await rotateLog(a.logPath, dir, cap.segment, rotateDepsFor(cap.segment, cap.factionLines))
  buckets.keep(dir, cap.segment.id, r.ok || r.logTouched)
  if (!r.ok && r.logTouched) notFinished = r.reason
  if (!r.ok) return reply(false, r.logTouched ? `Interrupted: ${r.reason}` : `Not archived: ${r.reason}`)
  liveHistory.noteSealedThisAttach(r.segment.id)
  // the owner's 2026-12-06 ask: the archive keeps the last exports and the hoard and depot counts (exportKeep.ts)
  keepExportsBeside(dir, r.segment.id, getActiveCharacter(), a.character)
  autoStopped = null
  const gap = r.segment.gapLines ?? 0
  const extra = gap > 0 ? ` ${gap} line(s) written during the move are in the archive but not in the totals.` : ''
  return reply(true, `Archived to ${r.segment.archivePath ?? dir}. Your history is kept.${extra}`)
}

/** The automatic check's archive: `rotateNow`, and the card keeps why it stopped. `rotateNow` reads
 *  the attached character before its first wait, so this is the character it archives. */
export async function rotateAutomatically(pick?: (log: GroupLog) => boolean): Promise<LogArchiveReply> {
  const a = attached()
  const r = await rotateNow(pick)
  // Another action held the door, so this try learned nothing about the log.
  if (r.status.busy !== null) return r
  const text = autoArchiveFailure(r)
  autoStopped = text === null || a === null ? null : { character: a.character, text }
  return { ...r, status: logArchiveStatus() }
}

/** Which archive a Put back of `id` joins, and in front of which log: the newest archive, in front of the attached log;
 *  for a character with several names, the newest of its name, in front of that name's log (aliasArchive.ts). */
function putBackChoice(sealed: Segment[], id: string, logPath: string): { segment: Segment; path: string } | { reason: string } {
  const group = attachedGroupLogs()
  if (group !== null) return putBackTarget(sealed, id, group.map((l) => l.path))
  const newest = sealed.sort((x, y) => y.log.lastStamp.localeCompare(x.log.lastStamp))[0]
  return newest?.id === id ? { segment: newest, path: logPath } : { reason: 'Only the newest archived log can be put back.' }
}

/** Step 3.6: put the newest archived log back in front of the live one, then restart the app. */
export function restoreNow(id: string): Promise<LogArchiveReply> {
  return exclusive('putting a log back', async () => {
    const dir = logArchiveDir()
    const a = attached()
    if (a === null) return reply(false, 'No character log is attached.')
    const mine = listSegments(dir, a.character).segments.filter((s) => s.state === 'sealed')
    const choice = putBackChoice(mine, id, a.logPath)
    if ('reason' in choice) return reply(false, choice.reason)
    const newest = choice.segment
    const r = await restoreLog(choice.path, dir, newest)
    if (!r.ok) return reply(false, `Not put back: ${r.reason}`)
    // A copy takes longer and needs room for a second copy of the log; worth a quiet word.
    const copied = r.how === 'copy' ? ' (This drive cannot link files, so it was copied into place.)' : ''
    writeSegment(dir, { ...newest, archivePath: resolveArchivePath(dir, newest) ?? newest.archivePath, state: 'backed-up' })
    // The engine is following a short log that just became a long one; only a fresh launch folds
    // it from the start. The card told the player the app restarts.
    setTimeout(() => {
      app.relaunch()
      app.exit(0)
    }, 1500).unref()
    return reply(true, `Your log is back in one piece.${copied} The app restarts now to read it.`)
  })
}

/** Step 5.5: refold an older segment's archive with this build and swap the new totals in. */
export function refreshHistory(id: string): Promise<LogArchiveReply> {
  return exclusive('refreshing a history', async () => {
    const r = await refreshSegment(logArchiveDir(), id, {
      refold: (s) => refoldWithApp(s, true),
      producedBy: captureDeps.producedBy
    })
    if (!r.ok) return reply(false, `Not refreshed: ${r.reason}.`)
    // Step 4.16: the faction ledger is written again from the archive, which holds the same bytes.
    if (r.segment.archivePath !== null) {
      await keepFactionLedger(logArchiveDir(), r.segment.id, { path: r.segment.archivePath, gz: true, logName: liveLogName(r.segment) })
    }
    liveHistory.forgetHistoryContext()
    // Open screens keep the old merge until their module moves: have them fetch it again now.
    pushWorldChanged()
    const what = r.changed.length === 0 ? 'Nothing in it changed.' : `Updated: ${r.changed.join(', ')}.`
    return reply(true, `Refreshed with this version. ${what}`)
  })
}

/** Steps 3.4 and 5.2, at launch before the engine attaches. Never throws. */
export async function recoverLogArchiveAtLaunch(note: (line: string) => void): Promise<void> {
  try {
    const dir = logArchiveDir()
    if (!existsSync(dir)) return
    sweepTemp(dir)
    sweepRefreshLeftovers(dir)
    // Whose archive it was, read before the recovery clears the journal: the card says what it did.
    const journal = readJournal(dir)
    const character = journal === null ? null : (rotateDeps.readSegment(dir, journal.segmentId)?.character ?? null)
    const done = await recoverRotation(dir, rotateDeps)
    notFinished = unfinishedReason(done)
    const recovered = recoveredNote(done)
    if (recovered !== null) autoStopped = { character, text: recovered }
    if (done !== null) note(`log archive: ${done}`)
    // Never swept: they hold log lines until the same archive's Put back joins them.
    for (const f of putBackLeftovers(dir)) note(`log archive: a put back did not finish; ${join(dir, f)} holds log lines and is kept`)
    // Step 5.2, after any interrupted archive is sealed and before the engine is told where its files are.
    placeArchivedBuckets({
      on: logArchiveOn,
      userData: app.getPath('userData'),
      dir,
      stateOf: (id) => (readJournal(dir)?.segmentId === id ? null : (rotateDeps.readSegment(dir, id)?.state ?? null)),
      note
    })
  } catch (err) {
    note(`log archive: launch check failed: ${(err as Error).message}`)
  }
}
