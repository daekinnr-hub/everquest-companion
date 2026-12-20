// Plan D20: each step's faction marks (needs met / not met / unknown, hurts, helps, danger), hits the
// catalog states that no step carries, the plan's one line, what a step still lacks (D30's Ready), and
// the legend palette's contrast on the dark node grounds.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildQuestGraph } from '../src/shared/quests/questGraph'
import { graphNeeds, marksAny, marksLoud, needState, questFactionSummary, questMarkBadges, questMarkLines, questMarkWords, questNodeMarks, questUnpinnedHits, unpinnedWords } from '../src/shared/quests/questMarks'
import { questOpenSteps, questStepLacks, questStepReady } from '../src/shared/quests/questReady'
import { questPlanConflicts } from '../src/shared/quests/questPlan'
import { contrastRatio, QUEST_DIM_TEXT, questNodeFinished, QUEST_LEGEND, QUEST_MARK_DEFAULTS, QUEST_NODE_GROUNDS, QUEST_PALETTE, readMarkColors, writeMarkColors } from '../src/shared/quests/questLegend'
import { EMPTY_QUEST_EVIDENCE, type QuestDetailIndex, type QuestStep } from '../src/shared/quests/types'
import { details as baseDetails, input, torrid, zimel, zimelSteps, ZIMEL, TORRID } from './questsGraphFixtures.mts'

const marked: QuestStep[] = zimelSteps.map((s) => {
  if (s.id === 'willia') return { ...s, factions: [{ faction: 'Knights of Truth', up: false, amount: -5, from: 'mob' as const }], warn: 'kills anyone in wolf form' }
  if (s.id === 'altunic') return { ...s, factions: [{ faction: 'Priests of Life', up: true, amount: 3 }] }
  return s
})
const details: QuestDetailIndex = { ...baseDetails, [ZIMEL]: { steps: marked, stepsFrom: 'checklist' } }

function graph(standings: Record<string, string> = {}, quests = [zimel]) {
  return buildQuestGraph(input(quests, { details, evidence: { ...EMPTY_QUEST_EVIDENCE, standings } }))
}

/** The node built from a step id. */
function byStep(g: ReturnType<typeof graph>, id: string) {
  const n = g.nodes.find((x) => x.step?.id === id)
  assert.ok(n, id)
  return n
}

test('a step carries hurts, helps and danger exactly as its data states them; no data, no mark', () => {
  const g = graph()
  const willia = questNodeMarks(byStep(g, 'willia'), g, {})
  assert.deepEqual(willia.hurts, [{ faction: 'Knights of Truth', amount: -5, fromMob: true }])
  assert.equal(willia.danger, 'kills anyone in wolf form')
  assert.ok(marksLoud(willia))
  const altunic = questNodeMarks(byStep(g, 'altunic'), g, {})
  assert.deepEqual(altunic.helps, [{ faction: 'Priests of Life', amount: 3, fromMob: false }])
  const xicotl = questNodeMarks(byStep(g, 'xicotl'), g, {})
  assert.equal(marksAny(xicotl), false)
})

test('needs: met, not met or unknown by the player own standing', () => {
  assert.equal(needState('Warmly', 'Ally', true), 'met')
  assert.equal(needState('Warmly', 'Amiable', true), 'unmet')
  assert.equal(needState('Warmly', undefined, true), 'unknown')
  assert.equal(needState('Amiable', 'Ally', false), 'unknown')
  const none = graph()
  assert.deepEqual(questNodeMarks(byStep(none, 'valeron'), none, {}).needs, [{ faction: 'Knights of Truth', standing: 'Warmly', state: 'unknown' }])
  const low = graph({ 'Knights of Truth': 'Amiable' })
  const v = questNodeMarks(byStep(low, 'valeron'), low, { 'Knights of Truth': 'Amiable' })
  assert.deepEqual(v.needs, [{ faction: 'Knights of Truth', standing: 'Warmly', mine: 'Amiable', state: 'unmet' }])
  assert.ok(marksLoud(v), 'a standing not reached is loud')
  const high = graph({ 'Knights of Truth': 'Ally' })
  // a need already met is no mark at all (owner 2026-12-03: "i'm warmly now, so, maybe not show the faction warning anymore?")
  const met = questNodeMarks(byStep(high, 'valeron'), high, { 'Knights of Truth': 'Ally' })
  assert.deepEqual(met.needs, [])
  assert.equal(questMarkBadges(met).some((b) => b.kind === 'needs'), false, 'no needs badge on the node')
  assert.equal(questMarkLines(met).some((l) => l.kind === 'needs'), false, 'no needs line in the panel or the overlay card')
  assert.equal(marksLoud(met), false)
  // exactly at the standing counts as met too; one rung short is not
  const exact = graph({ 'Knights of Truth': 'Warmly' })
  assert.deepEqual(questNodeMarks(byStep(exact, 'valeron'), exact, { 'Knights of Truth': 'Warmly' }).needs, [])
  assert.equal(questNodeMarks(byStep(low, 'valeron'), low, { 'Knights of Truth': 'Amiable' }).needs.length, 1)
})

test('a hurt on a faction a gate in the same graph needs says so', () => {
  const g = graph()
  const m = questNodeMarks(byStep(g, 'willia'), g, {}, { needed: graphNeeds(g) })
  assert.equal(m.hurts[0]?.neededAt, 'Warmly')
  assert.match(questMarkWords(m).join('\n'), /Lowers Knights of Truth \(-5\) \(the mob's faction\); Warmly with it is needed at another step/)
  assert.equal(questMarkWords(m)[0], 'Danger: kills anyone in wolf form', 'loud words first')
})

test('catalog hits no step carries are "at some step", never pinned; carried ones drop out', () => {
  const left = questUnpinnedHits(zimel, marked)
  assert.deepEqual(left.raises, [], 'Priests of Life raised is carried by a step')
  const t = questUnpinnedHits(torrid, baseDetails[TORRID]?.steps)
  assert.deepEqual(t.lowers.map((f) => f.name), ['Priests of Life', 'Knights of Truth'])
  assert.equal(unpinnedWords(t), 'lowers Priests of Life (-25), Knights of Truth (-15)')
})

test('the plan line sums what the plan lowers and needs', () => {
  const g = graph({ 'Knights of Truth': 'Amiable' }, [zimel, torrid])
  const s = questFactionSummary({ g, quests: [zimel, torrid], details, standings: { 'Knights of Truth': 'Amiable' }, who: 'This plan' })
  assert.deepEqual(s.lowers, ['Knights of Truth', 'Priests of Life'])
  assert.match(s.text, /^This plan lowers these factions: Knights of Truth, Priests of Life\.\nNeeds: .*Knights of Truth Warmly \(you: Amiable\)/)
  // owner, 2026-12-05: "i've asked over and over to move the "Needs:" to a fresh line": never on the lowers' line
  for (const line of s.text.split('\n')) assert.ok(!(line.includes('lowers these factions') && line.includes('Needs:')), line)
  assert.equal(s.unpinned.length, 1)
  assert.equal(questFactionSummary({ g: buildQuestGraph(input([zimel])), quests: [], details: {}, standings: {}, who: 'This quest' }).text.startsWith('Needs:'), true)
})

test('a step hurt counts as a plan conflict against another quest gate (reusing questPlanConflicts)', () => {
  const lone = { ...torrid, factions: [] }
  const g = buildQuestGraph(input([zimel, lone], { details: { ...details, [TORRID]: { steps: (baseDetails[TORRID]?.steps ?? []).map((s) => (s.id === 'pious' ? { ...s, factions: [{ faction: 'Knights of Truth', up: false }] } : s)), stepsFrom: 'checklist' } } }))
  const c = questPlanConflicts(g, [zimel, lone])
  assert.ok(c.some((x) => x.a === TORRID && x.faction === 'Knights of Truth'), JSON.stringify(c.map((x) => x.text)))
})

test('what a step lacks: items not held, standings not reached, coin unknown; ready when nothing lacks', () => {
  const g = graph({ 'Knights of Truth': 'Amiable' })
  const valeron = byStep(g, 'valeron')
  const lacks = questStepLacks(valeron, g, { 'Knights of Truth': 'Amiable' })
  assert.deepEqual(lacks.map((l) => l.kind).sort(), ['item', 'standing'])
  assert.equal(questStepReady(lacks), false)
  const known = graph()
  const unknown = questStepLacks(byStep(known, 'altunic'), known, {}).find((l) => l.kind === 'standing')
  assert.equal(unknown?.unknown, true)
  assert.equal(questStepReady([{ kind: 'coin', label: '5 gold', unknown: true }]), true)
  assert.equal(questStepReady([{ kind: 'coin', label: '5 gold', unknown: true }], true), false)
})

test('the flat open-step list: open steps only, gates folded into needs, ready first, marks and lacks agree with the node', () => {
  const g = graph({}, [zimel, torrid])
  const list = questOpenSteps(g, {})
  assert.ok(list.length > 0)
  for (const s of list) {
    const n = g.byKey.get(s.key)
    assert.ok(n && n.kind !== 'gate' && (n.state === 'todo' || n.state === 'ready'))
    assert.deepEqual(s.marks, questNodeMarks(n, g, {}, { needed: graphNeeds(g) }), 'list and graph read one mark model')
  }
  const firstTodo = list.findIndex((s) => s.state === 'todo')
  assert.ok(list.slice(firstTodo).every((s) => s.state === 'todo'), 'ready steps come first')
})

test('the legend names every mark once, each with its own shape', () => {
  const ids = QUEST_LEGEND.map((e) => e.id)
  assert.deepEqual(new Set(ids).size, ids.length)
  assert.deepEqual([...ids].sort(), Object.keys(QUEST_MARK_DEFAULTS).sort())
  const shapes = QUEST_LEGEND.map((e) => e.shape)
  assert.equal(new Set(shapes).size, shapes.length, 'no two marks share a shape')
})

test('every palette colour holds 4.5:1 contrast on every dark node ground; defaults come from the palette', () => {
  const hexes = new Set(QUEST_PALETTE.map((p) => p.hex))
  for (const p of QUEST_PALETTE) for (const g of QUEST_NODE_GROUNDS) assert.ok(contrastRatio(p.hex, g) >= 4.5, `${p.name} ${p.hex} on ${g}: ${contrastRatio(p.hex, g).toFixed(2)}`)
  for (const [id, hex] of Object.entries(QUEST_MARK_DEFAULTS)) assert.ok(hexes.has(hex), `${id} default ${hex} is in the palette`)
  assert.ok(Math.abs(contrastRatio('#ffffff', '#000000') - 21) < 1e-9)
})

test('a finished step dims its text but keeps it legible: 3:1 or more on every node ground', () => {
  for (const g of QUEST_NODE_GROUNDS) {
    assert.ok(contrastRatio(QUEST_DIM_TEXT.title, g) >= 3, `title on ${g}: ${contrastRatio(QUEST_DIM_TEXT.title, g).toFixed(2)}`)
    assert.ok(contrastRatio(QUEST_DIM_TEXT.sub, g) >= 3, `sub on ${g}: ${contrastRatio(QUEST_DIM_TEXT.sub, g).toFixed(2)}`)
    assert.ok(contrastRatio(QUEST_DIM_TEXT.title, g) > contrastRatio(QUEST_DIM_TEXT.sub, g), 'the title stays brighter than its side lines')
  }
  assert.deepEqual(['done', 'held', 'met', 'ready', 'todo'].map(questNodeFinished), [true, true, true, false, false])
})

test('stored colour picks: only palette colours and known marks are read back; only changes are stored', () => {
  assert.deepEqual(readMarkColors(null), QUEST_MARK_DEFAULTS)
  assert.deepEqual(readMarkColors('not json'), QUEST_MARK_DEFAULTS)
  const c = readMarkColors(JSON.stringify({ hurts: '#5FBF72', danger: '#123456', bogus: '#5fbf72' }))
  assert.equal(c.hurts, '#5fbf72')
  assert.equal(c.danger, QUEST_MARK_DEFAULTS.danger)
  assert.equal(writeMarkColors(QUEST_MARK_DEFAULTS), '')
  assert.deepEqual(JSON.parse(writeMarkColors(c)), { hurts: '#5fbf72' })
})

test("a lack's count is the item's own have / need, and a step with enough for itself lacks nothing (no 'Bone Chips 1 / 1')", () => {
  const Q = 'Two Chips'
  const steps: QuestStep[] = [
    { id: 'a', order: 1, kind: 'give', text: 'Give a chip to Ann', npc: 'Ann', gives: [{ item: 'Bone Chips' }], receives: ['Token A'] },
    { id: 'b', order: 2, kind: 'give', text: 'Give a chip to Bob', npc: 'Bob', gives: [{ item: 'Bone Chips' }], receives: ['Token B'] },
    { id: 'c', order: 3, kind: 'give', text: 'Give both tokens to Cy', npc: 'Cy', gives: [{ item: 'Token A' }, { item: 'Token B' }], receives: ['Prize'] }
  ]
  const q = { name: Q, page: Q }
  const held = (n: number) => buildQuestGraph(input([q], { catalog: (p) => (p === Q ? q : undefined), details: { [Q]: { steps } }, evidence: { ...EMPTY_QUEST_EVIDENCE, held: { 'bone chips': n } } }))
  const none = held(0)
  assert.deepEqual(questStepLacks(none.nodes.find((n) => n.npc === 'Ann')!, none, {}).map((l) => l.label), ['Bone Chips 0 / 2'])
  // one chip: the two steps want two, so the chips are still to get, and either step can be done now
  const one = held(1)
  const chips = one.byKey.get('i:bone chips')!
  assert.deepEqual([chips.state, chips.have, chips.need], ['todo', 1, 2])
  const ann = one.nodes.find((n) => n.npc === 'Ann')!
  assert.deepEqual([ann.state, questStepLacks(ann, one, {})], ['ready', []])
})
