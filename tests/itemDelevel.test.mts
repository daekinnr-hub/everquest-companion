// A +N window taken back to +0 by the planner's own upgrade rule (src/shared/itemDelevel.ts; owner,
// 2026-10-21, D3: "can't we use that same function/logic to 'delevel' an item to +0? If not, just
// warn."), only where every number inverts to exactly one base; a +N block never reaches the page.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { delevel } from '../src/shared/itemDelevel.ts'
import { scaleStatBlock } from '../src/shared/itemUpgrade.ts'
import { readItemWindow } from '../src/shared/itemWindow.ts'
import { itemPage } from '../src/shared/wikiPage.ts'
import { keptAfter } from '../src/shared/itemShotKeep.ts'

test('AT THE CAP EVERY STAT TAKES BACK TO ONE BASE; THE UPGRADE\'S OWN SV VOID GOES; WEIGHT (A CEILING) DOES NOT', () => {
  const plus10 = '\nSlot: RANGE<br>\nDMG: 90<br>\nSTR: +15  AGI: +15  DEX: +15  HP: +100<br>\nSV VOID: +10<br>\nClass: RNG<br>'
  const back = delevel(plus10, 10)
  assert.equal(back.block, '\nSlot: RANGE<br>\nDMG: 45<br>\nSTR: +5  AGI: +5  DEX: +5  HP: +50<br>\nClass: RNG<br>')
  const heavy = delevel('\nSTR: +15<br>\nSize: MEDIUM WT: 0.4<br>', 10)
  // Weight's ceiling maps many bases to one: that number is left `?` and named, the rest taken back (owner, 2026-10-25).
  assert.equal(heavy.block, '\nSTR: +5<br>\nSize: MEDIUM WT: ?<br>')
  assert.equal(heavy.exact, false)
  assert.deepEqual(heavy.inexact, ['WT: 0.4'])
  assert.deepEqual(heavy.notes, ['WT 0.4 at +10: any of 3.1 to 4.0 at +0 gives it, so it is left as ? for you to fill.'])
})

test('THE INVERSE AGREES WITH THE FORWARD RULE: A BASE SCALED UP AND TAKEN BACK IS ITSELF', () => {
  for (const tier of [1, 3, 10]) {
    const fwd = scaleStatBlock({ stats: [{ key: 'STR', value: '+12' }, { key: 'HP', value: '+40' }], saves: [{ key: 'SV FIRE', value: '-8' }], flags: [], effects: [], exaltationSlots: [], extras: [], ac: 25 } as never, { full: tier, fraction: 0 })
    const block = `\nAC: ${String(fwd.ac)}<br>\n${fwd.stats.map((s) => `${s.key}: ${s.value}`).join('  ')}<br>\n${fwd.saves.filter((s) => s.key !== 'SV VOID').map((s) => `${s.key}: ${s.value}`).join('  ')}<br>`
    // The Tier bar's progress read: one state, every number back exactly; at +10 the -8 penalty reads 0 and the
    // window draws no line for it (the Tainted Shield's +5, 2026-12-17), so there is nothing to take back.
    const fire = tier === 10 ? '' : 'SV FIRE: -8<br>'
    assert.equal(delevel(block, tier, 0).block, `\nAC: 25<br>\nSTR: +12  HP: +40<br>\n${fire}`, `tier ${String(tier)}`)
    // Unread below the cap: a stat over ten that another fraction explains as well is left `?`, never guessed.
    const back = delevel(block, tier)
    if (back.exact) assert.equal(back.block, `\nAC: 25<br>\nSTR: +12  HP: +40<br>\n${fire}`, `tier ${String(tier)}`)
    else assert.ok(back.inexact.length > 0 && (back.block ?? '').includes('?'))
  }
})

test('A +N WINDOW: THE READ NOTES THE TIER AND OFFERS THE GUESS; THE PAGE KEEPS THE SKELETON UNTIL THE PLAYER TAKES IT', () => {
  const r = readItemWindow(['Windstriker +10', 'Lore Equipped, No Trade', 'Class: RNG', 'Race: ALL', 'Range', 'Base Dmg: 90 Delay: 60', 'Strength: 15 Agility: 15'])
  assert.equal(r.tier, 10)
  assert.equal(r.name, 'Windstriker')
  assert.ok(r.baseStatsblock?.includes('DMG: 45<br>'), r.baseStatsblock)
  assert.match(r.checks?.[0] ?? '', /\+10: its numbers are the upgraded item's/)
  const kept = keptAfter(undefined, { read: r, lines: [], icons: [], ms: 1 }, 'window')
  const facts = { name: 'Windstriker', drops: [], soldBy: [], crafted: false }
  assert.ok(!itemPage(facts, kept).includes('DMG: 90'), 'a +10 number never reaches the page')
  assert.ok(itemPage(facts, { ...kept, statsblock: kept.baseStatsblock, tier: undefined }).includes('DMG: 45'))
})

test('A +N RANGE TAKES BACK TEN A TIER: MITHRIL CHAMPION ARROWS +7 READ 220, BASE 150 (REVIEW, 2026-10-21)', () => {
  const r = readItemWindow(['Mithril Champion Arrows +7', 'Magic', 'Class: RNG', 'Race: ALL', 'Ammo', 'Skill: Archery', 'Range: 220', 'Size: TINY Weight: 0.0'])
  assert.equal(r.tier, 7)
  assert.ok(r.statsblock.includes('Range: 220<br>'))
  assert.ok(r.baseStatsblock?.includes('Range: 150<br>'), r.baseStatsblock)
  assert.equal(delevel('\nRange: 250<br>', 10).block, '\nRange: 150<br>')
})

test("A +N WEAPON TAKES BACKSTAB BACK AND DROPS THE UPGRADE'S ACCURACY (owner, 2026-10-24: Torturer's Signature +3)", async () => {
  const { delevel } = await import('../src/shared/itemDelevel')
  const plus3 = [
    'Lore Equipped, No Trade<br>',
    'Slot: PRIMARY SECONDARY<br>',
    'Skill: 1H Piercing  Atk Delay: 22<br>',
    'DMG: 13<br>',
    'Dmg Bon: 10<br>',
    'BACKSTAB: 17<br>',
    'STR: +13  STA: +8  DEX: +13  Accuracy: +7.5%<br>',
    'SV FIRE: +8  SV COLD: +8  SV VOID: +3<br>',
    'Class: WAR RNG BRD ROG<br>'
  ].join('\n')
  const back = delevel(plus3, 3)
  assert.ok(back.block?.includes('BACKSTAB: 15<br>'), JSON.stringify(back))
  assert.ok(back.block?.includes('STR: +10  STA: +5  DEX: +10<br>'), back.block)
  assert.ok(!(back.block ?? '').includes('Accuracy'), back.block)
})

test('AN SV VOID OF EXACTLY THE TIER IS THE UPGRADE\'S OWN, EVEN ON AN ITEM WITH NO ATTRIBUTES (owner, 2026-10-24: Bloodsoaked Gauntlets +1)', async () => {
  const { delevel } = await import('../src/shared/itemDelevel')
  const back = delevel(['Slot: HANDS<br>', 'AC: 18<br>', 'SV VOID: +1<br>', 'Size: SMALL WT: 3.2<br>'].join('\n'), 1)
  assert.ok(!(back.block ?? back.inexact.join(' ')).includes('SV VOID'), JSON.stringify(back))
})

test('an amplified +11 window is taken back through the amplification, its Void +2 dropped (Engineer\'s Ring, Wu\'s Fist of Mastery)', () => {
  // The owner's two items (itemUpgrade.ts, THE AMPLIFIED +11): page AC 20, HP 5, Mana/End 20, attributes 5; and DMG 16.
  const ring = '\nAC: 20  HP: +5  MANA: +20  END: +20<br>\nSTR: +5  STA: +5<br>'
  for (const window of [
    '\nAC: 42  HP: +16  MANA: +42  END: +42<br>\nSTR: +16  STA: +16<br>\nSV VOID: +11<br>',
    '\nAC: 46  HP: +17  MANA: +46  END: +46<br>\nSTR: +17  STA: +17<br>\nSV VOID: +13<br>',
    '\nAC: 46  HP: +17  MANA: +46  END: +46<br>\nSTR: +16 +1  STA: +16 +1<br>\nSV VOID: +13<br>'
  ]) {
    const r = delevel(window, 11, 0)
    assert.deepEqual([r.block, r.exact, r.inexact], [ring, true, []], window)
  }
  const fist = delevel('Skill: Hand to Hand Atk Delay: 22<br>\nDMG: 36<br>\nSV VOID: +2<br>\nAccuracy: +27.5%', 11)
  assert.deepEqual([fist.block, fist.exact], ['Skill: Hand to Hand Atk Delay: 22<br>\nDMG: 16<br>', true])
  assert.ok(fist.notes.some((n) => /Amplif/.test(n)), 'the player is told it was read as amplified')
  // Rod of Annihilation +11 amplified (the owner's, 2026-12-15; its penalties grow): INT "-420 -40" is -460, Mana -1150,
  // SV Magic 23 (a resist takes the 20% too), SV Void 2 the slot's alone.
  const rod = delevel('Skill: 1H Blunt Atk Delay: 40<br>\nDMG: 138<br>\nINT: -420 -40  MANA: -1150<br>\nSV MAGIC: +23<br>\nSV VOID: +2<br>\nAccuracy: +27.5%', 11, 0, true)
  assert.deepEqual([rod.block, rod.exact], ['Skill: 1H Blunt Atk Delay: 40<br>\nDMG: 60<br>\nINT: -200  MANA: -500<br>\nSV MAGIC: +10<br>', true])
  // Malkil's Blessed Guardian Arrows +11 amplified (2026-12-15): ammunition's amplification is the Void alone, so DMG 23
  // is 11 at +0 (the 20% would have said 10).
  const arrows = delevel('Slot: AMMO<br>\nDMG: 23<br>\nCold DMG: 4<br>\nSV VOID: +2<br>', 11, 0)
  assert.deepEqual([arrows.block, arrows.exact], ['Slot: AMMO<br>\nDMG: 11<br>\nCold DMG: 4<br>', true])
  // A stated SV VOID says neither: the stats the amplification moves are left for the player where the two readings part.
  const open = delevel('\nAC: 46  HP: +17<br>\nSV VOID: +20<br>', 11, 0)
  assert.equal(open.exact, false)
  assert.ok(open.inexact.includes('AC: 46'), open.inexact.join(', '))
})
