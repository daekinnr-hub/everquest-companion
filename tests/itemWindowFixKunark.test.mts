// THE ITEM WINDOW FIX OF THE RULERS OF KUNARK PATCH (2026-12-08 notes, Item Display window: "Fixed ...
// upgraded stats showing one point low"; plans/2026-12-08-patch-check.md, Q3). The +N rule for a primary
// stat over ten (itemUpgrade.ts `scalePrimary`) was read off the old windows as a floor on a straight line;
// since the Kunark patch it is the floor on the merge curve, log2(totalProgression), read off the owner's
// post-launch windows (itemUpgrade.test.mts, "AFTER THE KUNARK PATCH"), so a whole tier reads as before and
// a partial tier can read higher (owner, 2026-12-07: "not incorrect data today"). A +N window is worked back
// with the same rule. DMG and Backstab are not re-measured: their other reading (rounding) is named beside
// the +0 offer, and the page compare forgives exactly the one-point gaps it explains. No date flag since
// 2026-12-08.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseStatsBlock, type ItemStatBlock } from '../src/shared/itemStats'
import { otherReading, scaleDamage, scalePrimary, scaleStatBlock, type ItemUpgradeState } from '../src/shared/itemUpgrade'
import { delevel, windowFixNote } from '../src/shared/itemDelevel'
import { readItemWindow, type ItemWindowRead } from '../src/shared/itemWindow'
import { itemWindowDiff, type WikiItemSide } from '../src/shared/itemWindowDiff'

const at = (full: number, fraction = 0): ItemUpgradeState => ({ full, fraction })
const statOf = (b: ItemStatBlock, key: string): string | undefined => [...b.stats, ...b.saves].find((s) => s.key.toUpperCase() === key)?.value

// The measured windows (itemUpgrade.test.mts, MEASURED.md "Items and upgrades"), base blocks as committed.
const GAUNTLETS = parseStatsBlock(['Slot: HANDS<br>', 'AC: 17<br>', 'HP: +130 MANA: +95 END: +95<br>', 'Size: SMALL WT: 3.5<br>'].join('\n'))
const ROBE = parseStatsBlock(['Slot: CHEST<br>', 'AC: 13<br>', 'STA: +14 INT: +13 DEX: +9 CHA: +12<br>', 'SV FIRE: +10 SV MAGIC: +10<br>', 'Size: SMALL WT: 2.0<br>'].join('\n'))
const THELVORN = parseStatsBlock(['Slot: PRIMARY<br>', 'Skill: 1H Slashing  Atk Delay: 26<br>', 'DMG: 20<br>', 'WIS: +15<br>', 'Size: MEDIUM WT: 3.0<br>'].join('\n'))

/** Every measured number at its window's state (the old windows; whole tiers, and Thelvorn at 2 3/4). */
function measured(): [string, string | number | undefined, string | number | undefined][] {
  const g = scaleStatBlock(GAUNTLETS, at(1, 0))
  const r = scaleStatBlock(ROBE, at(5, 0))
  const t = scaleStatBlock(THELVORN, at(2, 3))
  return [
    ['Bloodsoaked AC (18.7)', g.ac, undefined],
    ['Bloodsoaked HP (143)', statOf(g, 'HP'), undefined],
    ['Bloodsoaked MANA (104.5)', statOf(g, 'MANA'), undefined],
    ['Bloodsoaked END (104.5)', statOf(g, 'END'), undefined],
    ['Bloodsoaked WT', g.weight, undefined],
    ['Pyrosilk AC (19.5)', r.ac, undefined],
    ['Pyrosilk STA (21)', statOf(r, 'STA'), undefined],
    ['Pyrosilk INT (19.5)', statOf(r, 'INT'), undefined],
    ['Pyrosilk DEX (9: +1 a tier)', statOf(r, 'DEX'), undefined],
    ['Pyrosilk CHA (18)', statOf(r, 'CHA'), undefined],
    ['Pyrosilk SV MAGIC (10: +1 a tier)', statOf(r, 'SV MAGIC'), undefined],
    ['Pyrosilk WT', r.weight, undefined],
    ['Thelvorn WIS (19.125)', statOf(t, 'WIS'), undefined],
    ['Thelvorn DMG', t.dmg, undefined],
    ['Thelvorn WT', t.weight, undefined],
    ['Thelvorn delay', t.atkDelay, undefined]
  ]
}

test('the old windows read the same: a whole tier still floors, and Thelvorn WIS on the curve is 19.2', () => {
  // 18.7 stays 18, 104.5 stays 104, 19.5 stays 19 (Seahorse Scale Cloak's 45.5 reads 45 after the patch);
  // Thelvorn WIS 15 at 2 3/4 is 15 + 1.5 * log2(7) = 19.2, 19 as before.
  const want = [18, '+143', '+104', '+104', '3.2', 19, '+21', '+19', '+14', '+18', '+15', '1.1', '+19', 25, '2.3', 26]
  assert.deepEqual(measured().map(([, v]) => v), want)
})

test('DMG is a floor at every state on the merge curve (the same at a whole tier)', () => {
  for (let full = 0; full <= 10; full++) {
    for (let fraction = 0; fraction < (full === 0 || full === 10 ? 1 : 2 ** full); fraction++) {
      const s = at(full, fraction)
      const level = fraction === 0 ? full : Math.log2(2 ** full + fraction)
      for (let b = 1; b <= 120; b++) {
        assert.equal(scaleDamage(b, s), b + Math.floor((b * level) / 10), `${b} at ${full}/${fraction}`)
      }
    }
  }
})

test('the rule over ten is a floor at every state on the merge curve, never under the old straight line', () => {
  for (let full = 0; full <= 10; full++) {
    for (let fraction = 0; fraction < (full === 0 || full === 10 ? 1 : 2 ** full); fraction++) {
      const s = at(full, fraction)
      const line = full + fraction / 2 ** full
      const curve = Math.log2(2 ** full + fraction)
      for (let b = 11; b <= 300; b += 1) {
        const before = Math.floor(b + (b * line) / 10)
        // a whole tier does not move: log2(2^full) is the tier
        assert.equal(scalePrimary(b, s), Math.floor(b + (b * (fraction === 0 ? full : curve)) / 10), `${b} at ${full}/${fraction}`)
        assert.ok(scalePrimary(b, s) >= before, `${b} at ${full}/${fraction}: the fix only raises`)
      }
    }
  }
})

test('the round trip holds: every base over ten at every state scales up and works back to itself', () => {
  for (const s of [at(1), at(1, 1), at(2, 3), at(3, 5), at(5), at(7, 100), at(9, 300), at(10)]) {
    let last = -Infinity
    for (let b = 11; b <= 400; b++) {
      const up = scalePrimary(b, s)
      assert.ok(up > last, `strictly rising at ${b}, ${s.full}/${s.fraction}: one base per number`)
      last = up
    }
  }
  for (const [b, full, fraction] of [[12, 1, 0], [13, 5, 0], [17, 1, 0], [95, 1, 0], [15, 2, 3], [130, 4, 7], [250, 9, 0]]) {
    const up = scalePrimary(b, at(full, fraction))
    assert.equal(delevel(`STR: +${up}<br>`, full, fraction).block, `STR: +${b}<br>`, `${b} -> +${up} at ${full}/${fraction} -> back`)
  }
})

test("the owner's post-launch windows work back to their pages", () => {
  // Bloodsoaked Gauntlets +8 at 79/256 and Seahorse Scale Cloak +3 at 0/8 (itemUpgrade.test.mts).
  const g = delevel('AC: 31<br>\nHP: +239 MANA: +174 END: +174<br>\nSV VOID: +8<br>', 8, 79)
  assert.equal(g.block, 'AC: 17<br>\nHP: +130 MANA: +95 END: +95<br>')
  assert.deepEqual(g.oneLower, [], 'a primary stat has no other reading now')
  const c = delevel('AC: 11<br>\nDEX: +9<br>\nSV COLD: +45<br>\nSV VOID: +3<br>', 3, 0)
  assert.equal(c.block, 'AC: 8<br>\nDEX: +6<br>\nSV COLD: +35<br>')
  assert.equal(delevel('WIS: +19<br>\nDMG: 25<br>', 2, 3).block, 'WIS: +15<br>\nDMG: 20<br>')
  // A stated SV VOID is +1 a tier (Blood's Unity: 35 at +5, 40 at +10, from 30).
  assert.equal(delevel('STR: +23 STA: +23<br>\nSV VOID: +35<br>', 5, 13).block, 'STR: +15 STA: +15<br>\nSV VOID: +30<br>')
  assert.equal(delevel('STR: +30 STA: +30<br>\nSV VOID: +40<br>', 10, 0).block, 'STR: +15 STA: +15<br>\nSV VOID: +30<br>')
})

test('the other reading names the numbers it would take one lower, and only those', () => {
  // A primary stat is settled (the post-launch windows): no other reading, nothing named.
  assert.equal(otherReading('STR', 12, at(1)), undefined)
  assert.deepEqual(delevel('STR: +14<br>', 1, 0).oneLower, [])
  assert.deepEqual(delevel('STR: +19<br>', 2, 0).oneLower, [])
  // DMG is settled too (Dagas, the arrows, Blood's Unity): nothing named.
  assert.equal(otherReading('DMG', 20, at(2, 3)), undefined)
  assert.deepEqual(delevel('DMG: 26<br>', 2, 3).oneLower, [])
  // Backstab 39 at tier 1 + 1/2 is 41 on the line; on the curve 38 reads 41 too. A whole tier has no other reading.
  assert.equal(otherReading('BACKSTAB', 38, at(1, 1)), 41)
  assert.deepEqual(delevel('BACKSTAB: 41<br>', 1, 1).oneLower, ['BACKSTAB'])
  assert.equal(otherReading('BACKSTAB', 38, at(2)), undefined)
  assert.equal(otherReading('WT', 3, at(2)), undefined, 'weight and delay have no other reading')
  assert.equal(otherReading('STR', 9, at(2)), undefined, 'nor a stat of ten or less (+1 a tier)')
})

const GAUNTLETS_WINDOW = ['Test Gauntlets +1', 'Magic', 'Tier 1 0/2', 'Class: ALL', 'Race: ALL', 'Strength: 14 Stamina: 17']

test('a whole-tier +N window works back as before, and names no stat over ten', () => {
  const r = readItemWindow(GAUNTLETS_WINDOW)
  // STA 17 at +1: 16 (17.6 floors to 17); STR 14: 13. A whole tier floors before and after the patch.
  assert.ok(r.baseStatsblock?.includes('STR: +13  STA: +16<br>'), r.baseStatsblock)
  assert.equal(r.oneLower, undefined)
  assert.ok(!(r.checks ?? []).some((c) => c === windowFixNote(['STR'])))
  const plain = readItemWindow(['Test Gauntlets', 'Magic', 'Class: ALL', 'Race: ALL', 'Strength: 12'])
  assert.equal(plain.oneLower, undefined, 'a +0 window is not touched')
})

const read = (statsblock: string, extra: Partial<ItemWindowRead> = {}): ItemWindowRead => ({ statsblock, unread: [], ...extra })
const page = (statsBlock: string): WikiItemSide => ({ page: 'Test Item', statsBlock })

test('the compare forgives a one-point gap only on a number the other reading lowers', () => {
  const wiki = page('\nMagic<br>\nAC: 17<br>\nSTR: +12<br>\nSTA: +15<br>')
  const base = '\nMagic<br>\nAC: 18<br>\nSTR: +13<br>\nSTA: +16<br>'
  const window = '\nMagic<br>\nAC: 20<br>\nSTR: +14<br>\nSTA: +18<br>'
  // no list: every gap is a difference
  assert.deepEqual(itemWindowDiff(wiki, read(window, { tier: 1, baseStatsblock: base })).map((d) => d.field), ['STR', 'STA', 'AC'])
  // STR is on the list and one high, so it is not a difference; AC and STA are not on it
  assert.deepEqual(itemWindowDiff(wiki, read(window, { tier: 1, baseStatsblock: base, oneLower: ['STR'] })).map((d) => d.field), ['STA', 'AC'])
  // a bigger gap on a listed number still is
  const far = '\nMagic<br>\nAC: 17<br>\nSTR: +14<br>\nSTA: +15<br>'
  assert.deepEqual(
    itemWindowDiff(wiki, read(window, { tier: 1, baseStatsblock: far, oneLower: ['STR', 'AC'] })).map((d) => [d.field, d.game]),
    [['STR', '+14']]
  )
})
