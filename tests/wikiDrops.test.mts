// The wiki drop database's numbers on a mob page (owner, 2026-11-29: "sure we can consume that data,
// just as long as we don't lose value"; requirements/drop-db-submit.md). Nothing here reaches a
// network: the service gets a counting stub, and the client test replaces `globalThis.fetch`.
//
// The fixture's shape is the wiki's own EQLClientData source (ApiDrops.php and
// DropObservationSummary::project, read 2026-11-29), not a live answer: schema 2, `rows` of
// entryId / zone / npc / item / *Title / instance / reports / quantity / contributors / totalReports
// / reportShare.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { formatShare, parseWikiDrops, wikiDropShares, wikiNpcTitle, wikiShareText, wikiShareTooltip, type WikiDropsReply } from '../src/shared/wikiDrops'
import { createWikiDrops, wikiDropsNames, WIKI_DROPS_RETRY_MS, WIKI_DROPS_TTL_MS } from '../src/main/wikiDrops'
import { createWikiClient, resetWikiBudget, WIKI_REQUEST_GAP_MS } from '../src/main/wikiClient'
import { resetWikiUsage, wikiUsageSummary } from '../src/main/wikiUsage'

const row = (zone: string, item: string, reports: number, totalReports: number): Record<string, unknown> => ({
  entryId: `drop_${'a'.repeat(64)}`,
  zone,
  zoneTitle: zone,
  npc: 'A gnoll pup',
  npcTitle: null,
  item,
  itemTitle: null,
  instance: 'unknown',
  reports,
  quantity: reports,
  contributors: 3,
  totalReports,
  reportShare: (100 * reports) / totalReports
})

const ANSWER = {
  eqldrops: {
    schemaVersion: 2,
    metric: 'loot-report-share',
    denominator: 'Every eligible explicit-corpse loot report for the same zone, NPC and instance ...',
    coverage: 'Unknown; reports are not distinct kills and reportShare is not a drop chance.',
    minimumReports: 1,
    cacheSeconds: 300,
    available: true,
    snapshot: 'b'.repeat(64),
    historyMode: 'cumulative',
    cumulativeStatus: 'ready',
    detailsAvailable: true,
    windowLimit: null,
    windowed: false,
    rows: [
      row('Blackburrow', 'Gnoll Fang', 30, 250),
      row('Blackburrow', 'Rusty Short Sword', 10, 250),
      row('Blackburrow', 'Rusty Short Sword +1', 2, 250),
      row('Qeynos Hills', 'Gnoll Fang', 45, 90),
      row('Qeynos Hills', 'Bone Chips', 1, 90)
    ],
    totalRows: 5,
    offset: 0,
    limit: 500,
    hasMore: false
  }
}

test('THE WIKI STORES A NAME WITH ITS FIRST LETTER UP: the exact filter is asked that way', () => {
  assert.equal(wikiNpcTitle('a gnoll pup'), 'A gnoll pup')
  assert.equal(wikiNpcTitle('  an_orc   centurion '), 'An orc centurion')
  assert.equal(wikiNpcTitle(''), '')
  assert.deepEqual(wikiDropsNames(['a gnoll pup', 'A gnoll pup', 'A gnoll pup (Blackburrow)', 'third']), ['A gnoll pup', 'A gnoll pup (Blackburrow)'])
  assert.deepEqual(wikiDropsNames([42, null, 'x'.repeat(300), '']), [], 'anything not a usable name is dropped')
})

test('A SCHEMA-2 SUMMARY PARSES TO ROWS; an error, an unavailable database or another schema is null', () => {
  const rows = parseWikiDrops(ANSWER)
  assert.equal(rows?.length, 5)
  assert.deepEqual(rows?.[0], { zone: 'Blackburrow', npc: 'A gnoll pup', item: 'Gnoll Fang', instance: 'unknown', reports: 30, totalReports: 250, contributors: 3 })
  assert.equal(parseWikiDrops({ error: { code: 'eqldrops-unavailable' } }), null)
  assert.equal(parseWikiDrops({ eqldrops: { ...ANSWER.eqldrops, available: false, rows: [] } }), null)
  assert.equal(parseWikiDrops({ eqldrops: { ...ANSWER.eqldrops, schemaVersion: 3 } }), null)
  assert.equal(parseWikiDrops(null), null)
  const bad = parseWikiDrops({ eqldrops: { ...ANSWER.eqldrops, rows: [row('Z', 'I', 5, 2), { zone: 'Z' }, row('Z', 'I', 0, 2)] } })
  assert.deepEqual(bad, [], 'counts that cannot be a share, and half rows, are skipped')
})

function service(opts: { on?: boolean; answer?: () => unknown; file?: string | null; clock?: { t: number } } = {}) {
  const asked: string[] = []
  const clock = opts.clock ?? { t: 1_000_000 }
  const drops = createWikiDrops({
    file: opts.file ?? null,
    isOn: () => opts.on ?? true,
    fetchDrops: (npc) => {
      asked.push(npc)
      return Promise.resolve(opts.answer ? opts.answer() : ANSWER)
    },
    now: () => clock.t
  })
  return { drops, asked, clock }
}

test('OFF ASKS NOTHING: the switch is read on every call', async () => {
  let on = false
  const asked: string[] = []
  const drops = createWikiDrops({ file: null, isOn: () => on, fetchDrops: (n) => (asked.push(n), Promise.resolve(ANSWER)) })
  assert.deepEqual(await drops.read(['a gnoll pup']), { state: 'off' })
  assert.deepEqual(asked, [])
  on = true
  assert.equal((await drops.read(['a gnoll pup'])).state, 'ok')
  assert.deepEqual(asked, ['A gnoll pup'])
})

/** The folded answer's item count and total, or null when it is not `ok`. */
const told = (r: WikiDropsReply): { items: number; total: number } | null =>
  r.state === 'ok' ? { items: r.shares.items.length, total: r.shares.total } : null

test('ONE NPC, ONE REQUEST, KEPT A DAY: a second page asks nothing, a day later asks once more, and two pages at once share one request', async () => {
  const { drops, asked, clock } = service()
  const [a, b] = await Promise.all([drops.read(['a gnoll pup']), drops.read(['a gnoll pup'])])
  assert.equal(asked.length, 1, 'two pages asking at once share the request')
  assert.deepEqual(told(a), { items: 3, total: 340 }, 'no zone given: every zone, variants folded')
  assert.deepEqual(a, b)
  clock.t += WIKI_DROPS_TTL_MS - 1
  await drops.read(['a gnoll pup'])
  assert.equal(asked.length, 1, 'inside the day: the cache answers')
  clock.t += 2
  await drops.read(['a gnoll pup'])
  assert.equal(asked.length, 2, 'after the day: asked again')
})

test('THE NAME AND THE PAGE TITLE ARE ASKED ONCE EACH, and an entry both return is kept once', async () => {
  const { drops, asked } = service()
  const r = await drops.read(['a gnoll pup', 'A gnoll pup (Blackburrow)'], 'Blackburrow')
  assert.deepEqual(asked, ['A gnoll pup', 'A gnoll pup (Blackburrow)'])
  assert.deepEqual(told(r), { items: 2, total: 250 }, 'the same rows under both names are not doubled; the page zone picks Blackburrow')
  assert.deepEqual(told(await drops.read(['a gnoll pup'], 'x'.repeat(300))), { items: 3, total: 340 }, 'an oversize zone is ignored')
})

test('A FAILED READ IS NOT CACHED, IS NOT RETRIED FOR TEN MINUTES, and a stale answer is shown meanwhile', async () => {
  let fail = true
  const { drops, asked, clock } = service({ answer: () => (fail ? null : ANSWER) })
  assert.deepEqual(await drops.read(['a gnoll pup']), { state: 'unavailable' })
  assert.deepEqual(await drops.read(['a gnoll pup']), { state: 'unavailable' })
  assert.equal(asked.length, 1, 'no second request inside the retry window')
  clock.t += WIKI_DROPS_RETRY_MS
  fail = false
  assert.equal((await drops.read(['a gnoll pup'])).state, 'ok')
  assert.equal(asked.length, 2)
  clock.t += WIKI_DROPS_TTL_MS
  fail = true
  const stale = await drops.read(['a gnoll pup'])
  assert.equal(stale.state, 'ok', 'the day-old answer stands in when the wiki cannot be reached')
  assert.equal(asked.length, 3)
})

test('THE CACHE IS ON DISK: a new launch reads it and asks nothing', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'eqc-wikidrops-'))
  try {
    const file = join(dir, 'wiki-drops-cache.json')
    const clock = { t: 5_000_000 }
    const first = service({ file, clock })
    await first.drops.read(['a gnoll pup'])
    assert.equal(first.asked.length, 1)
    const saved = JSON.parse(readFileSync(file, 'utf8')) as { v: number; entries: Record<string, { at: number; rows: unknown[] }> }
    assert.equal(saved.v, 1)
    assert.equal(saved.entries['A gnoll pup'].rows.length, 5)
    const second = service({ file, clock })
    assert.equal((await second.drops.read(['a gnoll pup'])).state, 'ok')
    assert.deepEqual(second.asked, [], 'answered from the file')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("THE CLIENT ASKS action=eqldrops FOR ONE NPC, names the fork, is counted as wiki drops, and waits the app's shared one-second gap", async () => {
  const seen: { url: string; ua: string | null }[] = []
  const real = globalThis.fetch
  globalThis.fetch = ((input: string | URL | Request, init?: RequestInit) => {
    seen.push({ url: String(input), ua: new Headers(init?.headers).get('user-agent') })
    return Promise.resolve(Response.json(ANSWER))
  }) as typeof fetch
  resetWikiUsage()
  // The shared budget on a clock whose sleep moves time at once: the wait is counted, not sat through.
  let now = 1_000_000
  const slept: number[] = []
  resetWikiBudget({ now: () => now, sleep: (ms) => (slept.push(ms), (now += ms), Promise.resolve()) })
  try {
    const wiki = createWikiClient('wiki drops')
    const [a] = await Promise.all([wiki.enqueue(() => wiki.fetchDrops('A gnoll pup')), wiki.enqueue(() => wiki.fetchDrops('A bat'))])
    assert.deepEqual(parseWikiDrops(a)?.length, 5)
    assert.equal(seen.length, 2)
    const u = new URL(seen[0].url)
    assert.equal(u.origin + u.pathname, 'https://eqlwiki.com/api.php')
    assert.equal(u.searchParams.get('action'), 'eqldrops')
    assert.equal(u.searchParams.get('npc'), 'A gnoll pup')
    assert.equal(u.searchParams.get('limit'), '500')
    assert.equal(u.searchParams.get('format'), 'json')
    assert.equal(u.searchParams.get('formatversion'), '2')
    assert.match(seen[0].ua ?? '', /kaltinril\/everquest-companion/)
    assert.deepEqual(slept, [WIKI_REQUEST_GAP_MS], 'the second request waited the full gap (agent/WIKI.md: 1 request per second)')
    assert.match(wikiUsageSummary() ?? '', /wiki drops 2/)
  } finally {
    globalThis.fetch = real
    resetWikiUsage()
    resetWikiBudget()
  }
})

test("THE PAGE'S ZONE PICKS THE ROWS; variants fold; the share is over all loot reported off the mob there", () => {
  const rows = parseWikiDrops(ANSWER) ?? []
  const bb = wikiDropShares(rows, 'Blackburrow')
  assert.equal(bb.total, 250)
  assert.deepEqual(bb.zones, ['Blackburrow'])
  assert.equal(bb.otherZones, 1)
  assert.deepEqual(bb.items, [
    { item: 'Gnoll Fang', key: 'gnoll fang', reports: 30, total: 250 },
    { item: 'Rusty Short Sword', key: 'rusty short sword', reports: 12, total: 250 }
  ], 'the +1 folds onto its base, as the page rows do; another zone is not counted; most reported first')
  const all = wikiDropShares(rows, 'Various')
  assert.equal(all.total, 340, 'no zone named: every zone, each denominator once')
  assert.equal(all.items[0].reports, 75)
  assert.equal(all.otherZones, 0)
  assert.equal(wikiDropShares(rows, 'Lower Guk').total, 340, 'a zone with no reports falls back to all of them')
  assert.equal(wikiDropShares([], 'Blackburrow').total, 0)
})

test('THE WORDS SAY SHARE OF REPORTED DROPS, NEVER PER KILL', () => {
  assert.equal(wikiShareText({ reports: 41, total: 340 }), 'Wiki: 12% of 340 reported drops')
  assert.equal(wikiShareText({ reports: 3, total: 1200 }), 'Wiki: 0.3% of 1,200 reported drops')
  assert.equal(formatShare(1, 2000), '<0.1%')
  assert.equal(formatShare(1, 40), '2.5%')
  assert.equal(formatShare(0, 0), '0%')
  const tip = wikiShareTooltip({ reports: 41, total: 340 }, ['Blackburrow'])
  assert.match(tip, /41 of 340 loot reports off this mob in Blackburrow/)
  assert.match(tip, /not a chance per kill/)
  assert.doesNotMatch(wikiShareText({ reports: 41, total: 340 }), /per kill/)
})
