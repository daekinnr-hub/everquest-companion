// The wiki delta keeps the succor points current (fork #42 round 4, owner 2026-12-18: "I should be updating that instead
// of manually overriding that with my app, right? Which means we need to update our stuff when we do a delta scrape"):
// the generator reads the zone pages from both caches, keeps what an absent cache gave, names what changed, and the delta
// runs it and then its --check.

import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { committedPoints, itemCacheZonePages, succorChanges, succorSources } from '../scripts/community/gen-succor-points.mts'
import { buildSuccor, type SuccorPoint } from '../src/shared/succor'

const zonePage = (who: string, row: string): string => `{|\n! ''' Name in /who: '''\n| ${who}\n|-\n! '''Succor/Evacuate:'''\n| ${row}\n|-\n|}`
const batchPage = (title: string, text: string, ns = 0): object => ({ ns, title, revisions: [{ slots: { main: { content: text } } }] })

test("the item cache's zone pages are read (most zone pages live there); redirects, non-zone pages and page-cache titles are not", () => {
  const dir = mkdtempSync(join(tmpdir(), 'succor-items-'))
  try {
    writeFileSync(join(dir, 'batch-2-50.json'), JSON.stringify([batchPage('Befallen', zonePage('befallen', '-75, 35 (Zone line to West Commons)')), batchPage('Old Title', '#REDIRECT [[Befallen]]')]))
    writeFileSync(join(dir, 'batch-1-50.json'), JSON.stringify([batchPage('Cloth Cap', '{{Itempage}}'), batchPage('Burning Wood', zonePage('burningwood', '1, 2 (stale copy)')), batchPage('Talk', zonePage('x', '1, 1'), 1)]))
    const got = itemCacheZonePages(dir, new Set(['Burning Wood']))
    assert.deepEqual(got.map((p) => p.title), ['Befallen'])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('without the item cache, the points it gave are kept as committed, so any checkout rebuilds the same file', () => {
  const committed = committedPoints()
  const src = succorSources(join(tmpdir(), 'no-such-item-cache'), committed)
  assert.equal(src.itemCache, false)
  assert.ok(src.kept.length > 0 && src.kept.every((p) => p.page !== 'Travel Guide'))
  assert.deepEqual(buildSuccor(src.pages, src.kept).points, committed)
})

test('the run names what changed: zones added, removed, moved', () => {
  const p = (zone: string, loc: [number, number], page = 'P'): SuccorPoint => ({ zone, loc, note: 'n', page })
  assert.deepEqual(succorChanges([p('a', [1, 1]), p('b', [2, 2])], [p('b', [2, 3]), p('c', [3, 3])]), ['- a 1, 1 (P: n)', '~ b 2, 2 (P: n) -> 2, 3 (P: n)', '+ c 3, 3 (P: n)'])
  assert.deepEqual(succorChanges([p('a', [1, 1])], [p('a', [1, 1])]), [])
})

test('wiki-delta.sh regenerates the succor points after the delta and stops on drift (--check)', () => {
  const sh = readFileSync(new URL('../scripts/community/wiki-delta.sh', import.meta.url), 'utf8')
  const delta = sh.indexOf('scripts/scrape-delta.mts --titles-from-compare')
  const gen = sh.indexOf('stamped scripts/community/gen-succor-points.mts ||')
  const check = sh.indexOf('gen-succor-points.mts --check || die')
  const commit = sh.indexOf('# --- 6. the data commit')
  assert.ok(delta > 0 && gen > delta && check > gen && commit > check, 'after the delta, before the data commit')
})
