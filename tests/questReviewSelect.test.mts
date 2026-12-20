// Which pages a quest review run takes and how they are batched (scripts/sources/questReviewSelect.ts,
// questReviewTrim.ts): era scope on both sides of KUNARK_LAUNCH (an injected date, never the
// clock), what a stored review does to a page, the audit shuffle, batch caps, the trimmed input.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { KUNARK_LAUNCH } from '../src/shared/planner/statCaps'
import { erasFor, makeBatches, needRank, planPage, reviewEraOf, seededShuffle } from '../scripts/sources/questReviewSelect'
import type { BatchItem } from '../scripts/sources/questReviewSelect'
import type { QuestReview } from '../scripts/sources/questReviewStore'
import { trimForReader } from '../scripts/sources/questReviewTrim'
import type { QuestEntry } from '../src/shared/types'
import { LENKA_WIKI } from './questReviewFixtures.mts'

const QUESTS: QuestEntry[] = [
  { name: 'Old', page: 'Old', eraTag: 'Classic' },
  { name: 'Untagged', page: 'Untagged' },
  { name: 'Castle', page: 'Castle', eraTag: 'Classic', startZone: 'Nektropos Castle' },
  { name: 'Epic', page: 'Epic', eraTag: 'Epics' },
  { name: 'Lizard', page: 'Lizard', eraTag: 'Kunark' },
  { name: 'Cold', page: 'Cold', eraTag: 'Velious' },
  { name: 'Revamp', page: 'Revamp', eraTag: 'FearHateRevamp' }
]

const taken = (now: Date, era?: string): string[] => {
  const eras = erasFor(era, now)
  return QUESTS.filter((q) => eras.includes(reviewEraOf(q))).map((q) => q.page)
}

test('review eras by the banner register', () => {
  assert.deepEqual(QUESTS.map(reviewEraOf), ['classic', 'classic', 'nektropos', 'kunark', 'kunark', 'later', 'later'])
})

test('the default era follows the release dates: Kunark joins on KUNARK_LAUNCH', () => {
  const before = new Date(KUNARK_LAUNCH.getTime() - 60_000)
  assert.deepEqual(taken(before), ['Old', 'Untagged', 'Castle'])
  assert.deepEqual(taken(KUNARK_LAUNCH), ['Old', 'Untagged', 'Castle', 'Epic', 'Lizard'])
  assert.deepEqual(taken(new Date(2026, 8, 1)), ['Old', 'Untagged'], 'before the Nektropos patch only classic')
  assert.deepEqual(taken(before, 'kunark'), ['Epic', 'Lizard'], '--era=kunark pre-analyses ahead of the date')
  assert.deepEqual(taken(before, 'nektropos'), ['Castle'])
  assert.throws(() => erasFor('velious', before), /--era must be one of/)
})

test('neediest first', () => {
  assert.deepEqual([needRank(undefined), needRank({ steps: [] }), needRank({ steps: [{ id: 'a', order: 0, kind: 'other', text: 't' }], stepsPartial: true } as never), needRank({ steps: [{ id: 'a', order: 0, kind: 'other', text: 't' }], stepsFrom: 'walkthrough' }), needRank({ steps: [{ id: 'a', order: 0, kind: 'other', text: 't' }], stepsFrom: 'checklist' })], [0, 0, 1, 2, 3])
})

test('what a stored review does to a page', () => {
  const r = (over: Partial<QuestReview>): QuestReview => ({ page: 'P', pageid: 1, pageRev: 5, rulesHash: 'h', reviewedAt: 'd', by: 'ai', verdict: 'agrees', ...over })
  const base = { rev: 5, hash: 'h', signals: ['proseSteps' as const], forced: false }
  assert.equal(planPage({ ...base, review: null }), 'read')
  assert.equal(planPage({ ...base, review: null, signals: [] }), 'stamp')
  assert.equal(planPage({ ...base, review: r({}) }), 'current')
  assert.equal(planPage({ ...base, review: r({ rulesHash: 'old', reading: {} as never }) }), 'reuse', 'same revision, other rules: no model')
  assert.equal(planPage({ ...base, review: r({ rulesHash: 'old', verdict: 'rules', by: undefined }) }), 'read')
  // an AI override stored with no reading is compared as it stands, never re-stamped away (Warrior Epic Quest, 2026-12-02)
  assert.equal(planPage({ ...base, signals: [], review: r({ rulesHash: 'old', verdict: 'override', override: {} }) }), 'reuse')
  assert.equal(planPage({ ...base, review: r({ pageRev: 4, reading: {} as never }) }), 'read', 'a moved revision is read again')
  assert.equal(planPage({ ...base, review: r({ pageRev: 4, by: 'owner', verdict: 'override' }) }), 'recheck')
  assert.equal(planPage({ ...base, review: r({ by: 'log', verdict: 'override' }), forced: true }), 'current', 'an owner or log override is never read over')
  assert.equal(planPage({ ...base, review: r({}), signals: [], forced: true }), 'read')
})

test('the audit shuffle is the same for the same seed', () => {
  const list = Array.from({ length: 30 }, (_, i) => i)
  assert.deepEqual(seededShuffle(list, '2026-12-02'), seededShuffle(list, '2026-12-02'))
  assert.notDeepEqual(seededShuffle(list, '2026-12-02'), seededShuffle(list, '2026-12-03'))
  assert.deepEqual([...seededShuffle(list, 'x')].sort((a, b) => a - b), list)
})

test('batches close at 10 pages or 120 KB of wikitext; a bigger page goes alone', () => {
  const item = (n: number, bytes: number): BatchItem => ({ file: `f${String(n)}`, page: `p${String(n)}`, bytes, fullBytes: bytes * 2, fileBytes: bytes + 400 })
  const small = Array.from({ length: 23 }, (_, i) => item(i, 1000))
  assert.deepEqual(makeBatches(small, { maxPages: 10, maxBytes: 120_000 }).map((b) => b.files.length), [10, 10, 3])
  // spread: a small run goes one page to an agent, a big one keeps the page cap (READER_CAPS spreads over 8)
  assert.deepEqual(makeBatches(small.slice(0, 8), { maxPages: 10, maxBytes: 120_000, spread: 8 }).map((b) => b.files.length), [1, 1, 1, 1, 1, 1, 1, 1])
  assert.deepEqual(makeBatches(small.slice(0, 20), { maxPages: 10, maxBytes: 120_000, spread: 8 }).map((b) => b.files.length), [3, 3, 3, 3, 3, 3, 2])
  assert.deepEqual(makeBatches(small, { maxPages: 10, maxBytes: 120_000, spread: 8 }).map((b) => b.files.length), [3, 3, 3, 3, 3, 3, 3, 2])
  const big = Array.from({ length: 100 }, (_, i) => item(i, 1000))
  assert.deepEqual(makeBatches(big, { maxPages: 10, maxBytes: 120_000, spread: 8 }).map((b) => b.files.length), Array(10).fill(10))
  const mixed = [item(1, 50_000), item(2, 50_000), item(3, 50_000), item(4, 165_000), item(5, 1000)]
  const b = makeBatches(mixed, { maxPages: 10, maxBytes: 120_000 })
  assert.deepEqual(b.map((x) => x.pages), [['p1', 'p2'], ['p3'], ['p4'], ['p5']])
  assert.equal(b[0].tokens, Math.ceil(100_800 / 4))
  assert.equal(b[0].fullWikitextBytes, 200_000)
})

test('the reader gets the infobox, Walkthrough and Checklist, not the page furniture', () => {
  const page = `${LENKA_WIKI}<!-- editor note -->\n{{Freeport Navbox}}\n[[File:x.png|thumb|a [[link]] inside]]\n== Notes ==\nAmiable is enough.\n`
  const t = trimForReader(page, false)
  assert.ok(t.text.includes('questTopTable'))
  assert.ok(t.text.includes('== Walkthrough =='))
  for (const gone of ['Reward(s)', 'Category:', 'Navbox', 'File:', 'editor note', 'Classic Era', 'Amiable is enough']) assert.ok(!t.text.includes(gone), gone)
  assert.ok(trimForReader(page, true).text.includes('Amiable is enough'), 'Notes when a signal points there')
  assert.ok(t.bytes < t.fullBytes)
  assert.ok(trimForReader('Just a lead line with [[Lenka Stoutheart]].\n== Reward ==\n[[Snapped Pole]]\n', false).text.includes('Just a lead line'), 'a page with no Walkthrough keeps its lead')
})
