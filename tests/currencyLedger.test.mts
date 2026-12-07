// The currency ledger (owner, 2026-12-06: "currency items that don't show up need to be LEDGER counted (INCOMING vs
// OUTGOING)"): shared/currencyLedger.ts, and the three readers that use it, the reconcile under Export only (the Sky
// and Loot tabs), the Quests held rows and the hand-ins count source. Synthetic rows in the shapes the engine serves
// for the logged lines (MEASURED on the owner's and Malkil's logs, BRANCH_NOTES "Currency ledger").

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { currencyHeld, currencyLedger, isCurrencyWindowItem, isSilentlySpentCurrency, withoutSilentCurrency } from '../src/shared/currencyLedger'
import { reconcile } from '../src/renderer/src/features/inventory/reconcile'
import { computeHeldCounts, computeLogOnlyCounts } from '../src/renderer/src/features/posky/heldCounts'
import { itemCountKey } from '../src/renderer/src/lib/itemName'
import { heldFromRows } from '../src/shared/quests/questEvidence'
import type { LootEvent, PoskyQuest, TurnInEvent } from '../src/shared/types'

const T = 1_700_000_000_000
const loot = (ts: number, item: string, count?: number, disposition?: LootEvent['disposition']): LootEvent => ({
  ts: T + ts,
  item,
  source: 'a gnoll',
  ...(count === undefined ? {} : { count }),
  ...(disposition === undefined ? {} : { disposition })
})
const trade = (ts: number, npc: string, given: { item: string; count: number }[]): TurnInEvent => ({ ts: T + ts, npc, items: given.map((g) => g.item), given })
const ledger = (l: LootEvent[], t: TurnInEvent[] = []) => currencyLedger(l, t, itemCountKey)

test('the currency window: Wind Runes, Motes and Fragments of Potential, nothing else', () => {
  for (const n of ['Wind Rune Kala', 'Mote of Major Potential', 'Mote of Potential', 'Fragment of Infinitesimal Potential', 'mote of minor potential']) assert.ok(isCurrencyWindowItem(n), n)
  for (const n of ['Sphinx Claw', 'Void-Touched Potential', 'Blackbox Fragment', 'Wind Rune', 'Fragment of Sky']) assert.ok(!isCurrencyWindowItem(n), n)
})

test('incoming adds, outgoing subtracts: loot in, a completed hand-in out, a destroy out', () => {
  const l = ledger(
    [loot(1, 'Wind Rune Ozah', undefined, 'currency'), loot(2, 'Wind Rune Ozah'), loot(3, 'Wind Rune Ozah', 3, 'currency'), loot(9, 'Wind Rune Ozah', 1, 'destroyed')],
    [trade(5, 'Holwin', [{ item: 'Wind Rune Ozah', count: 2 }])]
  )
  assert.deepEqual(l['wind rune ozah'], { name: 'Wind Rune Ozah', in: 5, out: 3, held: 2, short: 0, moves: [{ ts: T + 1, n: 1 }, { ts: T + 2, n: 1 }, { ts: T + 3, n: 3 }, { ts: T + 5, n: -2 }, { ts: T + 9, n: -1 }] })
})

test('a hand-in takes only what the log saw come in; the rest is short (stock from before the oldest line)', () => {
  const l = ledger([loot(1, 'Wind Rune Kala', undefined, 'currency'), loot(9, 'Wind Rune Kala', undefined, 'currency')], [trade(5, 'Holwin', [{ item: 'Wind Rune Kala', count: 3 }])])
  assert.deepEqual({ ...l['wind rune kala'], moves: undefined }, { name: 'Wind Rune Kala', in: 2, out: 3, held: 1, short: 2, moves: undefined })
})

test('a loot in the same instant as a trade folds first', () => {
  const l = ledger([loot(5, 'Wind Rune Kala', undefined, 'currency')], [trade(5, 'Holwin', [{ item: 'Wind Rune Kala', count: 1 }])])
  assert.equal(l['wind rune kala']?.held, 0)
  assert.equal(l['wind rune kala']?.short, 0)
})

test('motes and fragments are never held in the ledger: upgrades spend them without a line (owner, 2026-12-06)', () => {
  for (const n of ['Mote of Major Potential', 'Mote of Potential', 'Fragment of Infinitesimal Potential']) assert.ok(isSilentlySpentCurrency(n), n)
  for (const n of ['Wind Rune Kala', 'Void-Touched Potential', 'Token of Reincarnation']) assert.ok(!isSilentlySpentCurrency(n), n)
  const l = ledger(
    [loot(1, 'Mote of Major Potential', 1149, 'currency'), loot(1, 'Wind Rune Kala', undefined, 'currency')],
    [trade(2, 'Constructed Potential', [{ item: 'Mote of Major Potential', count: 118 }])]
  )
  // what came in is kept (the Currencies table's "Total acquired"); no hand-in, no held count, no moves
  assert.deepEqual(l['mote of major potential'], { name: 'Mote of Major Potential', in: 1149, out: 0, held: 0, short: 0, moves: [], silent: true })
  assert.deepEqual(Object.keys(currencyHeld(l)), ['wind rune kala'], 'no held count for a mote')
})

test("total acquired: a mote's loot stacks add up, a sold or destroyed one does not (owner, 2026-12-06)", () => {
  const l = ledger([
    loot(1, 'Mote of Major Potential', undefined, 'currency'),
    loot(2, 'Mote of Major Potential', 6, 'currency'),
    loot(3, 'Mote of Major Potential', 2, 'sold'),
    loot(4, 'Mote of Major Potential', 1, 'destroyed'),
    loot(5, 'Fragment of Major Potential', 3, 'currency')
  ])
  assert.equal(l['mote of major potential']?.in, 7)
  assert.equal(l['fragment of major potential']?.in, 3)
  assert.deepEqual(currencyHeld(l), {})
})

test('an item the log stored in your currency is counted even with a name the predicate does not know; other items never', () => {
  const l = ledger([loot(1, 'Kunark Token', 2, 'currency'), loot(2, 'Sphinx Claw'), loot(3, 'Rusty Dagger', 1, 'sold')], [trade(4, 'Holwin', [{ item: 'Sphinx Claw', count: 1 }])])
  assert.deepEqual(Object.keys(l), ['kunark token'])
  assert.deepEqual(currencyHeld(l), { 'kunark token': 2 })
})

// ---- the readers ----------------------------------------------------------------------------------------------

const QUEST: PoskyQuest = { className: 'Druid', name: 'Test of Wind', giver: 'Kizdean Gix', items: [{ name: 'Wind Rune Kala', count: 1, who: [], where: 'Island 1' }] }

function rows(l: LootEvent[], t: TurnInEvent[], withLedger = true) {
  return reconcile({
    log: computeHeldCounts(l),
    inv: {},
    lootNames: {},
    countSource: 'inventory',
    turnIns: {},
    quests: [QUEST],
    ...(withLedger ? { currencyHeld: currencyHeld(currencyLedger(l, t, itemCountKey)) } : {})
  })
}

test('Export only: a rune handed to an NPC no Sky quest names comes off (the old count kept it)', () => {
  const l = [loot(1, 'Wind Rune Kala', 2, 'currency')]
  const t = [trade(2, 'Dason Goldblade', [{ item: 'Wind Rune Kala', count: 1 }])]
  const r = rows(l, t)
  assert.equal(r.net['wind rune kala'], 1)
  assert.equal(r.rows.find((x) => x.key === 'wind rune kala')?.ledger, true)
  assert.equal(rows(l, t, false).net['wind rune kala'], 2, 'without the ledger: loot less Sky turn-ins only')
})

test('every count source: a mote reads 0 from the log, never loot less hand-ins (0.1.65 said 1,057, the game 0)', () => {
  // progressFolds.heldItemsOf hands every fold `withoutSilentCurrency(lootHistory)`; this is that input, per source
  const counted = withoutSilentCurrency([loot(1, 'Mote of Major Potential', 1149, 'currency'), loot(2, 'Wind Rune Kala', 2, 'currency')])
  for (const countSource of ['inventory', 'both', 'log', 'handins', 'rebaseline'] as const) {
    const r = reconcile({
      log: computeHeldCounts(counted),
      inv: {},
      lootNames: {},
      countSource,
      turnIns: {},
      quests: [QUEST],
      logOnly: computeLogOnlyCounts(counted, []),
      currencyHeld: currencyHeld(currencyLedger(counted, [], itemCountKey))
    })
    assert.equal(r.net['mote of major potential'] ?? 0, 0, countSource)
    assert.equal(r.net['wind rune kala'], 2, countSource)
  }
})

test('the Quests tab does not take a hand-in off a ledger row twice', () => {
  const hand = { handIns: [{ ts: T + 2, npc: 'dason goldblade', item: 'Wind Rune Kala', count: 1 }], itemKey: itemCountKey }
  const out = heldFromRows([{ key: 'wind rune kala', log: 2, inv: 0, net: 1, ledger: true }], 'only', hand)
  assert.deepEqual(out.held, { 'wind rune kala': 1 })
  assert.deepEqual(heldFromRows([{ key: 'wind rune kala', log: 2, inv: 0, net: 2 }], 'only', hand).held, { 'wind rune kala': 1 }, 'a row the ledger did not count still owes the hand-in')
})

test('the hand-ins count source reads the same ledger for currency, and no mote', () => {
  const l = [loot(1, 'Mote of Major Potential', 4, 'currency'), loot(1, 'Sphinx Claw'), loot(1, 'Wind Rune Kala', 2, 'currency')]
  const t = [trade(2, 'Constructed Potential', [{ item: 'Mote of Major Potential', count: 4 }]), trade(3, 'Dason Goldblade', [{ item: 'Wind Rune Kala', count: 1 }])]
  const held = computeLogOnlyCounts(l, t).held
  assert.equal(held['mote of greater potential'], undefined)
  assert.equal(held['mote of major potential'], undefined)
  assert.equal(held['wind rune kala'], 1)
  assert.equal(held['sphinx claw'], 1)
})

test("the owner's Holwin trade (2026-09-20): a wrong rune bounced is not taken off, once the refusal is settled", async () => {
  const { settleRefusals } = await import('../src/renderer/src/features/posky/turnInCelebration')
  const { default: posky } = await import('../src/renderer/src/data/eqlegends/posky.json', { with: { type: 'json' } })
  const quests = (posky as { quests: PoskyQuest[] }).quests
  // what the engine's turnins row holds: the refusal guessed as the last offer (Neza), Izah among what was given
  const raw: TurnInEvent = {
    ts: T,
    npc: 'Holwin',
    items: ['Nebulous Sapphire', 'Brass Knuckles', 'Wind Rune Izah', 'Wind Rune Neza'],
    given: [{ item: 'Nebulous Sapphire', count: 1 }, { item: 'Brass Knuckles', count: 1 }, { item: 'Wind Rune Izah', count: 1 }],
    back: [{ item: 'Wind Rune Neza', count: 1 }]
  }
  const l = [loot(-9, 'Wind Rune Izah', undefined, 'currency'), loot(-9, 'Wind Rune Neza', undefined, 'currency')]
  const settled = ledger(l, [...settleRefusals([raw], quests)])
  assert.equal(settled['wind rune izah']?.held, 1, 'Izah came back')
  assert.equal(settled['wind rune neza']?.held, 0, 'Neza went with the quest')
})
