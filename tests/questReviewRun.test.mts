// One read per page revision (plan D18): when only the rules move, `prepare` hands the stored
// reading back to `compare` with no todo file and no model (scripts/sources/questReviewRun.ts).
// Runs on the committed quest cache and data; the review store and scratch go to a temp folder.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { collect } from '../scripts/sources/questReviewCollect'
import { compare, prepare, recheckPages, sortPages } from '../scripts/sources/questReviewRun'
import type { PageContext } from '../scripts/sources/questReviewDecide'
import { auditSize, reviewEraOf } from '../scripts/sources/questReviewSelect'
import { needSignals } from '../scripts/sources/questReviewSignals'
import { readReview, writeReview } from '../scripts/sources/questReviewStore'
import type { QuestReview } from '../scripts/sources/questReviewStore'
import { loadCorpus, pageContext, pageFile, revOf, workFileText, workPaths, writeJson, type Corpus } from '../scripts/sources/questReviewWork'
import { questHiddenByDefault } from '../src/shared/quests/questWikiDeleted'
import { lenkaReading } from './questReviewFixtures.mts'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const PAGE = "Lenka's Pouch"

/** The committed corpus, loaded once for the file (each load is a full rules build of the quest pack).
 *  The tests only read it: the two that run prepare/compare/collect give them a copy with their own
 *  work folder. */
let loaded: Corpus | undefined
const corpusOnce = (): Corpus => (loaded ??= loadCorpus(ROOT))

test('a moved rulesHash at the same revision re-compares the stored reading: no todo file, no model', () => {
  const corpus = corpusOnce()
  const work = mkdtempSync(join(tmpdir(), 'quest-review-run-'))
  const log = console.log
  try {
    const c = { ...corpus, work }
    const pageid = c.idOf.get(PAGE) ?? 0
    const rev = revOf(c, pageid) ?? 0
    const reading = { ...lenkaReading(), pageRev: rev }
    writeReview(work, { page: PAGE, pageid, pageRev: rev, rulesHash: '000000000000', reviewedAt: '2026-12-02', by: 'ai', models: ['haiku'], verdict: 'agrees', reading })
    console.log = (): void => undefined
    const run = prepare(ROOT, { eras: ['classic'], limit: 0, audit: 0, seed: 't' }, c)
    const w = workPaths(work)
    const entry = run.pages.find((p) => p.pageid === pageid)
    assert.equal(entry?.reused, true)
    assert.equal(existsSync(join(w.todo, `${String(pageid)}.json`)), false, 'no todo file')
    assert.deepEqual((JSON.parse(readFileSync(join(w.todo, 'BATCHES.json'), 'utf8')) as { batches: unknown[] }).batches, [], 'nothing for a reader')
    assert.deepEqual(JSON.parse(readFileSync(join(w.out, `${String(pageid)}.json`), 'utf8')), reading, 'the stored reading stands in for the reader')
    const after = compare(ROOT, c)
    const decided = after.decided.find((r) => r.pageid === pageid)
    assert.ok(decided, after.flagged.map((f) => f.why).join('\n'))
    assert.deepEqual(decided.models, ['haiku'], 'no new model named: the reading is the old one')
    assert.equal(after.judge.some((j) => j.pageid === pageid), false)
  } finally {
    console.log = log
    rmSync(work, { recursive: true, force: true })
  }
})

test('a {{Delete}} page with a reason goes to no reader unless --pages names it; a bare tag is read like any other', () => {
  const c = corpusOnce()
  const hidden = Object.keys(c.rules).filter((p) => questHiddenByDefault(c.rules[p]))
  const bare = Object.keys(c.rules).filter((p) => c.rules[p].wikiDeleted !== undefined && !questHiddenByDefault(c.rules[p]))
  assert.ok(hidden.length > 0)
  // no stored review: each would be read (a new page); none is read
  const s = sortPages(c, hidden, new Set(), new Map())
  assert.deepEqual(s.read.map((p) => p.page), [])
  assert.equal(s.wikiDeleted.length + s.stamp.length + s.skipped.length, hidden.length)
  const named = sortPages(c, [hidden[0]], new Set([hidden[0]]), new Map())
  assert.deepEqual(named.read.map((p) => p.page), [hidden[0]])
  // a bare tag is never set aside: read (a need signal) or stamped as usual
  assert.deepEqual(sortPages(c, bare, new Set(), new Map()).wikiDeleted, [])
})

test('new or changed (2026-12-05): no stored review, or a moved revision, is read with no other signal; an owner override keeps its re-check', () => {
  const c = corpusOnce()
  const quiet = [...c.quests.values()]
    .filter((q) => reviewEraOf(q) === 'classic')
    .map((q) => pageContext(c, q.page, { signals: [], audit: false, today: 'd' }))
    .find((x): x is PageContext => typeof x !== 'string' && !questHiddenByDefault(x.rules) && needSignals({ catalog: x.catalog, rules: x.rules, wikitext: x.wikitext, names: x.names, ingredientsOf: c.ingredientsOf }).signals.length === 0)
  assert.ok(quiet, 'a page no page-read signal names')
  const { page, pageid, pageRev, rulesHash } = quiet
  const stored = (over: Partial<QuestReview>): Map<number, QuestReview> => new Map([[pageid, { page, pageid, pageRev, rulesHash, reviewedAt: '2026-12-01', verdict: 'rules', ...over }]])
  const fresh = sortPages(c, [page], new Set(), new Map())
  assert.deepEqual(fresh.read.map((p) => p.signals), [['pageChanged']], 'no stored review: a new page')
  assert.ok(fresh.read[0].why.includes('pageChanged: no stored review (a new page)'))
  assert.equal(sortPages(c, [page], new Set(), stored({})).current, 1, 'a stamp at this revision stands')
  for (const over of [{}, { by: 'ai' as const, verdict: 'agrees' as const, reading: {} as never }, { by: 'ai' as const, verdict: 'override' as const, override: {} }]) {
    const moved = sortPages(c, [page], new Set(), stored({ ...over, pageRev: pageRev - 1 }))
    assert.deepEqual(moved.read.map((p) => p.signals), [['pageChanged']], `a ${over.verdict ?? 'rules'} review at an older revision`)
    assert.ok(moved.read[0].why.includes(`pageChanged: the wiki revision moved from ${String(pageRev - 1)} to ${String(pageRev)} since the stored review`))
  }
  const owner = sortPages(c, [page], new Set(), stored({ pageRev: pageRev - 1, by: 'owner', verdict: 'override', override: {} }))
  assert.deepEqual([owner.read.length, owner.recheck], [0, [page]], 'an owner override whose page moved is listed for a re-check, never read on its own')
})

test('--recheck (2026-12-13): an owner override whose page moved, or one named, is read again; collect replaces it and says so; without the flag it is only listed', () => {
  const corpus = corpusOnce()
  const work = mkdtempSync(join(tmpdir(), 'quest-review-recheck-'))
  const log = console.log
  const lines: string[] = []
  try {
    const c = { ...corpus, work }
    const pageid = c.idOf.get(PAGE) ?? 0
    const rev = revOf(c, pageid) ?? 0
    const base = { page: PAGE, pageid, rulesHash: '000000000000', reviewedAt: '2026-12-02', by: 'owner' as const, verdict: 'override' as const, override: { sayLines: [] }, reason: 'contradiction' as const, note: 'old' }
    const moved = new Map([[pageid, { ...base, pageRev: rev - 1 }]])
    const current = new Map([[pageid, { ...base, pageRev: rev }]])
    assert.deepEqual(recheckPages(c, [PAGE], moved), [PAGE], 'moved')
    assert.deepEqual(recheckPages(c, [PAGE], current), [], 'current and not named: stands')
    assert.deepEqual(recheckPages(c, [PAGE], current, new Set([PAGE])), [PAGE], 'current but named')
    assert.deepEqual(recheckPages(c, [PAGE], new Map([[pageid, { ...base, by: 'ai' as const, pageRev: rev - 1 }]])), [], 'an AI override goes by pageChanged, not here')
    writeReview(work, { ...base, pageRev: rev - 1 })
    console.log = (...a: unknown[]): void => void lines.push(a.join(' '))
    const listed = prepare(ROOT, { eras: ['classic'], pages: [PAGE], audit: 0, seed: 't' }, c)
    assert.deepEqual([listed.recheck, listed.pages.length], [[PAGE], 0], 'without --recheck: listed, not read')
    rmSync(workPaths(work).run, { force: true })
    const run = prepare(ROOT, { eras: ['classic'], pages: [PAGE], audit: 0, seed: 't', recheck: true }, c)
    assert.deepEqual([run.recheck, run.rechecked, run.pages.map((p) => p.pageid)], [[], [PAGE], [pageid]], 'with --recheck: read again')
    assert.equal(readReview(work, pageid)?.by, 'owner', 'the owner file stands until collect')
    writeJson(pageFile(workPaths(work).out, pageid), { ...lenkaReading(), pageRev: rev })
    compare(ROOT, c)
    collect(ROOT, c)
    const after = readReview(work, pageid)
    assert.notEqual(after?.by, 'owner', 'replaced')
    assert.equal(after?.pageRev, rev)
    assert.ok(lines.some((l) => l.includes(`owner/log override read again, ${PAGE}: the owner override (read at ${String(rev - 1)})`)), lines.join('\n'))
    const ledger = JSON.parse(readFileSync(join(work, 'docs/community/ai-usage/ledger.jsonl'), 'utf8').trim().split('\n').at(-1) ?? '{}') as { started?: string; ended?: string }
    const iso = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/
    assert.match(ledger.started ?? '', iso, 'the ledger line says when the run was prepared')
    assert.match(ledger.ended ?? '', iso, 'and when it was collected')
    assert.ok((ledger.started ?? '') <= (ledger.ended ?? ''), 'started before ended')
  } finally {
    console.log = log
    rmSync(work, { recursive: true, force: true })
  }
})

test('the audit adds at most 10% of the pages selected, at least 5', () => {
  assert.deepEqual([auditSize(20, 484), auditSize(20, 5), auditSize(20, 0), auditSize(20, 120), auditSize(3, 100)], [20, 5, 5, 12, 3])
})

test('a work file is valid JSON that can be read in parts: the page text one line per entry, no value on one long line', () => {
  const page = Array.from({ length: 400 }, (_, i) => `* Turn in [[Item ${String(i)}]] to [[Npc ${String(i)}]] (to receive [[Reward ${String(i)}]])`).join('\n')
  const text = workFileText({ task: 'read', page: 'A Long Page', rules: { steps: Array.from({ length: 60 }, (_, i) => ({ kind: 'give', text: `step ${String(i)}` })) }, wikitext: page })
  const back = JSON.parse(text) as { wikitext: string[]; page: string }
  assert.equal(back.wikitext.join('\n'), page)
  assert.equal(back.page, 'A Long Page')
  const lines = text.split('\n')
  assert.ok(lines.length > 400, 'one line per page line')
  assert.ok(Math.max(...lines.map((l) => l.length)) < 200, 'no long line')
  assert.equal(lines.at(-2), '}', 'the last line closes the file')
})
