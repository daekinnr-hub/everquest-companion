// scripts/community/voidling-seed.mts — rebuild src/shared/voidlingSeed.json from the maintainer's own log history.
//
// The seed is the voidling spots one player's log found, shipped as app data so every player sees them before
// finding the voidlings themselves (owner 2026-12-11; the wiki's own words win once it has the spot).
//
//   node --import tsx scripts/community/voidling-seed.mts [--logs <Logs dir>] [--char <Name>_<server>] [--parity <path to parity binary>] [--out <file>]
//     [--cache <dir>] [--full]
//
// HOW: the REAL engine fold, not a regex. Every history file (companion-archive/*.log.gz, the live log, every
// `*.bak` beside it) is folded on its own by `engine/target/release/parity --snapshots`; the `voidlings` module's
// visits (`voidlings.rs`) are read out, deduped by zone + first timestamp (two archives can overlap), and grouped
// per zone, inside flag and raid. Nothing is copied: a `.gz` is unpacked into a temp folder for the length of its
// fold and deleted; the live log and the `.bak` are hard-linked (parity wants the `eqlog_<Name>_<server>.<tag>.txt`
// file name). The output holds NO character name, no chat, no other player's name, no log line: zone, raid boss,
// instance, `/loc`, two dates, a count. Build the parity binary first when it is stale: `cargo build --release -p parity`
// in engine/.
//
// INCREMENTAL (2026-12-15): each file's visits are kept in `--cache` (default
// `%LOCALAPPDATA%/everquest-companion-voidling-seed/<Name>_<server>`, outside the repo: it is the owner's play), keyed
// by the file's sha256 and the formula (FORMULA below, this script, voidlingSeedLib.mts, the time zone), so a run folds
// only the files that changed (the live log, a new archive), plus one kept file again as the probe
// (voidlingSeedLib.mts). The seed is the full run's, byte for byte. `--full` drops the cache and folds every file.

import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildSeed, type VoidlingVisit } from '../../src/shared/voidlingSeed'
import { engineFormula, type FormulaPattern } from './parityFormula.mjs'
import { foldFile, historyOf, parityBinary, type HistoryFile } from './seedFold.mjs'
import { readLines, readSources, type FoldedFile } from './voidlingSeedLib.mjs'

/** The engine sources that decide a file's voidling visits: the parser and its data, the fold's own files (the event
 *  plumbing, the message table reader, announce, persist; not the other modules), the `voidlings` module and the
 *  `/loc` reader it calls, parity, the message table. The wiki data the binary embeds is left to the probe. */
const FORMULA: FormulaPattern[] = [
  'engine/crates/eqlog/',
  /^engine\/crates\/fold\/src\/[^/]+\.rs$/,
  'engine/crates/fold/src/modules/voidlings.rs',
  'engine/crates/fold/src/modules/gaps_locs.rs',
  'engine/crates/parity/',
  'src/main/data/messageOverlay.baseline.json'
]

const arg = (name: string): string | undefined => {
  const i = process.argv.indexOf(name)
  return i < 0 ? undefined : process.argv[i + 1]
}

const logs = arg('--logs') ?? 'C:/Users/Public/Daybreak Game Company/Installed Games/EverQuest Legends/Logs'
const parity = parityBinary(arg('--parity'))
const out = arg('--out') ?? resolve('src/shared/voidlingSeed.json')

const who = arg('--char') ?? 'Drywrought_oggok' // <Name>_<server>: the log files are eqlog_<Name>_<server>*
const live = `eqlog_${who}.txt`
if (!existsSync(join(logs, live))) throw new Error(`no ${live} in ${logs}`)
const sources = historyOf(logs, who)

const t0 = performance.now()
const tmp = mkdtempSync(join(tmpdir(), 'voidling-seed-'))
/** One history file through the engine on its own: its time zone and the `voidlings` module's visits. */
async function fold(s: HistoryFile): Promise<FoldedFile> {
  const { tz, stateOf } = await foldFile(parity, tmp, s)
  return { tz, rows: (stateOf('voidlings') ?? []) as VoidlingVisit[] }
}

/** What the kept folds depend on; another value folds every file again. */
const own = (rel: string): string => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8').replace(/\r\n/g, '\n')
const version = createHash('sha256')
  .update(JSON.stringify({ script: own('./voidling-seed.mts'), lib: own('./voidlingSeedLib.mts'), seedFold: own('./seedFold.mts'), who, tz: Intl.DateTimeFormat().resolvedOptions().timeZone, engine: engineFormula(parity, FORMULA) }))
  .digest('hex')
const cache = arg('--cache') ?? join(process.env.LOCALAPPDATA ?? join(homedir(), '.cache'), 'everquest-companion-voidling-seed', who)
let result: Awaited<ReturnType<typeof readSources<VoidlingVisit>>>
try {
  result = await readSources({ sources, cache, version, fold, full: process.argv.includes('--full') })
} finally {
  rmSync(tmp, { recursive: true, force: true })
}

const visits = result.files.flatMap((f) => f.rows)
const seed = buildSeed(visits, result.files.at(-1)?.tz ?? '')
writeFileSync(out, JSON.stringify(seed, null, 2) + '\n')
console.log(readLines(sources, result.files).join('\n'))
console.log(`${String(visits.length)} visits read, ${String(seed.visits)} after dedupe, ${String(seed.entries.length)} spots -> ${out}`)
const { folded, probe } = result.stats
console.log(`folded ${String(folded)} of ${String(sources.length)} files (cache ${cache}), probe ${probe}: ${((performance.now() - t0) / 1000).toFixed(1)} s`)
