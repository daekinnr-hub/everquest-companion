// The Gaps tab's one wiki read (Copy on a Quests row): through the shared client, with at most one
// more read on the same click for a `?` the wiki drops or a stub page that only links its own title's
// other spelling. `fetch` is stubbed: tests send the wiki nothing. One read answers the same title's
// clicks for COPY_READ_KEEP_MS (2026-12-09), so each test asks its own titles. The shared one-per-second
// budget runs on a clock whose sleep moves time at once.
import { test, beforeEach, afterEach, mock } from 'node:test'
import assert from 'node:assert/strict'
import { readQuestPage } from '../src/main/gapQuestLive'
import { COPY_READ_KEEP_MS, resetWikiBudget } from '../src/main/wikiClient'

const realFetch = globalThis.fetch
beforeEach(() => {
  let now = 1_000_000
  resetWikiBudget({ now: () => now, sleep: (ms) => ((now += ms), Promise.resolve()) })
})
afterEach(() => {
  globalThis.fetch = realFetch
  resetWikiBudget()
})

/** Pages by title; anything else is missing. Returns the titles asked for. */
function wikiOf(pages: Record<string, string>): string[] {
  const asked: string[] = []
  globalThis.fetch = ((input: string | URL | Request) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    const page = new URL(url).searchParams.get('page') ?? ''
    asked.push(page)
    const text = pages[page]
    return Promise.resolve(text === undefined ? Response.json({ error: { code: 'missingtitle' } }) : Response.json({ parse: { title: page, wikitext: text } }))
  }) as typeof fetch
  return asked
}

const STUB = '{| class="questTopTable"\n! Starts In:\n| ?\n|}\n\n[[Unfortunate News]]\n\n[[Category:Quests]]'

test('A STUB THAT ONLY LINKS ITS OTHER SPELLING IS FOLLOWED ONCE, AND NAMED', async () => {
  const asked = wikiOf({ 'Unfortunate news': STUB, 'Unfortunate News': '= Walkthrough =\nHand it in.' })
  assert.deepEqual(await readQuestPage('Unfortunate news'), { title: 'Unfortunate News', text: '= Walkthrough =\nHand it in.', stubOf: 'Unfortunate news' })
  assert.deepEqual(asked, ['Unfortunate news', 'Unfortunate News'])
})

test('A TRAILING ? THE WIKI DROPS IS ASKED ONCE WITHOUT IT; A PAGE IT LACKS EITHER WAY IS EMPTY', async () => {
  const asked = wikiOf({ "What's going on here": 'Talk to Nikko.' })
  assert.deepEqual(await readQuestPage("What's going on here?"), { title: "What's going on here", text: 'Talk to Nikko.' })
  assert.deepEqual(asked, ["What's going on here?", "What's going on here"])
  wikiOf({})
  assert.deepEqual(await readQuestPage('Nowhere Quest'), { title: 'Nowhere Quest', text: '' })
})

test('A QUEST READ ANSWERS THE SAME TITLE FOR HALF AN HOUR; two clicks while it is out share it; past it, the wiki is asked again', async () => {
  mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 11, 9) })
  try {
    const asked = wikiOf({ 'Kept Quest': 'Talk to Nikko.' })
    const [a, b] = await Promise.all([readQuestPage('Kept Quest'), readQuestPage('Kept Quest')])
    assert.deepEqual(a, { title: 'Kept Quest', text: 'Talk to Nikko.' })
    assert.deepEqual(b, a)
    assert.equal(asked.length, 1, 'two clicks, one read')
    mock.timers.tick(COPY_READ_KEEP_MS - 1)
    assert.deepEqual(await readQuestPage('Kept Quest'), a)
    assert.equal(asked.length, 1, 'a later click within the half hour asks nothing')
    mock.timers.tick(1)
    await readQuestPage('Kept Quest')
    assert.equal(asked.length, 2, 'past it, one fresh read')
    // A page the wiki lacks is an answer too, kept the same way (the `?` retry included: 2 requests once).
    wikiOf({})
    await readQuestPage('No Such Quest?')
    const again = wikiOf({})
    assert.deepEqual(await readQuestPage('No Such Quest?'), { title: 'No Such Quest?', text: '' })
    assert.deepEqual(again, [], 'the empty answer is kept')
  } finally {
    mock.timers.reset()
  }
})

test('A QUEST READ THAT FAILED, WHOLE OR IN PART, IS NEVER KEPT', async () => {
  globalThis.fetch = (() => Promise.reject(new Error('offline'))) as typeof fetch
  assert.equal(await readQuestPage('Offline Quest'), null)
  const asked = wikiOf({ 'Offline Quest': 'Hand it in.' })
  assert.deepEqual(await readQuestPage('Offline Quest'), { title: 'Offline Quest', text: 'Hand it in.' })
  assert.equal(asked.length, 1, 'the offline answer was not kept: the next click asks')
  // The page reads, but the stub's target does not: the stub is shown, and asked again next click.
  let reads = 0
  globalThis.fetch = ((input: string | URL | Request) => {
    const page = new URL(String(input)).searchParams.get('page')
    reads++
    if (page === 'Partial news') return Promise.resolve(Response.json({ parse: { title: page, wikitext: STUB.replace('Unfortunate News', 'Partial News') } }))
    return Promise.reject(new Error('offline'))
  }) as typeof fetch
  assert.equal((await readQuestPage('Partial news'))?.title, 'Partial news')
  assert.equal(reads, 2)
  await readQuestPage('Partial news')
  assert.equal(reads, 4, 'the partial answer was not kept')
})
