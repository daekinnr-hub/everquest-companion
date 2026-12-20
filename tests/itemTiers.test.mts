// Every item window kept for an item, one per tier, worked together into the +0 stats (owner, 2026-12-14,
// "sure": "Wiki Gaps should keep every item window pasted/captured for an item and combine them to work
// out the base (+0) stats"). Tunic of Wrath: his +1 and +4 windows; by hand only AC 40, HP 60, STR 14,
// STA 10, DEX 12, WT 20.0 fit both (shared/itemTiers.ts).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { combineTiers, type TierWindow } from '../src/shared/itemTiers'
import { delevel } from '../src/shared/itemDelevel'

const CLICK = 'Effect: Invigorate (Clicky, Casting Time: 2.0)<br>'
const plus1: TierWindow = {
  tier: 1,
  statsblock: `\nSlot: CHEST<br>\nAC: 44<br>\nSTR: +15  STA: +11  DEX: +13  HP: +66<br>\nSV VOID: +1<br>\n${CLICK}\nSize: LARGE WT: 18.2<br>\nClass: BER<br>\nRace: ALL<br>`
}
const plus4: TierWindow = {
  tier: 4,
  statsblock: '\nSlot: CHEST<br>\nAC: 56<br>\nSTR: +19  STA: +14  DEX: +16  HP: +84<br>\nSV VOID: +4<br>\nSize: LARGE WT: 12.8<br>\nClass: BER<br>\nRace: ALL<br>'
}

test('Tunic of Wrath +1 and +4 together: every base stat exactly, the +1 window\'s click effect written', () => {
  const c = combineTiers([plus4, plus1])
  assert.deepEqual(c.used, [1, 4])
  assert.equal(c.exact, true)
  assert.equal(c.left, 0)
  assert.deepEqual(c.disagree, [])
  const b = c.block ?? ''
  for (const want of ['AC: 40', 'STR: +14', 'STA: +10', 'DEX: +12', 'HP: +60', 'WT: 20.0']) assert.ok(b.includes(want), `${want} in ${b}`)
  assert.ok(!/SV VOID/.test(b), 'the upgrade\'s own Void is no base stat')
  assert.ok(b.includes(CLICK.replace('<br>', '')), 'the click effect is the item\'s own')
})

test('each window alone leaves ranges; the +4 alone cannot be exact', () => {
  assert.equal(combineTiers([plus4]).exact, false)
  assert.ok((combineTiers([plus4]).block ?? '').includes('AC: ?'))
  assert.equal(delevel(plus1.statsblock, 1).block?.includes('?'), true, 'the +1 alone leaves some')
})

test('windows that disagree (a +1 from another item): said so, and the lowest tier alone is used', () => {
  const other: TierWindow = { ...plus1, statsblock: plus1.statsblock.replace('AC: 44', 'AC: 70') }
  const c = combineTiers([plus4, other])
  assert.ok(c.disagree.includes('AC'))
  assert.equal(c.block, combineTiers([other]).block)
})

test('a +0 window wins outright', () => {
  const zero: TierWindow = { tier: 0, statsblock: '\nAC: 41<br>\nSize: LARGE WT: 20.0<br>' }
  const c = combineTiers([plus4, zero, plus1])
  assert.equal(c.zero, true)
  assert.equal(c.block, zero.statsblock)
  assert.equal(c.exact, true)
})

test('click effect: a window without it filled gives it; with every window\'s slot filled it stays out; the +4 alone has none', () => {
  assert.ok(!(combineTiers([plus4]).block ?? '').includes('Invigorate'))
  assert.ok((combineTiers([plus1]).block ?? '').includes('Invigorate'))
  const filledToo: TierWindow = { ...plus1, statsblock: plus1.statsblock.replace(CLICK + '\n', '') }
  assert.ok(!(combineTiers([plus4, filledToo]).block ?? '').includes('Invigorate'))
})

test('WT 19.9 or 20.0 fit both windows: the whole weight is taken, and said so', () => {
  assert.deepEqual(combineTiers([plus1, plus4]).assumed, ['WT 20.0'])
})

// ---- kept per tier through a paste, the card's line, and the chips ----
import { droppedTier, keptAfter } from '../src/shared/itemShotKeep'
import { combinedLine, shotNotes } from '../src/shared/shotChecks'
import type { ItemShotReply } from '../src/shared/itemWindow'

const reply = (w: TierWindow, checks: string[] = []): ItemShotReply => ({
  read: { statsblock: w.statsblock, unread: [], tier: w.tier, ...(checks.length === 0 ? {} : { checks }), ...(w.base === undefined ? {} : { baseStatsblock: w.base }) },
  lines: [],
  icons: [],
  ms: 0
})
const EXALT = "Click effect Invigorate not written: the item's Click Exaltation slot holds Tunic of Wrath (Exaltation), and the window cannot tell its effect from the item's own. Check the item's page."
const HEAD = (t: number): string => `This window is +${String(t)}: its numbers are the upgraded item's, not the page's. "Use the +0 stats" takes back all but AC: 1, left as ? for you to fill.`

test('a paste keeps each tier\'s window; a paste of the same tier replaces it; the +0 numbers follow', () => {
  const a = keptAfter(undefined, reply(plus1), 'window')
  assert.deepEqual(a.tiers?.map((w) => w.tier), [1])
  const b = keptAfter(a, reply(plus4, [HEAD(4), EXALT]), 'window')
  assert.deepEqual(b.tiers?.map((w) => w.tier), [1, 4])
  assert.equal(b.tier, 4)
  assert.ok(b.baseStatsblock?.includes('AC: 40') && b.baseStatsblock.includes('WT: 20.0') && b.baseStatsblock.includes('Invigorate'))
  const again = keptAfter(b, reply({ ...plus1, statsblock: plus1.statsblock.replace('AC: 44', 'AC: 45') }), 'window')
  assert.deepEqual(again.tiers?.map((w) => w.tier), [1, 4])
  assert.ok(again.tiers?.[0].statsblock.includes('AC: 45'))
})

test('a reading kept before tiers (a +N box, no list) combines with the next paste', () => {
  const old = { tier: 1, statsblock: plus1.statsblock }
  const b = keptAfter(old, reply(plus4), 'window')
  assert.deepEqual(b.tiers?.map((w) => w.tier), [1, 4])
  assert.ok(b.baseStatsblock?.includes('STR: +14'))
})

test('the card: one combined line, the exaltation line says the effect was written, Details keep the ranges', () => {
  const b = keptAfter(keptAfter(undefined, reply(plus1), 'window'), reply(plus4, [HEAD(4), EXALT]), 'window')
  const v = shotNotes(b, b.checks ?? [])
  assert.equal(v.tier?.line, 'From +1 and +4: every base stat works back exactly (WT 20.0 taken: the only whole weight that fits). Use the +0 stats.')
  assert.equal(v.exalts.length, 1)
  assert.equal(v.exalts[0].ok, true)
  assert.equal(v.exalts[0].line, "Click effect Invigorate written: the +1 window has no Click Exaltation filled, so it is the item's own.")
  assert.ok(!v.details.some((d) => d.includes('not written')))
})

test('the +4 alone still says the effect was left out', () => {
  const b = keptAfter(undefined, reply(plus4, [HEAD(4), EXALT]), 'window')
  const v = shotNotes(b, b.checks ?? [])
  assert.equal(v.exalts[0].ok, false)
  assert.ok(v.exalts[0].line.includes('left out'))
})

test('windows that disagree are said in one line; a +0 window in another', () => {
  const other: TierWindow = { ...plus1, statsblock: plus1.statsblock.replace('AC: 44', 'AC: 70') }
  assert.match(combinedLine(combineTiers([other, plus4]), true, 2), /^The \+1 and \+4 windows disagree on AC: only the \+1 window is used\./)
  assert.equal(combinedLine(combineTiers([plus4, { tier: 0, statsblock: '\nAC: 40<br>' }]), true, 0), 'A +0 window is kept: its stats are the base stats. Use the +0 stats.')
})

test('a chip removed: the rest are worked together again; the last one clears the window', () => {
  const b = keptAfter(keptAfter(undefined, reply(plus1), 'window'), reply({ ...plus4, base: delevel(plus4.statsblock, 4).block }), 'window')
  const left = droppedTier(b, 1)
  assert.deepEqual(left?.tiers?.map((w) => w.tier), [4])
  assert.equal(left?.tier, 4)
  assert.ok(left?.baseStatsblock?.includes('AC: ?'))
  assert.equal(droppedTier({ tiers: [plus4], statsblock: plus4.statsblock, tier: 4 }, 4), null)
})
