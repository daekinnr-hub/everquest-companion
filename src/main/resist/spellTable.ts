// The client resist table: load it once per EverQuest folder, cache it by the source file's identity.
//
// TWO LAWS ARE BEING OBEYED HERE AT ONCE.
//
//   JOS-371 — nothing multi-megabyte and synchronous happens on the thread that tails the log.
//     The parse runs on `resistTableWorker.js`, a second rollup input beside index.js, and the
//     caller gets a promise. Until it resolves the app is in a well-defined state that the UI can
//     say out loud ("reading spell data"), never a stall.
//
//   JOS-208 — only redo work when the source changed. The parsed table is written to
//     `<userData>/spell-resist-cache.json` keyed by the SIZE and MTIME of the file it came from.
//     A launch where the player has not patched EverQuest reads a ~1 MB cache instead of a 38 MB
//     original; a launch after a patch finds the key stale, re-parses, and rewrites. The key is
//     deliberately not a hash: hashing 38 MB costs most of what parsing it costs.
//
// AND ONE THING IT REFUSES TO DO: crash when the file is not there. `EQ_LOG_PATH`-style overrides
// let a user point this app at a folder of logs with no EverQuest install behind it, and a Wine
// or trimmed install may lack the file. `spellTable()` then resolves to null, `spellDataAvailable`
// on every profile goes false, and the mob page says so instead of showing an empty card.

import { app } from 'electron'
import { statSync } from 'node:fs'
import { join } from 'node:path'
import { Worker } from 'node:worker_threads'
import { effectiveEqRoot } from '../log/config'
import { logError } from '../errorLog'
import { readJsonChunked, receiveJsonChunks, type JsonChunkSink } from '../jsonChunkRead'
import type { SpellResistTable } from '../../shared/resistTypes'
import type { ResistTableCacheTarget, ResistTableWorkerHead } from '../resistTableWorker'
import { spellTableMemo, type SpellTableLoad } from './spellTableMemo'
import { resolveSpellFiles, type SpellFiles } from './spellFiles'

/**
 * Bump to invalidate every cached table in the field (a parser change, not a game patch).
 *
 *   1  JOS-382, the original table.
 *   2  JOS-396 — every effect-0 slot and the client's duration statement (`hp`, `hpDuration`). A
 *      version-1 cache is not upgradeable in place: the fields were never read out of the file, so
 *      the only way to get them is the re-parse this bump forces. It costs one launch's worth of
 *      worker time per install, once.
 *   3  JOS-444 - the re-use timer (`recastMs`, field 10). The same argument as 2: a version-2
 *      cache was written before anything read that column, so the field can only come from a
 *      re-parse, and a sustained dps with a missing denominator is a wrong number rather than an
 *      absent one.
 *   4  JOS-449 - the AE target cap (`aeMaxTargets`, field 143). MISSED AT MERGE and caught by the
 *      owner in the field the same day: his AOE tab read Supernova at the default four targets
 *      (4,848 at rank VII) instead of the client's eight, because his machine held a version-3
 *      cache written before anything read that column. The parser change shipped without this
 *      bump, which is exactly the staleness this constant exists to make impossible.
 *   5  JOS-451 - the mana column (`mana`, field 14) and TWO MORE HITPOINT EFFECT IDS in `hp` (100
 *      heal-over-time, 334 the bard pulse). Both halves are unreachable from a version-4 cache for
 *      the same reason 2, 3 and 4 were: the fields were never written into it. And the second half
 *      is what the owner's own report turns on - a version-4 cache carries no effect-100 slot for
 *      `Ethereal Cleansing`, so the client curve that fixes his 40-instead-of-400 heal-over-time
 *      would simply not be there to read. Bumped in the SAME commit as the parser change, which is
 *      the whole lesson of 4.
 *   6  2026-09-10 - the EFFECT SLOTS, the good/bad verdict and the buff duration, for the
 *      stacking engine (docs/plans/spell-upgrades-and-loadout.md §3.4). The same argument as every
 *      bump before it: a version-5 cache was written before anything read those columns, so the
 *      only way to get them is the re-parse this forces - one launch's worth of worker time per
 *      install, once. JOS-449's lesson is on the record two entries up and was not repeated.
 *      MEASURED cost on the owner's install: +5.58 MiB of JSON on a 6.13 MiB cache, for ~11.7 MiB.
 *      Slots are written only on rows WITH A DURATION, which is a semantic filter before it is a
 *      size one - see `SpellResistInfo.slots`.
 *   7  2026-09-10 - the spell ID (field 0) and the GEM ICON (field 75). The id is a bug fix and not
 *      a feature: the stacking engine decides "is this the same spell" on it, the table had never
 *      carried one, and `stackView`'s `?? 0` therefore made every spell in the game identical to
 *      every other (see `shared/spellStack.ts sameIdentity`). A version-6 cache cannot answer for
 *      either field, and the owner's Loadout tab is wrong until it is re-parsed, so this is a bump
 *      rather than an in-place upgrade for the same reason versions 3 through 6 were.
 *   8  2026-09-12 - the KEYS. `spellCanonKey` now drops apostrophes (spellKey.ts), so a version-7
 *      cache is keyed `o\`keil's radiation` where every lookup now asks `okeils radiation`: the
 *      rows are all right and none of them can be found. The owner saw it as 26 spells with no
 *      icon after the fix that was meant to give them one. Not upgradeable in place for the
 *      opposite reason to the bumps above - the data is complete, the index is stale - and a
 *      re-key on read would be a second copy of the key rule to keep byte-identical.
 *  10  2026-11-17 - the 2026-11-16 game patch moved the effect slots 173 -> 189 (spellsUsLayout.ts)
 *      and every build before this fix cached that file with no slots on any row, under the file's
 *      own size and mtime. The stamp matches, so only a bump makes the fixed reader parse it again.
 *  11  2026-11-30 - effect 79 (the hit a spell lands once, when cast) joins `hp`, because the
 *      client's figures now win over the wiki's (spellMetrics.ts, JOS-396 note). A version-10 cache
 *      carries no effect-79 slot, so Plague's 144 opening hit would stay missing until a re-parse.
 *  12  2026-12-11 - the KEYS again, additively: a spell whose own name ends in a numeral
 *      (`Cannibalize II`, spellNumeralNames.json) keeps its row under its own key as well as the
 *      family fold's (`clientSpellRow`, resistTypes.ts). A version-11 cache has no such key, so
 *      every by-name reader would keep reading the base spell's row until a re-parse.
 */
export const SPELL_RESIST_CACHE_VERSION = 12

/**
 * The client's spell files in the install this app resolved: `spells_us.txt`, or another
 * `spells_<suffix>.txt` when that one is missing (spellFiles.ts has the rule, owner 2026-11-23).
 */
export function clientSpellFiles(): SpellFiles {
  return resolveSpellFiles(effectiveEqRoot())
}

/** The client spell table, as it sits in the install this app resolved. See `clientSpellFiles`. */
export function spellTablePath(): string {
  return clientSpellFiles().table
}

function cachePath(): string {
  return join(app.getPath('userData'), 'spell-resist-cache.json')
}

function sourceStamp(path: string): { size: number; mtimeMs: number } | null {
  try {
    const st = statSync(path)
    return { size: st.size, mtimeMs: Math.round(st.mtimeMs) }
  } catch {
    return null
  }
}

/** A sink that assembles the table from its slices, whichever worker is posting them. */
function tableSink(): { table: SpellResistTable; sink: JsonChunkSink } {
  const table: SpellResistTable = {}
  return {
    table,
    sink: {
      head: (head) => {
        const { cacheError } = head as ResistTableWorkerHead
        if (cacheError !== undefined) logError('main:resistTable', { message: `spell-resist-cache write failed: ${cacheError}` })
      },
      chunk: (value) => {
        Object.assign(table, value as SpellResistTable)
      }
    }
  }
}

/**
 * The cache, read and parsed on a worker and handed back in slices (jsonChunkRead.ts): the 18 MB
 * file used to be a ~130 ms synchronous read-and-parse on this thread at the first con of a
 * session. Null for a missing, stale, torn or unreadable cache, exactly as before: the parse path
 * below then rebuilds it.
 */
async function readCache(stamp: { size: number; mtimeMs: number }): Promise<SpellResistTable | null> {
  const { table, sink } = tableSink()
  const res = await readJsonChunked(
    cachePath(),
    { key: 'table', expectHead: { version: SPELL_RESIST_CACHE_VERSION, size: stamp.size, mtimeMs: stamp.mtimeMs } },
    sink
  )
  return res.ok ? table : null
}

/**
 * Parse on the worker, which also WRITES THE CACHE before it replies. That write used to happen
 * here, and its `JSON.stringify` plus a synchronous write were 65 ms of this thread (perf audit,
 * 2026-10-20; `resistTableWorker.ts` has the rest). Still best-effort: a failed write is logged and
 * costs one re-parse next launch, nothing else.
 */
async function parseOnWorker(path: string, cache: ResistTableCacheTarget): Promise<SpellResistTable | null> {
  let worker: Worker
  try {
    worker = new Worker(join(__dirname, 'resistTableWorker.js'), { workerData: { path, cache } })
  } catch (err) {
    logError('main:resistTable', { message: 'resist table worker failed to start', err })
    return null
  }
  const { table, sink } = tableSink()
  const res = await receiveJsonChunks(worker, sink)
  if (res.ok) return table
  logError('main:resistTable', { message: res.stage === 'worker' ? `resist table worker error: ${res.error}` : res.error })
  return null
}

/**
 * WHY THE FAILURE HAS TWO NAMES (JOS-385). "Spell data unavailable — this needs your EverQuest
 * install's spells_us.txt" was one sentence for two unrelated problems, and it blamed the install
 * for both. The owner hit the SECOND one after a dev restart (the file was right where it always
 * is; the worker had not come back) and was told to go find his EverQuest folder.
 *
 *   'missing'    — nothing at the resolved path. The user's problem, and the path is the fix, so
 *                  the message says which folder was looked in.
 *   'unloadable' — the file is there and the parse did not produce a table (a worker that failed
 *                  to start, a parse error, a cache write that came back malformed). OUR problem,
 *                  and the error log is where it is written down.
 */
export type SpellTableState = 'loading' | 'ok' | 'missing' | 'unloadable'

async function load(path: string): Promise<SpellTableLoad<SpellResistTable>> {
  const stamp = sourceStamp(path)
  if (!stamp) return { table: null, state: 'missing', mtimeMs: null }
  const cached = await readCache(stamp)
  if (cached) return { table: cached, state: 'ok', mtimeMs: stamp.mtimeMs }
  const parsed = await parseOnWorker(path, { path: cachePath(), version: SPELL_RESIST_CACHE_VERSION, ...stamp })
  return { table: parsed, state: parsed ? 'ok' : 'unloadable', mtimeMs: stamp.mtimeMs }
}

/** Told after every load that produced a table (`onSpellTableLoaded`). */
const loadedListeners: (() => void)[] = []

/**
 * Call `fn` after every load that produced a table: the first read of a launch, and a re-read when
 * the EverQuest folder moves or a game patch rewrites the file. The buff timers' formulas ride the `buffTrust` define, and the table
 * is read after the engine has been told everything else, so the define goes out again then.
 */
export function onSpellTableLoaded(fn: () => void): void {
  loadedListeners.push(fn)
}

/**
 * `load`, then the listeners, on the next turn of the event loop: the memo stores the table when
 * this promise settles, and a listener that reads `spellTableNow()` must find it stored.
 */
async function loadAndTell(path: string): Promise<SpellTableLoad<SpellResistTable>> {
  const res = await load(path)
  if (res.table) setImmediate(() => loadedListeners.forEach((fn) => fn()))
  return res
}

/** The memo's stamp of the client file: its size and mtime, as the cache key reads them. */
function stampText(path: string): string | null {
  const stamp = sourceStamp(path)
  return stamp ? `${String(stamp.size)}:${String(stamp.mtimeMs)}` : null
}

// Loaded once per EverQuest folder, and again when that folder moves or the file in it changes (a
// game patch while the app runs; spellTableMemo.ts).
const memo = spellTableMemo(spellTablePath, loadAndTell, stampText)

/**
 * The table, loaded at most once per client file path and file stamp. Null means the client file is unreadable — a
 * SUPPORTED state (see the header), never an error the caller has to handle.
 */
export function spellTable(): Promise<SpellResistTable | null> {
  return memo.table()
}

/** Where the table stands right now, and the path it was looked for at. See `SpellTableState`. */
export function spellTableStatus(): { state: SpellTableState; path: string } {
  return memo.status()
}

/** The table if it is already resolved, else null. For synchronous readers (the fold). */
export function spellTableNow(): SpellResistTable | null {
  return memo.now()
}

/** The `spells_us.txt` mtime this run's table was read from — stamped into a generated baseline. */
export function spellsUsMtime(): number | null {
  return memo.mtime()
}

/** Test seam: install a table without touching the filesystem. */
export function installSpellTable(table: SpellResistTable | null, why: SpellTableState = 'unloadable'): void {
  memo.install(table, why)
}
