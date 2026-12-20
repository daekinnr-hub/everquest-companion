// The Loot tab's epic chip and "Only epic items" switch (owner, 2026-12-09: loot everything, then see
// at a glance which pickups are part of an epic, and which epic). The index is the WHOLE epic list
// (shared/quests/questEpicKeep.ts epicOwnersIndex), keyed as the item warning keys items; the chip's
// words and hover (KnowledgeBadge.tsx); the switch through the ledger's and the owned tail's filters.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { epicOwnersIndex, epicOwnersOf, epicShortName, questEpicList, type EpicKeepData } from '../src/shared/quests/questEpicKeep'
import { filterKeyedLoot } from '../src/renderer/src/features/loot/lootFilter'
import { buildOwnedRows } from '../src/renderer/src/features/loot/ownedItems'
import { epicChipLabel, epicChipTitle } from '../src/renderer/src/features/loot/KnowledgeBadge'
import type { InventoryRow } from '../src/renderer/src/features/inventory/reconcile'
import { entry, step } from './questsGraphFixtures.mts'

const NECRO = 'Necromancer Epic Quest'
const WAR = 'Warrior Epic Quest'
const MYSTIC = 'Scaled Mystic Armor Quests'

const data: EpicKeepData = {
  quests: [
    entry('Bat Wing Soup', { eraTag: 'Classic', requiredItems: ['Bat Wing'] }),
    entry(NECRO, { eraTag: 'Epics', classes: ['Necromancer'] }),
    entry(WAR, { eraTag: 'Epics', classes: ['Warrior'] }),
    entry(MYSTIC, { eraTag: 'EpicQuests', classes: ['Shaman'] })
  ],
  details: {
    [NECRO]: {
      steps: [
        step({ kind: 'kill', text: 'Loot his Head', npc: 'Sir Edwin Motte', receives: ['Head'] }),
        step({ kind: 'give', text: 'Give 3 discs', npc: 'Jzil GSix', gives: [{ item: 'Silver Disc', count: 3 }] })
      ]
    },
    [WAR]: { steps: [step({ kind: 'give', text: 'Give the gems', npc: 'Wenden', gives: [{ item: 'Diamond' }, { item: 'Silver Disc' }] })] },
    [MYSTIC]: { steps: [step({ kind: 'give', text: 'Give the scales', npc: 'Kaggy', gives: [{ item: 'Mystic Scale', count: 4 }] })] }
  },
  items: { Head: { sources: [], page: 'Head of Sir Edwin Motte' } }
}

const index = epicOwnersIndex(questEpicList(data))

test('the chip names the epic without a trailing Quest / Quests', () => {
  assert.equal(epicShortName(NECRO), 'Necromancer Epic')
  assert.equal(epicShortName(MYSTIC), 'Scaled Mystic Armor')
  assert.equal(epicShortName("Stanos' Head"), "Stanos' Head")
})

test('an item two epics take lists both, catalog order, each with its own count; a non-epic item lists none', () => {
  assert.deepEqual(epicOwnersOf(index, 'Silver Disc'), [
    { page: NECRO, short: 'Necromancer Epic', count: 3 },
    { page: WAR, short: 'Warrior Epic', count: 1 }
  ])
  assert.deepEqual(epicOwnersOf(index, 'silver disc'), epicOwnersOf(index, 'Silver Disc'), 'keyed as the item warning keys items')
  assert.deepEqual(epicOwnersOf(index, 'Bat Wing'), [], 'a plain quest is not an epic')
})

test("the game's spelling answers through the pack's page alias: Head of Sir Edwin Motte is the Necromancer epic's Head", () => {
  assert.deepEqual(epicOwnersOf(index, 'Head of Sir Edwin Motte').map((o) => o.page), [NECRO])
  assert.deepEqual(epicOwnersOf(index, 'Head').map((o) => o.page), [NECRO])
})

test('the chip: the first epic and +N for the rest; the hover lists every epic and its count', () => {
  const disc = epicOwnersOf(index, 'Silver Disc')
  assert.equal(epicChipLabel(disc), 'Necromancer Epic +1')
  assert.equal(epicChipLabel(epicOwnersOf(index, 'Mystic Scale')), 'Scaled Mystic Armor')
  assert.equal(epicChipTitle(disc), 'Part of an epic, keep it:\nNecromancer Epic: needs 3\nWarrior Epic: needs 1')
})

const isEpicItem = (item: string): boolean => epicOwnersOf(index, item).length > 0
const names = ['Silver Disc', 'Bat Wing', 'Head of Sir Edwin Motte', 'Bone Chips']

test('the switch: the ledger keeps only epic items, newest first, beside the Sky switch and the search', () => {
  const keyed = names.map((item, ts) => ({ item, ts, itemKey: item.toLowerCase(), countKey: item.toLowerCase() }))
  const base = { keyed, questOnly: false, match: null, isQuestItem: (k: string) => k === 'bat wing' || k === 'silver disc' }
  assert.deepEqual(filterKeyedLoot({ ...base, epicOnly: true, isEpicItem }).map((e) => e.item), ['Head of Sir Edwin Motte', 'Silver Disc'])
  assert.deepEqual(filterKeyedLoot({ ...base, questOnly: true, epicOnly: true, isEpicItem }).map((e) => e.item), ['Silver Disc'], 'both switches: both must hold')
  assert.equal(filterKeyedLoot({ ...base, epicOnly: false, isEpicItem }).length, names.length, 'off: every row')
})

test('the switch: the owned-only tail keeps only epic items by name', () => {
  const source = names.map((name) => ({ name, key: name.toLowerCase(), inv: 1 }) as InventoryRow)
  const rows = buildOwnedRows({ source, questOnly: false, match: null, isQuestItem: () => false, epicOnly: true, isEpicItem })
  assert.deepEqual(rows.map((r) => r.item), ['Silver Disc', 'Head of Sir Edwin Motte'])
})
