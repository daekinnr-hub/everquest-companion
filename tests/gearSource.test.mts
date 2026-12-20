// GEAR TAB — the Source column's one word (owner, 2026-12-09): EPIC, then DROP, then QUEST, then CRAFTED, blank when
// nothing is stated (`shared/planner/gearSource.ts`), and the epic mark the reward index puts on an
// epic's roads (`supplyContext.rewardIndex`, the Quests tab's `isEpicQuest` rule).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { gearSourceOf } from '../src/shared/planner/gearSource'
import { sourceItemKey } from '../src/shared/itemSources'
import { supplyContextOf, type SupplyData } from '../src/shared/planner/supplyContext'

test('the word: EPIC beats everything, a drop beats a quest, nothing stated is blank', () => {
  assert.equal(gearSourceOf([{ epic: true }], 0), 'EPIC')
  assert.equal(gearSourceOf([{}, { epic: true }], 3), 'EPIC', 'an epic reward a mob also drops is still EPIC')
  assert.equal(gearSourceOf([{}], 2), 'DROP', 'dropped and rewarded: the drop is the road you farm')
  assert.equal(gearSourceOf([], 1), 'DROP')
  assert.equal(gearSourceOf([{}], 0), 'QUEST')
  assert.equal(gearSourceOf([], 0), undefined, 'no road stated: a blank cell, never a guess')
  assert.equal(gearSourceOf([], 0, true), 'CRAFTED', 'a recipe and no other road')
  assert.equal(gearSourceOf([], 2, true), 'DROP', 'crafted and dropped: the drop is the road you farm')
  assert.equal(gearSourceOf([{}], 0, true), 'QUEST', 'crafted and rewarded: the quest outranks the recipe')
})

test('the reward index marks an epic road by name or by era banner, and only an epic', () => {
  const data: SupplyData = {
    mobs: [],
    respawns: [],
    targets: [],
    quests: [
      { name: 'Rogue Epic Quest', rewards: [{ name: 'Ragebringer' }], requiredItems: [] },
      { name: 'Dreadscale Armor', eraTag: 'Epics', rewards: [{ name: 'Dreadscale Helm' }], requiredItems: [] },
      { name: 'A Cloak for Bob', eraTag: 'Classic', rewards: [{ name: 'Cloak of Bob' }], requiredItems: [] }
    ],
    sky: [],
    groups: {}
  }
  const ctx = supplyContextOf(data, new Map())
  const key = sourceItemKey
  assert.equal(gearSourceOf(ctx.rewards(key('Ragebringer')), 0), 'EPIC')
  assert.equal(gearSourceOf(ctx.rewards(key('Dreadscale Helm')), 0), 'EPIC')
  assert.equal(gearSourceOf(ctx.rewards(key('Cloak of Bob')), 0), 'QUEST')
})
