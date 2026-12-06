/**
 * perfTourBuild.mts — the RELEASE build of one checkout for the version benchmark (perfTour.mts,
 * docs/community/audits/2026-12-06-version-benchmark.md).
 *
 * What ships: `npm run build` (`electron-vite build`: production main, preload and renderer, into
 * the tree's own `out/`) and `npm run build:engine` (`cargo build --release -p engined`), its binary
 * copied to `<tree>/out/perf-engine/engined.exe`. The app is then launched from the TREE ROOT, as
 * `electron-vite preview` (`start_companion.ps1 -Prod`) and the installer's `app.asar` are: Electron
 * reads the tree's `package.json` (`main`, and the version `app.getVersion()` answers), where a launch
 * of a bare `out-e2e/main/index.js` file answers Electron's own version. MEASURED (2026-12-06): that
 * wrong version made every launch refold the whole log archive (its segments carry the version that
 * wrote them, and a different one is refreshed once per update).
 *
 * Cargo builds into a FRESH target dir per tree under one scratch folder, deleted once the binary is
 * copied out, so only one target exists at a time and the shared build cache (sccache) does the
 * reuse. MEASURED (2026-12-06): one target dir reused by trees one after another is NOT safe even
 * sequentially. Cargo names a workspace member's artifacts by its path inside the workspace, so the
 * older tags linked the newer tree's `protocol` and `eqlog` and failed to compile (`missing field
 * turns`, `unresolved import db_canon_key`); WORKFLOW.md's "Never share a CARGO_TARGET_DIR between
 * trees" holds for sequential builds too. Both builds run below normal priority: the owner plays.
 */
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { atBelowNormalPriority, cargoBinary } from '../../scripts/build-engine.mts'
import { electronViteCli } from './build.mjs'

/** Where one tree's benchmark build lives. */
export interface TreeBuild {
  readonly tree: string
  /** What Electron is launched with: the tree root (its package.json names out/main/index.js). */
  readonly entry: string
  readonly engineBin: string
}

export function treeBuild(tree: string): TreeBuild {
  return { tree, entry: tree, engineBin: join(tree, 'out', 'perf-engine', 'engined.exe') }
}

/** The version `app.getVersion()` answers for a tree launched from its root. */
export function treeVersion(tree: string): string {
  return (JSON.parse(readFileSync(join(tree, 'package.json'), 'utf8')) as { version: string }).version
}

function dirBytes(dir: string): number {
  let n = 0
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name)
    n += e.isDirectory() ? dirBytes(p) : statSync(p).size
  }
  return n
}

function run(cmd: string, args: string[], cwd: string, env: NodeJS.ProcessEnv = process.env): number {
  const t0 = Date.now()
  const res = atBelowNormalPriority(() => spawnSync(cmd, args, { cwd, env, stdio: 'inherit' }))
  if (res.error) throw new Error(`${cmd}: ${res.error.message}`)
  if (res.status !== 0) throw new Error(`${cmd} ${args.join(' ')} failed in ${cwd} (exit ${String(res.status)})`)
  return Date.now() - t0
}

/** The release engine into a fresh target dir under `scratchDir`, copied beside the bundle. */
function buildEngine(b: TreeBuild, scratchDir: string): number {
  const cargoTargetDir = join(scratchDir, basename(b.tree))
  rmSync(cargoTargetDir, { recursive: true, force: true })
  console.log(`perfTour build: cargo build --release -p engined (target ${cargoTargetDir})`)
  const cargoMs = run(cargoBinary(), ['build', '--release', '-p', 'engined'], join(b.tree, 'engine'), {
    ...process.env,
    CARGO_TARGET_DIR: cargoTargetDir
  })
  const built = join(cargoTargetDir, 'release', 'engined.exe')
  if (!existsSync(built)) throw new Error(`cargo reported success but ${built} is missing`)
  copyFileSync(built, b.engineBin)
  rmSync(cargoTargetDir, { recursive: true, force: true })
  return cargoMs
}

/**
 * Build one tree; returns its paths and writes `out/perf-build.json` (timings, sizes, commit).
 * `scratchDir` holds the tree's own cargo target dir while it builds. `reuseEngine` keeps an engine
 * already copied out (a tag's sources never change; the trunk's do, so rebuild that one).
 */
export function buildTree(tree: string, scratchDir: string, reuseEngine = false): TreeBuild {
  const b = treeBuild(tree)
  const kept = reuseEngine && existsSync(b.engineBin) ? readFileSync(b.engineBin) : null
  console.log(`perfTour build: electron-vite build in ${tree}`)
  const viteMs = run(process.execPath, [electronViteCli(), 'build'], tree)
  mkdirSync(join(tree, 'out', 'perf-engine'), { recursive: true })
  if (kept !== null) writeFileSync(b.engineBin, kept)
  const cargoMs = kept !== null ? 0 : buildEngine(b, scratchDir)
  const commit = spawnSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: tree, encoding: 'utf8' }).stdout.trim()
  const info = {
    commit,
    version: treeVersion(tree),
    builtAt: new Date().toISOString(),
    viteMs,
    cargoMs,
    outBytes: dirBytes(join(tree, 'out', 'main')) + dirBytes(join(tree, 'out', 'renderer')),
    engineBytes: statSync(b.engineBin).size
  }
  writeFileSync(join(tree, 'out', 'perf-build.json'), JSON.stringify(info, null, 2))
  console.log(`perfTour build: ${tree} done ${JSON.stringify(info)}`)
  return b
}
