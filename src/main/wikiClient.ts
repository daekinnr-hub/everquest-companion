// wikiClient.ts — the eqlwiki.com MediaWiki client behind the app's wiki reads: each caused by a
// Copy click in the Gaps tab (owner, 2026-10-26): `lookupItemOnCopy` (itemLookup.ts),
// `lookupMobOnCopy` (mobLookup.ts) and the quest Copy (gapQuestLive.ts); and the drop-database read
// on a mob page, only while the player's own switch is on (wikiDrops.ts; owner, 2026-11-29,
// requirements/drop-db-submit.md). Nothing else may create or use one; tests/wikiTraffic.test.mts
// pins who does. Electron-free: `fetch` and timers.
//
// ONE WIKI, ONE BUDGET (2026-12-09, after an audit of the Copy paths). Each service calls
// `createWikiClient()` once and gets its own serialized job queue, but every client's requests go
// through ONE module-level turn: one request in flight app-wide, the next starting no sooner than
// WIKI_REQUEST_GAP_MS after the one before (the wiki's 1 request per second, agent/WIKI.md), and ONE
// quiet period. Before, the gap was 150 ms between a client's JOBS (the 2-3 requests inside a job went
// back to back) and each client honoured its own cooldown, so up to four queues sent at once.
//
// AGENTS.md "Scraper etiquette" is a LAW here: a 429/5xx, or an API error that says the same inside an
// HTTP 200 (`maxlag`, `ratelimited`), silences EVERY client until the server's cooldown expires.
//
// Every request is counted in this machine's wiki ledger under the client's feature name, and sends
// the fork's User-Agent (wikiUsage.ts, owner 2026-10-23).

import { recordAppWikiCall, WIKI_UA, wikiKindOf } from './wikiUsage'

/** The wiki's API endpoint: spelled here once; the drop-database client (dropObs/client.ts) reads it too. */
export const WIKI_API = 'https://eqlwiki.com/api.php'
const API = WIKI_API
/** The wiki's one request per second (agent/WIKI.md), for every read client in the app together. */
export const WIKI_REQUEST_GAP_MS = 1000
/** How long one Copy read answers the same row's later clicks (mob pages, quest pages; owner,
 *  2026-11-11: "we do not want to hit the wiki so much"). */
export const COPY_READ_KEEP_MS = 30 * 60 * 1000
const REQUEST_TIMEOUT_MS = 8000
const RETRY_AFTER_FALLBACK_MS = 60_000
/** API error codes that mean the server wants quiet, though the HTTP status was 200. */
const QUIET_CODES = new Set(['maxlag', 'ratelimited'])
/** API error codes of a parse that are a real "no such page"; any other error is transient. */
const NO_PAGE_CODES = new Set(['missingtitle', 'invalidtitle', 'pagecannotexist'])

export interface WikiClient {
  /** A page's raw wikitext. '' when the page doesn't exist, null on network error, a cooldown or
   *  any other API error. */
  fetchWikitext(title: string): Promise<string | null>
  /** The same read with the title it landed on (a redirect followed): text '' when the page doesn't
   *  exist, null on network error. The Gaps tab's quest Copy names the page it compared against. */
  fetchPage(title: string): Promise<{ title: string; text: string } | null>
  /** The search hits for a query (up to 8), or null on network error or an API error. An EMPTY array
   *  is a real zero-hit search — a negative worth caching — and distinct from null ('offline'). */
  searchTitles(query: string): Promise<{ title: string }[] | null>
  /** Run `job` on this client's serialized queue, one job at a time whatever the job before's
   *  outcome (the requests inside are spaced by the shared turn). Resolves/rejects with the job's
   *  own result. */
  enqueue<T>(job: () => Promise<T>): Promise<T>
  /** The drop database's public summary for one NPC (`action=eqldrops`, read schema 2), as the
   *  wiki sent it; null on network error or a cooldown. Only wikiDrops.ts asks it. */
  fetchDrops(npc: string): Promise<unknown>
}

// ---- the shared budget ---------------------------------------------------------------------------

/** The clock the budget runs on: real time in the app, a fake one in tests. */
export interface WikiPace {
  now(): number
  sleep(ms: number): Promise<void>
}
const REAL_PACE: WikiPace = { now: () => Date.now(), sleep: (ms) => new Promise((r) => setTimeout(r, ms)) }
let pace: WikiPace = REAL_PACE
/** The earliest moment the next request may start. */
let nextRequestAt = 0
/**
 * Server-asked-us-to-back-off state, for every client. When the wiki answers 429 (or any 5xx, or a
 * `maxlag`/`ratelimited` error), its Retry-After (seconds; 60 s when absent/unparseable) is honoured
 * by refusing to issue ANY request until the cooldown passes. During it `apiFetch` returns null, which
 * callers already treat as "offline": the key caches as a short-TTL miss and is retried later.
 */
let cooldownUntil = 0
/** The one turn every request waits for: one in flight at a time, app-wide. */
let turn: Promise<unknown> = Promise.resolve()

/** Tests only: a clean budget (no gap owed, no cooldown) on `clock`, or on real time when omitted. */
export function resetWikiBudget(clock?: WikiPace): void {
  pace = clock ?? REAL_PACE
  nextRequestAt = 0
  cooldownUntil = 0
  turn = Promise.resolve()
}

function quietFor(res: Response): void {
  const retryAfter = Number(res.headers.get('retry-after'))
  const waitMs = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : RETRY_AFTER_FALLBACK_MS
  cooldownUntil = Math.max(cooldownUntil, pace.now() + waitMs)
}

/** One request, on the shared turn: spaced from the one before, never during a cooldown. */
function apiFetch(feature: string, params: Record<string, string>): Promise<unknown> {
  const run = turn.then(async () => {
    if (pace.now() < cooldownUntil) return null // server asked for quiet — stay quiet
    const wait = nextRequestAt - pace.now()
    if (wait > 0) await pace.sleep(wait)
    if (pace.now() < cooldownUntil) return null // a cooldown began while this one waited
    nextRequestAt = pace.now() + WIKI_REQUEST_GAP_MS
    return send(feature, params)
  })
  turn = run.then(
    () => undefined,
    () => undefined
  )
  return run
}

async function send(feature: string, params: Record<string, string>): Promise<unknown> {
  const url = API + '?' + new URLSearchParams({ format: 'json', formatversion: '2', ...params }).toString()
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT_MS)
  const t0 = Date.now()
  const note = (status: number | null, bytes = 0): void =>
    recordAppWikiCall({ feature, kind: wikiKindOf(params), url, status, bytes, ms: Date.now() - t0 })
  try {
    const res = await fetch(url, { headers: { 'User-Agent': WIKI_UA }, signal: ctrl.signal }).catch((err: unknown) => {
      note(null)
      throw err
    })
    if (!res.ok) note(res.status)
    if (res.status === 429 || res.status >= 500) {
      quietFor(res)
      return null
    }
    if (!res.ok) return null
    const body = await res.text().catch((err: unknown) => {
      note(res.status)
      throw err
    })
    note(res.status, Buffer.byteLength(body))
    const json = JSON.parse(body) as { error?: { code?: unknown } } | null
    if (typeof json?.error?.code === 'string' && QUIET_CODES.has(json.error.code)) {
      quietFor(res) // a 429 in all but status: the whole app goes quiet
      return null
    }
    return json
  } catch {
    return null // offline / abort / parse error — caller distinguishes null via the throw path
  } finally {
    clearTimeout(t)
  }
}

// ---- one client ----------------------------------------------------------------------------------

/** One service's wiki client: its own job queue on the shared budget (see the header); `feature`
 *  names it in the wiki ledger. */
export function createWikiClient(feature = 'wiki'): WikiClient {
  let queue: Promise<unknown> = Promise.resolve()

  async function fetchPage(title: string): Promise<{ title: string; text: string } | null> {
    const j = (await apiFetch(feature, { action: 'parse', page: title, prop: 'wikitext', redirects: '1' })) as
      | { parse?: { title?: string; wikitext?: string }; error?: { code?: string } }
      | null
    if (j === null) return null // network error (offline)
    // missingtitle etc. is a real negative; any other API error is transient, never "no page".
    if (j.error) return NO_PAGE_CODES.has(j.error.code ?? '') ? { title, text: '' } : null
    return { title: j.parse?.title ?? title, text: j.parse?.wikitext ?? '' }
  }

  async function fetchWikitext(title: string): Promise<string | null> {
    const page = await fetchPage(title)
    return page === null ? null : page.text
  }

  async function searchTitles(query: string): Promise<{ title: string }[] | null> {
    const j = (await apiFetch(feature, {
      action: 'query',
      list: 'search',
      srsearch: query,
      srlimit: '8'
    })) as { query?: { search?: { title: string }[] }; error?: unknown } | null
    if (j === null || j.error !== undefined) return null // an API error is no zero-hit search
    return j.query?.search ?? []
  }

  function enqueue<T>(job: () => Promise<T>): Promise<T> {
    const run = queue.then(job)
    // Keep the queue serialized regardless of this call's outcome.
    queue = run.then(
      () => undefined,
      () => undefined
    )
    return run
  }

  function fetchDrops(npc: string): Promise<unknown> {
    return apiFetch(feature, { action: 'eqldrops', npc, limit: '500' })
  }

  return { fetchWikitext, fetchPage, searchTitles, enqueue, fetchDrops }
}

/** One request per key at a time: a second ask while the first is out shares its promise (the same
 *  rule wikiDrops.ts keeps for its names). Two Copy clicks on one row cost one read. */
export function onePerKey<T>(): (key: string, load: () => Promise<T>) => Promise<T> {
  const pending = new Map<string, Promise<T>>()
  return (key, load) => {
    const held = pending.get(key)
    if (held !== undefined) return held
    const run = load().finally(() => pending.delete(key))
    pending.set(key, run)
    return run
  }
}
