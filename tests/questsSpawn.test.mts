// A step that says it spawns an NPC comes before every step of its quest acting on that NPC (owner,
// 2026-12-03, The Fiery Avenger's "Kill Miragul" node: "it's not obvious that you need to turn something in
// to get him to fight you"; shared/quests/questSpawn.ts, questStepTree.ts linkSpawns). The parser, the edges
// (Miragul; Dason to both Blessings, the final and a kill of Inte Akera), the loop guard, a name that must
// not match, readiness, the focus lines and the overlay; then a property over the real files.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import questDetailsJson from '../src/renderer/src/data/eqlegends/questDetails.json'
import questItemsJson from '../src/renderer/src/data/eqlegends/questItems.json'
import questNpcsJson from '../src/renderer/src/data/eqlegends/questNpcs.json'
import questsJson from '../src/renderer/src/data/eqlegends/quests.json'
import { questFocus } from '../src/shared/quests/questFocus'
import { buildQuestGraph, must } from '../src/shared/quests/questGraph'
import type { QuestGraph } from '../src/shared/quests/questGraphTypes'
import { questOverlayFocus, questOverlayRows } from '../src/shared/quests/questOverlay'
import { hydrateQuestPack, type QuestPackFiles } from '../src/shared/quests/questPackCodec'
import { questStepLacks } from '../src/shared/quests/questReady'
import { questNpcFold, questNpcShortForms, questSpawnPairs, questSpawnSays } from '../src/shared/quests/questSpawn'
import { EMPTY_QUEST_EVIDENCE, type QuestStep } from '../src/shared/quests/types'
import type { QuestEntry } from '../src/shared/types'
import { detailWith, entry, input, step } from './questsGraphFixtures.mts'

test('the parser: "to spawn X", "will spawn X", "spawning X", "X will spawn", "X spawns"; the name whole, never despawn', () => {
  assert.ok(questSpawnSays("Hand Miragul's Phylactery to the Lich of Miragul to spawn Miragul", 'Miragul'))
  assert.ok(questSpawnSays('Doing so will spawn Inte Akera in the Windmill on Island 4', 'Inte Akera'))
  assert.ok(questSpawnSays('Give Telin Darkforest the Refined Ancient Sword, spawning Faelin Bloodbriar', 'Faelin Bloodbriar'))
  assert.ok(questSpawnSays('Once Vorash dies, Xenevorash will spawn. Kill Xenevorash', 'Xenevorash'))
  assert.ok(questSpawnSays('Say the phrase so the Sister of the Spire spawns on Drake Island', 'Sister of the Spire'))
  assert.ok(questSpawnSays('Give Greater Lightstone to Khrix Fritchoff; Khrix`s Abomination spawns behind his closet', "Khrix's Abomination"))
  // the fold: case, an article, a leading '#', any quote mark
  assert.ok(questSpawnSays('... to spawn #Miragul', 'Miragul'))
  assert.ok(questSpawnSays('... to spawn the monstrous zombie', 'a Monstrous Zombie'))
  assert.equal(questNpcFold('#The Lich of  Miragul'), 'lich of miragul')
  // never: a longer name, an item of his, a despawn, a word before the name that is part of another name
  assert.equal(questSpawnSays("Hand Miragul's Phylactery to the Lich of Miragul to spawn Miragul", 'Lich of Miragul'), false)
  assert.equal(questSpawnSays("Give the note to spawn Miragul's Phylactery", 'Miragul'), false)
  assert.equal(questSpawnSays('Natasha Whitewater will despawn 5 minutes after', 'Natasha Whitewater'), false)
  assert.equal(questSpawnSays('Upon turn in an aggro Enraged spectral librarian will spawn.', 'a Spectral librarian'), false)
  assert.equal(questSpawnSays('Slay Venril Sathir (spawned version) in Karnor', 'Venril Sathir'), false)
})

test('a name that must not match: "Lich of Miragul" is not Miragul, and "Stanos Herkanor" is not "Stanos"', () => {
  const s = (id: string, text: string, npc: string, order: number) => ({ id, text, npc, order })
  const steps = [
    s('lich', "Hand Miragul's Phylactery to the Lich of Miragul to spawn Miragul", 'Lich of Miragul', 1),
    s('klich', 'Kill the Lich of Miragul', 'Lich of Miragul', 2),
    s('anson', 'Hand Stanos\' Pouch to Anson Mcbale to spawn Stanos Herkanor', 'Anson Mcbale', 3),
    s('short', 'Turn both parchments in to Stanos', 'Stanos', 4),
    s('long', 'Kill Stanos Herkanor', 'Stanos Herkanor', 5)
  ]
  const pairs = questSpawnPairs(steps).map((p) => `${p.spawner.id}>${p.target.id}`)
  // the Lich's own steps are never spawned by the Lich; only the long name is the one Anson spawns
  assert.deepEqual(pairs, ['anson>long'])
})

test('the short form, from the real lines: "to spawn Renux" is Renux Herkanor; a lower-case, shared or title word is no name', () => {
  const s = (id: string, text: string, npc: string, order: number): { id: string; text: string; npc: string; order: number; note?: string } => ({ id, text, npc, order })
  const noted = (x: ReturnType<typeof s>, note: string): ReturnType<typeof s> => ({ ...x, note })
  const pairs = (steps: ReturnType<typeof s>[]): string[] => questSpawnPairs(steps).map((p) => `${p.spawner.id}>${p.target.id}`)
  // Rogue Epic Quest's Checklist (rev 204770) and Stanos' Head: the owner, "spawns a mob Renux Herkanor which you kill"
  assert.deepEqual(pairs([s('yendar', 'Give Tattered Parchment and Book of Souls to Yendar Starpyre to spawn Renux. Kill Renux Herkanor , loot Translated Parchment and, if it drops, Jagged Diamond Dagger*.', 'Yendar Starpyre', 9), s('renux', 'Kill Renux Herkanor', 'Renux Herkanor', 10)]), ['yendar>renux'])
  // Wizard Epic Quest, Cleric Epic Quest, Coldain Ring Quests (its note: "Doldigun respawns when the giant named Valorankt Zekkin dies")
  assert.deepEqual(pairs([s('dargon', 'Give note to Dargon to spawn Arantir, then hail him.', 'Dargon', 1), s('arantir', 'Give Arantir Karondor the Blue Crystal Staff, Gnarled Staff, and Staff of Gabstik', 'Arantir Karondor', 2)]), ['dargon>arantir'])
  assert.deepEqual(pairs([s('omat', 'Give Heart of Zordak Ragefire to Omat Vastsea – receive Orb of Vapor (Do NOT do this until ready to turn all orbs into Jhassad, as this step spawns Jhassad for the final turn in)', 'Omat Vastsea', 1), s('jhassad', 'Give Jhassad Oceanson the three orbs', 'Jhassad Oceanson', 2)]), ['omat>jhassad'])
  assert.deepEqual(pairs([noted(s('val', 'Kill Valorankt Zekkin so Doldigun Steinwielder respawns', 'Valorankt Zekkin', 1), 'Doldigun respawns when the giant named Valorankt Zekkin dies'), s('dold', 'Kill Doldigun Steinwielder', 'Doldigun Steinwielder', 2)]), ['val>dold'])
  // Druid Epic Quest: "corrupted" is lower case and opens five NPC names; Shaman Epic Quest: "spawn the spirit" is a lesser
  // spirit, not Spirit Sentinel; Princess Lenya (Quest): "The princess spawns" is a title in lower case
  assert.deepEqual(pairs([noted(s('calf', 'Kill corrupted wooly mammoth (level 30) in Everfrost Peaks', 'corrupted wooly mammoth', 1), 'To spawn the corrupted mammoth, kill wooly mammoth calves (placeholders) until you spawn the tainted wooly mammoth.'), noted(s('sea', 'Kill Corrupted Seahorse (level 53) in Kedge Keep', 'Corrupted Seahorse', 2), 'To spawn the corrupted seahorse, kill seahorses until you spawn a tainted seahorse'), s('cyc', 'Kill Corrupted seafury cyclops (level 52)', 'Corrupted seafury cyclops', 3)]), [])
  assert.deepEqual(pairs([noted(s('peg', 'Kill Peg Leg', 'Peg Leg', 1), 'Have the cleric pull the mob, in this case Peg Leg, and kill him to spawn the spirit.'), s('sent', 'Give the booklet to the Spirit Sentinel', 'Spirit Sentinel', 2)]), [])
  assert.deepEqual(pairs([noted(s('fish', 'Find a royal fish in Lake Rathetear and say hail to it', 'a royal fish', 1), 'The princess spawns in place of the royal fish.'), s('lenya', 'Give Princess Lenya Thex the note', 'Princess Lenya Thex', 2)]), [])
  assert.deepEqual([...questNpcShortForms(['Renux Herkanor', 'Stanos', 'Stanos Herkanor', 'Corrupted Seahorse', 'Corrupted brownie', 'Lord Grimrot', 'Peg Leg', 'a lesser spirit'])], [['renux herkanor', 'renux']])
})

test('Rogue Epic: the Yendar hand-in waits before the Renux kill it spawns, never on the final turn-in', () => {
  const R = 'Rogue S'
  const steps = [
    step({ id: 'tat', part: 'Travel', kind: 'give', text: 'Take Scribbled Parchment to Yendar Starpyre. Receive Tattered Parchment.', npc: 'Yendar Starpyre', gives: [{ item: 'Scribbled Parchment' }], receives: ['Tattered Parchment'] }),
    step({ id: 'book', part: 'Book of Souls', kind: 'get', text: 'Obtain Book of Souls', needs: [{ item: 'Book of Souls' }] }),
    step({ id: 'yendar', part: 'Renux', kind: 'give', text: 'Give Tattered Parchment and Book of Souls to Yendar Starpyre to spawn Renux.', npc: 'Yendar Starpyre', gives: [{ item: 'Tattered Parchment' }, { item: 'Book of Souls' }] }),
    step({ id: 'renux', part: 'Renux', kind: 'kill', text: 'Kill Renux Herkanor', npc: 'Renux Herkanor', receives: ['Translated Parchment'] }),
    step({ id: 'box', part: 'General', kind: 'give', text: 'Return Translated Parchment to Stanos Herkanor. Receive a Sealed Box.', npc: 'Stanos Herkanor', gives: [{ item: 'Translated Parchment' }], receives: ['Sealed Box'] }),
    step({ id: 'final', part: 'Final', kind: 'give', text: 'Turn in Sealed Box to Stanos Herkanor to receive Ragebringer!', npc: 'Stanos Herkanor', gives: [{ item: 'Sealed Box' }], receives: ['Ragebringer'] })
  ]
  const g = buildQuestGraph(input([entry(R, { rewards: [{ name: 'Ragebringer' }] })], { details: { [R]: detailWith(steps) } }))
  const yendar = `s:${R}:yendar`
  const kill = 'i:translated parchment'
  assert.ok(must(g.byKey, kill).kids.includes(yendar), 'the kill waits on the hand-in that spawns Renux')
  assert.deepEqual(must(g.byKey, yendar).spawns, ['Renux Herkanor'])
  assert.ok(!must(g.byKey, `r:${R}`).kids.includes(yendar), 'not on the final turn-in')
})

const Q = 'Avenger S'
const fiery = [
  step({ id: 'oracle', part: 'Miragul', kind: 'give', text: 'Turn in Book of Scale to the Oracle', npc: 'Oracle of K`Arnon', gives: [{ item: 'Book of Scale' }], receives: ["Miragul's Phylactery"] }),
  step({ id: 'lich', part: 'Miragul', kind: 'give', text: "Hand Miragul's Phylactery to the Lich of Miragul to spawn Miragul", npc: 'Lich of Miragul', gives: [{ item: "Miragul's Phylactery" }] }),
  step({ id: 'kill', part: 'Miragul', kind: 'kill', text: 'Obtain Miragul\'s Robe and Miragul\'s Head by killing Miragul', npc: 'Miragul', receives: ["Miragul's Robe", "Miragul's Head"] }),
  step({ id: 'dason', part: 'Final', kind: 'give', text: 'Give Dason Goldblade 500pp to spawn Inte Akera -- Doing so will spawn Inte Akera in the Windmill', npc: 'Dason Goldblade', coin: '500 platinum' }),
  step({ id: 'noble', part: 'Final', kind: 'give', text: 'Give Inte Akera the Soulfire ALONE', npc: 'Inte Akera', gives: [{ item: 'SoulFire' }], receives: ['Blessing of Nobility'] }),
  step({ id: 'sac', part: 'Final', kind: 'give', text: 'Give Inte Akera the Ghoulbane ALONE', npc: 'Inte Akera', gives: [{ item: 'Ghoulbane' }], receives: ['Blessing of Sacrifice'] }),
  step({ id: 'kinte', part: 'Final', kind: 'kill', text: 'Kill Inte Akera for his scale', npc: 'Inte Akera', receives: ['Scale of Inte'] }),
  step({ id: 'final', part: 'Final', kind: 'give', text: 'Give Inte Akera the head, robe, scale and both blessings', npc: 'Inte Akera', gives: [{ item: "Miragul's Head" }, { item: "Miragul's Robe" }, { item: 'Blessing of Nobility' }, { item: 'Blessing of Sacrifice' }, { item: 'Scale of Inte' }], receives: ['Fiery Avenger'] })
]
const quest = entry(Q, { rewards: [{ name: 'Fiery Avenger' }] })
const D = { [Q]: detailWith(fiery) }
const build = (ticks: Record<string, boolean> = {}, held: Record<string, number> = {}, handIns = EMPTY_QUEST_EVIDENCE.handIns, combineYields = true) =>
  buildQuestGraph(input([quest], { details: D, progress: { ticks, plan: [], pins: [] }, evidence: { ...EMPTY_QUEST_EVIDENCE, held, handIns }, options: { combineYields } }))
const key = (id: string): string => `s:${Q}:${id}`
const ROOT = `r:${Q}`
const KILL = "i:miragul's robe"
const DASON = key('dason')

test('Miragul: the kill waits on the hand-in that spawns him, and that hand-in no longer hangs on the final', () => {
  const g = build()
  assert.ok(must(g.byKey, KILL).kids.includes(key('lich')))
  assert.deepEqual(must(g.byKey, key('lich')).parents, [KILL])
  assert.ok(!must(g.byKey, ROOT).kids.includes(key('lich')))
  assert.deepEqual(must(g.byKey, key('lich')).spawns, ['Miragul'])
  assert.deepEqual(must(g.byKey, KILL).spawnedBy, [key('lich')])
  // split (the default): the Head's own node is the same kill, so it waits on the Lich hand-in too
  const split = build(undefined, undefined, undefined, false)
  assert.deepEqual(must(split.byKey, key('lich')).parents, [KILL, "i:miragul's head"])
  assert.deepEqual(must(split.byKey, "i:miragul's head").spawnedBy, [key('lich')])
})

test('Dason spawns Inte Akera: both Blessings and the kill wait on him; the final already does, through them', () => {
  const g = build()
  for (const k of ['i:blessing of nobility', 'i:blessing of sacrifice', 'i:scale of inte']) {
    assert.ok(must(g.byKey, k).kids.includes(DASON), k)
    assert.deepEqual(must(g.byKey, k).spawnedBy, [DASON], k)
  }
  const root = must(g.byKey, ROOT)
  assert.deepEqual(root.spawnedBy, [DASON])
  assert.ok(!root.kids.includes(DASON))
  assert.deepEqual(must(g.byKey, DASON).spawns, ['Inte Akera'])
  assert.deepEqual([...must(g.byKey, DASON).parents].sort(), ['i:blessing of nobility', 'i:blessing of sacrifice', 'i:scale of inte'])
})

test('readiness: the kill is not ready until the spawn step is done, by a tick or a hand-in the log saw', () => {
  assert.equal(must(build().byKey, KILL).state, 'todo')
  assert.equal(must(build({ [`${Q}|${key('lich')}`]: true }).byKey, KILL).state, 'ready')
  const seen = build({}, {}, [{ ts: 1, npc: 'Lich of Miragul', item: "Miragul's Phylactery", count: 1 }])
  assert.equal(must(seen.byKey, key('lich')).state, 'done')
  assert.equal(must(seen.byKey, KILL).state, 'ready')
  // a coin-only spawn (Dason) is a tick: Sacrifice with its Ghoulbane held still waits on it
  assert.equal(must(build({}, { ghoulbane: 1 }).byKey, 'i:blessing of sacrifice').state, 'todo')
  assert.equal(must(build({ [`${Q}|${DASON}`]: true }, { ghoulbane: 1 }).byKey, 'i:blessing of sacrifice').state, 'ready')
})

test('the focus lines: "Spawn first: …" on the kill, "Spawns: Miragul" on the hand-in; the lacks say it once', () => {
  const g = build({ [`${Q}|${key('oracle')}`]: true })
  const ctx = { byKey: g.byKey, standings: {} }
  const kill = questFocus(must(g.byKey, KILL), ctx)
  // the spawn step's list verb, then whom it spawns
  assert.equal(kill.status.text, "Spawn first: give Miragul's Phylactery to Lich of Miragul (spawns Miragul)")
  assert.equal(kill.status.tone, 'blocked')
  assert.equal(kill.spawnFirst, kill.status.text)
  assert.equal(questFocus(must(g.byKey, key('lich')), ctx).spawns, 'Spawns: Miragul')
  const lacks = questStepLacks(must(g.byKey, KILL), g, {})
  assert.deepEqual(lacks.map((l) => l.kind), ['spawn'])
  // done: no "Spawn first" line
  const done = build({ [`${Q}|${key('lich')}`]: true })
  assert.equal(questFocus(must(done.byKey, KILL), { byKey: done.byKey, standings: {} }).spawnFirst, undefined)
})

test('the overlay: the kill row lacks the spawn step, the hand-in row carries "Spawns: Miragul"', () => {
  const g = build({ [`${Q}|${key('oracle')}`]: true })
  const rows = questOverlayRows({ graph: g, standings: {}, ticks: {}, full: false, loading: false, npcs: {}, recent: [], details: D })
  const kill = rows.find((r) => r.key === KILL)
  assert.ok(kill?.lacks.some((l) => l.kind === 'spawn' && l.label.endsWith('(spawns Miragul)')))
  assert.equal(rows.find((r) => r.key === key('lich'))?.focus?.spawns, 'Spawns: Miragul')
  assert.equal(questOverlayFocus(questFocus(must(g.byKey, KILL), { byKey: g.byKey, standings: {} })).spawns, undefined)
})

test('a step between them (Torrid: Dason, then "Invis and run up", then the kill) keeps the page order; the kill still waits on Dason', () => {
  const T = 'Torrid S'
  const steps = [
    step({ id: 'dason', part: 'V', kind: 'give', text: 'Give Dason Goldblade 500pp to spawn Inte Akera inside the Windmill - be quick, he will eventually despawn .', npc: 'Dason Goldblade', coin: '500 platinum' }),
    step({ id: 'invis', part: 'V', kind: 'other', text: 'Invis and run up to the Windmill on Island 4' }),
    step({ id: 'kill', part: 'V', kind: 'kill', text: 'Kill Inte Akera and loot the Soul', npc: 'Inte Akera', receives: ['Soul of the Virtuous'] }),
    step({ id: 'luxio', part: 'F', kind: 'give', text: 'Give Luxio the soul', npc: 'Luxio Nulsis', gives: [{ item: 'Soul of the Virtuous' }], receives: ['Torrid Corruptor'] })
  ]
  const g = (ticks: Record<string, boolean> = {}) => buildQuestGraph(input([entry(T, { rewards: [{ name: 'Torrid Corruptor' }] })], { details: { [T]: detailWith(steps) }, progress: { ticks, plan: [], pins: [] } }))
  const kill = must(g().byKey, 'i:soul of the virtuous')
  assert.deepEqual(kill.kids, [`s:${T}:invis`])
  assert.deepEqual(must(g().byKey, `s:${T}:invis`).kids, [`s:${T}:dason`])
  assert.deepEqual(kill.spawnedBy, [`s:${T}:dason`])
  // Dason is no kid of the kill, yet the kill's panel and overlay row still say what spawns Inte
  const open = g()
  const f = questFocus(must(open.byKey, 'i:soul of the virtuous'), { byKey: open.byKey, standings: {} })
  assert.equal(f.spawnFirst, 'Spawn first: give 500 platinum to Dason Goldblade (spawns Inte Akera)')
  assert.deepEqual(questStepLacks(must(open.byKey, 'i:soul of the virtuous'), open, {}).map((l) => l.kind), ['item', 'spawn'])
  // Dason's own line: whom he spawns; the page's caution split off his line is his note (questStepRole.ts, owner
  // 2026-12-04), said once: not again beside "Spawns" (the overlay card says the note among the marks)
  const dason = questFocus(must(open.byKey, `s:${T}:dason`), { byKey: open.byKey, standings: {} })
  assert.equal(dason.spawns, 'Spawns: Inte Akera')
  assert.equal(dason.note, 'Be quick, he will eventually despawn.')
  assert.equal(dason.spawnsNote, undefined)
  assert.equal(questOverlayFocus(dason).spawns, 'Spawns: Inte Akera')
})

test('no loop: a spawn step that takes the NPC step\'s own loot is refused and keeps its old place', () => {
  const L = 'Loop S'
  const steps = [
    step({ id: 'kbob', part: 'A', kind: 'kill', text: 'Kill Bob', npc: 'Bob', receives: ["Bob's Ear"] }),
    step({ id: 'alice', part: 'A', kind: 'give', text: "Give Bob's Ear to Alice to spawn Bob", npc: 'Alice', gives: [{ item: "Bob's Ear" }], receives: ['Ring'] })
  ]
  const g = buildQuestGraph(input([entry(L, { rewards: [{ name: 'Ring' }] })], { details: { [L]: detailWith(steps) } }))
  const bob = must(g.byKey, "i:bob's ear")
  assert.deepEqual(bob.kids, [])
  assert.equal(bob.spawnedBy, undefined)
  assert.deepEqual(must(g.byKey, `r:${L}`).kids, ["i:bob's ear"])
  assert.equal(hasCycle(g), false)
})

function hasCycle(g: QuestGraph): boolean {
  const state = new Map<string, number>()
  const visit = (k: string): boolean => {
    const s = state.get(k)
    if (s === 1) return true
    if (s === 2) return false
    state.set(k, 1)
    const loop = (g.byKey.get(k)?.kids ?? []).some(visit)
    state.set(k, 2)
    return loop
  }
  return g.nodes.some((n) => visit(n.key))
}

function reaches(g: QuestGraph, from: string, to: string): boolean {
  const seen = new Set<string>()
  const walk = (k: string): boolean => {
    if (k === to) return true
    if (seen.has(k)) return false
    seen.add(k)
    return (g.byKey.get(k)?.kids ?? []).some(walk)
  }
  return walk(from)
}

const REAL: QuestPackFiles = {
  details: questDetailsJson as unknown as QuestPackFiles['details'],
  items: questItemsJson as unknown as QuestPackFiles['items'],
  npcs: questNpcsJson as unknown as QuestPackFiles['npcs'],
  quests: questsJson.quests
}

test('the real files: every NPC step a step spawns waits on that step, by a path, and no graph has a loop', () => {
  const full = hydrateQuestPack(REAL)
  const cat = new Map<string, QuestEntry>(REAL.quests.map((x) => [x.page, x as QuestEntry]))
  let links = 0
  for (const q of cat.values()) {
    const steps: QuestStep[] = full.details[q.page]?.steps ?? []
    if (!steps.some((s) => /spawn/i.test(s.text))) continue
    const g = buildQuestGraph({ quests: [q], catalog: (p) => cat.get(p), details: full.details, items: full.items, npcs: full.npcs, options: { fanOut: 1000 } })
    assert.equal(hasCycle(g), false, q.page)
    for (const n of g.nodes) {
      for (const s of n.spawnedBy ?? []) {
        links++
        assert.ok(reaches(g, n.key, s), `${q.page}: ${n.key} does not wait on ${s}`)
        assert.ok((g.byKey.get(s)?.spawns?.length ?? 0) > 0, `${q.page}: ${s} spawns nothing`)
      }
    }
  }
  assert.ok(links > 0)
})
