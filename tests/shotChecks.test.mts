// The Gaps card's notes for a kept item window, folded (owner, 2026-12-13, on Tunic of Wrath +4's seven
// orange chips: "this is overwhelming and not helpful. what is it trying to tell me with all that orange
// text?"): one +N line, one short line per filled exaltation slot, the ranges and long forms under
// Details, other checks as they were (shared/shotChecks.ts, ShotNotes.tsx).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { foldChecks, shotNotes, tierLine } from '../src/shared/shotChecks'
import { readItemWindow } from '../src/shared/itemWindow'
import { heldLine, heldPasted, type GapHeld } from '../src/shared/gapHeld'

/** The checks his kept Tunic of Wrath +4 reading held (the screenshot of 2026-12-13, no Tier bar read). */
const HIS_CHECKS = [
  `This window is +4: its numbers are the upgraded item's, not the page's. "Use the +0 stats" takes back all but AC: 56, STR: +19, DEX: +16, HP: +84, WT: 12.8, left as ? for you to fill.`,
  'AC 56 at +4: any of 38, 40 at +0 gives it, so it is left as ? for you to fill.',
  'STR +19 at +4: any of +13, +14 at +0 gives it, so it is left as ? for you to fill.',
  'DEX +16 at +4: any of +11, +12 at +0 gives it, so it is left as ? for you to fill.',
  'HP +84 at +4: any of +57, +60 at +0 gives it, so it is left as ? for you to fill.',
  'WT 12.8 at +4: any of 19.9 to 22.9 at +0 gives it, so it is left as ? for you to fill.',
  "Click effect Invigorate not written: the item's Click Exaltation slot holds Tunic of Wrath (Exaltation), and the window cannot tell its effect from the item's own. Check the item's page."
]
const BASE = '\nAC: ?<br>\nSTR: ?  STA: +10  DEX: ?  HP: ?<br>\nSize: LARGE WT: ?<br>\nClass: BER<br>\nRace: ALL<br>'

test('his seven orange chips become one +N line, one exaltation line, and the ranges under Details', () => {
  const v = shotNotes({ tier: 4, statsblock: 'AC: 56<br>', baseStatsblock: BASE }, HIS_CHECKS)
  assert.deepEqual(v.tier, { line: "Pasted window is +4 (upgraded): 5 base stats can't be worked out exactly. Use the +0 stats, then fill in the 5 ?s.", warn: true, pending: true })
  assert.deepEqual(v.exalts, [{ line: "Click effect Invigorate left out: the Click Exaltation slot is filled. Check the item's page.", ok: false }])
  assert.deepEqual(v.details, ['AC 56: 38 or 40 at +0', 'STR +19: +13 or +14 at +0', 'DEX +16: +11 or +12 at +0', 'HP +84: +57 or +60 at +0', 'WT 12.8: 19.9 to 22.9 at +0', HIS_CHECKS[6]])
  assert.deepEqual(v.rest, [], 'no chip is left: the head repeated the per-stat notes')
})

test('once "Use the +0 stats" is taken, the line counts the ? the box still holds, and goes quiet when none is left', () => {
  assert.deepEqual(shotNotes({ statsblock: BASE }, HIS_CHECKS).tier, { line: 'Pasted window was +4: fill in the 5 ?s in the box.', warn: true, pending: false })
  const filled = BASE.replace('AC: ?', 'AC: 40').replace('STR: ?', 'STR: +14').replace('DEX: ?', 'DEX: +12').replace('HP: ?', 'HP: +60')
  assert.deepEqual(shotNotes({ statsblock: filled }, HIS_CHECKS).tier, { line: 'Pasted window was +4: fill in the ? in the box.', warn: true, pending: false })
  assert.deepEqual(shotNotes({ statsblock: filled.replace('WT: ?', 'WT: 20.0') }, HIS_CHECKS).tier, { line: 'Pasted window was +4: the box holds the +0 stats.', warn: false, pending: false })
})

test('the fold reads the words the reader writes today: a +4 window with its Tier bar read', () => {
  // The window of his second screenshot (2026-12-13): Tier 4 0/16, the Click Exaltation slot filled.
  const r = readItemWindow(['Tunic of Wrath +4 (Augmented)', 'Lore Equipped, Attunable', 'Class: BER', 'Race: ALL', 'Chest', 'AC: 56', 'Strength: 19', 'Stamina: 14', 'Dexterity: 16', 'HP: 84', 'SV Void: 4', 'Size: LARGE', 'Weight: 12.8', 'Tier 4 0/16', 'Click Exaltation: Tunic of Wrath (Exaltation)', 'Worn Exaltation: empty', 'Proc Exaltation: empty', 'Click Effect: Invigorate (Must Equip)'])
  assert.equal(r.tier, 4)
  const v = shotNotes({ tier: r.tier, statsblock: r.statsblock, baseStatsblock: r.baseStatsblock }, r.checks ?? [])
  assert.equal(v.tier?.line, "Pasted window is +4 (upgraded): 1 base stat can't be worked out exactly. Use the +0 stats, then fill in the ?.")
  assert.deepEqual(v.details.slice(0, 2), ['WT 12.8: 19.9 or 20.0 at +0', 'Merge progress 0/16 from the Tier bar.'])
  assert.equal(v.exalts.length, 1)
  assert.deepEqual(v.rest, [])
})

test('an exact +N window says so; one the rules cannot take back asks the player to set the box', () => {
  assert.equal(tierLine(10, true, 0), 'Pasted window is +10 (upgraded): every base stat works back exactly. Use the +0 stats.')
  assert.equal(tierLine(3, true, null), "Pasted window is +3 (upgraded): its base stats can't be worked out. Set the box to the +0 stats.")
})

test('other checks stay chips, in their order; without a +N head nothing is folded but the exaltation lines', () => {
  const misread = 'MANA read "a5", not a number: fix it against the window before saving.'
  const f = foldChecks([HIS_CHECKS[0], misread, HIS_CHECKS[1]])
  assert.deepEqual(f.rest, [misread])
  assert.equal(f.tier?.left, 1)
  const plain = foldChecks([misread, HIS_CHECKS[6], 'WT 0.4 at +10: any of 3.1 to 4.0 at +0 gives it, so it is left as ? for you to fill.'])
  assert.equal(plain.tier, undefined)
  assert.deepEqual(plain.rest, [misread, 'WT 0.4 at +10: any of 3.1 to 4.0 at +0 gives it, so it is left as ? for you to fill.'])
  assert.equal(plain.exalts.length, 1)
  assert.deepEqual(shotNotes(undefined, HIS_CHECKS).tier, undefined, 'no kept reading: no +N line or buttons')
})

test('the held line no longer repeats the +N note once the window is pasted', () => {
  const h: GapHeld = { total: 1, parts: [{ place: 'collection', label: 'in collection', count: 1 }], tiers: [4] } as unknown as GapHeld
  assert.match(heldLine(h), /: not the \+0 the page needs\.$/)
  assert.equal(heldPasted(h), 'You hold 1 (in collection) at +4.')
})

test('the card draws the notes through ShotNotes: no per-check chip wall, no second +N line', () => {
  const src = (f: string): string => readFileSync(new URL(`../src/renderer/src/features/gaps/${f}`, import.meta.url), 'utf8')
  const panel = src('ShotPanel.tsx')
  assert.match(panel, /<ShotNotes name=\{row\.name\} kept=\{kept\} checks=\{checks\} \/>/)
  assert.doesNotMatch(panel, /<CheckChips|Copy wiki page leaves the stats out/)
  assert.match(src('GapsTable.tsx'), /n === UPGRADED_STATS_NEED/)
})
