// The Faction Planner (Malkil's idea, owner-approved 2026-12-07): the Ways list on an opened Factions row (every quest
// and mob that raises it, fewest repeats to max first) and the planner card's after-standings for a quest turn-in and
// a mob kill. The numbers are the owner's: Keepers of the Art at -60 of 2000, +5 a Bat Wing turn-in, gives 412.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { factionWays, repeatsToMax, repeatsWords, waySortValue, type WayKillIn, type WayQuestIn } from '../src/shared/factionWays'
import { sortByColumn } from '../src/shared/tableSort'
import { bareWay, graphTurnIn, isPlannedWay, killPlanFactions, plannerBestTarget, plannerFactionOptions, plannerTargetOf, plannerWayOptions, wayOptionWords, plannerAfter, plannerAfterWords, plannerItems, plannerPicks, plannerSideFor, plannerSides, plannerToMax, refTurnIn } from '../src/shared/factionPlanner'
import type { QuestGraphNode } from '../src/shared/quests/questGraphTypes'

const BAT: WayQuestIn = {
  name: 'Bat Wings',
  page: 'Bat Wings',
  giver: 'Niola Impholder',
  startZone: 'Southern Felwithe',
  amount: 5,
  repeatable: true,
  hits: [
    { name: 'Keepers of the Art', key: 'keepers of the art', up: true, amount: 5 },
    { name: 'King Tearis Thex', key: 'king tearis thex', up: true, amount: 5 },
    { name: 'The Dead', key: 'the dead', up: false, amount: -1 }
  ]
}

const ONCE: WayQuestIn = { name: 'A one-time errand', page: 'Errand', amount: 50, hits: [{ name: 'Keepers of the Art', key: 'keepers of the art', up: true, amount: 50 }] }
const TEN: WayQuestIn = { name: 'Three items', page: 'Three items', amount: 10, repeatable: true, hits: [{ name: 'Keepers of the Art', key: 'keepers of the art', up: true, amount: 10 }] }
const SILENT: WayQuestIn = { name: 'Says nothing', page: 'Says nothing', repeatable: true, hits: [{ name: 'Keepers of the Art', key: 'keepers of the art', up: true }] }

const INFILTRATOR: WayKillIn = {
  mob: "a Teir'Dal infiltrator",
  page: "A Teir'Dal infiltrator",
  zone: 'Lesser Faydark',
  gain: '+2',
  gainRank: 2,
  sides: [{ faction: 'Dreadguard Outer', key: 'dreadguard outer', words: '−5', tone: 'loss', span: { lo: -5, hi: -5 } }]
}

test('repeats to max: ceil of the gap over the change; 0 at max; unknown without a change', () => {
  assert.equal(repeatsToMax(2060, 5), 412)
  assert.equal(repeatsToMax(2061, 5), 413)
  assert.equal(repeatsToMax(0, 5), 0)
  assert.equal(repeatsToMax(100, undefined), undefined)
  assert.equal(repeatsToMax(100, 0), undefined)
})

test("the Ways list: fewest repeats first, then a one-time quest, then what states no amount; the owner's 412", () => {
  const ways = factionWays({ faction: 'Keepers of the Art', toMax: 2060, quests: [BAT, ONCE, TEN, SILENT], kills: [INFILTRATOR] })
  assert.deepEqual(
    ways.map((w) => [w.kind, w.name, w.repeats]),
    [
      ['quest', 'Three items', 206],
      ['quest', 'Bat Wings', 412],
      ['mob', "a Teir'Dal infiltrator", 1030],
      ['quest', 'A one-time errand', undefined],
      ['quest', 'Says nothing', undefined]
    ]
  )
  const bat = ways[1]
  assert.equal(bat?.where, 'Niola Impholder, Southern Felwithe')
  assert.equal(bat?.perWords, '+5')
  assert.deepEqual(bat?.also.map((a) => `${a.faction} ${a.words}`), ['King Tearis Thex +5', 'The Dead −1'])
  assert.equal(repeatsWords(ways[2]!), '1,030 kills')
  assert.equal(repeatsWords(ways[3]!), 'once')
  assert.equal(repeatsWords(ways[4]!), '?')
  assert.equal(ways[2]?.where, 'Lesser Faydark')
  assert.deepEqual(ways[2]?.also, [{ faction: 'Dreadguard Outer', key: 'dreadguard outer', up: false, words: '−5' }])
})

test("the Ways list finds the quest's own hit past spelling, and a muted kill loss stays muted", () => {
  const spelled: WayQuestIn = { ...BAT, amount: undefined, hits: [{ name: 'Keepers Of The Art', key: 'keepers of the art', up: true, amount: 4 }] }
  const mute: WayKillIn = { ...INFILTRATOR, sides: [{ faction: 'Dreadguard Outer', key: 'dreadguard outer', words: '−5', tone: 'mute' }] }
  const ways = factionWays({ faction: 'Keepers of the Art', toMax: 100, quests: [spelled], kills: [mute] })
  assert.equal(ways.find((w) => w.kind === 'quest')?.repeats, 25)
  assert.equal(ways.find((w) => w.kind === 'quest')?.also.length, 0)
  assert.equal(ways.find((w) => w.kind === 'mob')?.also[0]?.mute, true)
})

const ROWS = [
  { name: 'Keepers of the Art', standing: -60, cap: 2000 },
  { name: 'King Tearis Thex', standing: 2000, cap: 2000 },
  { name: 'The Dead', standing: 35, cap: 2000 }
]

test("the quest planner: the owner's Bat Wing to max, and every faction after the run (capped, floored)", () => {
  const sides = plannerSides(BAT.hits.map((h) => ({ faction: h.name, up: h.up, amount: h.amount })), ROWS)
  assert.deepEqual(plannerPicks(sides).map((s) => s.faction), ['Keepers of the Art', 'King Tearis Thex'])
  assert.equal(plannerSideFor(sides, 'king tearis thex')?.faction, 'King Tearis Thex')
  assert.equal(plannerSideFor(sides, 'Somebody Else')?.faction, 'Keepers of the Art')
  assert.equal(plannerToMax(sides[0]), 412)
  assert.equal(plannerToMax(sides[1]), 0)
  const after = plannerAfter(sides, 412)
  assert.deepEqual(after.map(plannerAfterWords), ['max', 'max', '-377'])
  assert.deepEqual(plannerAfter(sides, 10).map(plannerAfterWords), ['-10', 'max', '25'])
  assert.deepEqual(plannerAfter(sides, 5000).map(plannerAfterWords), ['max', 'max', 'min'])
})

test('the quest planner counts the logged hit when the log shows one, and says so', () => {
  const logged = { ts: 1, factions: [{ faction: 'Keepers of the Art', amount: 4 }] }
  const sides = plannerSides([{ faction: 'Keepers of the Art', up: true, amount: 5 }], ROWS, logged)
  assert.equal(sides[0]?.each, 4)
  assert.equal(sides[0]?.fromLog, true)
  assert.equal(plannerToMax(sides[0]), 515)
})

test('a faction the export lacks: the run totals its change; an unstated change stays unknown', () => {
  const sides = plannerSides([{ faction: 'Unknown Ones', up: false, amount: -2 }, { faction: 'The Dead', up: false }], ROWS)
  const after = plannerAfter(sides, 30)
  assert.equal(plannerAfterWords(after[0]!), '-60 (not in your export)')
  assert.equal(after[1]?.state, 'unknown')
  assert.equal(after[1]?.from, 35)
  assert.equal(plannerToMax(undefined), undefined)
})

test('the kill planner: the raise at the stated gain, a range taken at its smaller change, after the kills', () => {
  const ranged: WayKillIn = {
    ...INFILTRATOR,
    sides: [
      { faction: 'Dreadguard Outer', key: 'dreadguard outer', words: '−10..−5', tone: 'loss', span: { lo: -10, hi: -5 } },
      { faction: 'King Tearis Thex', key: 'king tearis thex', words: '+1..+3', tone: 'gain', span: { lo: 1, hi: 3 } },
      { faction: 'Silent', key: 'silent', words: '−?', tone: 'loss' }
    ]
  }
  const planned = killPlanFactions('Keepers of the Art', ranged)
  assert.deepEqual(planned, [
    { faction: 'Keepers of the Art', up: true, amount: 2 },
    { faction: 'Dreadguard Outer', up: false, amount: -5 },
    { faction: 'King Tearis Thex', up: true, amount: 1 },
    { faction: 'Silent', up: false }
  ])
  const sides = plannerSides(planned, [...ROWS, { name: 'Dreadguard Outer', standing: 2000, cap: 2000 }])
  assert.equal(plannerToMax(sides[0]), 1030)
  assert.deepEqual(plannerAfter(sides, 1030).map(plannerAfterWords), ['max', 'min', 'max', '?'])
  assert.deepEqual(killPlanFactions('X', { gainRank: -1, sides: [] }), [{ faction: 'X', up: true }])
})

test('the Ways table sorts by a clicked header; an unknown repeat count or change sorts last either way', () => {
  const ways = factionWays({ faction: 'Keepers of the Art', toMax: 2060, quests: [BAT, ONCE, TEN, SILENT], kills: [INFILTRATOR] })
  const byRepeatsDown = sortByColumn(ways, { key: 'repeats', dir: 'desc' }, waySortValue, (w) => w.name)
  assert.deepEqual(byRepeatsDown.map((w) => w.repeats), [1030, 412, 206, undefined, undefined])
  const byPer = sortByColumn(ways, { key: 'per', dir: 'desc' }, waySortValue, (w) => w.name)
  assert.deepEqual(byPer.map((w) => w.name), ['A one-time errand', 'Three items', 'Bat Wings', "a Teir'Dal infiltrator", 'Says nothing'])
  assert.equal(waySortValue(ways[1]!, 'also'), 2)
})

test("the quest planner plans the clicked line's step: Xelha's Bone Chips hand-in, not her Spiderling Silk one", () => {
  const hand = (item: string, count: number, dismal: number): QuestGraphNode =>
    ({ key: item, kind: 'hand', npc: 'Xelha Nevagon', gives: [{ item, count }], factions: [{ faction: 'Dismal Rage', up: true, amount: dismal }, { faction: 'Knights of Truth', up: false, amount: -1 }] }) as unknown as QuestGraphNode
  const nodes = [hand('Spiderling Silk', 4, 10), hand('Bone Chips', 4, 5), { key: 'k', kind: 'kill' } as unknown as QuestGraphNode]
  const picked = graphTurnIn(nodes, 'Dismal Rage', ['Bone Chips'])
  assert.deepEqual(picked?.gives, [{ item: 'Bone Chips', count: 4 }])
  assert.equal(picked?.factions[0]?.amount, 5)
  assert.deepEqual(graphTurnIn(nodes, 'dismal rage')?.gives, [{ item: 'Spiderling Silk', count: 4 }])
  assert.equal(graphTurnIn(nodes, 'Knights of Truth'), undefined)
  assert.deepEqual(plannerItems(picked?.gives ?? [], 200), [{ item: 'Bone Chips', count: 800 }])
  const line = refTurnIn({ giver: 'Xelha Nevagon', items: ['Bone Chips'], itemCount: 4, hits: [{ name: 'Dismal Rage', up: true, amount: 5 }] })
  assert.deepEqual(line, { npc: 'Xelha Nevagon', gives: [{ item: 'Bone Chips', count: 4 }], factions: [{ faction: 'Dismal Rage', up: true, amount: 5 }] })
})

test("the planner's Faction picker: every faction not at max with a way, by name; the one on screen kept", () => {
  const rows = [
    { name: 'The Dead', toMax: 1965, ways: 3 },
    { name: 'King Tearis Thex', toMax: 0, ways: 4 },
    { name: 'Faydarks Champions', toMax: 4, ways: 1 },
    { name: 'Keepers of the Art', toMax: 2060, ways: 5 },
    { name: 'Dreadguard Outer', toMax: 900, ways: 0 }
  ]
  assert.deepEqual(
    plannerFactionOptions(rows, 'keepers of the art').map((o) => `${o.faction} ${String(o.ways)}`),
    ['Faydarks Champions 1', 'Keepers of the Art 5', 'The Dead 3']
  )
  // maxed since it was clicked: still said, with no way
  assert.deepEqual(
    plannerFactionOptions(rows, 'King Tearis Thex').map((o) => o.faction),
    ['Faydarks Champions', 'Keepers of the Art', 'King Tearis Thex', 'The Dead']
  )
})

test("the planner's Quest-or-mob picker: the Ways list's order, a pick of a faction plans its fewest repeats", () => {
  const ways = factionWays({ faction: 'Keepers of the Art', toMax: 2060, quests: [BAT, ONCE, TEN, SILENT], kills: [INFILTRATOR] })
  const target = { faction: 'Keepers of the Art', kind: 'quest' as const, name: 'Bat Wings', page: 'Bat Wings' }
  assert.deepEqual(plannerWayOptions(ways, target).map((w) => w.name), ways.map((w) => w.name))
  assert.deepEqual(plannerBestTarget('Keepers of the Art', ways), { faction: 'Keepers of the Art', kind: 'quest', name: 'Three items', page: 'Three items' })
  assert.equal(plannerBestTarget('Keepers of the Art', []), undefined)
  assert.deepEqual(plannerTargetOf('Keepers of the Art', ways[2]!), { faction: 'Keepers of the Art', kind: 'mob', name: "a Teir'Dal infiltrator", page: "A Teir'Dal infiltrator" })
  // a mob and a quest on the same page are two ways
  assert.equal(isPlannedWay(ways[1]!, target), true)
  assert.equal(isPlannedWay({ kind: 'mob', page: 'Bat Wings' }, target), false)
  // a way a filter has since hidden stays on the list, last, with no stated change
  const gone = { faction: 'Keepers of the Art', kind: 'mob' as const, name: 'a fairy', page: 'A fairy' }
  const opts = plannerWayOptions(ways, gone)
  assert.equal(opts.length, ways.length + 1)
  assert.deepEqual(opts.at(-1), bareWay(gone))
  assert.equal(wayOptionWords(bareWay(gone)), '+? · ?')
})

test("a way's option words: the raise and the repeats to max", () => {
  const ways = factionWays({ faction: 'Keepers of the Art', toMax: 2060, quests: [BAT, ONCE], kills: [INFILTRATOR] })
  assert.deepEqual(ways.map(wayOptionWords), ['+5 · 412 to max', '+2 · 1,030 kills to max', '+50 · once'])
})
