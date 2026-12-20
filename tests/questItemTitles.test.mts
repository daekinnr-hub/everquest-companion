// The quest importer keeps a class's epic whatever its page lacks, and knows every item items.json holds (Malkil, 2026-12-16:
// "Claw of the Savage Spirit, the Beastlord Epic Quest, seems to be missing"). Synthetic pages, no live data.
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { buildCatalog } from '../scripts/scrape-quests.ts'
import { questItemTitles } from '../scripts/sources/questItemTitles.ts'

const catalog = (title: string, text: string, items: string[] = []): ReturnType<typeof buildCatalog> =>
  buildCatalog([{ pageid: 1, ns: 0, title }], () => text, (t) => items.includes(t))

test('an epic page with no header table and no known item is still a quest, its class read off the title', () => {
  const run = catalog('Beastlord Epic Quest', '== Stage 1 ==\n* Hail [[A Test Elder]].\n')
  assert.deepEqual(run.skipped, [])
  assert.deepEqual(run.quests, [{ name: 'Beastlord Epic Quest', page: 'Beastlord Epic Quest', classes: ['Beastlord'] }])
})

test('any other page that states nothing is still left out, with its reason', () => {
  const run = catalog('A Test Scout', '== Notes ==\n* He stands [[here]].\n')
  assert.deepEqual(run.quests, [])
  assert.deepEqual(run.skipped, [{ page: 'A Test Scout', reason: 'no quest fields parsed' }])
})

test('an item page made after the title list was written is an item', () => {
  const dir = mkdtempSync(join(tmpdir(), 'quest-titles-'))
  try {
    const path = join(dir, 'items.json')
    writeFileSync(path, JSON.stringify({ items: { 'a new test shard': { page: 'A New Test Shard' }, 'no page': {} } }))
    assert.deepEqual([...questItemTitles(['an old test shard'], path)].sort(), ['a new test shard', 'an old test shard'])
    assert.deepEqual([...questItemTitles(['an old test shard'], join(dir, 'absent.json'))], ['an old test shard'])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
