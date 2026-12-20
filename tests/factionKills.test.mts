// The Factions tab's Kills (src/shared/factionKills.ts). Owner, 2026-12-04: "we need to group things like
// 'Kobolds' and if they want to they can expand that further into which specific ones but who wants to see
// 89-200 mobs at once and get overwhelmed?" Losses on a faction the player cares about (in the dump, not
// Ignored, not at -2000) are the cost; the order is the Quests fold's (no such loss first, then the gain,
// then the lowest level); the families are the mob pages' race.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  AROUND_LEVEL_KEY,
  aroundOnOf,
  careReader,
  factionKillCount,
  factionKillRows,
  familyLabel,
  groupKills,
  killGroupSortValue,
  killSortValue,
  raceFamilyKey,
  type KillFilters
} from '../src/shared/factionKills'
import { raiseKillsOf } from '../src/shared/quests/questFactionRaise'
import { factionNameKey } from '../src/shared/outputs/factions'
import type { MobEntry } from '../src/shared/mobTypes'

const mob = (name: string, level: string | undefined, factions: [string, string][], extra: Partial<MobEntry> = {}): MobEntry => ({
  page: name,
  name,
  ...(level === undefined ? {} : { level }),
  zones: ['Toxxulia Forest'],
  factions: factions.map(([f]) => f),
  factionAmounts: factions.map(([, a]) => a),
  ...extra
})

const MOBS: MobEntry[] = [
  mob('a kobold scout', '2-4', [['Heretics', '5'], ['Clan Kolbok', '-5']], { loc: [{ ns: 100, ew: -200 }] }),
  mob('a highland kobold', '8', [['Heretics', '10'], ['Clan Kolbok', '-10']]),
  mob('a kobold shaman', '12', [['Heretics', '10'], ['Clan Kolbok', '-10'], ['High Guard of Erudin', '5']]),
  mob('Sentinel Adrial', '30', [['Heretics', '45'], ['High Council of Erudin', '-50']], { zones: ['Erudin'] }),
  mob('Inte Akera', '45', [['Heretics', '112'], ['Deepwater Knights', '-100']], { zones: ['Paineel'] }),
  mob('Gorehorn', undefined, [['Heretics', '+']]),
  mob('Dirkog Steelhand', '60', [['Heretics', '100']], { outOfEra: true }),
  mob('Bait Masterson', '25', [['Heretics', '-30']])
]

const RACES = new Map([
  ['a kobold scout', 'Kobold'],
  ['a highland kobold', 'Kobold'],
  ['a kobold shaman', 'Kobold'],
  ['Sentinel Adrial', 'Erudin Citizen'],
  ['Inte Akera', 'Erudite'],
  ['Gorehorn', '?']
])

const DUMP = [
  { name: 'Heretics', standing: -271 },
  { name: 'Clan Kolbok', standing: -2000 },
  { name: 'High Council of Erudin', standing: 50 },
  { name: 'Deepwater Knights', standing: 535 }
].map((r) => ({ ...r, key: factionNameKey(r.name) }))

const inEra = (m: MobEntry): boolean => m.outOfEra !== true
const ALL: KillFilters = { clean: false, around: null }
const KILLS = raiseKillsOf('Heretics', MOBS, inEra)

test('a loss costs you only on a faction in your dump, not marked Ignore, and not already at -2000', () => {
  const care = careReader(DUMP, new Set([factionNameKey('Deepwater Knights')]))
  assert.deepEqual(care('High Council of Erudin'), { tone: 'loss', why: 'you: 50', room: 2050 })
  assert.deepEqual(care('Deepwater Knights'), { tone: 'mute', why: 'marked Ignore' })
  assert.deepEqual(care('Clan Kolbok'), { tone: 'mute', why: 'already at the bottom (-2000)' })
  assert.deepEqual(care('Splitpaw Clan'), { tone: 'mute', why: 'not in your faction dump' })
  assert.equal(care('HighCouncilofErudin').tone, 'loss', 'matched past spelling')
  const receiptMark = careReader(DUMP, new Set([factionNameKey('HighCouncilofErudin')]))
  assert.equal(receiptMark('High Council of Erudin').tone, 'mute', "a mark made on a receipt's spelling counts for the dump row")
})

test('"Around my level" is remembered under its own key, off unless it was stored on', () => {
  assert.equal(AROUND_LEVEL_KEY, 'eq.factions.aroundLevel')
  assert.equal(aroundOnOf('on'), true)
  for (const raw of [null, '', 'off', 'true', '1']) assert.equal(aroundOnOf(raw), false, String(raw))
})

test('the kills: no loss you care about first, then the biggest gain, then the lowest level; out of era and lowering never', () => {
  const rows = factionKillRows(KILLS, careReader(DUMP, new Set()), ALL)
  assert.deepEqual(
    rows.map((k) => `${k.mob} ${k.gain} ${String(k.losses)}`),
    ['a highland kobold +10 0', 'a kobold shaman +10 0', 'a kobold scout +5 0', 'Gorehorn +? 0', 'Inte Akera +112 1', 'Sentinel Adrial +45 1']
  )
  const shaman = rows.find((k) => k.mob === 'a kobold shaman')
  assert.deepEqual(
    shaman?.sides.map((s) => `${s.tone} ${s.words} ${s.faction}`),
    ['gain +5 High Guard of Erudin', 'mute −10 Clan Kolbok'],
    "every faction, in a quest receipt's order (gains, then losses); the minus sign the receipts use"
  )
  assert.equal(shaman?.sides[1]?.key, factionNameKey('Clan Kolbok'), 'the key an Ignore click flips')
  assert.deepEqual(shaman?.sides[1]?.span, { lo: -10, hi: -10 })
  assert.equal(rows.find((k) => k.mob === 'Inte Akera')?.sides[0]?.why, 'you: 535')
})

test('"No loss I care about" drops the kills that cost one; "Around my level" keeps mobs within range and the ones with no level', () => {
  const care = careReader(DUMP, new Set())
  assert.deepEqual(
    factionKillRows(KILLS, care, { clean: true, around: null }).map((k) => k.mob),
    ['a highland kobold', 'a kobold shaman', 'a kobold scout', 'Gorehorn']
  )
  assert.deepEqual(
    factionKillRows(KILLS, care, { clean: false, around: { lo: 5, hi: 15 } }).map((k) => k.mob),
    ['a highland kobold', 'a kobold shaman', 'Gorehorn']
  )
  const ignored = careReader(DUMP, new Set([factionNameKey('High Council of Erudin'), factionNameKey('Deepwater Knights')]))
  assert.equal(factionKillRows(KILLS, ignored, { clean: true, around: null }).length, 6, 'an Ignore mark makes the loss free')
})

test('the closed row\'s count equals the rows the table would draw, under every filter', () => {
  const care = careReader(DUMP, new Set())
  const twoPages = [...MOBS, mob('a kobold scout', '3', [['Heretics', '5'], ['High Council of Erudin', '-5']], { page: 'a kobold scout (2)' })]
  const kills = raiseKillsOf('Heretics', twoPages, inEra)
  for (const f of [ALL, { clean: true, around: null }, { clean: false, around: { lo: 1, hi: 9 } }, { clean: true, around: { lo: 20, hi: 50 } }]) {
    assert.equal(factionKillCount(kills, care, f), factionKillRows(kills, care, f).length, JSON.stringify(f))
  }
})

test('families are the race: Kobolds together, a mob with no race a family of one, best family first', () => {
  const groups = groupKills(factionKillRows(KILLS, careReader(DUMP, new Set()), ALL), RACES)
  assert.deepEqual(
    groups.map((g) => `${g.label} ${String(g.kills.length)} ${g.gain} ${String(g.clean)}`),
    ['Kobolds 3 +10 true', 'Gorehorn 1 +? true', 'Erudites 1 +112 false', 'Erudin Citizens 1 +45 false']
  )
  const kobolds = groups[0]
  assert.equal(kobolds?.byRace, true)
  assert.deepEqual([kobolds?.lo, kobolds?.hi], [2, 12])
  assert.deepEqual(kobolds?.zones, ['Toxxulia Forest'])
  assert.deepEqual(kobolds?.sides, [
    { faction: 'High Guard of Erudin', key: factionNameKey('High Guard of Erudin'), tone: 'gain', words: '+5', mobs: 1 },
    { faction: 'Clan Kolbok', key: factionNameKey('Clan Kolbok'), tone: 'mute', words: '−10..−5', mobs: 3 }
  ], 'every faction the family moves: gains first, the amount range across its mobs')
  assert.equal(groups[1]?.byRace, false, '"?" is no race')
  assert.equal(groups[2]?.losses, 1)
})

test('a faction listed twice on one page counts that mob once in its family', () => {
  const twice = [mob('a dark elf', '10', [['Heretics', '5'], ['Deepwater Knights', '-5'], ['Deepwater Knights', '-5']])]
  const g = groupKills(factionKillRows(raiseKillsOf('Heretics', twice, inEra), careReader(DUMP, new Set()), ALL), new Map([['a dark elf', 'Dark Elf']]))
  assert.deepEqual(g[0]?.sides, [{ faction: 'Deepwater Knights', key: factionNameKey('Deepwater Knights'), tone: 'loss', words: '−5', mobs: 1 }])
})

test('race spellings the wiki varies fold to one family, and the label is plural', () => {
  assert.equal(raceFamilyKey('Skeleton New'), raceFamilyKey('Skeleton Classic'))
  assert.equal(raceFamilyKey('Lizard Man'), raceFamilyKey('Lizardman'))
  assert.equal(raceFamilyKey('Half-Elf'), raceFamilyKey('Half Elf'))
  assert.equal(raceFamilyKey('Old Froglok Ghoul'), raceFamilyKey('froglok ghoul'))
  assert.equal(raceFamilyKey('Hman'), raceFamilyKey('Human'))
  for (const none of ['?', '???', 'Various', 'Varies', 'High Elf OR Dark Elf', '', undefined]) assert.equal(raceFamilyKey(none), null, String(none))
  const labels: [string, string][] = [
    ['Kobold', 'Kobolds'],
    ['Erudin Citizen', 'Erudin Citizens'],
    ['Dark Elf', 'Dark Elves'],
    ['Half-Elf', 'Half-Elves'],
    ['Dwarf', 'Dwarves'],
    ['Wolf', 'Wolves'],
    ['Lizard Man', 'Lizard Men'],
    ['Human', 'Humans'],
    ['Freeport Guards', 'Freeport Guards'],
    ['Skeleton Classic', 'Skeletons'],
    ['Old Froglok Ghoul', 'Froglok Ghouls'],
    ['Fish', 'Fish'],
    ['Kerra', 'Kerra'],
    ['Undead', 'Undead'],
    ['Sphinx', 'Sphinxes'],
    ['Fairy', 'Fairies']
  ]
  for (const [race, label] of labels) assert.equal(familyLabel(race), label, race)
})

test('every column sorts: families and mobs give the value the header names', () => {
  const rows = factionKillRows(KILLS, careReader(DUMP, new Set()), ALL)
  const g = groupKills(rows, RACES)[0]
  assert.ok(g !== undefined)
  assert.deepEqual(
    (['gain', 'group', 'mobs', 'level', 'zones', 'sides'] as const).map((c) => killGroupSortValue(g, c)),
    [10, 'Kobolds', 3, 2, 'Toxxulia Forest', 0]
  )
  const scout = rows.find((k) => k.mob === 'a kobold scout')
  assert.ok(scout !== undefined)
  assert.deepEqual((['gain', 'mob', 'level', 'zone', 'spot', 'sides'] as const).map((c) => killSortValue(scout, c)), [5, 'a kobold scout', 2, 'Toxxulia Forest', 100, 0])
  const gorehorn = rows.find((k) => k.mob === 'Gorehorn')
  assert.ok(gorehorn !== undefined)
  assert.equal(killSortValue(gorehorn, 'level'), null, 'no level sorts as unknown (last)')
  assert.equal(killSortValue(gorehorn, 'spot'), null)
})

test('a family states one amount when its mobs agree, else the range, else the sign and "?"', () => {
  const fam = [
    mob('a gnoll pup', '1', [['Guards of Qeynos', '5'], ['Splitpaw Clan', '-5']]),
    mob('a gnoll', '3', [['Guards of Qeynos', '5'], ['Splitpaw Clan', '-5']]),
    mob('a gnoll scout', '5', [['Guards of Qeynos', '5'], ['Splitpaw Clan', '-'], ['Sabertooths of Blackburrow', '-10']])
  ]
  const kills = factionKillRows(raiseKillsOf('Guards of Qeynos', fam, inEra), careReader([], new Set()), ALL)
  const races = new Map(fam.map((m) => [m.page, 'Gnoll']))
  assert.deepEqual(
    groupKills(kills, races)[0]?.sides.map((s) => `${s.words} ${s.faction} ${String(s.mobs)}`),
    ['−? Splitpaw Clan 3', '−10 Sabertooths of Blackburrow 1'],
    'one page states no amount, so the family says "−?"; nothing is left out'
  )
  const two = factionKillRows(raiseKillsOf('Guards of Qeynos', fam.slice(0, 2), inEra), careReader([], new Set()), ALL)
  assert.equal(groupKills(two, races)[0]?.sides[0]?.words, '−5')
})
