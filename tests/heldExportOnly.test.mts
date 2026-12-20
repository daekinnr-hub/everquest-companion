// Held items count from the inventory export only (owner, 2026-12-06, on a tester's report: "I think we
// need to only show what's in the outputfile inventory", and "make sure it's obvious they need to run
// that command (with the bank open, and with the dragon hoard and tradeskill depot open)").
//
// Pins: the export-only count source (the default) reads the export, plus what the log shows arriving after it
// (since 2026-12-06: "it should attempt to track from inventory export to next one"), less what it shows handed in after it; a currency-tab Wind Rune, which no export holds, still
// counts from the log; the Quests tab files an export-only count under the export; the prompt's state
// and words (shared/outputs/heldExport.ts); the Quests tab's one export line.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { reconcile } from '../src/renderer/src/features/inventory/reconcile'
import { computeHeldCounts, computeHeldCountsAfter } from '../src/renderer/src/features/posky/heldCounts'
import { questKey } from '../src/renderer/src/features/posky/keys'
import { heldFromRows } from '../src/shared/quests/questEvidence'
import { questExportLine, questHeldCaption, questHeldSource, questLootedSince } from '../src/shared/quests/questHeld'
import { heldExportSinceLine, heldExportState, heldExportWords, lootedSinceExport, namesLine } from '../src/shared/outputs/heldExport'
import type { CountSource, LootEvent, PoskyQuest } from '../src/shared/types'

const T = 1_700_000_000_000
const DUMP_AT = T + 100
const RUNE = 'Wind Rune Kala'
const QUEST: PoskyQuest = {
  className: 'Druid',
  name: 'Test of Wind',
  giver: 'Kizdean Gix',
  items: [
    { name: RUNE, count: 1, who: [], where: 'Island 1' },
    { name: 'Sphinx Claw', count: 1, who: [], where: 'Island 4' }
  ]
}

function net(countSource: CountSource, loot: LootEvent[], inv: Record<string, number>, turnInAt?: number): Record<string, number> {
  const key = questKey(QUEST)
  return reconcile({
    log: computeHeldCounts(loot),
    inv,
    lootNames: {},
    countSource,
    turnIns: turnInAt === undefined ? {} : { [key]: 1 },
    turnInInstants: turnInAt === undefined ? {} : { [key]: [turnInAt] },
    detectedTurnInInstants: turnInAt === undefined ? {} : { [key]: [turnInAt] },
    quests: [QUEST],
    rebaselineAt: DUMP_AT,
    lootSinceRebaseline: computeHeldCountsAfter(loot, DUMP_AT)
  }).net
}

test('export only: a claw looted (and gone) before the export is not held; one looted after it counts until the next export', () => {
  const before: LootEvent[] = [{ ts: T + 1, item: 'Sphinx Claw' }]
  assert.equal(net('inventory', before, {})['sphinx claw'] ?? 0, 0, 'the log saw it, the export does not hold it: traded, dropped or sold')
  assert.equal(net('both', before, {})['sphinx claw'], 1, 'Both still takes the higher witness')
  // owner, 2026-12-06: "it should attempt to track from inventory export to next one"
  const after: LootEvent[] = [{ ts: DUMP_AT + 1, item: 'Sphinx Claw' }]
  assert.equal(net('inventory', after, {})['sphinx claw'], 1, 'looted after the export: counted from the log')
  assert.equal(net('inventory', after, { 'Sphinx Claw': 2 })['sphinx claw'], 3, 'the export plus what came after it')
  const sold: LootEvent[] = [{ ts: DUMP_AT + 1, item: 'Sphinx Claw', disposition: 'sold' }]
  assert.equal(net('inventory', sold, {})['sphinx claw'] ?? 0, 0, 'sold on loot never reached the bags')
})

test("the owner's Heart of Frost: export 01:06, looted 17:45, held 1 of 1 from the log, marked since the export", () => {
  const exportAt = Date.UTC(2026, 11, 6, 10, 6)
  const looted = exportAt + (16 * 60 + 39) * 60_000 + 26_000
  const loot: LootEvent[] = [{ ts: looted, item: 'Heart of Frost' }]
  const res = reconcile({
    log: computeHeldCounts(loot),
    inv: { 'block of permafrost': 0 },
    lootNames: { 'heart of frost': 'Heart of Frost' },
    countSource: 'inventory',
    turnIns: {},
    quests: [],
    rebaselineAt: exportAt,
    lootSinceRebaseline: computeHeldCountsAfter(loot, exportAt)
  })
  assert.equal(res.net['heart of frost'], 1)
  const row = res.rows.find((r) => r.key === 'heart of frost')
  assert.equal(row?.sinceExport, 1, 'the row says the 1 came after the export')
  const out = heldFromRows(res.rows, 'only')
  assert.equal(out.held['heart of frost'], 1)
  assert.equal(out.heldFrom['heart of frost'], 'inventory', 'still the export witness, so older hand-ins are not taken off')
  const s = questHeldSource('heart of frost', 1, { heldFrom: out.heldFrom, inventory: { at: exportAt, counted: true, only: true, counts: {} } })
  assert.equal(s.plusSince, 1)
  assert.match(questHeldCaption(s, day), /plus 1 since \(counted from your log until you type \/outputfile inventory\)$/)
})

test('export only: an item handed in before the export and looted again after it is held once', () => {
  const loot: LootEvent[] = [{ ts: T + 1, item: 'Sphinx Claw' }, { ts: DUMP_AT + 10, item: 'Sphinx Claw' }]
  const key = questKey(QUEST)
  const res = reconcile({
    log: computeHeldCounts(loot),
    inv: {},
    lootNames: {},
    countSource: 'inventory',
    turnIns: { [key]: 1 },
    turnInInstants: { [key]: [T + 50] },
    detectedTurnInInstants: { [key]: [T + 50] },
    quests: [QUEST],
    rebaselineAt: DUMP_AT,
    lootSinceRebaseline: computeHeldCountsAfter(loot, DUMP_AT)
  })
  assert.equal(res.net['sphinx claw'], 1)
  const hand = { handIns: [{ item: 'Sphinx Claw', count: 1, ts: T + 50, npc: 'x', quest: 'q' }], itemKey: (i: string) => i.toLowerCase(), dumpAt: DUMP_AT }
  assert.equal(heldFromRows(res.rows, 'only', hand as never).held['sphinx claw'], 1, 'the hand-in before the export is not taken off the post-export loot')
})

test('export only: a hand-in the log shows after the export takes it off the export', () => {
  const loot: LootEvent[] = [{ ts: T + 1, item: 'Sphinx Claw' }]
  assert.equal(net('inventory', loot, { 'Sphinx Claw': 1 }, DUMP_AT + 5)['sphinx claw'] ?? 0, 0)
  assert.equal(net('inventory', loot, { 'Sphinx Claw': 1 }, T + 50)['sphinx claw'], 1, 'a hand-in before the export is already in it')
})

test('export only: a Wind Rune (currency tab, never in an export) still counts from the log', () => {
  const loot: LootEvent[] = [{ ts: T + 1, item: RUNE, disposition: 'currency' }]
  assert.equal(net('inventory', loot, {})['wind rune kala'], 1)
  // the JOS-409 refarm, as under Both: an older rune the log never saw was handed in before the export,
  // and one more dropped after it
  const refarm: LootEvent[] = [{ ts: DUMP_AT + 10, item: RUNE, disposition: 'currency' }]
  assert.equal(net('inventory', refarm, {}, T + 50)['wind rune kala'], 1)
  assert.equal(net('both', refarm, {}, T + 50)['wind rune kala'], 1)
})

test('the Quests tab files an export-only count under the export, even where the log saw more', () => {
  const rows = [{ key: 'sphinx claw', log: 3, inv: 1, net: 1 }, { key: 'wind rune kala', log: 2, inv: 0, net: 2 }]
  const out = heldFromRows(rows, 'only')
  assert.deepEqual(out.held, { 'sphinx claw': 1, 'wind rune kala': 2 })
  assert.deepEqual(out.heldFrom, { 'sphinx claw': 'inventory', 'wind rune kala': 'loot' })
  assert.equal(heldFromRows(rows, true).heldFrom['sphinx claw'], 'loot', 'under Both the log holds more, so the log is the witness')
})

const day = (ms: number): string => `D${String(ms)}`

test('the captions and the one export line say the export alone counts', () => {
  const inv = { at: 100, bank: true, counted: true, only: true, counts: { 'sphinx claw': 1 } }
  const ev = { heldFrom: { 'wind rune kala': 'loot' as const }, inventory: inv }
  assert.equal(questHeldCaption(questHeldSource('wind rune kala', 2, ev), day), 'from your log, in less out: currency items are never in an export')
  assert.equal(questHeldCaption(questHeldSource('bat wing', 0, ev), day), 'none in the export of D100')
  assert.match(questExportLine(inv, day), /^Have counts your inventory export of D100 \(bags and bank\), plus what your log shows you get after it, until you type \/outputfile inventory again\.$/)
  assert.match(questExportLine(undefined, day), /with your Bank, Dragon’s Hoard and Tradeskill Depot open\.$/)
})

test('the prompt: none loaded, looted since, or nothing to warn about', () => {
  assert.equal(heldExportState(false, 0), 'none')
  assert.equal(heldExportState(false, 3), 'none')
  assert.equal(heldExportState(true, 2), 'looted-since')
  assert.equal(heldExportState(true, 0), 'fresh')
  const none = heldExportWords('none')
  assert.ok(none)
  assert.match(none.title, /\/outputfile inventory/)
  assert.match(none.body, /Bank, Dragon’s Hoard and Tradeskill Depot/)
  // owner 2026-12-06 ("maybe we don't be so annoying about this message?"): items after the export are counted, so
  // no box for them, one muted line with the words in its hover
  assert.equal(heldExportWords('looted-since'), null)
  assert.equal(heldExportWords('fresh'), null)
  assert.deepEqual(heldExportSinceLine(['Minotaur Horn +1', 'Minotaur Horn'], '24 minutes ago'), {
    text: '2 items counted from your log since your export (Minotaur Horn +1 and Minotaur Horn) · /outputfile inventory to confirm',
    hover: 'Your inventory export is from 24 minutes ago. Minotaur Horn +1 and Minotaur Horn arrived after it, so they are counted from your log until you type /outputfile inventory again, with your Bank, Dragon’s Hoard and Tradeskill Depot open.'
  })
  assert.equal(heldExportSinceLine(['Bat Wing'], '')?.text, '1 item counted from your log since your export (Bat Wing) · /outputfile inventory to confirm')
  assert.equal(heldExportSinceLine([], '3 hours ago'), null)
  assert.equal(namesLine(['A', 'B', 'C', 'D', 'E', 'F']), 'A, B, C, D and 2 more')
  assert.equal(namesLine(['A', 'B']), 'A and B')
})

test('looted since the export: kept loot after it only, distinct, newest first, as the screen counts', () => {
  const loot: LootEvent[] = [
    { ts: T, item: 'Bat Wing' },
    { ts: DUMP_AT + 1, item: 'Bat Wing' },
    { ts: DUMP_AT + 2, item: 'Blazing Wand', disposition: 'sold' },
    { ts: DUMP_AT + 3, item: RUNE, disposition: 'currency' },
    { ts: DUMP_AT + 4, item: 'Small Mammoth Tusks', disposition: 'hoard' },
    { ts: DUMP_AT + 5, item: 'bat wing' },
    { ts: DUMP_AT + 6, item: 'Rusty Dagger' }
  ]
  assert.deepEqual(lootedSinceExport(loot, DUMP_AT, (i) => i !== 'Rusty Dagger'), ['bat wing', 'Small Mammoth Tusks'])
  assert.deepEqual(lootedSinceExport(loot, undefined), [], 'no export date, nothing to compare')
})

test('a quest page warns only for items it still needs', () => {
  const rows = [
    { item: 'Bat Wing', left: 2, settled: false },
    { item: 'Froglok Head', left: 0, settled: true },
    { item: 'Gnoll Fang', left: 1, settled: false }
  ]
  const loot: LootEvent[] = [
    { ts: DUMP_AT + 1, item: 'Froglok Head' },
    { ts: DUMP_AT + 2, item: 'Bat Wings' },
    { ts: T, item: 'Gnoll Fang' }
  ]
  const key = (i: string): string => i.toLowerCase().replace(/s$/, '')
  assert.deepEqual(questLootedSince(rows, { loot, at: DUMP_AT }, key), ['Bat Wings'])
  assert.deepEqual(questLootedSince([], { loot, at: DUMP_AT }, key), [])
  // held by what arrived after the export (counted from the log until the next one): still named, the item to export for
  const held = [{ item: 'Froglok Head', left: 0, settled: true, have: 1 }]
  assert.deepEqual(questLootedSince(held, { loot, at: DUMP_AT }, key), ['Froglok Head'])
})

// ---- bought and made since the export count as new too (numbers review, 2026-12-06) ----

test('an item bought or made after the export is named, loot-free', async () => {
  const { acquiredFromCrafting, lootedSinceExport } = await import('../src/shared/outputs/heldExport')
  const snap = {
    items: [
      { item: 'Celestial Essence', made: 3, lastTs: 500 },
      { item: 'Failed Brew', made: 0, lastTs: 600 }
    ],
    bought: [
      { item: 'Large Sky Lapis', ts: 400 },
      { item: 'Old Bread', ts: 50 }
    ]
  } as unknown as Parameters<typeof acquiredFromCrafting>[0]
  const acquired = acquiredFromCrafting(snap)
  assert.deepEqual(lootedSinceExport([], 100, () => true, acquired), ['Celestial Essence', 'Large Sky Lapis'])
  assert.deepEqual(lootedSinceExport([], 100, (i) => i === 'Large Sky Lapis', acquired), ['Large Sky Lapis'])
  assert.deepEqual(acquiredFromCrafting(null), [])
})

test('an item given, placed in your inventory, parcelled or bought with a currency after the export is named too', async () => {
  const { acquiredFromCrafting, lootedSinceExport } = await import('../src/shared/outputs/heldExport')
  const arrivals = { gotTs: [50, 300, 700], gotItem: ['Encoded Missive', 'Token of Reclamation', 'Void-Touched Potential'] }
  const acquired = acquiredFromCrafting(null, arrivals)
  assert.deepEqual(lootedSinceExport([], 100, () => true, acquired), ['Void-Touched Potential', 'Token of Reclamation'])
  assert.deepEqual(acquiredFromCrafting(null, {}), [])
})
