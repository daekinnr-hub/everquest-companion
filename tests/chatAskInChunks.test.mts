// The chat tab's text asks to main (features/chat/askInChunks.ts): item links (useChatItemSpans) and the NPC/zone
// highlight (useChatMentionSpans). Review of 0.1.66: main answers at most 200 texts a call, the chat panel draws up
// to 300 rows, and texts 201+ were cached as "no links" for good. A batch now goes in chunks of the cap, and a text
// main did not answer is not remembered.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { askInChunks, TEXT_ASK_CHUNK } from '../src/renderer/src/features/chat/askInChunks'

/** main's shape: answers the first `cap` texts and drops the rest (itemSpansInTexts, chatMentionSpans). */
const capped = (cap: number, calls: number[]) => async (chunk: string[]): Promise<string[]> => {
  calls.push(chunk.length)
  return chunk.slice(0, cap).map((t) => `answer:${t}`)
}

test('300 texts go to main as 200 + 100 and every one is answered', async () => {
  const texts = Array.from({ length: 300 }, (_, i) => `t${i}`)
  const calls: number[] = []
  const got = new Map<string, string>()
  const n = await askInChunks(texts, { cap: TEXT_ASK_CHUNK, ask: capped(200, calls), fallback: 'none', remember: (t, a) => got.set(t, a) })
  assert.deepEqual(calls, [200, 100])
  assert.equal(n, 300)
  assert.equal(got.get('t250'), 'answer:t250')
})

test('a text main did not answer is not remembered (asked again later), never cached as "none"', async () => {
  const texts = ['a', 'b', 'c']
  const got = new Map<string, string>()
  const n = await askInChunks(texts, { cap: 3, ask: capped(2, []), fallback: 'none', remember: (t, a) => got.set(t, a) })
  assert.equal(n, 2)
  assert.deepEqual([...got.keys()], ['a', 'b'])
  assert.equal(got.has('c'), false)
})

test('a failed call answers the fallback for its chunk (a broken bridge does not ask forever)', async () => {
  const got = new Map<string, string>()
  const n = await askInChunks(['a', 'b'], { cap: 200, ask: async () => { throw new Error('ipc') }, fallback: 'none', remember: (t, a) => got.set(t, a) })
  assert.equal(n, 2)
  assert.equal(got.get('a'), 'none')
})
