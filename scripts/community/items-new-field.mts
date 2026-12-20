// scripts/community/items-new-field.mts — TAKE A NEW ITEM-PARSER FIELD INTO items.json, OFFLINE (DATA_REFRESH.md,
// "A new field from an existing parser"). Re-parses every page of the item cache with the current parser
// (`scrape-items.ts toEntry`) and, on each stored record of that page, sets the named fields from the re-parse
// ONLY where the re-parse reproduces the record's other fields exactly (a page edited after the cache keeps its
// record as it is; the next delta folds the field in). A record's `otherNames` (the redirect pass) is not a parser
// field and is left alone. Zero requests.
//
//   npx tsx scripts/community/items-new-field.mts --fields replaces,replacedBy --cache <main clone>/scripts/sources/cache/items [--dry-run]
//
// First run: 2026-12-15, `replaces` and `replacedBy` (main/itemReplacedParse.ts). 2026-12-16: `soldBy` after a parser
// fix; a field the record already holds keeps its place, so only the records whose value moved change.

import { readFileSync, readdirSync, writeFileSync } from 'fs'
import { join, resolve } from 'path'
import { isItemPage, toEntry } from '../scrape-items'
import type { ItemDbEntry, ItemDbFile } from '../../src/main/itemsDb'

const OUT = resolve(import.meta.dirname, '../../src/main/data/items.json')

interface CachedPage {
  title?: string
  revisions?: { slots?: { main?: { content?: string } } }[]
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name)
  return i < 0 ? undefined : process.argv[i + 1]
}

/** The batch file's pages, whatever its wrapper (a list, `query.pages`, a keyed object). */
function pagesOf(j: unknown): CachedPage[] {
  const top = (j as { query?: { pages?: unknown }; pages?: unknown }).query?.pages ?? (j as { pages?: unknown }).pages ?? j
  return (Array.isArray(top) ? top : Object.values(top as object)) as CachedPage[]
}

/** Every cached item page. */
function* cachedPages(dir: string): Generator<{ title: string; wikitext: string }> {
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.json'))) {
    for (const p of pagesOf(JSON.parse(readFileSync(join(dir, f), 'utf8')))) {
      const wikitext = p.revisions?.[0]?.slots?.main?.content
      if (typeof p.title === 'string' && typeof wikitext === 'string' && isItemPage(wikitext)) yield { title: p.title, wikitext }
    }
  }
}

/** The record's parser fields, keys sorted, without the new fields and the redirect pass's names. */
function rest(e: ItemDbEntry, fields: readonly string[]): string {
  const kept = Object.entries(e).filter(([k]) => !fields.includes(k) && k !== 'otherNames')
  return JSON.stringify(Object.fromEntries(kept.sort((a, b) => a[0].localeCompare(b[0]))))
}

interface Tally {
  /** records already given the fields (a page can sit in several batch files) */
  done: Set<ItemDbEntry>
  pages: number
  gained: number
  stale: number
}

/** The new fields from `fresh` onto each stored record of its page that it reproduces; a record that moved is counted, not touched. */
function takeFields(fresh: ItemDbEntry, stored: readonly ItemDbEntry[], fields: readonly string[], tally: Tally): void {
  const has = fields.some((f) => f in fresh)
  for (const rec of stored.filter((r) => !tally.done.has(r))) {
    if (rest(rec, fields) !== rest(fresh, fields)) {
      if (has) tally.stale++
      continue
    }
    tally.done.add(rec)
    const from = fresh as unknown as Record<string, unknown>
    const kept = Object.entries(rec).filter(([k]) => !fields.includes(k) || k in fresh)
    const taken = fields.filter((f) => f in fresh).map((f) => [f, from[f]] as const)
    for (const k of Object.keys(rec)) Reflect.deleteProperty(rec, k)
    // fromEntries keeps a key where it first stands and takes its last value
    Object.assign(rec, Object.fromEntries([...kept, ...taken]))
    if (has) tally.gained++
  }
}

function main(): void {
  const fields = (arg('--fields') ?? '').split(',').filter((f) => f !== '')
  const cache = arg('--cache')
  if (fields.length === 0 || cache === undefined) throw new Error('usage: --fields a,b --cache <item cache dir> [--dry-run]')
  const file = JSON.parse(readFileSync(OUT, 'utf8')) as ItemDbFile
  const byPage = new Map<string, ItemDbEntry[]>()
  for (const e of Object.values(file.items)) byPage.set(e.page, [...(byPage.get(e.page) ?? []), e])
  const tally: Tally = { done: new Set(), pages: 0, gained: 0, stale: 0 }
  for (const { title, wikitext } of cachedPages(cache)) {
    const fresh = toEntry(title, wikitext)
    const stored = byPage.get(title)
    if (fresh === null || stored === undefined) continue
    tally.pages++
    takeFields(fresh, stored, fields, tally)
  }
  console.log(`cached item pages matched: ${String(tally.pages)}; records carrying ${fields.join('/')}: ${String(tally.gained)}; pages stating it whose record the cache no longer reproduces: ${String(tally.stale)}`)
  if (process.argv.includes('--dry-run')) return
  writeFileSync(OUT, JSON.stringify(file), 'utf8')
}

main()
