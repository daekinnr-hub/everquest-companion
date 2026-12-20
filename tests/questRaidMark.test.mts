// A quest step whose mob needs a raid says so (owner Q50, 2026-12-08: "yes" to "Should a quest step that needs a raid
// (e.g. Queen Velazul Di`zok for your Warrior epic's Ancient Blade) say so on the step? (from the wiki only)"). The wiki's
// mark is the mob page's own [[Category:Raid Encounters]]; it rides mobs.json (`raidTarget`) into questNpcs.json (`raid`),
// the graph puts the step's raid targets on the node, and the panel, the list and the overlay say it.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import questDetailsJson from '../src/renderer/src/data/eqlegends/questDetails.json'
import questItemsJson from '../src/renderer/src/data/eqlegends/questItems.json'
import questNpcsJson from '../src/renderer/src/data/eqlegends/questNpcs.json'
import questsJson from '../src/renderer/src/data/eqlegends/quests.json'
import mobsJson from '../src/renderer/src/data/eqlegends/mobs.json'
import { raidTargetOf } from '../scripts/sources/mobPage'
import type { MobEntry } from '../src/shared/mobTypes'
import { buildQuestGraph, must } from '../src/shared/quests/questGraph'
import { buildQuestEvidence, questCountKey } from '../src/shared/quests/questEvidence'
import { buildQuestOverlayPayload, parseQuestOverlay, questOverlayRows } from '../src/shared/quests/questOverlay'
import { hydrateQuestPack, type QuestPackFiles } from '../src/shared/quests/questPackCodec'
import { QUEST_RAID_MARK, questRaidLine, questRaidMobs, questRaidShort } from '../src/shared/quests/questRaidMark'
import { QUEST_ERA_MARK, questStepEraLine, questStepOutOfEra } from '../src/shared/quests/questStepEra'
import type { QuestNpcIndex } from '../src/shared/quests/types'
import type { QuestEntry } from '../src/shared/types'

const REAL: QuestPackFiles = { details: questDetailsJson as never, items: questItemsJson as never, npcs: questNpcsJson as never, quests: questsJson.quests }
const FULL = hydrateQuestPack(REAL)
const CAT = new Map<string, QuestEntry>(REAL.quests.map((x) => [x.page, x as QuestEntry]))
const QUEEN = 'Queen Velazul Di`zok'
const PAGE = 'Warrior Epic Quest'

function warriorEpic() {
  const q = must(CAT, PAGE)
  const evidence = buildQuestEvidence({ held: {}, turnIns: [], loot: [], standings: {}, itemKey: questCountKey })
  return buildQuestGraph({ quests: [q], catalog: (p) => CAT.get(p), details: FULL.details, items: FULL.items, npcs: FULL.npcs, inPlan: new Set([PAGE]), progress: { ticks: {}, plan: [PAGE], pins: [] }, evidence, options: { countKey: questCountKey } })
}

test('the mob page reader marks a page in the Raid Encounters category, and only that', () => {
  assert.deepEqual(raidTargetOf('{{Namedmobpage\n| name = X\n}}\n\n[[Category:Raid Encounters]]\n[[Category:Chardok]]'), { raidTarget: true })
  assert.deepEqual(raidTargetOf('}}\n[[Category: Raid Encounters]]'), { raidTarget: true })
  assert.deepEqual(raidTargetOf('}}\n[[Category:Raid_Encounters|Queen]]'), { raidTarget: true })
  // a strategy text that only says "raid" is no mark
  assert.deepEqual(raidTargetOf('your tank needs to be opposite the rest of the raid force\n[[Category:Chardok]]'), {})
})

test('the data carries the mark: the Queen is a raid target in mobs.json and questNpcs.json; a raid zone trash mob is not', () => {
  const mobs = (mobsJson as unknown as { mobs: MobEntry[] }).mobs
  assert.equal(mobs.find((m) => m.page === QUEEN)?.raidTarget, true)
  // a zone page's "Raid Instance" list (raidZones) is not the mark: its trash lives outside the instance too
  const trash = mobs.find((m) => m.page.toLowerCase() === 'an ice giant magi')
  assert.ok(trash === undefined || trash.raidTarget === undefined)
  assert.equal(FULL.npcs[QUEEN]?.raid, true)
})

test("the Warrior epic's Ancient Blade kill wears the mark on the node, the panel line and the overlay row", () => {
  const g = warriorEpic()
  const node = [...g.byKey.values()].find((n) => n.kind === 'kill' && n.npc === QUEEN)
  assert.ok(node !== undefined, 'the Queen kill step')
  assert.deepEqual(node.raid, [QUEEN])
  assert.equal(questRaidLine(node), `${QUEST_RAID_MARK}: ${QUEEN}`)
  assert.equal(questRaidLine(node), 'Raid target: needs a raid (instance): Queen Velazul Di`zok')
  const rows = questOverlayRows({ graph: g, standings: {}, ticks: {}, full: false, loading: false, npcs: FULL.npcs, recent: [] })
  const row = rows.find((r) => r.key === node.key)
  assert.ok(row !== undefined, 'the overlay row')
  assert.deepEqual(row.raid, [QUEEN])
  assert.equal(questRaidShort(row.raid), 'Raid target: Queen Velazul Di`zok')
  // it survives the trip to the overlay window
  const back = parseQuestOverlay(JSON.stringify(buildQuestOverlayPayload({ loaded: true, plan: 1, rows })))
  assert.deepEqual(back.rows.find((r) => r.key === node.key)?.raid, [QUEEN])
  // a step that fights no raid target has no mark
  const plain = [...g.byKey.values()].find((n) => n.kind === 'hand')
  assert.ok(plain !== undefined)
  assert.equal(plain.raid, undefined)
  assert.equal(questRaidLine(plain), '')
})

test('only a fight is marked: never a hand-in or a talk to a raid target, never a bought item, and only raid targets of a step', () => {
  const npcs: QuestNpcIndex = { Boss: { raid: true }, Mook: {} }
  assert.deepEqual(questRaidMobs({ kind: 'kill', npc: 'Boss' }, npcs), ['Boss'])
  assert.deepEqual(questRaidMobs({ kind: 'kill', npc: 'Mook' }, npcs), [])
  assert.deepEqual(questRaidMobs({ kind: 'hand', npc: 'Boss' }, npcs), [])
  assert.deepEqual(questRaidMobs({ kind: 'talk', npc: 'Boss' }, npcs), [])
  assert.deepEqual(questRaidMobs({ kind: 'item', from: 'Boss', how: 'Loot' }, npcs), ['Boss'])
  assert.deepEqual(questRaidMobs({ kind: 'item', from: 'Boss', how: 'Buy' }, npcs), [])
  // a dropper the step's line names counts; one it does not name stays off the mark
  const sources = { shown: [{ name: 'Mook', named: true }, { name: 'Boss', named: true }], total: 2 }
  assert.deepEqual(questRaidMobs({ kind: 'kill', npc: 'Mook', sources }, npcs), ['Boss'])
  assert.deepEqual(questRaidMobs({ kind: 'kill', npc: 'Mook', sources: { shown: [{ name: 'Boss', named: false }], total: 2 } }, npcs), [])
  assert.equal(questRaidShort(undefined), '')
})

// A step of a part the page tags with its own era (owner yes, 2026-12-17): Monk Shackle Quests is bannered Kunark and its
// Steel section `{{Velious Era Inline}}`. The pack puts the tag on the step (scripts/sources/questPartEra.ts), the graph on
// the node, and the panel and the list say it beside the raid mark (QuestEraMark.tsx). Nothing is hidden.
test("Monk Shackle Quests' Steel steps say they are out of era until Velious; the rest say nothing", () => {
  const page = 'Monk Shackle Quests'
  const q = must(CAT, page)
  const evidence = buildQuestEvidence({ held: {}, turnIns: [], loot: [], standings: {}, itemKey: questCountKey })
  const g = buildQuestGraph({ quests: [q], catalog: (p) => CAT.get(p), details: FULL.details, items: FULL.items, npcs: FULL.npcs, inPlan: new Set([page]), progress: { ticks: {}, plan: [page], pins: [] }, evidence, options: { countKey: questCountKey } })
  const nodes = [...g.byKey.values()]
  const steel = nodes.filter((n) => n.era === 'Velious')
  assert.ok(steel.length > 0, 'a Steel step node')
  assert.ok(steel.some((n) => n.npc === 'an iksar slave' || n.npc === 'an Iksar slave'), 'the Veltar hand-in or talk')
  for (const n of steel) {
    assert.equal(questStepOutOfEra(n.era, 'kunark'), true)
    assert.equal(questStepEraLine(n, 'kunark'), `${QUEST_ERA_MARK}: the page marks this part Velious`)
    assert.equal(questStepEraLine(n, 'velious'), '')
  }
  // the Dust to Bronze steps carry no era of their own: no mark, even in classic
  const rest = nodes.filter((n) => n.era === undefined && n.step !== undefined)
  assert.ok(rest.length > 0)
  for (const n of rest) assert.equal(questStepEraLine(n, 'classic'), '')
  // an absent or in-era tag is no verdict
  assert.equal(questStepOutOfEra(undefined, 'classic'), false)
  assert.equal(questStepOutOfEra('Classic', 'classic'), false)
  assert.equal(questStepOutOfEra('Kunark', 'kunark'), false)
})
