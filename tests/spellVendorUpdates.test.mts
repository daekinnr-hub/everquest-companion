// The Gaps tab's "Spell vendors missing from the wiki" list (shared/spellVendorUpdates.ts): grouped by merchant
// then spell, Kunark 51+ first, the paste text in the page's own layout, Done marks left out. Real rows: the
// owner's log of 2026-12-08 (Defector Jabitzu, New Sebilis Expedition) and the cached Alter Plane: Hate page.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spellObtainOf, vendorRowsBySpell } from '../src/shared/spellSource'
import { spellVendorUpdateKey, spellVendorUpdates } from '../src/shared/spellVendorUpdates'
import type { JudgedVendorRow } from '../src/shared/spellVendors'
import type { UnlockSpell } from '../src/shared/levelUnlocks'

// Judged as stock (a class vendor, spellVendorStock.ts); the seen-once test below drops the verdict.
const row = (item: string, merchant: string, zone = 'New Sebilis Expedition'): JudgedVendorRow => ({
  item,
  merchant,
  zone,
  copper: 36_640,
  quotes: 1,
  bought: 0,
  firstAt: 1,
  lastAt: 1,
  standing: 'class vendor'
})

const HATE_PAGE = '{{SpellWhereTable|\n{{SpellWhereRowB | [[Erudin]] | [[Qualtis Weslent]] | Library (F3) | (-1108,-253) }}\n}}'

const SPELLS = [
  { name: 'Alter Plane: Hate', at: [{ cls: 'WIZ', level: 46 }], obtain: spellObtainOf(HATE_PAGE) },
  { name: 'Alter Plane: Sky', at: [{ cls: 'WIZ', level: 46 }] },
  { name: 'Ice Spear of Solist', at: [{ cls: 'WIZ', level: 60 }], eraTag: 'Kunark', obtain: { drop: true } },
  { name: 'Burnout', at: [{ cls: 'MAG', level: 10 }], obtain: { vendors: [{ zone: 'The Rathe Mountains', vendor: 'Scribe Noglleg' }] } }
] as UnlockSpell[]

const SEEN = vendorRowsBySpell([
  row('Spell: Alter Plane: Hate', 'Defector Jabitzu'),
  row('Spell: Alter Plane: Sky', 'Defector Jabitzu'),
  row('Spell: Ice Spear of Solist', 'Wanderer Rakshaazi'),
  row('Spell: Burnout', 'Scribe Noglleg', 'The Rathe Mountains')
])

test('grouped by merchant then spell, Kunark 51+ first; a vendor already on the page is not listed', () => {
  const list = spellVendorUpdates(SPELLS, SEEN)
  assert.deepEqual(
    list.groups.map((g) => [g.merchant, g.kunark, g.updates.map((u) => u.spell)]),
    [
      ['Wanderer Rakshaazi', 1, ['Ice Spear of Solist']],
      ['Defector Jabitzu', 0, ['Alter Plane: Hate', 'Alter Plane: Sky']]
    ]
  )
  assert.equal(list.total, 3)
  assert.equal(list.kunark, 1)
})

test('the paste text: the row alone under an existing table, else wrapped in one; the zone through the wiki namer', () => {
  const list = spellVendorUpdates(SPELLS, SEEN, { wikiZone: (z) => (z === 'New Sebilis Expedition' ? 'New Sebilis' : z) })
  const jabitzu = list.groups.find((g) => g.merchant === 'Defector Jabitzu')
  assert.equal(jabitzu?.updates[0].text, '{{SpellWhereRow  | [[New Sebilis]] | [[Defector Jabitzu]] |  |  }}')
  assert.equal(jabitzu?.updates[1].text, '{{SpellWhereTable|\n{{SpellWhereRow  | [[New Sebilis]] | [[Defector Jabitzu]] |  |  }}\n}}')
})

test('a Done entry is left out unless Show done; its key is the spell and the merchant', () => {
  const done = new Set([spellVendorUpdateKey('Alter Plane: Sky', 'Defector Jabitzu')])
  assert.equal(spellVendorUpdates(SPELLS, SEEN, { done }).total, 2)
  assert.equal(spellVendorUpdates(SPELLS, SEEN, { done, showDone: true }).total, 3)
  assert.equal(spellVendorUpdateKey('Alter Plane: Sky', 'Defector Jabitzu'), spellVendorUpdateKey('alter plane: sky', 'defector jabitzu'))
})

test('Show done counts the Done entries it brings back, and switching it on brings exactly those back', () => {
  const done = new Set([spellVendorUpdateKey('Alter Plane: Sky', 'Defector Jabitzu')])
  const off = spellVendorUpdates(SPELLS, SEEN, { done })
  const on = spellVendorUpdates(SPELLS, SEEN, { done, showDone: true })
  assert.equal(off.done, 1, 'the chip reads "Show done (1)"')
  assert.equal(on.done, 1, 'shown or not, as its sibling Show seen-once')
  assert.equal(on.total - off.total, off.done)
  assert.equal(spellVendorUpdates(SPELLS, SEEN).done, 0, 'nothing marked, nothing counted')
})

test("an entry's level is the scroll's stated level, not the one the player's own rank lowered it to", () => {
  const lowered = [{ name: 'Ice Spear of Solist', at: [{ cls: 'WIZ', level: 55, baseLevel: 60 }], eraTag: 'Kunark', obtain: { drop: true } }] as UnlockSpell[]
  assert.equal(spellVendorUpdates(lowered, SEEN).groups[0].updates[0].level, 60)
})
