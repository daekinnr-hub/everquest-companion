// The reincarnation token card (owner, 2026-12-06, on the mockup: "M1. Maybe B and C?", "M2. sure for now"):
// shared/reincarnationTokens.ts. The shape of the owner's own week: 3 void motes given Tue Dec 1, 8 crawls this week,
// the crawl token given Nov 19 and refused 36 times since, both tokens and 3 void motes in the Dec 6 export.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  CRAWL_TOKEN,
  VOID_HELD_TEXT,
  VOID_TOKEN,
  crawlWarning,
  newestRefusal,
  refusalsAfter,
  tokenRowNote,
  tokenStatus,
  voidWarning,
  withTokenNotes,
  type TokenInputs
} from '../src/shared/reincarnationTokens'
import { currencyRows, VOID_MOTE } from '../src/shared/currencyWindow'
import { itemCountKey } from '../src/renderer/src/lib/itemName'

const H = 3_600_000
const D = 24 * H
const WEEK = Date.UTC(2026, 11, 1, 11) // the Tuesday reset
const GIVEN = WEEK - 12 * D // Nov 19: the crawl token
const EXPORT = WEEK + 4 * D + 14 * H // Dec 6 01:06

const base: TokenInputs = { voidGiven: [], raidsDone: [], crawlTs: [], tokenTs: [], tokenStep: [], exported: null, weekStart: WEEK }
const status = (x: Partial<TokenInputs>) => tokenStatus({ ...base, raidsDone: x.voidGiven ?? [], ...x }, itemCountKey)

const voidGiven = [WEEK + 9 * H, WEEK + 9.2 * H, WEEK + 9.6 * H]
const crawls = [WEEK + 2 * H, WEEK + 3 * H, WEEK + 4 * H, WEEK + D, WEEK + D + H, WEEK + 4 * D, WEEK + 4 * D + H, WEEK + 4 * D + 2 * H]
// assigned, 5 updates, given; then refusals: 32 before this week, 4 in it
const refusedBefore = Array.from({ length: 32 }, (_, i) => GIVEN + (i + 1) * 6 * H)
const refusedWeek = [WEEK + 2 * H, WEEK + 4 * H, WEEK + D, WEEK + 4 * D]
const tokenTs = [GIVEN - 10 * H, ...[5, 4, 3, 2, 1].map((h) => GIVEN - h * H), GIVEN, ...refusedBefore, ...refusedWeek]
const tokenStep = ['assigned', 'updated', 'updated', 'updated', 'updated', 'updated', 'given', ...refusedBefore.map(() => 'held'), ...refusedWeek.map(() => 'held')]
const exported = { [itemCountKey(VOID_TOKEN)]: 1, [itemCountKey(CRAWL_TOKEN)]: 1, [itemCountKey('Token of Reincarnation')]: 2, [itemCountKey(VOID_MOTE)]: 3 }
const owner: Partial<TokenInputs> = { voidGiven, crawlTs: crawls, tokenTs, tokenStep, exported, exportAt: EXPORT }

test("the owner's week: void 3 of 3 with the token held, crawls wasted since Nov 19", () => {
  const s = status(owner)
  assert.deepEqual(s.void, { week: 3, cap: 3, tokenHeld: true, motesHeld: 3, beyondHeld: 0 })
  assert.equal(s.crawl.week, 8)
  assert.equal(s.crawl.tokenHeld, true)
  assert.equal(s.crawl.progress, 0, 'no progress while a token is held')
  assert.equal(s.crawl.heldSince, GIVEN)
  assert.equal(s.crawl.refusals, 36)
  assert.equal(s.crawl.wastedWeek, 8)
  assert.equal(s.plain, 2)
})

test('the warnings say what the game said, and nothing when there is nothing to say', () => {
  const s = status(owner)
  assert.match(voidWarning(s.void) ?? '', /3rd weekly task gives no new one/)
  assert.match(voidWarning(s.void) ?? '', /3 of 3 void motes: next week's are wasted/)
  assert.match(crawlWarning(s.crawl) ?? '', /refused the token task 36 times/)
  assert.match(crawlWarning(s.crawl) ?? '', /8 crawls this week counted toward nothing/)
  const fresh = status({ voidGiven: [WEEK + H], exported: {}, exportAt: EXPORT })
  assert.equal(voidWarning(fresh.void), null)
  assert.equal(crawlWarning(fresh.crawl), null)
})

test('nothing is dated: no "Dec 8" anywhere in the words', () => {
  const s = status(owner)
  for (const t of [voidWarning(s.void), crawlWarning(s.crawl), tokenRowNote(VOID_TOKEN, s), tokenRowNote(CRAWL_TOKEN, s), VOID_HELD_TEXT]) {
    assert.doesNotMatch(t ?? '', /Dec 8|December|Kunark/)
  }
})

test('a task line newer than the export answers "held": assigned and updated mean none is held', () => {
  const after = EXPORT + H
  const s = status({ ...owner, tokenTs: [...tokenTs, after, after + H], tokenStep: [...tokenStep, 'assigned', 'updated'] })
  assert.equal(s.crawl.tokenHeld, false, 'the export still lists the token, but a task ran after it')
  assert.equal(s.crawl.progress, 1)
  assert.equal(s.crawl.wastedWeek, 0)
})

test('with no export, the log alone tells: a refusal is the newest line, so a token is held', () => {
  const s = status({ ...owner, exported: null, exportAt: undefined })
  assert.equal(s.crawl.tokenHeld, true)
  assert.equal(s.void.tokenHeld, null, 'no line says the void token was given or refused')
  assert.equal(s.void.motesHeld, null)
  assert.equal(s.plain, null)
})

test('a crawl task part-way: progress counts the updates since the last token, at most five', () => {
  const t0 = WEEK + H
  const s = status({ tokenTs: [GIVEN, t0, t0 + H, t0 + 2 * H], tokenStep: ['given', 'assigned', 'updated', 'updated'], crawlTs: [t0 + H, t0 + 2 * H], exported: {}, exportAt: EXPORT - 4 * D })
  assert.equal(s.crawl.tokenHeld, false)
  assert.equal(s.crawl.progress, 2)
})

test('the game prints two updated lines per crawl, in one second: progress counts crawls, not lines (review of 0.1.66)', () => {
  const t0 = WEEK + H
  const c1 = t0 + H
  const c2 = t0 + 2 * H
  const s = status({ tokenTs: [GIVEN, t0, c1, c1, c2, c2 + 1_000], tokenStep: ['given', 'assigned', 'updated', 'updated', 'updated', 'updated'], crawlTs: [c1, c2], exported: {}, exportAt: EXPORT - 4 * D })
  assert.equal(s.crawl.progress, 2)
})

test('the crawl that earns the token is not wasted: it completes in the same second as the given line (review of 0.1.66)', () => {
  const earned = WEEK + 2 * D
  const fifth = { tokenTs: [WEEK + H, earned], tokenStep: ['assigned', 'given'], crawlTs: [WEEK + D, earned], exported: {}, exportAt: WEEK }
  const s = status(fifth)
  assert.equal(s.crawl.tokenHeld, true)
  assert.equal(s.crawl.wastedWeek, 0)
  assert.equal(tokenRowNote(CRAWL_TOKEN, s), 'Held: crawls give no progress')
  // a crawl after it, still holding the token, is wasted
  assert.equal(status({ ...fifth, crawlTs: [...fifth.crawlTs, earned + H] }).crawl.wastedWeek, 1)
})

test('the Currencies rows get the token notes, the void mote keeps its week line (layout C)', () => {
  const s = status(owner)
  const rows = withTokenNotes(currencyRows({ screen: {}, runes: {}, exported, exportAt: EXPORT, voidGiven, raidsDone: voidGiven, weekStart: WEEK }, itemCountKey), s)
  assert.equal(rows.find((r) => r.item === VOID_TOKEN)?.note, VOID_HELD_TEXT)
  assert.equal(rows.find((r) => r.item === CRAWL_TOKEN)?.note, 'Held: 8 crawls this week wasted')
  assert.equal(rows.find((r) => r.item === VOID_MOTE)?.note, 'Raid tasks this week: 3 of 3')
  assert.equal(rows.find((r) => r.item === 'Token of Reincarnation')?.note, undefined)
})

test("the watcher's baseline: launch replays no old refusal, a live one fires once", () => {
  const baseline = newestRefusal(tokenTs, tokenStep)
  assert.equal(baseline, refusedWeek[3])
  assert.deepEqual(refusalsAfter(tokenTs, tokenStep, baseline ?? -Infinity), [])
  const live = (baseline ?? 0) + H
  assert.deepEqual(refusalsAfter([...tokenTs, live], [...tokenStep, 'held'], baseline ?? -Infinity), [live])
  assert.equal(newestRefusal([], []), null)
})
