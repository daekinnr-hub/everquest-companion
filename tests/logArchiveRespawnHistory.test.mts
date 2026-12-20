// ============================================================================
// logArchiveRespawnHistory.test.mts — the learned respawn gaps of mobs nobody watched (log archive,
// step 4.14): the batched read, the capture that keeps it, and the merge that shows it once the
// player watches the mob.
// ============================================================================
//
// The read against the real engine binary was probed by hand on `wl40-farm-run.log` (2026-10-08):
// 41 mobs asked for, none watched, 9 with learned gaps back. Here a fake engine stands in: it
// answers `respawn.history` with a row for each asked key it remembers (app review 2026-12-13,
// architecture-4: a read, where the old reader swapped the live watch list for batches of keys).
// The engine side is pinned in `respawn_tests.rs` and `live_surfaces.rs`.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { historyKeys, historyRowsOf, readRespawnHistory, type RespawnHistoryDeps } from '../src/main/logArchive/respawnHistory'
import { captureSegment, type CaptureDeps } from '../src/main/logArchive/capture'
import { mergeModule } from '../src/shared/logArchive/mergeRules'
import { withHistoryRows } from '../src/shared/logArchive/mergeRespawn'
import { parseSegment, type SegmentLog } from '../src/shared/logArchive/segment'
import { RESPAWN_MAX_WATCHES, type RespawnRow, type RespawnSnap } from '../src/shared/respawn'

function row(key: string, zone = 'guk', over: Partial<RespawnRow> = {}): RespawnRow {
  return {
    id: `${zone}::${key}`,
    key,
    display: key,
    zone,
    baseTs: 1000,
    basis: 'death',
    source: 'observed',
    samples: 2,
    gapsMs: [300_000, 400_000],
    observedMs: 300_000,
    estimateMs: 300_000,
    kills: 3,
    ...over
  } as RespawnRow
}

/** An engine that remembers `known` and answers `respawn.history` for the keys asked about. */
function fakeEngine(known: RespawnRow[], over: Partial<RespawnHistoryDeps> = {}) {
  const asked: string[][] = []
  const deps: RespawnHistoryDeps = {
    rows: async (keys) => {
      asked.push([...keys])
      return known.filter((r) => keys.includes(r.key))
    },
    ...over
  }
  return { deps, asked }
}

test('history keys: every killed mob and every recent candidate, once, in lower case', () => {
  const kills = { v: 1, mobs: { 'a ghoul': {}, 'a bat': {} } }
  const respawn = { recent: [{ key: 'A Bat' }, { key: 'a rat' }, { nokey: 1 }] }
  assert.deepEqual(historyKeys(kills, respawn), ['a bat', 'a ghoul', 'a rat'])
  assert.deepEqual(historyKeys(null, undefined), [])
})

test('read: every learned row of every key, in requests within the engine bound', async () => {
  const keys = Array.from({ length: 450 }, (_, i) => `mob ${String(i).padStart(3, '0')}`)
  const known = keys.map((k, i) => (i % 2 === 0 ? row(k) : row(k, 'guk', { samples: 0, gapsMs: undefined, observedMs: undefined })))
  const { deps, asked } = fakeEngine(known)
  const got = await readRespawnHistory(keys, deps)
  assert.equal(got?.length, 225, 'only the rows that learned something')
  assert.deepEqual(
    asked.map((a) => a.length),
    [RESPAWN_MAX_WATCHES, RESPAWN_MAX_WATCHES, 50],
    'no request names more keys than the engine takes, and none is empty'
  )
  assert.deepEqual(asked.flat(), keys, 'every key asked once')
})

test('read: a mob seen in many zones keeps every zone', async () => {
  const known = [...Array.from({ length: 70 }, (_, i) => row('a', `zone ${i}`)), ...Array.from({ length: 70 }, (_, i) => row('b', `zone ${i}`))]
  const { deps, asked } = fakeEngine(known)
  assert.equal((await readRespawnHistory(['a', 'b'], deps))?.length, 140)
  assert.equal(asked.length, 1, 'one request: the read has no 60-row page to split around')
})

test('read: an unreadable answer, or a refused request (an engine without the op), answers null', async () => {
  const a = fakeEngine([row('a')], { rows: async () => null })
  assert.equal(await readRespawnHistory(['a'], a.deps), null)
  const b = fakeEngine([row('a')], {
    rows: async () => {
      throw new Error('this engine has no op named "respawn.history"')
    }
  })
  assert.equal(await readRespawnHistory(['a'], b.deps), null)
})

test('read: no keys asks the engine nothing', async () => {
  const { deps, asked } = fakeEngine([])
  assert.deepEqual(await readRespawnHistory([], deps), [])
  assert.deepEqual(asked, [])
})

test('the reply is read off its own field, and any other shape is no rows', () => {
  assert.deepEqual(historyRowsOf({ respawnHistory: [row('a')] }), [row('a')])
  assert.equal(historyRowsOf({ respawnHistory: 'no' }), null)
  assert.equal(historyRowsOf({}), null)
})

test('the archive readers never push respawn.define: the player\'s watch list is not theirs to swap', () => {
  // Both readers used to define batches of keys as the watch list (architecture-4). Pinned by
  // their source, since each needs an engine (the live one, or a second process) to run.
  for (const file of ['actions.ts', 'secondEngine.ts', 'respawnHistory.ts']) {
    const src = readFileSync(new URL(`../src/main/logArchive/${file}`, import.meta.url), 'utf8')
    assert.doesNotMatch(src, /request\('respawn\.define'/, `${file} pushes respawn.define`)
  }
  for (const file of ['actions.ts', 'secondEngine.ts']) {
    const src = readFileSync(new URL(`../src/main/logArchive/${file}`, import.meta.url), 'utf8')
    assert.match(src, /'respawn\.history', \{ keys \}/, `${file} reads with respawn.history`)
  }
})

// ── the capture ─────────────────────────────────────────────────────────────────────────────────

const sha = (s: string): string => createHash('sha256').update(s).digest('hex')

function captureDeps(over: Partial<CaptureDeps> = {}): CaptureDeps & { order: string[] } {
  const order: string[] = []
  const log: SegmentLog = { bytes: 10, sha256: sha('x'), headBytes: 10, headSha256: sha('x'), firstStamp: '2026-08-01 10:00:00', lastStamp: '2026-08-01 11:00:00' }
  return {
    order,
    on: () => true,
    attached: () => ({ character: 'primitive_freeport', logPath: 'live.txt' }),
    health: async () => {
      order.push('health')
      return { status: 'live', mark: { log: 'live.txt', offset: 10 }, events: 4 }
    },
    snapshot: async (m) => (m === 'kills' ? { seq: 1, state: { mobs: { 'a ghoul': {} } } } : null),
    fights: async () => null,
    respawnHistory: async (modules) => {
      order.push('respawnHistory')
      assert.ok(modules.kills, 'the modules are taken first and handed over')
      return [row('a ghoul')]
    },
    readPrefix: async () => log,
    producedBy: () => ({ app: '1.0.0', engine: '1.0.0' }),
    ...over
  }
}

test('capture: the respawn history is read after the before/after pair has held, and kept while the log has not moved', async () => {
  const deps = captureDeps()
  const r = await captureSegment(deps)
  assert.ok(r.ok)
  if (!r.ok) return
  assert.deepEqual(r.segment.respawnHistory?.map((x) => x.id), ['guk::a ghoul'])
  assert.deepEqual(deps.order, ['health', 'health', 'respawnHistory', 'health'])
  assert.ok(parseSegment(JSON.parse(JSON.stringify(r.segment))).ok)
})

test('capture: a line landing during the history read drops the history, never the capture', async () => {
  let n = 0
  const deps = captureDeps({
    health: async () => {
      n++
      return { status: 'live', mark: { log: 'live.txt', offset: n >= 3 ? 20 : 10 }, events: 4 }
    }
  })
  const r = await captureSegment(deps)
  assert.ok(r.ok)
  assert.ok(r.ok && !('respawnHistory' in r.segment))
})

test('capture: no reader, or one that could not read, leaves the field out', async () => {
  const none = await captureSegment(captureDeps({ respawnHistory: undefined }))
  assert.ok(none.ok && !('respawnHistory' in none.segment))
  const failed = await captureSegment(captureDeps({ respawnHistory: async () => null }))
  assert.ok(failed.ok && !('respawnHistory' in failed.segment))
})

test('segment: a malformed respawn history is refused by name', () => {
  const log = { bytes: 1, headBytes: 1, sha256: sha('a'), headSha256: sha('a'), firstStamp: 'x', lastStamp: 'y' }
  const base = { v: 1, id: 's', character: 'c', state: 'sealed', archivePath: null, producedBy: {}, modules: {}, log }
  assert.deepEqual(parseSegment({ ...base, respawnHistory: 'no' }), { ok: false, reason: 'respawn history is not a list' })
  assert.deepEqual(parseSegment({ ...base, respawnHistory: [{ id: 1 }] }), { ok: false, reason: 'a respawn history row is malformed' })
})

// ── the merge ───────────────────────────────────────────────────────────────────────────────────

function snap(rows: RespawnRow[], watches: string[]): RespawnSnap {
  return { v: 4, zone: 'guk', rows, recent: [], prefs: { watches: watches.map((key) => ({ key, display: key })) } } as unknown as RespawnSnap
}

test('merge: a mob first watched after its log was archived gets the gaps learned there', () => {
  const live = snap([], ['a ghoul'])
  const archived = withHistoryRows(snap([], []), [row('a ghoul'), row('a bat')], live)
  const merged = mergeModule('respawn', [archived], live).state as RespawnSnap
  assert.deepEqual(merged.rows.map((r) => [r.id, r.gapsMs]), [['guk::a ghoul', [300_000, 400_000]]])
})

test("merge: across two archives the older one's history is filtered by today's list, not the newer archive's", () => {
  const live = snap([], ['a ghoul'])
  const older = withHistoryRows(snap([], ['a bat']), [row('a ghoul')], live)
  const newer = withHistoryRows(snap([], ['a bat']), [], live)
  const merged = mergeModule('respawn', [older, newer], live).state as RespawnSnap
  assert.deepEqual(merged.rows.map((r) => r.id), ['guk::a ghoul'])
})

test('merge: a row the archive captured is kept as captured, and anything not a respawn state passes through', () => {
  const live = snap([], ['a ghoul'])
  const captured = row('a ghoul', 'guk', { samples: 9 })
  const out = withHistoryRows(snap([captured], []), [row('a ghoul')], live) as RespawnSnap
  assert.deepEqual(out.rows, [captured])
  assert.equal(withHistoryRows('junk', [row('a')], live), 'junk')
})
