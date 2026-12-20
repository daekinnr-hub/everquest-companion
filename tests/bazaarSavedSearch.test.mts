// A saved Bazaar search (shared/bazaarSavedSearch.ts): read back field by field with the tab's
// own starting values for anything junk, frozen from the tab's controls, and named from what
// narrows it. Plan: docs/community/plans/2026-11-27-overview-widgets.md, Phase 2.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_BAZAAR_SEARCH,
  bazaarSavedSearchOf,
  bazaarSearchFieldsOf,
  bazaarSearchLabel,
  defaultBazaarSavedSearch,
  normalizeBazaarSavedSearch
} from '../src/shared/bazaarSavedSearch'

test('nothing stored, or junk, reads as the tab as it opens, newest first, five rows', () => {
  for (const raw of [undefined, null, 7, 'x', [], {}]) {
    assert.deepEqual(normalizeBazaarSavedSearch(raw), defaultBazaarSavedSearch())
  }
  const d = defaultBazaarSavedSearch()
  assert.deepEqual(bazaarSearchFieldsOf(d), DEFAULT_BAZAAR_SEARCH)
  assert.deepEqual(d.sort, { key: 'lastDay', desc: true })
  assert.equal(d.rows, 5)
})

test('each field is read on its own: junk takes the default, numbers clamp, text is cut', () => {
  const s = normalizeBazaarSavedSearch({
    text: 'x'.repeat(200),
    dir: 'buy',
    show: 'everything',
    minPrice: -5,
    hideNoTrade: 'no',
    combineTiers: true,
    priceTier: 14.2,
    sinceDays: 30,
    tradeskill: 'Underwater Basket Weaving',
    quest: 'Ring of the Ancients',
    ignoreOutliers: false,
    src: 'elsewhere',
    cls: 'Shaman',
    kind: 'spell',
    sort: { key: 'volume', desc: 'yes' },
    rows: 0,
    title: 'T'.repeat(60)
  })
  assert.equal(s.text.length, 80)
  assert.equal(s.dir, 'buy')
  assert.equal(s.show, 'all')
  assert.equal(s.minPrice, 0)
  assert.equal(s.hideNoTrade, true)
  assert.equal(s.combineTiers, true)
  assert.equal(s.priceTier, 10)
  assert.equal(s.sinceDays, 30)
  assert.equal(s.tradeskill, '', 'only a tradeskill the tab knows')
  assert.equal(s.quest, 'Ring of the Ancients')
  assert.equal(s.ignoreOutliers, false)
  assert.deepEqual([s.src, s.cls, s.kind], ['both', '', 'spell'], 'a class is a code the app knows')
  assert.deepEqual(s.sort, { key: 'volume', desc: true })
  assert.equal(s.rows, 1)
  assert.equal(s.title.length, 40)
  assert.equal(normalizeBazaarSavedSearch({ tradeskill: 'Tailoring' }).tradeskill, 'Tailoring')
  assert.equal(normalizeBazaarSavedSearch({ sort: { key: 'nope' } }).sort.key, 'lastDay')
})

test('PIN: the tab\'s controls frozen, its order kept, the tab-only switches left behind', () => {
  const ctl = { ...DEFAULT_BAZAAR_SEARCH, text: 'Fine Steel Rapier', minPrice: 100, dir: 'sell' as const, popular: true, offers: true }
  const s = bazaarSavedSearchOf(ctl, { key: 'asking', desc: false })
  assert.equal(s.text, 'Fine Steel Rapier')
  assert.equal(s.minPrice, 100)
  assert.equal(s.dir, 'sell')
  assert.deepEqual(s.sort, { key: 'asking', desc: false })
  assert.equal(s.title, '')
  assert.ok(!('popular' in s) && !('offers' in s))
  // And back onto the tab: the same fields.
  const fields = bazaarSearchFieldsOf(s)
  assert.deepEqual(fields, { ...DEFAULT_BAZAAR_SEARCH, text: 'Fine Steel Rapier', minPrice: 100, dir: 'sell' })
})

test('the name: the player\'s own, else the words of what narrows the search', () => {
  const d = defaultBazaarSavedSearch()
  assert.equal(bazaarSearchLabel(d), 'Auction House')
  assert.equal(bazaarSearchLabel({ ...d, text: '  rapier ' }), 'Auction House: rapier')
  assert.equal(bazaarSearchLabel({ ...d, show: 'wish', dir: 'buy' }), 'Auction House: wish list, buying')
  assert.equal(bazaarSearchLabel({ ...d, tradeskill: 'Tailoring', minPrice: 10_000 }), 'Auction House: Tailoring, 10K and up')
  assert.equal(bazaarSearchLabel({ ...d, minPrice: 250 }), 'Auction House: 250P and up')
  assert.equal(bazaarSearchLabel({ ...d, quest: 'Ring', show: 'watched' }), 'Auction House: watchlist, quest Ring')
  assert.equal(bazaarSearchLabel({ ...d, src: 'chat', text: 'rapier' }), 'Trade chat: rapier')
  assert.equal(bazaarSearchLabel({ ...d, src: 'ah', cls: 'SHM', kind: 'spell', dir: 'sold' }), 'Auction House: Shaman, spell scrolls, sale')
  assert.equal(bazaarSearchLabel({ ...d, text: 'rapier', title: ' My rapier ' }), 'My rapier')
})
