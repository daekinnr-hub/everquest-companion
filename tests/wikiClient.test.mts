// wikiClient.test.mts — the shared eqlwiki client behind the app's wiki reads (item, mob and quest
// Copy, the drop numbers).
//
// Each service creates its OWN instance (its own job queue). What is pinned here: a missing page reads
// as '' and a network failure as null, the queue runs jobs one at a time, and ONE WIKI, ONE BUDGET
// (2026-12-09): every request of every client waits WIKI_REQUEST_GAP_MS after the one before, and a
// 429/5xx, or a `maxlag`/`ratelimited` error inside an HTTP 200, silences EVERY client for the server's
// Retry-After. Any other API error is transient (null), never "no page". The budget runs on an injected
// clock, so nothing here waits a real second.

import { test, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { createWikiClient, resetWikiBudget, WIKI_REQUEST_GAP_MS } from '../src/main/wikiClient'

/** A clock whose sleep moves time at once; `slept` lists every wait the budget asked for. */
function fakeClock(): { now: () => number; sleep: (ms: number) => Promise<void>; advance: (ms: number) => void; slept: number[] } {
  let t = 1_000_000
  const slept: number[] = []
  return {
    now: () => t,
    sleep: (ms) => {
      slept.push(ms)
      t += ms
      return Promise.resolve()
    },
    advance: (ms) => {
      t += ms
    },
    slept
  }
}
let clock = fakeClock()

const realFetch = globalThis.fetch
beforeEach(() => {
  clock = fakeClock()
  resetWikiBudget(clock)
})
afterEach(() => {
  globalThis.fetch = realFetch
  resetWikiBudget()
})

/** Replace `fetch` with a scripted responder; returns the list of URLs asked for. */
function stubFetch(respond: (url: string) => Response): string[] {
  const asked: string[] = []
  globalThis.fetch = ((input: string | URL | Request) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    asked.push(url)
    return Promise.resolve(respond(url))
  }) as typeof fetch
  return asked
}

test('a 429 on ONE client silences EVERY client for Retry-After, and the wiki is asked again after it', async () => {
  let status = 429
  const asked = stubFetch(() => (status === 429 ? new Response('', { status, headers: { 'retry-after': '60' } }) : Response.json({ query: { search: [] } })))
  const a = createWikiClient('item copy')
  const b = createWikiClient('mob copy')
  assert.equal(await a.searchTitles('Fippy Darkpaw'), null)
  assert.equal(asked.length, 1)
  // a is cooling down: no request at all.
  assert.equal(await a.fetchWikitext('Fippy Darkpaw'), null)
  // b shares the quiet period: no request either.
  assert.equal(await b.searchTitles('Fippy Darkpaw'), null)
  assert.equal(await b.fetchDrops('Fippy Darkpaw'), null)
  assert.equal(asked.length, 1, 'one wiki, one quiet period')
  clock.advance(59_000)
  assert.equal(await b.searchTitles('Fippy Darkpaw'), null)
  assert.equal(asked.length, 1, 'still quiet a second before Retry-After ends')
  status = 200
  clock.advance(1_000)
  assert.deepEqual(await b.searchTitles('Fippy Darkpaw'), [])
  assert.equal(asked.length, 2, 'asked again once the cooldown passed')
})

test('EVERY REQUEST OF EVERY CLIENT WAITS ITS TURN: one at a time, a full gap apart, inside a job too', async () => {
  const at: number[] = []
  let inFlight = 0
  let most = 0
  globalThis.fetch = (async () => {
    at.push(clock.now())
    inFlight++
    most = Math.max(most, inFlight)
    await new Promise((r) => setTimeout(r, 2))
    inFlight--
    return Response.json({ query: { search: [{ title: 'Rusty Dagger' }] }, parse: { wikitext: '{{Itempage}}' } })
  }) as typeof fetch
  const item = createWikiClient('item copy')
  const mob = createWikiClient('mob copy')
  // A two-request job on each client (search, then the page), queued at the same moment.
  const job = (c: typeof item) => c.enqueue(async () => [await c.searchTitles('x'), await c.fetchWikitext('Rusty Dagger')])
  await Promise.all([job(item), job(mob), item.fetchDrops('a gnoll')])
  assert.equal(at.length, 5)
  assert.equal(most, 1, 'never two requests in flight at once, across clients')
  for (let i = 1; i < at.length; i++) assert.ok(at[i] - at[i - 1] >= WIKI_REQUEST_GAP_MS, `request ${i} came ${at[i] - at[i - 1]} ms after the one before`)
  assert.equal(WIKI_REQUEST_GAP_MS, 1000, 'one request per second (agent/WIKI.md)')
})

test('AN API ERROR INSIDE AN HTTP 200 IS NEVER "NO PAGE": maxlag and ratelimited silence every client, any other error is offline', async () => {
  let error = 'maxlag'
  const asked = stubFetch((url) => {
    const q = new URL(url).searchParams
    if (q.get('page') === 'Missing') return Response.json({ error: { code: 'missingtitle' } })
    return Response.json({ error: { code: error, info: 'Waiting for a database server' } }, { headers: error === 'maxlag' ? { 'retry-after': '5' } : {} })
  })
  const a = createWikiClient('item copy')
  const b = createWikiClient('quest copy')
  assert.equal(await a.fetchWikitext('Rusty Dagger'), null, 'maxlag is offline, not a missing page')
  assert.equal(await b.fetchPage('Rusty Dagger'), null)
  assert.equal(asked.length, 1, 'maxlag started the shared quiet period (Retry-After 5)')
  clock.advance(5_000)
  error = 'ratelimited'
  assert.equal(await b.searchTitles('rusty dagger'), null, 'ratelimited is offline, not a zero-hit search')
  assert.equal(asked.length, 2)
  assert.equal(await a.searchTitles('rusty dagger'), null)
  assert.equal(asked.length, 2, 'ratelimited (no Retry-After header here: 60 s) silenced the other client too')
  clock.advance(60_000)
  error = 'internal_api_error_DBQueryError'
  assert.equal(await a.fetchWikitext('Rusty Dagger'), null, 'another API error is transient')
  assert.equal(await a.searchTitles('rusty dagger'), null)
  assert.equal(asked.length, 4, 'and starts no quiet period')
  assert.equal(await a.fetchWikitext('Missing'), '', 'missingtitle stays the one real negative')
})

test('search hits, a zero-hit search, a missing page and a page body read as before', async () => {
  stubFetch((url) => {
    const q = new URL(url).searchParams
    assert.equal(q.get('format'), 'json')
    assert.equal(q.get('formatversion'), '2')
    if (q.get('action') === 'query') {
      const hits = q.get('srsearch') === 'nothing' ? [] : [{ title: 'Rusty Dagger' }]
      assert.equal(q.get('srlimit'), '8')
      return Response.json({ query: { search: hits } })
    }
    if (q.get('page') === 'Missing') return Response.json({ error: { code: 'missingtitle' } })
    return Response.json({ parse: { wikitext: '{{Itempage}}' } })
  })
  const c = createWikiClient()
  assert.deepEqual(await c.searchTitles('rusty dagger'), [{ title: 'Rusty Dagger' }])
  assert.deepEqual(await c.searchTitles('nothing'), [])
  assert.equal(await c.fetchWikitext('Missing'), '')
  assert.equal(await c.fetchWikitext('Rusty Dagger'), '{{Itempage}}')
})

test('a network failure is null, never a negative', async () => {
  globalThis.fetch = (() => Promise.reject(new Error('offline'))) as typeof fetch
  const c = createWikiClient()
  assert.equal(await c.searchTitles('anything'), null)
  assert.equal(await c.fetchWikitext('anything'), null)
})

test('the queue runs one job at a time and survives a job that throws', async () => {
  const c = createWikiClient()
  const order: string[] = []
  const first = c.enqueue(async () => {
    order.push('first:start')
    await new Promise((r) => setTimeout(r, 5))
    order.push('first:end')
    throw new Error('boom')
  })
  const second = c.enqueue(() => {
    order.push('second')
    return Promise.resolve(2)
  })
  await assert.rejects(first, /boom/)
  assert.equal(await second, 2)
  assert.deepEqual(order, ['first:start', 'first:end', 'second'])
})

test('fetchPage names the page a redirect landed on, and reads a missing page as empty text', async () => {
  stubFetch((url) => {
    const q = new URL(url).searchParams
    assert.equal(q.get('redirects'), '1')
    if (q.get('page') === 'Missing') return Response.json({ error: { code: 'missingtitle' } })
    return Response.json({ parse: { title: "What's going on here", wikitext: '{{Classic Era}}' } })
  })
  const c = createWikiClient()
  assert.deepEqual(await c.fetchPage('What`s going on here?'), { title: "What's going on here", text: '{{Classic Era}}' })
  assert.deepEqual(await c.fetchPage('Missing'), { title: 'Missing', text: '' })
})
