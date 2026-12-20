// What a wiki link in a quest's Wiki guide opens (src/shared/quests/questGuideLinks.ts; owner, 2026-12-07:
// "links are not obvious"): a quest, an item, an NPC, a zone, in that order, by the link's page then its
// words, case folded; never the guide's own quest. Over the shipped quest pack and zone table, with The
// Torrid Corruptor's own links (scripts/sources/cache/quests/page-59098.wikitext).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { keyLookup, questGuideLink, type QuestGuideLookups } from '../src/shared/quests/questGuideLinks.ts'
import { zoneShortName, zoneShortNameFromCatalog } from '../src/shared/zones.ts'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const data = (f: string): unknown => JSON.parse(readFileSync(join(ROOT, 'src/renderer/src/data/eqlegends', f), 'utf8'))

const quests = (data('quests.json') as { quests: { page: string }[] }).quests.map((q) => q.page)
const items = Object.keys(data('questItems.json') as Record<string, unknown>)
const npcs = Object.keys(data('questNpcs.json') as Record<string, unknown>)

const look: QuestGuideLookups = {
  quest: keyLookup(quests),
  item: keyLookup(items),
  npc: keyLookup(npcs),
  zone: (name) => (zoneShortNameFromCatalog(name) ?? zoneShortName(name)) === null ? undefined : name
}

const SELF = 'The Torrid Corruptor'
const open = (page: string, words = page) => questGuideLink(page, words, look, SELF)

test("The Torrid Corruptor's links: its sub-quest, its items, its NPCs, its zones", () => {
  assert.deepEqual(open("Zimel's Blades (SoulFire)", 'quest'), { kind: 'quest', name: "Zimel's Blades (SoulFire)" })
  assert.equal(open('Burning Soul of the Pious')?.kind, 'item')
  assert.equal(open('Dark Reaver')?.kind, 'item')
  // the words name the item when the page does not ("[[A Dark Reaver|Dark Reaver]]")
  assert.deepEqual(open('A Dark Reaver', 'Dark Reaver'), open('Dark Reaver'))
  assert.equal(open('Lord Grimrot')?.kind, 'npc')
  assert.equal(open('Luxio Nulsis')?.kind, 'npc')
  assert.equal(open('Paineel')?.kind, 'zone')
  assert.equal(open('Lower Guk')?.kind, 'zone')
  // a faction page, a deity: nothing the app opens here
  assert.equal(open('Rodcet Nife'), undefined)
})

test('the spelling folds case: "SoulFire" and "Soulfire" are one item; a quest never links to itself', () => {
  const a = open('SoulFire')
  const b = open('Soulfire')
  assert.equal(a?.kind, 'item')
  assert.deepEqual(a, b)
  assert.equal(open(SELF), undefined)
  assert.equal(questGuideLink(SELF, SELF, look)?.kind, 'quest')
})

test('the order: a quest page before an item of the same name, an NPC before a zone', () => {
  const both: QuestGuideLookups = { quest: keyLookup(['X']), item: keyLookup(['X']), npc: keyLookup(['Y']), zone: keyLookup(['Y']) }
  assert.deepEqual(questGuideLink('X', 'X', both), { kind: 'quest', name: 'X' })
  assert.deepEqual(questGuideLink('Y', 'Y', both), { kind: 'npc', name: 'Y' })
  assert.equal(questGuideLink('', '', both), undefined)
})
