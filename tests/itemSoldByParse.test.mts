// The item page's `|soldby` (src/main/itemSoldByParse.ts) and its place in the item parser
// (itemLookupParse.ts `parseItemWikitext`), on verbatim cached wikitext (scripts/sources/cache/items).
// Wiki text, not game log.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseItemWikitext } from '../src/main/itemLookupParse'
import { parseSoldBy } from '../src/main/itemSoldByParse'
import { zoneEntryFromCatalog } from '../src/shared/zones'
import itemsJson from '../src/main/data/items.json'
import type { ItemDbFile } from '../src/main/itemsDb'

// Lime Coated Meshing, verbatim (batch-32807-50.json): the owner's Rebreather material.
const LIME = `|soldby =

{{ItemWhereTable|
{{ItemWhereRow   | [[Ak'Anon]]                       | [[Rylin Coil]]                |               | (1469, -190) }}
{{ItemWhereRow   | [[The Overthere]]                 | [[Tin Merchant V]]            |               | (2612, 2527) }}
{{ItemWhereRow   | [[Steamfont Mountains]]           | [[Bom Knotwood]]              |               | (175, -875) }}
}}

}}</onlyinclude>`

test('|soldby: zone, merchant and the /loc of each ItemWhereRow, in page order', () => {
  assert.deepEqual(parseSoldBy(LIME), [
    { vendor: 'Rylin Coil', zone: "Ak'Anon", loc: { y: 1469, x: -190 } },
    { vendor: 'Tin Merchant V', zone: 'The Overthere', loc: { y: 2612, x: 2527 } },
    { vendor: 'Bom Knotwood', zone: 'Steamfont Mountains', loc: { y: 175, x: -875 } }
  ])
})

test('|soldby: an ItemWhereRowVel row is marked Velious; a piped zone reads as its label; a height is kept', () => {
  // Vaashar's Sweet Treats, verbatim rows (a part of its table)
  const block = `{{ItemWhereTable|
{{ItemWhereRow   | [[Cabilis|East Cabilis]]          | [[Klok Sweetzie]]             |               | (551, 159) }}
{{ItemWhereRow   | [[Crystal Caverns]]               | [[Praps Gemshard]]            |               | (-250, 370, -424) }}
{{ItemWhereRowVel| [[Skyshrine]]                     | [[Chef Kollof]]               |               | (142, -474) }}
{{ItemWhereRowVel| [[Stonebrunt Mountains]]          | [[Chef Stead]]                |               | (1348, -490) }}
}}`
  assert.deepEqual(parseSoldBy(block), [
    { vendor: 'Klok Sweetzie', zone: 'East Cabilis', loc: { y: 551, x: 159 } },
    { vendor: 'Praps Gemshard', zone: 'Crystal Caverns', loc: { y: -250, x: 370, z: -424 } },
    { vendor: 'Chef Kollof', zone: 'Skyshrine', loc: { y: 142, x: -474 }, velious: true },
    { vendor: 'Chef Stead', zone: 'Stonebrunt Mountains', loc: { y: 1348, x: -490 }, velious: true }
  ])
})

test('|soldby: a struck merchant (no longer sells it) is no seller', () => {
  // Block of Adamantite, verbatim
  const block = `{{ItemWhereTable|
{{ItemWhereRow   | [[Neriak|Neriak Commons]]         | [[Trista N\`Ryt]]              |               | (70, -857) }}
{{ItemWhereRow   | [[Neriak|Neriak Third Gate]]      | [[Draan N\`Ryt]]               |               | (694, -1780) }}
{{ItemWhereRow   | [[Oggok]]                         | <s>[[Gralbug]]</s>                   |No longer exists| (332, 782) }}
{{ItemWhereRow   | [[Oggok]]                         | <s>[[Puglala]]</s>                   |No longer sells| (95, 846)  }}
}}`
  assert.deepEqual(
    parseSoldBy(block).map((r) => r.vendor),
    ['Trista N`Ryt', 'Draan N`Ryt']
  )
})

test('|soldby: a zone heading is the zone of the bullets under it, never a merchant', () => {
  // Black Drum, Treatise on the Summoner Arte and Giant Sack, verbatim
  assert.deepEqual(parseSoldBy('\n[[Rathe Mountains]]\n\n* [[Stablehand Fleeb]]\n'), [{ vendor: 'Stablehand Fleeb', zone: 'Rathe Mountains' }])
  assert.deepEqual(parseSoldBy('[[Cabilis]]\n* [[a forbidden scribe]]'), [{ vendor: 'a forbidden scribe', zone: 'Cabilis' }])
  assert.deepEqual(parseSoldBy('* [[Bendad the Trader]]'), [{ vendor: 'Bendad the Trader' }])
  // made up: a second heading, a piped one no zone table knows, a zone with nobody under it, a lone merchant
  assert.deepEqual(parseSoldBy('[[Freeport|East Freeport]]\n* [[A]]\n* [[B]]\n[[Neriak]]\n* [[C]]'), [
    { vendor: 'A', zone: 'East Freeport' },
    { vendor: 'B', zone: 'East Freeport' },
    { vendor: 'C', zone: 'Neriak' }
  ])
  assert.deepEqual(parseSoldBy('[[Rathe Mountains]]'), [])
  assert.deepEqual(parseSoldBy('[[Some Merchant]]\n[[Category:Drums]]'), [{ vendor: 'Some Merchant' }])
})

test('the item parser carries soldBy last, and only when the page lists a merchant', () => {
  const page = `<onlyinclude>{{Itempage\n|itemname = Lime Coated Meshing\n|statsblock = WT: 1.0 Size: SMALL\n${LIME}`
  const parsed = parseItemWikitext('Lime Coated Meshing', page)
  assert.equal(parsed.soldBy?.length, 3)
  // after every older field; only the newer ones (merchantValue, 2026-12-17) follow it
  assert.deepEqual(Object.keys(parsed).slice(-2), ['soldBy', 'merchantValue'])
  assert.equal(parseItemWikitext('X', '<onlyinclude>{{Itempage\n|statsblock = WT: 1.0\n|soldby = \n}}</onlyinclude>').soldBy, undefined)
})

test('items.json: the Rebreather materials the owner asked about carry their merchants', () => {
  const items = (itemsJson as unknown as ItemDbFile).items
  for (const key of ['lime coated meshing', 'metal fastening', 'sharkskin tubing', 'platemail helm']) {
    const rows = items[key]?.soldBy ?? []
    assert.ok(rows.length > 0, `${key} lists no merchant`)
    for (const row of rows) assert.ok(row.vendor !== '' && row.zone !== undefined, `${key}: ${JSON.stringify(row)}`)
  }
})

test('items.json: no merchant is a zone', () => {
  const zones = Object.values((itemsJson as unknown as ItemDbFile).items).flatMap((e) => (e.soldBy ?? []).filter((r) => zoneEntryFromCatalog(r.vendor) !== null).map((r) => `${e.page}: ${r.vendor}`))
  assert.deepEqual(zones, [])
})
