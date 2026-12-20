// The credit switch (owner, 2026-12-17: "sure" to an opt-in "credit my character name"): the wiki's
// `characterName` on each drop observation, only with the player's consent and only when the wiki's
// status lists it among `limits.optionalEventFields` (API_Documentation, schema 1). Decided when a
// batch is built; a batch in flight loses its name before it goes again once the switch is off
// (drain.ts, THE CHARACTER NAME). `fetch` is a stub; nothing here reaches a network.

import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { createObsClient, type FetchLike } from '../src/main/dropObs/client'
import { drainOnce, newStatusCache, type DrainDeps } from '../src/main/dropObs/drain'
import { creditName, nextBatch, obsEvents, type ObsEvent } from '../src/main/dropObs/events'
import { asState, defaultState, type ObsState } from '../src/main/dropObs/state'
import { resetWikiUsage } from '../src/main/wikiUsage'

const T0 = Date.parse('2026-12-17T12:00:00.000Z')
let t = T0
const now = (): number => t

type Answer = { status?: number; body?: unknown } | 'network'
let submitted: { batchId: string; events: Record<string, unknown>[] }[] = []
/** What the wiki answers a submit; the happy receipt when it gives nothing. */
let onSubmit: (n: number) => Answer | undefined = () => undefined
/** The status's `optionalEventFields`; null leaves the key out (an older wiki). */
let optional: string[] | null = ['characterName']

const ACCOUNT = { id: 42, name: 'Kaltinril' }

function answer(p: Record<string, string>): Answer {
  if (p.meta === 'tokens' && p.type === 'login') return { body: { query: { tokens: { logintoken: 'LT' } } } }
  if (p.action === 'login') return { body: { login: { result: 'Success' } } }
  if (p.meta === 'userinfo') return { body: { query: { userinfo: ACCOUNT } } }
  if (p.meta === 'tokens' && p.type === 'csrf') return { body: { query: { tokens: { csrftoken: 'CSRF' } } } }
  if (p.operation === 'status') {
    const limits = { events: 100, bytes: 262144, eventBytes: 4096, hourlyBatches: 120, ...(optional === null ? {} : { optionalEventFields: optional }) }
    return { body: { eozobservations: { schemaVersion: 1, enabled: true, available: true, account: ACCOUNT, limits } } }
  }
  if (p.operation === 'submit') {
    const batch = JSON.parse(p.batch) as { batchId: string; events: Record<string, unknown>[] }
    submitted.push(batch)
    const own = onSubmit(submitted.length)
    if (own !== undefined) return own
    return { body: { eozobservations: { schemaVersion: 1, batchId: batch.batchId, account: ACCOUNT, accepted: batch.events.map((e) => e.id), duplicates: [], conflicts: [], rejected: [] } } }
  }
  return { status: 400, body: { error: { code: 'unexpected', info: '' } } }
}

const fakeFetch: FetchLike = (url, init) => {
  const params = Object.fromEntries(new URLSearchParams(init.method === 'GET' ? url.split('?')[1] : init.body))
  const a = answer(params)
  if (a === 'network') return Promise.reject(new Error('socket hang up'))
  return Promise.resolve(new Response(JSON.stringify(a.body ?? {}), { status: a.status ?? 200, headers: { 'content-type': 'application/json' } }))
}

const rows = (n: number, from = 0): { ts: number; item: string; source: string; zone: string }[] =>
  Array.from({ length: n }, (_, i) => ({ ts: T0 - (from + i + 1) * 60_000, item: `Item ${String(from + i)}`, source: 'a rat', zone: 'Befallen' }))

const ctx = { server: 'freeport', character: 'Primitive', players: new Set<string>(), now: T0 }
const events = (n: number, from = 0): ObsEvent[] => obsEvents(rows(n, from), ctx)

/** A drain whose switch reads `credit.name` (null: off) each time a batch is built. */
function setup(list: ObsEvent[], credit: { name: string | null }): { deps: DrainDeps; state: ObsState } {
  const state = { ...defaultState(), enabled: true, username: 'Kaltinril@companion', passwordEnc: 'x' }
  const deps: DrainDeps = {
    state,
    save: () => undefined,
    client: createObsClient({ fetch: fakeFetch, now, sleep: (ms) => Promise.resolve(void (t += ms)) }),
    events: () => list,
    credentials: () => Promise.resolve({ username: 'Kaltinril@companion', password: 'pw' }),
    clientVersion: 'everquest-companion/0.1.0-test',
    now,
    cache: newStatusCache(),
    creditName: () => credit.name
  }
  return { deps, state }
}

/** Past the 30 s spacing and any backoff. */
const later = (state: ObsState): void => {
  t = Math.max(t, state.nextAttemptAt, state.lastSubmitAt + 30_000) + 1000
}

const names = (b: { events: Record<string, unknown>[] }): unknown[] => b.events.map((e) => e.characterName)

beforeEach(() => {
  t = T0
  submitted = []
  onSubmit = () => undefined
  optional = ['characterName']
  resetWikiUsage()
})

test('OFF (THE DEFAULT): no characterName key on any event, the wiki advertising it or not', async () => {
  assert.equal(defaultState().creditName, false, 'off by default')
  assert.equal(asState({ version: 1 }).creditName, false, 'a file from before the switch reads off')
  const { deps } = setup(events(3), { name: null })
  assert.equal(await drainOnce(deps), 'sent')
  assert.equal(submitted.length, 1)
  for (const e of submitted[0].events) assert.ok(!('characterName' in e), 'no key at all, never a null')
  assert.ok(!JSON.stringify(submitted[0]).includes('Primitive'))
})

test('ON: every event of the batch carries the name, last, exactly as given', async () => {
  const { deps } = setup(events(3), { name: 'Primitive' })
  assert.equal(await drainOnce(deps), 'sent')
  assert.deepEqual(names(submitted[0]), ['Primitive', 'Primitive', 'Primitive'])
  assert.equal(Object.keys(submitted[0].events[0]).at(-1), 'characterName')
})

test('ON, PER CHARACTER: each batch carries the name of the character its events were read for', async () => {
  const credit = { name: 'Primitive' as string | null }
  const { deps, state } = setup(events(2), { name: null })
  deps.creditName = () => credit.name
  assert.equal(await drainOnce(deps), 'sent')
  // Another character attached: its events, its name.
  credit.name = 'Malkil'
  deps.events = () => obsEvents(rows(2, 10), { ...ctx, server: 'oasis', character: 'Malkil' })
  later(state)
  assert.equal(await drainOnce(deps), 'sent')
  assert.deepEqual(submitted.map(names), [['Primitive', 'Primitive'], ['Malkil', 'Malkil']])
})

test('ON, BUT THE WIKI DOES NOT ADVERTISE characterName: no name is sent', async () => {
  optional = null
  const { deps } = setup(events(2), { name: 'Primitive' })
  assert.equal(await drainOnce(deps), 'sent')
  for (const e of submitted[0].events) assert.ok(!('characterName' in e))
  optional = []
  const again = setup(events(2, 5), { name: 'Primitive' })
  assert.equal(await drainOnce(again.deps), 'sent')
  for (const e of submitted[1].events) assert.ok(!('characterName' in e))
})

test('TURNED OFF MID-QUEUE: the batch in flight loses its name before it goes again, and no later batch carries one', async () => {
  const credit = { name: 'Primitive' as string | null }
  // 150 reports: two batches. The first send's answer is lost, so it stays in flight, named.
  const { deps, state } = setup(events(150), credit)
  onSubmit = (n) => (n === 1 ? 'network' : undefined)
  assert.equal(await drainOnce(deps), 'retry')
  assert.equal(submitted.length, 1)
  assert.ok(names(submitted[0]).every((n) => n === 'Primitive'), 'it went named while the switch was on')
  const firstId = submitted[0].batchId
  // The player turns it off.
  credit.name = null
  later(state)
  assert.equal(await drainOnce(deps), 'sent')
  later(state)
  assert.equal(await drainOnce(deps), 'sent')
  assert.equal(submitted.length, 3)
  for (const b of submitted.slice(1)) for (const e of b.events) assert.ok(!('characterName' in e), 'no name after it was turned off')
  // The same reports (the same IDs), so nothing is counted twice; a new batch ID, as its content changed.
  assert.deepEqual(submitted[1].events.map((e) => e.id), submitted[0].events.map((e) => e.id))
  assert.notEqual(submitted[1].batchId, firstId)
  assert.equal(state.delivered.length, 150)
})

test('TURNED ON MID-QUEUE: a batch already in flight goes again exactly as it was built (no name); the next carries it', async () => {
  const credit = { name: null as string | null }
  const { deps, state } = setup(events(150), credit)
  onSubmit = (n) => (n === 1 ? 'network' : undefined)
  assert.equal(await drainOnce(deps), 'retry')
  credit.name = 'Primitive'
  later(state)
  assert.equal(await drainOnce(deps), 'sent')
  assert.equal(submitted[1].batchId, submitted[0].batchId, 'an exact resend')
  later(state)
  assert.equal(await drainOnce(deps), 'sent')
  assert.ok(names(submitted[2]).every((n) => n === 'Primitive'))
})

test('THE NAME AS THE SCHEMA TAKES IT: 1 to 120 characters, no controls, paths or URLs; otherwise left off', () => {
  assert.equal(creditName('Primitive'), 'Primitive')
  assert.equal(creditName('  Prim\u0007itive '), 'Prim itive', 'controls out, spaces folded')
  assert.equal(creditName(''), undefined)
  assert.equal(creditName(null), undefined)
  assert.equal(creditName('x'.repeat(120)), 'x'.repeat(120))
  assert.equal(creditName('x'.repeat(121)), undefined)
  assert.equal(creditName('é'.repeat(120)), 'é'.repeat(120), 'counted in characters, not bytes')
  for (const bad of ['C:\\Users\\me', 'logs/eqlog', 'https://example.com', 'www.example.com']) assert.equal(creditName(bad), undefined, bad)
  const batch = nextBatch(events(1), '0.1', { events: 100, bytes: 262144, eventBytes: 4096 }, 'https://example.com')
  assert.ok(batch !== null && !('characterName' in batch.events[0]))
})
