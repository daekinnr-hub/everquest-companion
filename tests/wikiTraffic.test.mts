// THE APP SENDS THE WIKI NOTHING ON ITS OWN (owner, 2026-10-26: "the app should not be hitting the
// WIKI ever except (delta refresh before build, user clicks COPY on an item and it does the
// lookup)").
//
// Driven, not argued: the real item and mob lookups and the real `eqimg://` handler, with
// `globalThis.fetch` replaced by a counter, so nothing here reaches a network either. The lookups
// import `electron` (knowledgeCache.ts, errorLog.ts), so a resolve hook hands them a stub whose
// `app.getPath` is a throwaway directory; the modules are imported after it is registered.
// The source pins at the bottom name the only files that may open a wiki client or call a Copy door.
//
// THE ONE EXCEPTION (owner, 2026-11-23, requirements/drop-db-submit.md and wiki-traffic.md): sending
// the player's own loot to the wiki's drop database (`action=eozobservations`). Off until the player
// turns it on in Settings; pinned below to its one client and its one drain, and driven against a
// stubbed fetch in tests/dropObsDrain.test.mts.
//
// THE ONE AUTOMATIC READ (owner, 2026-11-29: "sure we can consume that data", requirements/
// drop-db-submit.md and wiki-traffic.md): the drop database's numbers for the one mob a mob page
// shows (`action=eqldrops`), only while the player's own switch is on (off by default). Pinned below
// to its one client and its one service, and driven against a stubbed fetch in tests/wikiDrops.test.mts.

import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const userData = mkdtempSync(join(tmpdir(), 'eqc-wikitraffic-'))
const STUB = 'eqc-stub:electron'
registerHooks({
  resolve: (spec, ctx, next) => (spec === 'electron' ? { url: STUB, format: 'commonjs', shortCircuit: true } : next(spec, ctx)),
  load: (url, ctx, next) =>
    url === STUB
      ? {
          format: 'commonjs',
          shortCircuit: true,
          source: `module.exports = { app: { getPath: () => ${JSON.stringify(userData)}, isPackaged: false, getVersion: () => '0.0.0' }, ipcMain: { handle() {} } }`
        }
      : next(url, ctx)
})

/** Every URL the app asked `fetch` for. A zero-hit search answers anything that does ask, unless a
 *  test swaps `answer`. */
const asked: string[] = []
const ZERO_HITS = (): Response => Response.json({ query: { search: [] } })
let answer: (url: string) => Response = ZERO_HITS
const realFetch = globalThis.fetch
globalThis.fetch = ((input: string | URL | Request) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  asked.push(url)
  return Promise.resolve(answer(url))
}) as typeof fetch

// The shared one-per-second budget (wikiClient.ts) runs on a clock whose sleep moves time at once, so
// the counts below never wait a real second.
const { resetWikiBudget } = await import('../src/main/wikiClient')
let now = 1_000_000
resetWikiBudget({ now: () => now, sleep: (ms) => ((now += ms), Promise.resolve()) })

const { lookupItem, knownItem, lookupItemOnCopy } = await import('../src/main/itemLookup')
const { lookupMob, knownMob } = await import('../src/main/mobLookup')
const { copyLookup, copyPageRead } = await import('../src/main/gapCopyLookup')
const { installImageCacheProtocol } = await import('../src/main/imageCache')

after(async () => {
  globalThis.fetch = realFetch
  resetWikiBudget()
  // The knowledge cache saves 1.5 s after a write; let it land before the directory goes.
  await new Promise((r) => setTimeout(r, 1800))
  rmSync(userData, { recursive: true, force: true })
})

const NO_ITEM = 'Zzyzx Shard of Nowhere'
const NO_MOB = 'a zzyzx nowhere beast'

test('THE AUTOMATIC LOOKUPS MAKE ZERO REQUESTS for names no local data holds', async () => {
  asked.length = 0
  const item = await lookupItem(NO_ITEM)
  const mob = await lookupMob(NO_MOB)
  assert.deepEqual(asked, [], 'hover cards, the toast and the con card never reach the network')
  // Not asked is not "no page" and not "offline": the record says neither.
  assert.equal(item.notFound, undefined)
  assert.equal(item.offline, undefined)
  assert.equal(item.cached, false)
  assert.equal(mob.notFound, undefined)
  assert.equal(mob.offline, undefined)
  assert.equal(knownItem(NO_ITEM), null, "the engine's miss gets no answer")
  assert.equal(knownMob(NO_MOB), null)
  assert.deepEqual(asked, [])
})

test('A COPY CLICK IS THE ONE DOOR: it asks the wiki once, and every automatic lookup after reads its answer', async () => {
  asked.length = 0
  const name = 'Zzyzx Copied Trinket'
  assert.equal(await copyLookup('item', name), 'noPage', 'the zero-hit search is a real negative, and the row says so')
  assert.equal(asked.length, 1)
  assert.match(asked[0], /^https:\/\/eqlwiki\.com\/api\.php\?.*list=search/)
  const after = await lookupItem(name)
  assert.equal(after.notFound, true, 'the Copy answer is cached for the hover card')
  assert.equal(knownItem(name)?.notFound, true)
  assert.equal((await lookupItemOnCopy(name)).notFound, true)
  assert.equal(asked.length, 1, 'a cached answer is never asked again')
})

// Owner, 2026-11-10: Copy on a Mobs row "should do the fresh fetch of the page", so the copy fills only
// what the page lacks; 2026-11-11: "we do not want to hit the wiki so much, we really need to avoid this
// as much as possible": one read answers the row's clicks for half an hour, a zero-hit search is "no
// page", and the lookups' cache takes none of it. A row that knows its page's title asks for that page
// and never searches (a zone-titled row's plain name is another zone's page).
test('A MOB COPY READS ITS PAGE ONCE: one search on the first click when the wiki has no page, none on the next, and a titled row never searches', async () => {
  asked.length = 0
  const first = await copyPageRead('a zzyzx nowhere hound')
  assert.ok('found' in first && !first.found, 'the zero-hit search is no page')
  assert.equal(asked.length, 1)
  assert.match(asked[0], /^https:\/\/eqlwiki\.com\/api\.php\?.*list=search/)
  assert.deepEqual(await copyPageRead('a zzyzx nowhere hound'), first)
  assert.equal(asked.length, 1, 'the second click within the half hour asks nothing')
  assert.equal(knownMob('a zzyzx nowhere hound'), null, 'a page read caches nothing for the lookups')
  const titled = await copyPageRead('a zzyzx nowhere hound', 'A zzyzx nowhere hound (Nowhere)')
  assert.ok('found' in titled && !titled.found)
  assert.equal(asked.length, 2, 'the titled read is one page fetch')
  assert.match(asked[1], /action=parse/)
  assert.doesNotMatch(asked[1], /list=search/, 'the plain name is never searched for a titled row')
})

// 2026-12-09 audit: the cache was read before the queue, never inside it, so two Copy clicks on one row
// while the first was out asked the wiki twice.
test('TWO COPY CLICKS ON ONE NAME WHILE THE FIRST IS OUT ASK THE WIKI ONCE: item lookup, mob lookup, mob page read', async () => {
  asked.length = 0
  const [a, b] = await Promise.all([copyLookup('item', 'Zzyzx Twin Bauble'), copyLookup('item', 'Zzyzx Twin Bauble')])
  assert.equal(a, 'noPage')
  assert.equal(b, 'noPage')
  assert.equal(asked.length, 1, 'one item search for two clicks')
  asked.length = 0
  await Promise.all([copyLookup('mob', 'a zzyzx twin wolf'), copyLookup('mob', 'a zzyzx twin wolf')])
  assert.equal(asked.length, 1, 'one mob search for two clicks')
  asked.length = 0
  const [r1, r2] = await Promise.all([copyPageRead('a zzyzx twin bear'), copyPageRead('a zzyzx twin bear')])
  assert.deepEqual(r1, r2)
  assert.equal(asked.length, 1, 'one page read for two clicks')
})

// 2026-12-09 audit: an API error inside an HTTP 200 read as "no page", and the item lookup kept that
// negative for 7 days.
test('AN API ERROR IN A 200 IS NEVER CACHED AS "NO PAGE": the row stays unchecked, kept only as a short offline miss', async () => {
  asked.length = 0
  answer = () => Response.json({ error: { code: 'maxlag', info: 'Waiting for a database server' } }, { headers: { 'retry-after': '5' } })
  try {
    assert.equal(await copyLookup('item', 'Zzyzx Lagged Ring'), 'unchecked', 'maxlag is offline, not noPage')
    assert.equal(asked.length, 1)
    const kept = knownItem('Zzyzx Lagged Ring')
    assert.notEqual(kept?.notFound, true, 'no 7-day negative for the hover card')
    assert.equal(kept?.offline, true, 'only the 30-minute offline miss, retried after it')
    assert.equal(await copyLookup('item', 'Zzyzx Quiet Ring'), 'unchecked', "maxlag's Retry-After silences the next lookup")
    assert.equal(asked.length, 1, 'which asks nothing')
    now += 5_000 // past maxlag's Retry-After (the shared quiet period)
    answer = () => Response.json({ error: { code: 'readonly', info: 'The wiki is in read-only mode' } })
    assert.equal(await copyLookup('item', 'Zzyzx Readonly Ring'), 'unchecked', 'another API error is transient too')
    assert.equal(asked.length, 2)
    assert.notEqual(knownItem('Zzyzx Readonly Ring')?.notFound, true)
  } finally {
    answer = ZERO_HITS
  }
})

test('THE IMAGE HANDLER AS THE APP INSTALLS IT FETCHES NOTHING: a missing icon or portrait is a 404', async () => {
  asked.length = 0
  const bundledDir = join(userData, 'wiki-images')
  mkdirSync(bundledDir, { recursive: true })
  let handler: ((r: GlobalRequest) => GlobalResponse | Promise<GlobalResponse>) | null = null
  // The composition root's options (src/main/index.ts): no `fetchImpl`.
  installImageCacheProtocol(
    { registerSchemesAsPrivileged: () => undefined, handle: (_s, h) => (handler = h) },
    {
      userData,
      bundledDir,
      log: () => undefined,
      onError: () => undefined,
      warn: () => undefined
    }
  )
  const ask = handler as unknown as (r: GlobalRequest) => Promise<GlobalResponse>
  assert.equal((await ask(new Request('eqimg://item/987654'))).status, 404)
  const portrait = encodeURIComponent('https://wiki.project1999.com/images/Npc_nobody.png')
  assert.equal((await ask(new Request(`eqimg://url/${portrait}`))).status, 404)
  assert.deepEqual(asked, [], 'no wiki and no GitHub pack is asked: icons come from the bundle (owner 2026-10-26)')
})

// ---- the source pins ----------------------------------------------------------------------------

function sourceFiles(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry)
    if (statSync(p).isDirectory()) out.push(...sourceFiles(p))
    else if (/\.tsx?$/.test(entry)) out.push(p.replace(/\\/g, '/'))
  }
  return out
}
const SRC = sourceFiles('src')
/** A file's code, comment lines dropped: a header may name a door without opening it. */
const code = (f: string): string => readFileSync(f, 'utf8').replace(/^\s*(\/\/|\/?\*).*$/gm, '')
const filesMatching = (re: RegExp): string[] => SRC.filter((f) => re.test(code(f))).sort()

test('ONLY THE THREE COPY-CLICK SERVICES AND THE DROP-NUMBERS READ OPEN A WIKI CLIENT, and only the Copy IPC calls their doors', () => {
  assert.deepEqual(filesMatching(/\bcreateWikiClient\(/), [
    'src/main/gapQuestLive.ts',
    'src/main/ipc/wikiDrops.ts',
    'src/main/itemLookup.ts',
    'src/main/mobLookup.ts',
    'src/main/wikiClient.ts'
  ])
  assert.deepEqual(filesMatching(/\blookup(Item|Mob)OnCopy\b/), ['src/main/gapCopyLookup.ts', 'src/main/itemLookup.ts', 'src/main/mobLookup.ts'])
  assert.deepEqual(filesMatching(/eqlwiki\.com\/api\.php/), ['src/main/wikiClient.ts'])
  // Inside the services, the client is read by the Copy door alone (and by `resolvePage`, which only
  // the door calls).
  for (const [file, door] of [
    ['src/main/itemLookup.ts', 'export async function lookupItemOnCopy('],
    ['src/main/mobLookup.ts', 'export async function lookupMobOnCopy(']
  ] as const) {
    const src = readFileSync(file, 'utf8').replace(/\r\n/g, '\n').replace(/^\s*(\/\/|\*).*$/gm, '')
    const at = src.indexOf(door)
    assert.ok(at > 0, `${file} has its Copy door`)
    const resolver = /async function resolvePage\([\s\S]*?\n\}\n/.exec(src)?.[0] ?? ''
    assert.ok(resolver !== '', `${file} has its resolvePage`)
    const before = src.slice(0, at).replace(resolver, '')
    assert.doesNotMatch(before, /\bwiki\.(enqueue|fetch|search)|\bresolvePage\(/, `${file}: no wiki read outside the Copy door`)
    assert.equal(src.slice(at).match(/\bresolvePage\(/g)?.length, 1, `${file}: resolvePage is called by the door alone`)
  }
})

test('THE APP INSTALLS THE IMAGE HANDLER WITHOUT A FETCHER', () => {
  const index = readFileSync('src/main/index.ts', 'utf8')
  const call = index.slice(index.indexOf('installImageCacheProtocol(protocol'), index.indexOf('installSpeechCacheProtocol('))
  assert.ok(call.length > 0)
  assert.doesNotMatch(call, /fetchImpl/)
})

// Owner, 2026-11-23: "hook the app up to the wiki's drop database". The one write the app sends, and
// only with the player's switch on.
test('ONLY THE DROP-DATABASE CLIENT ASKS action=eozobservations, only its service opens one, and its drain does nothing while it is off or between Send presses', () => {
  assert.deepEqual(filesMatching(/eozobservations/), ['src/main/dropObs/client.ts'])
  assert.deepEqual(filesMatching(/\bcreateObsClient\(/), ['src/main/dropObs/client.ts', 'src/main/dropObs/service.ts'])
  assert.deepEqual(filesMatching(/\bdrainOnce\(/),['src/main/dropObs/drain.ts', 'src/main/dropObs/service.ts'])
  const service = code('src/main/dropObs/service.ts')
  assert.match(service, /if \(running \|\| !s\.enabled \|\| \(s\.manual && !pushing\) \|\| s\.stopped !== null/, 'the tick returns at once while it is off, and in manual mode unless a Send press is running')
  assert.match(code('src/main/dropObs/state.ts'), /manual: false/, 'manual is never on by default')
  assert.match(code('src/main/dropObs/drain.ts'), /if \(!s\.enabled\) return 'off'/)
  assert.match(code('src/main/dropObs/state.ts'), /enabled: false,/, 'off by default')
})

// Owner, 2026-11-29 ("8 with the review"; plans/2026-11-29-gaps-publish.md): Publish to wiki on the
// Gaps tab. The one door to `action=edit`, opened only by its service; driven against a stubbed fetch
// in tests/wikiPublish.test.mts.
test('ONLY THE PUBLISH CLIENT SENDS action=edit, only its service opens one, and only the Publish dialog asks it to', () => {
  assert.deepEqual(filesMatching(/action: 'edit'/), ['src/main/wikiEdit/client.ts'])
  assert.deepEqual(filesMatching(/\bcreateEditClient\(/), ['src/main/wikiEdit/client.ts', 'src/main/wikiEdit/service.ts'])
  assert.deepEqual(filesMatching(/\bwikiPublishSend\(/), ['src/main/ipc/wikiPublish.ts', 'src/renderer/src/features/gaps/PublishDialog.tsx'], 'the Publish click in the dialog is the one caller')
})

// Owner, 2026-11-29: "sure we can consume that data, just as long as we don't lose value". The one
// automatic read, and only with the player's switch on.
test('ONLY THE DROP-NUMBERS SERVICE ASKS action=eqldrops, it is off by default, and it asks nothing while off', () => {
  assert.deepEqual(filesMatching(/action: 'eqldrops'/), ['src/main/wikiClient.ts'])
  // The IPC module hands the client's read to the service, which calls it as its injected dependency.
  assert.deepEqual(filesMatching(/\.fetchDrops\(/), ['src/main/ipc/wikiDrops.ts', 'src/main/wikiDrops.ts'])
  assert.deepEqual(filesMatching(/\bcreateWikiDrops\(/), ['src/main/ipc/wikiDrops.ts', 'src/main/wikiDrops.ts'])
  // One request per second (agent/WIKI.md), for every read client together (wikiClient.ts's shared turn).
  assert.match(code('src/main/wikiClient.ts'), /WIKI_REQUEST_GAP_MS = 1000\b/, 'one request per second (agent/WIKI.md)')
  assert.doesNotMatch(code('src/main/wikiClient.ts'), /function createWikiClient\([^)]*spacing/, 'no client brings its own, faster spacing')
  assert.match(code('src/main/wikiDrops.ts'), /if \(!deps\.isOn\(\)\) return \{ state: 'off' \}/, 'the read returns before anything else while the switch is off')
  assert.match(code('src/main/storeWikiDrops.ts'), /settingsStore\.get\('wikiDropsOn'\) === true/, 'off unless the player turned it on')
})
