// A quest's kill step ticked from the log (owner, 2026-12-05: "why does my kill not register in the quest
// for lord?"; then "it should show i looted stuff from the corpse.. only way i can do that is if i was in
// the group that killed the guy"): the progression module's credited kill (your blow or your bound pet's,
// the Leveling tab's) and the loot from the NPC's corpse. The rows are the engine's, as it folds
// tests/fixtures/quest-kill-credit.log (the owner's lines, scrubbed): engine/crates/fold/tests/quest_kill_credit.rs.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import questDetailsJson from '../src/renderer/src/data/eqlegends/questDetails.json'
import questItemsJson from '../src/renderer/src/data/eqlegends/questItems.json'
import questNpcsJson from '../src/renderer/src/data/eqlegends/questNpcs.json'
import questsJson from '../src/renderer/src/data/eqlegends/quests.json'
import type { LootEvent, QuestEntry } from '../src/shared/types'
import { buildQuestGraph, must } from '../src/shared/quests/questGraph'
import { graphEvidenceRead, sameGraphEvidence } from '../src/shared/quests/questGraphReuse'
import { buildQuestEvidence, corpsesFrom, creditedKillsFrom, questCountKey, type CreditedKillColumns } from '../src/shared/quests/questEvidence'
import { questNodeLog } from '../src/shared/quests/questNodeLog'
import { hydrateQuestPack, type QuestPackFiles } from '../src/shared/quests/questPackCodec'
import type { QuestEvidence } from '../src/shared/quests/types'
import { detailWith, entry, step } from './questsGraphFixtures.mts'

/** The owner's kill and loot, 2026-12-05 15:21 (America/Los_Angeles, the engine test's zone). */
const SLAIN = Date.UTC(2026, 11, 5, 23, 21, 39)
const LOOTED = SLAIN + 4_000
const ZONE = 'The Southern Plains of Karana 1 (Awakened)'
const corpseLoot: LootEvent[] = [
  { ts: LOOTED, item: 'Burning Soul of the Pestilent', source: 'Lord Grimrot', zone: ZONE },
  { ts: LOOTED, item: 'Pestilence Scythe +1', source: 'Lord Grimrot', zone: ZONE },
  { ts: LOOTED + 1_000, item: 'Pestilence Scythe +1', source: 'Lord Grimrot', zone: ZONE }
]
/** The progression columns: the pet's two killing blows (credit 1), as quest_kill_credit.rs folds them. */
const petKills: CreditedKillColumns = { killTs: [SLAIN - 3_000, SLAIN], killCredit: [1, 1], killName: [0, 1], killNames: ['Lord Grimrot pet', 'Lord Grimrot'] }

const evidence = (o: { loot?: LootEvent[]; kills?: CreditedKillColumns; held?: Record<string, number> }): QuestEvidence =>
  buildQuestEvidence({
    held: o.held ?? {},
    turnIns: [],
    loot: o.loot ?? [],
    standings: {},
    itemKey: questCountKey,
    ...(o.kills === undefined ? {} : { kills: creditedKillsFrom(o.kills) })
  })

test('the newest loot from each corpse, by mob key; no source and a Reward Chest name no corpse', () => {
  const c = corpsesFrom([
    ...corpseLoot,
    { ts: LOOTED - 9_000, item: 'Bone Chips', source: 'a ghoul cavalier' },
    { ts: LOOTED, item: 'Rusty Dagger' },
    { ts: LOOTED, item: 'Crawl Coin', source: 'Reward Chest' }
  ])
  assert.deepEqual(Object.keys(c).sort(), ['a ghoul cavalier', 'lord grimrot'])
  assert.deepEqual(c['lord grimrot'], { ts: LOOTED + 1_000, npc: 'Lord Grimrot', item: 'Pestilence Scythe +1', zone: ZONE })
})

test('the newest credited kill of each NPC, with whose blow it was; a kill with no name names none', () => {
  const k = creditedKillsFrom({ killTs: [1, 2, 3, 4], killCredit: [0, 1, 0, 0], killName: [0, 0, -1, 1], killNames: ['Lord Grimrot', 'A ghoul cavalier'] })
  assert.deepEqual(k, { 'lord grimrot': { ts: 2, npc: 'Lord Grimrot', pet: true }, 'a ghoul cavalier': { ts: 4, npc: 'A ghoul cavalier', pet: false } })
  assert.deepEqual(creditedKillsFrom({ killTs: [1], killCredit: [0] }), {}, 'an archive folded before names were kept')
})

// The Torrid Corruptor's shape (tests/questsActionPlace.test.mts): "Kill Lord Grimrot" yields nothing and
// feeds the loot step after it. Holding that loot marks the kill done too (owner 2026-12-05: "if the point of a kill
// is for a loot, and they already have the loot, mark it complete"; tests/questsKillForLoot.test.mts), after the log's
// own kill or corpse.
const Q = 'Corruptor'
const steps = [
  step({ id: 'grim', part: 'Scythe', kind: 'give', text: 'Give Lord Grimrot the Dark Reaver', npc: 'Lord Grimrot', gives: [{ item: 'Dark Reaver' }] }),
  step({ id: 'kgrim', part: 'Scythe', kind: 'kill', text: 'Kill Lord Grimrot', npc: 'Lord Grimrot' }),
  step({ id: 'scythe', part: 'Scythe', kind: 'loot', text: 'Loot Pestilence Scythe', receives: ['Pestilence Scythe'] }),
  step({ id: 'inte', part: 'Virtuous', kind: 'kill', text: 'Kill Inte Akera', npc: 'Inte Akera', receives: ['Soul of the Virtuous'] }),
  step({ id: 'luxio', part: 'Final', kind: 'give', text: 'Give Luxio the scythe and the soul', npc: 'Luxio Nulsis', gives: [{ item: 'Pestilence Scythe' }, { item: 'Soul of the Virtuous' }], receives: ['Torrid Corruptor'] })
]
const q = entry(Q, { giver: 'Luxio Nulsis', rewards: [{ name: 'Torrid Corruptor' }] })
const KILL = 's:' + Q + ':kgrim'

function graph(ev: QuestEvidence, o: { since?: number; ticks?: Record<string, boolean> } = {}) {
  return buildQuestGraph({
    quests: [q],
    catalog: (p) => (p === Q ? q : undefined),
    details: { [Q]: detailWith(steps) },
    items: {},
    npcs: {},
    evidence: ev,
    progress: { ticks: o.ticks ?? {}, plan: [], pins: [], ...(o.since === undefined ? {} : { since: { [Q]: o.since } }) },
    options: { countKey: questCountKey }
  })
}

test('the reported case: with no kill row and its loot not held, the kill step is todo; its loot held, it is done', () => {
  const none = graph(evidence({}))
  assert.equal(must(none.byKey, KILL).state, 'todo')
  // owner, 2026-12-06: the scythe is the point of the kill, so the scythe marks it
  assert.equal(questNodeLog(must(none.byKey, KILL), undefined).text, 'Done once Pestilence Scythe is in your inventory export, or once the step it goes into is done; or tick it yourself')
  const g = graph(evidence({ held: { 'pestilence scythe': 1 } }))
  assert.equal(must(g.byKey, 'i:pestilence scythe').state, 'held')
  assert.equal(must(g.byKey, KILL).why, 'loot', 'the owner, 2026-12-05: a held loot no longer waits on a kill row')
})

test('loot from the NPC corpse marks its kill step done, as log evidence', () => {
  const g = graph(evidence({ loot: corpseLoot, held: { 'pestilence scythe': 2 } }))
  const n = must(g.byKey, KILL)
  assert.equal(n.state, 'done')
  assert.equal(n.why, 'corpse')
  const line = questNodeLog(n, undefined)
  assert.equal(line.text, "Killed: you looted Pestilence Scythe +1 from Lord Grimrot's corpse (seen in your log)")
  assert.equal(line.ts, LOOTED + 1_000)
})

// The scythe held: the kill for it is done, and the log's kill speaks first (it has a time). Without the scythe the kill
// stays to do, kept as evidence (owner, 2026-12-06: "Yes, you can't use an item you auto sold or auto destroyed").
const SCYTHE = { 'pestilence scythe': 1 }

test("a bound pet's credited kill marks the kill step done, and says it was the pet's", () => {
  const n = must(graph(evidence({ kills: petKills, held: SCYTHE })).byKey, KILL)
  assert.equal(n.state, 'done')
  assert.equal(n.why, 'kill')
  assert.equal(questNodeLog(n, undefined).text, 'Killed by your pet (seen in your log)')
  const own = must(graph(evidence({ kills: { ...petKills, killCredit: [0, 0] }, held: SCYTHE })).byKey, KILL)
  assert.equal(questNodeLog(own, undefined).text, 'Killed by you (seen in your log)')
})

test('a kill for its loot that the log shows, the loot not held: still to do, the kill said but not marked', () => {
  const n = must(graph(evidence({ kills: petKills })).byKey, KILL)
  assert.equal(n.state, 'todo')
  assert.equal(n.why, undefined)
  assert.deepEqual(questNodeLog(n, undefined), {
    tone: 'dim',
    text: 'Killed by your pet (seen in your log), but Pestilence Scythe is not in your inventory export: done once it is, or once the step it goes into is done',
    ts: SLAIN
  })
})

test('the credited kill speaks before the corpse when both are there', () => {
  assert.equal(must(graph(evidence({ loot: corpseLoot, kills: petKills, held: SCYTHE })).byKey, KILL).why, 'kill')
})

test('Start over: a kill or a loot from before it does not count; a hand mark of not done wins', () => {
  const ev = evidence({ loot: corpseLoot, kills: petKills, held: SCYTHE })
  // owner 2026-12-18 ("If they restart the quest, and they have one, maybe just only complete it when it sees the next
  // message or the user clicks it"): the scythe held from before the Start over no longer proves the kill either
  // (questState.ts `heldSinceStart`); until 2026-12-18 it did ('loot')
  assert.equal(must(graph(ev, { since: LOOTED + 5_000 }).byKey, KILL).state, 'todo', 'neither the kill nor the scythe from before it counts')
  assert.equal(must(graph(ev, { since: LOOTED }).byKey, KILL).why, 'corpse', 'the newer loot still counts')
  assert.equal(must(graph(ev, { ticks: { [`${Q}|${KILL}`]: false } }).byKey, KILL).state, 'todo')
})

test('another NPC dying ticks nothing; a kill step that yields an item reads held, its corpse alone does not do it', () => {
  const other = evidence({ loot: [{ ts: LOOTED, item: 'Bone Chips', source: 'a ghoul cavalier' }], kills: { killTs: [SLAIN], killCredit: [0], killName: [0], killNames: ['a ghoul cavalier'] } })
  assert.equal(must(graph(other).byKey, KILL).state, 'todo')
  const inte = 'i:soul of the virtuous'
  const looted = [{ ts: LOOTED, item: 'Bone Chips', source: 'Inte Akera' }]
  assert.equal(must(graph(evidence({ loot: looted, held: { 'soul of the virtuous': 1 } })).byKey, inte).why, 'held')
  // owner, 2026-12-06: the soul is the point, so its NPC's corpse alone leaves the step to do, the kill said
  const corpse = must(graph(evidence({ loot: looted })).byKey, inte)
  assert.equal(corpse.state, 'todo')
  assert.equal(corpse.evidence?.killedBy, 'corpse')
  assert.match(questNodeLog(corpse, undefined).text, /^Killed: you looted Bone Chips from Inte Akera's corpse \(seen in your log\), but Soul of the Virtuous is not in your inventory export/)
})

test('a built graph stands for new evidence only while its kill NPCs read the same', () => {
  // the hand-ins and standings keep their identity, as the evidence store keeps them
  const ev = evidence({})
  const read = graphEvidenceRead(graph(ev), ev, questCountKey)
  const other = corpsesFrom([{ ts: LOOTED, item: 'Bone Chips', source: 'a ghoul cavalier' }])
  assert.equal(sameGraphEvidence(read, { ...ev, corpses: other, kills: creditedKillsFrom({ killTs: [SLAIN], killCredit: [0], killName: [0], killNames: ['a ghoul cavalier'] }) }), true, 'an NPC no step kills')
  assert.equal(sameGraphEvidence(read, { ...ev, corpses: corpsesFrom(corpseLoot) }), false, 'its corpse looted')
  assert.equal(sameGraphEvidence(read, { ...ev, kills: creditedKillsFrom(petKills) }), false, 'its kill credited')
})

test('the real files: The Torrid Corruptor, Kill Lord Grimrot ticks from the owner loot rows', () => {
  const real: QuestPackFiles = { details: questDetailsJson as never, items: questItemsJson as never, npcs: questNpcsJson as never, quests: questsJson.quests }
  const full = hydrateQuestPack(real)
  const cat = new Map<string, QuestEntry>(real.quests.map((x) => [x.page, x as QuestEntry]))
  const torrid = cat.get('The Torrid Corruptor')
  assert.ok(torrid)
  const build = (ev: QuestEvidence) =>
    buildQuestGraph({ quests: [torrid], catalog: (p) => cat.get(p), details: full.details, items: full.items, npcs: full.npcs, evidence: ev, options: { countKey: questCountKey } })
  const kill = (ev: QuestEvidence) => build(ev).nodes.find((n) => n.kind === 'kill' && n.npc === 'Lord Grimrot')
  const held = { 'burning soul of the pestilent': 1, 'pestilence scythe': 2 }
  assert.equal(kill(evidence({}))?.state, 'todo', 'nothing held, no kill row')
  assert.equal(kill(evidence({ held }))?.why, 'loot', 'the drops held: done with no kill row (owner, 2026-12-05)')
  assert.equal(kill(evidence({ held, loot: corpseLoot }))?.why, 'corpse', "the log's corpse speaks first")
})

// The game stars a named or quest mob on every line about it (owner's log, 2026-12-17, the Monk epic's
// `Kill Deep`): `You have slain *Deep!`, `--You have looted a X from *Trunt's corpse.--`. The step names
// the mob without the star, and the star is no part of the key either side joins on.
test('a starred kill and a starred corpse meet the step that names the mob without the star', () => {
  const starredKills = { ...petKills, killCredit: [0, 0], killNames: ['*Lord Grimrot pet', '*Lord Grimrot'] }
  assert.deepEqual(Object.keys(creditedKillsFrom(starredKills)).sort(), ['lord grimrot', 'lord grimrot pet'])
  const killed = must(graph(evidence({ kills: starredKills, held: SCYTHE })).byKey, KILL)
  assert.equal(killed.state, 'done')
  assert.equal(killed.why, 'kill')
  const starredLoot = corpseLoot.map((l) => ({ ...l, source: '*Lord Grimrot' }))
  const looted = must(graph(evidence({ loot: starredLoot, held: { 'pestilence scythe': 2 } })).byKey, KILL)
  assert.equal(looted.state, 'done')
  assert.equal(looted.why, 'corpse')
})
