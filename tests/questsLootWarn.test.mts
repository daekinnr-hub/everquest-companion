// The quest item warning (plan D31: "some sort of loot warning (drops, pickup, vendor offered to buy)
// so the user doesn't accidently sell somethihng they need"; tracked quests only): the merchant lines
// (shared/quests/questLootLines.ts, shapes from the owner's log as the engine's gaps_offers.rs states
// them; the names here are invented), what the plan still needs and which moment fires
// (questLootWarn.ts), sales off the held count (questEvidence.ts), and the three seeded alerts.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildQuestGraph } from '../src/shared/quests/questGraph'
import { coinCopper, EMPTY_MERCHANT_STATE, foldMerchantLine, OFFER_FRESH_MS, parseMerchantLine, QUEST_MERCHANT_LINE_REGEX, saleCount } from '../src/shared/quests/questLootLines'
import {
  freshRows,
  lootItemEvent,
  NO_MARK,
  QUEST_ITEM_KEEP_BANNER,
  QUEST_ITEM_LIVE_MS,
  QUEST_ITEM_LOST_BANNER,
  QUEST_ITEM_OFFER_BANNER,
  questItemWarning,
  questNames,
  questPlanItemNeeds,
  saleItemEvent,
  type QuestItemNeed
} from '../src/shared/quests/questLootWarn'
import { heldFromRows } from '../src/shared/quests/questEvidence'
import { EMPTY_QUEST_EVIDENCE, EMPTY_QUEST_PROGRESS } from '../src/shared/quests/types'
import { APP_SIGNAL_CAPTURES, APP_SIGNAL_SAMPLE_CAPTURES, applyCaptures, tokensIn } from '../src/shared/alertCaptures'
import { QUEST_ITEM_ALERT_IDS, seedQuestItemAlertsOnce, withQuestItemAlerts } from '../src/main/alertQuestItemSeed'
import type { CachedStore } from '../src/main/storeCache'
import type { StoreShape } from '../src/main/storeShape'
import type { AlertDef } from '../src/shared/types'
import { input, torrid, zimel, ZIMEL } from './questsGraphFixtures.mts'

const key = (s: string): string => s.toLowerCase()
const T = '[Wed Dec 02 20:00:00 2026] '

test('the offer line, both shapes, before any sale; a tell from a player is not one', () => {
  assert.deepEqual(parseMerchantLine(`${T}Gnarl Fenwick told you, 'I'll give you 1 platinum 1 gold 4 silver 3 copper for the Fungus Spores.'`), {
    kind: 'offer',
    merchant: 'Gnarl Fenwick',
    item: 'Fungus Spores',
    copper: 1143,
    per: false
  })
  assert.deepEqual(parseMerchantLine(`${T}Gnarl Fenwick told you, 'I'll give you 5 silver 7 copper per Bat Wing'`), { kind: 'offer', merchant: 'Gnarl Fenwick', item: 'Bat Wing', copper: 57, per: true })
  assert.equal((parseMerchantLine(`${T}Gnarl Fenwick told you, 'I'll give you absolutely nothing for the Bone Chips.'`) as { copper: number }).copper, 0)
  assert.equal((parseMerchantLine(`${T}Olva Dresk told you, 'I'll give you 2 silver per Mr. T's Snack'`) as { item: string }).item, "Mr. T's Snack")
  assert.equal((parseMerchantLine(`${T}Olva Dresk told you, 'I'll give you 4 platinum for the Noble's Robes +4.'`) as { item: string }).item, "Noble's Robes +4")
  assert.equal(parseMerchantLine(`${T}Kamtor tells you, 'I'll give you 5 platinum for the Gold Ring.'`), null)
  assert.equal(parseMerchantLine(`${T}Gnarl Fenwick told you, 'I'll give you a hint for the Gold Ring.'`), null)
})

test('the sale line: coin, merchant, item with the client\'s (s) stripped', () => {
  assert.deepEqual(parseMerchantLine(`${T}You receive 9 gold 9 silver 4 copper from Olva Dresk for the Bat Wing(s).`), { kind: 'sale', merchant: 'Olva Dresk', item: 'Bat Wing', copper: 994 })
  assert.equal(parseMerchantLine(`${T}You receive 6 gold from Olva Dresk.`), null, 'a coin gift is not a sale')
  assert.equal(coinCopper('1 gold, 7 silver and 9 copper'), 179)
  assert.equal(coinCopper('1,200 platinum'), 1_200_000)
  assert.equal(coinCopper('3 bananas'), null)
})

test('the raw alert pattern matches both lines and not a tell or a corpse coin', () => {
  const re = new RegExp(QUEST_MERCHANT_LINE_REGEX)
  assert.ok(re.test(`${T}Gnarl Fenwick told you, 'I'll give you 5 silver per Bat Wing'`))
  assert.ok(re.test(`${T}You receive 2 gold from Olva Dresk for the Bat Wing(s).`))
  assert.ok(!re.test(`${T}Kamtor tells you, 'I'll give you 5 platinum for the Gold Ring.'`))
  assert.ok(!re.test(`${T}You receive 5 gold from the corpse.`))
})

test('a sale\'s count: the coin over the same merchant\'s fresh per-one offer when it divides, else one', () => {
  let s = foldMerchantLine(EMPTY_MERCHANT_STATE, { kind: 'offer', merchant: 'Olva Dresk', item: 'Bat Wing', copper: 57, per: true }, 1000).state
  const four = foldMerchantLine(s, { kind: 'sale', merchant: 'Olva Dresk', item: 'Bat Wing', copper: 228 }, 2000)
  assert.equal(four.sale?.count, 4)
  s = four.state
  assert.equal(s.sales.length, 1)
  assert.equal(foldMerchantLine(s, { kind: 'sale', merchant: 'Olva Dresk', item: 'Bat Wing', copper: 100 }, 3000).sale?.count, 1, 'does not divide: one')
  assert.equal(foldMerchantLine(s, { kind: 'sale', merchant: 'Someone Else', item: 'Bat Wing', copper: 228 }, 3000).sale?.count, 1, 'another merchant\'s offer is not this price')
  assert.equal(saleCount({ copper: 228 }, { copper: 57, per: true, ts: 0 }, OFFER_FRESH_MS + 1), 1, 'a stale offer is not the price')
  assert.equal(saleCount({ copper: 228 }, { copper: 57, per: false, ts: 0 }, 1), 1, 'a single item\'s offer is one')
})

function planGraph(held: Record<string, number> = {}) {
  return buildQuestGraph(
    input([zimel, torrid], {
      inPlan: new Set([zimel.page, torrid.page]),
      progress: { ...EMPTY_QUEST_PROGRESS, plan: [zimel.page, torrid.page] },
      evidence: { ...EMPTY_QUEST_EVIDENCE, held }
    })
  )
}

test('what the plan still needs: the summed count per item across the plan, done steps left out', () => {
  const needs = questPlanItemNeeds(planGraph({ "drom's champagne": 2 }), [zimel.page, torrid.page], {}, key)
  const champagne = needs.get("drom's champagne")
  assert.equal(champagne?.need, 4)
  assert.equal(champagne?.have, 2)
  assert.deepEqual(champagne?.quests, [ZIMEL, torrid.page], 'Zimel\'s Blades is a step of the Torrid Corruptor too')
  // a hand-in the log proves takes its items out of the need
  const ticked = buildQuestGraph(
    input([zimel], {
      progress: { ...EMPTY_QUEST_PROGRESS, plan: [zimel.page] },
      evidence: { ...EMPTY_QUEST_EVIDENCE, handIns: [{ ts: 1, npc: 'tykar renlin', item: "Drom's Champagne", count: 4 }] }
    })
  )
  assert.equal(questPlanItemNeeds(ticked, [zimel.page], {}, key).get("drom's champagne"), undefined)
})

const need = (have: number, n = 4): QuestItemNeed => ({ item: 'Bat Wing', need: n, have, quests: ['Bat Wing Soup'] })

test('keep: a loot the plan was short of; the fifth of four is not flagged', () => {
  assert.equal(questItemWarning({ kind: 'looted', item: 'Bat Wing', count: 1 }, need(2))?.text, 'Keep: Bat Wing, 2 of 4 for Bat Wing Soup')
  assert.equal(questItemWarning({ kind: 'looted', item: 'Bat Wing', count: 1 }, need(5)), null)
  assert.equal(questItemWarning({ kind: 'looted', item: 'Bat Wing', count: 2 }, need(5))?.signal, 'questItemKeep', 'three held before, two looted: one of them was needed')
  assert.equal(questItemWarning({ kind: 'looted', item: 'Bat Wing', count: 1 }, undefined), null, 'an item no tracked quest needs')
})

test('offer: loud while selling one would leave the plan short', () => {
  const w = questItemWarning({ kind: 'offered', item: 'Bat Wing', merchant: 'Olva Dresk' }, need(2))
  assert.equal(w?.signal, 'questItemOffer')
  assert.equal(w?.text, 'Bat Wing is needed for Bat Wing Soup (you have 2 of 4)')
  assert.equal(questItemWarning({ kind: 'offered', item: 'Bat Wing', merchant: 'x' }, need(4))?.signal, 'questItemOffer', 'exactly enough: selling one makes it short')
  assert.equal(questItemWarning({ kind: 'offered', item: 'Bat Wing', merchant: 'x' }, need(5)), null)
})

test('lost: after a sale, an auto-sale or a destroy that left the plan short', () => {
  assert.equal(questItemWarning(saleItemEvent({ item: 'Bat Wing', count: 1, ts: 1, merchant: 'x' }), need(1))?.text, 'You sold a Bat Wing you need for Bat Wing Soup (now 1 of 4)')
  assert.equal(questItemWarning({ kind: 'destroyed', item: 'Bat Wing', count: 2 }, need(0))?.text, 'You destroyed 2 Bat Wing you need for Bat Wing Soup (now 0 of 4)')
  assert.equal(questItemWarning({ kind: 'sold', item: 'Bat Wing', count: 1 }, need(4)), null, 'still four of four after it')
})

test('the loot module\'s rows as moments: kept, sold on loot, destroyed; a depot or combine is none', () => {
  assert.deepEqual(lootItemEvent({ item: 'Bat Wing' }), { kind: 'looted', item: 'Bat Wing', count: 1 })
  assert.deepEqual(lootItemEvent({ item: 'Bat Wing', disposition: 'sold', count: 2 }), { kind: 'autosold', item: 'Bat Wing', count: 2 })
  assert.deepEqual(lootItemEvent({ item: 'Bat Wing', disposition: 'destroyed', count: 3 }), { kind: 'destroyed', item: 'Bat Wing', count: 3 })
  assert.equal(lootItemEvent({ item: 'Bat Wing', disposition: 'depot' }), null)
  assert.equal(lootItemEvent({ item: 'Bat Wing', disposition: 'combined' }), null)
  assert.equal(questNames(['A', 'B', 'C']), 'A and 2 more')
})

test('news only: rows newer than the last look and at most two minutes old, each once', () => {
  const now = 10_000_000
  const old = { ts: now - QUEST_ITEM_LIVE_MS - 1, id: 'old' }
  const a = { ts: now - 5_000, id: 'a' }
  const first = freshRows([old, a], NO_MARK, now)
  assert.deepEqual(first.fresh.map((r) => r.id), ['a'], 'a replayed or old row never warns')
  assert.deepEqual(freshRows([old, a], first.mark, now).fresh, [], 'the same rows again: nothing')
  const b = { ts: a.ts, id: 'b' }
  const c = { ts: now, id: 'c' }
  assert.deepEqual(freshRows([old, a, b, c], first.mark, now).fresh.map((r) => r.id), ['b', 'c'], 'a second row in the same second is new')
})

test('sales come off the held count: all of them under the loot witness, those after the export under the dump', () => {
  const rows = [{ key: 'bat wing', log: 5, inv: 0, net: 5 }]
  const sales = [{ item: 'Bat Wing', count: 2, ts: 100 }]
  assert.equal(heldFromRows(rows, false, { handIns: [], itemKey: key, sales }).held['bat wing'], 3)
  const dumpRows = [{ key: 'bat wing', log: 1, inv: 6, net: 6 }]
  assert.equal(heldFromRows(dumpRows, true, { handIns: [], itemKey: key, sales, dumpAt: 50 }).held['bat wing'], 4, 'sold after the export')
  assert.equal(heldFromRows(dumpRows, true, { handIns: [], itemKey: key, sales, dumpAt: 200 }).held['bat wing'], 6, 'the export already saw them gone')
  assert.equal(heldFromRows(rows, false, { handIns: [], itemKey: key, sales: [{ item: 'Bat Wing', count: 9, ts: 1 }] }).held['bat wing'], undefined, 'never below none')
  assert.equal(heldFromRows(rows, false, { handIns: [], itemKey: key, counted: true, sales }).held['bat wing'], 3, 'the hand-ins count source does not count sales')
})

test('the three alerts\' words fill from the captures each signal declares', () => {
  const cases = [
    ['questItemKeep', QUEST_ITEM_KEEP_BANNER],
    ['questItemOffer', QUEST_ITEM_OFFER_BANNER],
    ['questItemLost', QUEST_ITEM_LOST_BANNER]
  ] as const
  for (const [signal, banner] of cases) {
    const declared = APP_SIGNAL_CAPTURES[signal]
    for (const t of tokensIn(banner)) assert.ok(declared.includes(t), `${signal}: ${t}`)
    assert.deepEqual(Object.keys(APP_SIGNAL_SAMPLE_CAPTURES[signal]).sort(), [...declared].sort())
  }
  const w = questItemWarning({ kind: 'offered', item: 'Bat Wing', merchant: 'Olva Dresk' }, need(2))
  assert.ok(w)
  assert.equal(applyCaptures(QUEST_ITEM_OFFER_BANNER, w.captures), w.text)
  const lost = questItemWarning({ kind: 'sold', item: 'Bat Wing', count: 1 }, need(1))
  assert.ok(lost)
  for (const t of tokensIn(QUEST_ITEM_LOST_BANNER)) assert.ok(t in lost.captures, t)
})

const copySeed = (seeds: readonly AlertDef[]): AlertDef[] => seeds.map((a) => ({ ...a }))
function stubStore(data: Record<string, unknown> = {}): Pick<CachedStore<StoreShape>, 'get' | 'set'> {
  return {
    get: (k: string): unknown => data[k],
    set: (k: string, v: unknown): void => {
      data[k] = v
    }
  } as unknown as Pick<CachedStore<StoreShape>, 'get' | 'set'>
}

test('seeded once, all three on and all three silent (owner: "this better be opt in")', () => {
  const next = withQuestItemAlerts([], undefined, copySeed)
  assert.deepEqual(next.map((a) => a.id), [...QUEST_ITEM_ALERT_IDS])
  assert.ok(next.every((a) => a.enabled && a.trigger.type === 'app' && a.cooldownMs === 0))
  assert.ok(next.every((a) => a.volume === 0 && a.alwaysPlay === undefined), 'no sound until the player raises a volume')
  assert.equal(withQuestItemAlerts(next, undefined, copySeed), next)
  const data: Record<string, unknown> = {}
  const store = stubStore(data)
  assert.equal(seedQuestItemAlertsOnce([], store, copySeed).length, 3)
  assert.equal(data.alertQuestItemSeed, true)
  assert.deepEqual(seedQuestItemAlertsOnce([], store, copySeed), [], 'a player who deletes them keeps them deleted')
})

test("an item whose name holds a '#' is still a need (Bunker Cell #1)", () => {
  const g = buildQuestGraph(input([zimel]))
  const needs = questPlanItemNeeds(g, [ZIMEL], {}, key)
  assert.equal(needs.get('bunker cell #1')?.item, 'Bunker Cell #1')
})

test('under the export-only count a loot says it is counted since the export, and the full line says how to keep it', () => {
  // owner, 2026-12-06: "it should attempt to track from inventory export to next one, what if someone forgets to run it"
  const heart: QuestItemNeed = { item: 'Heart of Frost', need: 1, have: 1, quests: ['Warrior Epic Quest'] }
  const w = questItemWarning({ kind: 'looted', item: 'Heart of Frost', count: 1 }, heart, { sinceExport: true })
  assert.equal(w?.short, 'Keep: Heart of Frost, 1 of 1 (since export)')
  assert.equal(w?.text, 'Keep: Heart of Frost, 1 of 1 (since export) for Warrior Epic Quest: type /outputfile inventory to count it from your inventory')
  assert.equal(questItemWarning({ kind: 'looted', item: 'Heart of Frost', count: 1 }, heart)?.short, 'Keep: Heart of Frost, 1 of 1', 'other count sources say nothing of it')
})

test("an auto-sell on loot of a needed item is a loss that names the fix (Malkil's Heart of Frost, owner 2026-12-07 AS1)", () => {
  // the engine's loot row for "You looted a Heart of Frost from a goblin wizard's corpse and sold it for free."
  // (eqlog world.rs: `and sold it for (free|<coin>)` is `disposition: 'sold'`)
  const ev = lootItemEvent({ item: 'Heart of Frost', disposition: 'sold', count: 1 })
  assert.deepEqual(ev, { kind: 'autosold', item: 'Heart of Frost', count: 1 })
  const heart: QuestItemNeed = { item: 'Heart of Frost', need: 1, have: 0, quests: ['Warrior Epic Quest'] }
  const w = questItemWarning(ev!, heart)
  assert.equal(w?.signal, 'questItemLost')
  assert.equal(w?.short, 'Auto-sold: Heart of Frost (Warrior Epic Quest). Take it off auto-sell.')
  assert.match(w!.text, /auto-sold a Heart of Frost on loot, needed for Warrior Epic Quest \(now 0 of 1\)\. Take it off auto-sell\./)
  // the epic keep list says so too
  const epic = questItemWarning(ev!, { ...heart, from: 'epic' })
  assert.equal(epic?.short, 'Auto-sold (epic): Heart of Frost (Warrior Epic Quest (epic keep list)). Take it off auto-sell.')
  // already holding enough: an auto-sell of a spare is no warning
  assert.equal(questItemWarning(ev!, { ...heart, have: 1 }), null)
})

