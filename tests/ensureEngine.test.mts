// THE DEV-START ENGINE CHECK (scripts/ensure-engine.mts, `predev`/`prestart`): `npm run dev` and
// `npm start` must never start the app against an engine built from older sources (2026-12-10: a
// contributor's stale engined.exe refused the log file). Fresh only when the stamp proves it; a
// stale or missing binary builds with cargo, or fails loudly without it; the skip switch skips.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ENGINE_BIN_NAME } from '../src/main/dataServer/engineProtocol'
import { CHECK_CACHE_NAME, engineVerdict, ensureAction, skipRequested } from '../scripts/ensure-engine.mts'
import {
  decide,
  formatStamp,
  inputDigest,
  sha256File,
  STAMP_NAME,
  type Decision,
  type EngineStamp,
  type ReadBytes
} from '../scripts/engineStamp.mts'

// ── the pure decision ─────────────────────────────────────────────────────────────────

const FILES = ['engine/crates/fold/src/lib.rs', 'src/main/data/spells.json']
const BIN = 'b'.repeat(64)
const SRC: Record<string, string> = {
  'engine/crates/fold/src/lib.rs': 'pub fn f() {}',
  'src/main/data/spells.json': '{"spells":[]}'
}
const ROOT = join(tmpdir(), 'ensure-engine-pure')

function reader(files: Record<string, string>): ReadBytes {
  return (p) => {
    const rel = p.slice(ROOT.length + 1).replace(/\\/g, '/')
    return rel in files ? Buffer.from(files[rel]) : null
  }
}

const STAMP: EngineStamp = { v: 2, inputs: inputDigest(ROOT, FILES, reader(SRC)), bin: BIN, files: FILES }

function action(opts: { skip?: boolean; stamp?: EngineStamp | null; bin?: string | null; tree?: Record<string, string>; cargo?: boolean }) {
  let cargoAsked = false
  const verdict = (): Decision =>
    decide(opts.stamp === undefined ? STAMP : opts.stamp, opts.bin === undefined ? BIN : opts.bin, (files) =>
      inputDigest(ROOT, files, reader(opts.tree ?? SRC))
    )
  const a = ensureAction({
    skip: opts.skip ?? false,
    verdict,
    hasCargo: () => {
      cargoAsked = true
      return opts.cargo ?? true
    }
  })
  return { a, cargoAsked }
}

test('FRESH: the stamp proves the binary and the inputs; cargo is not even probed', () => {
  assert.deepEqual(action({}), { a: { act: 'fresh' }, cargoAsked: false })
})

test('STALE INPUTS BUILD: one changed source', () => {
  const { a } = action({ tree: { ...SRC, 'engine/crates/fold/src/lib.rs': 'pub fn f() {} // edited' } })
  assert.deepEqual(a, { act: 'build', why: 'the engine inputs differ' })
})

test('BINARY REPLACED BUILDS: a raw cargo build without a new stamp', () => {
  assert.deepEqual(action({ bin: 'c'.repeat(64) }).a, {
    act: 'build',
    why: 'the binary is not the one its stamp describes'
  })
})

test('MISSING STAMP BUILDS', () => {
  assert.deepEqual(action({ stamp: null }).a, { act: 'build', why: 'no readable stamp beside the binary' })
})

test('MISSING BINARY BUILDS', () => {
  assert.deepEqual(action({ bin: null }).a, { act: 'build', why: 'no binary' })
})

test('NO CARGO FAILS instead of starting against a stale engine', () => {
  assert.deepEqual(action({ bin: null, cargo: false }).a, { act: 'fail', why: 'no binary' })
  assert.equal(action({ cargo: false }).a.act, 'fresh')
})

test('SKIP ENV skips without looking at the engine', () => {
  let looked = false
  const a = ensureAction({
    skip: true,
    verdict: () => {
      looked = true
      return { reuse: false, why: 'x' }
    },
    hasCargo: () => false
  })
  assert.deepEqual(a, { act: 'skip' })
  assert.equal(looked, false)
})

test('SKIP SWITCH: EQC_SKIP_ENGINE_CHECK set and not 0/false', () => {
  assert.equal(skipRequested({}), false)
  assert.equal(skipRequested({ EQC_SKIP_ENGINE_CHECK: '' }), false)
  assert.equal(skipRequested({ EQC_SKIP_ENGINE_CHECK: '0' }), false)
  assert.equal(skipRequested({ EQC_SKIP_ENGINE_CHECK: 'false' }), false)
  assert.equal(skipRequested({ EQC_SKIP_ENGINE_CHECK: '1' }), true)
  assert.equal(skipRequested({ EQC_SKIP_ENGINE_CHECK: 'yes' }), true)
})

// ── the stat cache on a real directory ────────────────────────────────────────────────

function checkout(): { root: string; rel: string; done: () => void } {
  const root = mkdtempSync(join(tmpdir(), 'ensure-engine-'))
  const rel = 'engine/crates/fold/src/lib.rs'
  mkdirSync(join(root, 'engine/crates/fold/src'), { recursive: true })
  writeFileSync(join(root, rel), 'pub fn f() {}')
  const dir = join(root, 'engine/target/release')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, ENGINE_BIN_NAME), 'binary')
  const read: ReadBytes = (p) => {
    try {
      return readFileSync(p)
    } catch {
      return null
    }
  }
  const stamp: EngineStamp = {
    v: 2,
    inputs: inputDigest(root, [rel], read),
    bin: sha256File(join(dir, ENGINE_BIN_NAME)) ?? '',
    files: [rel]
  }
  writeFileSync(join(dir, STAMP_NAME), formatStamp(stamp))
  return { root, rel, done: () => rmSync(root, { recursive: true, force: true }) }
}

test('STAT CACHE: a passing hash check saves the key; an edit moves it and the hash decides again', () => {
  const c = checkout()
  try {
    const cache = join(c.root, 'engine/target/release', CHECK_CACHE_NAME)
    assert.deepEqual(engineVerdict(c.root), { reuse: true })
    assert.ok(existsSync(cache), 'cache written after a pass')
    assert.deepEqual(engineVerdict(c.root), { reuse: true })
    writeFileSync(join(c.root, c.rel), 'pub fn f() {} // edited')
    assert.deepEqual(engineVerdict(c.root), { reuse: false, why: 'the engine inputs differ' })
  } finally {
    c.done()
  }
})

test('STAT CACHE: a replaced binary moves the key and fails the hash', () => {
  const c = checkout()
  try {
    assert.deepEqual(engineVerdict(c.root), { reuse: true })
    const bin = join(c.root, 'engine/target/release', ENGINE_BIN_NAME)
    writeFileSync(bin, 'BINARY')
    utimesSync(bin, new Date(), new Date(Date.now() + 5000))
    assert.deepEqual(engineVerdict(c.root), { reuse: false, why: 'the binary is not the one its stamp describes' })
  } finally {
    c.done()
  }
})

test('STAT CACHE: no stamp is never fresh, cache or not', () => {
  const c = checkout()
  try {
    assert.deepEqual(engineVerdict(c.root), { reuse: true })
    rmSync(join(c.root, 'engine/target/release', STAMP_NAME))
    assert.equal(engineVerdict(c.root).reuse, false)
  } finally {
    c.done()
  }
})
