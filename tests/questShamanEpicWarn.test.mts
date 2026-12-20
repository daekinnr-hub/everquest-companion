// The quest item warning did not fire for two Shaman Epic Quest (pageId 15208) items the owner offered a merchant
// (2026-12-10, his live log):
//   [Thu Dec 10 19:46:13 2026] Klok Koglin told you, 'I'll give you absolutely nothing for the Small Gem.'
//   [Thu Dec 10 19:46:19 2026] Klok Koglin told you, 'I'll give you absolutely nothing for the Broken Arrow.'
// Two causes, each pinned here on the shipped data and his plan and ticks (his progress store, read 2026-12-10):
//  1. THE NAMES. The game's are "Small Gem" (id 1667) and "Broken Arrow" (id 1680), his inventory export's; the page's
//     are "A Small Gem" and "A Broken Arrow", items with no record under either spelling (`noPage`). questCountKey keeps
//     a leading article (A Ruby and Ruby are two items), so neither the warning nor the step boxes met the game's
//     names. A no-record name leading with an article now answers to the game's spelling without it
//     (questItemSpelling.ts, questLootWarn.ts `questItemAliases`), and the evidence the tab reads files the game's
//     copies under the quest's key too (questEvidenceAlias.ts).
//     Since the 2026-12-11 delta the wiki has a "Small Gem" item page, and the pack resolves "A Small Gem" to it
//     (`page`, its record); the game spelling now comes from that record, the warning and the boxes meet it the same.
//     "A Broken Arrow" still has no record and keeps the article rule.
//  2. A TICKED GET STEP. He ticked "Talk to Abe the Abandoned", the arrow's own step: questPlanItemNeeds left every
//     done node out, though the step that takes the arrow was still open. An item now stays protected while a step
//     that takes it is not done; ticking that step ends it.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import questDetailsJson from '../src/renderer/src/data/eqlegends/questDetails.json'
import questItemsJson from '../src/renderer/src/data/eqlegends/questItems.json'
import questNpcsJson from '../src/renderer/src/data/eqlegends/questNpcs.json'
import questsJson from '../src/renderer/src/data/eqlegends/quests.json'
import { buildQuestGraph, must } from '../src/shared/quests/questGraph'
import { buildQuestEvidence, questCountKey } from '../src/shared/quests/questEvidence'
import { questEvidenceAliased } from '../src/shared/quests/questEvidenceAlias'
import { itemNeedOf, NO_EPIC_KEEP } from '../src/shared/quests/questEpicKeep'
import { parseMerchantLine } from '../src/shared/quests/questLootLines'
import { questItemAliases, questItemWarning, questPlanItemNeeds } from '../src/shared/quests/questLootWarn'
import { questArticleSpelling, questItemGameSpelling } from '../src/shared/quests/questItemSpelling'
import { hydrateQuestPack, type QuestPackFiles } from '../src/shared/quests/questPackCodec'
import { decodeQuestProgress, questIdMaps } from '../src/shared/quests/questProgressKeys'
import type { QuestEvidence, QuestProgressState } from '../src/shared/quests/types'
import type { QuestEntry } from '../src/shared/types'

const REAL: QuestPackFiles = { details: questDetailsJson as never, items: questItemsJson as never, npcs: questNpcsJson as never, quests: questsJson.quests }
const FULL = hydrateQuestPack(REAL)
const CAT = new Map<string, QuestEntry>(REAL.quests.map((x) => [x.page, x as QuestEntry]))
const ALIASES = questItemAliases(FULL.items, questCountKey)
const SHAMAN = 'Shaman Epic Quest'

/** His stored plan and the Shaman Epic's ticks, page ids and all (everquest-companion-progress.json, 2026-12-10). */
const STORED: QuestProgressState = {
  plan: ['#15208', '#15380', '#15741', '#15154', '#15168'],
  pins: [],
  ticks: { '#15208|i:opaque gem': true, '#15208|s:~:931fa621': true, '#15208|s:~:931fa621~after3': true, '#15208|s:~:931fa621~after6': true, '#15208|i:a broken arrow': true }
}
const PROGRESS = decodeQuestProgress(STORED, questIdMaps(FULL.details).idToTitle)

/** His inventory export holds one of each, under the game's names. */
const EXPORT_HELD = { [questCountKey('Small Gem')]: 1, [questCountKey('Broken Arrow')]: 1 }
const RAW = buildQuestEvidence({ held: EXPORT_HELD, heldFrom: { 'small gem': 'inventory', 'broken arrow': 'inventory' }, turnIns: [], loot: [], standings: {}, itemKey: questCountKey })
/** The evidence as the tab and the item warning read it (quests/questProgressSeam.ts `questTabEvidenceOf`). */
const FOLDED = questEvidenceAliased(RAW, ALIASES)

function planGraph(o: { combine: boolean; ticks?: Record<string, boolean>; evidence?: QuestEvidence }) {
  const progress = { ...PROGRESS, ticks: { ...PROGRESS.ticks, ...o.ticks } }
  const quests = progress.plan.map((p) => must(CAT, p))
  return buildQuestGraph({ quests, catalog: (p) => CAT.get(p), details: FULL.details, items: FULL.items, npcs: FULL.npcs, inPlan: new Set(progress.plan), progress, evidence: o.evidence ?? FOLDED, options: { countKey: questCountKey, combineYields: o.combine } })
}

/** What the item warning raises for a merchant's offer line, as QuestItemWatcher.tsx `needsFor` and `warn` judge it. */
function offerWarning(line: string, g: ReturnType<typeof planGraph>, ev: QuestEvidence = FOLDED) {
  const offer = parseMerchantLine(line)
  assert.equal(offer?.kind, 'offer', line)
  const needs = questPlanItemNeeds(g, PROGRESS.plan, FULL.items, questCountKey)
  return questItemWarning({ kind: 'offered', item: offer.item, merchant: offer.merchant }, itemNeedOf(offer.item, needs, NO_EPIC_KEEP, { aliases: ALIASES, held: ev.held }))
}

const GEM_LINE = "[Thu Dec 10 19:46:13 2026] Klok Koglin told you, 'I'll give you absolutely nothing for the Small Gem.'"
const ARROW_LINE = "[Thu Dec 10 19:46:19 2026] Klok Koglin told you, 'I'll give you absolutely nothing for the Broken Arrow.'"

test('cause 1: the page writes A Small Gem / A Broken Arrow, the game Small Gem / Broken Arrow, and the counting key keeps the article', () => {
  assert.notEqual(questCountKey('A Small Gem'), questCountKey('Small Gem'))
  assert.notEqual(questCountKey('A Broken Arrow'), questCountKey('Broken Arrow'))
  for (const name of ['A Small Gem', 'A Broken Arrow']) assert.equal(FULL.items[name.slice(2)], undefined, `${name}: no quest item under the bare name`)
  // the arrow: no record under either spelling
  assert.equal(must(new Map(Object.entries(FULL.items)), 'A Broken Arrow').noPage, true)
  // the gem: since the 2026-12-11 delta the wiki's "Small Gem" item page is its record
  const gem = must(new Map(Object.entries(FULL.items)), 'A Small Gem')
  assert.equal(gem.noPage, undefined)
  assert.equal(gem.page, 'Small Gem')
})

test('a no-record name leading with an article answers to the game spelling without it; a name with a record keeps its own', () => {
  assert.equal(questArticleSpelling('A Broken Arrow', must(new Map(Object.entries(FULL.items)), 'A Broken Arrow')), 'Broken Arrow')
  assert.equal(questArticleSpelling('A Small Gem', { noPage: true }), 'Small Gem', 'the gem before its item page')
  // the gem has a record now (the item page the pack found): the article rule leaves it, its page gives the game's name
  const gem = must(new Map(Object.entries(FULL.items)), 'A Small Gem')
  assert.equal(questArticleSpelling('A Small Gem', gem), undefined)
  assert.equal(questItemGameSpelling('A Small Gem', gem), 'Small Gem')
  assert.equal(questItemGameSpelling('A Broken Arrow', must(new Map(Object.entries(FULL.items)), 'A Broken Arrow')), 'Broken Arrow')
  // either route, the warning's alias map meets both game spellings
  assert.deepEqual(ALIASES.get('small gem'), ['a small gem'])
  assert.deepEqual(ALIASES.get('broken arrow'), ['a broken arrow'])
  // not a global strip: A Ruby and Ruby, A Shovel and Shovel are two records each (the Gear tab's rows)
  for (const name of ['A Ruby', 'A Shovel']) {
    assert.equal(questArticleSpelling(name, must(new Map(Object.entries(FULL.items)), name)), undefined, name)
    assert.ok(!(ALIASES.get(questCountKey(name.slice(2))) ?? []).includes(questCountKey(name)), name)
  }
  assert.equal(questArticleSpelling('Small Gem', { noPage: true }), undefined, 'no article, nothing to take off')
  assert.equal(questArticleSpelling('An Ornate Bottle', { noPage: true }), 'Ornate Bottle')
  assert.equal(questArticleSpelling('the message', { noPage: true }), 'message')
})

for (const combine of [false, true]) {
  const mode = combine ? 'combined' : 'split'

  test(`his plan (${mode}): the merchant's offers for the Small Gem and the Broken Arrow each raise the offer warning`, () => {
    const g = planGraph({ combine })
    const gem = offerWarning(GEM_LINE, g)
    assert.equal(gem?.signal, 'questItemOffer')
    assert.equal(gem?.text, `A Small Gem is needed for ${SHAMAN} (you have 1 of 1)`)
    const arrow = offerWarning(ARROW_LINE, g)
    assert.equal(arrow?.signal, 'questItemOffer')
    assert.equal(arrow?.text, `A Broken Arrow is needed for ${SHAMAN} (you have 1 of 1)`)
  })

  test(`his plan (${mode}): the ticked arrow node is done, and the arrow still warns while the step that takes it is open`, () => {
    const g = planGraph({ combine })
    const arrow = must(g.byKey, 'i:a broken arrow')
    assert.equal(arrow.state, 'done')
    assert.equal(arrow.why, 'tick')
    const taker = must(g.byKey, 'i:a small gem')
    assert.notEqual(taker.state, 'done')
    assert.ok(arrow.parents.includes(taker.key) && taker.kidCounts[taker.kids.indexOf(arrow.key)] > 0, 'the greater spirit step takes the arrow')
    const needs = questPlanItemNeeds(g, PROGRESS.plan, FULL.items, questCountKey)
    assert.deepEqual(needs.get('a broken arrow'), { item: 'A Broken Arrow', need: 1, have: 1, quests: [SHAMAN] }, 'counts as before: need and have')
    assert.equal(offerWarning(ARROW_LINE, g)?.signal, 'questItemOffer')
  })

  test(`his plan (${mode}): ticking the step that takes the arrow done ends its protection; the gem it yields stays protected`, () => {
    const g = planGraph({ combine, ticks: { [`${SHAMAN}|i:a small gem`]: true } })
    assert.equal(must(g.byKey, 'i:a small gem').state, 'done')
    const needs = questPlanItemNeeds(g, PROGRESS.plan, FULL.items, questCountKey)
    assert.equal(needs.get('a broken arrow'), undefined)
    assert.equal(offerWarning(ARROW_LINE, g), null)
    // the gem's own step is ticked now, but the wandering spirit's hand-in that takes it is not
    assert.equal(needs.get('a small gem')?.need, 1)
    assert.equal(offerWarning(GEM_LINE, g)?.signal, 'questItemOffer')
  })

  test(`his plan (${mode}): the step boxes count the export's Small Gem and Broken Arrow, as the warning does`, () => {
    const raw = planGraph({ combine, evidence: RAW })
    assert.equal(must(raw.byKey, 'i:a small gem').have, 0, 'before: the game spelling was not read')
    const g = planGraph({ combine })
    const gem = must(g.byKey, 'i:a small gem')
    assert.equal(gem.have, 1)
    assert.equal(gem.state, 'held')
    assert.equal(gem.evidence?.source, 'inventory')
    assert.equal(must(g.byKey, 'i:a broken arrow').have, 1)
  })
}

test("the evidence fold: the game spelling's count, witness, newest loot, export count and storages also under the quest key", () => {
  const aliases = new Map([['small gem', ['a small gem']]])
  const where = new Map([
    ['small gem', [{ storage: 'bank' as const, count: 1, at: 5 }]],
    ['a small gem', [{ storage: 'bank' as const, count: 1, at: 9 }]]
  ])
  const ev: QuestEvidence = {
    held: { 'small gem': 1, 'a small gem': 1, 'bat wing': 2 },
    heldFrom: { 'small gem': 'loot', 'a small gem': 'inventory' },
    handIns: [],
    looted: { 'small gem': { ts: 20, count: 2, zone: 'Oggok' }, 'a small gem': { ts: 10, count: 1 } },
    standings: {},
    inventory: { counted: true, counts: { 'small gem': 1 }, where }
  }
  const out = questEvidenceAliased(ev, aliases)
  assert.deepEqual(out.held, { 'small gem': 1, 'a small gem': 2, 'bat wing': 2 }, 'the two spellings summed; the game key keeps its own')
  assert.equal(out.heldFrom?.['a small gem'], 'loot', 'the log stands behind the sum when it stands behind either')
  assert.deepEqual(out.looted['a small gem'], { ts: 20, count: 3, zone: 'Oggok' }, 'the newest loot, both counts')
  assert.equal(out.inventory?.counts['a small gem'], 1)
  assert.deepEqual(out.inventory?.where?.get('a small gem'), [{ storage: 'bank', count: 2, at: 9 }])
  assert.equal(out.handIns, ev.handIns, 'hand-ins keep their identity')
  assert.equal(questEvidenceAliased(ev, aliases), out, 'one answer per evidence and alias map')
  // the storages index keeps its identity across evidence objects that share it (the graph's reuse compares it so)
  assert.equal(questEvidenceAliased({ ...ev, held: { ...ev.held } }, aliases).inventory?.where, out.inventory?.where)
  const none: QuestEvidence = { held: { 'bat wing': 2 }, handIns: [], looted: {}, standings: {} }
  assert.equal(questEvidenceAliased(none, aliases), none, 'no game spelling in it: the evidence itself')
})
