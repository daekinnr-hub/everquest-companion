// THE "$" RULE (owner, 2026-12-14, on the Best in slot cards: "can we add a dollar sign to indicate the item is
// purchaseable from bazaar or other players and dropable?"): shared/itemTrade.ts. Tradeable (Attunable counts, until it
// is equipped) and a mob drops it. Pinned over the real item shapes: named records of the committed item data, the
// flag spellings the scrape carries (a token census, so a new spelling has to be placed by hand), and a floor on how
// many items carry the mark.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import itemsJson from '../src/main/data/items.json'
import { isAttunableFlag, isNoTradeFlag, playerMarket, playerMarketTitle, rowPlayerMarket, tradeability } from '../src/shared/itemTrade'
import { assertCorpusFloor } from './corpusFloor.mts'

interface ItemRecord {
  page?: string
  stats?: { flags?: string[] }
  dropsFrom?: { mob: string; zone?: string }[]
}

const items = Object.values((itemsJson as unknown as { items: Record<string, ItemRecord> }).items)
const byPage = new Map(items.map((x) => [x.page ?? '', x]))

/** The rule over an item record of items.json, as the zone page and the item hover would ask it. */
function recordMarket(page: string): ReturnType<typeof playerMarket> {
  const x = byPage.get(page)
  assert.ok(x !== undefined, `${page} is in the item data`)
  return playerMarket(x.stats?.flags ?? [], x.dropsFrom?.length ?? 0)
}

test('the owner\'s screenshot items carry no $: each says No Trade or No Drop (Crown of Rile, Unstoppable Girdle drop; Celestial Fists is the Monk epic)', () => {
  assert.equal(recordMarket('Crown of Rile'), null)
  assert.equal(recordMarket('Unstoppable Girdle'), null)
  assert.equal(recordMarket('Celestial Fists'), null)
  assert.equal(tradeability(['Lore Equipped', 'No Trade']), 'no-trade')
})

test('an Attunable drop gets the $, marked attunable (Amulet of Necropotence, Plane of Fear)', () => {
  assert.deepEqual(recordMarket('Amulet of Necropotence'), { attunable: true })
})

test('a Lore item with no No Trade flag that drops gets the $ (Flowing Black Silk Sash, Lower Guk)', () => {
  assert.deepEqual(recordMarket('Flowing Black Silk Sash'), { attunable: false })
})

test('a quest reward no mob drops gets none, tradeable or not (Astral Cloak of the Titans)', () => {
  assert.equal(tradeability(byPage.get('Astral Cloak of the Titans')?.stats?.flags ?? ['?']), 'tradeable')
  assert.equal(recordMarket('Astral Cloak of the Titans'), null)
})

test('No Trade beats Attunable on the same page (Faydark Champions Long Sword)', () => {
  assert.equal(tradeability(byPage.get('Faydark Champions Long Sword')?.stats?.flags ?? []), 'no-trade')
  assert.equal(playerMarket(['Attunable', 'No Trade'], 3), null)
})

test('a gear row is read off its flags and its merged drop mobs', () => {
  assert.deepEqual(rowPlayerMarket({ flags: ['Magic Item', 'Lore Item'], dropMobs: ['a frenzied ghoul'] }), { attunable: false })
  assert.equal(rowPlayerMarket({ flags: ['Magic Item', 'Lore Item'] }), null)
  assert.equal(rowPlayerMarket({ flags: ['Magic Item', 'NODROP'], dropMobs: ['Brother Hayle'] }), null)
  assert.equal(playerMarket([], 0), null)
})

test('every no-trade and attunable spelling the scrape carries is read', () => {
  for (const f of ['No Drop', 'No Trade', 'NODROP', 'NODROP NORENT', 'LNo Trade', 'Heirloom']) assert.ok(isNoTradeFlag(f), f)
  for (const f of ['Attunable', 'Attuneable', 'ATTUNEABLE', 'ATTUNABLEA']) assert.ok(isAttunableFlag(f), f)
  for (const f of ['Magic Item', 'Lore Item', 'Lore Equipped', 'No Rent', 'NORENT', 'Quest', 'Placeable', 'No Destroy', 'This item can be used in tradeskills.']) {
    assert.ok(!isNoTradeFlag(f) && !isAttunableFlag(f), f)
  }
})

/**
 * THE TOKEN CENSUS: every flag in the item data that names trade, drop, attune, heirloom or rent is one this file has
 * placed. A new spelling (a wiki edit, a new kind of flag) fails here until it is added to one of the lists above.
 */
test('every trade-like flag in the item data is a known spelling', () => {
  const known = new Set(['No Drop', 'No Trade', 'NODROP', 'NODROP NORENT', 'LNo Trade', 'Heirloom', 'Attunable', 'Attuneable', 'ATTUNEABLE', 'ATTUNABLEA', 'No Rent', 'NORENT', 'This item can be used in tradeskills', 'This item can be used in tradeskills.'])
  const seen = new Set(items.flatMap((x) => (x.stats?.flags ?? []).filter((f) => /trade|drop|attun|heirloom|rent/i.test(f))))
  assert.deepEqual([...seen].filter((f) => !known.has(f)), [])
})

test('the $ count over the item data holds its floor (3,708 of 12,006 items on 2026-12-14, by the page\'s own drops)', () => {
  const marked = items.filter((x) => playerMarket(x.stats?.flags ?? [], x.dropsFrom?.length ?? 0) !== null)
  assertCorpusFloor(marked.length, 3708, 'items with the $')
  assert.ok(marked.some((x) => playerMarket(x.stats?.flags ?? [], x.dropsFrom?.length ?? 0)?.attunable === true), 'some are attunable')
})

test('the hover says what the $ means, and the attune catch only when it applies', () => {
  assert.equal(playerMarketTitle({ attunable: false }), '$ Tradeable: drops from mobs and can be bought from other players or the Bazaar')
  assert.equal(playerMarketTitle({ attunable: true }), '$ Tradeable: drops from mobs and can be bought from other players or the Bazaar (attunable: trades until you equip it)')
})
