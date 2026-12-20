// The Best in slot sheet's Obtainable filter (src/shared/planner/bisObtainable.ts; owner, 2026-11-29:
// "someone who's never been higher than level 10, doesn't care about best in slot level 50 items").
// Synthetic rows and folds: the stand-in level (mob, else zone, quest), the low end of a range, the
// margin, the reach from the highest level ever, a quest's level from its required items, crafted
// always kept, unknown kept, and the sheet's own gate keeping a held copy whatever the filter says.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  OBTAINABLE_MARGIN,
  OBTAINABLE_MARGIN_MAX,
  catalogDrops,
  clampObtainableMargin,
  highestLevelReached,
  judgedLevel,
  lowestSourceLevel,
  obtainableAdmit,
  obtainableAt,
  obtainableReach,
  questLevel,
  reachText,
  sourceLevels,
  type LevelLookups,
  type ObtainableDrops,
  type QuestLevelSource
} from '../src/shared/planner/bisObtainable'
import { bisAdmits } from '../src/shared/planner/bisSheet'
import type { GearRow } from '../src/shared/planner/gear'
import { sanitizeBisPrefs, defaultBisPrefs } from '../src/renderer/src/features/gear/bisPrefs'

const ZONES: Record<string, number> = { crushbone: 4, 'plane of sky': 43, 'lower guk': 18, 'plane of hate': 46 }
const DROPS: Record<string, ObtainableDrops> = {
  'orc tooth': { dropLevels: ['3'], dropZones: ['Crushbone'] },
  'ghoul hand': { dropLevels: ['14-20'], dropZones: ['Lower Guk'] },
  'hate shard': { dropLevels: [''], dropZones: ['Plane of Hate'] },
  'mystery gem': { dropLevels: [''], dropZones: ['Nowhere'] }
}
const QUESTS: Record<string, QuestLevelSource[]> = {
  'quest reward': [{ minLevel: 45, requiredItems: ['orc tooth'] }],
  'sky reward': [{}],
  'items reward': [{ requiredItems: ['orc tooth', 'ghoul hand'] }],
  'hate reward': [{ requiredItems: ['orc tooth', 'hate shard'] }],
  'half known reward': [{ requiredItems: ['orc tooth', 'mystery gem'] }],
  'unheard reward': [{ requiredItems: ['orc tooth', 'never dropped'] }]
}
const lookups: LevelLookups = {
  zoneLow: (zone) => ZONES[zone.toLowerCase()],
  quests: (key) => QUESTS[key] ?? [],
  itemDrops: (name) => DROPS[name]
}

function row(key: string, extra: Partial<GearRow> = {}): GearRow {
  return { key, name: key, searchKey: key, slots: ['CHEST'], classes: ['WAR'], races: ['ALL'], flags: [], quest: false, playerCrafted: false, stats: {}, effects: [], ...extra } as GearRow
}

const orcBelt = row('orc belt', { dropMobs: ['an orc pawn'], dropLevels: ['2-4'], dropZones: ['Crushbone'] })
const vox = row('vox scale', { dropMobs: ['Lady Vox'], dropLevels: ['55'], dropZones: ['Permafrost'] })
const ranged = row('ranged drop', { dropMobs: ['a ghoul'], dropLevels: ['12-30'], dropZones: ['Lower Guk'] })
const crafted = row('crafted plate', { playerCrafted: true })
const vendor = row('vendor cloak')

test('the stand-in: a mob range reads its low end; levels from mobs, quests and zones', () => {
  assert.deepEqual(sourceLevels(ranged, lookups), [12], 'the low end of 12-30; the zone is not read while every mob states a level')
  assert.equal(lowestSourceLevel(orcBelt, lookups), 2)
  assert.equal(lowestSourceLevel(row('quest reward'), lookups), 45, 'a quest states its minimum level, which wins over its items')
  const pageOnly = row('page only', { dropMobs: ['a froglok', 'Lady Vox'], dropLevels: ['', '55'], dropZones: ['Lower Guk', 'Permafrost'] })
  assert.deepEqual(sourceLevels(pageOnly, lookups), [55, 18], 'a dropper with no level lends the zones it is listed in (an unprofiled zone lends nothing)')
})

test('a quest with no minimum level: the highest of its required items, when every one states a level', () => {
  assert.equal(questLevel({ requiredItems: ['orc tooth', 'ghoul hand'] }, lookups), 14, 'max of 3 and the low end of 14-20')
  assert.equal(lowestSourceLevel(row('items reward'), lookups), 14)
  assert.equal(lowestSourceLevel(row('hate reward'), lookups), 46, 'an item whose dropper states no level reads its zone low end')
  assert.equal(lowestSourceLevel(row('half known reward'), lookups), null, 'one required item states nothing: the quest states nothing')
  assert.equal(lowestSourceLevel(row('unheard reward'), lookups), null, 'one required item nothing drops: the quest states nothing')
  assert.equal(lowestSourceLevel(row('sky reward'), lookups), null, 'no minimum, no items: nothing (the start zone is no longer read)')
  assert.equal(questLevel({ requiredItems: ['orc tooth'] }, { ...lookups, itemDrops: undefined }), null, 'no item lookup: unknown')
  assert.equal(obtainableAt(row('half known reward'), 1, lookups), 'unknown', 'kept as unknown')
  assert.equal(obtainableAt(row('hate reward'), 10, lookups), 'beyond')
  assert.equal(obtainableAt(row('items reward'), 10, lookups), 'reachable', '14 is within 10 + 5')
})

test('a required item the mob catalog drops: its levels and zones, out-of-era mobs left out under the era chip', () => {
  const sources = [
    { mob: 'a froglok', levelText: '20-24', zones: ['Lower Guk'] },
    { mob: 'a ghoul', zones: ['Lower Guk', 'Crushbone'] },
    { mob: 'a dragon', levelText: '60', zones: ['Veeshan'], outOfEra: true as const }
  ]
  assert.deepEqual(catalogDrops(sources, true), { dropLevels: ['20-24', ''], dropZones: ['Lower Guk', 'Crushbone'] })
  assert.deepEqual(catalogDrops(sources, false)?.dropLevels, ['20-24', '', '60'])
  assert.equal(catalogDrops([], true), undefined)
  assert.equal(catalogDrops([sources[2]], true), undefined, 'only out-of-era droppers: nothing under the era chip')
})

test('a required item is judged by its drops alone: its own quests are not followed', () => {
  const loop: LevelLookups = {
    zoneLow: () => undefined,
    quests: (key) => (key === 'a' ? [{ requiredItems: ['b'] }] : key === 'b' ? [{ requiredItems: ['a'] }] : []),
    itemDrops: () => undefined
  }
  assert.equal(lowestSourceLevel(row('a'), loop), null, 'two quests asking for each other end at once')
})

test('kept and hidden at level 10 and at level 50, with the margin', () => {
  assert.equal(OBTAINABLE_MARGIN, 5)
  assert.equal(obtainableAt(orcBelt, 10, lookups), 'reachable')
  assert.equal(obtainableAt(vox, 10, lookups), 'beyond', 'a level-55 dragon is not for a level 10')
  assert.equal(obtainableAt(vox, 49, lookups), 'beyond', '55 is past 49 + 5')
  assert.equal(obtainableAt(vox, 50, lookups), 'reachable', '55 is within 50 + 5')
  assert.equal(obtainableAt(vox, 50, lookups, 3), 'beyond', 'the margin is a parameter')
  assert.equal(obtainableAt(ranged, 7, lookups), 'reachable', 'the low end 12 is within 7 + 5')
  assert.equal(obtainableAt(ranged, 6, lookups), 'beyond')
  assert.equal(obtainableAt(ranged, 2, lookups, 10), 'reachable')
  assert.equal(obtainableAt(ranged, 12, lookups, 0), 'reachable', 'margin 0: at the level itself')
  assert.equal(obtainableAt(row('quest reward'), 10, lookups), 'beyond')
  assert.equal(obtainableAt(row('quest reward'), 40, lookups), 'reachable')
  const either = row('either', { dropMobs: ['Lady Vox', 'an orc pawn'], dropLevels: ['55', '3'], dropZones: [] })
  assert.equal(obtainableAt(either, 10, lookups), 'reachable', 'any one reachable source keeps it')
})

test('crafted is always reachable, whatever its drops say; unknown is never hidden', () => {
  assert.equal(obtainableAt(crafted, 1, lookups), 'crafted')
  const craftedDrop = row('crafted and dropped', { playerCrafted: true, dropMobs: ['Lady Vox'], dropLevels: ['55'], dropZones: ['Permafrost'] })
  assert.equal(obtainableAt(craftedDrop, 1, lookups), 'crafted', 'a recipe makes it, so a level-55 dropper does not hide it')
  assert.equal(obtainableAt(vendor, 1, lookups), 'unknown')
  for (const r of [crafted, craftedDrop, vendor]) assert.equal(obtainableAdmit(1, lookups)(r), true)
  const admit = obtainableAdmit(10, lookups)
  assert.deepEqual([orcBelt, vox, ranged, crafted, vendor].filter(admit).map((r) => r.key), ['orc belt', 'ranged drop', 'crafted plate', 'vendor cloak'])
})

test('the reach: the highest level ever reached lifts it above the Level box, never lowers it', () => {
  const DAY = Date.UTC(2026, 10, 20)
  assert.equal(highestLevelReached({ dings: [], reincarnations: [], stated: null }), null, 'nothing stated')
  assert.equal(highestLevelReached({ dings: [{ level: 12 }, { level: 30 }, { level: 8 }], reincarnations: [], stated: 9 }), 30, 'the top ding, not the last')
  assert.equal(highestLevelReached({ dings: [{ level: 3 }], reincarnations: [DAY], stated: 3 }), 50, 'a reincarnation needs a loadout at the cap of its day')
  assert.equal(highestLevelReached({ dings: [], reincarnations: [], stated: 17 }), 17, 'the stated level alone')
  assert.deepEqual(obtainableReach(25, 40, 50), { level: 40, fromPeak: true, atCap: false })
  assert.deepEqual(obtainableReach(25, 20, 50), { level: 25, fromPeak: false, atCap: false }, 'a box above the peak stands')
  assert.deepEqual(obtainableReach(25, null, 50), { level: 25, fromPeak: false, atCap: false })
  assert.equal(reachText(obtainableReach(25, 40, 50), 5), 'Reach: up to 40 + 5 (your highest level so far)')
  assert.equal(reachText(obtainableReach(25, null, 50), 3), 'Reach: up to 25 + 3 (the Level box)')
  assert.equal(judgedLevel(obtainableReach(25, 40, 50)), 40)
  const kunark = obtainableReach(30, 50, 55)
  assert.equal(kunark.atCap, false, 'a 50 after the cap moved to 55 is no longer at the cap')
  assert.equal(obtainableAt(vox, judgedLevel(kunark), lookups), 'reachable', '55 is within 50 + 5')
})

test("at the level cap nothing is hidden: the raid mobs above it are a capped character's own content", () => {
  const capped = obtainableReach(12, 50, 50)
  assert.deepEqual(capped, { level: 50, fromPeak: true, atCap: true }, 'a reincarnated 12 who hit 50')
  assert.equal(reachText(capped, 5), 'Reach: every level (50, the level cap, your highest level so far)')
  assert.equal(reachText(obtainableReach(50, null, 50), 5), 'Reach: every level (50, the level cap, the Level box)')
  const skyTest = row('sky test', { dropMobs: ['an avatar'], dropLevels: ['70'], dropZones: ['Plane of Sky'] })
  assert.equal(obtainableAt(skyTest, judgedLevel(capped), lookups), 'reachable')
  assert.equal(obtainableAt(skyTest, 50, lookups, OBTAINABLE_MARGIN_MAX), 'beyond', 'a bound at 50 would hide it even at margin 10')
})

test('a held or worn copy is never hidden: the sheet lets it through the gate', () => {
  const admit = obtainableAdmit(10, lookups)
  assert.equal(bisAdmits(vox, { classes: ['WAR'], admit }), false, 'not held: hidden at level 10')
  assert.equal(bisAdmits(vox, { classes: ['WAR'], admit, held: new Map([['vox scale', 1]]) }), true, 'held: kept')
})

test('the stored checkbox and margin: off and 5 by default, an old store reads the defaults, the margin clamped 0 to 10', () => {
  assert.equal(defaultBisPrefs().obtainable, false)
  assert.equal(defaultBisPrefs().obtainableMargin, OBTAINABLE_MARGIN)
  assert.equal(sanitizeBisPrefs({ level: 10 }).obtainable, false, 'written before the field existed')
  assert.equal(sanitizeBisPrefs({ level: 10, obtainable: true }).obtainableMargin, OBTAINABLE_MARGIN, 'written before the margin existed')
  assert.equal(sanitizeBisPrefs({ obtainable: 'yes' }).obtainable, false)
  assert.equal(sanitizeBisPrefs({ obtainable: true }).obtainable, true)
  assert.equal(sanitizeBisPrefs({ obtainableMargin: 8 }).obtainableMargin, 8)
  assert.equal(sanitizeBisPrefs({ obtainableMargin: 0 }).obtainableMargin, 0)
  assert.equal(sanitizeBisPrefs({ obtainableMargin: 40 }).obtainableMargin, OBTAINABLE_MARGIN_MAX)
  assert.equal(sanitizeBisPrefs({ obtainableMargin: -2 }).obtainableMargin, 0)
  assert.equal(sanitizeBisPrefs({ obtainableMargin: 'x' }).obtainableMargin, OBTAINABLE_MARGIN)
  assert.equal(clampObtainableMargin(3.6), 4)
})
