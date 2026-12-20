// The quest pack's item and NPC indexes (scripts/sources/questItemWhere.ts, questItemPack.ts,
// questNpcPack.ts): the two item-page parsers on verbatim wikitext, and one committed record per
// source kind. Wiki text, not game log.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { groundSpawnOf, parseSoldBy, fromTuple, toTuple } from '../scripts/sources/questItemWhere'
import { MAX_ROWS, REWARD_ROWS } from '../scripts/sources/questItemPack'
import { buildQuestNpcs, knownClass, listedNames } from '../scripts/sources/questNpcPack'
import questDetailsJson from '../src/renderer/src/data/eqlegends/questDetails.json'
import questItemsJson from '../src/renderer/src/data/eqlegends/questItems.json'
import questNpcsJson from '../src/renderer/src/data/eqlegends/questNpcs.json'
import questsJson from '../src/renderer/src/data/eqlegends/quests.json'
import { loadQuestPack } from '../src/shared/quests/questPackCodec'
import { QUEST_ITEM_SOURCE_ORDER } from '../src/shared/quests/types'
import type { QuestItemIndex } from '../src/shared/quests/types'
import { questItemKinds, questItemTags } from '../src/shared/quests/questItemTags'
import type { MobEntry } from '../src/shared/mobTypes'
import { zoneIsPlace } from '../src/shared/zones'

// The committed files are slim (no `usedBy`, no step ids): read them the way the tab does.
const { items: ITEMS, npcs: NPCS } = loadQuestPack({ details: questDetailsJson, items: questItemsJson, npcs: questNpcsJson, quests: questsJson.quests })

test("|soldby: the template's rows as vendor, zone label and /loc; a bare vendor bullet; prose is not read", () => {
  const block = `
{{ItemWhereTable|
{{ItemWhereRow   | [[Freeport|East Freeport]]        | [[Henna Treghost]]            |               | (-246, -874) }}
{{ItemWhereRowVel| [[Crystal Caverns]]               | [[Praps Gemshard]]            | by the forge  | (-250, 370, -424) }}
{{ItemWhereRow   | [[Freeport|East Freeport]]        | [[Henna Treghost]]            |               | (-246, -874) }}
}}
* [[Klok Scaleroot]]
Zatok in Grobb at Gunthak's Belch - Loc: 154, -280
`
  const rows = parseSoldBy(block)
  assert.deepEqual(rows, [
    { vendor: 'Henna Treghost', zone: 'East Freeport', loc: { y: -246, x: -874 } },
    { vendor: 'Praps Gemshard', zone: 'Crystal Caverns', area: 'by the forge', loc: { y: -250, x: 370, z: -424 }, velious: true },
    { vendor: 'Klok Scaleroot' }
  ])
  // the extract keeps no Vel mark (items.json carries it)
  assert.deepEqual(
    rows.map((r) => fromTuple(toTuple(r))),
    rows.map(({ velious: _vel, ...r }) => r)
  )
})

test('a ground spawn is read from the page\'s own drop list or notes, not from a line about another item', () => {
  const page = (fields: string): string => `<onlyinclude>{{Itempage\n${fields}\n}}</onlyinclude>`
  assert.deepEqual(groundSpawnOf(page('|dropsfrom = \n* Ground Spawn\n'), 'Reddish Crystal'), { text: 'Ground Spawn' })
  assert.deepEqual(groundSpawnOf(page("|notes       = Ground spawn in [[Karnor's Castle]]. LOC: (+34, -671)."), "Rile's Shattered Blade"), {
    text: "Ground spawn in Karnor's Castle.",
    links: ["Karnor's Castle"]
  })
  const loc = groundSpawnOf(page('|notes = Ground spawn found on the river bottom appears as a bag at (+1405, -4570, -190)'), 'Barbarian Femur')
  assert.deepEqual(loc?.loc, { y: 1405, x: -4570, z: -190 })
  // An ingredient row's tag is about the ingredient; another item's sentence is about that item.
  assert.equal(groundSpawnOf(page('|playercrafted = \n* [[Brewing]]\n:: {{SmIcon|966}} 1 x [[Gray Colored Ice]] - Ground Spawn'), 'Spine Poison Extract'), undefined)
  assert.equal(groundSpawnOf(page("|notes = [[Turgan's Note]] is a ground spawn in [[Kithicor Woods]]."), 'Icon of the Reliant'), undefined)
  assert.equal(groundSpawnOf(page('|notes = Put in the [[Harpsichord String]] (ground spawns in the castle) and click Combine.'), 'Nektropos Library Key'), undefined)
})

test('a row carries every zone of its mob when the one it states does not say it all', () => {
  const pup = ITEMS['Gnoll Pup Scalp'].sources.find((r) => r.from === 'A gnoll pup')
  assert.equal(pup?.zone, 'Various', "the wiki's own word stays")
  assert.deepEqual([...(pup?.zones ?? [])].sort(), ['Blackburrow', 'Everfrost Peaks', 'North Qeynos', 'Qeynos Hills'])
  for (const [name, info] of Object.entries(ITEMS)) {
    for (const r of info.sources) if (r.zones !== undefined) assert.ok(r.zones.length > 1 || !zoneIsPlace(r.zone), `${name}: \`zones\` says more than \`zone\` does`)
  }
})

test('every source kind has committed rows, and a row states what its kind is for', () => {
  const rows = Object.values(ITEMS).flatMap((i) => i.sources)
  for (const kind of QUEST_ITEM_SOURCE_ORDER) assert.ok(rows.some((r) => r.kind === kind), `a ${kind} row`)
  for (const [name, info] of Object.entries(ITEMS)) {
    for (const r of info.sources) {
      // Who or what the item comes from; a ground spawn or a forage is a place, not a source.
      if (r.kind !== 'groundSpawn' && r.kind !== 'foraged') assert.ok(r.from !== undefined, `${name}: a ${r.kind} row names its source`)
      if (r.loc) assert.ok(Number.isFinite(r.loc.y) && Number.isFinite(r.loc.x), `${name}: a position is two numbers`)
      // A quest gives its reward wherever the player hands in: a reward row carries no zone.
      if (r.kind === 'questReward') assert.equal(r.zone, undefined, `${name}: reward row has no zone`)
    }
    if (info.recipe) assert.ok(info.sources.some((r) => r.kind === 'crafted'), `${name}: a recipe comes with a crafted row`)
  }
})

test('the tags the tab shows: one per kind of source, and "none" for an item no page says how to get', () => {
  const crafted: QuestItemIndex[string] = { sources: [{ kind: 'crafted', from: 'Brewing', detail: 'trivial 21' }], recipe: { tradeskill: 'Brewing', ingredients: [] } }
  // A quest somewhere rewards the champagne too; the vendor is how it is got.
  const sold: QuestItemIndex[string] = { sources: [{ kind: 'purchased', from: 'Henna Treghost', zone: 'East Freeport' }, { kind: 'questReward', from: 'Some Quest' }] }
  const dropped: QuestItemIndex[string] = { sources: [{ kind: 'dropped', from: 'Xicotl', zone: 'Mistmoore Castle', level: '39-41' }] }
  const unknown: QuestItemIndex[string] = { sources: [], noPage: true, usedBy: ["Zimel's Blades (SoulFire)"] }
  assert.deepEqual(questItemKinds(crafted), ['crafted'])
  assert.deepEqual(questItemKinds(sold), ['purchased'])
  assert.deepEqual(questItemKinds(dropped), ['dropped'])
  assert.deepEqual(questItemTags(unknown), ['none'])
})

test('rows are capped per kind and era (capPerEra), in the fixed order, and counts hold the real totals', () => {
  const eraOf = (s: { outOfEra?: true; eraTag?: string }): string => (s.outOfEra === true ? `out:${s.eraTag ?? ''}` : 'in')
  for (const [name, info] of Object.entries(ITEMS)) {
    const order = info.sources.map((s) => QUEST_ITEM_SOURCE_ORDER.indexOf(s.kind))
    assert.deepEqual(order, [...order].sort((a, b) => a - b), `${name}: sources in the fixed order`)
    for (const kind of QUEST_ITEM_SOURCE_ORDER) {
      const rows = info.sources.filter((s) => s.kind === kind)
      const perEra = new Map<string, number>()
      for (const r of rows) perEra.set(eraOf(r), (perEra.get(eraOf(r)) ?? 0) + 1)
      for (const [era, n] of perEra) assert.ok(n <= MAX_ROWS, `${name}: at most ${String(MAX_ROWS)} ${kind} rows of ${era}`)
      const total = info.counts?.[kind]
      const full = [...perEra.values()].some((n) => n === MAX_ROWS || n === REWARD_ROWS)
      if (total !== undefined) assert.ok(total > rows.length && full, `${name}: ${kind} total over its rows`)
    }
  }
  // Some item drops from more mobs than the rows show, and some item is used by several quests.
  assert.ok(Object.values(ITEMS).some((i) => (i.counts?.dropped ?? 0) > MAX_ROWS))
  assert.ok(Object.values(ITEMS).some((i) => (i.usedBy ?? []).length > 5))
})

const mob = (page: string, more: Partial<MobEntry> = {}): MobEntry => ({ page, name: page, ...more })

test('an NPC is found by title, through a redirect, with a header note taken off, and as one of a list', () => {
  const npcs = buildQuestNpcs({
    quests: [
      { name: 'Q', page: 'Q', giver: 'A Hulking Gorilla', relatedNpcs: ['Groflah Steadirt (-211, -884)', 'Kargek Redblade, Wenden Blackhammer', 'Nobody Known'] }
    ],
    details: {},
    mobs: [
      mob('A hulking gorilla', { level: '24-28', zones: ['Cazic Thule'] }),
      mob('Groflah Steadirt', { zones: ['North Freeport'], loc: [{ ns: -16, ew: 529 }] }),
      mob('Kargek Redblade', { zones: ['East Freeport'], level: '50', class: 'Warrior', loc: [{ ns: 1, ew: 2 }] }),
      mob('Wenden Blackhammer', { zones: ['East Freeport'], level: '50', class: 'Warrior', loc: [{ ns: 3, ew: 4 }] })
    ],
    redirects: [{ from: 'A Hulking Gorilla', to: 'A hulking gorilla' }]
  })
  assert.deepEqual(npcs['A Hulking Gorilla'], { zones: ['Cazic Thule'], level: '24-28' })
  assert.deepEqual(npcs['Groflah Steadirt (-211, -884)'], { zones: ['North Freeport'], loc: { y: -16, x: 529 } })
  // A list keeps what its NPCs share, and each is also there under its own name.
  assert.deepEqual(npcs['Kargek Redblade, Wenden Blackhammer'], { zones: ['East Freeport'], level: '50', class: 'Warrior' })
  assert.deepEqual(npcs['Wenden Blackhammer'].loc, { y: 3, x: 4 })
  assert.deepEqual(npcs['Nobody Known'], { noPage: true })
  assert.deepEqual(listedNames('Ostorm, Genni and Vilissia'), ['Ostorm', 'Genni', 'Vilissia'])
})

test('pages that share an in-game name are told apart by the quest\'s zone, else only what they share is kept', () => {
  const bandits = [
    mob('A bandit (Lake Rathe)', { name: 'a bandit', zones: ['Lake Rathetear'], level: '18-22' }),
    mob('A bandit (Western Karana)', { name: 'a bandit', zones: ['Western Karana'], level: '8-12' })
  ]
  const one = buildQuestNpcs({ quests: [{ name: 'Q', page: 'Q', startZone: 'Western Karana', relatedNpcs: ['a bandit'] }], details: {}, mobs: bandits, redirects: [] })
  assert.deepEqual(one['a bandit'], { zones: ['Western Karana'], level: '8-12' })
  const both = buildQuestNpcs({ quests: [{ name: 'Q', page: 'Q', startZone: 'Qeynos Hills', relatedNpcs: ['a bandit'] }], details: {}, mobs: bandits, redirects: [] })
  assert.deepEqual(both['a bandit'], { zones: ['Lake Rathetear', 'Western Karana'] })
})

test('committed NPCs: a class is a class, a position is two numbers, and some NPC carries all a mob page can state', () => {
  for (const [name, n] of Object.entries(NPCS)) {
    if (n.class !== undefined) assert.equal(knownClass(n.class), n.class, `${name}: class`)
    if (n.loc) assert.ok(Number.isFinite(n.loc.y) && Number.isFinite(n.loc.x), `${name}: position`)
    if (n.noPage) assert.deepEqual(Object.keys(n), ['noPage'], `${name}: an NPC with no page states nothing else`)
  }
  assert.ok(Object.values(NPCS).some((n) => n.zones?.length && n.loc && n.class && n.level && n.factions?.length))
})
