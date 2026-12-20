// gen-faction-wiki-picks.mts — writes the committed table of the wiki's own best way per faction.
// `npx tsx scripts/gen-faction-wiki-picks.mts`.
//
// IT PARSES; IT DOES NOT SCRAPE. Zero requests: it reads the committed page cache (`scripts/sources/cache/pages`,
// titles in pages.json) and keeps each faction page's sentence that names its best way (src/shared/
// factionWikiPicks.ts `factionPicks`). Output sorted by faction, then the page's order, no date, so a run over
// an unchanged cache changes nothing. Run it after a delta that changed a faction page, and commit the file.

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { factionPicks, type FactionWikiPick } from '../src/shared/factionWikiPicks'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const PAGES_DIR = join(ROOT, 'scripts', 'sources', 'cache', 'pages')
const OUT = join(ROOT, 'src', 'renderer', 'src', 'data', 'eqlegends', 'factionWikiPicks.json')

const list = join(PAGES_DIR, 'pages.json')
if (!existsSync(list)) throw new Error(`no page cache list at ${list}: nothing written`)
const pages = JSON.parse(readFileSync(list, 'utf8')) as { pageid: number; title: string }[]
const picks: FactionWikiPick[] = []
let factionPages = 0
for (const p of pages) {
  const file = join(PAGES_DIR, `page-${String(p.pageid)}.wikitext`)
  if (!existsSync(file)) continue
  const text = readFileSync(file, 'utf8')
  if (/\{\{\s*Factionpage/i.test(text)) factionPages++
  picks.push(...factionPicks(p.title, text))
}
picks.sort((a, b) => a.faction.localeCompare(b.faction))
writeFileSync(OUT, `${JSON.stringify({ picks }, null, 2)}\n`, 'utf8')
console.log(`${String(factionPages)} faction pages read, ${String(picks.length)} picks written to ${OUT}`)
