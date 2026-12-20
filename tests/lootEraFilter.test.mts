// The Loot tab's era filter and era chip (owner, 2026-12-09: "He wants to optionally limit by era":
// tell the Kunark items in what you looted and hold from the classic ones). The rule is
// shared/itemEra.ts: the item page's banner, else its drop sources' zones (table era, never the log's
// lift), else the dropper's banner, else unknown. The filter rides the ledger's and the owned tail's
// filters as a predicate on the item name.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { eraFilterChoices, itemEra, itemInEra, laterEraOf, releaseRowFilter } from '../src/shared/itemEra'
import { eraView } from '../src/shared/eraView'
import type { ExpansionId } from '../src/shared/expansions'
import { filterKeyedLoot } from '../src/renderer/src/features/loot/lootFilter'
import { buildOwnedRows } from '../src/renderer/src/features/loot/ownedItems'
import type { InventoryRow } from '../src/renderer/src/features/inventory/reconcile'

test('the item page banner wins over the drop zones', () => {
  assert.deepEqual(itemEra('Kunark', [{ zones: ['Befallen'] }]), { eras: ['kunark'], basis: 'page' })
  assert.deepEqual(itemEra('Sky', []), { eras: ['classic'], basis: 'page' })
  assert.deepEqual(itemEra('Epics', []), { eras: ['kunark'], basis: 'page' })
  assert.deepEqual(itemEra('Chardok Revamp', []), { eras: ['kunark'], basis: 'page' })
})

test('a banner that names no expansion but is out of era leaves the item unknown (revamps stand in classic zones)', () => {
  assert.equal(itemEra('FearHateRevamp', [{ zones: ['Befallen'] }]), undefined)
  assert.equal(itemEra('Unknown', [{ zones: ['The Burning Wood'] }]), undefined)
})

test('no banner: the drop zones decide, and mixed sources keep both expansions in release order', () => {
  assert.deepEqual(itemEra(undefined, [{ zones: ['The Burning Wood'] }]), { eras: ['kunark'], basis: 'drops' })
  assert.deepEqual(itemEra(undefined, [{ zones: ['Burning Woods'] }, { zones: ['Blackburrow'] }]), { eras: ['classic', 'kunark'], basis: 'drops' })
  assert.deepEqual(itemEra('', [{ zones: ['Befallen'] }]), { eras: ['classic'], basis: 'drops' })
})

test("a source whose zones name no era falls back to the dropper's banner; nothing at all is unknown", () => {
  assert.deepEqual(itemEra(undefined, [{ zones: ['Various'], eraTag: 'Kunark' }]), { eras: ['kunark'], basis: 'drops' })
  // the zone outranks the dropper's banner (a cave bat is bannered Velious and lives in a classic zone)
  assert.deepEqual(itemEra(undefined, [{ zones: ['Befallen'], eraTag: 'Velious' }]), { eras: ['classic'], basis: 'drops' })
  assert.equal(itemEra(undefined, []), undefined)
  assert.equal(itemEra(undefined, [{ zones: ['Various'] }, { zones: [] }]), undefined)
})

test('membership and the chip era: unknown belongs to none; classic-only items get no chip', () => {
  assert.equal(itemInEra(['classic', 'kunark'], 'kunark'), true)
  assert.equal(itemInEra(['classic'], 'kunark'), false)
  assert.equal(itemInEra(undefined, 'classic'), false)
  assert.equal(laterEraOf(['classic', 'kunark']), 'kunark')
  assert.equal(laterEraOf(['classic']), undefined)
  assert.equal(laterEraOf(undefined), undefined)
})

test('the choices are the expansions in play that open an era; a stored era no longer offered reads as all', () => {
  assert.deepEqual(
    eraFilterChoices((id) => id !== 'velious'),
    ['classic', 'kunark']
  )
  assert.deepEqual(
    eraFilterChoices((id) => id === 'classic'),
    ['classic']
  )
  // Kunark out leaves Velious out too, even when Velious alone is ticked (the ladder stops at the gap).
  assert.deepEqual(
    eraFilterChoices((id) => id !== 'kunark'),
    ['classic']
  )
})

const ERAS: Record<string, ExpansionId[]> = { 'Jaundiced Bone Bracer': ['kunark'], 'Bone Chips': ['classic'], 'Spiroc Feather': ['classic', 'kunark'], 'Rusty Dagger': [] }
const erasOf = (item: string): ExpansionId[] | undefined => ERAS[item]
/** The Era chip with only Kunark ticked, and with Kunark unticked. */
const KUNARK = eraView(false, ['classic', 'nektropos'])
const CLASSIC = eraView(false, ['kunark'])

test('the Era chip keeps the ledger rows of the releases it lists; every box ticked keeps every row', () => {
  assert.equal(releaseRowFilter(eraView(false), erasOf), undefined)
  const keyed = ['Jaundiced Bone Bracer', 'Bone Chips', 'Spiroc Feather', 'Rusty Dagger'].map((item, i) => ({
    item,
    itemKey: item.toLowerCase(),
    countKey: item.toLowerCase(),
    timestamp: i,
    looter: 'You'
  }))
  const kept = (inEra: ((item: string) => boolean) | undefined): string[] =>
    filterKeyedLoot({ keyed: keyed as never, questOnly: false, match: null, isQuestItem: () => false, ...(inEra ? { inEra } : {}) }).map((e) => e.item)
  assert.deepEqual(kept(releaseRowFilter(KUNARK, erasOf)).sort(), ['Jaundiced Bone Bracer', 'Spiroc Feather'], 'only Kunark: an item no release names is not one')
  assert.deepEqual(kept(releaseRowFilter(CLASSIC, erasOf)).sort(), ['Bone Chips', 'Rusty Dagger', 'Spiroc Feather'], 'unknown stays while the base game is ticked')
  assert.equal(kept(undefined).length, 4)
})

test('the filter reaches the owned-only rows too', () => {
  const row = (name: string): InventoryRow => ({ key: name.toLowerCase(), name }) as unknown as InventoryRow
  const rows = buildOwnedRows({
    source: [row('Jaundiced Bone Bracer'), row('Bone Chips')],
    questOnly: false,
    match: null,
    isQuestItem: () => false,
    inEra: releaseRowFilter(KUNARK, erasOf)
  })
  assert.deepEqual(
    rows.map((r) => r.item),
    ['Jaundiced Bone Bracer']
  )
})
