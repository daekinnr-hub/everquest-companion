// A step names a dropper BOTH wiki witnesses agree on (owner, 2026-12-08: "WHY DOES IT SAY A RHINO HOOF DROPS FROM A
// SUCCULENT?"; then, in play, "THE SUCCULENT DROPPED SAP"). Rhino Hoof's item page lists A Kunark rhino and a thorny
// succulent; the rhino's page lists the hoof, the succulent's does not. The rhino is the step's headline, the card's
// "At:" and first in "Dropped by"; the succulent stays in the list, marked "listed only on the item page". With no
// confirmed dropper nothing changes.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import questDetailsJson from '../src/renderer/src/data/eqlegends/questDetails.json'
import questItemsJson from '../src/renderer/src/data/eqlegends/questItems.json'
import questNpcsJson from '../src/renderer/src/data/eqlegends/questNpcs.json'
import questsJson from '../src/renderer/src/data/eqlegends/quests.json'
import mobsJson from '../src/renderer/src/data/eqlegends/mobs.json'
import { buildSourceIndex, sourceItemKey, witnessedItemSources } from '../src/shared/itemSources'
import type { MobEntry } from '../src/shared/mobTypes'
import { buildQuestGraph, must } from '../src/shared/quests/questGraph'
import { buildQuestEvidence, questCountKey } from '../src/shared/quests/questEvidence'
import { questConfirmedDrops, questListedDrops, questWitnessNote } from '../src/shared/quests/questDropWitness'
import { itemStepSource } from '../src/shared/quests/questItemFallback'
import { questGetSources, questSourceWords } from '../src/shared/quests/questKillSources'
import { packItems, unpackItems } from '../src/shared/quests/questPackItems'
import { hydrateQuestPack, type QuestPackFiles } from '../src/shared/quests/questPackCodec'
import { itemZone } from '../src/shared/quests/questZone'
import type { QuestItemIndex, QuestItemInfo } from '../src/shared/quests/types'
import type { QuestEntry } from '../src/shared/types'

const REAL: QuestPackFiles = { details: questDetailsJson as never, items: questItemsJson as never, npcs: questNpcsJson as never, quests: questsJson.quests }
const FULL = hydrateQuestPack(REAL)
const CAT = new Map<string, QuestEntry>(REAL.quests.map((x) => [x.page, x as QuestEntry]))
const PAGE = 'Scaled Mystic Armor Quests'
const HOOF = 'Rhino Hoof'

function scaledMystic() {
  const q = must(CAT, PAGE)
  const evidence = buildQuestEvidence({ held: {}, turnIns: [], loot: [], standings: {}, itemKey: questCountKey })
  return buildQuestGraph({ quests: [q], catalog: (p) => CAT.get(p), details: FULL.details, items: FULL.items, npcs: FULL.npcs, inPlan: new Set([PAGE]), progress: { ticks: {}, plan: [PAGE], pins: [] }, evidence, options: { countKey: questCountKey } })
}

test('the merge marks each dropper with its witnesses: the rhino both, the succulent the item page only', () => {
  const mobs = (mobsJson as unknown as { mobs: MobEntry[] }).mobs
  const catalog = buildSourceIndex(mobs).get(sourceItemKey(HOOF)) ?? []
  const page = [{ mob: 'A Kunark rhino', zone: 'The Overthere' }, { mob: 'a thorny succulent', zone: 'The Overthere' }]
  const rows = witnessedItemSources(catalog, page)
  assert.deepEqual(rows.map((r) => [r.mob.toLowerCase(), r.witness]), [['a kunark rhino', 'both'], ['a thorny succulent', 'itemPage']])
  // the succulent's own page lists its sap, not the hoof (the owner looted Succulent Sap off one)
  const succulent = mobs.find((m) => m.name === 'a thorny succulent')
  assert.ok(succulent?.drops?.includes('Succulent Sap'))
  assert.ok(!succulent.drops.includes(HOOF))
  // an item page naming no dropper contradicts nothing: no witness on the catalog's rows
  assert.deepEqual(witnessedItemSources(catalog, []).map((r) => r.witness), [undefined])
  // a mob page row the item page leaves out, while it names others
  assert.deepEqual(witnessedItemSources(catalog, [{ mob: 'a thorny succulent' }]).map((r) => r.witness), ['mobPage', 'itemPage'])
})

test('the shipped pack: Rhino Hoof carries both witnesses, and the pack round-trips them', () => {
  const info = must(new Map(Object.entries(FULL.items)), HOOF)
  assert.deepEqual(info.sources.map((r) => [r.from, r.witness]), [['a thorny succulent', 'itemPage'], ['A Kunark rhino', 'both']])
  const back = unpackItems(packItems({ [HOOF]: info }))
  assert.deepEqual(back[HOOF]?.sources.map((r) => r.witness), ['itemPage', 'both'])
})

test('Scaled Mystic Armor: the Rhino Hoof step names A Kunark rhino, never the succulent', () => {
  const g = scaledMystic()
  const n = g.nodes.find((x) => x.kind === 'item' && x.item === HOOF)
  assert.ok(n, 'the Rhino Hoof step is in the plan')
  assert.equal(n.from, 'A Kunark rhino')
  assert.equal(n.zone, 'The Overthere')
  assert.equal(itemStepSource(n, FULL.items, FULL.npcs).who, 'A Kunark rhino')
  const got = questGetSources(n, FULL.items)
  assert.equal(got?.title, 'Dropped by')
  assert.deepEqual(got?.sources.shown.map(questSourceWords), ['A Kunark rhino (The Overthere, L16-35)', 'a thorny succulent (The Overthere, listed only on the item page)'])
})

test('one rule: the confirmed in-era dropper first, a confirmed out-of-era one over a one-sided one', () => {
  const row = (from: string, witness?: 'both' | 'itemPage' | 'mobPage', outOfEra?: true) => ({ kind: 'dropped' as const, from, zone: from === 'far' ? 'Elsewhere' : 'Here', ...(witness ? { witness } : {}), ...(outOfEra ? { outOfEra } : {}) })
  const info: QuestItemInfo = { sources: [row('page only', 'itemPage'), row('sure but old', 'both', true)] }
  assert.deepEqual(questConfirmedDrops(info)?.map((r) => r.from), ['sure but old'])
  assert.deepEqual(questListedDrops(info).map((r) => r.from), ['sure but old', 'page only'])
  assert.equal(itemZone(info, new Set())?.from, 'sure but old')
  const inEra: QuestItemInfo = { sources: [row('page only', 'itemPage'), row('sure', 'both'), row('sure but old', 'both', true)] }
  assert.deepEqual(questConfirmedDrops(inEra)?.map((r) => r.from), ['sure'])
  // the confirmed dropper before the one-sided one, whatever order the rows came in (re-ranked at today's era)
  assert.deepEqual(questListedDrops(inEra).map((r) => r.from), ['sure', 'page only'])
  assert.equal(itemZone(inEra, new Set())?.from, 'sure')
  // the confirmed dropper is in one zone, a one-sided one elsewhere: the step still names the confirmed one
  assert.equal(itemZone({ sources: [row('sure', 'both'), row('far', 'itemPage')] }, new Set())?.from, 'sure')
  assert.equal(questWitnessNote({ witness: 'itemPage' }), 'listed only on the item page')
  assert.equal(questWitnessNote({ witness: 'both' }), undefined)
})

test('no confirmed dropper: today\'s pick stands (the first in-era row), one-sided rows still listed', () => {
  const items: QuestItemIndex = {
    Widget: { sources: [{ kind: 'dropped', from: 'a page mob', zone: 'Here', witness: 'itemPage' }, { kind: 'dropped', from: 'a catalog mob', zone: 'Here', witness: 'mobPage' }] },
    Plain: { sources: [{ kind: 'dropped', from: 'a lone mob', zone: 'Here' }] }
  }
  assert.equal(questConfirmedDrops(items.Widget), undefined)
  assert.equal(itemZone(items.Widget, new Set())?.from, 'a page mob')
  assert.equal(itemZone(items.Plain, new Set())?.from, 'a lone mob')
  assert.equal(itemStepSource({ item: 'Widget', how: 'Loot' }, items, {}).who, 'a page mob')
  assert.equal(itemStepSource({ item: 'Plain', how: 'Loot' }, items, {}).who, 'a lone mob')
  const listed = questGetSources({ kind: 'item', item: 'Widget', how: 'Loot' }, items)
  assert.deepEqual(listed?.sources.shown.map((s) => s.name), ['a catalog mob', 'a page mob'])
})
