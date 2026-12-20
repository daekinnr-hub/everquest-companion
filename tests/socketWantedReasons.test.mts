// THE WANTED FOCUS FOLLOW-UPS (owner, 2026-12-17). His screenshot read "Wanted, not placed: Bloodmoon
// (Improved Vampirism III) - this character cannot use it, or it helps no class you play" and he
// asked "why is it not more obvious that i can't use this on this screen?". Pinned here:
//   - the ONE reason a wanted family did not seat (class, benefit, deity, no donor, no seat), and
//     its sentence, which never says "or";
//   - the picker's greyed families: none of their donors usable, marked "not for WAR/MNK/SHM", last;
//   - the Wish list pick for a family owned by no copy;
//   - the Pets tab's wanted priority over the pet's open Focus sockets.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { ClassAbbr } from '../src/shared/classCombo'
import type { GearRow } from '../src/shared/planner/gear'
import type { OwnedExaltation } from '../src/shared/characterSheet'
import type { OwnedPetExaltation, PetExaltItem, PetSocket } from '../src/shared/pets/petExalt'
import type { PetCandidate } from '../src/shared/pets/petPlan'
import type { Loadout } from '../src/renderer/src/features/character/exaltationAudit'
import { planBoardFor } from '../src/renderer/src/features/character/socketOptimize'
import { focusFamilies, markFamilies, planSteps } from '../src/renderer/src/features/character/socketPlanSteps'
import { familyBlocks, focusDonorsByFamily, wantedWarning, wishPick, type WantedWhy } from '../src/renderer/src/features/character/socketWanted'
import type { SocketHostCell } from '../src/renderer/src/features/character/socketRecommend'
import { petFocusHosts, petOwned, petWantedSteps } from '../src/renderer/src/features/pets/petWanted'

/** The owner's own trio. */
const WMS: Loadout = { classes: ['WAR', 'MNK', 'SHM'], deity: null }

interface FocusSpec {
  name: string
  family: string
  tier: number
  classes?: ClassAbbr[]
  deities?: string[]
  benefit?: { classes: ClassAbbr[]; needs: string }
  slots?: GearRow['slots']
}

/** A donor row carrying one focus. */
function donor({ name, family, tier, classes = [], deities, benefit, slots = ['WAIST'] }: FocusSpec): GearRow {
  return {
    key: name.toLowerCase(),
    name,
    searchKey: name.toLowerCase(),
    slots,
    classes,
    races: ['ALL'],
    flags: [],
    quest: false,
    playerCrafted: false,
    stats: {},
    ...(deities === undefined ? {} : { deities }),
    effects: [
      {
        name: `${family} ${'I'.repeat(tier)}`,
        kind: 'focus',
        socket: 'focus',
        family,
        familyTier: tier,
        spellDoes: `Does ${family}, spells to L${String(tier * 20)}`,
        ...(benefit === undefined ? {} : { benefit })
      }
    ]
  }
}

// The real Improved Vampirism donors (items.json, 2026-12-17): Bloodmoon SHD, the other two SHD/NEC.
const BLOODMOON = donor({ name: 'Bloodmoon', family: 'Improved Vampirism', tier: 3, classes: ['SHD'], slots: ['PRIMARY'] })
const TOME = donor({ name: 'Dark Ironbound Tome', family: 'Improved Vampirism', tier: 3, classes: ['SHD', 'NEC'], slots: ['SECONDARY'] })
const WINE = donor({ name: 'Wine Thief', family: 'Improved Vampirism', tier: 2, classes: ['SHD', 'NEC'], slots: ['PRIMARY'] })
const RESONANCE = donor({ name: 'Lute', family: 'String Resonance', tier: 1, benefit: { classes: ['BRD'], needs: 'BRD' } })
const BA_LOW = donor({ name: 'Runed Belt', family: 'Burning Affliction', tier: 1 })
const BA_HIGH = donor({ name: 'Shissar Belt', family: 'Burning Affliction', tier: 3 })
const BA_HIGH_B = donor({ name: 'Alpha Belt', family: 'Burning Affliction', tier: 3 })
const BA_SHD = donor({ name: 'Zealot Belt', family: 'Burning Affliction', tier: 4, classes: ['SHD'] })
const HOLY = donor({ name: 'Templar Sash', family: 'Holy Focus', tier: 1, deities: ['MITHANIEL MARR'] })
const ROWS = [BLOODMOON, TOME, WINE, RESONANCE, BA_LOW, BA_HIGH, BA_HIGH_B, BA_SHD, HOLY]

const exaltation = (row: GearRow, where = 'your bags'): OwnedExaltation => ({ name: row.name, key: row.key, where, socketed: false })
const WAIST: SocketHostCell = { cellId: 'waist', cellLabel: 'Waist', item: 'Belt', type: 'Focus', slot: 'WAIST', itemKey: '', currentKey: null, currentName: null }

function whyOf(owned: OwnedExaltation[], family: string, loadout: Loadout = WMS, sockets: SocketHostCell[] = [WAIST]): WantedWhy | undefined {
  const plan = planBoardFor({ owned, rows: ROWS, loadout, sockets, wanted: [family] })
  return plan.wanted[0].why
}

// ---- the one reason -----------------------------------------------------------------------------

test("the owner's case: owning Bloodmoon as a WAR/MNK/SHM names its class rule, alone", () => {
  const why = whyOf([exaltation(BLOODMOON)], 'improved vampirism')
  assert.deepEqual(why, { kind: 'class', exaltationName: 'Bloodmoon', only: ['SHD'] })
  const said = wantedWarning(why!, 'Improved Vampirism', WMS)
  assert.equal(said, "Can't use: Bloodmoon is for SHD only, and you play WAR/MNK/SHM")
})

test('a focus that helps no class you play names what it helps', () => {
  const why = whyOf([exaltation(RESONANCE)], 'string resonance')
  assert.equal(why?.kind, 'benefit')
  assert.equal(wantedWarning(why!, 'String Resonance', WMS), "Can't use: String Resonance only helps BRD, and you play WAR/MNK/SHM")
})

test("a deity rule names the exaltation's deity and yours", () => {
  const why = whyOf([exaltation(HOLY)], 'holy focus', { classes: ['WAR'], deity: 'CAZIC THULE' })
  assert.equal(why?.kind, 'deity')
  assert.equal(wantedWarning(why!, 'Holy Focus', { classes: ['WAR'], deity: 'CAZIC THULE' }), "Can't use: Templar Sash is for followers of Mithaniel Marr only, and you follow Cazic Thule")
})

test('owning none of a family no donor of which you can use says so instead of "you own none"', () => {
  const why = whyOf([], 'improved vampirism')
  assert.equal(why?.kind, 'noDonor')
  assert.equal(wantedWarning(why!, 'Improved Vampirism', WMS), "Can't use: no item with Improved Vampirism is for WAR/MNK/SHM")
  // A family some donor would let you use has no reason: it is a plain "you own none".
  assert.equal(whyOf([], 'burning affliction'), undefined)
})

test('an exaltation with no socket on the board says no socket fits, for you or for the pet', () => {
  const why = whyOf([exaltation(BA_HIGH)], 'burning affliction', WMS, [{ ...WAIST, slot: 'HEAD' }])
  assert.deepEqual(why, { kind: 'noSeat', exaltationName: 'Shissar Belt' })
  assert.equal(wantedWarning(why!, 'Burning Affliction', WMS), 'No socket fits: nothing you wear has a socket that takes Shissar Belt')
  assert.equal(wantedWarning(why!, 'Burning Affliction', WMS, 'pet'), 'No socket fits: nothing your pet wears has a socket that takes Shissar Belt')
})

test('no reason sentence ever offers two reasons', () => {
  const whys: WantedWhy[] = [
    { kind: 'class', exaltationName: 'X', only: ['SHD'] },
    { kind: 'benefit', exaltationName: 'X', needs: 'a class with a pet spell' },
    { kind: 'deity', exaltationName: 'X', only: ['TUNARE'] },
    { kind: 'noDonor', block: { kind: 'mixed' } },
    { kind: 'noSeat', exaltationName: 'X' },
    { kind: 'benched', exaltationName: 'X' },
    { kind: 'unplaced', exaltationName: 'X' },
    { kind: 'yours', exaltationName: 'X' }
  ]
  for (const w of whys) assert.doesNotMatch(wantedWarning(w, 'Fam', { classes: ['WAR'], deity: 'RALLOS ZEK' }), /\bor\b/)
})

test('the steps carry the reason to the panel', () => {
  const plan = planBoardFor({ owned: [exaltation(BLOODMOON)], rows: ROWS, loadout: WMS, sockets: [WAIST], wanted: ['improved vampirism'] })
  const [step] = planSteps(plan, [WAIST], [exaltation(BLOODMOON)])
  assert.equal(step.kind, 'wantedMissing')
  assert.equal(step.kind === 'wantedMissing' ? step.why?.kind : null, 'class')
})

// ---- the greyed families ------------------------------------------------------------------------

test('a family is greyed only when NONE of its donors is usable, with the rule they fail', () => {
  const blocks = familyBlocks(ROWS, WMS)
  assert.deepEqual(blocks.get('improved vampirism'), { kind: 'class' })
  assert.deepEqual(blocks.get('string resonance'), { kind: 'benefit', needs: 'BRD' })
  // One SHD-only donor does not grey a family three other donors carry.
  assert.equal(blocks.has('burning affliction'), false)
  // No class and no deity known: nothing is greyed (law 1).
  assert.equal(familyBlocks(ROWS, { classes: [], deity: null }).size, 0)
})

test('the picker lists usable families first, the greyed ones last with "not for <your classes>"', () => {
  const marked = markFamilies(focusFamilies(ROWS), familyBlocks(ROWS, WMS), WMS)
  assert.deepEqual(
    marked.map((f) => [f.name, f.cant ?? '']),
    [
      ['Burning Affliction', ''],
      ['Holy Focus', ''],
      ['Improved Vampirism', 'not for WAR/MNK/SHM'],
      ['String Resonance', 'not for WAR/MNK/SHM']
    ]
  )
  // The level cap is left out of what a family does (it differs by rank).
  assert.equal(marked[0].does, 'Does Burning Affliction')
})

test('a deity-only block reads "not for followers of"', () => {
  const who: Loadout = { classes: ['WAR'], deity: 'CAZIC THULE' }
  const marked = markFamilies(focusFamilies(ROWS), familyBlocks(ROWS, who), who)
  assert.equal(marked.find((f) => f.name === 'Holy Focus')?.cant, 'not for followers of Cazic Thule')
})

// ---- the Wish list pick -------------------------------------------------------------------------

test('the wish pick is the best rank you can use; a tie goes to the one wished, then A to Z', () => {
  const ba = focusDonorsByFamily(ROWS).get('burning affliction') ?? []
  // Zealot Belt is tier 4 but SHD-only, so the pick is a tier 3 one: Alpha before Shissar.
  assert.equal(wishPick(ba, WMS)?.name, 'Alpha Belt')
  assert.equal(wishPick(ba, WMS, new Set(['shissar belt']))?.name, 'Shissar Belt')
  // A SHD may use the tier 4.
  assert.equal(wishPick(ba, { classes: ['SHD'], deity: null })?.name, 'Zealot Belt')
  // A Temporary (summoned) donor is never the pick; one not out in the game yet loses to one that is.
  const temp = { ...donor({ name: 'Summoned: Bracelet', family: 'Burning Affliction', tier: 5 }), flags: ['Temporary'] }
  assert.equal(wishPick([...ba, temp], WMS)?.name, 'Alpha Belt')
  assert.equal(wishPick(ba, WMS, new Set(), (r) => r.name !== 'Alpha Belt')?.name, 'Shissar Belt')
  // No donor usable: no pick.
  assert.equal(wishPick(focusDonorsByFamily(ROWS).get('improved vampirism') ?? [], WMS), null)
})

// ---- the pet's board ----------------------------------------------------------------------------

function petItem(label: string, slot: PetExaltItem['slot'], focus: PetSocket['content'], order = 1): PetExaltItem {
  const cand = { id: `inv:${label}`, label, row: BA_LOW, where: 'On pet', onPet: true, worn: false, proc: null } as PetCandidate
  return { order, slot, cand, tier: 5, known: false, sockets: [{ kind: 'Focus', content: focus, own: null }] }
}

const ownedExaltation = (row: GearRow, worn: boolean | null): OwnedPetExaltation => ({
  id: `gem:${row.key}`,
  name: row.name,
  row,
  where: worn === null ? 'Bag 1, slot 2' : 'Worn',
  host: worn === null ? null : { location: 'Waist', line: 1, item: 'Belt', kind: 'Focus', worn }
})

test("the pet's open Focus sockets are its board; a closed one is not", () => {
  const items = [petItem('Pet Belt', 'WAIST', { state: 'empty' }), petItem('Pet Ring', 'FINGER', { state: 'closed', opensAt: 1 }, 2)]
  const hosts = petFocusHosts(items)
  assert.deepEqual(hosts.map((h) => [h.item, h.slot, h.cellLabel]), [['Pet Belt', 'WAIST', 'pet slot 1']])
})

test('the pet spends loose exaltations and the ones on the pet, never one in force on you', () => {
  const items = [petItem('Pet Belt', 'WAIST', { state: 'noted', exaltation: 'Runed Belt', row: BA_LOW, by: 'hand', at: 0 } as PetSocket['content'])]
  const owned = petOwned([ownedExaltation(BA_HIGH, true), ownedExaltation(BA_HIGH_B, null)], items)
  assert.deepEqual(owned.map((o) => o.name), ['Alpha Belt', 'Runed Belt'])
})

test("the pet's wanted families seat first in your order, and only their steps are listed", () => {
  const items = [petItem('Pet Belt', 'WAIST', { state: 'empty' })]
  const exaltations = [ownedExaltation(BA_HIGH_B, null), ownedExaltation(RESONANCE, null)]
  const steps = petWantedSteps({ items, exaltations, rows: ROWS, loadout: WMS, wanted: ['burning affliction', 'improved vampirism'] })
  assert.equal(steps.length, 2)
  assert.equal(steps[0].kind, 'put')
  assert.equal(steps[0].kind === 'put' ? `${steps[0].exaltationName} -> ${steps[0].item}` : '', 'Alpha Belt -> Pet Belt')
  assert.equal(steps[1].kind === 'wantedMissing' ? steps[1].why?.kind : null, 'noDonor')
  // Nothing wanted: nothing to say on the pet.
  assert.deepEqual(petWantedSteps({ items, exaltations, rows: ROWS, loadout: WMS, wanted: [] }), [])
})

test("a copy your own board's plan puts in your gear is not offered to the pet", () => {
  const items = [petItem('Pet Belt', 'WAIST', { state: 'empty' })]
  const exaltations = [ownedExaltation(BA_HIGH_B, null)]
  const steps = petWantedSteps({ items, exaltations, rows: ROWS, loadout: WMS, wanted: ['burning affliction'], spentByYou: ['Alpha Belt'] })
  assert.equal(steps[0].kind === 'wantedMissing' ? steps[0].why?.kind : null, 'yours')
  assert.equal(wantedWarning({ kind: 'yours', exaltationName: 'Alpha Belt' }, 'Burning Affliction', WMS, 'pet'), 'Not placed: your own layout puts Alpha Belt in your gear')
  // A seat your plan keeps with the copy already in your gear costs the pet nothing.
  assert.deepEqual(petOwned([ownedExaltation(BA_HIGH_B, true), ownedExaltation(BA_HIGH_B, null)], [], ['Alpha Belt']).map((o) => o.name), ['Alpha Belt'])
})
