// "Grab from bank" (owner 2026-12-16: "i think we need a Grab from bank button to see all the items i need to go snag
// from bank or dragon horde or whatever"): what is on the list, how many, where, and what is ticked off.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseInventoryDump } from '../src/main/outputs/inventoryParse'
import { carryAll, slotText } from '../src/shared/carryAll'
import { heldWhereIndex } from '../src/shared/outputs/heldWhere'
import { withLoggedStorages, type OwnedLogDepotMove } from '../src/shared/ownedLog'
import { countsByStorage, type StorageSnapshots } from '../src/shared/outputs/storageSnapshots'
import { questWithEarlier } from '../src/shared/quests/questEarlier'
import { questCountKey } from '../src/shared/quests/questEvidence'
import { buildQuestGraph } from '../src/shared/quests/questGraph'
import { questGrab } from '../src/shared/quests/questGrab'
import { NO_GRAB_TICKS, parseQuestGrabTicks, questGrabLeft, questGrabMixed, questGrabReady, questGrabText, questGrabTick, questGrabTicked, readQuestGrab, type QuestGrab } from '../src/shared/quests/questGrabList'
import { buildQuestOverlayPayload, parseQuestOverlay } from '../src/shared/quests/questOverlay'
import { EMPTY_QUEST_PROGRESS, type QuestItemIndex } from '../src/shared/quests/types'
import { detailWith, entry, step } from './questsGraphFixtures.mts'

const AT = 2_000
const OLD = 1_000
// Final takes the band (another quest's), two scales and a gem; the band's quest takes four scalps and a skull.
const BAND = entry('Band Quest', { giver: 'Phin', rewards: [{ name: 'Band' }] })
const MAIN = entry('Main Quest', { giver: 'Danl', rewards: [{ name: 'Fists' }] })
const SIDE = entry('Side Quest', { giver: 'Sid', rewards: [{ name: 'Hat' }] })
const ALL = [MAIN, BAND, SIDE]
const details = {
  'Main Quest': detailWith([
    step({ kind: 'give', text: 'Give the book', npc: 'Lheao', zone: 'Erudin', gives: [{ item: 'Immortals' }], receives: ['Reference'] }),
    step({ kind: 'give', text: 'Final', npc: 'Danl', gives: [{ item: 'Reference' }, { item: 'Band' }, { item: 'Dragon Scale', count: 2 }], receives: ['Fists'] })
  ]),
  'Band Quest': detailWith([step({ kind: 'give', text: 'Give scalps', npc: 'Phin', gives: [{ item: 'Pup Scalp', count: 4 }, { item: 'Skull' }], receives: ['Band'] })]),
  'Side Quest': detailWith([step({ kind: 'give', text: 'Give scales', npc: 'Sid', gives: [{ item: 'Dragon Scale' }], receives: ['Hat'] })])
}
const items: QuestItemIndex = { Band: { sources: [{ kind: 'questReward', from: 'Band Quest' }] } }

interface Ask {
  /** the export's rows: [location, name, count] */
  rows: [string, string, number][]
  /** storages an older export saw */
  older?: StorageSnapshots
  ticks?: Record<string, boolean>
  /** the log's depot lines after the export */
  moves?: OwnedLogDepotMove[]
  plan?: string[]
}

function grab(x: Ask): QuestGrab {
  const dump = parseInventoryDump(['Location\tName\tID\tCount\tSlots', ...x.rows.map(([at, name, n], i) => [at, name, String(i + 1), String(n), at.includes('-') ? '10' : '50'].join('\t'))].join('\n'))
  const { counts, seen } = countsByStorage(dump)
  const storages: StorageSnapshots = { ...x.older, ...Object.fromEntries(seen.map((s) => [s, { at: AT, counts: counts[s] ?? {} }])) }
  const where = heldWhereIndex(withLoggedStorages(storages, { scribed: [], keyRing: [], depot: x.moves ?? [] }, AT), questCountKey)
  const held = Object.fromEntries([...where].map(([k, l]) => [k, l.reduce((t, e) => t + e.count, 0)]))
  const inventory = { at: AT, counted: true, only: true, counts: held, where }
  const pages = x.plan ?? ['Main Quest']
  const { graph } = questWithEarlier(
    (open) =>
      buildQuestGraph({
        quests: ALL.filter((q) => pages.includes(q.page)),
        catalog: (p) => ALL.find((q) => q.page === p),
        details,
        items,
        npcs: {},
        open,
        inPlan: new Set(x.plan ?? []),
        progress: { ...EMPTY_QUEST_PROGRESS, ticks: x.ticks ?? {} },
        evidence: { held, handIns: [], looted: {}, standings: {}, inventory },
        options: { countKey: questCountKey }
      }),
    { open: {}, shut: {}, expand: true }
  )
  return questGrab({ graph, items, rows: carryAll(dump).rows, inventory, itemKey: questCountKey })
}

const flat = (g: QuestGrab): string[] => g.places.flatMap((p) => p.rows.map((r) => `${p.label}: ${String(r.take)} ${r.name} [${r.slots.join('; ')}] ${r.for.join(' + ')}${r.ready ? ' READY' : ''}`))

test('by place in the order of the slots, with the slot, the hand-in and what is ready after it; an earlier quest counts', () => {
  const g = grab({ rows: [['General1', 'Pup Scalp', 1], ['Bank2', 'Skull', 1], ['Bank4', 'Trunk', 1], ['Bank4-Slot44', 'Immortals', 1], ['Bank1', 'Trunk', 1], ['Bank1-Slot3', 'Pup Scalp', 20], ['Hoard 7', 'Dragon Scale', 1]] })
  assert.deepEqual(flat(g), [
    'Bank: 1 Skull [Bank 2] Give to Phin READY',
    'Bank: 1 Immortals [Bank 4, slot 44] Give to Lheao READY',
    'Bank: 3 Pup Scalp [Bank 1, slot 3] Give to Phin READY',
    "Dragon's Hoard: 1 Dragon Scale [] Give to Danl"
  ])
  assert.equal(g.at, AT)
})

test('only what is still needed and not on you: 2 needed, 1 on you, 29 in the depot is take 1', () => {
  assert.deepEqual(flat(grab({ rows: [['General1', 'Dragon Scale', 1], ['Personal-Depot57', 'Dragon Scale', 29]] })), ['Tradeskill Depot: 1 Dragon Scale [] Give to Danl'])
  assert.deepEqual(flat(grab({ rows: [['General1', 'Dragon Scale', 2], ['Personal-Depot57', 'Dragon Scale', 29]] })), [], 'enough on you: nothing to fetch')
})

test('a take from the depot the log shows leaves the list by itself', () => {
  const rows: Ask['rows'] = [['Personal-Depot57', 'Dragon Scale', 29]]
  assert.deepEqual(flat(grab({ rows, moves: [{ ts: AT + 5, item: 'Dragon Scale', n: -1 }] })), ['Tradeskill Depot: 1 Dragon Scale [] Give to Danl'])
  assert.deepEqual(flat(grab({ rows, moves: [{ ts: AT + 5, item: 'Dragon Scale', n: -2 }] })), [])
})

test('a step that is done asks for nothing; what is under it neither', () => {
  const rows: Ask['rows'] = [['Bank2', 'Skull', 1], ['Bank3', 'Pup Scalp', 4], ['Bank5', 'Immortals', 1]]
  assert.equal(flat(grab({ rows })).length, 3)
  assert.deepEqual(flat(grab({ rows: [...rows, ['Bank6', 'Band', 1]] })), ['Bank: 1 Immortals [Bank 5] Give to Lheao READY', 'Bank: 1 Band [Bank 6] Give to Danl'], 'the band is owned: its quest is behind you')
})

test('a plan: an item two steps want is one row with the sum, and names both', () => {
  const g = grab({ plan: ['Main Quest', 'Side Quest'], rows: [['Bank1', 'Dragon Scale', 9]] })
  assert.deepEqual(flat(g), ['Bank: 3 Dragon Scale [Bank 1] Give to Danl + Give to Sid READY'])
  assert.deepEqual(g.places[0]?.rows[0]?.quests, ['Main Quest', 'Side Quest'])
})

test('one place with enough of them, else each has its part; the copy with the lowest +N first', () => {
  assert.deepEqual(flat(grab({ rows: [['Bank1', 'Dragon Scale', 1], ['Hoard 1', 'Dragon Scale', 5]] })), ["Dragon's Hoard: 2 Dragon Scale [] Give to Danl"])
  const split = grab({ rows: [['Bank1', 'Dragon Scale', 1], ['SharedBank2-Slot3', 'Dragon Scale', 1]] })
  assert.deepEqual(flat(split), ['Bank: 1 Dragon Scale [Bank 1] Give to Danl', 'Shared Bank: 1 Dragon Scale [Shared Bank 2, slot 3] Give to Danl'])
  assert.equal(questGrabLeft(split, NO_GRAB_TICKS), 1, 'one item, counted once')
  assert.deepEqual(flat(grab({ rows: [['Bank1', 'Immortals +7', 1], ['Bank2', 'Immortals', 1]] })), ['Bank: 1 Immortals [Bank 2] Give to Lheao READY'])
  assert.deepEqual(flat(grab({ rows: [['Bank1', 'Immortals +7', 1]] })), ['Bank: 1 Immortals [Bank 1 (+7)] Give to Lheao READY'])
})

test('a place only an older export saw says which, and names no slot', () => {
  const g = grab({ rows: [['Bank1', 'Skull', 1]], older: { hoard: { at: OLD, counts: { immortals: 1 } } } })
  assert.deepEqual(g.places.map((p) => [p.place, p.from]), [['bank', undefined], ['hoard', OLD]])
})

test('what sits in a socket is no copy to fetch by slot', () => {
  const g = grab({ rows: [['Bank1', 'Sword', 1], ['Bank1-Slot7', 'Immortals (Exaltation)', 1]] })
  assert.deepEqual(flat(g), [])
})

test('ticks: one row, for this export only, and only while no more is asked', () => {
  const g = grab({ rows: [['Bank2', 'Skull', 1], ['Bank3', 'Pup Scalp', 4]] })
  const [skull, scalp] = g.places[0]?.rows ?? []
  assert.ok(skull !== undefined && scalp !== undefined)
  const t = questGrabTick(NO_GRAB_TICKS, g, scalp, true)
  assert.deepEqual([questGrabTicked(t, g, scalp), questGrabTicked(t, g, skull), questGrabLeft(g, t)], [true, false, 1])
  assert.equal(questGrabTicked(t, g, { ...scalp, take: 5 }), false, 'more is needed now')
  assert.equal(questGrabTicked(t, { at: AT + 1 }, scalp), false, 'a newer export')
  assert.deepEqual(questGrabTick(t, { at: AT + 1 }, skull, true).took, { [skull.key]: 1 }, 'and the old ticks go')
  assert.equal(questGrabLeft(g, questGrabTick(t, g, scalp, false)), 2)
  assert.deepEqual(parseQuestGrabTicks(JSON.stringify(t)), t)
  for (const bad of [null, '', '{', '[]', '{"at":"x"}', '{"at":1,"took":null}']) assert.deepEqual(parseQuestGrabTicks(bad), NO_GRAB_TICKS)
})

test('Ready now, and the copied text without what is ticked', () => {
  const g = grab({ rows: [['Bank2', 'Skull', 1], ['Bank3', 'Immortals', 1], ['Personal-Depot2', 'Dragon Scale', 2]] })
  assert.equal(questGrabMixed(g), true)
  assert.deepEqual(flat(questGrabReady(g)), ['Bank: 1 Immortals [Bank 3] Give to Lheao READY'], 'the skull still waits on scalps')
  const skull = g.places[0]?.rows[0]
  assert.ok(skull !== undefined)
  assert.equal(questGrabText(g, questGrabTick(NO_GRAB_TICKS, g, skull, true), 'Main Quest'), ['Grab from bank, Main Quest', 'Bank:', '  1 x Immortals (Bank 3)', 'Tradeskill Depot:', '  2 x Dragon Scale'].join('\n'))
})

test('a slot in words', () => {
  assert.deepEqual(['Bank4-Slot44', 'SharedBank2', 'Bank 3-Slot2'].map(slotText), ['Bank 4, slot 44', 'Shared Bank 2', 'Bank 3, slot 2'])
})

test('the overlay reads the list back as sent, not while the log\'s ticks are coming, and drops what it does not know', () => {
  const g = grab({ rows: [['Bank2', 'Skull', 1]] })
  const base = { loaded: true, plan: 1, rows: [], grab: g }
  assert.deepEqual(parseQuestOverlay(JSON.stringify(buildQuestOverlayPayload(base))).grab, g)
  assert.equal(buildQuestOverlayPayload({ ...base, logNote: 'Still reading' }).grab, undefined)
  assert.equal(buildQuestOverlayPayload({ ...base, grab: { places: [] } }).grab, undefined)
  assert.deepEqual(readQuestGrab({ at: 1, places: [{ place: 'moon', rows: [{}] }, { place: 'bank', rows: [null, { key: 'x' }] }, 3] }), { at: 1, places: [] })
  assert.equal(readQuestGrab('x'), undefined)
})
