// Zones that need a key to enter (owner, 2026-12-08): the key page parse (src/shared/zoneKeysParse.ts) on the
// wiki's own wording, and the committed table (src/shared/zoneKeys.json) the app reads through zoneKeyFor.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { followRedirect, itemPageField, keyPageFacts, keyQuestPieces, wikiLinks } from '../src/shared/zoneKeysParse'
import { keyPiecesOf, zoneKeyFor, type ZoneKeysFile } from '../src/shared/zoneKeys'
import zoneKeysJson from '../src/shared/zoneKeys.json' with { type: 'json' }
import { assertCorpusFloor } from './corpusFloor.mts'

// Trimmed from the cached item pages (scripts/sources/cache/items), the fields kept word for word.
const TRAKANON_IDOL = `{{Kunark Era}}

<onlyinclude>{{Itempage
|notes       = This key allows (self-only) access to [[Old Sebilis]]. For more information see the [[Key Compendium]].

Not soulbound until ~July 2000, 1 month into {{Era | Hole}} Era
|itemname    = Trakanon Idol
|lucy_img_ID = 894
|statsblock  =
NO DROP<br>
|relatedquests =

* [[Rune of Scale Quest]]

}}</onlyinclude>


[[Category:Keys]]

[[Category:Quest Items]]`

const KEY_OF_VEESHAN = `{{Kunark Era}}
<onlyinclude>{{Itempage
|notes       = This is the key to access [[Veeshan's Peak]]. For more information see the [[Key Compendium]].

|itemname    = Key of Veeshan
|relatedquests =

* [[Rune of Scale Quest]]

}}</onlyinclude>
[[Category:Keys]]`

const HOLE_KEY = `{{Classic Era}}

<onlyinclude>{{Itempage
|notes       = {{ Item Lore | 'Hole Key' }}

This key grants access to [[The Hole]] zone (see [[Key Compendium]] for more information).

== Faction Requirements ==
''' You will need Apprehensivly or higher with [[Heretics]] to buy the Hole Key from the merchant.'''
|itemname    = Hole Key
|soldby =
''Cost is around 105pp''
{{ItemWhereTable|
{{ItemWhereRow   | [[Paineel]]                       | [[Rallia Hapera]]             |               | (941, 770) }}
}}

}}</onlyinclude>


[[Category:Vendor Sold]]
[[Category:Keys]]`

const CRYSTAL_KEY = `<onlyinclude>{{Itempage
|notes       = {{Item Lore|2nd floor key}} Gives access to the 2nd floor of the [[Tower of Frozen Shadow]] from the 1st floor. See [[Key Compendium]].
|itemname    = Crystal Key
}}</onlyinclude>
[[Category:Keys]]`

const SHRINE_KEY = `<onlyinclude>{{Itempage
|notes       = Allows entrance to [[Cobalt Scar]] from [[Skyshrine]]. It is soulbound (appears in your inventory after death).
|itemname    = Shrine Key
}}</onlyinclude>
[[Category:Keys]]`

test('A KEY PAGE THAT SAYS IT ALLOWS ACCESS TO A ZONE names the zone and its related quests', () => {
  assert.deepEqual(keyPageFacts('Trakanon Idol', TRAKANON_IDOL), { key: 'Trakanon Idol', zone: 'Old Sebilis', quests: ['Rune of Scale Quest'], soldBy: [] })
  assert.deepEqual(keyPageFacts('Key of Veeshan', KEY_OF_VEESHAN), { key: 'Key of Veeshan', zone: "Veeshan's Peak", quests: ['Rune of Scale Quest'], soldBy: [] })
})

test('A SOLD KEY names its merchant and the merchant\'s zone', () => {
  assert.deepEqual(keyPageFacts('Hole Key', HOLE_KEY), { key: 'Hole Key', zone: 'The Hole', quests: [], soldBy: [{ merchant: 'Rallia Hapera', zone: 'Paineel' }] })
})

test('A KEY TO A FLOOR OR A DOOR, or a page outside Category:Keys, is not a zone key', () => {
  assert.equal(keyPageFacts('Crystal Key', CRYSTAL_KEY), null)
  assert.equal(keyPageFacts('Shrine Key', SHRINE_KEY), null)
  assert.equal(keyPageFacts('Trakanon Idol', TRAKANON_IDOL.replace('[[Category:Keys]]', '')), null)
})

test('itemPageField stops at the next field; wikiLinks keeps each page once, anchors and labels dropped', () => {
  assert.match(itemPageField(TRAKANON_IDOL, 'notes'), /access to \[\[Old Sebilis\]\]/)
  assert.doesNotMatch(itemPageField(TRAKANON_IDOL, 'notes'), /itemname/)
  assert.deepEqual(wikiLinks('[[Key_to_Sebilis#Key_to_Old_Sebilis|Key to Sebilis]] and [[Key to Sebilis]], [[Category:Keys]]'), ['Key to Sebilis'])
})

test('followRedirect follows the wiki\'s redirects and stops on a loop', () => {
  const r = new Map([
    ['Rune of Scale Quest', "Sebilis and Veeshan's Peak Key Quest"],
    ['A', 'B'],
    ['B', 'A']
  ])
  assert.equal(followRedirect('Rune of Scale Quest', r), "Sebilis and Veeshan's Peak Key Quest")
  assert.equal(followRedirect('Key to Charasis Quest', r), 'Key to Charasis Quest')
  assert.ok(['A', 'B'].includes(followRedirect('A', r)))
})

test('THE COMMITTED TABLE: Old Sebilis, Howling Stones, Veeshan\'s Peak and The Hole, each quest on the Quests tab; no Velious zone', () => {
  const seb = zoneKeyFor('sebilis')
  assert.equal(seb?.key, 'Trakanon Idol')
  assert.deepEqual(seb?.quests, [{ page: "Sebilis and Veeshan's Peak Key Quest", catalog: true }])
  const chs = zoneKeyFor('charasis')
  assert.equal(chs?.key, 'Key to Charasis')
  assert.deepEqual(chs?.quests, [{ page: 'Key to Charasis Quest', catalog: true }])
  assert.equal(zoneKeyFor('veeshan')?.key, 'Key of Veeshan')
  assert.deepEqual(zoneKeyFor('hole')?.soldBy, [{ merchant: 'Rallia Hapera', zone: 'Paineel' }])
  assert.equal(zoneKeyFor('sleeper'), null)
  assert.equal(zoneKeyFor('qeynos'), null)
  assert.equal(zoneKeyFor(null), null)
})

// ---- Key pieces (owner, 2026-12-08, Q48: show which zone key an item is a piece of, from the wiki's key quests:
// "if we know yes"). Trimmed from the cached quest page "Sebilis and Veeshan's Peak Key Quest", wording kept.
const SEB_VP_QUEST = `{| class="questTopTable"
! ''' Related Zones: '''
| [[Burning Woods]], [[Old Sebilis]], [[Swamp of No Hope]]
|}

== Rewards ==

<ul><li>  {{:Trakanon Idol}}
</li><li> {{:Key of Veeshan}}
</li></ul>

== Description ==

This is the quest to get the keys to enter [[Old Sebilis]] and [[Veeshan's Peak]]. The [[Bone Chips]] here are not a piece.

== Key to Old Sebilis ==

'''For the [[Trakanon Idol]] (key to [[Old Sebilis]]):'''

* The [[Medallion of the Kunzar]] drops from the [[froglok forager]] in Trakanon's Teeth.
* The [[Medallion of the Nathsar]] drops from the [[froglok hunter]] in Trakanon's Teeth.

== Key to Veeshan's Peak ==
You need to obtain three medallions (Jarsath, Obulus and Kylong) and {{:Trakanon's Tooth}}, turn them in.
*[[Medallion of the Jarsath]] - Quest
* [[Medallion of the Obulus]] - Quest

=== Medallion Quests ===

To obtain the medallions you need the 3 broken [[Piece of a medallion]] for each.

=== Dialogue ===

:''Emperor Ganak says 'If you can return to me the Medallion of the Kunzar and Nathsar, I will give you the Idol of Trakanon.' ''
`

const ITEMS = ['Trakanon Idol', 'Key of Veeshan', 'Medallion of the Kunzar', 'Medallion of the Nathsar', "Trakanon's Tooth", 'Medallion of the Jarsath', 'Medallion of the Obulus', 'Piece of a Medallion', 'Bone Chips']
const itemTitle = (page: string): string | null => ITEMS.find((t) => t.toLowerCase() === page.toLowerCase()) ?? null
const SEB_VP_KEYS = [
  { key: 'Trakanon Idol', zone: 'Old Sebilis' },
  { key: 'Key of Veeshan', zone: "Veeshan's Peak" }
]

test('KEY PIECES: one quest page, two keys, each section its own key; links only, no rewards, no keys, no head table', () => {
  const pieces = keyQuestPieces(SEB_VP_QUEST, SEB_VP_KEYS, itemTitle)
  assert.deepEqual(pieces.get('Trakanon Idol'), ['Medallion of the Kunzar', 'Medallion of the Nathsar'])
  // The dialogue (a level-3 section under Veeshan's Peak) names the Kunzar medallion in plain words: not read.
  assert.deepEqual(pieces.get('Key of Veeshan'), ["Trakanon's Tooth", 'Medallion of the Jarsath', 'Medallion of the Obulus', 'Piece of a Medallion'])
  // The Description names both zones: nothing from it (Bone Chips) is a piece of either.
  assert.ok(![...pieces.values()].flat().includes('Bone Chips'))
})

test('KEY PIECES: a page with one key gives it every linked item outside Rewards; no key gives nothing', () => {
  const page = '== Rewards ==\n{{:Key to Charasis}}\n== Walkthrough ==\n* a [[Xalgozian Fang]], dropped by [[Xalgoz]] in [[Kaesora]]\n* a [[Jade Chokidai Prod]]'
  const items = (p: string): string | null => (['Xalgozian Fang', 'Jade Chokidai Prod', 'Key to Charasis'].includes(p) ? p : null)
  assert.deepEqual(keyQuestPieces(page, [{ key: 'Key to Charasis', zone: 'Howling Stones' }], items).get('Key to Charasis'), ['Xalgozian Fang', 'Jade Chokidai Prod'])
  assert.equal(keyQuestPieces(page, [], items).size, 0)
})

test('THE COMMITTED PIECES: every piece the table files under a key is a piece of that key, by any case; anything else is none', () => {
  // A property over the committed table, not its rows: which items the wiki's key quests link moves with the wiki
  // (Runic Golem Core joined the Key of Veeshan when the 2026-12-11 delta brought its item page). The parse of a
  // key quest page into pieces is pinned word for word on the trimmed pages above (KEY PIECES).
  const keys = (zoneKeysJson as ZoneKeysFile).keys
  for (const k of keys) {
    assert.equal(zoneKeyFor(k.stem)?.key, k.key, k.stem)
    for (const piece of k.pieces) {
      assert.ok(keyPiecesOf(piece).some((x) => x.key === k.key && x.zone === k.zone), `${piece} is a piece of ${k.key}`)
      assert.ok(keyPiecesOf(piece.toUpperCase()).some((x) => x.key === k.key), `${piece}, any case`)
    }
    // a key is never a piece of itself, and pieces come only from a key quest's page
    assert.ok(!keyPiecesOf(k.key).some((x) => x.key === k.key), `${k.key} is a piece of itself`)
    if (k.quests.length === 0) assert.deepEqual(k.pieces, [], `${k.key}: pieces with no key quest`)
  }
  assertCorpusFloor(keys.reduce((n, k) => n + k.pieces.length, 0), 9, 'key pieces in the committed table')
  // an item no key quest links is a piece of nothing
  assert.deepEqual(keyPiecesOf('Bone Chips'), [])
  assert.deepEqual(keyPiecesOf(null), [])
})
