// switchNudge.ts — the binding that gives `log/quietSwitch.ts` a clock, a directory and a window.
//
// The DECISION (and the whole never-spam argument) lives in the pure core; read its header first.
// This file is deliberately thin: it stamps when the tail last delivered a line, polls the Logs dir
// while — and only while — the attached log is silent, and sends at most one `log:switchNudge` per
// candidate log per app session. It switches nothing: the owner ruled a nudge, never auto-follow.
//
// THE POLL COSTS NOTHING WHILE THE APP IS WORKING. `logIsQuiet` is checked BEFORE the directory is
// read, so an app tailing a live log never stats a file for this feature — which matters while the
// EQ-hitch program (JOS-363…372) is measuring what the main process does between frames.

import { closeSync, openSync, readSync, statSync } from 'fs'
import { IPC } from '../shared/ipc'
import type { CharacterRef, LogSwitchNudge } from '../shared/types'
import { E2E } from './e2e'
import { logInfo } from './errorLog'
import { listCharacters, parseLogName } from './log/config'
import {
  ENTERED_QUIET_MS,
  POLL_MS,
  QUIET_MS,
  QuietSwitchWatcher,
  attachedWroteSince,
  logIsQuiet,
  worldEntryAt,
  type AttachedSample,
  type SiblingSample
} from './log/quietSwitch'
import { sendToMain } from './windows'
import { ALIAS_QUIET_MS, AliasFollower, isGroupSibling } from './log/aliasFollow'

/**
 * THE E2E-ONLY TIME COMPRESSION. A spec cannot wait five real minutes for a nudge, and a knob that
 * shortened the threshold in a shipped build would be a spam vector wearing a test's clothes — so
 * both overrides are gated on `EQ_E2E` (the same reason `EQ_TRAY_E2E` exists). A packaged app reads
 * neither variable and cannot be made to.
 */
function tuned(name: string, fallback: number): number {
  if (!E2E) return fallback
  const raw = Number(process.env[name])
  return Number.isFinite(raw) && raw > 0 ? raw : fallback
}

const quietMs = tuned('EQ_QUIET_SWITCH_MS', QUIET_MS)
const enteredQuietMs = tuned('EQ_QUIET_SWITCH_ENTERED_MS', Math.min(ENTERED_QUIET_MS, quietMs))
const pollMs = tuned('EQ_QUIET_SWITCH_POLL_MS', POLL_MS)

/**
 * ONE watcher for the whole app session. It outlives every character switch on purpose — that is
 * what bounds two-account alternation to one nudge per log (quietSwitch.ts's header).
 */
const watcher = new QuietSwitchWatcher(quietMs, enteredQuietMs)

/**
 * ANOTHER NAME OF THE SAME CHARACTER (Rulers of Kunark aliases, log/aliasFollow.ts): followed
 * silently, and never offered on the card. The follow itself is session.ts's `tailCharacter`,
 * registered here (`setAliasFollow`) because session.ts imports this file.
 */
const aliasQuietMs = tuned('EQ_ALIAS_FOLLOW_MS', ALIAS_QUIET_MS)
const aliases = new AliasFollower(aliasQuietMs)
let followAlias: ((logPath: string) => void) | null = null

/** session.ts hands over the switch an alias follow makes. */
export function setAliasFollow(follow: (logPath: string) => void): void {
  followAlias = follow
}

let attached: CharacterRef | null = null
let lastLineAt = 0
let timer: ReturnType<typeof setInterval> | null = null

/**
 * The tail delivered a line. Called from `startTailer`'s line handler, which is the app's hottest
 * path — so it is one assignment and nothing else, and it deliberately counts EVERY raw line rather
 * than only the ones that parsed into an event: the question is whether anything is being written
 * to the file we are attached to, not whether we understood it.
 */
export function noteTailLine(): void {
  lastLineAt = Date.now()
}

/** The most of a sibling's new bytes read for the world-entry line: a login writes it at the top. */
const ENTRY_SCAN_BYTES = 64 * 1024
/** Sizes as of this binding's previous sample, so only a sibling's NEW bytes are read. */
const sampledSize = new Map<string, number>()

/** When the bytes a log gained since the last sample (its tail, on first sight) last entered the world. */
function enteredAt(path: string, size: number): number | null {
  const from = Math.max(sampledSize.get(path) ?? 0, size - ENTRY_SCAN_BYTES)
  if (size <= from) return null
  const fd = openSync(path, 'r')
  try {
    const buf = Buffer.alloc(size - from)
    readSync(fd, buf, 0, buf.length, from)
    return worldEntryAt(buf.toString('latin1'))
  } finally {
    closeSync(fd)
  }
}

/** Every character log in the effective Logs dir, with the size this poll found. */
function sampleLogs(): SiblingSample[] {
  const out: SiblingSample[] = []
  for (const ref of listCharacters()) {
    try {
      const size = statSync(ref.logPath).size
      const at = ref.logPath === attached?.logPath ? null : enteredAt(ref.logPath, size)
      sampledSize.set(ref.logPath, size)
      out.push({ path: ref.logPath, size, ...(at === null ? {} : { enteredAt: at }) })
    } catch {
      // Deleted or locked between the listing and the stat — it simply is not a candidate.
    }
  }
  return out
}

/** Announce a candidate to the main window. The renderer decides nothing; it asks. */
function offerSwitch(logPath: string, quietFor: number): void {
  const candidate = parseLogName(logPath)
  if (!candidate || !attached) return
  const payload: LogSwitchNudge = {
    candidate,
    attached,
    quietMs: Math.round(quietFor)
  }
  logInfo(
    `[everquest-companion] ${attached.name}'s log has been quiet for ${String(
      Math.round(quietFor / 1000)
    )}s while ${candidate.name}'s is growing — offering a switch (asked at most once per log per session).`
  )
  sendToMain(IPC.onLogSwitchNudge, payload)
}

/** The attached log's size at the previous sample (quietSwitch.ts `attachedWroteSince`). */
let attachedSeen: AttachedSample | null = null

/** The attached log growing counts as a line heard: a cursor can miss a write, the file cannot. */
function hearFromFile(ref: CharacterRef, logs: readonly SiblingSample[], now: number): void {
  const mine = logs.find((log) => log.path.toLowerCase() === ref.logPath.toLowerCase())
  if (!mine) return
  if (attachedWroteSince(lastLineAt, attachedSeen, mine.size)) lastLineAt = now
  attachedSeen = { size: mine.size, at: now }
}

function poll(): void {
  const ref = attached
  if (!ref) return
  const now = Date.now()
  // The directory read is bought only by silence — see the header. A character with several names
  // buys it sooner: the name in play is followed after ALIAS_QUIET_MS (log/aliasFollow.ts).
  const sampleAfter = ref.aliases ? Math.min(aliasQuietMs, watcher.samplingQuietMs) : watcher.samplingQuietMs
  const all = logIsQuiet(lastLineAt, now, sampleAfter) ? sampleLogs() : []
  hearFromFile(ref, all, now)
  const sibling = (log: SiblingSample): boolean => isGroupSibling(ref, log.path, parseLogName)
  if (ref.aliases && followGroup(ref, all.filter(sibling), now)) return
  // The card never asks about a name of the attached character's own group.
  const logs = all.filter((log) => !sibling(log))
  const outcome = watcher.observe({ now, activeLogPath: ref.logPath, lastLineAt, logs })
  if (outcome.kind === 'nudge') offerSwitch(outcome.logPath, outcome.quietMs)
}

/** Follow the group's name in play, when one is (log/aliasFollow.ts). True when a follow was made. */
function followGroup(ref: CharacterRef, siblings: SiblingSample[], now: number): boolean {
  const next = aliases.observe({ now, activeLogPath: ref.logPath, lastLineAt, logs: siblings })
  if (next === null || followAlias === null) return false
  const to = parseLogName(next)
  logInfo(`[everquest-companion] ${ref.name}'s log went quiet while ${to?.name ?? next}'s grew: the same character on ${ref.server}, following it (no card for a name of one character).`)
  followAlias(next)
  return true
}

/**
 * Follow a newly attached character. Called at the end of every `tailCharacter`, so the quiet clock
 * starts when the live tail does — a multi-second historical replay is not silence.
 *
 * The interval is `unref`'d: watching for a switch must never be the reason this process stays up.
 */
export function watchForQuietSwitch(ref: CharacterRef): void {
  stopWatchingForQuietSwitch()
  attached = ref
  lastLineAt = Date.now()
  attachedSeen = null
  timer = setInterval(poll, pollMs)
  timer.unref?.()
}

/** Stop following (no character attached, or the app is going away). */
export function stopWatchingForQuietSwitch(): void {
  if (timer) clearInterval(timer)
  timer = null
  attached = null
}
