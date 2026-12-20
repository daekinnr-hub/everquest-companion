// gen-succor-points.mts — writes src/shared/succorPoints.json: each zone's succor point (where Pick Difficulty and
// Succor/Evacuate put you), read from the wiki's zone pages and the Travel Guide's "Evacuate Locations" table
// (shared/succor.ts has the rules). Offline: it reads the caches the wiki delta keeps, never the wiki:
//   - the committed page cache (scripts/sources/cache/pages): the Travel Guide and the zone pages no DB keys;
//   - the item cache (scripts/sources/cache/items, gitignored; `--item-cache=<dir>` from a worktree): most zone pages
//     live there. Without it, the zone-page points the committed file already has from it are kept as they are, so a
//     checkout with no item cache rebuilds the same file (gen-zone-recommended.mts keeps its ZEM rows the same way).
//
// THE APP HAS NO MANUAL OVERRIDES FOR SUCCOR POINTS (owner, 2026-12-18): a point found in game (a /loc after Pick
// Difficulty) goes on the wiki, the zone page or the Travel Guide, and the next delta brings it in. scripts/community/
// wiki-delta.sh runs this after every delta (through gen-stamped) and then `--check`, so the data commit carries it.
//
//   node --import tsx scripts/community/gen-succor-points.mts [--item-cache=<dir>] [--maps "<EQ install>/maps"]
//   node --import tsx scripts/community/gen-succor-points.mts --check   # exit 1, naming each zone, when the committed
//                                                                       # file is not what the caches give
// Every run prints what changed against the file it replaces (zones added, removed, moved) and every entry left out
// (no numbers, a 0, 0 placeholder, a zone the app's table lacks). With --maps it also checks each point against its
// zone's map files (read only): a point outside the drawn extent is printed, so a wiki typo shows before it ships.

import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildSuccor, EVAC_TABLE_PAGE, succorField, succorSpot, type SuccorBuild, type SuccorPoint } from '../../src/shared/succor'

const ROOT = fileURLToPath(new URL('../..', import.meta.url))
const CACHE = join(ROOT, 'scripts/sources/cache/pages')
const ITEM_CACHE = join(ROOT, 'scripts/sources/cache/items')
const OUT = join(ROOT, 'src/shared/succorPoints.json')

/** The page cache's pages, in page-id order (the list's own order). */
export function cachedPages(dir = CACHE): { title: string; text: string }[] {
  const list = JSON.parse(readFileSync(join(dir, 'pages.json'), 'utf8')) as { pageid: number; title: string }[]
  return list.flatMap((p) => {
    const f = join(dir, `page-${String(p.pageid)}.wikitext`)
    return existsSync(f) ? [{ title: p.title, text: readFileSync(f, 'utf8') }] : []
  })
}

interface BatchPage {
  ns?: number
  title?: string
  revisions?: { slots?: { main?: { content?: string } } }[]
}

/** A batch page as a zone page (ns 0, no redirect, a Succor/Evacuate row, a title not yet taken), or null. */
function zonePageOf(p: BatchPage, seen: ReadonlySet<string>): { title: string; text: string } | null {
  const text = p.revisions?.[0]?.slots?.main?.content
  if (p.title === undefined || text == null || (p.ns ?? 0) !== 0 || seen.has(p.title) || /^\s*#REDIRECT/i.test(text)) return null
  return succorField(text) === null ? null : { title: p.title, text }
}

/** The item cache's zone pages (a Succor/Evacuate row, no redirect), batch by batch in name order; a title in `skip`
 *  (the page cache holds it, newer) is left out. */
export function itemCacheZonePages(dir: string, skip: ReadonlySet<string>): { title: string; text: string }[] {
  const out: { title: string; text: string }[] = []
  const seen = new Set(skip)
  for (const name of readdirSync(dir).filter((n) => n.startsWith('batch-') && n.endsWith('.json')).sort()) {
    const batch: unknown = JSON.parse(readFileSync(join(dir, name), 'utf8'))
    if (!Array.isArray(batch)) continue
    for (const p of batch as BatchPage[]) {
      const page = zonePageOf(p, seen)
      if (page === null) continue
      seen.add(page.title)
      out.push(page)
    }
  }
  return out
}

/** The committed file, [] when absent. */
export function committedPoints(file = OUT): SuccorPoint[] {
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as SuccorPoint[]) : []
}

/** What the build reads: the page cache, then the item cache's zone pages, or (no item cache) the committed points
 *  that came from it, kept. */
export function succorSources(itemCache = ITEM_CACHE, committed = committedPoints()): { pages: { title: string; text: string }[]; kept: SuccorPoint[]; itemCache: boolean } {
  const pages = cachedPages()
  const titles = new Set(pages.map((p) => p.title))
  if (existsSync(itemCache)) return { pages: [...pages, ...itemCacheZonePages(itemCache, titles)], kept: [], itemCache: true }
  return { pages, kept: committed.filter((p) => p.page !== EVAC_TABLE_PAGE && !titles.has(p.page)), itemCache: false }
}

/** The zones whose point differs between two files: added, removed, moved (or re-sourced). */
export function succorChanges(before: readonly SuccorPoint[], after: readonly SuccorPoint[]): string[] {
  const a = new Map(before.map((p) => [p.zone, p]))
  const b = new Map(after.map((p) => [p.zone, p]))
  const out: string[] = []
  const said = (p: SuccorPoint): string => `${p.loc.join(', ')} (${p.page}${p.note === '' ? '' : `: ${p.note}`})`
  for (const z of [...new Set([...a.keys(), ...b.keys()])].sort()) {
    const [x, y] = [a.get(z), b.get(z)]
    if (x === undefined && y !== undefined) out.push(`+ ${z} ${said(y)}`)
    else if (x !== undefined && y === undefined) out.push(`- ${z} ${said(x)}`)
    else if (x !== undefined && y !== undefined && JSON.stringify(x) !== JSON.stringify(y)) out.push(`~ ${z} ${said(x)} -> ${said(y)}`)
  }
  return out
}

/** The file as committed: one point a line, so a delta's diff reads row by row. */
export function succorJson(b: SuccorBuild): string {
  return `[\n${b.points.map((p) => JSON.stringify(p)).join(',\n')}\n]\n`
}

/** The drawn extent of a zone's map files (every `<stem>.txt` and `<stem>_N.txt`); null with none. */
function extentOf(maps: string, stem: string): { x0: number; x1: number; y0: number; y1: number } | null {
  const files = readdirSync(maps).filter((f) => new RegExp(`^${stem}(_\\d+)?\\.txt$`, 'i').test(f))
  let e: { x0: number; x1: number; y0: number; y1: number } | null = null
  const add = (x: number, y: number): void => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return
    e = e === null ? { x0: x, x1: x, y0: y, y1: y } : { x0: Math.min(e.x0, x), x1: Math.max(e.x1, x), y0: Math.min(e.y0, y), y1: Math.max(e.y1, y) }
  }
  for (const f of files) {
    for (const line of readFileSync(join(maps, f), 'latin1').split(/\r?\n/)) {
      const n = line.slice(1).split(',').map((t) => Number(t.trim()))
      if (line.startsWith('L')) {
        add(n[0], n[1])
        add(n[3], n[4])
      } else if (line.startsWith('P')) add(n[0], n[1])
    }
  }
  return e
}

function main(): void {
  const argv = process.argv.slice(2)
  const at = argv.indexOf('--maps')
  const maps = at < 0 ? null : argv[at + 1]
  const cacheArg = argv.find((a) => a.startsWith('--item-cache='))?.slice('--item-cache='.length)
  const before = committedPoints()
  const src = succorSources(cacheArg === undefined ? ITEM_CACHE : resolve(ROOT, cacheArg), before)
  const b = buildSuccor(src.pages, src.kept)
  const changes = succorChanges(before, b.points)
  if (!src.itemCache) console.log(`no item cache: ${String(src.kept.length)} zone-page points it gave are kept as committed`)
  if (argv.includes('--check')) {
    process.exitCode = check(b, changes)
    return
  }
  writeFileSync(OUT, succorJson(b))
  console.log(`${String(b.points.length)} succor points written to src/shared/succorPoints.json; ${String(changes.length)} zones changed`)
  for (const c of changes) console.log(`  ${c}`)
  for (const s of b.skipped) console.log(`  left out: ${s.page}: "${s.entry}" (${s.why})`)
  if (maps !== null) mapCheck(maps, b.points)
}

/** --check: 0 when the committed file is what the caches give, else 1 with each zone named. */
function check(b: SuccorBuild, changes: readonly string[]): number {
  if (changes.length === 0 && readFileSync(OUT, 'utf8').replace(/\r\n/g, '\n') === succorJson(b)) {
    console.log(`succor points: the committed file is what the caches give (${String(b.points.length)} zones)`)
    return 0
  }
  console.error('SUCCOR POINTS DRIFT: src/shared/succorPoints.json is not what the caches give; re-run this script without --check')
  for (const c of changes) console.error(`  ${c}`)
  return 1
}

/** --maps: each point against its zone's map files; one off the drawn extent is printed. */
function mapCheck(maps: string, points: readonly SuccorPoint[]): void {
  for (const p of points) {
    const e = extentOf(maps, p.zone)
    const s = succorSpot(p)
    if (e === null) console.log(`  no map: ${p.zone}`)
    else if (s.x < e.x0 || s.x > e.x1 || s.y < e.y0 || s.y > e.y1) console.log(`  OUTSIDE the map: ${p.zone} ${p.loc.join(', ')} (${p.note})`)
  }
}

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1]) main()
