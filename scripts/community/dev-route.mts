// scripts/community/dev-route.mts — regenerate the Leveling guide's developer route
// (src/renderer/src/data/levelingDevRoute.json) from the developer's own logs, with the app's own
// code, so "Developer's route" and "My log" share one method (owner, 2026-11-29: "lower level
// stuff should match exactly").
//
//   node --max-old-space-size=8192 --import tsx scripts/community/dev-route.mts \
//     --parity engine/target/release/parity.exe --scratch <scratch dir> \
//     [--out src/renderer/src/data/levelingDevRoute.json] [--cache <dir>] [--full] [--jobs <n>] \
//     <log> [<log> ...]
//
// <log>: the character's archived `eqlog_<Char>_<server>_<from>_to_<to>.log.gz` files and its live
// `eqlog_<Char>_<server>.txt`, oldest first, read-only (one character only: no alts). The logs are
// streamed into pieces, each folded by the engine (`parity --snapshots`), and the pieces are joined
// by the app's archive merge rules and read once by `guideFromLog` at base rate (reincarnation
// penalty and XP events divided out), as My log is (devRouteLib.mts says why not one read per
// piece); crawls come from the completion column (`playerCrawls`). The JSON holds final rates only:
// no character name, no timestamps per row, no wishlist.
//
// INCREMENTAL (owner, 2026-12-15: "the ONLY time we need to recalculate is if we changed a core
// formula"). Each piece's fold is kept in `--cache` (default
// `%LOCALAPPDATA%/everquest-companion-dev-route/<Char>_<server>`, outside the repo: it is the
// owner's play) with a cursor per log file, so a run reads only the log written since the last one
// (devRouteSplit.mts: the cursor, the resume point, the probe). The join and the read run over every
// piece each time, so a change to the app's guide code needs no rebuild. The cache is dropped and
// every log read again when `version()` changes: the piece rules (devRouteSplit.mts), the character,
// the time zone, or the engine's FORMULA sources the binary was built from. `--full` forces it.
// `--jobs` folds that many pieces at once (default 4, each engine at below-normal priority).

import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { constants, homedir, setPriority } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { routeFromPieces, type FoldedPiece } from './devRouteLib.mjs'
import { splitAndFold } from './devRouteSplit.mjs'
import { engineFormula } from './parityFormula.mjs'

/** The engine sources that turn a log line into the three folded states the route reads (progression,
 *  leveling, loot): the parser, the event plumbing, those modules, parity itself, the lock file and
 *  toolchain, and the game's own message table. Not the wiki data the binary embeds (spells, items,
 *  mobs: it changes with every delta, and the route reads none of it but the parser's spell table);
 *  the probe (devRouteSplit.mts) folds one kept piece again on every run and drops the cache if it
 *  differs. A path ending in `/` or a stem covers every input under or starting with it. */
const FORMULA = [
  'engine/crates/eqlog/',
  // The whole fold crate (review 2026-12-16): a hand list missed loot_place.rs, crawl_kills.rs,
  // message_overlay.rs, persist.rs and announce.rs, so a change there would have reused stale folds.
  // Any fold change now costs one full run (~30 s), never a wrong route.
  'engine/crates/fold/src/',
  'engine/crates/parity/',
  'src/main/data/messageOverlay.baseline.json'
]

interface Args {
  parity: string
  scratch: string
  out: string
  cache: string | null
  full: boolean
  jobs: number
  logs: string[]
}

/** The flags that take a value, and where each goes. */
const VALUE_FLAGS: Record<string, (a: Args, v: string) => void> = {
  '--parity': (a, v) => (a.parity = v),
  '--scratch': (a, v) => (a.scratch = v),
  '--out': (a, v) => (a.out = v),
  '--cache': (a, v) => (a.cache = v),
  '--jobs': (a, v) => (a.jobs = Math.max(1, Number(v) || 4))
}

function args(argv: string[]): Args {
  const a: Args = { parity: '', scratch: '', out: 'src/renderer/src/data/levelingDevRoute.json', cache: null, full: false, jobs: 4, logs: [] }
  for (let i = 0; i < argv.length; i++) {
    const v = argv[i] ?? ''
    const set = VALUE_FLAGS[v]
    if (set !== undefined) set(a, argv[++i] ?? '')
    else if (v === '--full') a.full = true
    else a.logs.push(v)
  }
  if (a.parity === '' || a.scratch === '' || a.logs.length === 0) throw new Error('usage: dev-route.mts --parity <exe> --scratch <dir> [--out <json>] [--cache <dir>] [--full] [--jobs <n>] <log...>')
  return a
}

/** What the kept pieces depend on; another value reads every log again. */
function version(parity: string, who: string): string {
  const rules = readFileSync(fileURLToPath(new URL('./devRouteSplit.mts', import.meta.url)), 'utf8').replace(/\r\n/g, '\n')
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone
  return createHash('sha256').update(JSON.stringify({ rules, who, tz, engine: engineFormula(parity, FORMULA) })).digest('hex')
}

/** One piece folded by the engine: the three states the route reads. */
function fold(parity: string, piece: string): Promise<FoldedPiece> {
  return new Promise((done, fail) => {
    const p = spawn(resolve(parity), [basename(piece), '--snapshots'], { cwd: dirname(piece), stdio: ['ignore', 'pipe', 'inherit'] })
    // below normal, as every hand-run job while the owner plays (WORKFLOW.md, Gate)
    try {
      if (p.pid !== undefined) setPriority(p.pid, constants.priority.PRIORITY_BELOW_NORMAL)
    } catch {
      // already gone: its exit code says how
    }
    const out: Buffer[] = []
    p.stdout.on('data', (b: Buffer) => out.push(b))
    p.on('error', fail)
    p.on('close', (code) => {
      if (code !== 0) {
        fail(new Error(`parity failed on ${piece}: ${String(code)}`))
        return
      }
      const all = JSON.parse(Buffer.concat(out).toString('utf8')) as { modules: Record<string, { id: string; snapshot: { state: unknown } }> }
      const m = new Map(Object.values(all.modules).map((x) => [x.id, x.snapshot.state]))
      const progression = m.get('progression') as { dropped?: number }
      // A piece whose columns hit a fold cap lost its oldest rows: lower PIECE_XP and rerun.
      if ((progression.dropped ?? 0) > 0) console.warn(`${basename(piece)}: ${String(progression.dropped)} rows aged out; lower PIECE_XP`)
      done({ progression, leveling: m.get('leveling'), loot: m.get('loot') })
    })
  })
}

const day = (ts: number): string => new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
const secs = (t0: number): string => `${((performance.now() - t0) / 1000).toFixed(1)} s`

async function main(): Promise<void> {
  const t0 = performance.now()
  const a = args(process.argv.slice(2))
  const who = /^eqlog_([^_]+_[^_.]+)/i.exec(basename(a.logs[0] ?? ''))?.[1] ?? 'Dev_server'
  const cache = a.cache ?? join(process.env.LOCALAPPDATA ?? join(homedir(), '.cache'), 'everquest-companion-dev-route', who)
  const { pieces, stats } = await splitAndFold({ logs: a.logs, scratch: a.scratch, cache, version: version(a.parity, who), who, fold: (p) => fold(a.parity, p), full: a.full, jobs: a.jobs })
  const t1 = performance.now()
  const { from, to, ...rows } = routeFromPieces(pieces)
  const about = `Developer route: final per-level rates from the developer's own play, ${day(from)} to ${day(to)}, computed by the app's own Leveling guide code (scripts/community/dev-route.mts). Levels are base rate (reincarnation penalty and XP events divided out). levels:[zone, ding level, S|G, levels, active hours]; gold:[zone, level, S|G, active hours, pp coin+auto-sold, pp kept loot at its merchant sale, else best vendor]; motes:[zone, level, Major Potential looted, S|G (absent: no split, All only)]; dc:[zone, runs, avg minutes per run].`
  let text = `{\n  "about": ${JSON.stringify(about)}`
  for (const k of ['levels', 'gold', 'motes', 'dc'] as const) text += `,\n  "${k}": [\n${rows[k].map((r) => `    ${JSON.stringify(r)}`).join(',\n')}\n  ]`
  writeFileSync(a.out, `${text}\n}\n`)
  const resumed = stats.resumed === null ? '' : `, ${stats.resumed[0]} resumed at byte ${String(stats.resumed[1])}`
  console.log(`read ${String(stats.files - stats.reused)} of ${String(stats.files)} logs (${(stats.bytesRead / 2 ** 20).toFixed(1)} MB${resumed}), folded ${String(stats.folded)} of ${String(stats.pieces)} pieces, probe ${stats.probe}: ${secs(t0)} (route ${((performance.now() - t1) / 1000).toFixed(1)} s)`)
  console.log(`wrote ${a.out}: ${String(stats.pieces)} pieces, ${day(from)} to ${day(to)}, ${String(rows.levels.length)} level rows, ${String(rows.gold.length)} gold rows, ${String(rows.dc.length)} crawl zones`)
}

await main()
