// logReadWords.ts - the words for each thing the app can be waiting on (fork #9).
//
// Three tables keyed by `LogReadWait`, each exhaustive by its type, so a new wait cannot ship
// without a sentence, a Try line and a decision about its button. The decision that picks the wait
// is `logReadReport.ts`; `tests/logReadWords.test.mts` reads every row. Below them: the short
// labels an overlay prints, the notes' sentences, and the line a tab draws for a missing snapshot.

import type { LogReadReport, LogReadWait } from './logReadReport'
import { READ_REASK_MS } from './readReask'

/** What "Try again" does (`main/logReadActions.ts`). */
export type LogReadAction =
  /** Start the engine again. */
  | 'relaunch'
  /** Open main's connection to the engine again. */
  | 'reconnect'
  /** Point the engine at the log again; it reads the log from the start. */
  | 'reattach'

/** The sentence beside "Waiting on". */
export const LOG_READ_WORDS: Readonly<Record<LogReadWait, string>> = {
  noCharacter: 'No character log is selected.',
  engineMissing: 'The data engine program is missing.',
  engineOutdated: 'The data engine is from a different version than the app.',
  engineFailing: 'The data engine keeps failing to start.',
  engineStarting: 'Starting the data engine.',
  connecting: 'Connecting to the data engine.',
  notConnected: 'The app cannot connect to its data engine.',
  attachRefused: 'The data engine refused the log file.',
  logMissing: 'The log file is missing.',
  logUnreadable: 'Windows will not let the app read the log file.',
  logHung: 'The drive holding your log is not answering.',
  readerStopped: 'The data engine stopped before the end of your log.',
  stalled: 'The data engine has stopped making progress.',
  finishing: 'Finishing the read.',
  opening: 'The data engine is taking a long time to open your log.',
  mismatch: 'The app and its data engine disagree about which log is open.',
  notAnswering: 'The data engine is not answering.',
  reading: 'Still reading your log.',
  replyTooLarge: 'The fight list is too large for the app to show.',
  panelSlow: 'Your log is read. This panel is taking too long to build.',
  ok: 'The data engine is answering; this panel has no reply yet.'
}

/**
 * What the player can try, or null when there is nothing to say. The band prints these on every
 * tab, where there is no box: a line points only at the band's own rows (`bandPosition`).
 */
export const LOG_READ_TRY: Readonly<Record<LogReadWait, string | null>> = {
  noCharacter: 'Pick your character in the title bar.',
  engineMissing: 'Check your antivirus quarantine, then reinstall.',
  engineOutdated: 'Built from source: run npm run build:engine, then restart. Otherwise reinstall.',
  engineFailing: 'Press Try again. If it keeps failing, reinstall.',
  engineStarting: 'Nothing to do. This takes a few seconds.',
  connecting: 'Nothing to do. The app keeps trying.',
  notConnected: 'Press Try again. A security program may be blocking local connections.',
  attachRefused: 'Press Try again.',
  logMissing: 'In game, type /log on. The app will pick the file up by itself.',
  logUnreadable: 'Close any program that has the log open. The app will try again by itself.',
  logHung: 'Check that the drive or folder holding the log can be reached.',
  readerStopped: 'Press Try again. If it stops at the same place, send a screenshot of this window.',
  stalled: 'Wait a minute. If Read so far does not move, press Try again.',
  finishing: 'Nothing to do. This can take a minute on a large log.',
  opening: 'Wait a minute. If it stays, press Try again.',
  mismatch: 'Press Try again.',
  notAnswering: 'Press Try again.',
  reading: 'Nothing to do. Large logs take a while.',
  replyTooLarge: 'Turn on Summarize and archive log in Preferences, then restart the app.',
  panelSlow: 'Wait a moment. If it stays, turn on Summarize and archive log in Preferences.',
  ok: null
}

/** The Try lines that offer the archive, for a log the archive cannot work on. */
export const LOG_READ_TRY_NO_ARCHIVE: Readonly<Partial<Record<LogReadWait, string>>> = {
  replyTooLarge: 'This log is too large to archive, so the app cannot shrink it.',
  panelSlow: 'Wait a moment. This log is too large to archive.'
}

/** What the Try again button does for each wait, or null when the app has no button to offer. */
export const LOG_READ_ACTION: Readonly<Record<LogReadWait, LogReadAction | null>> = {
  noCharacter: null,
  engineMissing: 'relaunch',
  // On purpose: a retry starts the same engine binary; the binary itself has to change.
  engineOutdated: null,
  engineFailing: 'relaunch',
  engineStarting: null,
  connecting: null,
  notConnected: 'reconnect',
  attachRefused: 'reattach',
  logMissing: 'reattach',
  logUnreadable: 'reattach',
  logHung: 'reattach',
  readerStopped: 'reattach',
  stalled: 'reattach',
  finishing: null,
  opening: 'reattach',
  mismatch: 'reattach',
  notAnswering: 'reconnect',
  reading: null,
  // On purpose: no button can make the reply smaller.
  replyTooLarge: null,
  // The engine is answering; a new connection would only make the panel start over.
  panelSlow: null,
  ok: null
}

// ── the short labels, for an overlay's title bar (phase R3) ─────────────────────────────────────

/** The most characters a short label may have: it shares a 380 px title bar with a mob's name. */
export const LOG_READ_SHORT_MAX = 22

/** The wait in a few words. Empty for `ok`: there is nothing to say. */
export const LOG_READ_SHORT: Readonly<Record<LogReadWait, string>> = {
  noCharacter: 'No character',
  engineMissing: 'Engine missing',
  engineOutdated: 'Wrong engine version',
  engineFailing: 'Engine not starting',
  engineStarting: 'Starting engine',
  connecting: 'Connecting',
  notConnected: 'Not connected',
  attachRefused: 'Log refused',
  logMissing: 'Log file missing',
  // Not "locked": the app knows only that Windows would not open it.
  logUnreadable: 'Log file unreadable',
  logHung: 'Drive not answering',
  readerStopped: 'Log read stopped',
  stalled: 'Log read stalled',
  finishing: 'Finishing read',
  opening: 'Opening log',
  mismatch: 'Wrong log open',
  notAnswering: 'Engine not answering',
  reading: 'Reading log',
  replyTooLarge: 'Log too large',
  panelSlow: 'Slow to load',
  ok: ''
}

/** What a meter with no reply says when no wait explains it: the status is unknown, or is `ok`. */
export const OVERLAY_LOADING = 'Loading…'

/**
 * The short label for the status, `Reading log 43%` while the log is read; empty for none.
 * The number is printed only once the status shows: main sends numbers to a window only then
 * (`main/logReadStatus.ts`), and before that the one a window holds would stand still.
 */
export function overlayLabel(report: LogReadReport | null): string {
  if (report === null) return ''
  const label = LOG_READ_SHORT[report.wait]
  if (report.wait !== 'reading' || report.pct === null || !report.show) return label
  return `${label} ${String(Math.floor(report.pct))}%`
}

/**
 * A meter overlay's title and the word beside it. With no reply to draw (`hydrating`) the title IS
 * the reason; over numbers that are held, the reason goes beside the segment's own name.
 */
export function overlayTitle(
  report: LogReadReport | null,
  hydrating: boolean,
  name: string
): { readonly title: string; readonly tail: string | undefined } {
  const label = overlayLabel(report)
  if (hydrating) return { title: label === '' ? OVERLAY_LOADING : label, tail: undefined }
  return { title: name, tail: label === '' ? undefined : label }
}

// ── the notes, and the one line a tab draws where its own empty text would go (phase R3) ────────

/** The sentences of the notes (`logReadNotes.ts` decides which are told). */
export const LOG_READ_NOTE = {
  tooLarge: "Part of your log's history is too large for the app to show.",
  tooLargeTry: 'Turn on Summarize and archive log in Preferences, then restart the app.',
  tooLargeNoArchive: 'This log is too large to archive, so the app cannot shrink it.',
  large: 'Your log is getting large. Turn on Summarize and archive log in Preferences.',
  /** A tab whose own reply was the one too large. */
  tabTooLarge: "This tab's history is too large for the app to show."
} as const

/** `The app read 238.4 MB of eqlog_Name_server.txt and recognised no lines.` */
export function nothingRecognisedText(size: string, logFile: string | null): string {
  return `The app read ${size} of ${logFile ?? 'your log'} and recognised no lines.`
}

/** What a tab draws where its empty text goes. */
export type TabLine =
  /** Its module is served and holds nothing: the tab's own words. */
  | { readonly kind: 'empty' }
  /** Its module has no snapshot: why, and what to try. */
  | { readonly kind: 'waiting'; readonly text: string; readonly tryLine: string | null }

/**
 * A tab with nothing to list says "nothing yet" only when its module was SERVED and is empty.
 * With no snapshot it says what the app is waiting on; when the status is `ok` and this module's
 * own reply was too large, it says that.
 */
export function emptyOrWaiting(snapshotIsNull: boolean, report: LogReadReport, module?: string): TabLine {
  if (!snapshotIsNull) return { kind: 'empty' }
  if (report.wait !== 'ok') return { kind: 'waiting', text: LOG_READ_WORDS[report.wait], tryLine: report.tryLine }
  const note = module === undefined ? undefined : report.notes.find((n) => n.modules?.includes(module) === true)
  if (note !== undefined) return { kind: 'waiting', text: LOG_READ_NOTE.tabTooLarge, tryLine: note.tryLine ?? null }
  return { kind: 'waiting', text: LOG_READ_WORDS.ok, tryLine: null }
}

/** The status sentence and what to try, as the one line a tab prints. */
export function tabLineText(line: Extract<TabLine, { kind: 'waiting' }>): string {
  return line.tryLine === null ? line.text : `${line.text} ${line.tryLine}`
}

/**
 * A tab's status line is held back this long unless main says to show the status: a rebuild of
 * the same log empties a tab for a moment, and that moment must not flash a sentence.
 */
export const LOG_READ_INLINE_AFTER_MS = 1_500

/** Is the line drawn yet, for a tab whose module has had no snapshot for `nullForMs`? */
export function inlineDue(report: LogReadReport, nullForMs: number): boolean {
  return report.show || nullForMs >= LOG_READ_INLINE_AFTER_MS
}

// ── the read still going: the bar on every tab, the note on the screens of log evidence ─────────
//
// Owner, 2026-12-05, after a relaunch left the Quests graph's log ticks blank while the engine read
// his 99 MB log: "there was ZERO indication something was loading still". The band waited out
// LOG_READ_SLOW_MS before it spoke, the bar waited for the engine's first measurement, and once the
// read landed nothing at all said that the screen's own numbers were still on their way (that night
// the go-live burst took up to 10 s per module, several timed out: slow-reads.log, 02:24Z).

/** The waits of a read that is under way and has not failed: the engine is reading the log. */
export const LOG_READ_UNDER_WAY: ReadonlySet<LogReadWait> = new Set<LogReadWait>([
  'engineStarting',
  'connecting',
  'opening',
  'reading',
  'finishing'
])

/**
 * The supervisor words of an engine the app itself is stopping (logReadReport.ts SUPERVISOR_WORDS):
 * the app closing, never a read to announce. `engineStarting` is what such a report decides.
 */
export const ENGINE_CLOSING_WORDS: ReadonlySet<string> = new Set(['stopping', 'stopped'])

/** Is the log still being read, with nothing failed: the bar's and the note's one question. */
export function logReadUnderWay(report: LogReadReport | null): boolean {
  if (report === null || !LOG_READ_UNDER_WAY.has(report.wait)) return false
  return !ENGINE_CLOSING_WORDS.has(report.engine.split(', ')[0] ?? '')
}

/** The bar's words while the log is read. The engine's percentage goes beside them once measured. */
export const LOG_READING_BAR = 'Reading your log…'

/** What a screen of log evidence (quest ticks, standings, counts) says while its numbers are not in. */
export const LOG_STILL_READING = 'Still reading your log. Ticks and numbers will fill in.'

/** Main's wait for one module read (serveShim.ts MODULE_TIMEOUT_MS), restated: shared cannot import
 *  main. `tests/logStillReading.test.mts` reads the two against each other. */
const MODULE_READ_MS = 10_000

/**
 * How long a screen whose log reads went out at go-live may say "still reading" before it says the
 * plainer thing. Main gives one module read 10 s, and a read that came back with nothing is asked
 * once more `READ_REASK_MS` later (shared/readReask.ts), which gets its own 10 s; so past this both
 * asks have answered or timed out, 2 s spare, and the read waits for its module's next cursor.
 */
export const LOG_FILL_DEADLINE_MS = MODULE_READ_MS + READ_REASK_MS + MODULE_READ_MS + 2_000

/** What a screen has seen of the read, timed by its own clock (lib/useTabLine.ts useStillReadingOf). */
export interface StillReadingClock {
  /** How long the read has been under way in a row, as this screen saw it. */
  readonly underWayMs: number
  /** How long the read has been landed while this screen still has no reply. */
  readonly liveGapMs: number
  /** The note was up while the log was read and the screen's reply has not come since: going live
   *  keeps it, with no blink while the reads go out. */
  readonly carried: boolean
}

/**
 * The note a screen of log evidence draws above what it shows, or null for none. `served`: the
 * screen's log replies have all come (raw snapshots non-null); a screen that cannot tell passes true
 * and is told only while the log is read. While the read is under way: the note, after the inline
 * hold (a rebuild of the same log is "not live" for an instant) unless main shows the status. Once
 * landed with no reply: the note for as long as the reads can still answer, then the plain
 * "no reply yet". A failed read draws nothing here: the band under the title bar says it.
 */
export function stillReadingLine(report: LogReadReport | null, served: boolean, clock: StillReadingClock): string | null {
  if (report === null) return null
  if (logReadUnderWay(report)) return report.show || clock.underWayMs >= LOG_READ_INLINE_AFTER_MS ? LOG_STILL_READING : null
  if (served || report.wait !== 'ok') return null
  if (clock.liveGapMs >= LOG_FILL_DEADLINE_MS) return LOG_READ_WORDS.ok
  return clock.carried || clock.liveGapMs >= LOG_READ_INLINE_AFTER_MS ? LOG_STILL_READING : null
}
