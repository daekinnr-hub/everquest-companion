// QUESTS GRAPH VIEW — what the "What to do" section reads off a graph (src/shared/quests/questGraphView.ts)
// and the node panel's "From your log" line and Done switch (questNodeLog.ts).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildQuestGraph } from '../src/shared/quests/questGraph'
import { layoutQuestGraph } from '../src/shared/quests/questLayout'
import {
  mixHex,
  nodeMoreText,
  oldStepLabel,
  planDots,
  questNodeName,
  questNodeTitle,
  questOldSteps,
  questPlanEntries,
  questStepCount,
  questStepOrder,
  questTabOrder,
  questTree,
  questUsedBy,
  questViewMode,
  readQuestGraphState,
  splitCount,
  zoneTintIndex,
  type QuestTreeItem
} from '../src/shared/quests/questGraphView'
import { questHandToggle } from '../src/shared/quests/questEarlier'
import { questDoneSwitch, questNodeLog } from '../src/shared/quests/questNodeLog'
import { nodeTickKeys, nodeTickOf } from '../src/shared/quests/questProgressStore'
import type { QuestGraphNode } from '../src/shared/quests/questGraphTypes'
import type { QuestEvidence } from '../src/shared/quests/types'
import { FIERY, RZ, TORRID, ZIMEL, catalog, detailWith, details, entry, fiery, input, items, step, torrid, zimel } from './questsGraphFixtures.mts'
import questDetailsJson from '../src/renderer/src/data/eqlegends/questDetails.json'
import questItemsJson from '../src/renderer/src/data/eqlegends/questItems.json'
import questNpcsJson from '../src/renderer/src/data/eqlegends/questNpcs.json'
import questsJson from '../src/renderer/src/data/eqlegends/quests.json'
import { buildQuestEvidence, questCountKey } from '../src/shared/quests/questEvidence'
import { hydrateQuestPack, type QuestPackFiles } from '../src/shared/quests/questPackCodec'
import type { QuestEntry } from '../src/shared/types'

const ev = (o: Partial<QuestEvidence>): QuestEvidence => ({ held: {}, handIns: [], looted: {}, standings: {}, ...o })

const flat = (items: readonly QuestTreeItem[]): QuestTreeItem[] => items.flatMap((i) => [i, ...flat(i.kids)])

test('page state reads back defensively and folds a node open or shut', () => {
  assert.deepEqual(readQuestGraphState({}), { open: {}, shut: {}, zones: false })
  assert.deepEqual(readQuestGraphState({ open: { a: true, b: false, c: 'yes' }, mode: 'list', zones: true, hideDone: true }), { open: { a: true }, shut: {}, mode: 'list', zones: true }, 'Hide complete is app-wide now, never page state')
  assert.deepEqual(readQuestGraphState({ open: [1], mode: 'grid', zones: 1 }), { open: {}, shut: {}, zones: false })
  assert.deepEqual(questHandToggle({ open: { a: true }, shut: {} }, 'b', false), { open: { a: true, b: true }, shut: {} })
  assert.deepEqual(questHandToggle({ open: { a: true, b: true }, shut: {} }, 'a', true), { open: { b: true }, shut: {} })
})

test('view mode: list only on a phone, list by default when narrow, the saved pick otherwise', () => {
  assert.deepEqual(questViewMode('graph', 480), { mode: 'list', graphAllowed: false })
  assert.deepEqual(questViewMode(undefined, 700), { mode: 'list', graphAllowed: true })
  assert.deepEqual(questViewMode('graph', 700), { mode: 'graph', graphAllowed: true })
  assert.deepEqual(questViewMode(undefined, 1200), { mode: 'graph', graphAllowed: true })
  assert.deepEqual(questViewMode('list', 1200), { mode: 'list', graphAllowed: true })
  // not measured yet: the wide default, never the phone's
  assert.equal(questViewMode(undefined, 0).graphAllowed, true)
})

test('view mode: the Tree (the List until issue #40) is a pick of its own, kept on a phone; the graph is not', () => {
  assert.deepEqual(readQuestGraphState({ mode: 'tree' }), { open: {}, shut: {}, mode: 'tree', zones: false })
  assert.deepEqual(questViewMode('tree', 1200), { mode: 'tree', graphAllowed: true })
  assert.deepEqual(questViewMode('tree', 480), { mode: 'tree', graphAllowed: false })
  assert.deepEqual(questViewMode('list', 480), { mode: 'list', graphAllowed: false })
})

test('view mode: Graph and List are the only views; a guide pick saved before the guide moved to the side panel is no pick', () => {
  // owner, 2026-12-05: "Guide needs to be optional ... just not the primary thing" (it opens in the side panel)
  assert.deepEqual(readQuestGraphState({ mode: 'guide' }), { open: {}, shut: {}, zones: false })
  assert.deepEqual(questViewMode(readQuestGraphState({ mode: 'guide' }).mode, 1200), { mode: 'graph', graphAllowed: true })
  assert.deepEqual(questViewMode(readQuestGraphState({ mode: 'guide' }).mode, 700), { mode: 'list', graphAllowed: true })
})

test('steps done counts every node neither todo nor ready', () => {
  const g = buildQuestGraph(input([zimel], { evidence: ev({ handIns: [{ ts: 1, npc: 'tykar renlin', item: "drom's champagne", count: 4 }], held: { 'bog juice': 1 } }) }))
  const c = questStepCount(g)
  assert.equal(c.total, g.nodes.length)
  assert.equal(c.done, 3)
})

test('the indented list: every node once from the reward down, a shared one again only as "shown above"', () => {
  const one = buildQuestGraph(input([zimel]))
  const rows = flat(questTree(one))
  assert.equal(rows[0].key, RZ)
  assert.deepEqual(new Set(rows.filter((r) => !r.repeat).map((r) => r.key)), new Set(one.nodes.map((n) => n.key)))
  assert.equal(rows.filter((r) => !r.repeat).length, one.nodes.length)

  const plan = [fiery, torrid]
  // SoulFire is a sub-quest node both quests need
  const g = buildQuestGraph(input(plan, { inPlan: new Set(plan.map((q) => q.page)), open: { ['q:' + ZIMEL]: true } }))
  const all = flat(questTree(g))
  const soul = all.filter((r) => r.key === 'q:' + ZIMEL)
  assert.equal(soul.length, 2)
  assert.deepEqual(soul.map((r) => r.repeat), [false, true])
  assert.deepEqual(soul[1].kids, [])
})

test('the List reads in doing order (issue #40): every step once, the steps that feed one before it, the reward last', () => {
  const one = buildQuestGraph(input([zimel]))
  const order = questStepOrder(one)
  assert.equal(order[order.length - 1], RZ, 'the final hand-in comes last')
  assert.deepEqual(new Set(order), new Set(one.nodes.map((n) => n.key)), 'every step is listed')
  assert.equal(order.length, one.nodes.length, 'and only once')
  const at = new Map(order.map((k, i) => [k, i]))
  for (const n of one.nodes) for (const kid of n.kids) assert.ok((at.get(kid) ?? -1) < (at.get(n.key) ?? -1), `${kid} comes before ${n.key}, the step it feeds`)

  // a sub-quest two planned quests share: listed once, before the first step that needs it
  const plan = [fiery, torrid]
  const g = buildQuestGraph(input(plan, { inPlan: new Set(plan.map((q) => q.page)), open: { ['q:' + ZIMEL]: true } }))
  const all = questStepOrder(g)
  assert.equal(all.filter((k) => k === 'q:' + ZIMEL).length, 1)
  const pos = new Map(all.map((k, i) => [k, i]))
  for (const n of g.nodes) for (const kid of n.kids) if (pos.has(kid) && pos.has(n.key)) assert.ok((pos.get(kid) ?? -1) < (pos.get(n.key) ?? -1), `${kid} before ${n.key}`)
  // the Tree and the List hold the same steps
  assert.deepEqual(new Set(all), new Set(flat(questTree(g)).filter((r) => !r.repeat).map((r) => r.key)))
})

test('used by: the item list when it has one, else the catalog quests requiring the reward; never itself', () => {
  assert.deepEqual(questUsedBy(zimel, items, [...catalog.values()]), [FIERY])
  const listed = { ...items, SoulFire: { ...items.SoulFire, usedBy: [TORRID, ZIMEL, FIERY, 'D', 'E', 'F', 'G'] } }
  assert.deepEqual(questUsedBy(zimel, listed, [...catalog.values()]), [TORRID, FIERY, 'D', 'E', 'F'])
  assert.deepEqual(questUsedBy(torrid, items, [...catalog.values()]), [])
})

test('plan entries skip pages the catalog lost; dots follow plan order', () => {
  assert.deepEqual(questPlanEntries([ZIMEL, 'Gone', FIERY], catalog).map((q) => q.page), [ZIMEL, FIERY])
  assert.deepEqual(planDots([TORRID, ZIMEL], [ZIMEL, FIERY, TORRID]), [0, 2])
  assert.deepEqual(planDots([ZIMEL], undefined), [])
})

test('old steps: ticks of the quest on screen that no node carries any more, nothing else', () => {
  const g = buildQuestGraph(input([zimel]))
  const z = (k: string): string => ZIMEL + '|' + k
  const progress = {
    ticks: {
      [z(RZ)]: true,
      [z('s:' + ZIMEL + ':gone')]: true,
      [z('c:' + ZIMEL + ':5 gold')]: false,
      [z('i:some other item')]: true,
      [TORRID + '|s:' + TORRID + ':x']: true,
      'i:note': true
    },
    plan: [],
    pins: []
  }
  assert.deepEqual(questOldSteps(progress, g, [ZIMEL]), [z('s:' + ZIMEL + ':gone'), z('c:' + ZIMEL + ':5 gold'), z('i:some other item')])
  // a readable label, never a raw hash: the step's own line when the page still has it
  assert.equal(oldStepLabel(z('s:' + ZIMEL + ':gone'), details), 'a step no longer on the page')
  assert.equal(oldStepLabel(z('s:' + ZIMEL + ':buy'), details), "Buy 4 Drom's Champagne")
  assert.equal(oldStepLabel('Q|c:Q:5 gold'), 'coin 5 gold')
  assert.equal(oldStepLabel("Q|i:drom's champagne"), "drom's champagne")
  assert.equal(oldStepLabel('Q|g:Knights of Truth:Warmly'), 'standing Knights of Truth Warmly')
})

test('ticks are scoped to a quest page: one quest ticking an item leaves another quest alone', () => {
  const a = entry('A', { giver: 'Gus', rewards: [{ name: 'Hat' }], requiredItems: ['Crushed Topaz'] })
  const b = entry('B', { giver: 'Bo', rewards: [{ name: 'Cap' }], requiredItems: ['Crushed Topaz'] })
  const progress = { ticks: { 'A|i:crushed topaz': true }, plan: [], pins: [] }
  const ga = buildQuestGraph(input([a], { details: {}, progress }))
  const gb = buildQuestGraph(input([b], { details: {}, progress }))
  assert.equal(ga.byKey.get('i:crushed topaz')?.state, 'done')
  assert.equal(gb.byKey.get('i:crushed topaz')?.state, 'todo')
  // in a plan the shared node writes one tick per quest page whose steps carry it, and reads any of them
  const plan = buildQuestGraph(input([a, b], { details: {}, progress, inPlan: new Set(['A', 'B']) }))
  const topaz = plan.byKey.get('i:crushed topaz')!
  assert.equal(topaz.state, 'done')
  assert.deepEqual(nodeTickKeys(topaz), ['A|i:crushed topaz', 'B|i:crushed topaz'])
  assert.equal(nodeTickOf(topaz, { 'A|i:crushed topaz': false, 'B|i:crushed topaz': true }), true)
  assert.equal(nodeTickOf(topaz, { 'B|i:crushed topaz': false }), false)
  // a sub-quest's step ticked on its own page reads ticked inside the quest that opens it
  const open = buildQuestGraph(input([torrid], { open: { ['q:' + ZIMEL]: true }, progress: { ticks: { [ZIMEL + '|i:note']: true }, plan: [], pins: [] } }))
  assert.equal(open.byKey.get('i:note')?.state, 'done')
  assert.deepEqual(nodeTickKeys(open.byKey.get('i:note')!), [ZIMEL + '|i:note'])
})

test('tab order reads the do-first column first, top to bottom', () => {
  const g = buildQuestGraph(input([zimel]))
  const lay = layoutQuestGraph(g, { availWidth: 1200 })
  const order = questTabOrder(lay)
  assert.equal(order.length, g.nodes.length)
  assert.equal(order[order.length - 1], RZ)
  const at = order.map((k) => lay.byKey.get(k)!)
  for (let i = 1; i < at.length; i++) assert.ok(at[i - 1].col < at[i].col || (at[i - 1].col === at[i].col && at[i - 1].row <= at[i].row))
})

test('a node names itself by its lines, what it hides and its state; the count splits off its name', () => {
  const n = { lines: ['Purchased · Bartender Jak', "Drom's Champagne ×4", 'Highpass Hold'], state: 'ready', more: { reason: 'fanOut', hidden: 3 } } as Pick<QuestGraphNode, 'lines' | 'state' | 'more'>
  assert.equal(questNodeName(n), "Purchased · Bartender Jak, Drom's Champagne ×4, Highpass Hold, +3 more, ready to do")
  assert.equal(questNodeName({ lines: ['Coin', '5 gold', ''], state: 'todo' }), 'Coin, 5 gold, to do')
  assert.deepEqual(splitCount("Drom's Champagne ×4"), ["Drom's Champagne", '×4'])
  assert.deepEqual(splitCount('Note'), ['Note', ''])
  assert.equal(nodeMoreText({ reason: 'depth', hidden: 0 }), 'more on its own page')
})

test('zone tints are stable slots; colours mix as opaque hex', () => {
  const a = zoneTintIndex('West Freeport', 8)
  assert.equal(a, zoneTintIndex('West Freeport', 8))
  assert.ok(a >= 0 && a < 8)
  assert.equal(mixHex('#000000', '#ffffff', 0.5), '#808080')
  assert.equal(mixHex('#0f1115', '#fff', 0), '#0f1115')
  assert.equal(mixHex('#0f1115', 'rgba(1,2,3,1)', 0.5), 'rgba(1,2,3,1)')
})

test('From your log: the mark and its source, or what the log cannot see', () => {
  const g = buildQuestGraph(
    input([zimel], {
      evidence: ev({
        handIns: [{ ts: 5, npc: 'tykar renlin', item: "drom's champagne", count: 4 }],
        held: { 'cloth shirt': 1, 'a spider venom sac': 1 },
        heldFrom: { 'cloth shirt': 'inventory', 'a spider venom sac': 'loot' },
        looted: { 'a spider venom sac': { ts: 9, source: 'a giant spider', zone: 'West Commonlands' } },
        standings: { 'Knights of Truth': 'Ally' }
      })
    })
  )
  const at = (k: string) => g.byKey.get(k)!
  assert.deepEqual(questNodeLog(at('i:bunker cell #1'), undefined), { tone: 'ok', text: 'Handed in to Tykar Renlin', ts: 5 })
  assert.equal(questNodeLog(at('i:cloth shirt'), undefined).text, 'Held ×1: in your bags (inventory)')
  assert.deepEqual(questNodeLog(at('i:a spider venom sac'), undefined), { tone: 'ok', text: 'Held ×1: seen in your log, looted from a giant spider in West Commonlands', ts: 9 })
  assert.equal(questNodeLog(at('g:Knights of Truth:Amiable'), undefined).text, 'Your standing: Ally (faction dump); /con the NPC to confirm')
  assert.equal(questNodeLog(at("i:drom's champagne"), undefined).text, 'Done: the step it feeds is done')
  assert.equal(questNodeLog(at(RZ), true).text, 'Ticked by hand')
  assert.equal(questNodeLog(at(RZ), false).tone, 'dim')
  assert.equal(questNodeLog(at('g:Priests of Life:Warmly'), undefined).text, 'Read from your faction dump (type /outputfile faction in game), or tick it yourself')
  assert.equal(questNodeLog({ kind: 'item', item: 'Glowing Sword Hilt', state: 'todo', have: 0 }, undefined).text, 'Nothing yet')
  assert.equal(questNodeLog({ kind: 'talk', state: 'todo', have: 0 }, undefined).text, 'Not tracked from the log: tick it yourself')
  // a kill is proved by its credit or its corpse's loot (questsKillEvidence.test.mts); a kill for an item (Xicotl's,
  // which yields the hilt) by the item (owner, 2026-12-06: "you can't use an item you auto sold or auto destroyed")
  const kill = "Your kill, your pet's, or loot from its corpse marks it done (seen in your log); or tick it yourself"
  assert.equal(questNodeLog(at('i:glowing sword hilt'), undefined).text, 'Done once Glowing Sword Hilt is in your inventory export, or once the step it goes into is done; or tick it yourself')
  assert.equal(questNodeLog({ kind: 'kill', state: 'todo', have: 0 }, undefined).text, kill)
})

test('the Done switch: on ticks by hand, off clears a hand tick, off takes back a log mark; gates have none', () => {
  assert.deepEqual(questDoneSwitch({ kind: 'item', state: 'todo' }, undefined), { checked: false, next: true })
  assert.deepEqual(questDoneSwitch({ kind: 'hand', state: 'ready' }, undefined), { checked: false, next: true })
  assert.deepEqual(questDoneSwitch({ kind: 'item', state: 'done' }, true), { checked: true, next: null })
  assert.deepEqual(questDoneSwitch({ kind: 'hand', state: 'done' }, undefined), { checked: true, next: false })
  assert.deepEqual(questDoneSwitch({ kind: 'item', state: 'held' }, undefined), { checked: true, next: false })
  assert.deepEqual(questDoneSwitch({ kind: 'item', state: 'todo' }, false), { checked: false, next: true })
})

test('faction gates have the Done switch; a gate naming no faction says to tick it by hand', () => {
  assert.deepEqual(questDoneSwitch({ kind: 'gate', state: 'met' }, undefined), { checked: true, next: false })
  assert.deepEqual(questDoneSwitch({ kind: 'gate', state: 'todo' }, undefined), { checked: false, next: true })
  assert.equal(questNodeLog({ kind: 'gate', state: 'todo', have: 0 }, undefined).text, 'The page names no faction: tick it when you have the standing')
  // a nameless gate ticked by hand is done, so its parent can turn ready
  const steps = [step({ id: 'g', kind: 'give', text: 'Give', npc: 'Gus', gives: [{ item: 'Shell' }], receives: ['Hat'], gate: { standing: 'Amiable', text: 'requires Amiable' } })]
  const q = entry('Nameless', { rewards: [{ name: 'Hat' }] })
  const progress = { ticks: { 'Nameless|g:@Nameless:Amiable': true }, plan: [], pins: [] }
  const g = buildQuestGraph(input([q], { details: { Nameless: detailWith(steps) }, progress, evidence: ev({ held: { shell: 1 } }) }))
  assert.equal(g.byKey.get('g:@Nameless:Amiable')?.state, 'done')
  assert.equal(g.byKey.get('r:Nameless')?.state, 'ready')
})

test('the list indents every kid under the step it feeds, an only child too, never past ten levels', () => {
  // owner, 2026-12-07: "let it go as deep as 10 levels" (it was six)
  const chain = Array.from({ length: 14 }, (_, i) => ({ key: 'n' + String(i), kids: i < 13 ? ['n' + String(i + 1)] : [] }))
  const g = { byKey: new Map(chain.map((n) => [n.key, n])), roots: ['n0'] } as unknown as Parameters<typeof questTree>[0]
  assert.deepEqual(flat(questTree(g)).map((r) => r.level), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 10, 10, 10], 'an only child sits one level under its parent, down to the tenth')
  const fan = Array.from({ length: 12 }, (_, i) => ({ key: 'f' + String(i), kids: i < 11 ? ['f' + String(i + 1), 'leaf' + String(i)] : [] }))
  const leaves = Array.from({ length: 12 }, (_, i) => ({ key: 'leaf' + String(i), kids: [] }))
  const g2 = { byKey: new Map([...fan, ...leaves].map((n) => [n.key, n])), roots: ['f0'] } as unknown as Parameters<typeof questTree>[0]
  assert.equal(Math.max(...flat(questTree(g2)).map((r) => r.level)), 10)
})

// On the shipped pack (owner, 2026-12-07, the Magician Epic's List view: "Token of Mastery comes from Rykas and has to
// be turned in to Jahsohn Aksot. So one of them is dependent on the other, and the tree structure shows that dependency").
const PACK: QuestPackFiles = {
  details: questDetailsJson as unknown as QuestPackFiles['details'],
  items: questItemsJson as unknown as QuestPackFiles['items'],
  npcs: questNpcsJson as unknown as QuestPackFiles['npcs'],
  quests: questsJson.quests
}
const pack = hydrateQuestPack(PACK)
const packCat = new Map<string, QuestEntry>(PACK.quests.map((x) => [x.page, x as QuestEntry]))
const packEvidence = buildQuestEvidence({ held: {}, turnIns: [], loot: [], standings: {}, itemKey: questCountKey })
const packGraph = (q: QuestEntry): ReturnType<typeof buildQuestGraph> =>
  buildQuestGraph({ quests: [q], catalog: (p) => packCat.get(p), details: pack.details, items: pack.items, npcs: pack.npcs, progress: { ticks: {}, plan: [], pins: [] }, evidence: packEvidence, options: { countKey: questCountKey, everyWay: true } })

test('Magician Epic: Talk to Rykas (Token of Mastery) is listed under Give to Jahsohn Aksot, the step it feeds', () => {
  const q = packCat.get('Magician Epic Quest')
  assert.ok(q !== undefined)
  const g = packGraph(q)
  const give = g.nodes.find((n) => n.kind === 'hand' && n.npc === 'Jahsohn Aksot' && (n.gives ?? []).some((x) => x.item === 'Token of Mastery'))
  const talk = g.nodes.find((n) => n.kind === 'talk' && n.npc === 'Rykas' && n.item === 'Token of Mastery')
  assert.ok(give !== undefined && talk !== undefined)
  assert.deepEqual(give.kids, [talk.key], 'the graph: the token Rykas gives is what the hand-in to Jahsohn takes')
  const rows = flat(questTree(g))
  const at = (key: string): QuestTreeItem | undefined => rows.find((r) => r.key === key && !r.repeat)
  assert.equal(at(give.key)?.level, 1, 'the hand-in to Jahsohn sits under the final')
  assert.equal(at(talk.key)?.level, 2, 'the talk to Rykas sits one level under the hand-in it feeds, not level with it')
})

test('an armour set lists its pieces in page order: the main root (the last piece) last, the graph roots untouched', () => {
  // bug hunt 2026-12-11, A10: Shadowknight Thurgadin Armor listed the Boots (the last piece) first
  const page = 'Shadowknight Thurgadin Armor Quests'
  const q = packCat.get(page)
  assert.ok(q !== undefined)
  const g = packGraph(q)
  const main = 'r:' + page
  assert.equal(g.roots[0], main, 'the graph keeps the main root first (questLayout.ts anchors "used by" on it)')
  const listed = questTree(g).map((r) => r.key)
  assert.equal(listed[0], main + '#dark runed crown', 'the list starts with the first piece on the page')
  assert.equal(listed[listed.length - 1], main, 'and ends with the last')
  assert.deepEqual([...listed].sort(), [...g.roots].sort(), 'every root listed once')
  // a plain quest keeps its order; explicit starts (the overlay passes [main, ...pieces]) are reordered like roots
  assert.deepEqual(questTree({ byKey: g.byKey, roots: ['x'] }, [main + '#dark runed crown', main]).map((r) => r.key), [main + '#dark runed crown', main])
})

test('every quest in the pack: the List puts each step after every step that feeds it, and holds what the Tree does', () => {
  // issue #40 (2026-12-17): the List reads first step first, the final hand-in last
  let late = 0
  let differ = 0
  for (const q of packCat.values()) {
    const g = packGraph(q)
    const order = questStepOrder(g)
    const at = new Map(order.map((k, i) => [k, i]))
    late += order.flatMap((k) => (g.byKey.get(k)?.kids ?? []).filter((kid) => at.has(kid) && (at.get(kid) ?? 0) > (at.get(k) ?? 0))).length
    const tree = new Set(flat(questTree(g)).filter((r) => !r.repeat && g.byKey.has(r.key)).map((r) => r.key))
    if (tree.size !== order.length || order.some((k) => !tree.has(k))) differ++
  }
  assert.equal(late, 0, 'no step is listed before a step that feeds it')
  assert.equal(differ, 0, 'the List and the Tree hold the same steps')
})

test('every quest in the pack: each listed kid sits one level under its parent (capped at ten)', () => {
  // measured 2026-12-07 (913 quests): 520 trees' lists moved (1,862 rows); 37 trees ran deeper than the old cap of six
  // (429 rows), 11 run deeper than ten (144 rows sit level at the tenth; Coldain Ring Quests 20, Qeynos Badge Quests 19)
  let bad = 0
  for (const q of packCat.values()) {
    const walk = (it: QuestTreeItem): void => {
      for (const k of it.kids) {
        if (k.level !== Math.min(10, it.level + 1)) bad++
        walk(k)
      }
    }
    questTree(packGraph(q)).forEach(walk)
  }
  assert.equal(bad, 0)
})

test('a click folds only a sub-quest; a crafted item opens its recipe from the panel button', async () => {
  const { expandsOnClick } = await import('../src/shared/quests/questGraphView')
  assert.equal(expandsOnClick({ kind: 'quest', expandable: true }), true)
  assert.equal(expandsOnClick({ kind: 'item', expandable: true }), false)
  assert.equal(expandsOnClick(undefined), false)
})

test('a clicked node scrolls clear of the side panel; one already in view stays put', async () => {
  const { scrollToShow } = await import('../src/shared/quests/questGraphView')
  // pane 0..1000 in the window, panel from 876: a node at x 1100 in a scrolled-0 pane moves left of it
  const s = scrollToShow({ boxX: 1100, boxW: 176, scrollLeft: 0, paneLeft: 0, paneRight: 1000, panelLeft: 876 })
  assert.ok(1100 - s + 176 <= 876 - 12)
  assert.equal(scrollToShow({ boxX: 100, boxW: 176, scrollLeft: 0, paneLeft: 0, paneRight: 1000, panelLeft: 876 }), 0)
  assert.equal(scrollToShow({ boxX: 100, boxW: 176, scrollLeft: 400, paneLeft: 0, paneRight: 1000, panelLeft: Number.POSITIVE_INFINITY }), 88)
})

test("a sub-quest ticked on its parent's page (`A|q:B`) stays ticked when both are planned, and is no Old step", () => {
  const sub = FIERY + '|q:' + ZIMEL
  // on The Fiery Avenger's own page SoulFire is the sub-quest node q:<Zimel's Blades>: that is where the tick lands
  const own = buildQuestGraph(input([fiery]))
  assert.ok(nodeTickKeys(own.byKey.get('q:' + ZIMEL)!).includes(sub))
  const progress = { ticks: { [sub]: true }, plan: [ZIMEL, FIERY], pins: [] }
  const plan = [zimel, fiery]
  const g = buildQuestGraph(input(plan, { inPlan: new Set(plan.map((q) => q.page)), progress }))
  assert.equal(g.byKey.get('q:' + ZIMEL), undefined, "planned, Zimel's Blades merges inline as its root")
  const root = g.byKey.get(RZ)!
  assert.deepEqual([root.state, root.why], ['done', 'tick'])
  assert.deepEqual(questOldSteps(progress, g, [ZIMEL, FIERY]), [])
  // the Done box clears the tick it reads
  assert.ok(nodeTickKeys(root).includes(sub))
  assert.equal(nodeTickOf(root, { [sub]: true, [ZIMEL + '|' + RZ]: false }), true)
})

test('a tick on a recipe ingredient made while the recipe was open is no Old step once it is folded', () => {
  const tick = ZIMEL + '|i:water flask'
  const progress = { ticks: { [tick]: true }, plan: [], pins: [] }
  const open = buildQuestGraph(input([zimel], { open: { 'i:bog juice': true }, progress }))
  assert.ok(nodeTickKeys(open.byKey.get('i:water flask')!).includes(tick), 'the open recipe is where the tick lands')
  const folded = buildQuestGraph(input([zimel], { progress }))
  assert.equal(folded.byKey.get('i:water flask'), undefined)
  assert.deepEqual(questOldSteps(progress, folded, [ZIMEL]), [])
  // a tick on an item no recipe names is still old
  assert.deepEqual(questOldSteps({ ...progress, ticks: { [ZIMEL + '|i:not an ingredient']: true } }, folded, [ZIMEL]), [ZIMEL + '|i:not an ingredient'])
})

test("a get step's hover says its other sources in words (owner 2026-12-06 read '+123' as 123 looted)", () => {
  const n = { lines: ['Dropped', 'Black Sapphire', 'A desecrated clerk · 123 more'], sourceWords: 'Dropped by A desecrated clerk and 123 other mobs' } as Pick<QuestGraphNode, 'lines' | 'text' | 'sourceWords'>
  assert.equal(questNodeTitle(n), ['Dropped', 'Black Sapphire', 'Dropped by A desecrated clerk and 123 other mobs'].join(String.fromCharCode(10)))
})
