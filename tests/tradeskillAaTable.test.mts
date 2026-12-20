// The General AAs table the Tradeskills section reads (src/shared/tradeskillAaTable.generated.ts),
// against the cached wiki pages it is parsed from (scripts/sources/generalAas.ts). No network: the
// caches are committed.
//
// WHAT IS PINNED HERE:
//   1. THE COMMITTED TABLE IS THE CACHE'S. Parsing the cached pages again gives the committed rows
//      and rule lines exactly. A red here after a wiki refresh means: run
//      `npx tsx scripts/gen-tradeskill-aas.mts` and commit the file with the caches.
//   2. NO ROW IS LEFT OUT. The parser names every row it could not read; on the cache the only ones
//      are rows the wiki leaves unpriced (an empty Cost cell, checked on the raw line).
//   3. BOTH ROW LAYOUTS are read: a row on one line with `||`, and a row written one cell per line
//      (Full Potential, which the class scrape's parser does not read).
//   4. A ROW THAT IS NOT FOUR CELLS, or whose rank count is no number, is named and not guessed at.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { aaCells, cellText, parseGeneralAas, rankCost, rankText, renderTradeskillAaTable, tradeskillAaRules } from '../scripts/sources/generalAas'
import { GENERAL_AAS, TRADESKILL_AA_RULES } from '../src/shared/tradeskillAaTable.generated'
import { assertCorpusFloor } from './corpusFloor.mts'

const cache = (rel: string): URL => new URL(`../scripts/sources/cache/${rel}`, import.meta.url)
const AA_WT = readFileSync(cache('classes/Alternate_Advancement.wikitext'), 'utf8')

function cachedPage(title: string): string {
  const pages = JSON.parse(readFileSync(cache('pages/pages.json'), 'utf8')) as { pageid: number; title: string }[]
  const page = pages.find((p) => p.title === title)
  assert.ok(page, `the page cache lists ${title}`)
  const file = cache(`pages/page-${String(page.pageid)}.wikitext`)
  assert.ok(existsSync(file), `the page cache holds ${title}`)
  return readFileSync(file, 'utf8')
}

/** A one-line row's Cost cell read straight off the page, an independent route to the parser's. */
function rawCost(wt: string, name: string): string | undefined {
  const line = wt.split('\n').find((l) => l.startsWith('|') && l.slice(1).split('||')[0].trim() === name)
  return line?.slice(1).split('||')[2]?.trim()
}

test('the committed table is what the cached pages parse to (regenerate when this fails)', () => {
  const scan = parseGeneralAas(AA_WT)
  // Keeps "no row the parser could read is left out": the only rows left out are ones the wiki leaves
  // unpriced (an empty Cost cell on the raw line; the Kunark placeholders the wiki added 2026-12-14).
  for (const s of scan.skipped) assert.equal(rawCost(AA_WT, /^(.+): no cost$/.exec(s)?.[1] ?? ''), '', `a General AA row the parser could not read: ${s}`)
  assert.deepEqual(scan.rows, [...GENERAL_AAS], 'run: npx tsx scripts/gen-tradeskill-aas.mts')
  assert.deepEqual(tradeskillAaRules(cachedPage('Tradeskills')), [...TRADESKILL_AA_RULES], 'run: npx tsx scripts/gen-tradeskill-aas.mts')
})

test('every row of the wiki table is kept, with the cells as the wiki writes them', () => {
  // A floor (32 on the 2026-11-20 cache): editors add rows, and a parser that stops reading falls under it.
  assertCorpusFloor(GENERAL_AAS.length, 32, 'General AAs')
  const byName = new Map(GENERAL_AAS.map((r) => [r.name, r]))
  assert.equal(byName.size, GENERAL_AAS.length, 'no name twice')
  assert.deepEqual(byName.get('Jewel Craft Mastery'), {
    name: 'Jewel Craft Mastery',
    ranks: 3,
    cost: '2/4/6',
    text: 'This passive ability reduces the chance of failing Jewelcrafting recipes by 10/25/50%. Requirements: Level 1.'
  })
  assert.deepEqual(byName.get('Foraging'), {
    name: 'Foraging',
    ranks: 1,
    cost: '3',
    text: 'This passive ability increases your Forage skill cap by 50 points. Requirements: Level 1.'
  })
  // Written one cell per line on the wiki.
  assert.equal(byName.get('Full Potential')?.ranks, 1)
  assert.equal(byName.get('Full Potential')?.cost, '0')
  assert.match(byName.get('Full Potential')?.text ?? '', /\+50 Tradeskill slots/)
  // A cost that is not a list of numbers is kept as written.
  assert.equal(byName.get('Packrat')?.cost, '1 for all ranks')
  for (const row of GENERAL_AAS) {
    assert.ok(Number.isInteger(row.ranks) && row.ranks >= 1, `${row.name}: ranks`)
    assert.doesNotMatch(row.text, /\[\[|\]\]|'''|<[^>]+>/, `${row.name}: wiki markup left in the text`)
  }
})

test('the Tradeskills page line that links to the AA page is kept as plain text', () => {
  assert.equal(TRADESKILL_AA_RULES.length, 1)
  assert.match(TRADESKILL_AA_RULES[0], /Once you pass 200 in any one skill, all other tradeskills will cap out at 200 until you buy the Crafting Mastery/)
  assert.deepEqual(tradeskillAaRules('No link here.\n== Heading =='), [])
  assert.deepEqual(tradeskillAaRules("<span>Buy '''Deep Pockets''' [[Alternate Advancement#General AAs|AA]].</span>\nOther line."), ['Buy Deep Pockets AA.'])
})

const TABLE = `intro
== General AAs ==
Words above the table.
{| class="wikitable sortable"
! Name !! Ranks !! Cost !! Description
|-
| One Line || 3 || 2/4/6 || Does a thing by 10/25/50%. Requirements: Level 1.
|-
|Cell Per Line
|1
|0
|Adds [[Depot|storage]].
and a second line of it.
|-
| Three Cells || 2 || 1/1
|-
| Odd Ranks || many || 5 || Text.
|}

== Archetype AAs ==
{| class="wikitable"
|-
| Not General || 1 || 1 || Text.
|}
`

test('both row layouts are read; a short row and a rank count that is no number are named', () => {
  const scan = parseGeneralAas(TABLE)
  assert.deepEqual(scan.rows, [
    { name: 'One Line', ranks: 3, cost: '2/4/6', text: 'Does a thing by 10/25/50%. Requirements: Level 1.' },
    { name: 'Cell Per Line', ranks: 1, cost: '0', text: 'Adds storage. and a second line of it.' }
  ])
  assert.deepEqual(scan.skipped, ['Three Cells: 3 cells, not 4', 'Odd Ranks: rank count "many" is not a number'])
  assert.deepEqual(aaCells('! Name !! Ranks'), [])
})

test('a long dash in a cell is written as a spaced hyphen, the rule for every string the app prints', () => {
  const em = String.fromCharCode(0x2014)
  const en = String.fromCharCode(0x2013)
  assert.equal(cellText(`Fast${em}very fast`), 'Fast - very fast')
  assert.equal(cellText(`Levels 1 ${en} 5`), 'Levels 1 - 5')
  assert.equal(cellText("A '''bold''' [[Page|word]] with a hyphen-ated one"), 'A bold word with a hyphen-ated one')
  // Keeps "the app prints no long dash from this table", over every committed row, whatever the wiki writes
  // (the 2026-12-14 page writes `Ranks 1–5` in its cells).
  assert.ok(GENERAL_AAS.length > 0)
  for (const row of GENERAL_AAS) for (const cell of [row.name, row.cost, row.text]) assert.ok(!cell.includes(em) && !cell.includes(en), `${row.name}: a long dash`)
})

test("a Cost cell's rank note comes off and the ranks it does not price are `?` (the 2026-12-14 Kunark rows)", () => {
  const page = `== General AAs ==
{| class="wikitable"
|-
| Circular Breathing || 8 || 2/3/4/5/6<br><small>Ranks 1${String.fromCharCode(0x2013)}5</small> || ''Ranks 1${String.fromCharCode(0x2013)}4''<br>This passive ability increases your endurance regeneration by 1/2/3/4 point(s).
|-
| Ambidexterity || 2 || 9<br><small>Rank 1</small> || Text.
|-
| Combat Stability || 8 || 2/4/6/8/10/12/14/16 || Text.
|}
`
  assert.deepEqual(parseGeneralAas(page).rows.map((r) => [r.name, r.cost]), [
    ['Circular Breathing', '2/3/4/5/6/?/?/?'],
    ['Ambidexterity', '9/?'],
    ['Combat Stability', '2/4/6/8/10/12/14/16']
  ])
  assert.equal(rankCost('0 Ranks 1 - 3', 4), '0/0/0/?', 'one price for the noted ranks is each one of them')
  // a note that does not fit the list, the rank count, or start at rank 1: kept as written, never guessed at
  for (const asWritten of ['1 for all ranks', '2/4 Ranks 1 - 3', '2/4/6/8/10 Ranks 1 - 5', '1/2 Ranks 2 - 3']) assert.equal(rankCost(asWritten, 4), asWritten, asWritten)
})

test('rev 207093 forms: one price naming its ranks, a later rank granted at a level, an external link', () => {
  // Rampage: `5 each<br><small>Ranks 1 and 3</small>` on 4 ranks.
  assert.equal(rankCost(cellText('5 each<br><small>Ranks 1 and 3</small>'), 4), '5/?/5/?')
  assert.equal(rankCost('5 each Ranks 1, 2 and 4', 4), '5/5/?/5')
  assert.equal(rankCost('5 each Ranks 1 and 5', 4), '5 each Ranks 1 and 5', 'a rank past the count: kept as written')
  // The Unbound rows: rank 4's label keeps its sentence, and its level joins the Requirements list.
  const wrath = cellText(`''Ranks 1${String.fromCharCode(0x2013)}3''<br>This passive ability increases your melee critical hit damage by 10/20/30%. Requirements: Level 12/30/50.<br><br>''Rank 4''<br>Granted at level 55 for 0 AA points.`)
  assert.equal(rankText(wrath, 4), 'This passive ability increases your melee critical hit damage by 10/20/30/?%. Requirements: Level 12/30/50/55. Rank 4 Granted at level 55 for 0 AA points.')
  assert.equal(rankText('By 1%. Requirements: Level 12. Rank 5 Granted at level 55 for 0 AA points.', 4), 'By 1%. Requirements: Level 12. Rank 5 Granted at level 55 for 0 AA points.', 'a rank past the count: as written')
  assert.equal(cellText('Rank 2 at 40. [https://www.everquestlegends.com/patch-notes/eql-update-notes-10-22-2026 October 22, 2026 patch notes]'), 'Rank 2 at 40. October 22, 2026 patch notes')
})

test('a page with no General AAs heading gives no row and says why', () => {
  const scan = parseGeneralAas('== Archetype AAs ==\n{|\n|-\n| A || 1 || 1 || Text.\n|}')
  assert.deepEqual(scan.rows, [])
  assert.equal(scan.skipped.length, 1)
})

test('the generated source lists one row per line and round-trips its values', () => {
  const rows = [{ name: 'A "quoted" one', ranks: 2, cost: '1/2', text: "It's text." }]
  const source = renderTradeskillAaTable(rows, ['A rule.'])
  assert.match(source, /^\/\/ GENERATED by scripts\/gen-tradeskill-aas\.mts/)
  assert.ok(source.includes(`  ${JSON.stringify(rows[0])}\n`))
  assert.ok(source.includes('  "A rule."\n'))
  assert.doesNotMatch(source, /[\u2013\u2014]/)
})
