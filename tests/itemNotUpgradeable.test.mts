// ITEMS THAT CANNOT BE LEVELED UP (src/shared/itemNotUpgradeable.ts). Owner, 2026-12-13, from playing: "Juggernaut's
// trinket and the other trinket from that reward chest are NOT mote-able, they are not able to be leveled up at all."
// Juggernaut's Trinket is confirmed; the second trinket is Thurible of Efficacy (owner's window, 2026-12-14: no tier
// bar). Curio of Rage stays upgradeable.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isNotUpgradeable, withUpgradeRule } from '../src/shared/itemNotUpgradeable'
import { parseStatsBlock } from '../src/shared/itemStats'
import { scaleStatBlock, upgradeStateForTier } from '../src/shared/itemUpgrade'
import { scaleGearRow } from '../src/shared/planner/gearScale'
import { moteAdvice } from '../src/shared/planner/voidMotes'
import type { GearRow } from '../src/shared/planner/gear'
import type { PlannerInventoryHost } from '../src/shared/planner/inventorySlots'
import items from '../src/main/data/items.json'

const TRINKET = "Juggernaut's Trinket"
const TRINKET_PAGE = parseStatsBlock('LORE EQUIPPED NO TRADE\n\nSlot: RANGE\n\nAC: 75\n\nSize: LARGE WT: 0.1\n\nClass: WAR PAL RNG SHD MNK BER\n\nRace: ALL')
const THURIBLE = 'Thurible of Efficacy'
// The owner's window, 2026-12-14 (the wiki page lacks the flags and the second focus).
const THURIBLE_PAGE = parseStatsBlock(
  'LORE EQUIPPED NO TRADE\n\nSlot: RANGE\n\nSize: LARGE WT: 0.1\n\nClass: CLR DRU SHM NEC WIZ MAG ENC\n\nRace: ALL\n\nFocus Effect: Improved Damage III\n\nFocus Effect: Mana Preservation III'
)
const RING_PAGE = parseStatsBlock('Slot: FINGERS\n\nAC: 20\n\nSTR: +10\n\nSize: TINY WT: 0.1\n\nClass: ALL\n\nRace: ALL')

const TIERS = [0, 1, 4, 7, 10, 11]

test('both Karnor\'s Castle Chest trinkets are named, with or without a ` +N`, in any case; other items are not', () => {
  for (const n of [TRINKET, `${TRINKET} +3`, "juggernaut's trinket +10", THURIBLE, 'thurible of efficacy +2']) assert.equal(isNotUpgradeable(n), true, n)
  for (const n of ['Curio of Rage', 'Chausses of War', 'Mask of Efficiency', 'Windstriker', 'Engineer\'s Ring']) assert.equal(isNotUpgradeable(n), false, n)
})

test('they are real items in the committed data, in the RANGE slot', () => {
  const db = items.items as Record<string, { stats?: { slot?: string }; eraTag?: string }>
  for (const k of [TRINKET, THURIBLE]) assert.equal(db[k.toLowerCase()]?.stats?.slot, 'RANGE', k)
})

test('the item window block stays at base numbers at every slider tier and Amplification', () => {
  for (const [name, page] of [[TRINKET, TRINKET_PAGE], [THURIBLE, THURIBLE_PAGE]] as const) {
    const block = withUpgradeRule(page, name)
    assert.equal(block.notUpgradeable, true)
    for (const tier of TIERS) for (const amp of [false, true]) {
      const got = scaleStatBlock(block, upgradeStateForTier(tier, amp))
      assert.equal(got.ac, page.ac, `${name} +${String(tier)} AC`)
      assert.deepEqual(got.stats, page.stats, `${name} +${String(tier)} stats`)
      assert.deepEqual(got.saves, page.saves, `${name} +${String(tier)} no synthetic Void`)
      assert.equal(got.weight, page.weight, `${name} +${String(tier)} weight`)
    }
  }
})

test('an ordinary upgradeable item still scales, and withUpgradeRule leaves its block untouched', () => {
  assert.equal(withUpgradeRule(RING_PAGE, 'Engineer\'s Ring'), RING_PAGE)
  const at5 = scaleStatBlock(withUpgradeRule(RING_PAGE, 'Engineer\'s Ring'), upgradeStateForTier(5))
  assert.equal(at5.ac, 30, 'floor(20 + 20 * 5 / 10)')
  assert.notEqual(at5.ac, RING_PAGE.ac)
})

const row = (name: string, extra: Partial<GearRow> = {}): GearRow => ({
  key: name.toLowerCase(), name, searchKey: name.toLowerCase(), slots: ['RANGE'], classes: [], races: ['ALL'], flags: [],
  quest: false, playerCrafted: false, stats: { AC: 75 }, effects: [], ...extra
})

test('the Gear/Best in Slot row scores at base at any slider state; an ordinary row scales', () => {
  const fixed = row(TRINKET, { notUpgradeable: true })
  const plain = row('Plain Cloak')
  for (const tier of TIERS) {
    assert.deepEqual(scaleGearRow(fixed, upgradeStateForTier(tier)).stats, { AC: 75 }, `+${String(tier)}`)
  }
  assert.equal(scaleGearRow(plain, upgradeStateForTier(4)).stats.AC, 105, 'floor(75 + 75 * 4 / 10)')
})

test('the Void motes list never offers a trinket, and still offers an ordinary worn item', () => {
  const rows = [row(TRINKET, { notUpgradeable: true }), row('Plain Cloak')]
  const hosts: PlannerInventoryHost[] = [
    { slot: 'RANGE', name: TRINKET, key: rows[0]?.key ?? '' },
    { slot: 'BACK', name: 'Plain Cloak', key: rows[1]?.key ?? '', tier: 3 }
  ] as PlannerInventoryHost[]
  const list = moteAdvice(hosts, new Map(rows.map((r) => [r.key, r])), { target: 'AC', classes: [] })
  assert.deepEqual(list.map((a) => a.name), ['Plain Cloak'])
})
