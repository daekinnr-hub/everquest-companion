/**
 * ensure-engine.mts — `predev` / `prestart`: make sure the release `engined.exe` the dev app spawns
 * was built from THIS checkout's engine sources before electron-vite starts.
 *
 * WHY (owner, 2026-12-10): a contributor pulled main_community, ran `npm run dev`, and got "The data
 * engine refused the log file": their `engine/target/release/engined.exe` predated the app code it
 * was talking to. Nothing told them to rebuild it.
 *
 * THE TRUTH is the engine stamp (scripts/engineStamp.mts, written by `npm run build:engine`): fresh
 * when the stamp is readable, the binary on disk hashes to the stamp's `bin`, and the listed input
 * files hash to its `inputs`. Hashing ~30 MB of binary and ~300 inputs (the 9 MB catalogs among
 * them) on every start costs a few hundred ms, so a FAST PATH comes first: after a hash check
 * passes, the stat key (size + mtime of the stamp, the binary and every listed input) is saved in
 * `engine/target/release/.engine-check-cache`; while that key is unchanged nothing is hashed. Any
 * move of any of those files falls back to the hashes.
 *
 * NOT FRESH: copy the main clone's binary (in a worktree) or the delta gate's (its persistent
 * target) when that stamp proves the same inputs (the e2e reuse rule); else, with cargo, run the same build `npm run build:engine` runs (below
 * normal priority, stamp written after); without cargo, say how to get it and exit 1, so the app
 * never starts against a stale engine.
 *
 * `EQC_SKIP_ENGINE_CHECK=1` skips all of it (CI, e2e, agents that manage the engine themselves).
 */

import { spawnSync } from 'node:child_process'
import { readFileSync, statSync, writeFileSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { ENGINE_BIN_NAME } from '../src/main/dataServer/engineProtocol'
import { buildEngineRelease, cargoBinary, ROOT } from './build-engine.mjs'
import {
  decide,
  inputDigest,
  parseStamp,
  reuseFromDonors,
  sha256File,
  STAMP_NAME,
  type Decision,
  type EngineStamp
} from './engineStamp.mjs'

export const CHECK_CACHE_NAME = '.engine-check-cache'

export type EnsureAction =
  | { act: 'skip' }
  | { act: 'fresh' }
  | { act: 'build'; why: string }
  | { act: 'fail'; why: string }

/**
 * What to do before the app starts. Pure: the stamp verdict and the cargo probe are passed in, and
 * neither is consulted when the answer does not need it.
 */
export function ensureAction(input: {
  skip: boolean
  verdict: () => Decision
  hasCargo: () => boolean
}): EnsureAction {
  if (input.skip) return { act: 'skip' }
  const v = input.verdict()
  if (v.reuse) return { act: 'fresh' }
  return input.hasCargo() ? { act: 'build', why: v.why } : { act: 'fail', why: v.why }
}

/** The skip switch: set and not "0"/"false"/empty. */
export function skipRequested(env: NodeJS.ProcessEnv): boolean {
  const v = (env.EQC_SKIP_ENGINE_CHECK ?? '').trim().toLowerCase()
  return v !== '' && v !== '0' && v !== 'false'
}

/** Size + mtime of each path ("-" for a missing one), one line each. Cheap: no file is read. */
export function statKey(paths: string[]): string {
  return paths
    .map((p) => {
      try {
        const s = statSync(p)
        return `${p}\t${String(s.size)}\t${String(s.mtimeMs)}`
      } catch {
        return `${p}\t-`
      }
    })
    .join('\n')
}

function readText(p: string): string | null {
  try {
    return readFileSync(p, 'utf8')
  } catch {
    return null
  }
}

const readBytes = (p: string): Buffer | null => {
  try {
    return readFileSync(p)
  } catch {
    return null
  }
}

function releaseDir(root: string): string {
  return join(root, 'engine', 'target', 'release')
}

function keyPaths(root: string, stamp: EngineStamp): string[] {
  const dir = releaseDir(root)
  return [
    join(dir, STAMP_NAME),
    join(dir, ENGINE_BIN_NAME),
    ...stamp.files.map((f) => (isAbsolute(f) ? f : join(root, f)))
  ]
}

/**
 * The stamp verdict for `root`'s own release binary, stat-cached: a matching key from an earlier
 * passing check answers fresh without hashing; otherwise the hashes decide, and a pass saves the key.
 */
export function engineVerdict(root: string): Decision {
  const dir = releaseDir(root)
  const stampText = readText(join(dir, STAMP_NAME))
  const stamp = stampText === null ? null : parseStamp(stampText)
  if (stamp === null) return decide(null, null, () => '')
  const cachePath = join(dir, CHECK_CACHE_NAME)
  const key = statKey(keyPaths(root, stamp))
  if (readText(cachePath) === key) return { reuse: true }
  const verdict = decide(stamp, sha256File(join(dir, ENGINE_BIN_NAME)), (files) =>
    inputDigest(root, files, readBytes)
  )
  if (verdict.reuse) {
    try {
      writeFileSync(cachePath, key)
    } catch {
      // No cache only means the next start hashes again.
    }
  }
  return verdict
}

function cargoAvailable(): boolean {
  const res = spawnSync(cargoBinary(), ['--version'], { stdio: 'ignore' })
  return res.error === undefined && res.status === 0
}

function main(): number {
  const action = ensureAction({
    skip: skipRequested(process.env),
    verdict: () => engineVerdict(ROOT),
    hasCargo: cargoAvailable
  })
  if (action.act === 'skip' || action.act === 'fresh') return 0

  // The main clone's binary (in a worktree) or the delta gate's, when its stamp proves the same
  // inputs, is a copy away.
  const donor = reuseFromDonors(ROOT, ENGINE_BIN_NAME).from
  if (donor !== null) {
    console.log(`ensure-engine: engine copied from ${donor} (same engine sources)`)
    return 0
  }

  if (action.act === 'fail') {
    console.error(`ensure-engine: the engine (engine/target/release/${ENGINE_BIN_NAME}) is missing or older than its sources (${action.why}).`)
    console.error('ensure-engine: install Rust from https://rustup.rs, then run `npm run build:engine`.')
    console.error('ensure-engine: set EQC_SKIP_ENGINE_CHECK=1 to start anyway against the old engine.')
    return 1
  }
  console.log('Engine sources changed since the last engine build; rebuilding (about a minute)...')
  try {
    buildEngineRelease()
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err))
    return 1
  }
  return 0
}

if ((process.argv[1] ?? '').endsWith('ensure-engine.mts')) {
  process.exitCode = main()
}
