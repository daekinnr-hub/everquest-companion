// The step panel's focus block and the overlay hover's first line (owner, 2026-12-03, on The Fiery Avenger's
// "Blessing of Nobility / Give to Inte Akera" panel: "i need also a quick way to know what's the INPUT and
// OUTPUT here. TURN IN and REWARD. so much here it's hard to focus on what i need to do"). The words per
// step kind, the input that names the ITEM a sub-quest gives (SoulFire, from: Zimel's Blades), the one
// status line, and the line the overlay carries. Fixtures only: the real files change at every refresh.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildQuestGraph, must } from '../src/shared/quests/questGraph'
import {
  questFocus,
  questFocusBefore,
  questFocusInWords,
  questFocusLine,
  questFocusToWords,
  questMakerWords,
  questNodeStepKind,
  questSourceName,
  type QuestFocusCtx
} from '../src/shared/quests/questFocus'
import { buildQuestOverlayPayload, parseQuestOverlay, questOverlayFocus, questOverlayRows } from '../src/shared/quests/questOverlay'
import { EMPTY_QUEST_EVIDENCE, type QuestDetailIndex } from '../src/shared/quests/types'
import { detailWith, details, entry, input, step } from './questsGraphFixtures.mts'

const Q = 'Avenger F'
const steps = [
  step({ id: 'keys', part: 'Sky', kind: 'travel', text: 'Travel to the Plane of Sky island 4', zone: 'The Plane of Sky' }),
  step({ id: 'dason', part: 'Sky', kind: 'give', text: 'Give Dason 500pp to spawn Inte Akera', npc: 'Dason Goldblade', zone: 'The Plane of Sky', coin: '500 platinum' }),
  step({ id: 'noble', part: 'Sky', kind: 'give', text: 'Give Inte Akera the Soulfire ALONE', npc: 'Inte Akera', zone: 'The Plane of Sky', gives: [{ item: 'SoulFire' }], receives: ['Blessing of Nobility'], gate: { faction: 'Deepwater Knights', standing: 'Warmly', text: 'Warmly' } }),
  step({ id: 'ghoul', part: 'Guk', kind: 'loot', text: 'Loot Ghoulbane', npc: 'The froglok shin lord', zone: 'The City of Guk', receives: ['Ghoulbane'] }),
  step({ id: 'sac', part: 'Guk', kind: 'give', text: 'Give Ghoulbane to Inte Akera', npc: 'Inte Akera', gives: [{ item: 'Ghoulbane' }], receives: ['Blessing of Sacrifice'] }),
  step({ id: 'miragul', part: 'Miragul', kind: 'kill', text: 'Kill Miragul', npc: 'Miragul', zone: 'Everfrost Peaks', receives: ["Miragul's Robe", "Miragul's Head"] }),
  step({ id: 'hail', part: 'Talk', kind: 'talk', text: 'Say blades to Kalatrina', npc: 'Kalatrina Plossen', say: 'blades' }),
  step({ id: 'brew', part: 'Brew', kind: 'craft', text: 'Combine the flask in a Brew Barrel', container: 'Brew Barrel', gives: [{ item: 'Water Flask' }, { item: 'Bog Muck', count: 2 }], receives: ['Swamp Tea'] }),
  step({ id: 'final', part: 'Final', kind: 'give', text: 'Final', npc: 'Inte Akera', gives: [{ item: 'Blessing of Nobility' }, { item: 'Blessing of Sacrifice' }, { item: "Miragul's Robe" }, { item: 'Swamp Tea' }], receives: ['Fiery Avenger'] })
]
const allDetails: QuestDetailIndex = { ...details, [Q]: detailWith(steps) }
const quest = entry(Q, { rewards: [{ name: 'Fiery Avenger' }] })
const build = (held: Record<string, number> = {}, ticks: Record<string, boolean> = {}, standings: Record<string, string> = {}) =>
  buildQuestGraph(input([quest], { details: allDetails, progress: { ticks, plan: [], pins: [] }, evidence: { ...EMPTY_QUEST_EVIDENCE, held, standings } }))
const KINDLY = { 'Deepwater Knights': 'Kindly' }
const ctxOf = (g: ReturnType<typeof build>, standings: Record<string, string> = KINDLY): QuestFocusCtx => ({ byKey: g.byKey, standings, details: allDetails })
const focusOf = (key: string, g = build(), standings: Record<string, string> = KINDLY) => questFocus(must(g.byKey, key), ctxOf(g, standings))

const NOBILITY = 'i:blessing of nobility'

test('Blessing of Nobility: Turn in names SoulFire (from: Zimel\'s Blades), not the sub-quest node; Reward the blessing', () => {
  const f = focusOf(NOBILITY)
  assert.equal(f.inVerb, 'Turn in')
  assert.deepEqual(f.inputs, [{ name: 'SoulFire', item: 'SoulFire', tally: '0 of 1', from: "Zimel's Blades", done: false }])
  assert.equal(f.outVerb, 'Reward')
  assert.deepEqual(f.outputs, ['Blessing of Nobility'])
  assert.equal(questFocusLine(f), "Turn in: SoulFire (0 of 1; from: Zimel's Blades) → Reward: Blessing of Nobility")
  assert.equal(questFocusToWords(f), 'To: Inte Akera · The Plane of Sky')
  // one blocker line: the standing first, the rest counted, every one in `all`
  assert.equal(f.status.tone, 'blocked')
  assert.equal(f.status.text, "Can't yet: needs Deepwater Knights Warmly (you: Kindly) · +2 more")
  assert.deepEqual(f.status.all, ['needs Deepwater Knights Warmly (you: Kindly)', "needs SoulFire from: Zimel's Blades", 'Spawn first: give 500 platinum to Dason Goldblade (spawns Inte Akera)'])
  // the sub-quest and the Dason step are what comes first; SoulFire is not listed twice
  assert.deepEqual(questFocusBefore(must(build().byKey, NOBILITY), build().byKey).map(([k]) => k.key), ['g:Deepwater Knights:Warmly', 's:Avenger F:dason'])
})

test('Blessing of Nobility, SoulFire held and the standing met: ticked input, one of one, Ready', () => {
  const warm = { 'Deepwater Knights': 'Warmly' }
  const f = focusOf(NOBILITY, build({ soulfire: 1 }, { [`${Q}|s:${Q}:dason`]: true }, warm), warm)
  assert.deepEqual(f.inputs, [{ name: 'SoulFire', item: 'SoulFire', tally: '1 of 1', done: true }])
  // met by the export's points only: likely, not confirmed (owner, 2026-12-04): a condition, never a plain Ready
  assert.deepEqual(f.status, { tone: 'unknown', text: 'Ready if: your /con of Inte Akera shows Warmly or better (Deepwater Knights: Warmly)', all: ['your /con of Inte Akera shows Warmly or better (Deepwater Knights: Warmly)'] })
  // no faction dump: what cannot be checked is a condition, never "Can't yet"
  const unknown = focusOf(NOBILITY, build({ soulfire: 1 }, { [`${Q}|s:${Q}:dason`]: true }), {})
  assert.equal(unknown.status.tone, 'unknown')
  assert.equal(unknown.status.text, 'Ready if: you have Deepwater Knights Warmly (no faction export to check)')
  // an export loaded that lacks the faction says so, not "no export" (owner, 2026-12-07)
  const other = { 'Priests of Life': 'Ally' }
  const noRow = focusOf(NOBILITY, build({ soulfire: 1 }, { [`${Q}|s:${Q}:dason`]: true }, other), other)
  assert.equal(noRow.status.text, 'Ready if: you have Deepwater Knights Warmly (your faction export has no row for it)')
})

test('a gate naming no faction says the wiki page does not say which, export loaded or not (owner, 2026-12-07)', () => {
  const B = 'Bat Wing F'
  const batSteps = [step({ id: 'bat', part: 'Main', kind: 'give', text: 'Give the Bat Wing', npc: 'Niola Impholder', gives: [{ item: 'Bat Wing' }], receives: ['Gold'], gate: { standing: 'Indifferent', text: 'Indifferent' } })]
  const batDetails: QuestDetailIndex = { ...details, [B]: detailWith(batSteps) }
  const standings = { 'Priests of Life': 'Ally' }
  const g = buildQuestGraph(input([entry(B)], { details: batDetails, progress: { ticks: {}, plan: [], pins: [] }, evidence: { ...EMPTY_QUEST_EVIDENCE, held: { 'bat wing': 1 }, standings } }))
  const gate = g.nodes.find((n) => n.kind === 'gate')
  const give = g.nodes.find((n) => n.kind !== 'gate' && n.kids.includes(gate?.key ?? ''))
  assert.ok(gate !== undefined && give !== undefined)
  const ctx: QuestFocusCtx = { byKey: g.byKey, standings, details: batDetails }
  assert.match(questFocus(give, ctx).status.text, /\(the wiki page doesn't say which faction\)$/)
  assert.equal(questFocus(gate, ctx).status.text, "Can't check: the wiki page doesn't say which faction: tick it when you have it")
})

test('a step taking several things: "1 of 4 in hand", each input ticked, the unmet ones say where they come from', () => {
  const g = build({ 'blessing of sacrifice': 1 })
  const f = focusOf(`r:${Q}`, g)
  assert.equal(f.inHand, '1 of 4 in hand')
  assert.equal(
    questFocusInWords(f),
    'Turn in, 1 of 4 in hand: ○ Blessing of Nobility (0 of 1; from: Give SoulFire to Inte Akera), ✓ Blessing of Sacrifice (1 of 1), ○ Miragul\'s Robe (0 of 1; from: Kill Miragul), ○ Swamp Tea (0 of 1; from: Combine in Brew Barrel)'
  )
  assert.deepEqual(f.outputs, ['Fiery Avenger'])
})

test('a coin hand-in: Turn in the coin, nothing to name as the reward; the coin node itself says Bring, for whom', () => {
  const f = focusOf(`s:${Q}:dason`)
  assert.equal(questFocusLine(f), 'Turn in: 500 platinum')
  assert.equal(f.status.text, "Can't yet: do first: Travel to the Plane of Sky island 4")
  const coin = focusOf(`c:${Q}:500 platinum`)
  assert.equal(questFocusLine(coin), 'Bring: 500 platinum')
  assert.equal(questFocusToWords(coin), 'For: Dason Goldblade · The Plane of Sky')
  // ticked: "ticked", never a count (the app cannot see coin)
  const ticked = focusOf(`s:${Q}:dason`, build({}, { [`${Q}|c:${Q}:500 platinum`]: true }))
  assert.deepEqual(ticked.inputs, [{ name: '500 platinum', done: true, tally: 'ticked' }])
})

test('kill: "Kill: X" -> "Loot: Y"; loot: "Loot: Y from X"', () => {
  const kill = focusOf("i:miragul's robe")
  // one kill, two items: each with its own have / need (quest-multirecv-1203)
  assert.equal(questFocusLine(kill), "Kill: Miragul → Loot: Miragul's Robe (0 of 1) + Miragul's Head (0 of 1)")
  assert.equal(questFocusToWords(kill), 'At: Everfrost Peaks')
  assert.equal(kill.status.text, 'Ready')
  const loot = focusOf('i:ghoulbane')
  assert.equal(questFocusLine(loot), 'Loot: Ghoulbane (0 of 1) from The froglok shin lord')
  assert.equal(questFocusToWords(loot), 'At: The froglok shin lord · The City of Guk')
  assert.equal(focusOf('i:ghoulbane', build({ ghoulbane: 1 })).status.text, 'In hand')
})

test("talk / say: \"Say: 'phrase' to X\"; travel: \"Go to: Z\"; a combine: \"Combine: ... in X\" -> \"Makes: Y\"", () => {
  const say = focusOf(`s:${Q}:hail`)
  assert.equal(questFocusLine(say), "Say: 'blades' to Kalatrina Plossen")
  const go = focusOf(`s:${Q}:keys`)
  assert.equal(questNodeStepKind(must(build().byKey, `s:${Q}:keys`), allDetails), 'travel')
  assert.equal(questFocusLine(go), 'Go to: The Plane of Sky')
  const brew = focusOf('i:swamp tea')
  assert.equal(questFocusLine(brew), 'Combine, 0 of 2 in hand: ○ Water Flask (0 of 1), ○ Bog Muck ×2 (0 of 2) in Brew Barrel → Makes: Swamp Tea')
  assert.equal(brew.inputs[1]?.count, 2)
})

test('faction gate: "Reach: Deepwater Knights Warmly (you: Kindly)", short of it, met, or no dump', () => {
  const gate = 'g:Deepwater Knights:Warmly'
  const f = focusOf(gate)
  assert.equal(questFocusLine(f), 'Reach: Deepwater Knights Warmly (you: Kindly)')
  assert.equal(f.status.text, "Can't yet: you are Kindly, it needs Warmly")
  assert.equal(focusOf(gate, build(), { 'Deepwater Knights': 'Ally' }).status.text, 'Met')
  assert.equal(focusOf(gate, build(), {}).status.text, "Can't check: load a faction dump (/outputfile faction)")
})

test('a sub-quest node: "Do quest: Zimel\'s Blades" -> "Reward: SoulFire"', () => {
  assert.equal(questFocusLine(focusOf("q:Zimel's Blades (SoulFire)")), "Do quest: Zimel's Blades → Reward: SoulFire")
})

test('a quest name drops a trailing bracket only when it repeats the item; a maker step is said shortly', () => {
  assert.equal(questSourceName("Zimel's Blades (SoulFire)", 'SoulFire'), "Zimel's Blades")
  assert.equal(questSourceName("Zimel's Blades (SoulFire)", 'soulfire', "Zimel's Blades (SoulFire)"), "Zimel's Blades")
  assert.equal(questSourceName('Bard Lambent Gems (Ruby)', 'Lambent Stone'), 'Bard Lambent Gems (Ruby)')
  assert.equal(questSourceName('Ruby Quest', undefined), 'Ruby Quest')
  assert.equal(questMakerWords({ kind: 'hand', npc: 'Rysva To`Biath', verb: 'Give 1000 platinum + Torn, burnt book + Torn, Frost covered book to Rysva To`Biath' }), 'Give … to Rysva To`Biath')
  assert.equal(questMakerWords({ kind: 'hand', npc: 'Oracle of K`Arnon', verb: 'Give Book of Scale to Oracle of K`Arnon' }), 'Give Book of Scale to Oracle of K`Arnon')
  assert.equal(questMakerWords({ kind: 'kill', npc: 'Lady Vox', verb: 'Kill Lady Vox for Torn, Frost covered book' }), 'Kill Lady Vox')
})

test('a done step says so; the overlay carries the same words as its hover line, through the payload', () => {
  const g = build({}, { [`${Q}|${NOBILITY}`]: true })
  assert.deepEqual(focusOf(NOBILITY, g).status, { tone: 'done', text: 'Done', all: [] })
  const rows = questOverlayRows({ graph: build(), standings: KINDLY, ticks: {}, full: false, loading: false, npcs: {}, recent: [], details: allDetails })
  const row = rows.find((r) => r.key === NOBILITY)
  assert.deepEqual(row?.focus, { inVerb: 'Turn in', inputs: [{ label: "SoulFire (0 of 1; from: Zimel's Blades)", done: false }], outVerb: 'Reward', outputs: ['Blessing of Nobility'] })
  assert.deepEqual(row?.focus, questOverlayFocus(focusOf(NOBILITY)))
  const loot = rows.find((r) => r.key === 'i:ghoulbane')
  assert.deepEqual(loot?.focus, { inVerb: 'Loot', inputs: [{ label: 'Ghoulbane (0 of 1)', done: false }], tail: 'from The froglok shin lord' })
  const back = parseQuestOverlay(JSON.stringify(buildQuestOverlayPayload({ loaded: true, plan: 1, rows })))
  assert.deepEqual(back.rows.find((r) => r.key === NOBILITY)?.focus, row?.focus)
  assert.deepEqual(back.rows.find((r) => r.key === 'i:ghoulbane')?.focus, loot?.focus)
})

// Owner, 2026-12-03, Warmly with Deepwater Knights and holding SoulFire: Blessing of Nobility's input is the
// sub-quest node "Zimel's Blades (SoulFire)", and the step read not ready while Blessing of Sacrifice (its
// Ghoulbane held) was. A sub-quest input is satisfied when the item it gives is held, or the sub-quest is done.
const WARM = { 'Deepwater Knights': 'Warmly' }
const Z = "q:Zimel's Blades (SoulFire)"

test('SoulFire held: the sub-quest input is in hand; with Dason\'s step done Blessing of Nobility is ready like Sacrifice', () => {
  const g = build({ soulfire: 1, ghoulbane: 1 }, { [`${Q}|s:${Q}:dason`]: true }, WARM)
  assert.equal(must(g.byKey, Z).state, 'held')
  assert.equal(must(g.byKey, NOBILITY).state, 'ready')
  assert.equal(must(g.byKey, 'i:blessing of sacrifice').state, 'ready')
  const f = focusOf(NOBILITY, g, WARM)
  assert.equal(questFocusLine(f), 'Turn in: SoulFire (1 of 1) → Reward: Blessing of Nobility')
  // Warmly by points only: the step reads "Ready if" its /con agrees (2026-12-04)
  assert.equal(f.status.text, 'Ready if: your /con of Inte Akera shows Warmly or better (Deepwater Knights: Warmly)')
})

test("SoulFire held but Dason's 500 platinum step not done: the one line says that is what is left", () => {
  // the coin-only give that spawns Inte Akera: the log cannot prove it (a hand-in names no item), so it is a tick
  const g = build({ soulfire: 1, ghoulbane: 1 }, {}, WARM)
  assert.equal(must(g.byKey, Z).state, 'held')
  assert.equal(must(g.byKey, NOBILITY).state, 'todo')
  // Dason spawns Inte Akera: every step at Inte waits on it, Sacrifice too (questSpawn.ts)
  assert.equal(must(g.byKey, 'i:blessing of sacrifice').state, 'todo')
  assert.equal(focusOf(NOBILITY, g, WARM).status.text, 'Spawn first: give 500 platinum to Dason Goldblade (spawns Inte Akera)')
})

test('the sub-quest ticked done on its own page satisfies the input; the node\'s own untick still wins', () => {
  const root = "Zimel's Blades (SoulFire)|r:Zimel's Blades (SoulFire)"
  const g = build({}, { [root]: true, [`${Q}|s:${Q}:dason`]: true }, WARM)
  assert.equal(must(g.byKey, Z).state, 'done')
  assert.equal(must(g.byKey, NOBILITY).state, 'ready')
  assert.deepEqual(focusOf(NOBILITY, g, WARM).inputs[0], { name: 'SoulFire', item: 'SoulFire', tally: 'done', done: true })
  const back = build({}, { [root]: true, [`${Q}|${Z}`]: false }, WARM)
  assert.equal(must(back.byKey, Z).state, 'todo')
})

test('a met standing is no "Can\'t yet" and no needs mark; one short still is', () => {
  const done = { [`${Q}|s:${Q}:dason`]: true }
  // met by points: no "Can't yet", but a "Ready if" the /con agrees (2026-12-04)
  assert.deepEqual(focusOf(NOBILITY, build({ soulfire: 1 }, done, WARM), WARM).status, { tone: 'unknown', text: 'Ready if: your /con of Inte Akera shows Warmly or better (Deepwater Knights: Warmly)', all: ['your /con of Inte Akera shows Warmly or better (Deepwater Knights: Warmly)'] })
  assert.equal(focusOf(NOBILITY, build({ soulfire: 1 }, done, KINDLY), KINDLY).status.text, "Can't yet: needs Deepwater Knights Warmly (you: Kindly)")
})

test("the page's cautions (owner 2026-12-04): the step's note, and a loss on a faction a gate of the graph needs, while the step is open", () => {
  const T = 'Torrid F'
  const kill = step({
    id: 'inte',
    part: 'V',
    kind: 'kill',
    text: 'Kill Inte Akera and loot the soul - be quick, he will eventually despawn .',
    npc: 'Inte Akera',
    receives: ['Soul of the Virtuous'],
    factions: [
      { faction: 'Deepwater Knights', up: false, amount: -750, from: 'mob' },
      { faction: 'High Council of Erudin', up: false, amount: -112, from: 'mob' },
      { faction: 'Heretics', up: true, amount: 112, from: 'mob' }
    ]
  })
  const final = step({ id: 'luxio', part: 'F', kind: 'give', text: 'Give Luxio the soul', npc: 'Luxio Nulsis', gives: [{ item: 'Soul of the Virtuous' }], receives: ['Torrid Corruptor'], gate: { faction: 'Deepwater Knights', standing: 'Warmly', text: 'Warmly' } })
  const d: QuestDetailIndex = { ...details, [T]: detailWith([kill, final]) }
  const g = (held: Record<string, number> = {}) => buildQuestGraph(input([entry(T, { rewards: [{ name: 'Torrid Corruptor' }] })], { details: d, evidence: { ...EMPTY_QUEST_EVIDENCE, held } }))
  const open = g()
  const f = questFocus(must(open.byKey, 'i:soul of the virtuous'), { byKey: open.byKey, standings: {}, details: d })
  assert.equal(f.note, 'Be quick, he will eventually despawn.')
  // only the loss the graph's gate cares about; High Council is in the marks, not here
  assert.deepEqual(f.factionCost, ["Lowers Deepwater Knights (-750) (the mob's faction); Warmly with it is needed at another step"])
  // the step done: the cost is history, the note stays the page's words
  const done = g({ 'soul of the virtuous': 1 })
  const after = questFocus(must(done.byKey, 'i:soul of the virtuous'), { byKey: done.byKey, standings: {}, details: d })
  assert.equal(after.factionCost, undefined)
  assert.equal(after.note, 'Be quick, he will eventually despawn.')
})

test('"How to raise" is offered for each faction a gate of the step still needs, never for a met one or a done step', () => {
  assert.deepEqual(focusOf(NOBILITY).raise, ['Deepwater Knights'])
  assert.deepEqual(focusOf(NOBILITY, build(), {}).raise, ['Deepwater Knights'], 'no faction dump: unknown is not met')
  assert.equal(focusOf(NOBILITY, build({}, {}, WARM), WARM).raise, undefined)
  assert.equal(focusOf('s:Avenger F:dason').raise, undefined, 'no gate, no fold')
})
