// ============================================================================
// factionLogEngine.test.mts — main's faction evidence from the engine's `factionLog` module equals the
// old full read of the log file, on a log that grows, gets a dump mid-tail, and is archived (fork #20).
// ============================================================================
//
// The engine is modelled line for line (tests/factionLogFixture.mts); the oracle is the file reader
// as it was, uncapped. A log three days long makes the module serve every shape it has: the tail's
// raw lines (25 h), the folds at older receipt seconds, and the whole-log fold.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readFactionEvidence, resetFactionEvidenceMemo, type FactionLogSource } from '../src/main/factionsEvidence'
import { FACTION_LEDGER_DIR, LedgerBuilder, ledgerFileName, type FactionLedger } from '../src/shared/factionLedger'
import { foldFactionEvidence, joinEvidence, parseFactionLogLine, type FactionLogEvent } from '../src/shared/factionLog'
import { liveEvidence, parseFactionLogState } from '../src/shared/factionLogEngine'
import { factionNameKey } from '../src/shared/outputs/factions'
import { FactionLogModel, fullRead, relativeFactionLogState } from './factionLogFixture.mts'

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const pad = (n: number): string => String(n).padStart(2, '0')
/** `[Sun Aug 02 10:00:00 2026]` for a local instant (parseEqTimestamp's own base). */
const stamp = (ms: number): string => {
  const d = new Date(ms)
  return `[${DAYS[d.getDay()]} ${MONTHS[d.getMonth()]} ${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())} ${d.getFullYear()}]`
}
const T0 = new Date(2026, 7, 2, 10, 0, 0).getTime()
const H = 3600_000
const at = (ms: number, text: string): string => `${stamp(ms)} ${text}`
const adj = (who: string, n: number): string => `Your faction standing with ${who} has been adjusted by ${n}.`
const best = (who: string): string => `Your faction standing with ${who} could not possibly get any better.`
const DUMP_DONE = 'Outputfile Complete: Primitive_freeport-WAR-Factions.txt'
const LOG = 'eqlog_Primitive_freeport.txt'

/** Three days of play from T0: a faction line every 7 minutes (a cap run on Ring of Scale), filler,
 *  and a dump receipt at each given hour, with a faction line in its own second on either side. */
function playLog(hours: number, dumpsAt: readonly number[] = []): string[] {
  const out: string[] = []
  const factions = ['Heretics', 'Kerra Isle', 'Ring of Scale', 'Da Bashers', 'DaBashers']
  for (let ms = T0, i = 0; ms < T0 + hours * H; ms += 7 * 60_000, i++) {
    out.push(at(ms, 'You slash a gnoll for 13 points of damage.'))
    const who = factions[i % factions.length]
    out.push(at(ms + 1000, who === 'Ring of Scale' ? best(who) : adj(who, (i % 7) - 3)))
    for (const d of dumpsAt) {
      const dumpMs = T0 + d * H
      if (dumpMs >= ms && dumpMs < ms + 7 * 60_000) {
        const sec = Math.floor(dumpMs / 1000) * 1000
        out.push(at(sec, adj('Heretics', 11)), at(sec, DUMP_DONE), at(sec, adj('Heretics', 13)))
      }
    }
  }
  return out
}

/** Dump instants worth asking about: before the log, each receipt second (+700 ms), across the log. */
function dumpInstants(lines: readonly string[], dumpsAt: readonly number[]): number[] {
  const out = [T0 - 5 * H, T0 + 2500]
  for (const d of dumpsAt) out.push(Math.floor((T0 + d * H) / 1000) * 1000 + 700)
  const last = lines.length === 0 ? T0 : parseStamp(lines[lines.length - 1])
  for (let ms = last; ms > T0; ms -= 5 * H + 123_456) out.push(ms)
  return out
}

function parseStamp(line: string): number {
  const m = /^\[\w+ (\w+) (\d+) (\d+):(\d+):(\d+) (\d+)\]/.exec(line)
  if (m === null) return 0
  return new Date(Number(m[6]), MONTHS.indexOf(m[1]), Number(m[2]), Number(m[3]), Number(m[4]), Number(m[5])).getTime()
}

function engineOf(model: FactionLogModel): FactionLogSource {
  let n = 0
  return { state: () => Promise.resolve(model.state()), mark: () => ++n }
}

function folder(ledgers: readonly FactionLedger[]): string {
  const logs = join(mkdtempSync(join(tmpdir(), 'factionlogengine-')), 'Logs')
  mkdirSync(join(logs, FACTION_LEDGER_DIR), { recursive: true })
  for (const l of ledgers) writeFileSync(join(logs, FACTION_LEDGER_DIR, ledgerFileName(l.segment)), JSON.stringify(l))
  return join(logs, LOG)
}

/** Every dump instant and recent window: the engine's answer is the full read's, or (only where the
 *  header's case 4 applies) an undercount that says it is not complete. */
async function assertSame(model: FactionLogModel, fileLines: readonly string[], ledgers: FactionLedger[], instants: number[]): Promise<Set<number>> {
  const logPath = folder(ledgers)
  const lastTs = parseStamp(fileLines[fileLines.length - 1] ?? '')
  const inexact = new Set<number>()
  for (const since of instants) {
    for (const recentFrom of [undefined, lastTs - 30 * 60_000, lastTs - 24 * H]) {
      resetFactionEvidenceMemo()
      const got = await readFactionEvidence(logPath, since, recentFrom, engineOf(model))
      const want = fullRead(fileLines, ledgers, since, recentFrom)
      if (got?.complete === false && want?.complete === true) {
        inexact.add(since)
        assert.deepEqual(got.recent, want.recent, `recent at ${since}`)
        continue
      }
      assert.deepEqual(got, want, `dump at ${new Date(since).toISOString()}, recent from ${recentFrom}`)
    }
  }
  return inexact
}

test('a log that grows in steps: each step answers as the full read of the file so far', async () => {
  const dumps = [3, 20, 30, 50, 66]
  const all = playLog(72, dumps)
  const model = new FactionLogModel()
  let fed = 0
  for (const upTo of [40, 300, 700, 1000, 1400, all.length]) {
    model.addAll(all.slice(fed, upTo))
    fed = upTo
    const sofar = all.slice(0, upTo)
    const inexact = await assertSame(model, sofar, [], dumpInstants(sofar, dumps))
    // Only an instant with no receipt in its second, older than the tail, falls back: never a
    // receipt's second, never one before the log.
    const tailFrom = model.state().tail.baseTs
    for (const since of inexact) {
      assert.ok(since > T0 && since < tailFrom, `fell back at ${new Date(since).toISOString()}`)
      assert.ok(!dumps.some((d) => Math.floor((T0 + d * H) / 1000) * 1000 === Math.floor(since / 1000) * 1000))
    }
  }
  // The full log has served every shape.
  const s = model.state()
  assert.ok(s.tail.from > 0, 'the tail is cut')
  assert.ok(s.sinceDump.length >= 3, 'older receipts are folded')
})

test('a dump arriving mid-tail resets the window from its receipt, as the full read does', async () => {
  const before = playLog(30)
  const model = new FactionLogModel().addAll(before)
  const last = parseStamp(before[before.length - 1])
  const dumpSec = Math.floor((last + 60_000) / 1000) * 1000
  const after = [
    at(dumpSec, adj('Heretics', 5)),
    at(dumpSec, DUMP_DONE),
    at(dumpSec, adj('Heretics', 7)),
    at(dumpSec + 1000, best('Kerra Isle')),
    at(dumpSec + 2000, adj('Kerra Isle', -4))
  ]
  model.addAll(after)
  const lines = [...before, ...after]
  const since = dumpSec + 640
  resetFactionEvidenceMemo()
  const got = await readFactionEvidence(folder([]), since, undefined, engineOf(model))
  assert.deepEqual(got, fullRead(lines, [], since))
  assert.deepEqual(got?.rows, [
    { name: 'Heretics', cap: null, sum: 7, hits: 1 },
    { name: 'Kerra Isle', cap: 'high', sum: -4, hits: 2 }
  ])
  await assertSame(model, lines, [], [since, since - 2 * H, T0 - H])
})

test('an archive truncates the log: the engine folds on, the old read joined the ledger, same answer', async () => {
  // The archived log has no repeated cap run: a ledger keeps a run as one entry, so its `hits` would
  // count one where the engine, which still holds the lines, counts each.
  const old = playLog(30).filter((l) => !l.includes('could not possibly'))
  const b = new LedgerBuilder()
  for (const l of old) b.add(l)
  const ledger = b.build(LOG, 'seg-1')
  const lastOld = parseStamp(old[old.length - 1])
  const fresh = playLog(10).map((l) => {
    // the same play, eight hours after the archive
    const ms = parseStamp(l) - T0 + lastOld + 8 * H
    return `${stamp(ms)}${l.slice(l.indexOf(']') + 1)}`
  })
  const model = new FactionLogModel().addAll(old).addAll(fresh)
  const noReceiptOld = T0 + 5 * H + 300
  const instants = [T0 - H, noReceiptOld, lastOld - 2 * H, lastOld + 9 * H, parseStamp(fresh[fresh.length - 1]) - H]
  const inexact = await assertSame(model, fresh, [ledger], instants)
  // Only the dump with no receipt, older than the tail, falls back (said as not complete); after a
  // restart the engine reads the fresh log alone and the ledger answers it exactly again.
  assert.deepEqual([...inexact], [noReceiptOld])
  const restarted = await assertSame(new FactionLogModel().addAll(fresh), fresh, [ledger], instants)
  assert.equal(restarted.size, 0)
})

test('the engine model holds its rows exactly as the fold over the lines each window counts', () => {
  const lines = playLog(72, [3, 20, 30, 50, 66])
  const s = new FactionLogModel().addAll(lines).state()
  const events = lines.map((l) => parseFactionLogLine(l)).filter((e): e is FactionLogEvent => e !== null)
  assert.deepEqual(s.all, foldFactionEvidence(events))
  assert.equal(s.count, events.length)
})

test('joinEvidence: the fold of two stretches from their folds alone', () => {
  const lines = playLog(30).map((l) => parseFactionLogLine(l)).filter((e): e is FactionLogEvent => e !== null)
  for (const cut of [0, 1, 7, 40, 120, lines.length]) {
    assert.deepEqual(joinEvidence(foldFactionEvidence(lines.slice(0, cut)), foldFactionEvidence(lines.slice(cut))), foldFactionEvidence(lines))
  }
})

test('a dump file stamped in the second before its receipt counts that whole second, as the full read does', async () => {
  const lines = playLog(72, [3, 20, 30])
  const model = new FactionLogModel().addAll(lines)
  const receiptSec = Math.floor((T0 + 3 * H) / 1000) * 1000
  const since = receiptSec - 1000 + 990
  const live = liveEvidence(model.state(), since, Infinity)
  assert.equal(live.liveComplete, true)
  const inexact = await assertSame(model, lines, [], [since])
  assert.equal(inexact.size, 0)
  // and it differs from the receipt second's own fold by the line before the receipt (Heretics 11)
  const own = model.state().sinceDump.find((d) => d.at === receiptSec)
  assert.deepEqual(own?.pre, [[0, 11]])
})

// ---- a dump right at the tail's edge (review 2026-12-05) ------------------------------------------
// The tail starts 25 h before the newest faction line. A dump taken as the last thing of a session
// has no faction line between its receipt and the tail once play resumes a day or more later: the
// receipt is older than the tail by its stamp, and the engine folds it like any older one.

test('a dump at the end of a session, play resumed two days later: complete, as the full read', async () => {
  const lines = [
    at(T0, adj('Heretics', 1)),
    at(T0 + H, adj('Heretics', 2)),
    at(T0 + 2 * H, DUMP_DONE),
    at(T0 + 50 * H, adj('Heretics', 5)),
    at(T0 + 51 * H, adj('Kerra Isle', 3))
  ]
  const model = new FactionLogModel().addAll(lines)
  const s = model.state()
  assert.ok(s.tail.from > 0 && T0 + 2 * H < s.tail.baseTs, 'the dump is older than the tail')
  const since = T0 + 2 * H + 400
  const live = liveEvidence(s, since, Infinity)
  assert.equal(live.liveComplete, true)
  assert.deepEqual(live.rows, [
    { name: 'Heretics', cap: null, sum: 5, hits: 1 },
    { name: 'Kerra Isle', cap: null, sum: 3, hits: 1 }
  ])
  assert.equal((await assertSame(model, lines, [], [since])).size, 0)
})

test('the same dump with its file stamped the second before the receipt counts that whole second', async () => {
  const lines = [
    at(T0, adj('Heretics', 1)),
    at(T0 + 2 * H, adj('Heretics', 2)),
    at(T0 + 2 * H, DUMP_DONE),
    at(T0 + 50 * H, adj('Heretics', 5))
  ]
  const model = new FactionLogModel().addAll(lines)
  const since = T0 + 2 * H - 100
  const live = liveEvidence(model.state(), since, Infinity)
  assert.equal(live.liveComplete, true)
  assert.deepEqual(live.rows, [{ name: 'Heretics', cap: null, sum: 7, hits: 2 }])
  assert.equal((await assertSame(model, lines, [], [since])).size, 0)
})

test('a dump in the second before the tail starts, with no receipt of its own: every later line is in the tail', async () => {
  // The newest line is exactly 25 h after the receipt's second, so that second is the tail's first.
  const edge = T0 + 2 * H
  const lines = [
    at(T0, adj('Heretics', 1)),
    at(edge, adj('Heretics', 2)),
    at(edge, DUMP_DONE),
    at(edge, adj('Heretics', 4)),
    at(edge + 25 * H, adj('Heretics', 5))
  ]
  const model = new FactionLogModel().addAll(lines)
  const s = model.state()
  assert.equal(s.tail.baseTs, edge)
  assert.equal(s.tail.from, 1)
  const since = edge - 100
  const live = liveEvidence(s, since, Infinity)
  assert.equal(live.liveComplete, true)
  assert.deepEqual(live.rows, [{ name: 'Heretics', cap: null, sum: 11, hits: 3 }])
  assert.equal((await assertSame(model, lines, [], [since, edge + 300])).size, 0)
})

test('a dump with no receipt older than the tail is an undercount, said as not complete', () => {
  const lines = playLog(72, [3, 20])
  const s = new FactionLogModel().addAll(lines).state()
  const live = liveEvidence(s, T0 + 10 * H + 123, Infinity)
  assert.equal(live.liveComplete, false)
  assert.equal(live.liveWhole, false)
  // the fold of the next receipt (20 h) stands in: every row it has is in the true answer's set
  const want = new Map(fullRead(lines, [], T0 + 10 * H + 123)?.rows.map((r) => [factionNameKey(r.name), r]))
  for (const r of live.rows) assert.ok(want.has(factionNameKey(r.name)))
})

test('the state is read only when it has the shape the engine serves', () => {
  const s = new FactionLogModel().addAll(playLog(2)).state()
  assert.deepEqual(parseFactionLogState(JSON.parse(JSON.stringify(s))), s)
  assert.equal(parseFactionLogState(null), null)
  assert.equal(parseFactionLogState({ ...s, tail: { ...s.tail, rows: [[0, 99, 1]] } }), null, 'a name index past the table')
  assert.equal(parseFactionLogState({ ...s, all: [{ name: 'x', cap: 'up', sum: 0, hits: 1 }] }), null)
})

// ---- the kept state ------------------------------------------------------------------------------

test('an unmoved cursor is answered from the kept state; a moved one, or another log, asks again', async () => {
  resetFactionEvidenceMemo()
  const model = new FactionLogModel().addAll([at(T0, adj('Heretics', -2))])
  let asks = 0
  let mark = 0
  const source: FactionLogSource = {
    state: () => {
      asks++
      return Promise.resolve(model.state())
    },
    mark: () => mark
  }
  const logPath = folder([])
  assert.equal((await readFactionEvidence(logPath, T0 - H, undefined, source))?.rows[0]?.sum, -2)
  model.add(at(T0 + 60_000, adj('Heretics', -3)))
  assert.equal((await readFactionEvidence(logPath, T0 - H, undefined, source))?.rows[0]?.sum, -2, 'kept: nothing moved')
  assert.equal(asks, 1)
  mark++
  assert.equal((await readFactionEvidence(logPath, T0 - H, undefined, source))?.rows[0]?.sum, -5)
  assert.equal(asks, 2)
  await readFactionEvidence(folder([]), T0 - H, undefined, source)
  assert.equal(asks, 3, 'another log is another ask')
})

test('an engine that cannot answer just now leaves the last state of that log', async () => {
  resetFactionEvidenceMemo()
  const model = new FactionLogModel().addAll([at(T0, adj('Heretics', 4))])
  let up = true
  let mark = 0
  const source: FactionLogSource = { state: () => Promise.resolve(up ? model.state() : null), mark: () => ++mark }
  const logPath = folder([])
  assert.equal((await readFactionEvidence(logPath, T0 - H, undefined, source))?.rows[0]?.sum, 4)
  up = false
  assert.equal((await readFactionEvidence(logPath, T0 - H, undefined, source))?.rows[0]?.sum, 4)
  assert.equal(await readFactionEvidence(folder([]), T0 - H, undefined, source), null, 'never answered for that log')
})

// ---- the engine's key is the tab's key ---------------------------------------------------------

test('the engine folds under the same faction aliases as factionNameKey (the four spellings and the 2026-12-15 rename)', () => {
  const rust = readFileSync(new URL('../engine/crates/fold/src/modules/faction_log.rs', import.meta.url), 'utf8')
  const table = /const FACTION_ALIASES: \[\(&str, &str\); (\d+)\] = \[([\s\S]*?)\];/.exec(rust)
  assert.ok(table, 'the Rust alias table')
  const pairs = [...table[2].matchAll(/\("([^"]+)", "([^"]+)"\)/g)].map((m) => [m[1], m[2]])
  assert.equal(pairs.length, Number(table[1]))
  for (const [from, to] of pairs) assert.equal(factionNameKey(from), to, from)
  const ts = readFileSync(new URL('../src/shared/outputs/factions.ts', import.meta.url), 'utf8')
  const tsTable = /ACHIEVEMENT_FACTION_ALIASES[^=]*= new Map\(\[([\s\S]*?)\]\)/.exec(ts)
  assert.ok(tsTable, 'the TS alias table')
  const tsPairs = [...tsTable[1].matchAll(/\['([^']+)', '([^']+)'\]/g)].map((m) => [m[1], m[2].toLowerCase()])
  assert.deepEqual(pairs, tsPairs)
})

// ---- the model is the engine ---------------------------------------------------------------------

test('the TS model gives the golden the engine is held to (engine/crates/fold/tests/faction_log_fixture.rs)', () => {
  const lines = readFileSync(new URL('./fixtures/faction-log.log', import.meta.url), 'utf8').split(/\r?\n/)
  const golden: unknown = JSON.parse(readFileSync(new URL('./fixtures/faction-log.state.json', import.meta.url), 'utf8'))
  assert.deepEqual(relativeFactionLogState(new FactionLogModel().addAll(lines).state()), golden)
})
