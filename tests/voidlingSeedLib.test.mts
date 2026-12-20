// voidling-seed.mts keeps each history file's fold and folds only what changed (scripts/community/voidlingSeedLib.mts):
// the visits it returns are a full run's, file by file, and the probe starts over when a kept fold no longer
// matches the engine. The engine is a stand-in here; temporary folders only.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { appendFileSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readLines, readSources, type FoldedFile, type SeedSource } from '../scripts/community/voidlingSeedLib.mts'

function setup(): { dir: string; sources: SeedSource[] } {
  const dir = mkdtempSync(join(tmpdir(), 'voidling-seed-lib-'))
  const sources = ['a.log.gz', 'b.bak', 'eqlog_X_s.txt'].map((n, i) => {
    writeFileSync(join(dir, n), 'x'.repeat(10 * (i + 1)))
    return { path: join(dir, n), gz: n.endsWith('.gz') }
  })
  return { dir, sources }
}

/** A stand-in engine: one visit per 10 bytes, its zone named after the formula `rule`; the calls are counted. */
function engine(rule = 'z'): { fold: (s: SeedSource) => Promise<FoldedFile>; calls: string[] } {
  const calls: string[] = []
  return {
    calls,
    fold: (s) => {
      calls.push(s.path.split(/[\\/]/).pop() ?? '')
      const n = Math.floor(statSync(s.path).size / 10)
      return Promise.resolve({ tz: 'UTC', rows: Array.from({ length: n }, (_, i) => ({ zone: rule, ts: i, last: i, n: 1 })) })
    }
  }
}

test('a second run folds only the probe; a grown live log only itself; the result is the full run, file by file', async () => {
  const { dir, sources } = setup()
  const cache = join(dir, 'cache')
  try {
    const full = engine()
    const first = await readSources({ sources, cache, version: 'v1', fold: full.fold })
    assert.deepEqual([full.calls, first.stats], [['a.log.gz', 'b.bak', 'eqlog_X_s.txt'], { folded: 3, reused: 0, probe: 'none' }])
    assert.deepEqual(readLines(sources, first.files), ['a.log.gz: 1 visits', 'b.bak: 2 visits', 'eqlog_X_s.txt: 3 visits'])

    const again = engine()
    const second = await readSources({ sources, cache, version: 'v1', fold: again.fold })
    assert.deepEqual([again.calls, second.stats], [['a.log.gz'], { folded: 0, reused: 3, probe: 'same' }])
    assert.deepEqual(second.files, first.files)

    appendFileSync(sources[2].path, 'x'.repeat(10))
    const grown = engine()
    const third = await readSources({ sources, cache, version: 'v1', fold: grown.fold })
    assert.deepEqual([grown.calls, third.stats.folded], [['a.log.gz', 'eqlog_X_s.txt'], 1])
    const fresh = await readSources({ sources, cache: join(dir, 'other'), version: 'v1', fold: engine().fold })
    assert.deepEqual(third.files, fresh.files)
    // the live log's old fold is gone: the cache holds this run's files only
    assert.equal(readdirSync(join(cache, 'files')).length, 3)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('another formula, a probe that differs, or --full folds every file again', async () => {
  const { dir, sources } = setup()
  const cache = join(dir, 'cache')
  try {
    await readSources({ sources, cache, version: 'v1', fold: engine().fold })
    const version = engine()
    assert.equal((await readSources({ sources, cache, version: 'v2', fold: version.fold })).stats.folded, 3)
    // the engine's embedded data moved what it reads (the version does not see it): the probe does
    const moved = engine('y')
    const probed = await readSources({ sources, cache, version: 'v2', fold: moved.fold })
    assert.deepEqual([probed.stats, moved.calls.length], [{ folded: 3, reused: 0, probe: 'differs: full run' }, 4])
    assert.ok(probed.files.every((f) => f.rows.every((r) => r.zone === 'y')))
    const forced = engine('y')
    assert.deepEqual((await readSources({ sources, cache, version: 'v2', fold: forced.fold, full: true })).stats, { folded: 3, reused: 0, probe: 'none' })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
