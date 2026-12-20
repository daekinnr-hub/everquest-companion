// devRouteSplit.test.mts — the developer route's incremental reading (scripts/community/devRouteSplit.mts):
// a run that reuses the kept pieces and cursor makes exactly the pieces a full run makes, whatever
// was added since (the live log grown, cut mid-line, or cut into a new archive), and anything it
// cannot vouch for (a rewritten archive, another version, a formula that folds differently) is read
// again. The engine is replaced by a fold that keeps each piece's text, so equal folds are equal pieces.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createReadStream, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { createInterface } from 'node:readline'
import { gunzipSync, gzipSync } from 'node:zlib'
import { lineBatches, splitAndFold, type SplitResult } from '../scripts/community/devRouteSplit.mjs'
import type { FoldedPiece } from '../scripts/community/devRouteLib.mjs'

const WEEKDAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const two = (n: number): string => String(n).padStart(2, '0')
const stamp = (ms: number): string => {
  const d = new Date(ms)
  return `[${WEEKDAY[d.getDay()] ?? ''} ${MONTH[d.getMonth()] ?? ''} ${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())} ${String(d.getFullYear())}]`
}

/** A seeded generator, so a failing case can be rerun. */
function rng(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

/** `n` log lines from `from`: experience, logins, chatter, unstamped lines, now and then a line
 *  stamped days back (skipped once a later file is read); CRLF or LF endings. */
function logText(r: () => number, from: number, n: number): { text: string; to: number } {
  let ts = from
  let text = ''
  for (let i = 0; i < n; i++) {
    ts += Math.floor(r() * 3) * 1000
    const k = r()
    const body = k < 0.4 ? 'You gain experience!!' : k < 0.45 ? 'Welcome to EverQuest!' : k < 0.5 ? '' : `Someone says, 'line ${String(i)}'`
    const at = r() < 0.03 ? ts - 5 * 86_400_000 : ts
    text += (body === '' ? '   an unstamped line' : `${stamp(at)} ${body}`) + (r() < 0.8 ? '\r\n' : '\n')
  }
  return { text, to: ts }
}

let folds = 0
/** The engine's stand-in: a piece's fold is its name (the engine reads the character from it) and its text. */
const fold = async (path: string): Promise<FoldedPiece> => {
  folds++
  return { progression: { name: basename(path), text: readFileSync(path, 'utf8') }, leveling: null, loot: [] }
}

const dir = mkdtempSync(join(tmpdir(), 'dev-route-split-'))
test.after(() => rmSync(dir, { recursive: true, force: true }))
let runs = 0

async function run(logs: string[], cache: string | null, extra: { version?: string; full?: boolean; fold?: (p: string) => Promise<FoldedPiece> } = {}): Promise<SplitResult & { folds: number }> {
  folds = 0
  const r = await splitAndFold({ logs, scratch: join(dir, `scratch${String(runs++)}`), cache, version: extra.version ?? 'v1', who: 'Dev_test', fold: extra.fold ?? fold, full: extra.full, pieceXp: 4, jobs: 2 })
  return { ...r, folds }
}

/** Two archives (the second repeats the first's last lines: two archives can overlap) and a live log. */
function history(seed: number): { a1: string; a2: string; live: string; liveText: string } {
  const r = rng(seed)
  const start = new Date(2026, 9, 1, 20, 0, 0).getTime()
  const one = logText(r, start, 120)
  const lines = one.text.split(/(?<=\n)/)
  const two = logText(r, one.to + 3_600_000, 150)
  const live = logText(r, two.to + 3_600_000, 200)
  const a1 = join(dir, `eqlog_Dev_test_${String(seed)}_a.log.gz`)
  const a2 = join(dir, `eqlog_Dev_test_${String(seed)}_b.log.gz`)
  writeFileSync(a1, gzipSync(one.text))
  writeFileSync(a2, gzipSync(lines.slice(-5).join('') + two.text))
  return { a1, a2, live: join(dir, `live${String(seed)}`, 'eqlog_Dev_test.txt'), liveText: live.text }
}

function writeLive(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, text)
}

test('lineBatches splits as readline does, with each line at its byte offset', async () => {
  const bytes = Buffer.concat([
    Buffer.from('[a] one\r\ntwo\nthree\rfour\r\r\nfive é and ü\n'),
    Buffer.from([0x5b, 0x62, 0x5d, 0x20, 0xc3, 0x0a, 0xe2, 0x82, 0x0d]),
    Buffer.from('\nlast, unterminated')
  ])
  const path = join(dir, 'lines.txt')
  writeFileSync(path, bytes)
  const want: string[] = []
  for await (const l of createInterface({ input: createReadStream(path), crlfDelay: Infinity })) want.push(l)
  for (const chunk of [1, 2, 3, 7, 1 << 20]) {
    const got = []
    for await (const b of lineBatches(path, 0, Infinity, chunk)) got.push(...b)
    assert.deepEqual(
      got.map((g) => g.text),
      want,
      `chunk ${String(chunk)}`
    )
    for (const g of got.filter((x) => !x.text.includes('�'))) assert.equal(bytes.subarray(g.start, g.start + Buffer.byteLength(g.text)).toString('utf8'), g.text)
    assert.deepEqual(
      got.map((g) => g.terminated),
      want.map((_w, i) => i < want.length - 1)
    )
  }
})

test('the live log grown since the last run: the incremental run equals a full run and reads only the new part', async () => {
  let resumed = 0
  for (const seed of [1, 2, 3, 4, 5]) {
    const h = history(seed)
    const cache = join(dir, `cache-grow-${String(seed)}`)
    // cut anywhere, mid-line too: the last line of a shorter copy may be half written; a run between
    // two others keeps the cursor it was handed true for the next
    const r = rng(seed * 7)
    const cuts = [r(), r()].sort((x, y) => x - y).map((f) => Math.floor(f * h.liveText.length))
    for (const cut of cuts) {
      writeLive(h.live, h.liveText.slice(0, cut))
      const mid = await run([h.a1, h.a2, h.live], cache)
      assert.deepEqual(mid.pieces, (await run([h.a1, h.a2, h.live], null)).pieces, `seed ${String(seed)} at ${String(cut)}`)
    }
    writeLive(h.live, h.liveText)
    const inc = await run([h.a1, h.a2, h.live], cache)
    const full = await run([h.a1, h.a2, h.live], null)
    assert.deepEqual(inc.pieces, full.pieces, `seed ${String(seed)}`)
    assert.equal(inc.stats.reused, 2, 'both archives kept, not read')
    assert.ok(inc.folds < full.folds, `seed ${String(seed)}: folded ${String(inc.folds)} of ${String(full.folds)}`)
    assert.equal(inc.stats.probe, 'ok')
    if (inc.stats.resumed !== null) resumed++
  }
  assert.ok(resumed >= 3, `the live log resumed mid-file in ${String(resumed)} of 5`)
})

test('the live log cut into a new archive: the incremental run equals a full run over the new files', async () => {
  for (const seed of [11, 12, 13]) {
    const h = history(seed)
    const cache = join(dir, `cache-cut-${String(seed)}`)
    const lines = h.liveText.split(/(?<=\n)/)
    const at = lines.slice(0, Math.floor(lines.length * 0.6)).join('').length
    writeLive(h.live, h.liveText.slice(0, at))
    await run([h.a1, h.a2, h.live], cache)
    const a3 = join(dir, `eqlog_Dev_test_${String(seed)}_c.log.gz`)
    writeFileSync(a3, gzipSync(h.liveText.slice(0, at)))
    writeLive(h.live, h.liveText.slice(at))
    const inc = await run([h.a1, h.a2, a3, h.live], cache)
    const full = await run([h.a1, h.a2, a3, h.live], null)
    assert.deepEqual(inc.pieces, full.pieces, `seed ${String(seed)}`)
    assert.equal(inc.stats.reused, 2)
    // the new archive's pieces are the old live log's: their folds are kept
    assert.ok(inc.folds < full.folds - 1, `seed ${String(seed)}: folded ${String(inc.folds)} of ${String(full.folds)}`)
  }
})

test('what the cache cannot vouch for is read again: a rewritten archive, another version, --full', async () => {
  const h = history(21)
  const cache = join(dir, 'cache-trust')
  writeLive(h.live, h.liveText)
  const first = await run([h.a1, h.a2, h.live], cache)
  // the second archive rewritten in place
  const b = readFileSync(h.a2)
  writeFileSync(h.a2, gzipSync(gunzipSync(b).toString('utf8').replace('Someone says', 'Someone said')))
  const rewritten = await run([h.a1, h.a2, h.live], cache)
  assert.equal(rewritten.stats.reused, 1, 'only the first archive kept')
  assert.deepEqual(rewritten.pieces, (await run([h.a1, h.a2, h.live], null)).pieces)
  writeFileSync(h.a2, b)
  const again = await run([h.a1, h.a2, h.live], cache)
  assert.deepEqual(again.pieces, first.pieces)
  const other = await run([h.a1, h.a2, h.live], cache, { version: 'v2' })
  assert.equal(other.stats.reused, 0)
  assert.equal(other.folds, other.stats.pieces, 'another version folds every piece')
  const forced = await run([h.a1, h.a2, h.live], cache, { version: 'v2', full: true })
  assert.equal(forced.folds, forced.stats.pieces)
  assert.deepEqual(forced.pieces, other.pieces)
})

test('a live log rewritten in place (the same size, or rewritten and grown) is read again from its start', async () => {
  const h = history(41)
  const cache = join(dir, 'cache-rewrite')
  const half = h.liveText.slice(0, Math.floor(h.liveText.length * 0.7))
  // the same length: only the bytes differ (a language strip rewrote the owner's log once)
  const edited = (t: string): string => t.replace('Someone says', 'Someone said')
  writeLive(h.live, half)
  await run([h.a1, h.a2, h.live], cache)
  writeLive(h.live, edited(half))
  const same = await run([h.a1, h.a2, h.live], cache)
  assert.equal(same.stats.resumed, null)
  assert.deepEqual(same.pieces, (await run([h.a1, h.a2, h.live], null)).pieces)
  writeLive(h.live, half)
  await run([h.a1, h.a2, h.live], cache)
  writeLive(h.live, edited(h.liveText))
  const grown = await run([h.a1, h.a2, h.live], cache)
  assert.equal(grown.stats.resumed, null)
  assert.deepEqual(grown.pieces, (await run([h.a1, h.a2, h.live], null)).pieces)
})

test('a formula that folds differently under the same version: the probe drops the cache and the run is a full one', async () => {
  const h = history(31)
  const cache = join(dir, 'cache-probe')
  writeLive(h.live, h.liveText.slice(0, Math.floor(h.liveText.length / 2)))
  await run([h.a1, h.a2, h.live], cache)
  writeLive(h.live, h.liveText)
  const changed = async (path: string): Promise<FoldedPiece> => ({ ...(await fold(path)), loot: ['a new rule'] })
  const inc = await run([h.a1, h.a2, h.live], cache, { fold: changed })
  assert.match(inc.stats.probe, /folds differently/)
  assert.ok(inc.pieces.every((p) => (p.loot as string[])[0] === 'a new rule'), 'every piece folded by the new rule')
  assert.deepEqual(inc.pieces, (await run([h.a1, h.a2, h.live], null, { fold: changed })).pieces)
})
