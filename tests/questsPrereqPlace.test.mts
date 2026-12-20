// One piece of work stands ONCE in a quest's graph (owner, 2026-12-16, the Monk Epic Quest: "it looks like the short and
// long and checklist are all being duplicated on the monk epic and it's confusing... Replace the dropped purple headband
// quest with the monk headband quest. Replace the red sash of order with monk sash quests ... Also next uses this reward
// makes NO sense here??", then "all the number are duplicated lol"). questPrereqPlace.ts (where a quest to do first
// stands), questFinalReward.ts (what the last step gives), questShortcut.ts (the page's quicker way), the plan's
// stand-ins (questGraphStandIn.ts `giverOf`, questGraph.ts `lendCopy`) and the Next boxes (questNextChain.ts).
// Synthetic fixtures for the rules; the shipped pack as properties and on the Monk Epic.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import questDetailsJson from '../src/renderer/src/data/eqlegends/questDetails.json'
import questItemsJson from '../src/renderer/src/data/eqlegends/questItems.json'
import questNpcsJson from '../src/renderer/src/data/eqlegends/questNpcs.json'
import questsJson from '../src/renderer/src/data/eqlegends/quests.json'
import { buildQuestGraph, must } from '../src/shared/quests/questGraph'
import type { QuestGraph, QuestGraphNode } from '../src/shared/quests/questGraphTypes'
import { questOldSteps } from '../src/shared/quests/questGraphView'
import { questNextAll, questsBefore } from '../src/shared/quests/questNextChain'
import { questCountKey } from '../src/shared/quests/questEvidence'
import { questItemWarning, questPlanItemNeeds } from '../src/shared/quests/questLootWarn'
import { questItemsNeeded } from '../src/shared/quests/questPlan'
import { hydrateQuestPack, type QuestPackFiles } from '../src/shared/quests/questPackCodec'
import { questMakeWords, questNodeTally } from '../src/shared/quests/questTakes'
import { EMPTY_QUEST_EVIDENCE, EMPTY_QUEST_PROGRESS } from '../src/shared/quests/types'
import type { QuestDetail, QuestDetailIndex, QuestItemIndex } from '../src/shared/quests/types'
import type { QuestEntry } from '../src/shared/types'
import { detailWith, entry, step } from './questsGraphFixtures.mts'

// ---- a small epic of the same shape ----------------------------------------------------------------------------------
const EPIC = 'Fist Epic'
const BAND = 'Band Quests'
const ROBE = 'Robe Quest'
const DRAPE = 'Drape Quest'

const epicSteps = [
  step({ id: 'e-get', part: 'Robe', kind: 'get', text: 'Obtain Purple Band via quests.', needs: [{ item: 'Purple Band' }] }),
  step({ id: 'e-needle', part: 'Robe', kind: 'give', text: 'Turn in Purple Band to Qwin', npc: 'Qwin', gives: [{ item: 'Purple Band' }], receives: ['Needle'] }),
  step({ id: 'e-robe', part: 'Robe', kind: 'craft', text: 'Combine Needle and Song: Warsong to make Lost Robe', needs: [{ item: 'Needle' }, { item: 'Song: Warsong' }], receives: ['Lost Robe'] }),
  step({ id: 'e-drape', part: 'Drape', kind: 'give', text: 'Turn in the pipe and Lost Robe to Balt', npc: 'Balt', gives: [{ item: 'Pipe' }, { item: 'Lost Robe' }], receives: ['Fist Drape'] }),
  step({ id: 'e-final', part: 'End', kind: 'give', text: 'Turn in Fist Drape to Kai for Great Fists', npc: 'Kai', gives: [{ item: 'Fist Drape' }], receives: ['Great Fists'] })
]
const bandSteps = [
  step({ id: 'b-white', kind: 'give', text: 'Turn in 4 scalps to Phin', npc: 'Phin', gives: [{ item: 'Scalp', count: 4 }], receives: ['White Band'] }),
  step({ id: 'b-purple', kind: 'give', text: 'Turn in the White Band to Tog', npc: 'Tog', gives: [{ item: 'White Band' }] })
]
const robeSteps = [
  step({ id: 'r-band', part: 'Q', kind: 'get', text: 'Obtain Purple Band', receives: ['Purple Band'] }),
  step({ id: 'r-needle', part: 'Q', kind: 'give', text: 'Turn in the band to Qwin', npc: 'Qwin', gives: [{ item: 'Purple Band' }], receives: ['Needle'] }),
  step({ id: 'r-robe', part: 'T', kind: 'craft', text: 'Tailor the Needle and the Warsong', needs: [{ item: 'Needle' }, { item: 'Warsong' }], receives: ['Lost Robe'] })
]
const drapeSteps = [step({ id: 'd-drape', kind: 'give', text: 'Hand Pipe and Lost Robe to Balt', npc: 'Balt', gives: [{ item: 'Pipe' }, { item: 'Lost Robe' }], receives: ['Fist Drape'] })]

const rewards = (...names: string[]): Pick<QuestEntry, 'rewards'> => ({ rewards: names.map((name) => ({ name })) })
const CAT: Record<string, QuestEntry> = {
  [EPIC]: entry(EPIC, { giver: 'Danl', ...rewards('Lost Robe', 'Fist Drape', 'Great Fists') }),
  [BAND]: entry(BAND, { giver: 'Phin', ...rewards('White Band', 'Purple Band') }),
  [ROBE]: entry(ROBE, { giver: 'Qwin', ...rewards('Lost Robe') }),
  [DRAPE]: entry(DRAPE, { giver: 'Balt', ...rewards('Fist Drape') })
}
const ITEMS: QuestItemIndex = {
  'Purple Band': { sources: [{ kind: 'dropped', from: 'a guildmaster', zone: 'Qeynos' }, { kind: 'questReward', from: BAND }], flags: ['Lore Item'] },
  'Lost Robe': { sources: [{ kind: 'dropped', from: 'Qwin' }, { kind: 'crafted' }, { kind: 'questReward', from: ROBE }], flags: ['Lore Item', 'No Drop'], usedBy: [BAND, DRAPE, EPIC] },
  'Fist Drape': { sources: [{ kind: 'questReward', from: EPIC }, { kind: 'questReward', from: DRAPE }], flags: ['No Drop'], usedBy: [EPIC] },
  'Great Fists': { sources: [{ kind: 'questReward', from: EPIC }], flags: ['No Drop'], usedBy: ['Later Quest'] }
}
const DETAILS: QuestDetailIndex = {
  [EPIC]: detailWith(epicSteps, { prereqQuests: [BAND, ROBE, DRAPE] }),
  [BAND]: detailWith(bandSteps),
  [ROBE]: detailWith(robeSteps, { prereqQuests: [BAND] }),
  [DRAPE]: detailWith(drapeSteps)
}

interface Ask {
  ticks?: Record<string, boolean>
  held?: Record<string, number>
  open?: Record<string, boolean>
  details?: QuestDetailIndex
  catalog?: Record<string, QuestEntry>
  items?: QuestItemIndex
}
function graph(pages: string[], x: Ask = {}): QuestGraph {
  const cat = x.catalog ?? CAT
  return buildQuestGraph({
    quests: pages.map((p) => cat[p] ?? entry(p)),
    catalog: (p) => cat[p],
    details: x.details ?? DETAILS,
    items: x.items ?? ITEMS,
    npcs: {},
    open: x.open ?? {},
    inPlan: new Set(pages.length > 1 ? pages : []),
    progress: { ...EMPTY_QUEST_PROGRESS, ticks: x.ticks ?? {} },
    evidence: { ...EMPTY_QUEST_EVIDENCE, held: x.held ?? {} },
    // where each step stands, every way to the robe drawn (questsOtherWays.test.mts has the one way shown)
    options: { everyWay: true }
  })
}
const countOf = (p: QuestGraphNode, kid: string): number | undefined => p.kidCounts[p.kids.indexOf(kid)]

test('a quest to do first stands where what it gives is used, in place of the item; a drop is the other way', () => {
  const g = graph([EPIC])
  const band = must(g.byKey, `q:${BAND}`)
  assert.equal(band.item, 'Purple Band', 'the band this quest takes, not the page\'s first reward')
  assert.deepEqual(band.parents, ['i:needle'], 'under the hand-in that uses it, not the final one')
  assert.equal(g.byKey.has('i:purple band'), false, 'the item is not drawn beside its quest')
  assert.deepEqual(band.lines, ['Quest for Purple Band', BAND, '▸ or loot a guildmaster'])
  assert.deepEqual(band.sources?.shown.map((s) => s.name), ['a guildmaster'])
})

test('a quest whose steps the page writes out is the step, with its name; it has no box', () => {
  const g = graph([EPIC])
  assert.deepEqual(must(g.byKey, 'i:lost robe').folds, [ROBE])
  assert.deepEqual(must(g.byKey, 'i:fist drape').folds, [DRAPE])
  assert.equal(must(g.byKey, 'i:lost robe').lines[2], `Quest: ${ROBE}`)
  assert.deepEqual(g.nodes.filter((n) => n.kind === 'quest').map((n) => n.key), [`q:${BAND}`])
  assert.deepEqual(must(g.byKey, `r:${EPIC}`).kids, ['i:fist drape'], 'nothing hangs on the final hand-in twice')
})

test('the final step gives what it gives: rewards other steps give or take are on the way', () => {
  const g = graph([EPIC])
  assert.deepEqual(must(g.byKey, `r:${EPIC}`).rewards, ['Great Fists'])
  assert.equal(must(g.byKey, `r:${EPIC}`).lines[1], 'Great Fists')
  // the last hand-in names no reward: it gives the one no other step does
  const b = graph([BAND])
  assert.deepEqual([must(b.byKey, `r:${BAND}`).item, must(b.byKey, `r:${BAND}`).lines[1]], ['Purple Band', 'Purple Band'])
  assert.deepEqual(b.questFinals, { [BAND]: ['Purple Band'] })
})

test('several choices of one last step stay a list (one liquid forged onto any of three weapons)', () => {
  const forge = (w: string) => step({ kind: 'craft', text: `Forge the Liquid with a ${w}`, gives: [{ item: 'Liquid' }, { item: w }], receives: [`Claw ${w}`] })
  const q = entry('Forge Q', { giver: 'Coll', ...rewards('Claw Axe', 'Claw Mace', 'Claw Rapier') })
  const g = graph(['Forge Q'], { catalog: { 'Forge Q': q }, details: { 'Forge Q': { ...detailWith([forge('Axe'), forge('Mace'), forge('Rapier')]), options: true } }, items: {} })
  assert.deepEqual([...g.questFinals['Forge Q']].sort(), ['Claw Axe', 'Claw Mace', 'Claw Rapier'])
  assert.equal(must(g.byKey, 'i:liquid').need, 1)
})

test('a quest ending in a combine ends there, and what it makes, held, is all there is to do', () => {
  const g = graph([ROBE])
  const root = must(g.byKey, `r:${ROBE}`)
  assert.deepEqual([root.kind, root.lines[0], root.npc], ['combine', 'Final: combine', undefined], 'no turn-in to the giver the page never states')
  const held = graph([ROBE], { held: { 'lost robe': 1 } })
  assert.deepEqual(held.nodes.filter((n) => n.state === 'todo' || n.state === 'ready').map((n) => n.key), [])
  assert.equal(must(held.byKey, `r:${ROBE}`).state, 'held', 'held, never "done"')
})

test('COUNTS, a plan of the whole chain: quests leading to the same one item ask it once', () => {
  const g = graph([EPIC, BAND, ROBE, DRAPE])
  for (const n of g.nodes) assert.equal(n.need, n.key === 'i:scalp' ? 4 : 1, n.key)
  assert.deepEqual(g.roots, [`r:${EPIC}`])
  // the epic's robe and the robe quest's are one step, and so are the two spellings of the song under it
  assert.deepEqual(g.nodes.filter((n) => n.item === 'Lost Robe').map((n) => n.key), [`r:${ROBE}`])
  assert.equal(g.nodes.filter((n) => /warsong/i.test(n.item ?? '')).length, 1)
})

test('COUNTS, two quests that each use up their own copy still add up', () => {
  const second = entry('Second Use', { giver: 'Zed', ...rewards('Hat') })
  const cat = { ...CAT, 'Second Use': second }
  const details = { ...DETAILS, 'Second Use': detailWith([step({ kind: 'give', text: 'Give the Purple Band to Zed', npc: 'Zed', gives: [{ item: 'Purple Band' }], receives: ['Hat'] })], { prereqQuests: [BAND] }) }
  const g = graph([EPIC, BAND, 'Second Use'], { catalog: cat, details })
  assert.equal(must(g.byKey, `r:${BAND}`).need, 2, 'one band to Qwin, one to Zed')
  assert.equal(must(g.byKey, 'i:scalp').need, 8)
})

test('COUNTS, a quest only named to be done first is done once, however many name it', () => {
  const a = entry('A', { giver: 'X', ...rewards('Ra') })
  const b = entry('B', { giver: 'Y', ...rewards('Rb') })
  const d = (npc: string, r: string): QuestDetail => detailWith([step({ kind: 'give', text: `Give a stone to ${npc}`, npc, gives: [{ item: 'Stone' }], receives: [r] })], { prereqQuests: [BAND] })
  const g = graph(['A', 'B', BAND], { catalog: { ...CAT, A: a, B: b }, details: { ...DETAILS, A: d('X', 'Ra'), B: d('Y', 'Rb') } })
  assert.equal(must(g.byKey, `r:${BAND}`).need, 1)
  assert.equal(must(g.byKey, 'i:stone').need, 2, 'the stones each is handed are two')
})

test('COUNTS, opening or closing a box never changes one', () => {
  const shut = graph([EPIC])
  const open = graph([EPIC], { open: { [`q:${BAND}`]: true, [`q:${ROBE}`]: true, [`q:${DRAPE}`]: true } })
  for (const n of shut.nodes) assert.equal(must(open.byKey, n.key).need, n.need, n.key)
  assert.equal(must(open.byKey, 'i:scalp').need, 4)
  assert.equal(open.nodes.some((n) => n.key === `r:${ROBE}`), false, 'an old mark of a box that is no more opens nothing')
})

test('TICKS made on the old boxes and items still mark the step they became, and none is an Old step', () => {
  const ticks = { [`${EPIC}|i:purple band`]: true, [`${EPIC}|q:${ROBE}`]: true, [`${ROBE}|i:lost robe`]: true }
  const g = graph([EPIC], { ticks })
  assert.equal(must(g.byKey, `q:${BAND}`).state, 'done')
  assert.equal(must(g.byKey, 'i:lost robe').state, 'done')
  assert.deepEqual(questOldSteps({ ...EMPTY_QUEST_PROGRESS, ticks }, g, [EPIC]), [])
  assert.equal(must(graph([ROBE], { ticks }).byKey, `r:${ROBE}`).state, 'done', 'the combine the robe quest now ends in')
  const plan = graph([EPIC, BAND, ROBE, DRAPE], { ticks })
  assert.equal(must(plan.byKey, `r:${BAND}`).state, 'done')
  assert.deepEqual(questOldSteps({ ...EMPTY_QUEST_PROGRESS, ticks }, plan, [EPIC, BAND, ROBE, DRAPE]), [])
})

test('"Kill A or B and loot X OR perform the following": the kill stands beside the written steps, never holding them back', () => {
  const part = 'Kill Zeph or Qwin and loot Lost Robe OR perform the following sub-quest'
  const details = { ...DETAILS, [EPIC]: detailWith(epicSteps.map((s) => (s.part === 'Robe' ? { ...s, part } : s)), { prereqQuests: [BAND, ROBE, DRAPE] }) }
  const g = graph([EPIC], { details })
  const or = g.nodes.find((n) => n.shortcut === true)
  assert.ok(or)
  assert.deepEqual([or.key, or.lines[0], or.item, or.parents], [`s:${EPIC}:e-get~or`, 'Kill Zeph · 1 more', 'Lost Robe', ['i:fist drape']])
  const drape = must(g.byKey, 'i:fist drape')
  assert.deepEqual([countOf(drape, 'i:lost robe'), countOf(drape, or.key)], [1, 0], 'one robe, from either')
  assert.equal(must(g.byKey, 'i:lost robe').need, 1)
  // the robe looted: nothing under the sub-quest is missing
  const held = graph([EPIC], { details, held: { 'lost robe': 1 } })
  for (const k of ['i:lost robe', 'i:needle', `q:${BAND}`, or.key]) assert.ok(['held', 'done'].includes(must(held.byKey, k).state), k)
  // and in the plan, where the robe quest's own step stands in
  assert.ok(graph([EPIC, ROBE], { details }).byKey.has(or.key))
})

test('NEXT: only a quest that takes in what this one ends in; never one that comes before it, nor one that only names it', () => {
  const later = entry('Later Quest', { requiredItems: ['Great Fists'] })
  const mentions = entry('Mentions', { requiredItems: ['Great Fists'] })
  const byPage = new Map([...Object.values(CAT), later, mentions].map((q) => [q.page, q]))
  const items = { ...ITEMS, 'Great Fists': { ...ITEMS['Great Fists'], usedBy: ['Later Quest', 'Mentions'] } }
  const details = { ...DETAILS, 'Later Quest': detailWith([], { handIns: [{ item: 'Great Fists' }] }), Mentions: detailWith([], { handIns: [{ item: 'Rock' }] }) }
  const g = graph([EPIC])
  const x = { sources: [must(byPage, EPIC)], roots: g.questRoots, items, quests: [...byPage.values()], details, byPage, skip: new Set<string>(), outOfEra: () => false }
  assert.deepEqual(questNextAll({ ...x, finals: g.questFinals, before: questsBefore(g) }).map((l) => l.page), ['Later Quest'])
  const r = graph([ROBE])
  assert.deepEqual(questNextAll({ ...x, sources: [must(byPage, ROBE)], roots: r.questRoots, finals: r.questFinals, before: questsBefore(r) }).map((l) => l.page), [DRAPE, EPIC], 'the robe leads on; the band quest that only names it does not')
})

test('one count on a node, and the name keeps its room', () => {
  const takes = [1, 2, 3].map((i) => ({ key: String(i), label: String(i), done: true, away: 'personalDepot' as const }))
  const n = { takes, state: 'todo' as const, need: 2, have: 0 }
  assert.deepEqual(questNodeTally(n, { name: 'Orange Headband', have: '0 / 2', need: '×2' }), { text: '0 of 3', inHand: true })
  assert.deepEqual(questNodeTally({ ...n, takes: takes.map((t) => ({ ...t, away: undefined })) }, { name: 'Robe', have: '', need: '' }), { text: '3 of 3 in hand', inHand: true })
  assert.equal(questMakeWords(n), 'make 2')
  assert.equal(questMakeWords({ ...n, have: 1 }), 'make 2, 1 held')
  assert.equal(questMakeWords({ ...n, need: 1 }), '')
  assert.deepEqual(questNodeTally({ state: 'todo' }, { name: 'Scalp', have: '2 / 4', need: '×4' }), { text: '2 / 4', inHand: false })
})

// ---- the shipped pack --------------------------------------------------------------------------------------------------
const FILES = { details: questDetailsJson, items: questItemsJson, npcs: questNpcsJson, quests: (questsJson as { quests: QuestEntry[] }).quests } as unknown as QuestPackFiles
const REAL = hydrateQuestPack(FILES)
const ENTRIES = (questsJson as { quests: QuestEntry[] }).quests
const BY = new Map(ENTRIES.map((q) => [q.page, q]))
const real = (pages: string[], open: Record<string, boolean> = {}, held: Record<string, number> = {}): QuestGraph =>
  buildQuestGraph({ quests: pages.map((p) => must(BY, p)), catalog: (p) => BY.get(p), details: REAL.details, items: REAL.items, npcs: REAL.npcs, open, inPlan: new Set(pages.length > 1 ? pages : []), evidence: { ...EMPTY_QUEST_EVIDENCE, held }, options: { everyWay: true } })
const MONK = 'Monk Epic Quest'
const CHAIN = ['Monk Headband Quests', 'Monk Sash Quests', 'Monks of The Whistling Fist', 'The Lost Circle']

test('the Monk Epic Quest: each of its four quests once, where it is used, and the last box is the Celestial Fists', () => {
  const g = real([MONK])
  assert.deepEqual(must(g.byKey, 'q:Monk Headband Quests').parents, ['i:needle of the void'])
  assert.deepEqual(must(g.byKey, 'q:Monk Sash Quests').parents, ['i:rare robe pattern'])
  assert.deepEqual(must(g.byKey, 'i:robe of the lost circle').folds, ['Monks of The Whistling Fist'])
  assert.deepEqual(must(g.byKey, 'i:robe of the whistling fists').folds, ['The Lost Circle'])
  assert.equal(must(g.byKey, `r:${MONK}`).lines[1], 'Celestial Fists')
  assert.equal(must(g.byKey, 'q:Monk Headband Quests').lines[0], 'Quest for Purple Headband')
  for (const n of g.nodes) assert.equal(n.need, 1, n.key)
})

test('the Monk Epic Quest with its boxes open, and the plan of the whole chain: one set of everything', () => {
  for (const g of [real([MONK], Object.fromEntries(CHAIN.map((p) => [`q:${p}`, true]))), real([MONK, ...CHAIN])]) {
    assert.deepEqual(
      ['i:gnoll pup scalp', 'i:putrid rib bone', 'i:head of shen', 'i:shadow silk', 'i:spell: gather shadows'].map((k) => must(g.byKey, k).need),
      [4, 3, 1, 1, 1]
    )
    assert.equal(must(g.byKey, 'r:Monk Headband Quests').lines[1], 'Purple Headband')
    assert.equal(g.nodes.filter((n) => n.item === 'Robe of the Lost Circle' && n.shortcut !== true).length, 1)
  }
})

test('the Monk Epic Quest: the robe in the bags (looted from Brother Zephyl) leaves nothing of its sub-quest to do', () => {
  const g = real([MONK], {}, { 'robe of the lost circle': 1 })
  const under = (k: string): string[] => [k, ...must(g.byKey, k).kids.flatMap(under)]
  for (const k of under('i:robe of the lost circle')) assert.ok(!['todo', 'ready'].includes(must(g.byKey, k).state), k)
})

test('TICKS, the two Metal Pipes: the epic\'s tick on the iksar betrayer\'s pipe stays on his, in the plan too', () => {
  const ticks = { [`${MONK}|i:a metal pipe`]: true }
  const g = buildQuestGraph({ quests: [MONK, ...CHAIN].map((p) => must(BY, p)), catalog: (p) => BY.get(p), details: REAL.details, items: REAL.items, npcs: REAL.npcs, inPlan: new Set([MONK, ...CHAIN]), progress: { ...EMPTY_QUEST_PROGRESS, ticks }, options: { everyWay: true } })
  assert.deepEqual([must(g.byKey, 'i:metal pipe'), must(g.byKey, 'i:a metal pipe')].map((n) => [n.npc, n.state]), [['an iksar betrayer', 'done'], ['a drolvarg pawbuster', 'todo']])
})

test('THE KEEP LINE and every reader of a plan\'s needs: 4 scalps for one headband, 4 of 4 when they are all there, a fifth says nothing', () => {
  // owner, 2026-12-16, in game with the epic's quests planned: "Keep: Gnoll Pup Scalp, 4 of 8 (since export)"
  const plan = [MONK, ...CHAIN]
  const needs = (scalps: number) => questPlanItemNeeds(real(plan, {}, { 'gnoll pup scalp': scalps }), plan, REAL.items, questCountKey)
  const loot = (scalps: number): string | undefined =>
    questItemWarning({ kind: 'looted', item: 'Gnoll Pup Scalp', count: 1 }, needs(scalps).get('gnoll pup scalp'), { sinceExport: true })?.short
  assert.equal(loot(3), 'Keep: Gnoll Pup Scalp, 3 of 4 (since export)')
  assert.equal(loot(4), 'Keep: Gnoll Pup Scalp, 4 of 4 (since export)')
  assert.equal(loot(5), undefined)
  const all = needs(0)
  for (const item of ['putrid rib bone', 'head of shen', 'robe of the lost circle', 'shadow silk', 'the idol']) assert.equal(all.get(item)?.need, item === 'putrid rib bone' ? 3 : 1, item)
  assert.equal(questItemsNeeded(real(plan), plan, REAL.items).find((r) => r.item === 'Gnoll Pup Scalp')?.need, 4, 'the table reads the same sum')
})

test('the epic alone in the plan still keeps the headband and the sash, from their quests', () => {
  const g = real([MONK])
  const needs = questPlanItemNeeds(g, [MONK], REAL.items, questCountKey)
  assert.deepEqual(['purple headband', 'red sash of order'].map((k) => needs.get(k)?.need), [1, 1])
  assert.equal(questItemsNeeded(g, [MONK], REAL.items).find((r) => r.item === 'Purple Headband')?.where, 'Quest: Monk Headband Quests')
  assert.equal(needs.get('robe of the lost circle')?.need, 1, 'the kill beside the combine is no second robe')
})

test('the whole pack: no quest has two places in one graph, and a box opened brings no count up', () => {
  for (const q of ENTRIES) {
    const g = real([q.page])
    const folds = g.nodes.flatMap((n) => n.folds ?? [])
    const boxes = g.nodes.flatMap((n) => (n.kind === 'quest' && n.quest !== undefined ? [n.quest] : []))
    assert.equal(new Set([...folds, ...boxes]).size, folds.length + boxes.length, q.page)
    if (boxes.length === 0) continue
    const open = real([q.page], Object.fromEntries(boxes.map((p) => [`q:${p}`, true])))
    for (const n of g.nodes) if (n.kind === 'quest' || n.kind === 'hand') assert.equal(must(open.byKey, n.key).need, n.need, `${q.page}: ${n.key}`)
  }
})

test('the robe the Monk quests lead to is no hand-in of theirs: the catalog no longer says they take it', () => {
  for (const p of ['Monk Headband Quests', 'Monk Sash Quests']) assert.equal(must(BY, p).requiredItems?.includes('Robe of the Lost Circle'), false, p)
  assert.equal(REAL.items['Robe of the Lost Circle']?.usedBy?.includes('Monk Headband Quests'), false)
})
