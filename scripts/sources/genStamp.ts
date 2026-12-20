// genStamp.ts — run an offline generator only when something it reads has changed since its last run.
//
// THE STAMP. A generator is run under genStampTrace.mjs, which records every path it (and every node it starts)
// read, listed, checked or wrote. After a clean run the stamp keeps, for each of those paths, its state as the run
// left it (a file's sha256, a listed folder's names, absent), plus each script's own source: every file of its
// import graph as esbuild resolves it (scripts/, src/), by sha256, and the lock file, the node version and the
// arguments. The next call with the same script and arguments compares those states with the disk: all equal, and
// the run is skipped, because a deterministic script given the same bytes writes the same bytes, and its outputs
// are already those bytes (they are in the stamp too). Anything else runs it, and the new run is stamped.
//
// A generator that rewrites its own input (eoz-import, scrape-wiki-files --offline rewrite mobs.json) is stamped by
// the state it LEFT: a second run over that state changes nothing (the import is idempotent), so it is skipped
// only while the files still hold exactly what it wrote.
//
// Never stamped, always run: a run that made a network call, started a program other than node, used a worker,
// watched or globbed files (genStampTrace.mjs marks it), a script whose import graph esbuild cannot read, and any run
// that failed. Exact bytes, no line-end folding: a fresh checkout's CRLF copy of a file a script wrote as LF is a
// change, and the script runs (WORKFLOW.md, "Generator stamps").
//
// Stamps live in `<root>/node_modules/.cache/eqc-gen-stamps/` (a worktree's node_modules is a junction to the main
// clone's, so every tree shares them; the paths in a stamp are relative to the tree's root). `EQC_GEN_STAMPS=off`
// runs everything, `force` here does the same for one call; `EQC_GEN_STAMP_DIR` keeps them elsewhere (tests).

import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, join, relative, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { buildSync } from 'esbuild'

export const STAMP_DIR = 'node_modules/.cache/eqc-gen-stamps'
const TRACER = fileURLToPath(new URL('./genStampTrace.mjs', import.meta.url))
/** tsx as this checkout has it, so a script runs the same from any working folder */
const TSX = pathToFileURL(createRequire(import.meta.url).resolve('tsx')).href

export interface StampedRun {
  /** the script, relative to the root */
  script: string
  args?: string[]
  /** node flags before `--import tsx` (gen-data-weight needs --expose-gc) */
  node?: string[]
  /** run even when the stamp matches */
  force?: boolean
}

export interface StampResult {
  status: number
  skipped: boolean
  /** why it ran (no stamp, the first path that differs, forced), or why its run was not stamped */
  why: string
}

/** A path's state: `-` absent, `f:<sha256>` a file, `d` a folder, `d:<sha256>` a folder whose names were read. */
export function stateOf(abs: string, listed: boolean): string {
  const st = statSync(abs, { throwIfNoEntry: false })
  if (st === undefined) return '-'
  if (st.isDirectory()) {
    if (!listed) return 'd'
    const names = readdirSync(abs, { withFileTypes: true }).map((d) => `${d.name}${d.isDirectory() ? '/' : ''}`).sort()
    return `d:${createHash('sha256').update(names.join('\n')).digest('hex')}`
  }
  return `f:${createHash('sha256').update(readFileSync(abs)).digest('hex')}`
}

/** The path as the stamp keeps it: relative to the root with forward slashes when inside it. */
export function stampPath(root: string, abs: string): string {
  const rel = relative(root, abs)
  if (rel === '') return '.'
  return (!rel.startsWith('..') && !isAbsolute(rel) ? rel : abs).replace(/\\/g, '/')
}

const absOf = (root: string, p: string): string => (isAbsolute(p) ? p : join(root, p))

/** Every file of a script's import graph outside node_modules (esbuild's view), or null when esbuild cannot read it. */
export function codeGraph(root: string, script: string): string[] | null {
  try {
    const r = buildSync({ entryPoints: [absOf(root, script)], bundle: true, write: false, metafile: true, platform: 'node', format: 'esm', packages: 'external', logLevel: 'silent', absWorkingDir: root })
    return Object.keys(r.metafile.inputs).map((p) => stampPath(root, resolve(root, p)))
  } catch {
    return null
  }
}

interface Trace {
  entry: string | null
  reads: string[]
  lists: string[]
  writes: string[]
  impure: string[]
}

interface Stamp {
  v: 1
  script: string
  args: string[]
  node: string
  /** path -> state (stateOf); a listed folder's key ends in `/*` */
  states: Record<string, string>
}

const sha = (text: string): string => createHash('sha256').update(text).digest('hex')

/** The stamps' folder: `EQC_GEN_STAMP_DIR` (tests), else the root's STAMP_DIR. */
const stampDir = (root: string): string => process.env.EQC_GEN_STAMP_DIR ?? join(root, STAMP_DIR)

function stampFile(root: string, run: StampedRun): string {
  return join(stampDir(root), `${sha(JSON.stringify([run.script.replace(/\\/g, '/'), run.node ?? [], run.args ?? []])).slice(0, 32)}.json`)
}

const LISTED = '/*'

/** The first recorded path whose state the disk no longer matches, or null when every one matches. */
export function firstChange(root: string, states: Record<string, string>): string | null {
  for (const [key, want] of Object.entries(states)) {
    const listed = key.endsWith(LISTED)
    const p = listed ? key.slice(0, -LISTED.length) : key
    if (stateOf(absOf(root, p), listed) !== want) return p
  }
  return null
}

function readStamp(file: string): Stamp | null {
  try {
    const s = JSON.parse(readFileSync(file, 'utf8')) as Stamp
    return s.v === 1 && typeof s.states === 'object' ? s : null
  } catch {
    return null
  }
}

/** The stamp of a run that just ended, or the reason it cannot have one. */
function stampOf(root: string, run: StampedRun, traces: Trace[]): Stamp | string {
  const impure = traces.flatMap((t) => t.impure)
  if (impure.length > 0) return `not stamped: ${impure[0] ?? ''}`
  const states: Record<string, string> = {}
  for (const t of traces) {
    if (t.entry === null) return 'not stamped: a process with no script'
    const code = codeGraph(root, t.entry)
    if (code === null) return `not stamped: esbuild cannot read the imports of ${stampPath(root, t.entry)}`
    for (const p of code) states[p] = stateOf(absOf(root, p), false)
    for (const p of t.lists) states[`${stampPath(root, p)}${LISTED}`] = stateOf(p, true)
    for (const p of [...t.reads, ...t.writes]) states[stampPath(root, p)] = stateOf(p, false)
  }
  states['package-lock.json'] = stateOf(join(root, 'package-lock.json'), false)
  return { v: 1, script: run.script, args: run.args ?? [], node: process.version, states }
}

/** Why the script must run, or null when its stamp still matches the disk. */
function mustRun(root: string, run: StampedRun, file: string): string | null {
  if (run.force === true || process.env.EQC_GEN_STAMPS === 'off') return 'stamps off'
  const prev = readStamp(file)
  if (prev === null) return 'no stamp'
  const changed = prev.node === process.version ? firstChange(root, prev.states) : `node ${prev.node}`
  return changed === null ? null : `${changed} changed`
}

/** One traced run; its stamp written when it ended well and can be stamped. */
function runTraced(root: string, run: StampedRun, file: string, log: (line: string) => void): { status: number; note: string | null } {
  rmSync(file, { force: true })
  const dir = mkdtempSync(join(tmpdir(), 'eqc-gen-trace-'))
  try {
    const tracer = `--import=${pathToFileURL(TRACER).href}`
    const env = { ...process.env, EQC_GEN_TRACE: dir, NODE_OPTIONS: [process.env.NODE_OPTIONS ?? '', tracer].join(' ').trim() }
    const status = spawnSync(process.execPath, [...(run.node ?? []), '--import', TSX, run.script, ...(run.args ?? [])], { cwd: root, stdio: 'inherit', env }).status ?? 1
    if (status !== 0) return { status, note: null }
    const traces = readdirSync(dir).map((n) => JSON.parse(readFileSync(join(dir, n), 'utf8')) as Trace)
    const stamp = traces.length === 0 ? 'not stamped: no trace' : stampOf(root, run, traces)
    if (typeof stamp === 'string') {
      log(`${run.script}: ${stamp}`)
      return { status, note: stamp }
    }
    mkdirSync(stampDir(root), { recursive: true })
    writeFileSync(`${file}.tmp`, JSON.stringify(stamp))
    renameSync(`${file}.tmp`, file)
    return { status, note: null }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/** Runs `run.script` with node (tsx) from `root`, or skips it when its stamp still matches the disk. */
export function runStamped(root: string, run: StampedRun, log: (line: string) => void = console.log): StampResult {
  const file = stampFile(root, run)
  const need = mustRun(root, run, file)
  if (need === null) {
    const size = Object.keys(readStamp(file)?.states ?? {}).length
    log(`${run.script}: skipped, its ${String(size)} inputs and outputs hold the bytes of its last run (genStamp)`)
    return { status: 0, skipped: true, why: 'stamp matches' }
  }
  const { status, note } = runTraced(root, run, file, log)
  return { status, skipped: false, why: note ?? need }
}
