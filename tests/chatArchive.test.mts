// The Chat tab's source picker over the archived logs (src/shared/chatArchive.ts).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { ChatRow } from '../src/shared/chat'
import { CHAT_CACHE_V, archiveList, keptSource, readChatCache, renumber, sourceArchives, stampMs } from '../src/shared/chatArchive'

const seg = (id: string, firstStamp: string, lastStamp: string): { id: string; log: { firstStamp: string; lastStamp: string } } => ({ id, log: { firstStamp, lastStamp } })

test('the archives are numbered from the newest, with their first and last line as local times', () => {
  const list = archiveList([seg('a', '2026-08-12 19:02:18', '2026-10-06 18:09:54'), seg('c', '2026-11-20 20:25:03', '2026-12-06 01:26:15'), seg('b', '2026-10-06 18:10:34', '2026-10-25 17:20:18')])
  assert.deepEqual(
    list.map((a) => [a.id, a.label]),
    [
      ['c', 'Archive 1'],
      ['b', 'Archive 2'],
      ['a', 'Archive 3']
    ]
  )
  assert.equal(list[2].from, new Date(2026, 7, 12, 19, 2, 18).getTime())
  assert.equal(stampMs('not a stamp'), null)
})

test('a cache is read only for the same lines at the same format', () => {
  const rows: ChatRow[] = [{ i: 1, t: 5, c: 'guild', w: 'Kamas', m: 'heyo' }]
  assert.deepEqual(readChatCache({ v: CHAT_CACHE_V, sha256: 'abc', rows }, 'abc'), rows)
  assert.equal(readChatCache({ v: CHAT_CACHE_V, sha256: 'abc', rows }, 'other'), null)
  assert.equal(readChatCache({ v: CHAT_CACHE_V + 1, sha256: 'abc', rows }, 'abc'), null)
  assert.equal(readChatCache({ v: CHAT_CACHE_V, sha256: 'abc' }, 'abc'), null)
  assert.equal(readChatCache(null, 'abc'), null)
})

test('each archive’s ids are its own and never a live sequence number', () => {
  const rows: ChatRow[] = [
    { i: 1, t: 5, c: 'guild', w: 'Kamas', m: 'a' },
    { i: 2, t: 6, c: 'guild', w: 'Kamas', m: 'b' }
  ]
  const first = renumber(rows, 0).map((r) => r.i)
  const second = renumber(rows, 1).map((r) => r.i)
  assert.ok(first.every((i) => i < 0) && second.every((i) => i < 0))
  assert.equal(new Set([...first, ...second]).size, 4)
  assert.ok(first[0] < first[1])
})

test('a source names the archives to read: one, all of them, or none for the current log', () => {
  const list = archiveList([seg('a', '2026-08-12 19:02:18', '2026-10-06 18:09:54'), seg('b', '2026-10-06 18:10:34', '2026-10-25 17:20:18')])
  assert.deepEqual(sourceArchives('live', list), [])
  assert.deepEqual(sourceArchives('archive:a', list), ['a'])
  assert.deepEqual(sourceArchives('archive:gone', list), [])
  assert.deepEqual(sourceArchives('all', list), ['b', 'a'])
})

test('a restored pick this character cannot show falls back to the current log (review of 0.1.66)', () => {
  const list = { on: true, archives: archiveList([seg('a', '2026-08-12 19:02:18', '2026-10-06 18:09:54')]) }
  assert.equal(keptSource('archive:a', list), 'archive:a')
  assert.equal(keptSource('all', list), 'all')
  assert.equal(keptSource('live', list), 'live')
  // another character's archive, remembered by the view
  assert.equal(keptSource('archive:other', list), 'live')
  // the archive switch off, or no archive: no picker is drawn, so nothing but the current log can be left
  assert.equal(keptSource('archive:a', { on: false, archives: [] }), 'live')
  assert.equal(keptSource('all', { on: true, archives: [] }), 'live')
})
