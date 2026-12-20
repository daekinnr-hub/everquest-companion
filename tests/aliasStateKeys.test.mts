// Per-character renderer state keyed off the engine's `character` snapshot goes through the alias group
// (BRANCH_NOTES "Character aliases"): the alias and the original name give one key, the primary's, and
// state an alias saved under its own name before that still reads.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { activeGroupKnown, aliasKeys, primaryName, savedName, seededForPrimary, withActiveGroup, type AliasAware } from '../src/shared/characterAliases'
import { withAaPick, type AaPicksByCharacter } from '../src/shared/aaRanks'
import { aaPointsWarnKey } from '../src/shared/aaPointsWarn'
import { keptSpeedsKey } from '../src/shared/zoneSize'
import { exportsDotKey } from '../src/shared/outputs/exportsSummary'
import { ownClassPin, type OwnClassPins } from '../src/shared/spellParty'
import { petGearKey } from '../src/shared/pets/petSetup'
import { petSocketsKey } from '../src/shared/pets/petSockets'

/** The attached character as main hands it: Drywrought on oggok, also played as Kaltinril. */
const ACTIVE: AliasAware = { name: 'Kaltinril', server: 'oggok', primary: 'Drywrought', aliases: ['Drywrought', 'Kaltinril'] }
const alias = withActiveGroup({ name: 'Kaltinril', server: 'oggok' }, ACTIVE)
const original = withActiveGroup({ name: 'Drywrought', server: 'oggok' }, ACTIVE)

test('alias keys: the alias and the original name give one key, the primary', () => {
  for (const keyOf of [aaPointsWarnKey, keptSpeedsKey, exportsDotKey, (n: string) => petGearKey('oggok', n), (n: string) => petSocketsKey('oggok', n)]) {
    assert.equal(keyOf(primaryName(alias)), keyOf(primaryName(original)))
    assert.equal(keyOf(primaryName(alias)), keyOf('Drywrought'), "the original's key: what is stored today")
  }
  // A key per stored key: written under the primary, read under the name in play when the primary has none.
  assert.deepEqual(aliasKeys(alias, (n) => petGearKey(alias.server, n)), { key: 'eq.pets.gear.oggok.Drywrought', fallback: 'eq.pets.gear.oggok.Kaltinril' })
  assert.deepEqual(aliasKeys(original, (n) => petGearKey(original.server, n)), { key: 'eq.pets.gear.oggok.Drywrought', fallback: 'eq.pets.gear.oggok.Drywrought' })
})

test('alias keys: state an alias saved under its own name still reads, the primary first', () => {
  const aliasOnly = { Kaltinril: 1 }
  assert.equal(savedName(aliasOnly, alias), 'Kaltinril')
  assert.equal(savedName(aliasOnly, original), 'Drywrought', 'the original never reads the alias entry by its own name alone')
  assert.equal(savedName({ Kaltinril: 1, Drywrought: 2 }, alias), 'Drywrought', "the primary's own entry wins")
  assert.equal(savedName({}, alias), 'Drywrought')
  // A name with no group reads only itself.
  assert.equal(savedName({ Malkil: 1 }, withActiveGroup({ name: 'Malkil', server: 'oggok' }, ACTIVE)), 'Malkil')
})

test('alias keys: AA picks saved under the alias read, and a new pick keeps them under the primary', () => {
  const all: AaPicksByCharacter = { Kaltinril: { 'Innate Strength': 3 } }
  assert.deepEqual(all[savedName(all, alias)], { 'Innate Strength': 3 })
  const next = withAaPick(seededForPrimary(all, alias), primaryName(alias), 'Innate Stamina', 2)
  assert.deepEqual(next.Drywrought, { 'Innate Strength': 3, 'Innate Stamina': 2 })
  assert.deepEqual(next.Kaltinril, { 'Innate Strength': 3 }, 'the alias entry is left as it was: no migration')
  // The primary's own entry is never replaced by the alias's.
  const both: AaPicksByCharacter = { Kaltinril: { a: 1 }, Drywrought: { b: 2 } }
  assert.equal(seededForPrimary(both, alias), both)
})

test('alias keys: class pins saved under the alias read, a cleared primary pin wins', () => {
  const pins: OwnClassPins = { Kaltinril: ['WAR', 'MNK', 'SHM'] }
  assert.deepEqual(ownClassPin(pins, savedName(pins, alias), null), ['WAR', 'MNK', 'SHM'])
  assert.equal(ownClassPin({ ...pins, Drywrought: [] }, savedName({ ...pins, Drywrought: [] }, alias), null), null)
})

test('alias keys: an automatic write waits for main to name the group', () => {
  assert.equal(activeGroupKnown(alias, null), false, 'no attached character yet: the group is unknown')
  assert.equal(activeGroupKnown(alias, ACTIVE), true)
  assert.equal(activeGroupKnown({ name: 'Kaltinril', server: 'freeport' }, ACTIVE), false, 'another server')
  assert.equal(activeGroupKnown({ name: 'Malkil', server: 'oggok' }, ACTIVE), false, 'a name outside the group')
  assert.equal(activeGroupKnown({ name: 'Solo', server: 'oggok' }, { name: 'Solo', server: 'oggok' }), true, 'no group: the name alone')
})

const src = (p: string): string => readFileSync(new URL(`../src/renderer/src/${p}`, import.meta.url), 'utf8')

test('alias keys: every per-character key off the character snapshot goes through useAliasAware', () => {
  for (const p of [
    'features/aa/useAaRanks.ts',
    'features/aa/useAaUnspent.ts',
    'features/gear/gearData.ts',
    'features/spells/LoadoutClasses.tsx',
    'features/pets/keptPetGear.ts',
    'features/pets/usePetSockets.ts',
    'features/maps/useMoveSpeeds.ts',
    'components/ExportsMenu.tsx',
    'features/quests/questItemLogCharacter.ts'
  ]) {
    const s = src(p)
    assert.match(s, /useAliasAware\(/, p)
    assert.doesNotMatch(s, /character\?\.name \?\? ('\*'|null)/, `${p}: a key on the log's own name`)
    assert.doesNotMatch(s, /\$\{c\.server\}\.\$\{c\.name\}/, `${p}: a key on the log's own name`)
  }
  // The automatic writes wait for the group.
  for (const p of ['features/maps/useMoveSpeeds.ts', 'features/pets/keptPetGear.ts', 'features/pets/usePetSockets.ts']) assert.match(src(p), /activeGroupKnown\(/, p)
})
