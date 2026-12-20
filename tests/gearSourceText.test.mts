// THE GEAR TAB'S SOURCE HOVER (owner, 2026-12-12: "on however should show what drops or which tradeskill or which
// quest"): shared/planner/sourceText.ts, the words; GearCompareCard mounts them on the row's one popper.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { SOURCES_SHOWN, sourceGroups, sourceMob, sourceText } from '../src/shared/planner/sourceText'

const DROPS = [
  { mob: 'the froglok king', levelText: '47', zones: ['Lower Guk'] },
  { mob: 'a frog', zones: ['Lower Guk', 'Upper Guk'] },
  { mob: 'a wanderer', zones: [] }
]

test('a drop names each mob with its own zones and level, and leaves out what nobody stated', () => {
  assert.deepEqual(sourceGroups({ source: 'DROP', playerCrafted: false }, DROPS, undefined), [
    { kind: 'dropped', title: 'Dropped by', lines: ['Lower Guk · the froglok king (lvl 47)', 'Lower Guk, Upper Guk · a frog', 'a wanderer'], mobs: ['the froglok king', 'a frog', 'a wanderer'] }
  ])
})

test("each dropped line keeps its mob, for the line's Open world / Dungeon Crawl / Raid chips (owner 2026-12-15)", () => {
  const twice = [...DROPS, { mob: 'a frog', zones: ['Lower Guk', 'Upper Guk'] }]
  assert.deepEqual(sourceGroups({ source: 'DROP', playerCrafted: false }, twice, undefined)[0]?.mobs, ['the froglok king', 'a frog', 'a wanderer'])
  assert.equal(sourceMob({ dropZones: ['', "Karnor's Castle"], dropMobs: ['', 'caller of Sathir'] }), 'caller of Sathir')
  assert.equal(sourceMob({ dropZones: [], dropMobs: [] }), undefined)
  assert.equal(sourceMob({ dropZones: ['Lower Guk'], dropMobs: [''] }), undefined)
})

test('a crafted item names its tradeskill, and reads "Player crafted" until one is known', () => {
  const row = { source: 'CRAFTED' as const, playerCrafted: true }
  assert.deepEqual(sourceGroups(row, [], { madeBy: ['Blacksmithing'] }), [{ kind: 'crafted', title: 'Crafted', lines: ['Blacksmithing'] }])
  assert.deepEqual(sourceGroups(row, [], undefined), [{ kind: 'crafted', title: 'Crafted', lines: ['Player crafted'] }])
})

test('an item with several sources lists every kind, an epic quest first', () => {
  const marks = { madeBy: ['Tailoring' as const], soldBy: [{ vendor: 'Iglan Thranon', zone: 'Butcherblock Mountains' }, { vendor: 'A Merchant' }] }
  const kinds = (source: 'DROP' | 'EPIC'): string[] => sourceGroups({ source, playerCrafted: true, rewardedBy: ['Necromancer Epic Quest'] }, DROPS, marks).map((g) => g.title)
  assert.deepEqual(kinds('DROP'), ['Dropped by', 'Quest reward from', 'Crafted', 'Sold by'])
  assert.deepEqual(kinds('EPIC'), ['Quest reward from', 'Dropped by', 'Crafted', 'Sold by'])
  assert.deepEqual(sourceGroups({ playerCrafted: false }, [], marks).at(-1)?.lines, ['Iglan Thranon (Butcherblock Mountains)', 'A Merchant'])
})

test('a long list is capped with "and N more", and a repeated line counts once', () => {
  const many = Array.from({ length: SOURCES_SHOWN + 3 }, (_, i) => ({ mob: `mob ${String(i)}`, zones: ['Najena'] }))
  const [group] = sourceGroups({ source: 'DROP', playerCrafted: false }, [...many, many[0]], undefined)
  assert.equal(group.lines.length, SOURCES_SHOWN)
  assert.equal(group.more, 'and 3 more')
  assert.equal(sourceGroups({ playerCrafted: false }, many.slice(0, SOURCES_SHOWN), undefined)[0].more, undefined)
})

test('nothing stated is an empty list, and the one-line form names a reward quest', () => {
  assert.deepEqual(sourceGroups({ playerCrafted: false }, [], undefined), [])
  assert.equal(sourceText({ playerCrafted: false, rewardedBy: ['Bandit Sisters'] }), 'Quest reward from Bandit Sisters')
})

test('the Source cell has no title and no popper of its own: the row popper shows the card there', () => {
  const read = (rel: string): string => readFileSync(join(import.meta.dirname, '../src/renderer/src/features/gear', rel), 'utf8')
  assert.match(read('GearTable.tsx'), /<TableCell data-testid="gear-cell-source" \{\.\.\.SOURCE_CELL_PROPS\} sx/)
  assert.equal((read('GearCompareCard.tsx').match(/<Tooltip\b/g) ?? []).length, 1)
  assert.doesNotMatch(read('GearSourceCard.tsx'), /Tooltip|Popper/)
})
