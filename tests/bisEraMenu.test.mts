// BEST IN SLOT'S ERA MENU BINDS EVERY ROW (owner, 2026-12-14). His sheet with the Era chip reading
// "Classic, Nektropos, known only" (Kunark unticked) still picked Kunark items: "why is this showing
// kunark items when i don't have it selected?" Two exemptions let them through: the tab's Era menu
// (`leftOutHere`) kept an item the log looted (Straps of Savagery, Chausses of War, Drolvarg Warbow, Dragon Hero Bracer),
// and `bisAdmits` let a held or worn copy skip every gate (Crown of Rile, Pulsating Gem, Shroud of
// Veeshan, Bracer of the Witless, Ring of Unholy Conquest, Jagged Blade of War). The menu now gates
// first, like an excluded item: `BisOptions.listed`, read off `leftOutHere` (the log not asked, on every tab since 2026-12-14).
// Current era (is it in the game today) keeps its held exemption.

import { afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import itemsJson from '../src/main/data/items.json'
import type { ItemDbFile } from '../src/main/itemsDb'
import { buildGearIndex } from '../src/main/planner/gearIndex'
import { leftOutHere } from '../src/renderer/src/features/planner/plannerData'
import { setExpansionPrefs } from '../src/shared/eraScope'
import { UNKNOWN_ERA, eraView } from '../src/shared/eraView'
import { setMet } from '../src/shared/metInLog'
import type { GearRow } from '../src/shared/planner/gear'
import { bisAdmits, buildBisSheet, type BisOptions } from '../src/shared/planner/bisSheet'
import { BOARD_STATS, uniformBoard } from '../src/shared/planner/tierChips'
import { conversionsFor, deriveChips, type TierModel } from '../src/shared/planner/tierWeights'

afterEach(() => {
  setExpansionPrefs({ ticked: [], decided: [] })
  setMet('items', [])
})

const gear = buildGearIndex(itemsJson as unknown as ItemDbFile).rows
const byName = (name: string): GearRow => {
  const r = gear.find((g) => g.name === name)
  assert.ok(r, `${name} left the gear index`)
  return r
}
/** The owner's chip: Kunark and Unknown era unticked. */
const HIS_VIEW = eraView(false, ['kunark', UNKNOWN_ERA])
const listedIn = (view = HIS_VIEW) => (r: GearRow): boolean => !leftOutHere(r, view)
const heldOne = (r: GearRow): ReadonlyMap<string, number> => new Map([[r.key, 1]])

test('an Old Sebilis drop is out with Kunark unticked: held, looted or not; ticked, it is back', () => {
  const staff = byName('Imbued Fighters Staff')
  assert.equal(bisAdmits(staff, { classes: [], listed: listedIn() }), false)
  assert.equal(bisAdmits(staff, { classes: [], listed: listedIn(), held: heldOne(staff) }), false, 'a held copy came back')
  assert.equal(bisAdmits(staff, { classes: [], listed: listedIn(), owned: heldOne(staff) }), false, 'Owned only brought it back')
  setMet('items', ['Imbued Fighters Staff +2'])
  assert.equal(bisAdmits(staff, { classes: [], listed: listedIn() }), false, 'a looted copy came back')
  assert.equal(leftOutHere(staff, HIS_VIEW), true, 'a looted copy came back')
  assert.equal(bisAdmits(staff, { classes: [], listed: listedIn(eraView(false, [UNKNOWN_ERA])) }), true, 'Kunark ticked')
})

test('the owner`s screenshot: every Kunark pick is out, held or looted; the Classic and Nektropos ones stay', () => {
  const kunark = ['Crown of Rile', 'Dragon Hero Bracer', 'Pulsating Gem', 'Shroud of Veeshan', 'Straps of Savagery', 'Bracer of the Witless', 'Ring of Unholy Conquest', 'Chausses of War', 'Drolvarg Warbow', 'Jagged Blade of War']
  setMet('items', kunark)
  for (const name of kunark) {
    const r = byName(name)
    assert.equal(leftOutHere(r, HIS_VIEW), true, name)
    assert.equal(bisAdmits(r, { classes: [], listed: listedIn(), held: heldOne(r) }), false, name)
  }
  for (const name of ["Ton Po's Eye Patch", 'Diamondine Earring', 'Earring of Bashing', 'Indicolite Breastplate', "Engineer's Ring", 'Unstoppable Girdle', "Wu's Fist of Mastery", "Blood's Unity"]) {
    assert.equal(bisAdmits(byName(name), { classes: [], listed: listedIn() }), true, name)
  }
})

function ring(name: string, str: number): GearRow {
  return { key: name.toLowerCase(), name, searchKey: name.toLowerCase(), slots: ['FINGER'], classes: [], races: ['ALL'], flags: ['Lore Equipped'], quest: false, playerCrafted: false, stats: { STR: str }, effects: [] }
}
const MODEL: TierModel = (() => {
  const conv = conversionsFor([], 60)
  return { conv, melee: { level: 60, classes: [], ambidexterity: false }, units: Object.fromEntries(BOARD_STATS.map((c) => [c, 1])) as TierModel['units'], typicalBudget: new Map(), valuesOf: (it) => deriveChips(it, conv, 60) }
})()

test('on the sheet: a worn ring of a release left out is no pick, in either mode; Current era still lets a held copy through', () => {
  const later = ring('Later Ring', 50)
  const home = ring('Home Ring', 5)
  const base: BisOptions = { rows: [later, home], setup: { board: { ...uniformBoard('Off'), STR: 'S' }, step: 4, split: false, caps: {} }, model: MODEL, classes: [], held: heldOne(later) }
  // Both rings are Lore: each is placed once, wherever the sheet puts it.
  const picks = (o: Partial<BisOptions>): string[] => buildBisSheet({ ...base, ...o }).cells.flatMap((c) => c.pick?.row.name ?? []).sort()
  assert.deepEqual(picks({}), ['Home Ring', 'Later Ring'])
  const listed = (r: GearRow): boolean => r.key !== later.key
  assert.deepEqual(picks({ listed }), ['Home Ring'])
  assert.deepEqual(picks({ listed, owned: new Map([[later.key, 1], [home.key, 1]]) }), ['Home Ring'], 'Owned only')
  // Current era is "is it in the game today": holding a copy still answers it (owner, 2026-11-25).
  assert.deepEqual(picks({ admit: listed }), ['Home Ring', 'Later Ring'])
})
