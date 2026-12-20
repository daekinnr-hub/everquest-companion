// A loose step is chained to the next step of its part that shares its NPC or an item (questStepTree.ts `chainLoose`),
// but never to a step the page words as another way ("OR Kill Kazen Fecae"): an alternative is a sibling, not a step
// after it (bug hunt 2026-12-11, A2). Necromancer Epic: "OPTIONAL: Give the Symbol of Testing to Kazen Fecae" hung under
// "OR Kill Kazen Fecae", so the whole Testing -> Serpent -> Apprentice chain was reachable only through the OR line.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import questDetailsJson from '../src/renderer/src/data/eqlegends/questDetails.json'
import questItemsJson from '../src/renderer/src/data/eqlegends/questItems.json'
import questNpcsJson from '../src/renderer/src/data/eqlegends/questNpcs.json'
import questsJson from '../src/renderer/src/data/eqlegends/quests.json'
import { buildQuestGraph, must } from '../src/shared/quests/questGraph'
import { buildQuestEvidence, questCountKey } from '../src/shared/quests/questEvidence'
import { hydrateQuestPack, type QuestPackFiles } from '../src/shared/quests/questPackCodec'
import { questWordedOtherWay } from '../src/shared/quests/questSameItem'
import type { QuestEntry } from '../src/shared/types'

const REAL: QuestPackFiles = { details: questDetailsJson as never, items: questItemsJson as never, npcs: questNpcsJson as never, quests: questsJson.quests }
const FULL = hydrateQuestPack(REAL)
const CAT = new Map<string, QuestEntry>(REAL.quests.map((x) => [x.page, x as QuestEntry]))
const PAGE = 'Necromancer Epic Quest'

// The page's Checklist dropped its OR line on 2026-12-15 (rev 207020, the newest edit), so the case is kept as the
// pack drew it at rev 204316: the committed record, frozen in tests/fixtures/quests/necromancer-epic-204316.detail.json.
// The test pins the chaining rule, not the live page.
const FROZEN = hydrateQuestPack({ ...REAL, details: JSON.parse(readFileSync(new URL('./fixtures/quests/necromancer-epic-204316.detail.json', import.meta.url), 'utf8')) as never })

function graphOf(page: string, pack = FULL) {
  const evidence = buildQuestEvidence({ held: {}, turnIns: [], loot: [], standings: {}, itemKey: questCountKey })
  return buildQuestGraph({ quests: [must(CAT, page)], catalog: (p) => CAT.get(p), details: pack.details, items: pack.items, npcs: pack.npcs, inPlan: new Set([page]), progress: { ticks: {}, plan: [page], pins: [] }, evidence, options: { countKey: questCountKey, everyWay: true } })
}

test('questWordedOtherWay: "OR ..." and "Alternate ..." lines are other ways, plain and OPTIONAL lines are not', () => {
  assert.equal(questWordedOtherWay("OR Kill Kazen Fecae (see Kazen's page for more info on the fight)"), true)
  assert.equal(questWordedOtherWay('Alternate: kill Tektite'), true)
  assert.equal(questWordedOtherWay('OPTIONAL: Give the Symbol of Testing to Kazen Fecae'), false)
  assert.equal(questWordedOtherWay('Kill a failed apprentice'), false)
})

test('Necromancer Epic Quest (rev 204316, frozen): the Symbol of Testing chain is not hung under "OR Kill Kazen Fecae"', () => {
  const g = graphOf(PAGE, FROZEN)
  const orKill = g.nodes.find((n) => (n.text ?? '').startsWith('OR Kill Kazen Fecae'))
  assert.ok(orKill, 'the OR line is drawn')
  const under = new Set<string>()
  const walk = (k: string): void => {
    if (under.has(k)) return
    under.add(k)
    for (const c of must(g.byKey, k).kids) walk(c)
  }
  for (const c of orKill.kids) walk(c)
  for (const k of ['i:symbol of testing', 'i:symbol of the serpent', 'i:symbol of the apprentice']) assert.ok(!under.has(k), `${k} is not under the OR line`)
  // the two ways stay siblings: whatever waits on the OR line also waits on the optional hand-in
  const give = g.nodes.find((n) => (n.text ?? '').startsWith('OPTIONAL: Give the Symbol of Testing'))
  assert.ok(give, 'the optional hand-in is drawn')
  assert.ok(!orKill.kids.some((k) => k.startsWith(give.key)), 'the OR line does not wait on the optional hand-in or its talk')
})
