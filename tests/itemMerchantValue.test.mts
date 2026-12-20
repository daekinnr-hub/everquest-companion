// An item page's `|merchant_value` in copper (src/main/itemMerchantValue.ts): the shapes the cached pages write it in
// (census 2026-12-17 in the file's header), each from a real page's text.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { merchantValueCopper } from '../src/main/itemMerchantValue'
import { parseItemWikitext } from '../src/main/itemLookupParse'

test('the coin letters, doubled letters and words, a decimal and a comma', () => {
  assert.equal(merchantValueCopper('3p 1g 4s 3c'), 3143)
  assert.equal(merchantValueCopper('1g 4s 3c'), 143)
  assert.equal(merchantValueCopper('4s 8c'), 48)
  assert.equal(merchantValueCopper('5c'), 5)
  assert.equal(merchantValueCopper('11.4p'), 11_400)
  assert.equal(merchantValueCopper('2pp'), 2000)
  assert.equal(merchantValueCopper('2gp'), 200)
  assert.equal(merchantValueCopper('1gp 2sp to vendor.'), 120)
  assert.equal(merchantValueCopper('3pp 8gp 5cp<br>'), 3805)
  assert.equal(merchantValueCopper('4 gold'), 400)
  assert.equal(merchantValueCopper('1 silver'), 10)
  assert.equal(merchantValueCopper('1,350pp'), 1_350_000)
})

test('only the first run of coin: what follows it is a note, a second price or a buyback', () => {
  assert.equal(merchantValueCopper('326p Max'), 326_000)
  assert.equal(merchantValueCopper('~32pp'), 32_000)
  assert.equal(merchantValueCopper('About 450pp.'), 450_000)
  assert.equal(merchantValueCopper('83pp+ to vendor.'), 83_000)
  assert.equal(merchantValueCopper('1p 0g 3s 7c with 111 Charisma'), 1037)
  assert.equal(merchantValueCopper('14p 7g 8s 3c  buyback = 15p 8s 2c'), 14_783)
  assert.equal(merchantValueCopper('4.75pp with 75 CHA vs indifferent merchant 4pp 9g 4s best price.'), 4750)
  assert.equal(merchantValueCopper('24p 7g (109 CHA, Ally Faction)'), 24_700)
})

test('a list under a CHA heading, one coin a bullet', () => {
  const list =
    '<p><b>Max Resale Value (Indifferent & 104 CHA)</b></p>\n<ul>\n<li> 7 <span style="color:#e5e4e2"><b>Platinums</b></span></li>\n<li> 4 <span style="color:gold"><b>Golds</b></span></li>\n<li> 1 <span style="color:silver"><b>Silvers</b></span></li>\n<li> 0 <span style="color:#CD7F32"><b>Coppers</b></span></li>\n</ul>'
  assert.equal(merchantValueCopper(list), 7410)
})

test('nothing is 0; no coin at all is no value', () => {
  for (const t of ['absolutely nothing', 'Absolutely Nothing', 'None', '0', '0pp - "Nubs tells you, \'I\'ll give you absolutely nothing for the Goblin Scribblings.\'"', '0, Unsellable - "I\'ll give you absolutely nothing."', 'Priceless (merchants will not buy)', 'Cannot be sold to merchants.']) {
    assert.equal(merchantValueCopper(t), 0, t)
  }
  for (const t of ['', '?p ?g ?s ?c', '<b>with CHA : 80 and faction at Indifferently</b>']) assert.equal(merchantValueCopper(t), undefined, t)
})

test('the item parser takes it as `merchantValue`, last, and leaves it out when the page states none', () => {
  const page = (mv: string): string => `{{Itempage\n|itemname = Rusty Axe\n|statsblock = WT: 9.0 Size: LARGE\n|merchant_value = ${mv}\n|notes = \n}}`
  const k = parseItemWikitext('Rusty Axe', page('1p 2g'))
  assert.equal(k.merchantValue, 1200)
  assert.equal(Object.keys(k).at(-1), 'merchantValue')
  assert.equal('merchantValue' in parseItemWikitext('Rusty Axe', page('')), true)
  assert.equal(parseItemWikitext('Rusty Axe', page('')).merchantValue, undefined)
})
