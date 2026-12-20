// build-quest-pack.mts — the Quests tab's three data files, rebuilt offline. `npm run build:quest-pack`.
//
//   npx tsx scripts/build-quest-pack.mts                      # rebuild; writes only what changed
//   npx tsx scripts/build-quest-pack.mts --check              # nothing written; exit 1 when a file would change
//   npx tsx scripts/build-quest-pack.mts --item-cache=<dir>   # the item cache of another checkout (the main clone's)
//
// ZERO wiki requests, ever: no network code is imported. It reads committed files only
// (quests.json, items.json, mobs.json, the quest wikitext cache, the redirect list) plus
// `scripts/sources/cache/quest-pack/item-where.json`, the vendor rows and ground-spawn sentences of
// the item pages. That extract is itself re-read from the gitignored item cache
// (`scripts/sources/cache/items`) whenever this checkout has one (the delta's work tree does, by
// junction), and is committed with the data; a checkout without the cache builds from the
// committed extract and says so.
//
// Writes src/renderer/src/data/eqlegends/{questDetails,questItems,questNpcs}.json in their SLIM form
// (no step id or order, no item `usedBy`: src/shared/quests/questPackCodec.ts derives them at load;
// the renderer build ships a packed form, scripts/vite/questPackPlugin.ts). Types:
// src/shared/quests/types.ts. quests.json and items.json are engine inputs and are never written.
// Also writes questReads.json, the text each item a step says to read prints when right-clicked
// (scripts/sources/questReads.ts): an ENGINE INPUT (quest_reads.rs embeds it), so a change to it
// runs the cargo tests.
// Run it after anything rewrites quests.json, items.json or mobs.json (docs/community/agent/DATA_REFRESH.md).

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isMain } from './sources/isMain'
import { addItemPages } from './sources/questItemWhere'
import type { ItemWhereFile } from './sources/questItemWhere'
import { buildQuestPack, ITEM_WHERE_FILE, PACK_FILES, packJson, slimQuestPack } from './sources/questPack'
import type { QuestPack } from './sources/questPack'
import { readQuestPackInputs } from './sources/questPackInputs'
import { buildQuestReads, QUEST_READS_FILE, questReadsJson } from './sources/questReads'
import { readQuestReviews } from './sources/questReviewStore'
import { packQuestObservations } from './sources/questObservations'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const DEFAULT_ITEM_CACHE = 'scripts/sources/cache/items'
const WHERE_NOTE =
  'Vendor rows (|soldby) and ground-spawn sentences of the item pages, extracted from the item cache by scripts/build-quest-pack.mts. ' +
  'soldBy rows are [vendor, zone, area, y, x, z]. Do not edit: re-run the script where the item cache exists.'

/** `text` as the file should hold it, LF; compared against the file with its line ends folded. */
function differs(path: string, text: string): boolean {
  return !existsSync(path) || readFileSync(path, 'utf8').replace(/\r\n/g, '\n') !== text
}

function sortedRecord<T>(rec: Record<string, T>): Record<string, T> {
  return Object.fromEntries(Object.keys(rec).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)).map((k) => [k, rec[k]]))
}

/** The extract as its file's text: one item per line under each of its two maps. */
export function whereJson(file: ItemWhereFile): string {
  const map = (rec: Record<string, unknown>): string => {
    const lines = Object.entries(sortedRecord(rec)).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`)
    return lines.length === 0 ? '{}' : `{\n${lines.join(',\n')}\n}`
  }
  return `{\n"note": ${JSON.stringify(file.note)},\n"pages": ${String(file.pages)},\n"soldBy": ${map(file.soldBy)},\n"ground": ${map(file.ground)}\n}\n`
}

/** The extract read fresh from an item cache (every `batch-*.json` under `dir`). */
export function extractItemWhere(dir: string): ItemWhereFile {
  const file: ItemWhereFile = { note: WHERE_NOTE, pages: 0, soldBy: {}, ground: {} }
  for (const name of readdirSync(dir).filter((n) => n.startsWith('batch-') && n.endsWith('.json')).sort()) {
    const pages: unknown = JSON.parse(readFileSync(join(dir, name), 'utf8'))
    if (Array.isArray(pages)) addItemPages(file, pages as Parameters<typeof addItemPages>[1])
  }
  return file
}

interface Options {
  check: boolean
  itemCache: string
}

function options(argv: readonly string[]): Options {
  const cache = argv.find((a) => a.startsWith('--item-cache='))?.slice('--item-cache='.length)
  const unknown = argv.filter((a) => a !== '--check' && !a.startsWith('--item-cache='))
  if (unknown.length > 0) throw new Error(`unknown argument: ${unknown.join(' ')}`)
  return { check: argv.includes('--check'), itemCache: resolve(ROOT, cache ?? DEFAULT_ITEM_CACHE) }
}

/** The extract: from the item cache when this checkout has one, else the committed copy. */
function itemWhere(opts: Options, writes: Map<string, string>): ItemWhereFile {
  const path = join(ROOT, ITEM_WHERE_FILE)
  if (existsSync(opts.itemCache)) {
    const fresh = extractItemWhere(opts.itemCache)
    writes.set(ITEM_WHERE_FILE, whereJson(fresh))
    console.log(`item cache ${opts.itemCache}: ${String(fresh.pages)} item pages, ${String(Object.keys(fresh.soldBy).length)} with vendors, ${String(Object.keys(fresh.ground).length)} ground spawns`)
    return fresh
  }
  if (!existsSync(path)) throw new Error(`no item cache at ${opts.itemCache} and no committed ${ITEM_WHERE_FILE}: run this where the item cache exists, or pass --item-cache=<dir>`)
  console.log(`no item cache at ${opts.itemCache}: vendors and ground spawns come from the committed ${ITEM_WHERE_FILE}`)
  return JSON.parse(readFileSync(path, 'utf8')) as ItemWhereFile
}

function summary(pack: QuestPack): void {
  const details = Object.values(pack.details)
  const from = (s: string): number => details.filter((d) => d.stepsFrom === s).length
  const items = Object.values(pack.items)
  const npcs = Object.values(pack.npcs)
  console.log(`quests with a detail record: ${String(details.length)}; steps from a checklist ${String(from('checklist'))}, from the walkthrough ${String(from('walkthrough'))}`)
  console.log(`items: ${String(items.length)}; with a source ${String(items.filter((i) => i.sources.length > 0).length)}; no item page ${String(items.filter((i) => i.noPage).length)}`)
  console.log(`npcs: ${String(npcs.length)}; no mob page ${String(npcs.filter((n) => n.noPage).length)}`)
  if (pack.missing.length > 0) console.log(`quest pages not in the cache (no detail): ${pack.missing.join(' | ')}`)
}

function main(): void {
  const opts = options(process.argv.slice(2))
  const writes = new Map<string, string>()
  const where = itemWhere(opts, writes)
  const packInputs = readQuestPackInputs(ROOT)
  const pack = buildQuestPack(packInputs, where, readQuestReviews(ROOT))
  // the owner's observations (scripts/sources/quest-observations/): kept through wiki updates until the page says them
  const observed = packQuestObservations(pack.details, ROOT)
  // The files hold the slim form: no step id or order, no `usedBy` (the loader derives them).
  const slim = slimQuestPack(pack)
  for (const r of observed.retired) console.log(`owner observation retired, the wiki says it now (remove it from the store by hand): ${r}`)
  for (const u of observed.unmatched) console.log(`owner observation whose step matches nothing on the page (kept): ${u}`)
  writes.set(PACK_FILES.details, packJson(slim.details))
  writes.set(PACK_FILES.items, packJson(slim.items))
  writes.set(PACK_FILES.npcs, packJson(slim.npcs))
  const reads = buildQuestReads({ root: ROOT, members: packInputs.members, details: pack.details })
  writes.set(QUEST_READS_FILE, questReadsJson(reads.reads))
  summary(pack)
  console.log(`read texts: ${String(Object.keys(reads.reads).length)} items; no text for ${String(reads.noText.length)}${reads.noText.length > 0 ? ` (${reads.noText.join(' | ')})` : ''}`)
  for (const n of reads.notes) console.log(`read text: ${n}`)
  const changed = [...writes].filter(([file, text]) => differs(join(ROOT, file), text))
  for (const [file, text] of changed) {
    console.log(`${opts.check ? 'would change' : 'wrote'} ${file} (${String(Buffer.byteLength(text))} bytes)`)
    if (opts.check) continue
    mkdirSync(dirname(join(ROOT, file)), { recursive: true })
    writeFileSync(join(ROOT, file), text, 'utf8')
  }
  if (changed.length === 0) console.log('all files are current: nothing written')
  if (opts.check && changed.length > 0) process.exitCode = 1
}

if (isMain(import.meta.url)) main()
