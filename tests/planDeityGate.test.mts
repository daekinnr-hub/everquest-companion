// DEITY ON THE PLAN AND THE BEST IN SLOT SHEET (hunt 2026-12-11, UP6).
//
// The Character tab's socket advice and the Exaltations browser ask `usability.unusableReasons` with
// the character's deity (`useDeity`); the Plan route, its equip advisory and the BiS row gate asked
// class only, so a Karana follower was sent to farm Scalp of the Ghoul Lord, shown it as a BiS pick
// and told to equip a banked copy. They now ask the same rule. An unknown deity (null, nothing has
// stated one) passes, as everywhere (law 1, `deity.deityFits`).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { GearRow } from '../src/shared/planner/gear'
import { candidatePool, wearable, type PlanCorpora } from '../src/shared/planner/progressionPlan'
import { bisAdmits } from '../src/shared/planner/bisSheet'
import { planDeityHidden } from '../src/shared/planner/planDeityHidden'
import type { GearOwnership, GearOwnershipMap, OwnedFact } from '../src/renderer/src/features/gear/gearOwnership'
import { ownedKeysOf, ownedSide, ownedUpgrades } from '../src/renderer/src/features/plan/planOwned'

function row(over: Partial<GearRow> & Pick<GearRow, 'key' | 'name'>): GearRow {
  return { searchKey: over.name.toLowerCase(), slots: ['CHEST'], classes: [], races: ['ALL'], flags: [], quest: false, playerCrafted: false, stats: {}, effects: [], ...over }
}
function own(over: Partial<Pick<GearOwnership, 'facts' | 'looted' | 'exaltations'>>): GearOwnership {
  const facts = over.facts ?? []
  return { facts, exaltations: 0, owned: facts.length > 0, looted: false, lootedNotInDump: false, ...over }
}
const at = (place: OwnedFact['place'], count = 1): OwnedFact => ({ place, count })

/** The page: HEAD, AC 7, `Dieties: Bertoxxulous Cazic-Thule Innoruuk Rallos Zek Veeshan` (folded keys). */
const SCALP = row({
  key: 'scalp of the ghoul lord',
  name: 'Scalp of the Ghoul Lord',
  slots: ['HEAD'],
  classes: ['WAR', 'CLR', 'SHD'],
  deities: ['BERTOXXULOUS', 'CAZIC THULE', 'INNORUUK', 'RALLOS ZEK', 'VEESHAN'],
  stats: { AC: 7 },
  wikiSources: [{ mob: 'a ghoul lord', zone: 'Lower Guk' }]
})

test('wearable: a Karana follower cannot wear the Scalp; an Innoruuk follower and an unknown deity can', () => {
  assert.equal(wearable(SCALP, ['WAR'], 'KARANA'), false)
  assert.equal(wearable(SCALP, ['WAR'], 'INNORUUK'), true)
  assert.equal(wearable(SCALP, ['WAR'], null), true)
  assert.equal(wearable(SCALP, ['WAR']), true)
  // The class half is unchanged.
  assert.equal(wearable(SCALP, ['WIZ'], 'INNORUUK'), false)
  assert.equal(wearable(SCALP, [], 'INNORUUK'), true)
})

test('the BiS row gate drops the Scalp for a Karana follower only', () => {
  assert.equal(bisAdmits(SCALP, { classes: ['WAR'], deity: 'KARANA' }), false)
  assert.equal(bisAdmits(SCALP, { classes: ['WAR'], deity: 'INNORUUK' }), true)
  assert.equal(bisAdmits(SCALP, { classes: ['WAR'], deity: null }), true)
  assert.equal(bisAdmits(SCALP, { classes: ['WAR'] }), true)
})

test('the Plan route does not send a Karana follower to farm the Scalp', () => {
  const corpora: PlanCorpora = { gear: [SCALP], profiles: new Map(), mobLevel: () => 10, con: () => 'even', owned: new Set(), ownedBestBySlot: new Map() }
  const pool = (deity: string | null): string[] => candidatePool({ classes: ['WAR'], role: 'tank', eraOnly: false, deity }, corpora).map((c) => c.row.name)
  assert.deepEqual(pool('KARANA'), [])
  assert.deepEqual(pool('INNORUUK'), ['Scalp of the Ghoul Lord'])
  assert.deepEqual(pool(null), ['Scalp of the Ghoul Lord'])
})

test('the equip advisory does not tell a Karana follower to equip a banked Scalp', () => {
  const cap = row({ key: 'cloth cap', name: 'Cloth Cap', slots: ['HEAD'], stats: { AC: 1 } })
  const byKey = new Map([SCALP, cap].map((r) => [r.key, r]))
  const map: GearOwnershipMap = new Map([
    [cap.key, own({ facts: [at('equipped')] })],
    [SCALP.key, own({ facts: [at('bank')] })]
  ])
  const keys = ownedKeysOf(map)
  const advise = (deity: string | null): string[] => {
    const scope = { role: 'tank' as const, classes: ['WAR' as const], deity }
    return ownedUpgrades(keys, byKey, ownedSide(keys, byKey, scope), scope).map((u) => u.name)
  }
  assert.deepEqual(advise('KARANA'), [])
  assert.deepEqual(advise('INNORUUK'), ['Scalp of the Ghoul Lord'])
  assert.deepEqual(advise(null), ['Scalp of the Ghoul Lord'])
})

// NOTHING IS HIDDEN WITHOUT A WAY BACK (owner, 2026-12-15): the Plan's Deity chip says how many items it keeps out.
test('the Plan counts what the deity rule alone keeps out: 1 for Karana, 0 for Innoruuk, unknown or the chip off', () => {
  const plain = row({ key: 'plain cap', name: 'Plain Cap', slots: ['HEAD'], classes: ['WAR'], stats: { AC: 3 }, wikiSources: [{ mob: 'a ghoul', zone: 'Lower Guk' }] })
  const corpora: PlanCorpora = { gear: [SCALP, plain], profiles: new Map(), mobLevel: () => 10, con: () => 'even', owned: new Set(), ownedBestBySlot: new Map() }
  const hidden = (deity: string | null): number => planDeityHidden({ classes: ['WAR'], role: 'tank', eraOnly: false, deity }, corpora)
  assert.equal(hidden('KARANA'), 1)
  assert.equal(hidden('INNORUUK'), 0)
  assert.equal(hidden(null), 0, 'unknown, or the chip off (the view passes null): nothing hidden, nothing counted')
  assert.equal(planDeityHidden({ classes: ['WIZ'], role: 'tank', eraOnly: false, deity: 'KARANA' }, corpora), 0, 'a row the class gate refuses is not the deity rule\'s')
})
