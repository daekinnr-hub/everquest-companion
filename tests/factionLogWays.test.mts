// The player's own log as a way to raise a faction (shared/factionLogWays.ts; owner, 2026-12-17: "if they kill
// something that generate positive faction or 'can't get any better' we should make sure we record that as a source
// right? if missing from the wiki, the wiki gaps would already have this data"), and the Factions tab's words when no
// way is listed (factionBestWays.ts `noWayWords`): none known at all, or how many the filters hide.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { factionWaysWithLog, killRowsWithLog, logKillsShown, logRaiseIndex, pairRaised, plannableWays, waysBeforeFilters, wikiMobKeys, type LogKill } from '../src/shared/factionLogWays'
import type { KillFaction } from '../src/shared/gapFactions'
import type { WayKillIn } from '../src/shared/factionWays'
import { careReader, factionKillCount, factionKillRows } from '../src/shared/factionKills'
import type { RaiseKill } from '../src/shared/quests/questFactionRaise'
import { factionSquash } from '../src/shared/quests/questMarks'
import { gapMobKey } from '../src/shared/gapMemo'
import { NO_KNOWN_WAY, NO_WAY_WITH_FILTERS, bestLineOf, noWayWords, plannableWay } from '../src/renderer/src/features/factions/factionBestWays'

const FROGS = 'Frogloks of Kunark'
const care = careReader(
  [
    { name: FROGS, key: 'frogloks of kunark', standing: 0 },
    { name: 'Lizardmen of Kunark', key: 'lizardmen of kunark', standing: 500 },
    { name: 'Pests', key: 'pests', standing: -2000 }
  ],
  new Set()
)

// What the engine pairs (gaps_trade.rs `killFactions`): `has been adjusted by 5`, and the at-max line, which states
// no amount but says "better".
const PAIRS: KillFaction[] = [
  { mob: 'a froglok forager', faction: FROGS, n: 12, zone: 'Swamp of No Hope', adjust: 5, raised: true },
  { mob: 'a froglok forager', faction: 'Lizardmen of Kunark', n: 12, zone: 'Swamp of No Hope', adjust: -10, raised: false },
  { mob: 'a froglok forager', faction: 'Pests', n: 12, zone: 'Swamp of No Hope', adjust: -1, raised: false },
  { mob: 'a sarnak recruit', faction: FROGS, n: 3, zone: 'Field of Bone', raised: true },
  { mob: 'a froglok shaman', faction: FROGS, n: 4, zone: 'Swamp of No Hope', adjust: -5, raised: false }
]
const LAST = Date.UTC(2026, 11, 3, 20, 0, 0)
const index = logRaiseIndex(PAIRS, (mob) => (mob === 'a froglok forager' ? LAST : undefined))
const frogLog = (): readonly LogKill[] => index.get(factionSquash(FROGS)) ?? []

test('a pair raised its faction on a stated gain or the at-max "better" line, never on a loss', () => {
  assert.equal(pairRaised({ adjust: 5, raised: true }), true)
  assert.equal(pairRaised({ raised: true }), true, 'could not possibly get any better: still a raise')
  assert.equal(pairRaised({ adjust: -5, raised: false }), false)
  assert.equal(pairRaised({ raised: false }), false, 'could not possibly get any worse')
})

test('the index keeps each faction\'s raising kills: the mob, its count, zone, amount, newest kill and other sides', () => {
  const kills = frogLog()
  assert.deepEqual(kills.map((k) => k.mob).sort(), ['a froglok forager', 'a sarnak recruit'], 'the shaman lowered it: no way')
  const forager = kills.find((k) => k.mob === 'a froglok forager')
  assert.deepEqual(forager?.seen, { kills: 12, zone: 'Swamp of No Hope', lastTs: LAST, amount: 5 })
  assert.deepEqual(forager?.sides, [
    { faction: 'Lizardmen of Kunark', up: false, amount: -10 },
    { faction: 'Pests', up: false, amount: -1 }
  ])
  assert.equal(index.has(factionSquash('Lizardmen of Kunark')), false, 'a faction the log only lowered has no way')
})

test('a faction the wiki knows no way for gets the log\'s kills as ways, labelled the log\'s', () => {
  const ways = factionWaysWithLog({ faction: FROGS, toMax: 2000, quests: [], kills: [], rank: { care }, log: frogLog() })
  assert.deepEqual(ways.map((w) => w.name), ['a sarnak recruit', 'a froglok forager'], 'the Ways order: no loss you care about first')
  const first = ways.find((w) => w.name === 'a froglok forager')
  assert.equal(first?.logOnly, true)
  assert.equal(first?.page, '')
  assert.equal(first?.per, 5)
  assert.equal(first?.perWords, '+5')
  assert.equal(first?.repeats, 400)
  assert.equal(first?.where, 'Swamp of No Hope')
  assert.deepEqual(first?.loss, { points: 2500, factions: 1 }, 'Lizardmen −10 x 400 kills, capped at its 2,500 above the floor; Pests at the floor is no loss')
  assert.deepEqual(first?.also.map((a) => [a.faction, a.words, a.mute === true]), [
    ['Lizardmen of Kunark', '−10', false],
    ['Pests', '−1', true]
  ])
})

test('the at-max line counts as a way with no amount: "+?", no repeat count', () => {
  const ways = factionWaysWithLog({ faction: FROGS, toMax: 2000, quests: [], kills: [], rank: { care }, log: frogLog() })
  const sarnak = ways.find((w) => w.name === 'a sarnak recruit')
  assert.equal(sarnak?.logOnly, true)
  assert.equal(sarnak?.perWords, '+?')
  assert.equal(sarnak?.per, undefined)
  assert.equal(sarnak?.repeats, undefined)
  assert.deepEqual(sarnak?.seen, { kills: 3, zone: 'Field of Bone' })
})

const WIKI_FORAGER: WayKillIn = { mob: 'a froglok forager', page: 'A froglok forager', zone: 'Swamp of No Hope', gain: '+5', gainRank: 5, sides: [] }

test('a mob the wiki already lists is one way: the wiki\'s, wearing the log\'s count', () => {
  const ways = factionWaysWithLog({ faction: FROGS, toMax: 2000, quests: [], kills: [WIKI_FORAGER], rank: { care }, log: frogLog() })
  const forager = ways.filter((w) => w.name === 'a froglok forager')
  assert.equal(forager.length, 1)
  assert.equal(forager[0]?.logOnly, undefined)
  assert.equal(forager[0]?.page, 'A froglok forager')
  assert.equal(forager[0]?.seen?.kills, 12)
})

test('a wiki mob the filters set aside is not brought back as a log way', () => {
  const ways = factionWaysWithLog({ faction: FROGS, toMax: 2000, quests: [], kills: [], rank: { care }, log: frogLog(), wikiMobs: new Set([gapMobKey('a froglok forager')]) })
  assert.deepEqual(ways.map((w) => w.name), ['a sarnak recruit'])
})

test('"No loss I care about" sets aside a log way that loses on a faction you care about', () => {
  const ways = factionWaysWithLog({ faction: FROGS, toMax: 2000, quests: [], kills: [], rank: { care }, log: frogLog(), clean: true })
  assert.deepEqual(ways.map((w) => w.name), ['a sarnak recruit'], 'the forager costs Lizardmen of Kunark')
})

test('a log way is labelled on the best line, and the planner opens on a wiki way instead', () => {
  const ways = factionWaysWithLog({ faction: FROGS, toMax: 2000, quests: [], kills: [], rank: { care }, log: frogLog() })
  assert.equal(bestLineOf(ways)?.log, true)
  assert.equal(plannableWays(ways).length, 0)
  assert.equal(plannableWay(ways), null)
})

test('nothing known before any filter: 0 ways, and the row says there is no known way to raise it', () => {
  const total = waysBeforeFilters({ quests: 0, wikiMobs: new Set(), log: [] })
  assert.equal(total, 0)
  assert.equal(noWayWords(total - 0), NO_KNOWN_WAY)
  assert.equal(NO_KNOWN_WAY, 'No known way to raise this')
})

test('ways the filters hide are counted: quests, the wiki\'s mobs and the log\'s own, less those listed', () => {
  const wikiMobs = new Set([gapMobKey('a froglok forager'), gapMobKey('a froglok bok')])
  const total = waysBeforeFilters({ quests: 2, wikiMobs, log: frogLog() })
  assert.equal(total, 5, '2 quests + 2 wiki mobs + the sarnak only the log saw (the forager is the wiki\'s)')
  const listed = 0
  assert.equal(total - listed, 5)
  assert.equal(noWayWords(total - listed), NO_WAY_WITH_FILTERS)
})

// The Kills tab and its count read the same log kills as Best ways (coordinator review, 2026-12-17: the Ways list
// showed two log kills while "Kills 0" said none).
const WIKI_KILL: RaiseKill = { mob: 'a froglok forager', page: 'A froglok forager', zone: 'Swamp of No Hope', gain: '+5', gainRank: 5, lo: 20, hits: [] }

for (const clean of [false, true]) {
  test(`the Kills rows and the Kills count equal the mob ways Best ways lists (No loss I care about ${clean ? 'on' : 'off'})`, () => {
    for (const wiki of [[], [WIKI_KILL]] as RaiseKill[][]) {
      const filters = { clean, around: null }
      const shown = factionKillRows(wiki, care, filters)
      const wikiMobs = wikiMobKeys(wiki)
      const rows = killRowsWithLog(shown, { log: frogLog(), wikiMobs, care, clean })
      const count = factionKillCount(wiki, care, filters) + logKillsShown(frogLog(), wikiMobs, care, clean).length
      const ways = factionWaysWithLog({ faction: FROGS, toMax: 2000, quests: [], kills: shown.map((k) => ({ mob: k.mob, page: k.page, gain: k.gain, gainRank: k.gainRank, sides: [] })), rank: { care }, log: frogLog(), wikiMobs, clean })
      const mobWays = ways.filter((w) => w.kind === 'mob').map((w) => w.name).sort()
      assert.deepEqual(rows.map((r) => r.mob).sort(), mobWays, JSON.stringify({ wiki: wiki.length, clean }))
      assert.equal(count, mobWays.length)
    }
  })
}

test('a log-only kill on the Kills table: no page, the log\'s gain or "+?", tagged, its sides read by your care', () => {
  const rows = killRowsWithLog([], { log: frogLog(), wikiMobs: new Set(), care, clean: false })
  const forager = rows.find((r) => r.mob === 'a froglok forager')
  assert.equal(forager?.logOnly, true)
  assert.equal(forager?.gain, '+5')
  assert.equal(forager?.seen?.kills, 12)
  assert.equal(forager?.losses, 1, 'Lizardmen costs; Pests at the floor does not')
  assert.equal(rows.find((r) => r.mob === 'a sarnak recruit')?.gain, '+?', 'the at-max line')
  const marked = killRowsWithLog(factionKillRows([WIKI_KILL], care, { clean: false, around: null }), { log: frogLog(), wikiMobs: wikiMobKeys([WIKI_KILL]), care, clean: false })
  const wikiRow = marked.find((r) => r.mob === 'a froglok forager')
  assert.equal(wikiRow?.logOnly, undefined)
  assert.equal(wikiRow?.seen?.kills, 12, 'the wiki\'s row wears the log\'s count')
})
