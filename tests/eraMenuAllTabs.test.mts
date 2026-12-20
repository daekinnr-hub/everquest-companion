// EVERY TAB'S ERA MENU CONTROLS ITS RESULTS THE SAME WAY (owner, 2026-12-14: "all era tabs need to
// correct control era results"). Best in slot's menu already bound held, looted and worn items
// (tests/bisEraMenu.test.mts); the Gear list, Recommended, Exaltations, Wish list, Planner, Tradeskills
// and the Pet Den sheet, wish and exaltation lists kept the exemption for what the log looted. An
// Old Sebilis item (Kunark) the log looted and the character holds is out with Kunark unticked, back ticked.

import { afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import itemsJson from '../src/main/data/items.json'
import type { ItemDbFile } from '../src/main/itemsDb'
import { buildGearIndex } from '../src/main/planner/gearIndex'
import { eraHides, eraUnconfirmed, leftOutHere } from '../src/renderer/src/features/planner/plannerData'
import { DEFAULT_GEAR_FILTERS, matchesGear, ownedHiddenByEra } from '../src/renderer/src/features/gear/gearFilter'
import { setExpansionPrefs } from '../src/shared/eraScope'
import { UNKNOWN_ERA, eraView } from '../src/shared/eraView'
import { setMet } from '../src/shared/metInLog'
import type { GearRow } from '../src/shared/planner/gear'
import { candidatePool, type PlanCorpora } from '../src/shared/planner/progressionPlan'
import { petSheet, type PetSheetInput } from '../src/shared/pets/petSheet'
import { petWishHidden, petWishRows } from '../src/shared/pets/petWish'
import type { PetCandidate } from '../src/shared/pets/petPlan'

afterEach(() => {
  setExpansionPrefs({ ticked: [], decided: [] })
  setMet('items', [])
})

const gear = buildGearIndex(itemsJson as unknown as ItemDbFile).rows
const STAFF = gear.find((g) => g.name === 'Imbued Fighters Staff')!
const NO_KUNARK = eraView(false, ['kunark', UNKNOWN_ERA])
const KUNARK_TICKED = eraView(false, [UNKNOWN_ERA])

const looted = (): void => setMet('items', ['Imbued Fighters Staff +2'])

test('the shared verdict: looted, still out with Kunark unticked, back ticked; Current era alone keeps its exemption', () => {
  assert.ok(STAFF, 'the staff left the gear index')
  looted()
  assert.equal(leftOutHere(STAFF, NO_KUNARK), true)
  assert.equal(leftOutHere(STAFF, KUNARK_TICKED), false)
  // The lists with an Era menu ask eraHides with the menu's view: the unticked release wins over the log.
  assert.equal(eraHides(STAFF, NO_KUNARK), true, 'Wish list, Exaltations, Planner, Tradeskills read this')
  assert.equal(eraHides(STAFF, KUNARK_TICKED), false)
  assert.equal(eraUnconfirmed(STAFF, NO_KUNARK), true)
  // The Current era check on its own (no menu release unticked): the log still says it exists.
  assert.equal(eraHides(STAFF, true), false, 'the separate Current era check keeps the log exemption')
})

test('Gear: a looted row of an unticked release is not listed; ticked it is', () => {
  looted()
  const filters = { ...DEFAULT_GEAR_FILTERS, eraOnly: false }
  const out = (view: typeof NO_KUNARK): boolean => matchesGear(STAFF, filters, { leftOut: (r) => leftOutHere(r, view) })
  assert.equal(out(NO_KUNARK), false)
  assert.equal(out(KUNARK_TICKED), true)
})

test('Gear says how many of your own items the Era menu hides (owner 2026-12-14: "just say N items hidden by filters")', () => {
  looted()
  const other = gear.find((g) => g !== STAFF && !leftOutHere(g, NO_KUNARK))!
  assert.ok(other, 'a row the menu lists, to stand beside the staff')
  const filters = { ...DEFAULT_GEAR_FILTERS, eraOnly: false }
  const mine = new Set([STAFF.key, other.key])
  const hidden = (view: typeof NO_KUNARK, over: Partial<typeof filters> = {}, owned: (r: GearRow) => boolean = (r) => mine.has(r.key)): number =>
    ownedHiddenByEra([STAFF, other], { ...filters, ...over }, { leftOut: (r) => leftOutHere(r, view), ownedOrLooted: owned })
  assert.equal(hidden(NO_KUNARK), 1, 'the looted staff, out with Kunark unticked, is counted; the classic row is listed')
  assert.equal(hidden(KUNARK_TICKED), 0, 'nothing is hidden with Kunark ticked')
  assert.equal(hidden(NO_KUNARK, { text: 'zzz no such item' }), 0, 'a row the search would not list either is not counted')
  assert.equal(hidden(NO_KUNARK, {}, () => false), 0, 'an item that is not yours is not counted')
  assert.equal(ownedHiddenByEra([STAFF, other], filters, { leftOut: (r) => leftOutHere(r, NO_KUNARK) }), 0, 'no ownership read yet: nothing counted')
})

test('Recommended: a looted item of an unticked release is no target', () => {
  const kunark = { key: 'zz kunark thing', name: 'ZZ Kunark Thing', searchKey: 'zz kunark thing', slots: ['HEAD'], classes: [], races: ['ALL'], flags: [], quest: false, playerCrafted: false, stats: { AC: 7 }, effects: [], eraTag: 'Kunark', wikiSources: [{ mob: 'a ghoul lord', zone: 'Lower Guk' }] } as unknown as GearRow
  const corpora = (view: typeof NO_KUNARK): PlanCorpora => ({ gear: [kunark], profiles: new Map(), mobLevel: () => 10, con: () => 'even', owned: new Set(), ownedBestBySlot: new Map(), leftOut: (r) => leftOutHere(r, view) })
  const pool = (view: typeof NO_KUNARK): string[] => candidatePool({ classes: [], role: 'tank', eraOnly: view, deity: null }, corpora(view)).map((c) => c.row.name)
  setMet('items', ['ZZ Kunark Thing'])
  assert.deepEqual(pool(NO_KUNARK), [])
  assert.deepEqual(pool(KUNARK_TICKED), ['ZZ Kunark Thing'], 'ticked, it is a target')
})

const rule = { pairs: [['WAR', 'BST']] as never[], mine: ['WAR', 'SHM'] as never[] }
const ctx = { baseHit: 40, dw: 0.55, cleave: 0.25 }
const mine = (r: GearRow): GearRow => ({ ...r, classes: ['WAR'] })

test('Pet Den sheet: a held, looted copy of an unticked release is no pick; ticked it is', () => {
  looted()
  const row = mine(STAFF)
  const hold: PetCandidate = { id: row.key, label: row.name, row, where: 'Bank 1, slot 1', onPet: false, worn: false, proc: null }
  const sheet = (view: typeof NO_KUNARK): number => {
    const input: PetSheetInput = { rows: [row], state: { full: 0, fraction: 0 }, worn: [], storage: [hold], rule, slots: 3, mode: 'damage', ctx, admit: () => true, listed: (r) => !leftOutHere(r, view), excluded: new Set() }
    return petSheet(input).cards.filter((c) => c.pick !== null && c.pick !== undefined).length
  }
  assert.equal(sheet(NO_KUNARK), 0)
  assert.ok(sheet(KUNARK_TICKED) > 0, 'ticked, the held staff is a pick (else the test proves nothing)')
})

test('Pet Den wish: a looted row of an unticked release is not wished', () => {
  looted()
  const row = mine(STAFF)
  const ask = (view: typeof NO_KUNARK): number => petWishRows({ index: [row], owned: [] as PetCandidate[], rule, ctx, mode: 'damage', hidden: (r) => leftOutHere(r, view) }).length
  assert.equal(ask(NO_KUNARK), 0)
  assert.ok(ask(KUNARK_TICKED) > 0, 'ticked, it is wished (else the test proves nothing)')
})

// NOTHING IS HIDDEN WITHOUT A WAY BACK (owner, 2026-12-15): the Pet wishlist says how many Current era keeps off it.
test('Pet Den wish: the "N hidden: not out yet" count is the rows the Current era switch alone keeps off', () => {
  looted()
  const row = mine(STAFF)
  const input = { index: [row], owned: [] as PetCandidate[], rule, ctx, mode: 'damage' as const }
  assert.equal(petWishHidden({ ...input, hidden: () => true }, () => false), 1, 'switched off, the row is back')
  assert.equal(petWishHidden({ ...input, hidden: () => false }, () => false), 0, 'nothing hidden, nothing counted')
})
