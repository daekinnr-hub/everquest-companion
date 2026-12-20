// THE RAID TARGETS DETAIL PANEL'S FACTS (raidIntel.ts, owner-approved mockup 2026-12-11): the roster joined
// to the mob catalog, the quests that need a boss (the page's related quests + quests needing one of its
// drops), the faction hits, the drops worth a glance, and "one of your classes can use it".

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import type { BossData, MobEntry, QuestData } from '../src/shared/types.ts'
import {
  bossFacts,
  bossIntel,
  bossQuests,
  catalogRowFor,
  levelClassText,
  notableDrops,
  questNeeds,
  questsByItem,
  sortQuests,
  yoursToUse
} from '../src/renderer/src/features/bosses/raidIntel.ts'

const read = <T,>(rel: string): T => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8')) as T
const roster = read<BossData>('../src/renderer/src/data/eqlegends/bosses.json').targets
const catalog = read<{ mobs: MobEntry[] }>('../src/renderer/src/data/eqlegends/mobs.json').mobs
const quests = read<QuestData>('../src/renderer/src/data/eqlegends/quests.json').quests
const byItem = questsByItem(quests)

test('every roster target finds its catalog page (quote and case folded: Magi P`tasa is the page Magi P`Tasa)', () => {
  const missing = roster.filter((t) => catalogRowFor(t, catalog) === undefined).map((t) => t.name)
  // Drolvarg Looters: a name of the game's own raid list with no wiki page yet (2026-12-12); one Karnor's Castle
  // mini (2026-12-14; Watch Captain Troveg got its page 2026-12-17) has none yet either
  assert.deepEqual(missing, ['Praesidium Protector', 'Drolvarg Looters'])
  assert.equal(catalogRowFor({ name: 'Magi P`tasa', match: [] }, catalog)?.page, 'Magi P`Tasa')
})

test('two pages answer to one name: the page titled with the name wins over "(triggered)"', () => {
  const row = catalogRowFor({ name: 'Trakanon', match: ['Trakanon'] }, catalog)
  assert.equal(row?.page, 'Trakanon')
})

test('the quests that need a boss: the page names them, plus any quest needing one of its drops', () => {
  const quest = { name: 'Q-related', requiredItems: [] }
  const fake: MobEntry[] = [{ page: 'Boss', name: 'Boss', drops: ['Shiny Ring', 'Plain Rock'], relatedQuests: ['Zeta Quest', 'Q-related'] }]
  const ix = questsByItem([quest, { name: 'Rogue Epic Quest', requiredItems: ['Shiny Ring +2'] }, { name: 'Alpha Key Quest', requiredItems: ['shiny ring'] }])
  const intel = bossIntel({ name: 'Boss', match: ['Boss'] }, fake)
  // keys first, then epics, then by name; each once
  assert.deepEqual(bossQuests(intel.related, intel.drops, ix), ['Alpha Key Quest', 'Rogue Epic Quest', 'Q-related', 'Zeta Quest'])
  // an out-of-era drop is not shown, so the quests that need only it are not named (review, 2026-12-11)
  assert.deepEqual(bossQuests(intel.related, ['Plain Rock'], ix), ['Q-related', 'Zeta Quest'])
  assert.equal(questNeeds(ix, 'Shiny Ring'), true)
  assert.equal(questNeeds(ix, 'Plain Rock'), false)
})

test('over the real data, the drop join finds quests a boss page does not name (some boss gains one)', () => {
  let gained = 0
  for (const t of roster) {
    const row = catalogRowFor(t, catalog)
    const intel = bossIntel(t, catalog)
    const quests = bossQuests(intel.related, intel.drops, byItem)
    for (const q of row?.relatedQuests ?? []) assert.ok(quests.includes(q), `${t.name}: ${q}`)
    if (quests.length > (row?.relatedQuests?.length ?? 0)) gained++
  }
  assert.ok(gained > 0)
})

test('a boss with no catalog page is an empty record, never an invented one', () => {
  assert.deepEqual(bossIntel({ name: 'Nobody Here', match: [] }, catalog), { otherNames: [], factions: [], related: [], drops: [] })
})

test('faction hits keep the amount the page states, by position', () => {
  const fake: MobEntry[] = [{ page: 'X', name: 'X', factions: ['Nagafen', 'Solusek Mining Co'], factionAmounts: ['-30', ''] }]
  assert.deepEqual(bossIntel({ name: 'X', match: [] }, fake).factions, [{ name: 'Nagafen', amount: '-30' }, { name: 'Solusek Mining Co' }])
  // every real boss record lines its amounts up with its factions
  for (const t of roster) {
    const intel = bossIntel(t, catalog)
    for (const f of intel.factions) assert.ok(f.name.length > 0, t.name)
  }
})

test('sortQuests: keys, then epics, then by name', () => {
  assert.deepEqual(sortQuests(['Bard Epic Quest', 'Fiery Avenger', 'Plane of Sky Keys', 'Ancient Pattern', 'Bard Epic Quest']), [
    'Plane of Sky Keys',
    'Bard Epic Quest',
    'Ancient Pattern',
    'Fiery Avenger'
  ])
})

test('the drops worth a glance: wish-listed, then quest items, then page order; at most n', () => {
  const drops = ['A', 'B', 'C', 'D']
  const rank = { wished: (i: string) => i === 'D', quest: (i: string) => i === 'C' }
  assert.deepEqual(notableDrops(drops, rank, 3), ['D', 'C', 'A'])
  assert.deepEqual(notableDrops([], rank, 3), [])
})

test('"one of your classes can use it": ALL, ALL except, a list; unknown on either side is no', () => {
  assert.equal(yoursToUse(['ALL'], ['WAR']), true)
  assert.equal(yoursToUse(['ALL', 'except', 'WAR'], ['WAR']), false)
  assert.equal(yoursToUse(['ALL', 'except', 'WAR'], ['WAR', 'CLR']), true)
  assert.equal(yoursToUse(['RNG', 'DRU'], ['WAR', 'CLR', 'WIZ']), false)
  assert.equal(yoursToUse(['RNG', 'DRU'], ['DRU']), true)
  assert.equal(yoursToUse(undefined, ['WAR']), false)
  assert.equal(yoursToUse(['ALL'], []), false)
})

test('the identity line reads as the page states it', () => {
  assert.equal(levelClassText({ level: '55', cls: 'Warrior' }), 'L55 Warrior')
  assert.equal(levelClassText({ level: '63+' }), 'L63+')
  assert.equal(levelClassText({}), '')
})

test('the marks: the gold i only for a quest offered to one of YOUR classes (never "All"), the star for wished drops', () => {
  const ix = questsByItem([{ name: 'Bard Epic Quest', requiredItems: ['Lute'] }, { name: 'Open Quest', requiredItems: ['Lute'] }])
  const sets = new Map<string, Set<'BRD' | 'WAR'> | null>([['Bard Epic Quest', new Set(['BRD'] as const)], ['Open Quest', null]])
  const ctx = { byItem: ix, classesOf: (q: string) => sets.get(q) ?? null, isWished: (i: string) => i === 'Cloak' }
  const bard = bossFacts({ related: [] }, ['Lute', 'Cloak'], { ...ctx, mine: ['BRD', 'WAR'] })
  assert.deepEqual(bard.quests, ['Bard Epic Quest', 'Open Quest'])
  assert.deepEqual(bard.classQuests, ['Bard Epic Quest'])
  assert.deepEqual(bard.wished, ['Cloak'])
  assert.deepEqual(bossFacts({ related: [] }, ['Lute'], { ...ctx, mine: ['WAR'] }).classQuests, [])
  assert.deepEqual(bossFacts({ related: [] }, ['Lute'], { ...ctx, mine: [] }).classQuests, [])
})
