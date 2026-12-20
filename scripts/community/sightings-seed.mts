// scripts/community/sightings-seed.mts — rebuild src/shared/sightingsSeed.json, the mobs the maintainer's logs (and any
// player's logs handed to the project) saw looted in a raid, a Dungeon Crawl or the open world, so a new player sees
// those place chips from day one (owner 2026-12-16; shared/mobPlace.ts reads it, the player's own loot always first).
//
//   node --import tsx scripts/community/sightings-seed.mts [--logs <dir>]... [--parity <path to parity binary>] [--out <file>]
//     [--cache <dir>] [--full] [--mob <name>]... [--dropped]
//
// `--logs` (repeatable): a folder of eqlog_<Name>_<server>.txt files, `companion-archive/*.log.gz` and `.bak` beside them
// read too. Default: the game's Logs folder and every `player-logs/<who>/extracted` of the main clone. Every character
// found is read. `--mob` prints one mob's visits and zones, `--dropped` every name and place left out: to the screen, never
// to the file.
//
// HOW: the REAL engine fold (seedFold.mts), so a row's place is `loot_place.rs`'s and the crawl join `lootPlace.ts`'s.
// What becomes of the rows (the minimum, what is dropped, what the file holds) is shared/sightingsSeed.ts's. The file
// holds mob names and places: no player, character, date, zone or item. Build parity first when it is stale:
// `cargo build --release -p parity` in engine/.
//
// INCREMENTAL as voidling-seed.mts is (voidlingSeedLib.mts): each file's sightings are kept in `--cache` (default
// `%LOCALAPPDATA%/everquest-companion-sightings-seed`, outside the repo), so a run folds only what changed.

import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { asCrawlKillsSnap } from '../../src/shared/crawlKills'
import { isAcquisition } from '../../src/shared/lootDisposition'
import { crawlStays, lootRowPlace } from '../../src/shared/lootPlace'
import type { MobEntry } from '../../src/shared/mobTypes'
import { mobKey, raidFactsOf } from '../../src/shared/planner/itemSupply'
import { mobIsRaidOnly } from '../../src/shared/raidOnly'
import { buildSightings, MIN_VISITS, SEED_PLACES, sightingsOf, visitsByMob, type KnownMob, type SeedPlace, type Sighting } from '../../src/shared/sightingsSeed'
import type { LootEvent, RaidTarget } from '../../src/shared/types'
import { engineFormula, type FormulaPattern } from './parityFormula.mjs'
import { foldFile, historyOf, MAIN_CLONE, parityBinary, type HistoryFile } from './seedFold.mjs'
import { readSources, type FoldedFile } from './voidlingSeedLib.mjs'

/** The engine sources that decide a row's place: the parser, the fold's own files, `loot`, `loot_place` and `crawl_kills`,
 *  parity, the message table. */
const FORMULA: FormulaPattern[] = [
  'engine/crates/eqlog/',
  /^engine\/crates\/fold\/src\/[^/]+\.rs$/,
  /^engine\/crates\/fold\/src\/modules\/(loot|loot_place|crawl_kills)\.rs$/,
  'engine/crates/parity/',
  'src/main/data/messageOverlay.baseline.json'
]

const args = (name: string): string[] => process.argv.flatMap((a, i) => (a === name ? [process.argv[i + 1] ?? ''] : [])).filter((v) => v !== '')

const given = join(MAIN_CLONE, 'player-logs')
const folders = args('--logs').length > 0
  ? args('--logs')
  : ['C:/Users/Public/Daybreak Game Company/Installed Games/EverQuest Legends/Logs', ...(existsSync(given) ? readdirSync(given).map((n) => join(given, n, 'extracted')) : [])]
const namesIn = (dir: string): string[] => readdirSync(dir).flatMap((f) => /^eqlog_([^_]+_[^_.]+)\.txt$/.exec(f)?.[1] ?? [])
const sources: HistoryFile[] = folders.filter((d) => existsSync(d)).flatMap((dir) => namesIn(dir).flatMap((who) => historyOf(dir, who)))
if (sources.length === 0) throw new Error(`no eqlog_<Name>_<server>.txt in ${folders.join(', ')}`)
const parity = parityBinary(args('--parity')[0])
const out = args('--out')[0] ?? resolve('src/shared/sightingsSeed.json')

const tmp = mkdtempSync(join(tmpdir(), 'sightings-seed-'))
/** One history file through the engine: its loot rows that name a corpse and a place, the crawls joined. */
async function fold(s: HistoryFile): Promise<FoldedFile<Sighting>> {
  const { tz, stateOf } = await foldFile(parity, tmp, s)
  return { tz, rows: sightingsOf((stateOf('loot') ?? []) as LootEvent[], crawlStays(asCrawlKillsSnap(stateOf('crawlKills')))) }
}

const own = (rel: string): string => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8').replace(/\r\n/g, '\n')
/** What the kept folds depend on: the functions that read a log, and the engine. Not the rules that make the seed of them. */
const version = createHash('sha256')
  .update(JSON.stringify({ code: [fold, foldFile, sightingsOf, crawlStays, lootRowPlace, isAcquisition].map(String), engine: engineFormula(parity, FORMULA) }))
  .digest('hex')
const cache = args('--cache')[0] ?? join(process.env.LOCALAPPDATA ?? join(homedir(), '.cache'), 'everquest-companion-sightings-seed')
let read: Awaited<ReturnType<typeof readSources<Sighting, HistoryFile>>>
try {
  read = await readSources<Sighting, HistoryFile>({ sources, cache, version, fold, full: process.argv.includes('--full') })
} finally {
  rmSync(tmp, { recursive: true, force: true })
}

const data = (name: string): unknown => JSON.parse(own(`../../src/renderer/src/data/eqlegends/${name}`))
const roster = raidFactsOf((data('bosses.json') as { targets: RaidTarget[] }).targets).mobs
const known = new Map<string, KnownMob>([...roster].map((key) => [key, { zones: [], raidTarget: true }]))
for (const m of (data('mobs.json') as { mobs: MobEntry[] }).mobs) {
  for (const key of new Set([m.name, m.page, ...(m.otherNames ?? [])].map(mobKey))) {
    const had = known.get(key)
    const zones = [...(m.zones ?? []), ...(m.categoryZones ?? []), ...(m.raidZones ?? [])]
    known.set(key, { zones: [...(had?.zones ?? []), ...zones], raidTarget: had?.raidTarget === true || mobIsRaidOnly(m) })
  }
}
const visits = visitsByMob(read.files.flatMap((f) => f.rows))
const { seed, unknown, single } = buildSightings(visits, (key) => known.get(key))
writeFileSync(out, JSON.stringify(seed, null, 1) + '\n')

sources.forEach((s, i) => {
  console.log(`${basename(s.path)}: ${String(read.files[i].rows.length)} sightings`)
})
for (const name of args('--mob')) console.log(name, JSON.stringify(visits.get(mobKey(name)) ?? 'never looted'))
const count = (rows: readonly { place: SeedPlace }[]): string => SEED_PLACES.map((p) => `${String(rows.filter((r) => r.place === p).length)} ${p}`).join(', ')
console.log(`${String(visits.size)} names looted in a place; left out: ${String(unknown.length)} the wiki and the roster do not know, and places one lone visit does not carry (${count(single)})`)
if (process.argv.includes('--dropped')) console.log([...unknown.map((u) => `unknown ${u.mob} ${JSON.stringify(u.visits)}`), ...single.map((s) => `single ${s.mob} ${s.place}`)].join('\n'))
console.log(`${String(new Set(SEED_PLACES.flatMap((p) => seed[p])).size)} mobs placed (${SEED_PLACES.map((p) => `${String(seed[p].length)} ${p}`).join(', ')}), ${String(MIN_VISITS)} visits at least -> ${out}`)
console.log(`folded ${String(read.stats.folded)} of ${String(sources.length)} files (cache ${cache}), probe ${read.stats.probe}`)
