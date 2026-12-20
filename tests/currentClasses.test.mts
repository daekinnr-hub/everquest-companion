// The current loadout's classes as ONE array until they change (profiles/ClassComboData.ts
// `useCurrentClasses`, 2026-12-12), through the real module store: a cast that only adds evidence keeps
// the array, so the Pet Den, the Best in slot sheet and the Spellbook keep their answers; a swap, a
// correction or another character changes it at once.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountHook } from './hookHost.mjs'
import { useCurrentClasses } from '../src/renderer/src/features/profiles/ClassComboData'
import type { CharacterRef, ModuleChanged } from '../src/shared/types'

/** Past the store's one-frame floor, so a marked module has been fetched again. */
const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 40))

type Served = { seq: number; state: unknown } | null
let served: Served = null
const cursors: ((c: ModuleChanged) => void)[] = []
const characters: ((c: CharacterRef | null) => void)[] = []
;(globalThis as unknown as { window: unknown }).window = {
  eq: {
    getModuleSnapshot: () => Promise.resolve(served),
    onModuleChanged: (cb: (c: ModuleChanged) => void) => {
      cursors.push(cb)
      return (): void => undefined
    },
    onCharacter: (cb: (c: CharacterRef | null) => void) => {
      characters.push(cb)
      return (): void => undefined
    }
  }
}

let seq = 0
/** The combo module as the engine serves it: a fresh object each time, one candidate list per slot. */
function combo(slots: string[][], evidence: number): Served {
  seq += 1
  const interval = { id: 'i1', startTs: 1, endTs: null, evidenceCount: evidence, slots: slots.map((candidates) => ({ candidates, confidence: 1 })) }
  return { seq, state: { intervals: [interval], current: interval, ready: true } }
}
async function push(next: Served): Promise<void> {
  served = next
  for (const cb of cursors) cb({ moduleId: 'combo', seq })
  await settle()
}

test('casts keep the same array; a swap, a correction and a character switch change it at once', async () => {
  const one = mountHook(() => useCurrentClasses())
  const two = mountHook(() => useCurrentClasses())
  const read = (): string[] => {
    one.render()
    two.render()
    assert.equal(one.value, two.value, 'every reader holds the same list')
    return one.value
  }
  await settle()
  assert.deepEqual(read(), [], 'nothing served yet')

  await push(combo([['WAR'], ['MNK'], ['SHM']], 10))
  const trio = read()
  assert.deepEqual(trio, ['WAR', 'MNK', 'SHM'])
  for (let cast = 11; cast < 16; cast++) {
    await push(combo([['WAR'], ['MNK'], ['SHM']], cast))
    assert.equal(read(), trio, 'a cast moves the module, not the classes')
  }

  await push(combo([['WAR'], ['BST'], ['SHM']], 16))
  assert.deepEqual(read(), ['WAR', 'BST', 'SHM'], 'a loadout swap')
  await push(combo([['WAR'], ['BST', 'RNG'], ['SHM']], 17))
  assert.deepEqual(read(), ['WAR', 'SHM'], 'a slot the log no longer settles leaves the list')
  await push(combo([['PAL'], ['MNK'], ['ENC']], 17))
  assert.deepEqual(read(), ['PAL', 'MNK', 'ENC'], 'a correction')
  await push(combo([['MNK'], ['PAL'], ['ENC']], 18))
  assert.deepEqual(read(), ['MNK', 'PAL', 'ENC'], 'the same classes in other slots')

  // Another character: the store drops the old world first, then serves the new one.
  served = combo([['NEC'], ['MAG'], ['WIZ']], 1)
  for (const cb of characters) cb(null)
  assert.deepEqual(read(), [], 'the old character\'s classes are gone in the same moment')
  await settle()
  assert.deepEqual(read(), ['NEC', 'MAG', 'WIZ'])
  one.unmount()
  two.unmount()
})
