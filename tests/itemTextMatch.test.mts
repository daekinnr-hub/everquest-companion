// The Chat tab's item links: item names inside a message (shared/itemTextMatch.ts; owner, 2026-12-06, T1).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildItemTextIndex, findItemSpans, isEverydayShortName } from '../src/shared/itemTextMatch'

const IDX = buildItemTextIndex(['Cloak', 'Cloak of Flames', 'Bronze', "Cat's Eye Agate", 'Ale', 'Keg of Vox Tail Ale', 'Fine Steel Long Sword', 'Fine Steel Long Sword', 'Arrow', 'Key', 'Seax', 'Dhea'])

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
  assert.deepEqual(names('Fine Steel Long Sword and a Keg of Vox Tail Ale for a Cloak'), ['Fine Steel Long Sword', 'Keg of Vox Tail Ale', 'Cloak'])
  assert.equal(IDX.get('fine')?.length, 1)
})

test("an apostrophe joins a word: Arrow's is not Arrow", () => {
  assert.deepEqual(names("the Arrow's tip"), [])
})

test('AA1: a short everyday word is not linked; a short game word and a longer name are', () => {
  // owner, 2026-12-06: "If they are not unique words then yeah remove short 4 letter word links"
  assert.deepEqual(names('grab an ale and the key, then a Seax and some Dhea'), ['Seax', 'Dhea'])
  assert.equal(isEverydayShortName('Ale'), true)
  assert.equal(isEverydayShortName('Coin'), true)
  assert.equal(isEverydayShortName('Seax'), false, "the game's own word")
  assert.equal(isEverydayShortName('Cloak'), false, 'five letters: always links')
  assert.equal(isEverydayShortName('Keg of Vox Tail Ale'), false, 'multi-word: never affected')
})
