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
  questTabOrder,
  questTree,
  questUsedBy,
  questViewMode,
  readQuestGraphState,
  splitCount,
  toggledOpen,
  zoneTintIndex,
  type QuestTreeItem
} from '../src/shared/quests/questGraphView'
import { questDoneSwitch, questNodeLog } from '../src/shared/quests/questNodeLog'
import { nodeTickKeys, nodeTickOf } from '../src/shared/quests/questProgressStore'
import type { QuestGraphNode } from '../src/shared/quests/questGraphTypes'
import type { QuestEvidence } from '../src/shared/quests/types'
import { FIERY, RZ, TORRID, ZIMEL, catalog, detailWith, details, entry, fiery, input, items, step, torrid, zimel } from './questsGraphFixtures.mts'

const ev = (o: Partial<QuestEvidence>): QuestEvidence => ({ held: {}, handIns: [], looted: {}, standings: {}, ...o })

const flat = (items: readonly QuestTreeItem[]): QuestTreeItem[] => items.flatMap((i) => [i, ...flat(i.kids)])

test('page state reads back defensively and folds a node open or shut', () => {
  assert.deepEqual(readQuestGraphState({}), { open: {}, zones: false })
  assert.deepEqual(readQuestGraphState({ open: { a: true, b: false, c: 'yes' }, mode: 'list', zones: true, hideDone: true }), { open: { a: true }, mode: 'list', zones: true }, 'Hide complete is app-wide now, never page state')
  assert.deepEqual(readQuestGraphState({ open: [1], mode: 'grid', zones: 1 }), { open: {}, zones: false })
  assert.deepEqual(toggledOpen({ a: true }, 'b'), { a: true, b: true })
  assert.deepEqual(toggledOpen({ a: true, b: true }, 'a'), { b: true })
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

test('view mode: Graph and List are the only views; a guide pick saved before the guide moved to the side panel is no pick', () => {
  // owner, 2026-12-05: "Guide needs to be optional ... just not the primary thing" (it opens in the side panel)
  assert.deepEqual(readQuestGraphState({ mode: 'guide' }), { open: {}, zones: false })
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

test('the list indents only where a node has several kids, never past six levels', () => {
  const chain = Array.from({ length: 12 }, (_, i) => ({ key: 'n' + String(i), kids: i < 11 ? ['n' + String(i + 1)] : [] }))
  const g = { byKey: new Map(chain.map((n) => [n.key, n])), roots: ['n0'] } as unknown as Parameters<typeof questTree>[0]
  assert.ok(flat(questTree(g)).every((r) => r.level === 0), 'an only child stays level with its parent')
  const fan = Array.from({ length: 12 }, (_, i) => ({ key: 'f' + String(i), kids: i < 11 ? ['f' + String(i + 1), 'leaf' + String(i)] : [] }))
  const leaves = Array.from({ length: 12 }, (_, i) => ({ key: 'leaf' + String(i), kids: [] }))
  const g2 = { byKey: new Map([...fan, ...leaves].map((n) => [n.key, n])), roots: ['f0'] } as unknown as Parameters<typeof questTree>[0]
  assert.equal(Math.max(...flat(questTree(g2)).map((r) => r.level)), 6)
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
