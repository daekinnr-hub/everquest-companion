// seedFold.mts — what the seed scripts share (voidling-seed.mts, sightings-seed.mts): which `parity` binary, which files
// hold one character's history, and one file through the real engine (moved out of voidling-seed.mts 2026-12-16).
//
// Nothing is copied: a `.gz` is unpacked into the caller's temp folder for the length of its fold and deleted; the live log
// and a `.bak` are hard-linked (parity wants the `eqlog_<Name>_<server>.<tag>.txt` file name).

import { spawnSync } from 'node:child_process'
import { createReadStream, createWriteStream, existsSync, linkSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { createGunzip } from 'node:zlib'
import type { SeedSource } from './voidlingSeedLib.mjs'

/** One history file of `who` (`<Name>_<server>`). */
export interface HistoryFile extends SeedSource {
  who: string
}

const ROOT = resolve(import.meta.dirname, '../..')
const EXE = 'engine/target/release/parity' + (process.platform === 'win32' ? '.exe' : '')

/** The clone a worktree belongs to (the worktree's own .git file points at it: <main>/.git/worktrees/<name>). */
function mainClone(): string | undefined {
  const g = join(ROOT, '.git')
  if (!existsSync(g) || statSync(g).isDirectory()) return undefined
  const m = /gitdir:\s*(.+?)[\\/]\.git[\\/]worktrees/i.exec(readFileSync(g, 'utf8'))
  return m === null ? undefined : m[1]
}

/** The main clone's folder: this checkout's own when it is no worktree. */
export const MAIN_CLONE = mainClone() ?? ROOT

/** The newest engine source, `target` and the test folders out: a changed test never rebuilds the binary. */
const newestSource = (dir: string): number =>
  readdirSync(dir, { withFileTypes: true }).reduce((m, d) => (d.name === 'target' || d.name === 'tests' ? m : Math.max(m, d.isDirectory() ? newestSource(join(dir, d.name)) : d.name.endsWith('.rs') ? statSync(join(dir, d.name)).mtimeMs : 0)), 0)

/**
 * The `parity` binary: `given`, else this checkout's, else the main clone's (a worktree with no engine build). One older
 * than the engine's sources would fold with stale rules, so it throws rather than let a stale seed be written.
 */
export function parityBinary(given?: string): string {
  const parity = given ?? [ROOT, MAIN_CLONE].map((r) => join(r, EXE)).find((p) => existsSync(p)) ?? join(ROOT, EXE)
  if (!existsSync(parity)) throw new Error(`no parity binary at ${parity}: build it with \`cargo build --release -p parity\` in engine/`)
  const engineDir = join(parity.includes('target') ? resolve(parity, '../../..') : join(ROOT, 'engine'), 'crates')
  if (!given && existsSync(engineDir) && newestSource(engineDir) > statSync(parity).mtimeMs) {
    throw new Error(`${parity} is older than the engine sources in ${engineDir}: run \`cargo build --release -p parity\` in engine/ first (there is no build script)`)
  }
  return parity
}

/** Every history file of `who` under `logs`, oldest kind first: companion-archive/*.log.gz, each `.bak`, the live log. */
export function historyOf(logs: string, who: string): HistoryFile[] {
  const archive = join(logs, 'companion-archive')
  const live = join(logs, `eqlog_${who}.txt`)
  return [
    ...(existsSync(archive) ? readdirSync(archive).filter((f) => f.startsWith(`eqlog_${who}_`) && f.endsWith('.log.gz')).sort().map((f) => ({ path: join(archive, f), gz: true, who })) : []),
    ...readdirSync(logs).filter((f) => f.endsWith('.bak') && f.startsWith(`eqlog_${who}`)).sort().map((f) => ({ path: join(logs, f), gz: false, who })),
    ...(existsSync(live) ? [{ path: live, gz: false, who }] : [])
  ]
}

let part = 0

/** One history file folded on its own by `parity --snapshots`: its time zone, and any module's published state. */
export async function foldFile(parity: string, tmp: string, s: HistoryFile): Promise<{ tz: string; stateOf: (id: string) => unknown }> {
  const named = join(tmp, `eqlog_${s.who}.part${String(part++)}.txt`)
  if (s.gz) await pipeline(createReadStream(s.path), createGunzip(), createWriteStream(named))
  else linkSync(s.path, named)
  const r = spawnSync(parity, [named, '--snapshots'], { encoding: 'utf8', maxBuffer: 1 << 30 })
  rmSync(named, { force: true })
  if (r.status !== 0) throw new Error(`parity failed on ${s.path}: ${r.stderr.slice(0, 300)}`)
  const snap = JSON.parse(r.stdout) as { meta: { tz: string }; modules: Record<string, { id: string; snapshot: { state: unknown } }> }
  return { tz: snap.meta.tz, stateOf: (id) => Object.values(snap.modules).find((m) => m.id === id)?.snapshot.state }
}
