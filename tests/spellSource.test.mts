// Where a spell comes from: the wiki's `where_to_obtain` (shared/spellSource.ts), the log's `spellVendors` rows
// (shared/spellVendors.ts), the Spellbook's Source column and filter (shared/spellbook.ts), and the wiki row a
// spell page lacks. Real text: the cached Alter Plane: Hate page (50524), Kunark drop pages, and the owner's log
// of 2026-12-08 (Defector Jabitzu, New Sebilis Expedition).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  missingWikiVendors,
  spellObtainOf,
  spellSourceOf,
  spellSourceText,
  spellNameKey,
  spellWhereAddText,
  spellWhereRowText,
  vendorRowsBySpell
} from '../src/shared/spellSource'
import { copperText, mergeSpellVendors, scrollSpellName, type JudgedVendorRow, type SpellVendorRow } from '../src/shared/spellVendors'
import { hasMergeRule } from '../src/shared/logArchive/mergeRules'
import { CAPTURED_MODULES } from '../src/shared/logArchive/modules'
import { spellbookCorpus, spellbookRowsOf } from '../src/shared/spellbook'
import type { UnlockSpell } from '../src/shared/levelUnlocks'

// Alter Plane: Hate's `where_to_obtain`, as cached (scripts/sources/cache/spells/50524.wikitext).
const ALTER_PLANE_HATE = `

{{SpellWhereTable|
{{SpellWhereRowB | [[Erudin]] | [[Qualtis Weslent]] | Library (F3) | (-1108,-253) }}
{{SpellWhereRow  | [[Neriak|Neriak - 3rd Gate]] | [[Misar D'Dbth]] | Library (F1) | (912,-1349) }}
{{SpellWhereRowB | [[Felwithe|Southern Felwithe]] | [[Stormy]] | Wizard Guild | (460,-458) }}
}}`

// The owner's log, 2026-12-08: `Defector Jabitzu told you, 'That'll be 36 platinum 6 gold 4 silver per Spell:
// Alter Plane: Sky.'` and `You purchased 1 Spell: Alter Plane: Hate from Defector Jabitzu for 36 platinum 2 gold
// 5 silver 8 copper.`, as the engine folds them (spell_vendors_tests.rs pins the same numbers).
const SKY: SpellVendorRow = {
  item: 'Spell: Alter Plane: Sky',
  merchant: 'Defector Jabitzu',
  zone: 'New Sebilis Expedition',
  copper: 36_640,
  quotes: 1,
  bought: 0,
  firstAt: 10_000,
  lastAt: 10_000
}
const HATE: SpellVendorRow = { ...SKY, item: 'Spell: Alter Plane: Hate', copper: 36_258, quotes: 0, bought: 1, firstAt: 20_000, lastAt: 20_000 }
// Jabitzu is the wiki's Wizard spell vendor of New Sebilis (Wizard class page), so both rows judge as stock
// (spellVendorStock.ts); a row with no verdict is seen once.
const stock = (r: SpellVendorRow): JudgedVendorRow => ({ ...r, standing: 'class vendor' })

test('the vendor rows of a spell page are read by their link titles', () => {
  const o = spellObtainOf(ALTER_PLANE_HATE)
  assert.deepEqual(o, {
    vendors: [
      { zone: 'Erudin', vendor: 'Qualtis Weslent' },
      { zone: 'Neriak', vendor: "Misar D'Dbth" },
      { zone: 'Felwithe', vendor: 'Stormy' }
    ]
  })
})

test('a Kunark drop page is a drop; a quest page a quest; a Related Quests heading is no statement; nothing is undefined', () => {
  assert.deepEqual(spellObtainOf('\n* Kunark Level 50+ Mob Drop \n'), { drop: true })
  assert.deepEqual(spellObtainOf('\n* Drops from Level 50+ Kunark Mobs\n'), { drop: true })
  assert.deepEqual(spellObtainOf('\n* Kunark Level 50+ Mob Drop\n\n==Related Quests==\n* [[Druid Spells]]\n'), { drop: true })
  assert.deepEqual(spellObtainOf('\n* This spell is obtained via a quest: [[Druid Spells]].\n'), { quest: true })
  assert.equal(spellObtainOf(''), undefined)
  assert.equal(spellObtainOf(undefined), undefined)
  // A struck vendor no longer sells it.
  assert.equal(spellObtainOf('{{SpellWhereRow | [[Erudin]] | <s>[[Gralbug]]</s> | | }}'), undefined)
})

test("the log's merchant is sold, seen by you, first; a wiki vendor the log did not see follows", () => {
  const seen = vendorRowsBySpell([stock(SKY), stock(HATE)])
  const src = spellSourceOf(spellObtainOf(ALTER_PLANE_HATE), seen.get(spellNameKey('Alter Plane: Hate')))
  assert.equal(src.kind, 'sold')
  assert.equal(src.sellers.length, 4)
  assert.deepEqual(src.sellers[0], {
    merchant: 'Defector Jabitzu',
    zone: 'New Sebilis Expedition',
    copper: 36_258,
    seen: true,
    onWiki: false,
    lastAt: 20_000,
    standing: true,
    evidence: 'class vendor'
  })
  assert.equal(spellSourceText(src), 'Sold by Defector Jabitzu (New Sebilis Expedition), 36p 2g 5s 8c (seen by you) +3 more')
  assert.deepEqual(
    missingWikiVendors(src).map((s) => s.merchant),
    ['Defector Jabitzu']
  )
})

test('drop only needs the wiki to say it drops and no vendor anywhere; a log vendor makes it sold', () => {
  const drop = spellObtainOf('* Kunark Level 50+ Mob Drop')
  assert.equal(spellSourceText(spellSourceOf(drop)), 'Drop only')
  assert.equal(spellSourceOf(drop, [stock(SKY)]).kind, 'sold')
  assert.equal(spellSourceText(spellSourceOf(undefined)), 'Unknown')
  assert.equal(spellSourceText(spellSourceOf({ quest: true })), 'Quest')
})

test('a vendor already on the spell page is not offered again', () => {
  const row: SpellVendorRow = { ...HATE, merchant: 'Stormy', zone: 'Southern Felwithe' }
  const src = spellSourceOf(spellObtainOf(ALTER_PLANE_HATE), [row])
  assert.equal(src.sellers.length, 3, 'one row per merchant')
  assert.deepEqual(missingWikiVendors(src), [])
})

test("the wiki row to add is the page's own layout, the zone in the wiki's spelling, place and loc left blank", () => {
  const src = spellSourceOf(undefined, [HATE])
  assert.equal(spellWhereRowText(src.sellers[0]), '{{SpellWhereRow  | [[New Sebilis Expedition]] | [[Defector Jabitzu]] |  |  }}')
  assert.equal(
    spellWhereRowText(src.sellers[0], () => 'New Sebilis'),
    '{{SpellWhereRow  | [[New Sebilis]] | [[Defector Jabitzu]] |  |  }}'
  )
})

test('scroll names, coin text', () => {
  assert.equal(scrollSpellName('Spell: Alter Plane: Sky'), 'Alter Plane: Sky')
  assert.equal(scrollSpellName("Song: Selo's Accelerando"), "Selo's Accelerando")
  assert.equal(scrollSpellName('Tome of Endless Enchantments'), 'Endless Enchantments')
  assert.equal(scrollSpellName('Spell Tablet Solution'), null)
  assert.equal(copperText(36_640), '36p 6g 4s')
  assert.equal(copperText(0), 'free')
})

test('the module is captured with each archive and merges: counts summed, the later zone and price, first sight first', () => {
  assert.ok(CAPTURED_MODULES.includes('spellVendors'))
  assert.ok(hasMergeRule('spellVendors'))
  const older: SpellVendorRow = { ...SKY, zone: 'The Rathe Mountains', copper: 40_000 }
  const newer: SpellVendorRow = { ...SKY, quotes: 2, bought: 1, firstAt: 50_000, lastAt: 60_000 }
  const merged = mergeSpellVendors([older], [HATE, newer])
  assert.deepEqual(merged, [
    { ...SKY, zone: 'New Sebilis Expedition', copper: 36_640, quotes: 3, bought: 1, firstAt: 10_000, lastAt: 60_000 },
    HATE
  ])
  assert.equal(mergeSpellVendors({ rows: [] }, [SKY]), null)
})

test('the Spellbook carries the source per row and the Sold / Drop only filter narrows on it', () => {
  const spells: UnlockSpell[] = [
    { name: 'Alter Plane: Hate', at: [{ cls: 'WIZ', level: 46 }], obtain: spellObtainOf(ALTER_PLANE_HATE) },
    { name: 'Ice Comet', at: [{ cls: 'WIZ', level: 49 }], obtain: { drop: true } },
    { name: 'Alter Plane: Sky', at: [{ cls: 'WIZ', level: 46 }], obtain: { drop: true } },
    { name: 'Fizzle', at: [{ cls: 'WIZ', level: 1 }] }
  ] as UnlockSpell[]
  const corpus = spellbookCorpus(spells, 0, undefined, vendorRowsBySpell([stock(SKY)]))
  const kinds = Object.fromEntries(spellbookRowsOf(corpus, { sort: 'name' }).map((r) => [r.name, r.source.kind]))
  assert.deepEqual(kinds, { 'Alter Plane: Hate': 'sold', 'Alter Plane: Sky': 'sold', Fizzle: 'unknown', 'Ice Comet': 'drop' })
  assert.deepEqual(
    spellbookRowsOf(corpus, { source: 'drop' }).map((r) => r.name),
    ['Ice Comet']
  )
  assert.deepEqual(
    spellbookRowsOf(corpus, { source: 'sold', sort: 'name' }).map((r) => r.name),
    ['Alter Plane: Hate', 'Alter Plane: Sky']
  )
  // Every column sorts; an unknown source trails.
  assert.equal(spellbookRowsOf(corpus, { sort: 'source' }).at(-1)?.name, 'Fizzle')
})

test("the log's backtick reads as the wiki's apostrophe (Fire Spiral of Al`Kabor, the owner's log)", () => {
  const row: SpellVendorRow = { ...SKY, item: 'Spell: Fire Spiral of Al`Kabor' }
  assert.equal(vendorRowsBySpell([row]).get(spellNameKey("Fire Spiral of Al'Kabor"))?.length, 1)
})

test('the text to paste: the rows alone under an existing table, else the table around them; nothing when nothing is missing', () => {
  const onPage = spellSourceOf(spellObtainOf(ALTER_PLANE_HATE), [stock(HATE)])
  assert.equal(spellWhereAddText(onPage, true), '{{SpellWhereRow  | [[New Sebilis Expedition]] | [[Defector Jabitzu]] |  |  }}')
  const dropPage = spellSourceOf({ drop: true }, [stock(SKY)])
  assert.equal(
    spellWhereAddText(dropPage, false),
    '{{SpellWhereTable|\n{{SpellWhereRow  | [[New Sebilis Expedition]] | [[Defector Jabitzu]] |  |  }}\n}}'
  )
  assert.equal(spellWhereAddText(spellSourceOf(spellObtainOf(ALTER_PLANE_HATE)), true), '')
})

test('scroll names match the catalog by rule: quote marks, vs., spaces and hyphens (the owner log\'s 27 misses down to 11)', () => {
  const pairs: [string, string][] = [
    ['Garrisons Mighty Mana Shock', "Garrison's Mighty Mana Shock"],
    ['Invisibility vs. Undead', 'Invisibility versus Undead'],
    ['Illusion: Half Elf', 'Illusion: Half-Elf'],
    ['Illusion: Drybone', 'Illusion: Dry Bone'],
    ['Translocate Stonebrunt', 'Translocate: Stonebrunt'],
    ['Torbas Acid Blast', "Torbas' Acid Blast"],
    ['Frost Spiral of Al`Kabor', "Frost Spiral of Al'Kabor"]
  ]
  for (const [log, wiki] of pairs) assert.equal(spellNameKey(log), spellNameKey(wiki), log)
  // Other words are other spells: no guess.
  assert.notEqual(spellNameKey('Reconstitute'), spellNameKey('Reconstitution'))
  assert.notEqual(spellNameKey('Beguile Plant'), spellNameKey('Beguile Plants'))
})
