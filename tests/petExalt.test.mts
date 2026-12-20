// The Pets tab's Exaltations section (src/shared/pets/petExalt.ts, petExaltAdvice.ts): each pet
// item's sockets from the inventory dump, the exaltations you own and where, and the proc advice. Rows are
// the owner's real items as items.json states them, and the dump rows are the owner's own
// (Drywrought, 2026-12-04): Fangol +10 holding Earthen Blade (Exaltation) in Proc and Razing Sword
// of Skarlon (Exaltation) in Worn, Sode of Empowerment +6 holding Refugee Shroud in Click.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { CarryRow } from '../src/shared/carryAll'
import type { GearRow } from '../src/shared/planner/gear'
import { CLASS_ABBRS } from '../src/shared/classCombo'
import { ownedPetExaltations, petExaltItems, socketEffect, socketOpensAt, socketText, socketVerdict, type PetExaltItem, type PetSocketKind } from '../src/shared/pets/petExalt'
import { exaltationKeepsItemUsable, procAdvice } from '../src/shared/pets/petExaltAdvice'
import { ownedItemText, procSpellNames, procWish, procWishCandidates, type ProcWishInput } from '../src/shared/pets/petExaltWish'
import { procWorthOf } from '../src/shared/pets/petProcWorth'
import { PROC_SPELLS, SCALE_46 } from './petProcSpells.mts'
import type { PetWishSource } from '../src/shared/pets/petWish'
import type { PetCandidate, PetPick } from '../src/shared/pets/petPlan'
import { petFamily } from '../src/shared/pets/petFacts'

interface Eff {
  name: string
  kind: string
  reqLevel?: number
}
/** A row as items.json states it; `effects` and `skill` in one bag to keep four parameters. */
function row(name: string, slots: string[], classes: readonly string[], more: { effects?: Eff[]; skill?: string } = {}): GearRow {
  return { key: name.toLowerCase(), name, searchKey: name.toLowerCase(), slots, classes: [...classes], races: ['ALL'], flags: [], quest: false, playerCrafted: false, stats: {}, effects: more.effects ?? [], skill: more.skill } as unknown as GearRow
}

// items.json, 2026-12-03 scrape.
const FANGOL = row('Fangol', ['PRIMARY'], ['WAR'], { effects: [{ name: "Fangol's Breath", kind: 'combat', reqLevel: 50 }], skill: '2H Slashing' })
const EARTHEN = row('Earthen Blade', ['PRIMARY'], ['WAR', 'BER'], { effects: [{ name: 'Haste', kind: 'combat', reqLevel: 25 }], skill: '2H Slashing' })
const RAZING = row('Razing Sword of Skarlon', ['PRIMARY'], ['WAR', 'PAL', 'SHD', 'BER'], { effects: [{ name: 'Serpent Sight', kind: 'worn' }], skill: '2H Slashing' })
const SODE = row('Sode of Empowerment', ['SHOULDERS'], ['MNK'])
const REFUGEE = row('Refugee Shroud', ['SHOULDERS'], CLASS_ABBRS, { effects: [{ name: 'Shrink', kind: 'click' }] })
const EARTHSHAKER = row('Earthshaker', ['PRIMARY'], ['WAR', 'PAL', 'RNG', 'SHD', 'BER'], { effects: [{ name: 'Earthquake', kind: 'combat', reqLevel: 45 }], skill: '2H Blunt' })
const BLOOD_FIRE = row('Blood Fire', ['PRIMARY', 'SECONDARY'], ['WAR'], { effects: [{ name: 'Boil Blood', kind: 'combat', reqLevel: 46 }], skill: '1H Slashing' })
const SOUL_LEECH = row('Soul Leech, Dark Sword of Blood', ['PRIMARY'], ['WAR', 'SHD', 'BER'], { effects: [{ name: 'Soul Leech', kind: 'combat', reqLevel: 45 }], skill: '2H Slashing' })
const ASHENWOOD = row('Ashenwood Short Spear', ['PRIMARY'], ['WAR', 'RNG', 'SHD', 'BRD', 'ROG', 'BST'], { effects: [{ name: 'Haste', kind: 'combat', reqLevel: 25 }], skill: '1H Piercing' })
const ORB = row('Orb of Tishan', ['PRIMARY', 'SECONDARY'], ['BRD', 'NEC', 'WIZ', 'MAG', 'ENC'], { effects: [{ name: 'Tashania', kind: 'combat', reqLevel: 40 }], skill: '1H Blunt' })
const AHLSPIESS = row('Shrieking Ahlspiess', ['RANGE', 'PRIMARY', 'SECONDARY'], ['ROG'], { effects: [{ name: 'Yaulp II', kind: 'combat', reqLevel: 45 }], skill: '1H Piercing' })
const YKESHA = row('Short Sword of the Ykesha', ['PRIMARY', 'SECONDARY'], ['WAR', 'PAL', 'RNG', 'SHD', 'BRD', 'ROG'], { effects: [{ name: 'Ykesha', kind: 'combat', reqLevel: 37 }], skill: '1H Slashing' })
const GLADIUS = row('Gladius', ['PRIMARY', 'SECONDARY'], ['WAR', 'PAL', 'RNG', 'SHD', 'BRD', 'ROG'], { effects: [{ name: 'Laceration', kind: 'combat', reqLevel: 15 }], skill: '1H Slashing' })
const PUGIUS = row('Pugius', ['PRIMARY', 'SECONDARY'], ['WAR', 'RNG', 'SHD', 'BRD', 'ROG', 'NEC', 'WIZ', 'MAG', 'ENC', 'BST'], { effects: [{ name: 'Rising Dexterity', kind: 'combat', reqLevel: 15 }], skill: '1H Piercing' })
const LARGE_BAG = row('Large Bag', [], ['WAR'])
const ALL_ROWS = [FANGOL, EARTHEN, RAZING, SODE, REFUGEE, EARTHSHAKER, BLOOD_FIRE, SOUL_LEECH, ASHENWOOD, ORB, AHLSPIESS, YKESHA, GLADIUS, PUGIUS, LARGE_BAG]
const BY_KEY = new Map(ALL_ROWS.map((r) => [r.key, r]))

let line = 0
const at = (location: string, name: string, lane = 'bank'): CarryRow => ({ name, searchKey: name.toLowerCase(), location, count: 1, lane, line: ++line })

// The owner's dump rows (Drywrought_oggok-Inventory.txt), plus the owner's Fangol +10 set-up as a
// storage copy, and the Sode +6 with its click exaltation.
const C = {
  earthshaker: at('General 11-Slot22', 'Earthshaker +6', 'bags'),
  fangolInEarthshaker: at('General 11-Slot22-Slot10', 'Fangol (Exaltation)', 'bags'),
  razing: at('Bank15-Slot8', 'Razing Sword of Skarlon +3'),
  razingExaltation: at('Bank15-Slot8-Slot9', 'Razing Sword of Skarlon (Exaltation)'),
  fangol10: at('General 12-Slot1', 'Fangol +10', 'bags'),
  earthenInFangol: at('General 12-Slot1-Slot10', 'Earthen Blade (Exaltation)', 'bags'),
  razingInFangol: at('General 12-Slot1-Slot9', 'Razing Sword of Skarlon (Exaltation)', 'bags'),
  sode: at('Bank2-Slot4', 'Sode of Empowerment +6'),
  refugeeInSode: at('Bank2-Slot4-Slot8', 'Refugee Shroud (Exaltation)'),
  bag: at('Bank1', 'Large Bag'),
  looseInBag: at('Bank1-Slot8', 'Ashenwood Short Spear (Exaltation)'),
  bloodFire: at('KeyRing / Augmentation', 'Blood Fire (Exaltation)', 'keyring'),
  soulLeech: at('KeyRing / Augmentation', 'Soul Leech, Dark Sword of Blood (Exaltation)', 'keyring'),
  fangolExaltation: at('KeyRing / Augmentation', 'Fangol (Exaltation)', 'keyring'),
  orb: at('Bank15-Slot48-Slot10', 'Orb of Tishan (Exaltation)'),
  ahlspiess: at('KeyRing / Augmentation', 'Shrieking Ahlspiess (Exaltation)', 'keyring'),
  ykesha: at('KeyRing / Augmentation', 'Short Sword of the Ykesha (Exaltation)', 'keyring'),
  gladius: at('Bank5-Slot32', 'Gladius +5'),
  pugius: at('Bank5-Slot33', 'Pugius +5'),
  primary: at('Primary', 'Earthshaker +8', 'worn'),
  earthquakeOnYou: at('Primary-Slot10', 'Earthshaker (Exaltation)', 'worn')
}
const CARRY = Object.values(C)
const EXALTATIONS = ownedPetExaltations(CARRY, BY_KEY)
const exaltation = (c: CarryRow) => EXALTATIONS.find((g) => g.id === `gem:${String(c.line)}`)

const SHM = petFamily('shm')!
const RULE = { pairs: [SHM.pair], mine: ['WAR', 'MNK', 'SHM'] as never[] }
const AC46 = { petLevel: 46, rule: RULE, dualWield: false }
const WORTH = procWorthOf((n) => PROC_SPELLS[n], SCALE_46)

const fromCarry = (c: CarryRow, r: GearRow): PetCandidate => ({ id: `inv:${String(c.line)}`, label: c.name, row: r, where: c.location, onPet: false, worn: false, proc: null })
const onPet = (label: string, r: GearRow, slotWord: string, i = 0): PetCandidate => ({ id: `pet:${String(i)}`, label, row: r, where: `On pet: ${slotWord}`, onPet: true, worn: false, proc: null })
const pick = (cand: PetCandidate, slot: string): PetPick => ({ cand, slot } as PetPick)
const sock = (it: PetExaltItem, k: PetSocketKind) => it.sockets.find((s) => s.kind === k)!

test('sockets open with the +N: Focus +1, Click +2, Worn +3, Proc +4', () => {
  assert.deepEqual((['Focus', 'Click', 'Worn', 'Proc'] as const).map(socketOpensAt), [1, 2, 3, 4])
})

test('the exaltations you own: socketed (with the host and its socket), loose in a bag slot 7 to 10, Exaltations storage, in your own worn gear', () => {
  const inEarthshaker = exaltation(C.fangolInEarthshaker)!
  assert.deepEqual(inEarthshaker.host, { location: 'General 11-Slot22', line: C.earthshaker.line, item: 'Earthshaker +6', kind: 'Proc', worn: false })
  assert.equal(inEarthshaker.where, 'Bag 11, slot 22, proc socket of Earthshaker +6')
  const loose = exaltation(C.looseInBag)!
  assert.equal(loose.host, null, 'a bag is no host: Bank1-Slot8 is bag contents, not a Click socket')
  assert.equal(loose.where, 'Bank 1, slot 8')
  assert.equal(exaltation(C.bloodFire)!.where, 'Exaltations storage')
  assert.equal(exaltation(C.earthquakeOnYou)!.host?.worn, true)
  assert.equal(EXALTATIONS.length, 13)
})

test("the owner's Fangol +10 ON THE PET: the check names no exaltations, so every socket is unknown; its own proc needs 50, pet 46", () => {
  const [it] = petExaltItems([pick(onPet('Fangol +10', FANGOL, 'Primary'), 'PRIMARY')], CARRY, EXALTATIONS)
  assert.equal(it.known, false)
  assert.equal(it.tier, 10)
  assert.deepEqual(it.sockets.map((s) => s.content.state), ['unknown', 'unknown', 'unknown', 'unknown'])
  assert.equal(socketText(sock(it, 'Proc')), "unknown (its own Fangol's Breath, unless swapped)")
  assert.deepEqual(socketEffect(sock(it, 'Proc')), { effect: FANGOL.effects[0], sure: false })
  assert.equal(socketVerdict('Proc', socketEffect(sock(it, 'Proc')).effect, 46)?.text, 'needs 50, pet 46: does not fire')
})

test("the owner's swap as a storage copy: Earthen Blade in Proc fires at 46, Razing Sword of Skarlon in Worn", () => {
  const [it] = petExaltItems([pick(fromCarry(C.fangol10, FANGOL), 'PRIMARY')], CARRY, EXALTATIONS)
  assert.equal(it.known, true)
  assert.equal(socketText(sock(it, 'Proc')), 'Earthen Blade: Haste')
  assert.equal(socketVerdict('Proc', socketEffect(sock(it, 'Proc')).effect, 46)?.text, 'fires (needs 25, pet 46)')
  assert.equal(socketText(sock(it, 'Worn')), 'Razing Sword of Skarlon: Serpent Sight')
  assert.equal(sock(it, 'Focus').content.state, 'empty', 'no exaltation row under an unlocked socket: the dump listed it Empty')
})

test('Razing Sword of Skarlon +3 holds its own exaltation in Worn; its Proc socket opens at +4', () => {
  const [it] = petExaltItems([pick(fromCarry(C.razing, RAZING), 'PRIMARY')], CARRY, EXALTATIONS)
  assert.equal(socketText(sock(it, 'Worn')), 'Razing Sword of Skarlon: Serpent Sight')
  assert.deepEqual(sock(it, 'Proc').content, { state: 'closed', opensAt: 4 })
  assert.equal(socketText(sock(it, 'Proc')), 'opens at +4')
})

test('Sode of Empowerment +6: Click holds Refugee Shroud and the other 3 sockets are empty; a click is no use on a pet', () => {
  const [it] = petExaltItems([pick(fromCarry(C.sode, SODE), 'SHOULDERS')], CARRY, EXALTATIONS)
  assert.equal(socketText(sock(it, 'Click')), 'Refugee Shroud: Shrink')
  assert.deepEqual(it.sockets.filter((s) => s.content.state === 'empty').map((s) => s.kind), ['Focus', 'Worn', 'Proc'])
  assert.deepEqual(socketVerdict('Click', socketEffect(sock(it, 'Click')).effect, 46), { tone: 'muted', text: 'no use on a pet (unless proven)', tip: 'A pet does not click items' })
  assert.equal(socketVerdict('Focus', { name: 'Improved Damage I', kind: 'focus' }, 46)?.text, 'likely helps you, not the pet (unverified)')
  assert.equal(socketVerdict('Worn', { name: 'Serpent Sight', kind: 'worn' }, 46)?.tone, 'good')
})

test("proc advice for the pet's Fangol +10, best for the pet first: Boil Blood (469), the two Haste exaltations (32% for 3 ticks, the loose one first), Earthquake (246), then Soul Leech; Fangol's own (50) and the exaltations whose classes would leave a WAR item unusable are never offered", () => {
  const items = petExaltItems([pick(onPet('Fangol +10', FANGOL, 'Primary'), 'PRIMARY')], CARRY, EXALTATIONS)
  const [a] = procAdvice(items, EXALTATIONS, AC46, WORTH)
  assert.equal(a.best?.exaltation.name, 'Blood Fire')
  assert.deepEqual(a.offers.map((o) => o.exaltation.name), ['Blood Fire', 'Ashenwood Short Spear', 'Earthen Blade', 'Earthshaker', 'Soul Leech, Dark Sword of Blood'])
  assert.ok(!a.offers.some((o) => ['Fangol', 'Orb of Tishan', 'Shrieking Ahlspiess'].includes(o.exaltation.name)))
  assert.equal(a.offers[1].exaltation.host, null, 'the Haste exaltation loose in the bank bag is a free move')
  assert.equal(a.offers[2].exaltation.host?.item, 'Fangol +10', 'the same Haste in another item comes after it')
})

test('the worth decides, the level only breaks a tie: Haste (25) ranks above a level 30 exaltation that only hits summoned mobs', () => {
  const WAND = row('Wand of Dismissal', ['PRIMARY'], ['WAR'], { effects: [{ name: 'Dismiss Summoned', kind: 'combat', reqLevel: 30 }], skill: '1H Blunt' })
  const wandExaltation = at('KeyRing / Augmentation', 'Wand of Dismissal (Exaltation)', 'keyring')
  const keyed = new Map([...BY_KEY, [WAND.key, WAND]])
  const carry = [C.bag, C.looseInBag, wandExaltation]
  const exaltations = ownedPetExaltations(carry, keyed)
  const items = petExaltItems([pick(fromCarry(C.gladius, GLADIUS), 'PRIMARY')], [...carry, C.gladius], exaltations)
  const [a] = procAdvice(items, exaltations, AC46, WORTH)
  assert.deepEqual(a.offers.map((o) => o.effect.name), ['Haste', 'Dismiss Summoned'])
})

test('a proc that fires stays: Earthen Blade (Haste) is not swapped out; the exaltations that fit are still listed, best first', () => {
  const items = petExaltItems([pick(fromCarry(C.fangol10, FANGOL), 'PRIMARY')], CARRY, EXALTATIONS)
  const [a] = procAdvice(items, EXALTATIONS, AC46, WORTH)
  assert.equal(a.best, null)
  assert.equal(a.others[0].exaltation.name, 'Blood Fire')
  assert.ok(!a.others.some((o) => o.exaltation.name === 'Earthen Blade'), 'the exaltation already in the socket is not offered again')
})

test('one exaltation is the best move once: two empty weapon sockets, one Blood Fire; the off hand takes Ykesha (Soul Leech is a Primary exaltation)', () => {
  const items = petExaltItems([pick(fromCarry(C.gladius, GLADIUS), 'PRIMARY'), pick(fromCarry(C.pugius, PUGIUS), 'SECONDARY')], CARRY, EXALTATIONS)
  assert.equal(sock(items[1], 'Proc').content.state, 'empty')
  const [main, off] = procAdvice(items, EXALTATIONS, AC46, WORTH)
  assert.equal(main.best?.exaltation.name, 'Blood Fire')
  assert.equal(off.best?.exaltation.name, 'Short Sword of the Ykesha')
  assert.equal(off.note, 'offhand', 'the pet does not dual wield yet')
})

test('a proc only swings in a weapon hand, and below +4 it is built in', () => {
  const items = petExaltItems([pick(fromCarry(C.sode, SODE), 'SHOULDERS'), pick(fromCarry(C.razing, RAZING), 'PRIMARY')], CARRY, EXALTATIONS)
  const advice = procAdvice(items, EXALTATIONS, AC46, WORTH)
  assert.equal(advice.length, 1, 'no proc advice for the shoulders')
  assert.equal(advice[0].note, 'closed')
})

test('socketing narrows the item to the shared classes, and the pets must still use it', () => {
  const [sode] = petExaltItems([pick(fromCarry(C.sode, SODE), 'SHOULDERS')], CARRY, EXALTATIONS)
  assert.equal(exaltationKeepsItemUsable(sode, REFUGEE, 'Click', RULE), true, 'MNK in your loadout: the Sode stays used')
  const [fangol] = petExaltItems([pick(onPet('Fangol +10', FANGOL, 'Primary'), 'PRIMARY')], CARRY, EXALTATIONS)
  assert.equal(exaltationKeepsItemUsable(fangol, ORB, 'Proc', RULE), false, 'Orb of Tishan shares no class with Fangol')
  assert.equal(exaltationKeepsItemUsable(fangol, EARTHEN, 'Proc', RULE), true)
})

test('no socket hover sends the player to a tests list (owner, 2026-12-05: no dev notes on the screen)', () => {
  for (const k of ['Worn', 'Focus', 'Click'] as const) {
    const v = socketVerdict(k, { name: 'X', kind: 'worn' } as never, 46)
    assert.ok(v !== null && !/test/i.test(v.tip), `${k}: ${v?.tip ?? ''}`)
  }
})

// The wishlist hook: real donors with where items.json says they drop.
const drops = (r: GearRow, mob: string, zone: string): PetWishSource => ({ ...r, dropMobs: [mob], dropZones: [zone] })
const BLACK_BLADE = drops(row('Black Blade of Tormenting', ['PRIMARY', 'SECONDARY'], ['WAR', 'RNG', 'SHD', 'BRD', 'ROG'], { effects: [{ name: 'Torment', kind: 'combat', reqLevel: 46 }], skill: '1H Slashing' }), 'Kallis Stormcaller', 'Kael Drakkel')
const BRELLS = drops(row("Brell's Keg Popper", ['PRIMARY'], CLASS_ABBRS, { effects: [{ name: 'Yaulp II', kind: 'combat', reqLevel: 46 }], skill: '1H Blunt' }), 'skeletal baron', 'Old Sebilis')
const ANKLESMASHER = drops(row('Anklesmasher', ['PRIMARY', 'SECONDARY'], ['WAR', 'PAL', 'RNG', 'SHD', 'MNK', 'BRD', 'ROG'], { effects: [{ name: 'Snare', kind: 'combat', reqLevel: 49 }], skill: '1H Blunt' }), 'Loremaster Piza`tak', 'Chardok')

const wishOf = (input: ProcWishInput) => procWish(procWishCandidates(input), input, WORTH)

test("Proc Exaltations to go get for the pet's Fangol +10 at 46: unowned procs at least as good as the best you own (Blood Fire, Boil Blood 469), not above the pet, era-gated", () => {
  const items = petExaltItems([pick(onPet('Fangol +10', FANGOL, 'Primary'), 'PRIMARY')], CARRY, EXALTATIONS)
  const BIG = drops(row('Bonebreaker', ['PRIMARY'], ['WAR'], { effects: [{ name: 'Boil Blood', kind: 'combat', reqLevel: 40 }], skill: '1H Blunt' }), 'a ghoul', 'Lower Guk')
  const index = [BLOOD_FIRE, BLACK_BLADE, BRELLS, ANKLESMASHER, EARTHSHAKER, ORB, BIG] as PetWishSource[]
  const input = { index, exaltations: EXALTATIONS, storage: [], items, ac: AC46, hidden: () => false }
  const cands = procWishCandidates(input)
  assert.deepEqual(cands.map((c) => c.row.name).sort(), ['Black Blade of Tormenting', 'Bonebreaker', "Brell's Keg Popper"], 'Blood Fire and Earthshaker are owned, Anklesmasher needs 49, Orb shares no class')
  assert.ok(procSpellNames(cands, EXALTATIONS).includes('Haste'), 'the owned exaltations` procs are looked up too, for the floor')
  const all = wishOf(input)
  assert.equal(all.bestOwned?.exaltation, 'Blood Fire')
  assert.equal(all.bestOwned?.worth.text, '469 damage over 42 s')
  assert.deepEqual(all.rows.map((r) => r.row.name), ['Bonebreaker'], 'Torment (50) and Yaulp II do less than Boil Blood; the same Boil Blood at 40 is listed')
  assert.equal(all.rows[0].worth.kind, 'damage')
})

test('to go get with nothing owned that fits: every proc the pet fires, best for the pet first, era-gated, the owned item noted', () => {
  const items = petExaltItems([pick(onPet('Fangol +10', FANGOL, 'Primary'), 'PRIMARY')], CARRY, [])
  const index = [BLACK_BLADE, BRELLS, ANKLESMASHER, EARTHSHAKER] as PetWishSource[]
  const bladeCopy: PetCandidate = { id: 'inv:999', label: 'Black Blade of Tormenting +2', row: BLACK_BLADE, where: 'Bank 3, slot 2', onPet: false, worn: false, proc: null }
  const all = wishOf({ index, exaltations: [], storage: [bladeCopy], items, ac: AC46, hidden: () => false })
  assert.equal(all.bestOwned, null)
  assert.deepEqual(all.rows.map((r) => r.row.name), ['Earthshaker', "Brell's Keg Popper", 'Black Blade of Tormenting'], 'Earthquake 246, Yaulp II 180, Torment 50')
  assert.deepEqual(all.rows[2].fits, [1])
  assert.equal(ownedItemText(all.rows[2].ownedItem!), 'You own the item (Bank 3, slot 2) at +2: its proc comes out as an exaltation from +4')
  const gated = wishOf({ index, exaltations: [], storage: [], items, ac: AC46, hidden: (r) => r.name === "Brell's Keg Popper" })
  assert.deepEqual(gated.rows.map((r) => r.row.name), ['Earthshaker', 'Black Blade of Tormenting'])
})
