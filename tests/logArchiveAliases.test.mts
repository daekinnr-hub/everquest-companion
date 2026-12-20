// ============================================================================
// logArchiveAliases.test.mts — archiving a character with several names, one name's log at a time.
// ============================================================================
//
// Rulers of Kunark aliases (2026-12-08): the engine folds every name's log as one history, so a
// capture of it is never one log's. Each name's log is folded ALONE (refold.ts `foldLogAlone`) and
// moved by the single-name archive's own rotation. These tests hold: the plan (which logs, in which
// order), the refusals that must stay (a log written to mid-cut, a read missing a module, an empty
// log, an interrupted move), and that after the archive the stitched read shows every line exactly
// once: the archives of every name plus what is left of every name's log, across names whose logs
// interleave in time (the owner's Drywrought and Kaltinril on launch day).

import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { archiveEachLog, eachLogReply, groupLogsInOrder, nameOfLog, putBackTarget, WRITTEN_MEANWHILE, type EachLogDeps } from '../src/main/logArchive/aliasArchive'
import { captureLogAlone, sameLength, type AloneDeps } from '../src/main/logArchive/capture'
import { foldLogAlone, stageLivePrefix, type LogAloneResult } from '../src/main/logArchive/refold'
import { backupLog } from '../src/main/logArchive/backup'
import { readJournal, rotateLog, type RotateDeps } from '../src/main/logArchive/rotate'
import { listSegments, writeSegment } from '../src/main/logArchive/segmentStore'
import { readHeadBytes } from '../src/main/logArchive/history'
import { eligibleSegments, type LiveLog } from '../src/shared/logArchive/eligible'
import { HEAD_BYTES, logStampKey, SEGMENT_VERSION, segmentLogName, type Segment, type SegmentLog } from '../src/shared/logArchive/segment'
import type { SecondFold } from '../src/main/logArchive/secondEngine'

const sha = (b: Buffer | string): string => createHash('sha256').update(b).digest('hex')

const roots: string[] = []
after(() => {
  for (const r of roots) rmSync(r, { recursive: true, force: true })
})

// The owner's launch day, shortened: Drywrought played before and after Kaltinril's four minutes.
const DRY_LINES = [
  '[Sun Dec 06 01:26:19 2026] Welcome to EverQuest!',
  '[Mon Dec 07 20:00:00 2026] You have slain a gnoll!',
  '[Tue Dec 08 11:15:21 2026] You have slain a gnoll pup!',
  '[Tue Dec 08 18:18:54 2026] You have slain an orc pawn!'
]
const KAL_LINES = ['[Tue Dec 08 11:15:52 2026] Welcome to EverQuest!', '[Tue Dec 08 11:19:25 2026] You have slain a bat!']
const text = (lines: readonly string[]): string => lines.map((l) => `${l}\r\n`).join('')

function fixture(): { root: string; dry: string; kal: string; dir: string; work: string } {
  const root = mkdtempSync(join(tmpdir(), 'logalias-'))
  roots.push(root)
  const logs = join(root, 'Logs')
  const dir = join(logs, 'companion-archive')
  mkdirSync(dir, { recursive: true })
  const dry = join(logs, 'eqlog_Drywrought_oggok.txt')
  const kal = join(logs, 'eqlog_Kaltinril_oggok.txt')
  writeFileSync(dry, text(DRY_LINES))
  writeFileSync(kal, text(KAL_LINES))
  return { root, dry, kal, dir, work: join(root, 'work') }
}

const size = (path: string): number | null => (existsSync(path) ? readFileSync(path).length : null)

/** A second engine stand-in: stages the prefix exactly as `foldLogAlone` does, counts its lines as `kills.n`, and runs
 *  `use` as the engine's last act; `during` is the game writing while the fold runs. */
function countingFold(during?: (logPath: string) => void): AloneDeps['fold'] {
  return async <T,>(logPath: string, bytes: number, _character: string, use: (log: SegmentLog, fold: SecondFold) => Promise<T>): Promise<LogAloneResult<T>> => {
    const root = mkdtempSync(join(tmpdir(), 'logalias-stage-'))
    roots.push(root)
    const staged = await stageLivePrefix(logPath, bytes, root, null)
    during?.(logPath)
    const n = readFileSync(staged.logPath, 'latin1').split('\n').filter((l) => logStampKey(l) !== null).length
    const modules = { kills: { seq: 1, state: { n } }, loot: { seq: 1, state: [] } }
    const value = await use(staged.log, { modules, foldMs: 1, events: n, fights: [], respawnHistory: [] })
    return { ok: true, value, buckets: { 'resist-ledger.json': { version: 3, source: { key: CHARACTER, rows: [{ n }] } } } }
  }
}

function aloneDeps(over: Partial<AloneDeps> = {}): AloneDeps {
  return {
    on: () => true,
    size,
    fold: countingFold(),
    required: () => ['kills', 'loot'],
    producedBy: () => ({ app: '1.0.0', engine: '1.0.0', rereadEpoch: 1 }),
    ...over
  }
}

const rotateDeps = (over: Partial<RotateDeps> = {}): RotateDeps => ({
  backup: backupLog,
  writeSegment,
  readSegment: (dir, id) => listSegments(dir).segments.find((s) => s.id === id) ?? null,
  ...over
})

const CHARACTER = 'drywrought_oggok'

function eachDeps(dir: string, alone: AloneDeps, over: Partial<EachLogDeps> = {}): EachLogDeps & { kept: string[] } {
  const kept: string[] = []
  return {
    kept,
    capture: (path, use) => captureLogAlone(alone, CHARACTER, path, use),
    unchanged: (path, segment) => sameLength(alone, path, segment),
    rotate: (path, segment) => rotateLog(path, dir, segment, rotateDeps()),
    moved: (segment, buckets) => {
      kept.push(segment.id)
      assert.equal(Object.keys(buckets).length, 1, 'the fold\'s own buckets come with the move')
    },
    ...over
  }
}

/** Capture without a move: the segment itself. */
async function segmentOf(deps: AloneDeps, path: string): Promise<Segment | string> {
  const r = await captureLogAlone(deps, CHARACTER, path, async (segment) => segment)
  return r.ok ? r.value : r.reason
}

/** A live log as the history merge reads it: its head, first stamp and file name. */
function liveOf(path: string): LiveLog {
  const head = readHeadBytes(path, HEAD_BYTES) ?? Buffer.alloc(0)
  const first = head.toString('latin1').split('\n').map(logStampKey).find((k) => k !== null) ?? null
  return { headSha256: (n) => (head.length < n ? null : sha(head.subarray(0, n))), firstStamp: first, name: path.split(/[\\/]/).pop() }
}

/** Every line once: the shown archives' counts plus the lines still in the live logs. */
function shownLines(dir: string, live: string[], sealedThisAttach: string[] = []): { shown: string[]; lines: number } {
  const [first, ...rest] = live
  const r = eligibleSegments({ segments: listSegments(dir).segments, character: CHARACTER, live: liveOf(first), alsoFolded: rest.map(liveOf), sealedThisAttach: new Set(sealedThisAttach) })
  const archived = r.shown.reduce((n, s) => n + ((s.modules.kills?.state as { n: number } | undefined)?.n ?? 0), 0)
  const inLogs = live.reduce((n, p) => n + readFileSync(p, 'latin1').split('\n').filter((l) => logStampKey(l) !== null).length, 0)
  return { shown: r.shown.map((s) => segmentLogName(s)), lines: archived + inLogs }
}

const TOTAL = DRY_LINES.length + KAL_LINES.length

// ── the plan ────────────────────────────────────────────────────────────────────────────────────

test('alias archive: the other names\' logs go first, the name in play last; each is its own file', () => {
  const sizes: Record<string, number> = { 'C:/L/eqlog_Drywrought_oggok.txt': 9_712_337, 'C:/L/eqlog_Kaltinril_oggok.txt': 8593 }
  const logs = groupLogsInOrder('C:/L/eqlog_Drywrought_oggok.txt', ['C:/L/eqlog_Kaltinril_oggok.txt'], (p) => sizes[p] ?? null)
  assert.deepEqual(logs, [
    { path: 'C:/L/eqlog_Kaltinril_oggok.txt', bytes: 8593 },
    { path: 'C:/L/eqlog_Drywrought_oggok.txt', bytes: 9_712_337 }
  ])
  assert.equal(groupLogsInOrder('C:/L/a.txt', ['C:/L/gone.txt'], () => null)[0].bytes, 0, 'an unreadable log counts as empty')
  assert.equal(nameOfLog('C:\\L\\eqlog_Kaltinril_oggok.txt'), 'Kaltinril')
  assert.equal(nameOfLog('C:/L/mylog.txt'), 'mylog.txt')
})

// ── capture of one log alone ────────────────────────────────────────────────────────────────────

test('alias capture: the segment is the fold of exactly that file\'s bytes, under the character\'s key', async () => {
  const { kal } = fixture()
  const seg = await segmentOf(aloneDeps(), kal)
  assert.ok(typeof seg !== 'string', String(seg))
  const bytes = Buffer.from(text(KAL_LINES))
  assert.equal(seg.character, CHARACTER)
  assert.equal(seg.state, 'captured')
  assert.equal(seg.log.bytes, bytes.length)
  assert.equal(seg.log.sha256, sha(bytes))
  assert.equal(seg.log.firstStamp, '2026-12-08 11:15:52')
  assert.equal(seg.log.lastStamp, '2026-12-08 11:19:25')
  assert.deepEqual(seg.modules.kills.state, { n: 2 })
  assert.deepEqual(seg.fights, [])
})

test('alias capture: refused when off, empty, unreadable, when the fold fails, or when it lacks a module the engine serves', async () => {
  const { root, kal } = fixture()
  const empty = join(root, 'Logs', 'eqlog_Empty_oggok.txt')
  writeFileSync(empty, '')
  let used = 0
  const no = async (deps: AloneDeps, path = kal): Promise<string> => {
    const r = await captureLogAlone(deps, CHARACTER, path, async () => used++)
    assert.equal(r.ok, false)
    return r.ok ? '' : r.reason
  }
  assert.match(await no(aloneDeps({ on: () => false })), /off/)
  assert.match(await no(aloneDeps(), empty), /empty/)
  assert.match(await no(aloneDeps(), join(root, 'Logs', 'gone.txt')), /could not be read/)
  assert.match(await no(aloneDeps({ fold: async () => ({ ok: false, reason: 'the second engine did not announce a port' }) })), /did not announce/)
  assert.match(await no(aloneDeps({ required: () => ['kills', 'loot', 'gaps'] })), /did not give gaps/)
  assert.equal(used, 0, 'a refused capture never reaches the move')
})

test('alias capture: staging copies exactly the captured prefix, even while the game writes on', async () => {
  const { root, kal } = fixture()
  const n = Buffer.byteLength(text(KAL_LINES))
  appendFileSync(kal, '[Tue Dec 08 11:20:00 2026] a later line\r\n')
  const staged = await stageLivePrefix(kal, n, join(root, 'stage'), null)
  assert.equal(readFileSync(staged.logPath, 'latin1'), text(KAL_LINES))
  assert.match(staged.logPath, /Logs[\\/]eqlog_Kaltinril_oggok\.txt$/, 'staged under its own name, so the fold reads that name\'s self lines')
  await assert.rejects(stageLivePrefix(kal, n + 10_000, join(root, 'stage2'), null), /shorter/)
})

test('alias capture: a second engine that cannot start says why and leaves no temp folder', async () => {
  const { kal, work } = fixture()
  const r = await foldLogAlone(kal, 10, {
    bin: 'no-such-engine.exe',
    spawn: () => {
      throw new Error('spawn failed')
    },
    tablesRoot: null,
    defines: [],
    clock: { utcOffsetMin: 0 },
    workRoot: work,
    character: CHARACTER,
    buckets: { wait: async () => true, take: () => ({}) }
  }, async () => assert.fail('nothing to use: the engine never started'))
  assert.deepEqual(r, { ok: false, reason: 'spawn failed' })
  assert.equal(existsSync(work), false)
})

// ── the archive, end to end on disk ─────────────────────────────────────────────────────────────

test('alias archive: both names on one cycle; each file becomes its own archive and every line shows once', async () => {
  const { dry, kal, dir } = fixture()
  const dryBytes = readFileSync(dry)
  const kalBytes = readFileSync(kal)
  // Before: nothing archived, every line in the two logs.
  assert.equal(shownLines(dir, [dry, kal]).lines, TOTAL)
  const deps = eachDeps(dir, aloneDeps())
  const out = await archiveEachLog([kal, dry], deps)
  assert.deepEqual(out.map((o) => o.reason), [undefined, undefined])
  assert.equal(deps.kept.length, 2)
  // Each name's archive holds that file's bytes and nothing else, under that name.
  const gz = readdirSync(dir).filter((f) => f.endsWith('.log.gz')).sort()
  assert.deepEqual(gz, ['eqlog_Drywrought_oggok_2026-12-06_to_2026-12-08.log.gz', 'eqlog_Kaltinril_oggok_2026-12-08_to_2026-12-08.log.gz'])
  assert.deepEqual(gunzipSync(readFileSync(join(dir, gz[0]))), dryBytes)
  assert.deepEqual(gunzipSync(readFileSync(join(dir, gz[1]))), kalBytes)
  assert.equal(readFileSync(dry).length, 0)
  assert.equal(readFileSync(kal).length, 0)
  assert.equal(readJournal(dir), null)
  // The attach that archived still holds the lines: nothing shown from the archives yet.
  const ids = listSegments(dir).segments.map((s) => s.id)
  assert.deepEqual(shownLines(dir, [dry, kal], ids).shown, [])
  // The next attach: both archives shown (their times interleave, rule 5 is per name), every line once.
  const next = shownLines(dir, [dry, kal])
  assert.deepEqual(next.shown.sort(), ['eqlog_Drywrought_oggok.txt', 'eqlog_Kaltinril_oggok.txt'])
  assert.equal(next.lines, TOTAL)
})

test('alias archive: one name archived on its own while the other name\'s log, overlapping it in time, stays', async () => {
  const { dry, kal, dir } = fixture()
  const out = await archiveEachLog([kal], eachDeps(dir, aloneDeps()))
  assert.equal(out[0].archived?.archivePath?.endsWith('eqlog_Kaltinril_oggok_2026-12-08_to_2026-12-08.log.gz'), true)
  // Drywrought's log began on Dec 6, before Kaltinril's archive ended: not an overlap, it is another name's file.
  const next = shownLines(dir, [dry, kal])
  assert.deepEqual(next.shown, ['eqlog_Kaltinril_oggok.txt'])
  assert.equal(next.lines, TOTAL, 'no line twice, none missing')
  // The other order of the attach (Kaltinril in play) gives the same.
  assert.equal(shownLines(dir, [kal, dry]).lines, TOTAL)
  // Archived later, Drywrought's own archive joins it, still once each.
  await archiveEachLog([dry], eachDeps(dir, aloneDeps()))
  assert.equal(shownLines(dir, [dry, kal]).lines, TOTAL)
})

test('alias archive: a log the game wrote to during its read is not moved; the other name is still archived', async () => {
  const { dry, kal, dir } = fixture()
  const before = readFileSync(dry)
  // The game appends to Drywrought's log while its copy is folded.
  const fold = countingFold((path) => {
    if (path === dry) appendFileSync(dry, '[Tue Dec 08 18:19:00 2026] You have slain a rat!\r\n')
  })
  const out = await archiveEachLog([kal, dry], eachDeps(dir, aloneDeps({ fold })))
  assert.equal(out[0].archived !== undefined, true)
  assert.equal(out[1].reason, WRITTEN_MEANWHILE)
  // Drywrought's log is untouched (with its new line), no journal, only Kaltinril's archive.
  assert.deepEqual(readFileSync(dry).subarray(0, before.length), before)
  assert.equal(readJournal(dir), null)
  assert.deepEqual(readdirSync(dir).filter((f) => f.endsWith('.log.gz')).map((f) => f.split('_')[1]), ['Kaltinril'])
  assert.equal(listSegments(dir).segments.length, 1, 'no record left for the log that was not moved')
  const reply = eachLogReply(out)
  assert.equal(reply.ok, true)
  assert.match(reply.message, /Kaltinril's log was archived to .*Drywrought's log was not archived: the game wrote to it while it was being read/)
})

test('alias archive: a capture refused for one log never stops the next; nothing moved says so', async () => {
  const { dry, kal, dir } = fixture()
  const refusing = aloneDeps({ fold: async () => ({ ok: false, reason: 'the refold did not finish in 600 s' }) })
  const out = await archiveEachLog([kal, dry], eachDeps(dir, refusing))
  assert.equal(out.length, 2)
  const reply = eachLogReply(out)
  assert.equal(reply.ok, false)
  assert.match(reply.message, /^Not archived: Kaltinril's log was not archived: the refold did not finish in 600 s\. Drywrought's .* Nothing has changed\.$/)
  assert.equal(readFileSync(kal).length > 0 && readFileSync(dry).length > 0, true)
  assert.deepEqual(eachLogReply([]).ok, false)
})

test('alias archive: an archive interrupted after its move stops the others (the journal names one archive)', async () => {
  const { dry, kal, dir } = fixture()
  const moved: string[] = []
  const deps = eachDeps(dir, aloneDeps(), {
    rotate: async (path) => ({ ok: false, reason: `the archive could not be written; the old log is kept at ${path}.moving`, logTouched: true }),
    moved: (s) => {
      moved.push(s.id)
    }
  })
  const out = await archiveEachLog([kal, dry], deps)
  assert.equal(out.length, 1, 'Drywrought was not tried')
  assert.equal(moved.length, 1, 'the interrupted one still keeps its buckets: recovery finishes it')
  const reply = eachLogReply(out)
  assert.equal(reply.ok, false)
  assert.match(reply.message, /^Interrupted: Kaltinril's archive was interrupted/)
  assert.match(reply.interrupted ?? '', /old log is kept at/)
})

// ── eligibility across names ────────────────────────────────────────────────────────────────────

function sealed(name: string, over: { id: string; first: string; last: string; head?: string; bytes?: number }): Segment {
  const head = over.head ?? `head of ${over.id}`
  return {
    v: SEGMENT_VERSION,
    id: over.id,
    character: CHARACTER,
    state: 'sealed',
    log: { bytes: over.bytes ?? 100, sha256: sha('x'), headBytes: head.length, headSha256: sha(head), firstStamp: over.first, lastStamp: over.last },
    producedBy: { app: 't', engine: 't' },
    archivePath: `C:/L/companion-archive/eqlog_${name}_oggok_${over.first.slice(0, 10)}_to_${over.last.slice(0, 10)}.log.gz`,
    modules: {}
  }
}

function log(name: string, body: string): LiveLog {
  const b = Buffer.from(body, 'latin1')
  const first = body.split('\n').map(logStampKey).find((k) => k !== null) ?? null
  return { headSha256: (n) => (b.length < n ? null : sha(b.subarray(0, n))), firstStamp: first, name: `eqlog_${name}_oggok.txt` }
}

const KAL_SEG = sealed('Kaltinril', { id: 'k1', first: '2026-12-08 11:15:52', last: '2026-12-08 11:19:25' })
const DRY_LIVE = log('Drywrought', '[Sun Dec 06 01:26:19 2026] Welcome\n')

test('eligible across names: rule 3 compares an archive only with its own name\'s log', () => {
  const r = eligibleSegments({ segments: [KAL_SEG], character: CHARACTER, live: DRY_LIVE, alsoFolded: [log('Kaltinril', '')], sealedThisAttach: new Set() })
  assert.deepEqual(r.shown.map((s) => s.id), ['k1'])
  // Its own name's log starting before the archive ended still holds it back.
  const own = eligibleSegments({ segments: [KAL_SEG], character: CHARACTER, live: DRY_LIVE, alsoFolded: [log('Kaltinril', '[Tue Dec 08 11:16:00 2026] x\n')], sealedThisAttach: new Set() })
  assert.deepEqual(own.held, [{ id: 'k1', reason: 'overlaps-live-log' }])
})

test('eligible across names: rule 2 holds an archive back against every name\'s log; rule 4 too', () => {
  const head = 'head of k1 and the lines after it'
  const r = eligibleSegments({ segments: [KAL_SEG], character: CHARACTER, live: log('Drywrought', head), sealedThisAttach: new Set() })
  assert.deepEqual(r.held, [{ id: 'k1', reason: 'live-log-contains-it' }])
  const held = eligibleSegments({ segments: [KAL_SEG], character: CHARACTER, live: DRY_LIVE, alsoFolded: [log('Kaltinril', '')], sealedThisAttach: new Set(['k1']) })
  assert.deepEqual(held.held, [{ id: 'k1', reason: 'sealed-this-attach' }])
})

test('eligible across names: rule 5 holds back an overlap in time only between archives of one name\'s log', () => {
  const d1 = sealed('Drywrought', { id: 'd1', first: '2026-12-06 01:26:19', last: '2026-12-08 18:18:54' })
  const d2 = sealed('Drywrought', { id: 'd2', first: '2026-12-08 12:00:00', last: '2026-12-09 01:00:00' })
  const none = log('Kaltinril', '')
  const r = eligibleSegments({ segments: [d1, KAL_SEG, d2], character: CHARACTER, live: log('Drywrought', ''), alsoFolded: [none], sealedThisAttach: new Set() })
  assert.deepEqual(r.shown.map((s) => s.id), ['d1', 'k1'])
  assert.deepEqual(r.held, [{ id: 'd2', reason: 'overlaps-another-archive' }])
})

test('eligible: a log that names no file is every archive\'s own (one name, the rule as before)', () => {
  const nameless: LiveLog = { ...DRY_LIVE, name: undefined }
  const r = eligibleSegments({ segments: [KAL_SEG], character: CHARACTER, live: nameless, sealedThisAttach: new Set() })
  assert.deepEqual(r.held, [{ id: 'k1', reason: 'overlaps-live-log' }])
})

// ── put back ────────────────────────────────────────────────────────────────────────────────────

test('alias put back: the newest archive of its own name, in front of that name\'s log only', () => {
  const d1 = sealed('Drywrought', { id: 'd1', first: '2026-11-20 01:00:00', last: '2026-12-08 18:18:54' })
  const logs = ['C:/L/eqlog_Drywrought_oggok.txt', 'C:/L/eqlog_Kaltinril_oggok.txt']
  // Kaltinril's archive is older than Drywrought's newest, but it is the newest of its own name.
  assert.deepEqual(putBackTarget([d1, KAL_SEG], 'k1', logs), { segment: KAL_SEG, path: 'C:/L/eqlog_Kaltinril_oggok.txt' })
  assert.deepEqual(putBackTarget([d1, KAL_SEG], 'd1', logs), { segment: d1, path: 'C:/L/eqlog_Drywrought_oggok.txt' })
  const older = sealed('Drywrought', { id: 'd0', first: '2026-10-01 00:00:00', last: '2026-11-19 00:00:00' })
  assert.match((putBackTarget([older, d1], 'd0', logs) as { reason: string }).reason, /newest archived log of Drywrought/)
  assert.match((putBackTarget([KAL_SEG], 'k1', ['C:/L/eqlog_Drywrought_oggok.txt']) as { reason: string }).reason, /Kaltinril has no log/)
})
