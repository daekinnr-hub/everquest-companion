// lib/kept.ts `sameEntries`: an answer worked out again but saying the same keeps its identity.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { kept, sameEntries, type Kept } from '../src/renderer/src/lib/kept'

test('an equal map keeps the last one; a moved, added, dropped or renamed entry does not', () => {
  const slot: Kept<Record<string, number>> = { last: null }
  const ask = (next: Record<string, number>): Record<string, number> => kept(slot, [next], () => sameEntries(slot, next))
  const first = ask({ bashers: 900, kerra: -800 })
  assert.equal(ask({ kerra: -800, bashers: 900 }), first)
  for (const other of [{ bashers: 901, kerra: -800 }, { bashers: 901, kerra: -800, ogre: 0 }, { bashers: 901 }, { kerra: 901 }, {}]) assert.equal(ask(other), other)
})
