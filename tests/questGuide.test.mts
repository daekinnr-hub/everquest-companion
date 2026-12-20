// The Quests tab's "Wiki guide" text (src/shared/quests/questGuide.ts) and the build plugin that ships it
// (scripts/vite/questGuidePlugin.ts): which chunk a page lands in, what a chunk holds, the modules the
// bundler is handed, and, over the committed cache, that every catalog quest with text ships in its chunk; an owner
// override's guide cut (QuestDetail.guideCuts) and where the build applies it.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  QUEST_GUIDE_BUCKETS,
  QUEST_GUIDE_CHANGED,
  QUEST_GUIDE_CUT_LINE,
  QUEST_GUIDE_OPTIONS,
  questGuideBucket,
  questGuideBuckets,
  questGuideCut,
  questGuideCutFaults,
  questGuidePage
} from '../src/shared/quests/questGuide.ts'
import type { QuestDetail } from '../src/shared/quests/types.ts'
import { wikiTextBlocks } from '../src/shared/wikiText/wikiTextBlocks.ts'
import { wikiTextSource } from '../src/shared/wikiText/wikiTextPrepass.ts'
import { WIKI_TEXT_CHANGED } from '../src/shared/wikiText/wikiTextCredit.ts'
import { QUEST_GUIDE_MODULE, questGuideBucketCode, questGuideChunkId, questGuideIndexCode, questGuideInputs, questGuidePlugin } from '../scripts/vite/questGuidePlugin.ts'

const ROOT = fileURLToPath(new URL('..', import.meta.url))

test('a title always lands in the same chunk, one of QUEST_GUIDE_BUCKETS', () => {
  for (const t of ['The Fiery Avenger', "Zimel's Blades (SoulFire)", '', 'é', 'A'.repeat(500)]) {
    const n = questGuideBucket(t)
    assert.ok(Number.isInteger(n) && n >= 0 && n < QUEST_GUIDE_BUCKETS, t)
    assert.equal(questGuideBucket(t), n)
  }
  assert.notEqual(new Set(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map(questGuideBucket)).size, 1)
})

test('the chunks hold each page by title in its own chunk, after the first pass; a page with no text left is not shipped', () => {
  const pages = [
    { title: 'The Fiery Avenger', pageId: 15209, rev: 175886, wikitext: '{| class="questTopTable"\n! Start Zone:\n| [[Plane of Sky]]\n|}\n== Walkthrough ==\nGive {{:Fiery Avenger}}.' },
    { title: 'Only a Banner', pageId: 1, rev: 2, wikitext: '{{Classic Era}}\n[[Category:Quests]]' }
  ]
  const buckets = questGuideBuckets(pages)
  assert.equal(buckets.length, QUEST_GUIDE_BUCKETS)
  const fiery = buckets[questGuideBucket('The Fiery Avenger')]
  assert.deepEqual(fiery?.['The Fiery Avenger'], [15209, 175886, '== Walkthrough ==\nGive [[Fiery Avenger]].'])
  assert.equal(Object.values(buckets).filter((b) => 'Only a Banner' in b).length, 0)
  assert.deepEqual(questGuidePage(fiery, 'The Fiery Avenger'), { title: 'The Fiery Avenger', pageId: 15209, rev: 175886, text: '== Walkthrough ==\nGive [[Fiery Avenger]].' })
  assert.equal(questGuidePage(fiery, 'Nope'), undefined)
  assert.equal(questGuidePage(undefined, 'The Fiery Avenger'), undefined)
  assert.ok(QUEST_GUIDE_CHANGED.startsWith(WIKI_TEXT_CHANGED) && QUEST_GUIDE_CHANGED.includes('Start here'))
})

test("an owner override's guide cut: the passage gives way to one line saying so; a cut the page no longer holds changes nothing", () => {
  const page = "== Walkthrough ==\r\nHand him the pouch.\r\n\r\n'''This time, you need:'''\r\n*[[Burning Rapier]]\r\n\r\nGive the pouch to Anson."
  const cut = "'''This time, you need:'''\n*[[Burning Rapier]]"
  assert.equal(questGuideCut(page, [cut]), `== Walkthrough ==\nHand him the pouch.\n\n${QUEST_GUIDE_CUT_LINE}\n\nGive the pouch to Anson.`)
  assert.equal(questGuideCut(page, ['Not on it']), page.replace(/\r\n/g, '\n'))
  assert.equal(questGuideCut(page, undefined), page.replace(/\r\n/g, '\n'))
  assert.deepEqual(questGuideCutFaults(page, [cut]), [])
  assert.deepEqual(questGuideCutFaults(page, ['Not on it', ' ', 'pouch']).length, 3, 'not on it, empty, more than once')
})

test("the build cuts a passage only where the quest pack's override was read at the cached revision", () => {
  const rogue = 'Rogue Epic Quest'
  const details = JSON.parse(readFileSync(join(ROOT, 'src/renderer/src/data/eqlegends/questDetails.json'), 'utf8')) as Record<string, QuestDetail>
  const input = questGuideInputs(ROOT).find((p) => p.title === rogue)
  const cuts = details[rogue]?.guideCuts ?? []
  const raw = readFileSync(join(ROOT, `scripts/sources/cache/quests/page-${String(input?.pageId)}.wikitext`), 'utf8')
  if (input === undefined || cuts.length === 0 || details[rogue]?.reviewRev !== input.rev) {
    // the override retired or went stale with a page edit: the guide shows the page whole
    assert.equal(input?.wikitext, raw)
    return
  }
  assert.equal(input.wikitext, questGuideCut(raw, cuts))
  assert.ok(input.wikitext.includes(QUEST_GUIDE_CUT_LINE) && cuts.every((c) => !input.wikitext.includes(c)))
})

test('the plugin hands the bundler an index of lazy loaders and one JSON chunk per bucket', () => {
  const index = questGuideIndexCode()
  for (let n = 0; n < QUEST_GUIDE_BUCKETS; n++) assert.ok(index.includes(`import("${QUEST_GUIDE_MODULE}/questGuide${String(n)}")`), String(n))
  const bucket = { "Zimel's Blades (SoulFire)": [15206, 1, 'say "blades" — then\nwait'] as [number, number, string] }
  const code = questGuideBucketCode(bucket)
  const arg = /^export default JSON\.parse\((.*)\)\n$/s.exec(code)?.[1] ?? ''
  assert.deepEqual(JSON.parse(JSON.parse(arg) as string), bucket)
  const plugin = questGuidePlugin(ROOT)
  const resolveId = plugin.resolveId as (id: string) => string | null
  const load = plugin.load as (id: string) => string | null
  assert.equal(resolveId(QUEST_GUIDE_MODULE), `\0${QUEST_GUIDE_MODULE}`)
  assert.equal(resolveId(questGuideChunkId(3)), `\0${QUEST_GUIDE_MODULE}/questGuide3`)
  assert.equal(resolveId('virtual:something-else'), null)
  assert.equal(load('/app/src/main.ts'), null)
  assert.equal(load(`\0${QUEST_GUIDE_MODULE}`), index)
  assert.ok(load(`\0${questGuideChunkId(0)}`)?.startsWith('export default JSON.parse('))
  assert.equal(load(`\0${QUEST_GUIDE_MODULE}/questGuideX`), null)
})

test('over the committed cache: every catalog quest with text ships in its chunk, and its blocks read the same from the shipped text', () => {
  const inputs = questGuideInputs(ROOT)
  assert.ok(inputs.length > 0)
  const buckets = questGuideBuckets(inputs)
  for (const p of inputs) {
    const src = wikiTextSource(p.wikitext, QUEST_GUIDE_OPTIONS)
    const row = buckets[questGuideBucket(p.title)]?.[p.title]
    if (src === '') {
      assert.equal(row, undefined, p.title)
      continue
    }
    assert.deepEqual(row, [p.pageId, p.rev, src], p.title)
    assert.ok(p.rev > 0, `${p.title}: a revision`)
  }
  // the shipped text and the raw page give the same blocks (one page is enough to pin the round trip)
  const one = inputs.find((p) => p.title === 'The Fiery Avenger') ?? inputs[0]
  if (one !== undefined) assert.deepEqual(wikiTextBlocks(wikiTextSource(one.wikitext, QUEST_GUIDE_OPTIONS), QUEST_GUIDE_OPTIONS), wikiTextBlocks(one.wikitext, QUEST_GUIDE_OPTIONS))
})
