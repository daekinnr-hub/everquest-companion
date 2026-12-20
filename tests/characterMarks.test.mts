// THE SHARED PER-CHARACTER MARKS (renderer/src/lib/characterMarks.ts) without a migration, as the
// Best in slot sheet's excluded items use them (Malkil, 2026-12-12). The factions' half, with its
// migration, is factionDontCareStore.test.mts.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createMarksStore, marksBlockedText } from '../src/renderer/src/lib/characterMarks'
import type { CharacterRef } from '../src/shared/types'

const PRIM: CharacterRef = { name: 'Primitive', server: 'Freeport', logPath: 'a' }
const ALT: CharacterRef = { name: 'Alterna', server: 'Oasis', logPath: 'b' }
const KEY = 'test.marks'
const settled = (): Promise<void> => new Promise((r) => setImmediate(r))

function world(first: CharacterRef | null) {
  const disk = new Map<string, string>()
  let push: (c: CharacterRef | null) => void = () => undefined
  const make = () =>
    createMarksStore({
      key: KEY,
      storage: () => ({ getItem: (k) => disk.get(k) ?? null, setItem: (k, v) => void disk.set(k, v) }),
      bridge: () => ({ getCharacter: () => Promise.resolve(first), onCharacter: (cb) => ((push = cb), () => undefined) })
    })
  return { disk, make, push: (c: CharacterRef | null) => push(c) }
}

test('marks are kept per character, survive a restart, and a second toggle takes one off', async () => {
  const w = world(PRIM)
  const store = w.make()
  store.subscribe(() => undefined)
  assert.equal(store.snapshot().status, 'loading')
  store.toggle('war bow')
  assert.equal(w.disk.size, 0, 'nothing is written before the character is known')
  await settled()
  store.toggle('War Bow')
  store.toggle('oak shield')
  assert.deepEqual(JSON.parse(w.disk.get(KEY) ?? ''), { primitive_freeport: ['war bow', 'oak shield'] })
  w.push(ALT)
  assert.equal(store.snapshot().keys.size, 0, 'the other character has its own list')
  store.toggle('cloth cap')
  w.push(PRIM)
  assert.deepEqual([...store.snapshot().keys], ['war bow', 'oak shield'])
  store.toggle('war bow')

  const again = w.make()
  again.subscribe(() => undefined)
  await settled()
  assert.deepEqual([...again.snapshot().keys], ['oak shield'])
  assert.deepEqual(JSON.parse(w.disk.get(KEY) ?? ''), { primitive_freeport: ['oak shield'], alterna_oasis: ['cloth cap'] })
})

test('with nothing marked the keys stay one set, so nothing worked out from them is redone once the character is known', async () => {
  const w = world(PRIM)
  const store = w.make()
  store.subscribe(() => undefined)
  const before = store.snapshot().keys
  await settled()
  assert.equal(store.snapshot().status, 'ready')
  assert.equal(store.snapshot().keys, before)
  store.toggle('war bow')
  assert.deepEqual([...store.snapshot().keys], ['war bow'])
  store.toggle('war bow')
  assert.equal(store.snapshot().keys, before)
})

test('no character: empty, read-only, and the hover says what is kept and why it waits', async () => {
  const w = world(null)
  const store = w.make()
  store.subscribe(() => undefined)
  await settled()
  store.toggle('war bow')
  assert.deepEqual({ status: store.snapshot().status, size: store.snapshot().keys.size, writes: w.disk.size }, { status: 'none', size: 0, writes: 0 })
  assert.match(marksBlockedText('none', 'Excluded items') ?? '', /^No character yet\. Excluded items are kept per character/)
  assert.equal(marksBlockedText('ready', 'Excluded items'), null)
})

test('an edit changes several marks in one write and one notice, lowercased and each once (the Best in slot locks, 2026-12-14)', async () => {
  const w = world(PRIM)
  const store = w.make()
  let notices = 0
  store.subscribe(() => notices++)
  await settled()
  store.toggle('finger:war ring')
  const [writes, before] = [w.disk.size, notices]
  store.edit((keys) => [...keys.filter((k) => !k.startsWith('finger:')), 'FINGER:Oak Ring', 'neck:amulet', 'neck:amulet'])
  assert.equal(notices, before + 1, 'one notice for the whole change')
  assert.equal(w.disk.size, writes)
  assert.deepEqual(JSON.parse(w.disk.get(KEY) ?? ''), { primitive_freeport: ['finger:oak ring', 'neck:amulet'] })
  assert.deepEqual([...store.snapshot().keys], ['finger:oak ring', 'neck:amulet'])
})
