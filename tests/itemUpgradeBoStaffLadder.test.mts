// BO STAFF OF TRORSMANG, THE OWNER'S LADDER (2026-12-15): four Item Display windows of one item, +3 (2/8), +5, +11 with
// the Amplification empty and +11 with its own exaltation in it. Every number the app draws or scores is checked against
// them: Weight, Accuracy, Base Dmg, Ratio, Dmg Bon (the owner is level 55), STR/STA (the amplified +2 drawn apart, the
// game's heroic colour) and SV Void; and the window reader takes each window back to the page's +0 values.
// The page (items.json statsBlock, verbatim) fits the ladder: DMG 42, Delay 35, STR/STA +10, WT 5.0. The +5 window's
// Weight 2.7 and Accuracy 12.8% put it at 3/32 merge progress (0/32 reads 2.8 and 12.5%; 2/32 2.8 and 12.7%).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseStatsBlock, type ItemStatBlock } from '../src/shared/itemStats'
import { amplifiedParts, scaleStatBlock, type ItemUpgradeState } from '../src/shared/itemUpgrade'
import { scaleGearStats } from '../src/shared/planner/gearScale'
import { wikiDamageBonus } from '../src/shared/planner/meleeModel'
import { delevel } from '../src/shared/itemDelevel'

const BO_STAFF = parseStatsBlock(
  'LORE EQUIPPED NO TRADE PLACEABLE\n\nSlot: PRIMARY\n\nSkill: 2H Blunt Atk Delay: 35\n\nDMG: 42 \n\nSTR: +10 STA: +10\n\nWT: 5.0 Size: MEDIUM\n\nClass: MNK\n\nRace: ALL'
)
const OWNER_LEVEL = 55

interface Window {
  label: string
  state: ItemUpgradeState
  weight: string
  accuracy: string
  dmg: number
  dmgBon: number
  ratio: string
  /** STR and STA as the window draws them: the number, and the heroic part apart when amplified */
  attr: { value: string; apart?: string }
  void: string
}

/** The window's text as the screenshot reader gets it. */
const windowText = (w: Window): string => {
  const attr = w.attr.apart === undefined ? w.attr.value : `${w.attr.value} ${w.attr.apart}`
  return `Skill: 2H Blunt Atk Delay: 35<br>\nDMG: ${String(w.dmg)}<br>\nSTR: ${attr}  STA: ${attr}<br>\nSV VOID: ${w.void}<br>\nWT: ${w.weight}<br>\nAccuracy: ${w.accuracy}`
}

const WINDOWS: Window[] = [
  { label: '+3 (2/8)', state: { full: 3, fraction: 2 }, weight: '3.6', accuracy: '+8.3%', dmg: 55, dmgBon: 29, ratio: '1.571', attr: { value: '+13' }, void: '+3' },
  { label: '+5 (3/32)', state: { full: 5, fraction: 3 }, weight: '2.7', accuracy: '+12.8%', dmg: 63, dmgBon: 33, ratio: '1.800', attr: { value: '+15' }, void: '+5' },
  { label: '+11 empty', state: { full: 11, fraction: 0 }, weight: '0.1', accuracy: '+27.5%', dmg: 88, dmgBon: 46, ratio: '2.514', attr: { value: '+21' }, void: '+11' },
  {
    label: '+11 amplified',
    state: { full: 11, fraction: 0, amplified: true },
    weight: '0.1',
    accuracy: '+27.5%',
    dmg: 96,
    dmgBon: 50,
    ratio: '2.743',
    attr: { value: '+21', apart: '+2' },
    void: '+13'
  }
]

const find = (b: ItemStatBlock, key: string): { key: string; value: string; amplified?: number } | undefined => [...b.stats, ...b.saves].find((s) => s.key.toUpperCase() === key)

for (const w of WINDOWS) {
  test(`BO STAFF ${w.label}: the item window's numbers are the game's`, () => {
    const s = scaleStatBlock(BO_STAFF, w.state)
    const dmg = s.dmg ?? 0
    assert.deepEqual(
      [s.weight, find(s, 'ACCURACY')?.value, dmg, s.atkDelay, Math.floor(wikiDamageBonus(OWNER_LEVEL, dmg, 35, '2h')), (dmg / 35).toFixed(3), find(s, 'SV VOID')?.value],
      [w.weight, w.accuracy, w.dmg, 35, w.dmgBon, w.ratio, w.void]
    )
    for (const k of ['STR', 'STA']) assert.deepEqual(amplifiedParts(find(s, k)!), w.attr, k)
  })

  test(`BO STAFF ${w.label}: the Gear and Best in slot vector reads the same`, () => {
    const v = scaleGearStats({ DMG: 42, DELAY: 35, STR: 10, STA: 10, WEIGHT: 5 }, w.state, true)
    const attr = Number(w.attr.value) + Number(w.attr.apart ?? 0)
    assert.deepEqual(v, { DMG: w.dmg, DELAY: 35, STR: attr, STA: attr, SV_VOID: Number(w.void), WEIGHT: Number(w.weight) })
  })

  test(`BO STAFF ${w.label}: the window reader takes it back to the page's +0`, () => {
    // Weight is a ceiling, so two +0 weights give the window's; the reader leaves it for the player, by design.
    const r = delevel(windowText(w), w.state.full)
    assert.equal(r.block, 'Skill: 2H Blunt Atk Delay: 35<br>\nDMG: 42<br>\nSTR: +10  STA: +10<br>\nWT: ?<br>')
    assert.deepEqual(r.inexact, [`WT: ${w.weight}`])
    if (w.state.full < 10) assert.ok(r.notes.includes(`Merge progress worked out from the numbers: ${String(w.state.fraction)}/${String(2 ** w.state.full)}.`), r.notes.join(' | '))
    if (w.state.amplified === true) assert.ok(r.notes.some((n) => /^Amplified \+11/.test(n)), 'read as amplified from the apart +2')
  })
}
