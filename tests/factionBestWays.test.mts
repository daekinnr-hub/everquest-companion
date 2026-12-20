// The Factions tab remake's work-first helpers (src/renderer/src/features/factions/factionBestWays.ts), owner
// 2026-12-07 from the approved mockup: race cards closest first, each faction's best way in one line, quick wins.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { allFolded, bestWayLine, foldAllRaces, foldedRaces, quickWins, raceCards, toggleFoldedRace, toggleOpenedRace, wayCost, type StandingRow } from '../src/renderer/src/features/factions/factionBestWays'
import type { FactionWay } from '../src/shared/factionWays'
import type { RaceUnlockClaim } from '../src/shared/outputs/achievements'

let nextId = 0
const row = (name: string, standing: number, cap = 2000): StandingRow => ({
  id: nextId++,
  name,
  key: name.toLowerCase(),
  standing,
  cap,
  toMax: cap - standing,
  pct: ((standing + 2000) / (cap + 2000)) * 100
})
const claim = (race: string, complete: boolean, factions: [string, boolean][]): RaceUnlockClaim => ({
  race,
  complete,
  factions: factions.map(([name, c]) => ({ name, complete: c }))
})
const way = (name: string, extra: Partial<FactionWay> = {}): FactionWay => ({ kind: 'quest', name, page: name, where: '', perWords: '+5', per: 5, also: [], ...extra })

test('race cards: open races apart, the rest closest first by points left', () => {
  const rows = [row('Clurg', -954), row('Oggok Guards', 0), row('Dark Ones', 1900), row('Da Bashers', 2000), row('Kerra Isle', 2000)]
  const { open, toEarn } = raceCards(
    [
      claim('Kerran', true, [['Kerra Isle', true]]),
      claim('Ogre', false, [['Clurg', false], ['Oggok Guards', false]]),
      claim('Troll', false, [['Dark Ones', false], ['Da Bashers', false]]),
      claim('Gnome', false, [['Gem Choppers', false]])
    ],
    rows
  )
  assert.deepEqual(open, ['Kerran'])
  assert.deepEqual(toEarn.map((c) => c.race), ['Troll', 'Ogre', 'Gnome'], 'measured first, fewest points; the unknown last')
  const troll = toEarn[0]
  assert.equal(troll.pointsLeft, 100)
  assert.equal(troll.missing, 1, 'a faction at its cap is done even when the export said not')
  assert.equal(toEarn[1].pointsLeft, 2954 + 2000)
  assert.equal(toEarn[2].unknown, true)
  assert.equal(toEarn[2].needs[0].toGo, undefined)
})

test('open races also come as cards, in the claims order, so a click on a done race shows its factions', () => {
  const rows = [row('Kerra Isle', 2000), row('Dark Ones', 2000), row('Da Bashers', 1990)]
  const { open, openCards } = raceCards(
    [claim('Kerran', true, [['Kerra Isle', true]]), claim('Troll', true, [['Dark Ones', true], ['Da Bashers', true]]), claim('Ogre', false, [['Clurg', false]])],
    rows
  )
  assert.deepEqual(open, ['Kerran', 'Troll'])
  assert.deepEqual(openCards.map((c) => c.race), open, 'one card per open name, same order')
  assert.deepEqual(openCards[1].needs.map((n) => n.name), ['Dark Ones', 'Da Bashers'], 'the factions the unlock asked for')
  assert.equal(openCards[1].missing, 0, 'the claim said complete, so each requirement is done')
})

test('a done race opens and closes again on its name', () => {
  const one = toggleOpenedRace(new Set(), 'Iksar')
  assert.deepEqual([...one], ['Iksar'])
  const two = toggleOpenedRace(one, 'Kerran')
  assert.deepEqual([...two].sort(), ['Iksar', 'Kerran'], 'several at once')
  assert.deepEqual([...toggleOpenedRace(two, 'Iksar')], ['Kerran'])
  assert.deepEqual([...one], ['Iksar'], 'the set handed in is left as it was')
})

test('a requirement the export marked complete is done whatever the standing', () => {
  const { toEarn } = raceCards([claim('Halfling', false, [['Priests of Mischief', true], ['Merchants of Rivervale', false]])], [row('Priests of Mischief', 715), row('Merchants of Rivervale', -84)])
  assert.equal(toEarn[0].needs[0].done, true)
  assert.equal(toEarn[0].pointsLeft, 2084)
})

test('the best way line names the first way of the Ways order and its cost', () => {
  assert.equal(bestWayLine([]), null)
  assert.equal(bestWayLine([way('Rogue Errands', { repeats: 400 }), way('The Crate', { once: true, per: 25, perWords: '+25' })]), 'Best: Rogue Errands, 400 turn-ins')
  assert.equal(wayCost(way('a gnoll pup', { kind: 'mob', repeats: 1 })), '1 kill')
  assert.equal(wayCost(way('a gnoll pup', { kind: 'mob', repeats: 1200 })), '1,200 kills')
  assert.equal(wayCost(way('The Crate', { once: true, perWords: '+25' })), 'once, +25')
  assert.equal(wayCost(way('Unknown', { per: undefined, perWords: '+' })), '+ each')
})

test('quick wins: closest by repeats to the next rung or max, a repeatable way known, untouched and ignored left out', () => {
  const near = row('Corrupt Qeynos Guards', 1999)
  const rung = row('Merchants of Rivervale', 480)
  const far = row('Freeport Militia', -212)
  const untouched = row('Dark Ones', 0)
  const ignored = row('Riptide Goblins', 1990)
  const onceOnly = row('Guards of Gloomingdeep', 1500)
  const maxed = row('Kerra Isle', 2000)
  const ways = new Map<number, FactionWay[]>([
    [near.id, [way('Rogue Errands', { repeats: 1 })]],
    [rung.id, [way('Jumjum Pies', { per: 10 })]],
    [far.id, [way('Bandit Ears')]],
    [untouched.id, [way('Tablets')]],
    [ignored.id, [way('Goblin Beads')]],
    [onceOnly.id, [way('The Crate', { once: true, per: 25 })]],
    [maxed.id, [way('Anything')]]
  ])
  const wins = quickWins([far, rung, near, untouched, ignored, onceOnly, maxed], (r) => ways.get(r.id) ?? [], { max: 4, ignored: new Set([ignored.key]) })
  assert.deepEqual(wins.map((w) => w.row.name), ['Corrupt Qeynos Guards', 'Merchants of Rivervale', 'Freeport Militia'])
  assert.equal(wins[0].target, 'to max')
  assert.equal(wins[0].gap, 1)
  assert.equal(wins[1].target, 'to kindly')
  assert.equal(wins[1].gap, 20)
  assert.equal(wins[1].repeats, 2)
  assert.equal(wins[2].gap, 112, 'Freeport Militia at -212: the next rung starts at -100')
  assert.equal(quickWins([far, rung, near], (r) => ways.get(r.id) ?? [], { max: 1 }).length, 1)
})

test('race card folds: toggled one at a time, remembered as a sorted list, empty removes the key', () => {
  assert.equal(foldedRaces(null).size, 0)
  let raw = toggleFoldedRace(null, 'Troll')
  assert.equal(raw, '["Troll"]')
  raw = toggleFoldedRace(raw, 'Halfling')
  assert.equal(raw, '["Halfling","Troll"]')
  assert.deepEqual([...foldedRaces(raw)].sort(), ['Halfling', 'Troll'])
  raw = toggleFoldedRace(raw, 'Troll')
  raw = toggleFoldedRace(raw, 'Halfling')
  assert.equal(raw, null)
})

test('race card folds: a garbled pref reads as none folded', () => {
  assert.equal(foldedRaces('not json').size, 0)
  assert.equal(foldedRaces('{"a":1}').size, 0)
  assert.deepEqual([...foldedRaces('["Ogre", 3]')], ['Ogre'])
})

test('race card folds: Collapse all folds every card on screen, Expand all unfolds them, other names kept', () => {
  const races = ['Halfling', 'Ogre', 'Troll']
  assert.equal(allFolded(null, races), false)
  let raw = foldAllRaces('["Gnome"]', races, true)
  assert.equal(allFolded(raw, races), true)
  assert.deepEqual([...foldedRaces(raw)].sort(), ['Gnome', 'Halfling', 'Ogre', 'Troll'])
  raw = toggleFoldedRace(raw, 'Ogre')
  assert.equal(allFolded(raw, races), false)
  raw = foldAllRaces(raw, races, false)
  assert.equal(raw, '["Gnome"]')
  assert.equal(allFolded(null, []), false)
})
