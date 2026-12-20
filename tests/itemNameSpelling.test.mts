// "Spell:X" IS "Spell: X" (owner, 2026-12-16, Arch Inspector Nibi`zi's mob page): the wiki's drop table wrote
// "Spell:Dead Men Floating", the log "Spell: Dead Men Floating", and the page listed the scroll twice. Every item
// join key folds the colon's spacing (shared/itemNameSpelling.ts); the display names stay as written.
//
// Pure units — no UI, no Electron.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { foldItemSpelling } from '../src/shared/itemNameSpelling'
import { splitMobDrops, tierFoldKey } from '../src/shared/mobDrops'
import { itemTierKey } from '../src/shared/itemStats'
import { sourceItemKey } from '../src/shared/itemSources'
import { itemCountKey } from '../src/renderer/src/lib/itemName'
import { foldSeenVariants } from '../src/renderer/src/features/mobs/seenVariants'
import type { MobKnowledge } from '../src/shared/mobTypes'

test('a colon is followed by one space; every other name is unchanged', () => {
  assert.equal(foldItemSpelling('Spell:Dead Men Floating'), 'Spell: Dead Men Floating')
  assert.equal(foldItemSpelling('Spell:  Dead Men Floating'), 'Spell: Dead Men Floating')
  assert.equal(foldItemSpelling('Spell: Dead Men Floating'), 'Spell: Dead Men Floating')
  assert.equal(foldItemSpelling('Song:Selo`s Accelerando'), 'Song: Selo`s Accelerando')
  assert.equal(foldItemSpelling('Tome of Order and Discord: Volume II'), 'Tome of Order and Discord: Volume II')
  assert.equal(foldItemSpelling('Shard of Night +2'), 'Shard of Night +2')
  assert.equal(foldItemSpelling('Odd:'), 'Odd:')
})

test('every item join key reads both spellings as one item', () => {
  const keys = [itemCountKey, itemTierKey, sourceItemKey, tierFoldKey]
  for (const key of keys) {
    assert.equal(key('Spell:Dead Men Floating'), key('Spell: Dead Men Floating'), key.name)
    assert.equal(key('Spell:Dead Men Floating'), 'spell: dead men floating', key.name)
  }
  // the four keys are one family: the +N tier still folds as before
  assert.equal(itemCountKey('Spell:Wandering Mind +1'), itemTierKey('Spell: Wandering Mind'))
})

test("the mob card's drops fold: the looted scroll rides on the wiki's row, not under also looted", () => {
  const k: MobKnowledge = {
    name: 'Arch Inspector Nibi`zi',
    cached: true,
    dropsWiki: [{ item: 'Spell:Dead Men Floating' }, { item: 'Chardok Insignia' }],
    dropsSeen: [{ item: 'Spell: Dead Men Floating', count: 1, lastTs: 1 }]
  }
  const split = splitMobDrops(k)
  assert.equal(split.wiki[0].item, 'Spell:Dead Men Floating')
  assert.equal(split.wiki[0].seenCount, 1)
  assert.deepEqual(split.extraSeen, [])
})

test("the mob page's drops fold keys the looted scroll on the wiki row's key", () => {
  const [group] = foldSeenVariants([{ item: 'Spell: Dead Men Floating', count: 1, lastTs: 1 }])
  assert.equal(group.key, itemCountKey('Spell:Dead Men Floating'))
})
