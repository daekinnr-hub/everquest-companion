// eoz-import.mts — the wiki's GitHub data pack (Eye of Zomm) folded into our data, under the revision
// rule (owner, 2026-11-28: "pull in all data ... make sure we don't REVERT changes ... the delta scrape
// should be applied AFTER the eye of zom stuff ... if we can parse the data better our rules win").
// The rules are sources/eozImport.ts; the measurements behind them are
// docs/community/audits/2026-11-28-eoz-pack-import.md.
//
//   npx tsx scripts/eoz-import.mts                 fold the cached pack in, write what changed
//   npx tsx scripts/eoz-import.mts --dry-run       the same report, nothing written
//   npx tsx scripts/eoz-import.mts --data-weight   also re-measure the data-weight ledger when it wrote
//   --root <repo>   data and caches from there
//
// Offline: reads the pack eoz-compare.mts cached (scripts/sources/cache/eoz), never GitHub, never the
// wiki. Needs the item and mob caches (gitignored; junctioned into a work tree): without their
// revision indexes it cannot tell a page we hold at a newer revision, so it refuses.
// Writes `mobs.json` (the NPC fields, last in each record) and `lootSets.json`.
// wiki-delta.sh runs it before the delta, so the delta's newer edits land after it, and again after
// the delta (the import is idempotent), so a page the delta read at the pack's own revision keeps
// the pack's fields, and a page it read at a newer revision keeps those its newer cached text still
// states (sources/eozImport.ts, STILL STATED).

import { spawnSync } from 'child_process'
import { existsSync, readFileSync, renameSync, writeFileSync } from 'fs'
import { basename, dirname, join, resolve } from 'path'
import { fileURLToPath } from 'url'
import { gunzipSync } from 'zlib'
import type { LootSetFile, MobData, MobEntry } from '../src/shared/types'
import { sameZone, wikiTitle } from './sources/eozCompare'
import { changeLine, importLootSets, importMobs, lootSetChanges, packFieldChanges, type HeldRev, type ImportPack, type LootSetImport, type MobImport, type PageSkip, type RevLookup, type TextLookup } from './sources/eozImport'
import { listedPages } from './sources/deltaSkip'
import { readRevIndex } from './sources/revIndex'

interface Args {
  root: string
  dry: boolean
  dataWeight: boolean
}

function parseArgs(argv: string[]): Args {
  const i = argv.indexOf('--root')
  const root = resolve(i >= 0 ? (argv[i + 1] ?? '.') : join(dirname(fileURLToPath(import.meta.url)), '..'))
  return { root, dry: argv.includes('--dry-run'), dataWeight: argv.includes('--data-weight') }
}

const readJson = (p: string): unknown => JSON.parse(readFileSync(p, 'utf8'))

const SOURCE = "eqlwiki.com via the wiki's GitHub data pack (Maergoth/EQL-EOZ, branch dataset, `lootSets`; scripts/eoz-import.mts)"

/** Every page our caches hold, by title: its recorded revision, and whether the item index could not record it. */
function heldRevisions(cache: string): RevLookup {
  const held = new Map<string, HeldRev>()
  const fam = (dir: string, list: string, unindexedFrom?: Set<number>): void => {
    const abs = join(cache, dir)
    if (!existsSync(abs)) return
    const revs = readRevIndex(abs).revs
    for (const p of listedPages(abs, list)) {
      const t = wikiTitle(p.title)
      if (held.has(t)) continue
      const rev = revs[String(p.pageid)]
      held.set(t, rev !== undefined ? { rev } : unindexedFrom?.has(p.pageid) ? { unindexed: true } : {})
    }
  }
  fam('mobs', 'mob-pages.json')
  const itemDir = join(cache, 'items')
  const baseline = existsSync(join(itemDir, 'item-pages.json'))
    ? new Set((readJson(join(itemDir, 'item-pages.json')) as { pageid: number }[]).map((p) => p.pageid))
    : new Set<number>()
  const deltaAdded = new Set(listedPages(itemDir, 'item-pages.json').map((p) => p.pageid).filter((id) => !baseline.has(id)))
  fam('items', 'item-pages.json', deltaAdded)
  fam('pages', 'pages.json')
  return (title) => held.get(wikiTitle(title))
}

/**
 * The cached wikitext of every page the mob and page caches list, by title (`page-<id>.wikitext`, the
 * revision their indexes record): what a page newer than the pack still states (eozImport.ts, STILL STATED).
 */
function heldTexts(cache: string): TextLookup {
  const files = new Map<string, string>()
  for (const [dir, list] of [['mobs', 'mob-pages.json'], ['pages', 'pages.json']] as const) {
    const abs = join(cache, dir)
    if (!existsSync(abs)) continue
    for (const p of listedPages(abs, list)) {
      const t = wikiTitle(p.title)
      if (!files.has(t)) files.set(t, join(abs, `page-${String(p.pageid)}.wikitext`))
    }
  }
  return (title) => {
    const file = files.get(wikiTitle(title))
    return file !== undefined && existsSync(file) ? readFileSync(file, 'utf8') : undefined
  }
}

/** The loot-set file with one set per line: small, and a changed set is a one-line diff. */
function lootSetJson(f: LootSetFile): string {
  const head = { source: f.source, packVersion: f.packVersion, packBuiltAt: f.packBuiltAt }
  const sets = Object.entries(f.sets).map(([k, v]) => `    ${JSON.stringify(k)}: ${JSON.stringify(v)}`)
  return `${JSON.stringify(head, null, 2).replace(/\n}$/, ',')}\n  "sets": {\n${sets.join(',\n')}\n  }\n}\n`
}

function writeAtomic(path: string, data: string): void {
  writeFileSync(`${path}.tmp`, data, 'utf8')
  renameSync(`${path}.tmp`, path)
}

function skipLine(what: string, skipped: PageSkip[]): string {
  if (skipped.length === 0) return `  ${what}: none skipped`
  const older = skipped.filter((s) => s.why === 'older')
  const unindexed = skipped.filter((s) => s.why === 'unindexed')
  const eg = older.slice(0, 6).map((s) => `${s.title} (pack ${String(s.pack)} < ours ${String(s.ours)})`)
  return `  ${what}: ${String(older.length)} skipped as newer in our cache than in the pack${eg.length ? ` (${eg.join(', ')})` : ''}; ${String(unindexed.length)} skipped as delta-added pages with no recorded revision`
}

/** The cached pack, or a refusal: without the item and mob revision indexes no page can be checked. */
function loadPack(cache: string): ImportPack {
  const gz = join(cache, 'eoz/eqlwiki-eye-of-zomm-data.json.gz')
  if (!existsSync(gz)) {
    console.error(`No cached pack at ${gz}: run \`npx tsx scripts/eoz-compare.mts\` first.`)
    process.exit(1)
  }
  if (!existsSync(join(cache, 'items/index.json')) || !existsSync(join(cache, 'mobs/index.json'))) {
    console.error('The item and mob caches (with their revision indexes) are missing from this checkout: junction them in (DATA_REFRESH.md, caches). Nothing imported.')
    process.exit(1)
  }
  return JSON.parse(gunzipSync(readFileSync(gz)).toString('utf8')) as ImportPack
}

const eg = (examples: string[], sep: string): string => (examples.length ? `   e.g. ${examples.join(sep)}` : '')

function report(before: { mobs: MobEntry[]; sets: LootSetFile | null }, mobs: MobImport, sets: LootSetImport): void {
  const setChange = lootSetChanges(before.sets, sets.file)
  console.log('\nNew or changed pack fields:')
  for (const [f, c] of Object.entries(packFieldChanges(before.mobs, mobs.mobs))) console.log(`  ${changeLine(`mobs.${f}`, c)}${eg(c.examples.slice(0, 3), ' | ')}`)
  console.log(`  ${changeLine('lootSets', setChange)}${eg(setChange.examples, ' ')}`)
  const having = (f: 'class' | 'raidZones' | 'categoryZones'): string => String(mobs.mobs.filter((m) => m[f] !== undefined).length)
  console.log(`  now: class on ${having('class')} mobs, raidZones on ${having('raidZones')}, categoryZones on ${having('categoryZones')}; ${String(Object.keys(sets.file.sets).length)} loot sets`)
  console.log(skipLine('NPC pages', mobs.skipped))
  if (mobs.restated.length > 0) console.log(`  of them, ${String(mobs.restated.length)} keep the pack fields their newer text still states${eg(mobs.restated.slice(0, 6), ', ')}`)
  console.log(skipLine('loot-set pages', sets.skipped))
  if (mobs.raidRowsSkipped > 0) console.log(`  raid-instance rows skipped (their zone page is newer in our cache): ${String(mobs.raidRowsSkipped)}`)
}

/** Writes each file whose text changed (line endings aside); true when any was written. */
function writeChanged(files: [path: string, text: string][], dry: boolean): boolean {
  const changed = files.filter(([path, text]) => !existsSync(path) || readFileSync(path, 'utf8').replace(/\r\n/g, '\n') !== text)
  const names = changed.map(([path]) => basename(path))
  if (dry) {
    console.log(`\nDry run: nothing written (${names.length ? `would change ${names.join(', ')}` : 'nothing would change'}).`)
    return false
  }
  for (const [path, text] of changed) writeAtomic(path, text)
  console.log(`\n${names.length ? `Wrote ${names.join(', ')}` : 'Nothing changed'}.`)
  return changed.length > 0
}

function main(): void {
  const a = parseArgs(process.argv.slice(2))
  const cache = join(a.root, 'scripts/sources/cache')
  const pack = loadPack(cache)
  const mobsPath = join(a.root, 'src/renderer/src/data/eqlegends/mobs.json')
  const setsPath = join(a.root, 'src/renderer/src/data/eqlegends/lootSets.json')
  const itemsStamp = (readJson(join(a.root, 'src/main/data/items.json')) as { scrapedAt: string }).scrapedAt
  const mobFile = readJson(mobsPath) as MobData
  const ourStamp = [itemsStamp, mobFile.scrapedAt].sort().at(-1) ?? ''
  const packFirst = Date.parse(ourStamp) <= Date.parse(pack.meta.generatedAt)
  const held = heldRevisions(cache)

  console.log(`Pack ${pack.meta.version ?? '?'} built ${pack.meta.generatedAt}; our data stamped ${ourStamp} (${packFirst ? 'before' : 'after'} the pack). 0 network requests.`)
  const mobs = importMobs(mobFile.mobs, pack, held, { packFirst, sameZone, heldText: heldTexts(cache) })
  const sets = importLootSets(pack, held, packFirst, SOURCE)
  report({ mobs: mobFile.mobs, sets: existsSync(setsPath) ? (readJson(setsPath) as LootSetFile) : null }, mobs, sets)

  const wrote = writeChanged([[mobsPath, JSON.stringify({ ...mobFile, mobs: mobs.mobs }, null, 2)], [setsPath, lootSetJson(sets.file)]], a.dry)
  if (wrote && a.dataWeight) {
    const r = spawnSync(process.execPath, ['--expose-gc', '--import', 'tsx', join(a.root, 'scripts/gen-data-weight.mts')], { cwd: a.root, stdio: 'inherit' })
    if (r.status !== 0) process.exitCode = 1
  }
}

main()
