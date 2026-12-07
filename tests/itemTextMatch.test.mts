// The Chat tab's item links: item names inside a message (shared/itemTextMatch.ts; owner, 2026-12-06, T1).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildItemTextIndex, findItemSpans } from '../src/shared/itemTextMatch'

const IDX = buildItemTextIndex(['Cloak', 'Cloak of Flames', 'Bronze', "Cat's Eye Agate", 'Ale', 'Fine Steel Long Sword', 'Fine Steel Long Sword', 'Arrow'])

const names = (text: string): string[] => findItemSpans(text, IDX).map((s) => s.name)

test('the longest name wins where two start at the same word', () => {
  assert.deepEqual(names('WTS Cloak of Flames 50p'), ['Cloak of Flames'])
  assert.deepEqual(names('just a cloak'), ['Cloak'])
})

test('word boundaries: a name inside a longer word is not a match', () => {
  assert.deepEqual(names('Bronzed armor and arrowheads'), [])
  assert.deepEqual(names('Bronze, Arrow!'), ['Bronze', 'Arrow'])
})

test('case is folded and the span is the text as typed', () => {
  const [s] = findItemSpans("anyone have a cat's eye agate?", IDX)
  assert.equal(s.name, "Cat's Eye Agate")
  assert.equal("anyone have a cat's eye agate?".slice(s.start, s.end), "cat's eye agate")
})

test('several names, in order, never overlapping; a duplicate name is indexed once', () => {
  assert.deepEqual(names('Fine Steel Long Sword and Ale for a Cloak'), ['Fine Steel Long Sword', 'Ale', 'Cloak'])
  assert.equal(IDX.get('fine')?.length, 1)
})

test("an apostrophe joins a word: Ale's is not Ale", () => {
  assert.deepEqual(names("the Ale's taste"), [])
})
