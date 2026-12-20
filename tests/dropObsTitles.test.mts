// The wiki titles a drop-database event carries (src/main/dropObs/titles.ts; requirements/drop-db-submit.md,
// 2026-11-29 row): a title only when our committed data names exactly one existing page, a known
// redirect included, never a guess. Small fixtures first, then the committed data the app ships.
// Nothing here reaches a network.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { assertCorpusFloor } from './corpusFloor.mts'
import { createTitleResolver, itemTitleKey, type TitleData } from '../src/main/dropObs/titles'

const FIXTURE: TitleData = {
  items: {
    'shin greaves': { page: 'Shin Greaves' },
    'a bar of ronium': { page: 'A Bar of Ronium', otherNames: ['Bar of Ronium'] },
    'bone chips': { page: 'Bone Chips' },
    // Another page whose in-game name is also `Bone Chips`: the loot line cannot tell them apart.
    "bone chips (golin's)": { page: "Bone Chips (Golin's)", name: 'Bone Chips' },
    'template thing': { page: 'Template:Thing' },
    // Real item pages the wiki's title check refuses (a colon): the event goes without the title.
    'spell: aegolism': { page: 'Spell: Aegolism' },
    'coldain history: volume i': { page: 'Coldain History: Volume I' }
  },
  mobs: [
    { page: 'A bandit (Eastern Karana)', name: 'a bandit', zones: ['Eastern Karana'] },
    { page: 'A bandit (West Commonlands)', name: 'a bandit', zones: ['West Commonlands'] },
    { page: 'Lord Nagafen', name: 'Lord Nagafen', zones: ["Nagafen's Lair"] },
    { page: 'Fippy Darkpaw', name: 'Fippy Darkpaw', zones: ['North Qeynos'] },
    { page: 'A Mysterious Voice', name: 'a mysterious voice' },
    { page: 'Hoptor Thaggelum', name: 'Hoptor Thaggelum', otherNames: ['Hoptor'], zones: ['Befallen'] }
  ],
  zonePages: ['Befallen', 'Plane of Hate', 'Chardok (Pre-Revamp)', 'Chardok (Post-Revamp)', 'Tutorial Zone', 'Cazic Thule (Zone)', 'Eastern Plains of Karana']
}

test('itemTitleKey: every tier of an item is one name', () => {
  assert.equal(itemTitleKey('Shin Greaves +2'), 'shin greaves')
  assert.equal(itemTitleKey('Thick Banded Belt +3 (Exaltation)'), 'thick banded belt')
  assert.equal(itemTitleKey('Bone Chips'), 'bone chips')
})

test('ITEM: the one page the name, a tier or a redirect names; two pages for one name is none', () => {
  const r = createTitleResolver(FIXTURE)
  assert.equal(r.item('Shin Greaves +2'), 'Shin Greaves')
  assert.equal(r.item('shin greaves'), 'Shin Greaves')
  assert.equal(r.item('Bar of Ronium'), 'A Bar of Ronium', 'a redirect that lands on a page counts')
  assert.equal(r.item('Bone Chips'), undefined, 'two pages answer to Bone Chips: no title')
  assert.equal(r.item('Rat Whiskers'), undefined, 'not in our data: no title')
  assert.equal(r.item('Template Thing'), undefined, 'never a page outside the main namespace')
})

test('A TITLE THE WIKI REFUSES IS LEFT OFF (2026-12-04): any of [ ] { } < > | # ~ : or a leading dot rejects the whole event', () => {
  const r = createTitleResolver(FIXTURE)
  assert.equal(r.item('Spell: Aegolism'), undefined, 'the wiki answers invalid-title for a colon, and a rejected event is never resent')
  assert.equal(r.item('Coldain History: Volume I'), undefined)
  const odd = createTitleResolver({
    items: { a: { page: 'A [B]' }, b: { page: 'B #2' }, c: { page: '.C' }, d: { page: 'D|E' }, e: { page: 'E~F' }, f: { page: 'F {G}' }, g: { page: 'G <H>' }, h: { page: 'Plain Page' } },
    mobs: [],
    zonePages: []
  })
  for (const name of ['a', 'b', 'c', 'd', 'e', 'f', 'g']) assert.equal(odd.item(name), undefined, name)
  assert.equal(odd.item('h'), 'Plain Page')
})

test('NPC: one page in the zone; a shared name told apart only by a zone exactly one page lists', () => {
  const r = createTitleResolver(FIXTURE)
  assert.equal(r.npc('a bandit', 'The Eastern Plains of Karana'), 'A bandit (Eastern Karana)', 'the zone table names the place both ways')
  assert.equal(r.npc('a bandit', 'West Commonlands'), 'A bandit (West Commonlands)')
  assert.equal(r.npc('a bandit', 'Befallen'), undefined, 'no page of that name lists the zone')
  assert.equal(r.npc('Lord Nagafen', "Nagafen's Lair"), 'Lord Nagafen')
  assert.equal(r.npc('LORD NAGAFEN', "Nagafen's Lair"), 'Lord Nagafen', 'case is no difference')
  assert.equal(r.npc('Fippy Darkpaw', 'Qeynos Hills'), undefined, 'the only page names another zone: it is not this one')
  assert.equal(r.npc('a mysterious voice', 'Befallen'), 'A Mysterious Voice', 'the only page, and it names no zone')
  assert.equal(r.npc('Hoptor', 'Befallen'), 'Hoptor Thaggelum', 'a redirect counts')
  assert.equal(r.npc('a rat', 'Befallen'), undefined)
})

test('ZONE: the exact page, the zone fold when one page folds so, the hand-checked aliases; two pages is none', () => {
  const r = createTitleResolver(FIXTURE)
  assert.equal(r.zone('Befallen'), 'Befallen')
  assert.equal(r.zone('The Plane of Hate'), 'Plane of Hate')
  assert.equal(r.zone('The Eastern Plains of Karana'), 'Eastern Plains of Karana')
  assert.equal(r.zone('EverQuest Legends Tutorial'), 'Tutorial Zone')
  assert.equal(r.zone('Temple of Cazic-Thule'), 'Cazic Thule (Zone)')
  assert.equal(r.zone('Chardok'), undefined, 'Pre- and Post-Revamp: no title')
  assert.equal(r.zone('Blackburrow'), undefined, 'no zone page in our data')
  assert.equal(r.zone(''), undefined)
})

// ---- the committed data the app ships (items.json, mobs.json, wikiPages.json) ----

const json = (path: string): unknown => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'))
const shipped = (): TitleData => {
  const pages = (json('src/main/data/wikiPages.json') as { pages: { title: string; categories: string[] }[] }).pages
  return {
    items: (json('src/main/data/items.json') as { items: TitleData['items'] }).items,
    mobs: (json('src/renderer/src/data/eqlegends/mobs.json') as { mobs: TitleData['mobs'] }).mobs,
    zonePages: pages.filter((p) => p.categories.includes('Zones')).map((p) => p.title)
  }
}

test('THE SHIPPED DATA resolves what it names for certain and refuses what it does not', () => {
  // Properties over the shipped files, not named rows: which pages exist moves with the wiki (the 2026-12-12 delta
  // moved `Chardok (Pre-Revamp)` to `Chardok`). The rules, refusals and aliases are pinned on FIXTURE above.
  const data = shipped()
  const r = createTitleResolver(data)
  // A title is never ANOTHER page than the one asked about: a zone page, an item page, a mob in its own zone.
  assert.deepEqual(data.zonePages.filter((z) => r.zone(z) !== z && r.zone(z) !== undefined), [], 'a zone page titled as another')
  const items = Object.values(data.items)
  assert.deepEqual(items.filter((x) => r.item(x.page) !== x.page && r.item(x.page) !== undefined).map((x) => x.page), [], 'an item page titled as another')
  const shared = new Map<string, number>()
  for (const m of data.mobs) shared.set(m.name.toLowerCase(), (shared.get(m.name.toLowerCase()) ?? 0) + 1)
  const placed = data.mobs.filter((m) => (m.zones?.length ?? 0) === 1)
  assert.deepEqual(placed.filter((m) => ![m.page, undefined].includes(r.npc(m.name, m.zones?.[0] ?? ''))).map((m) => m.page), [], 'a mob titled as another page')
  // ...and the shipped data still names most of them for certain (floors at the 2026-12-14 counts: 123 zone pages,
  // 11,783 item pages, 7,629 of the mobs whose name and zone are their own).
  assertCorpusFloor(data.zonePages.filter((z) => r.zone(z) === z).length, 123, 'zone pages that are their own title')
  assertCorpusFloor(items.filter((x) => r.item(x.page) === x.page).length, 11_783, 'item pages that are their own title')
  const lone = placed.filter((m) => shared.get(m.name.toLowerCase()) === 1)
  assertCorpusFloor(lone.filter((m) => r.npc(m.name, m.zones?.[0] ?? '') === m.page).length, 7629, 'mobs titled in their own zone')
  // A name two item pages answer to is refused (Bone Chips and Bone Chips (Golin's) are such a pair), however many.
  const byName = new Map<string, Set<string>>()
  for (const x of items) for (const n of [x.page, x.name ?? '']) if (n !== '') byName.set(itemTitleKey(n), (byName.get(itemTitleKey(n)) ?? new Set()).add(x.page))
  const twice = [...byName].filter(([, pages]) => pages.size > 1).map(([n]) => n)
  assert.ok(twice.length > 0, 'no name two pages answer to: the refusal is not exercised')
  assert.deepEqual(twice.filter((n) => r.item(n) !== undefined), [], 'a name two pages answer to got a title')
})
