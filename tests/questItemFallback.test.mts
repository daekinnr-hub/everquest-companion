// A quest step fills what its page leaves out from the ITEM's own data (owner, 2026-12-06: "We should be looking up the
// item if we can to get details from them, in case they are missing from the quest extraction right?"), the quest
// page's values still winning. The four asks of that evening, on the shipped Warrior Epic data:
//   "why do we not show the location for this item?" (Unjeweled Dragon Head Hilt: its item page says +2513, +920)
//   "why does this not say the zone?" (Get / Giant Sized Monocle / A mountain giant patriarch)
//   "why do we not list anywhere to get it, not even one place?" (BUY / Keg of Vox Tail Ale)

import { test } from 'node:test'
import assert from 'node:assert/strict'
import questDetailsJson from '../src/renderer/src/data/eqlegends/questDetails.json'
import questItemsJson from '../src/renderer/src/data/eqlegends/questItems.json'
import questNpcsJson from '../src/renderer/src/data/eqlegends/questNpcs.json'
import questsJson from '../src/renderer/src/data/eqlegends/quests.json'
import { groundSpawnOf } from '../scripts/sources/questItemWhere'
import { normalizeLine } from '../scripts/sources/questLine'
import { buildQuestGraph, must } from '../src/shared/quests/questGraph'
import { buildQuestEvidence, questCountKey } from '../src/shared/quests/questEvidence'
import { questFocus } from '../src/shared/quests/questFocus'
import { itemStepSource, itemStepZone } from '../src/shared/quests/questItemFallback'
import { questGetSources } from '../src/shared/quests/questKillSources'
import { hydrateQuestPack, type QuestPackFiles } from '../src/shared/quests/questPackCodec'
import { ITEM_PLACE_MAX } from '../src/shared/quests/questText'
import type { QuestEntry } from '../src/shared/types'

const REAL: QuestPackFiles = { details: questDetailsJson as never, items: questItemsJson as never, npcs: questNpcsJson as never, quests: questsJson.quests }
const FULL = hydrateQuestPack(REAL)
const CAT = new Map<string, QuestEntry>(REAL.quests.map((x) => [x.page, x as QuestEntry]))
const PAGE = 'Warrior Epic Quest'

function warriorEpic(everyWay = false) {
  const q = must(CAT, PAGE)
  const evidence = buildQuestEvidence({ held: {}, turnIns: [], loot: [], standings: {}, itemKey: questCountKey })
  return buildQuestGraph({ quests: [q], catalog: (p) => CAT.get(p), details: FULL.details, items: FULL.items, npcs: FULL.npcs, inPlan: new Set([PAGE]), progress: { ticks: {}, plan: [PAGE], pins: [] }, evidence, options: { countKey: questCountKey, everyWay } })
}

const itemNode = (g: ReturnType<typeof warriorEpic>, item: string) => {
  const n = g.nodes.find((x) => x.kind === 'item' && x.item === item)
  assert.ok(n, `${item}: its step is in the plan`)
  return n
}

// the item page as the wiki has it (revision of 2026-12-06): a bare "* Ground Spawn" list line, its place under it
const UNJEWELED = `{{Itempage
|notes       =
{{Item Lore | 'Unjeweled Dragon Head Hilt' }}<br>
Groundspawn on the lake floor at +2513, +920, underneath the aviak tower in [[Lake Rathetear]]. Appears as a small pouch on the lakebed.
|itemname    = Unjeweled Dragon Head Hilt
|dropsfrom     =
[[Lake Rathetear]]
* Ground Spawn
** {{Loc|Lake Rathetear|2513, 920|(+2513, +920)}}
|relatedquests =
* [[Warrior Epic Quest]]
}}`

test('a {{Loc}} with a shown label keeps its numbers', () => {
  assert.equal(normalizeLine('{{Loc|Lake Rathetear|2513, 920|(+2513, +920)}}'), '(2513, 920)')
  assert.equal(normalizeLine('{{Loc|Timorous Deep|-6450, 2834}}'), '(-6450, 2834)')
})

test('a bare "Ground Spawn" list line takes its zone above and its loc below', () => {
  const g = groundSpawnOf(UNJEWELED, 'Unjeweled Dragon Head Hilt')
  assert.deepEqual(g?.loc, { y: 2513, x: 920 })
  assert.deepEqual(g?.links, ['Lake Rathetear'])
  // the dropsfrom line alone, with the notes' sentence gone, still says where
  const listOnly = UNJEWELED.replace(/Groundspawn on the lake floor[^\n]*/, '')
  assert.deepEqual(groundSpawnOf(listOnly, 'Unjeweled Dragon Head Hilt')?.loc, { y: 2513, x: 920 })
})

test('the shipped data: Unjeweled Dragon Head Hilt is at Lake Rathetear 2513, 920; Severely Damaged keeps Timorous Deep', () => {
  const unjeweled = FULL.items['Unjeweled Dragon Head Hilt']?.sources.find((s) => s.kind === 'groundSpawn')
  assert.equal(unjeweled?.zone, 'Lake Rathetear')
  assert.deepEqual(unjeweled?.loc, { y: 2513, x: 920 })
  const damaged = FULL.items['Severely Damaged Dragon Head Hilt']?.sources.find((s) => s.kind === 'groundSpawn')
  assert.equal(damaged?.zone, 'Timorous Deep')
  // its item page since the 2026-12-09 delta: "on the chessboard in Timorous Deep at loc (-6322.34, 2831.42, 6.82)"
  assert.deepEqual(damaged?.loc, { y: -6322.34, x: 2831.42, z: 6.82 })
})

test('an item node always says its zone, the source name cut before the zone, never the zone', () => {
  const g = warriorEpic()
  const monocle = itemNode(g, 'Giant Sized Monocle')
  assert.match(monocle.lines[2], /Dreadlands$/, `the Monocle's place line: ${monocle.lines[2]}`)
  assert.ok(monocle.lines[2].length <= ITEM_PLACE_MAX, monocle.lines[2])
  // the hover has it in full
  assert.match(monocle.sourceWords ?? '', /A mountain giant patriarch · (The )?Dreadlands/)
  for (const n of g.nodes.filter((x) => x.kind === 'item')) assert.ok(n.lines[2].length <= ITEM_PLACE_MAX + 1, `${n.item}: ${n.lines[2]}`)
  // ground spawns as before
  assert.equal(itemNode(g, 'Unjeweled Dragon Head Hilt').lines[2], 'Lake Rathetear')
})

test('a quest page zone wins over the item data; the item data answers what the page left out', () => {
  const items = FULL.items
  assert.equal(itemStepZone({ item: 'Keg of Vox Tail Ale', zone: 'Freeport' }, items, {}), 'Freeport')
  assert.equal(itemStepZone({ item: 'Keg of Vox Tail Ale', from: 'a clockwork merchant', how: 'Buy' }, items, {}), "Ak'Anon")
  // two zones and no source of the step's own: no guess
  assert.equal(itemStepZone({ item: 'Keg of Vox Tail Ale', how: 'Buy' }, items, {}), undefined)
  assert.deepEqual(itemStepSource({ item: 'Keg of Vox Tail Ale' }, items, {}), { who: 'a clockwork merchant', zone: "Ak'Anon" })
})

// The Keg's buy step is Option 2 of the Ancient Sword Blade, which the quest review marks optional since the 2026-12-18
// delta (rev 210889), and the other way (kill Denken) is the one shown: the step is read from the graph nothing is left
// out of (`everyWay`). Intent kept: the buy step's sources and card.
test('a buy step lists who sells it, with zones and locs, and its card says At: the first merchant', () => {
  const g = warriorEpic(true)
  const keg = itemNode(g, 'Keg of Vox Tail Ale')
  const get = questGetSources(keg, FULL.items)
  assert.equal(get?.title, 'Sold by')
  assert.equal(get?.sources.shown[0]?.name, 'a clockwork merchant')
  assert.equal(get?.sources.shown[0]?.zone, "Ak'Anon")
  assert.deepEqual(get?.sources.shown[0]?.loc, { y: 733, x: 153 })
  assert.ok((get?.sources.total ?? 0) >= 5)
  const byKey = new Map(g.nodes.map((n) => [n.key, n]))
  const focus = questFocus(keg, { byKey, standings: {}, npcs: FULL.npcs, items: FULL.items })
  assert.equal(focus.to?.word, 'At')
  assert.equal(focus.to?.who, 'a clockwork merchant')
  assert.equal(focus.to?.zone, "Ak'Anon")
})
