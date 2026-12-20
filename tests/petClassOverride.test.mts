// The Pet Den's classes set by hand (Malkil, 2026-12-18: "allow the user to override their
// character's classes by selecting them manually"). The tab runs the shared per-character class pin
// (`useFollowingClasses`, gear/gearData.ts) under its own key, `eq.pets.classes`; the resolution is
// the pure `readClassPin` / `withClassPin` / `withoutClassPin` in gear/areaMemory.ts, pinned here:
// detected vs set by hand, the way back to detection, and one character's pick never reaching
// another's. The last test runs the result through the Pet Den's own inputs (slot count, class rule).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { ClassAbbr } from '../src/shared/classCombo'
import { readClassPin, withClassPin, withoutClassPin, type GearClassPins } from '../src/renderer/src/features/gear/areaMemory'
import { petSlotCount } from '../src/shared/pets/petFacts'
import { petSetup } from '../src/shared/pets/petSetup'
import { movedTo, pickMeansFollow, seenOf, showDetected, withClasses, withSeen, withoutSeen } from '../src/renderer/src/features/pets/petClassPick'

const DETECTED: ClassAbbr[] = ['RNG', 'WIZ', 'MAG']
const malkil = { name: 'Malkil', server: 'legends' }
const twink = { name: 'Twink', server: 'legends' }

test('nothing set by hand: the Pet Den follows the detected loadout, the same array', () => {
  const r = readClassPin(null, malkil, DETECTED)
  assert.equal(r.classes, DETECTED, 'the detected array itself, so memos keyed on it hold')
  assert.equal(r.following, true)
  assert.equal(r.offer, null)
})

test('set by hand: the pick wins over detection and is labelled as such (not following)', () => {
  const pins = withClassPin(null, 'Malkil', ['WAR', 'MNK', 'SHM'])
  const r = readClassPin(pins, malkil, DETECTED)
  assert.deepEqual(r.classes, ['WAR', 'MNK', 'SHM'])
  assert.equal(r.following, false, 'the tab shows "Classes set by hand"')
  assert.deepEqual(r.offer, DETECTED, 'the detected loadout is still known beside it')
  // A pick equal to detection is still a pick: the label stays, nothing is offered.
  const same = readClassPin(withClassPin(null, 'Malkil', ['MAG', 'RNG', 'WIZ']), malkil, DETECTED)
  assert.equal(same.following, false)
  assert.equal(same.offer, null)
  // Picking nothing by hand is a statement too (no classes), not "follow detection".
  const none = readClassPin(withClassPin(null, 'Malkil', []), malkil, DETECTED)
  assert.deepEqual(none.classes, [])
  assert.equal(none.following, false)
})

test('Use detected classes: the pick is removed, so a later loadout swap is read again', () => {
  const pins = withClassPin(null, 'Malkil', ['WAR', 'MNK', 'SHM'])
  const back = withoutClassPin(pins, malkil, 'Malkil')
  assert.equal(back, null, 'nothing left: the stored key is removed')
  const r = readClassPin(back, malkil, DETECTED)
  assert.equal(r.following, true)
  assert.equal(r.classes, DETECTED)
  const swapped: ClassAbbr[] = ['RNG', 'WIZ', 'ENC']
  assert.equal(readClassPin(back, malkil, swapped).classes, swapped, 'detection moves the tab again')
})

test('per character: one character`s pick never reaches another, and a reset keeps the other`s', () => {
  let pins: GearClassPins | null = withClassPin(null, 'Malkil', ['WAR', 'MNK', 'SHM'])
  pins = withClassPin(pins, 'Twink', ['DRU'])
  assert.deepEqual(readClassPin(pins, malkil, DETECTED).classes, ['WAR', 'MNK', 'SHM'])
  assert.deepEqual(readClassPin(pins, twink, DETECTED).classes, ['DRU'])
  const other = { name: 'Fresh', server: 'legends' }
  assert.equal(readClassPin(pins, other, DETECTED).following, true, 'a character with no pick follows detection')
  pins = withoutClassPin(pins, malkil, 'Malkil')
  assert.deepEqual(pins, { Twink: ['DRU'] }, 'only Malkil`s pick goes')
  assert.equal(readClassPin(pins, malkil, DETECTED).following, true)
  assert.deepEqual(readClassPin(pins, twink, DETECTED).classes, ['DRU'])
})

test('an alias reads its primary`s pick, and a reset drops the alias`s own older entry too', () => {
  const alias = { name: 'Malk', server: 'legends', primary: 'Malkil', aliases: ['Malkil', 'Malk'] }
  assert.deepEqual(readClassPin(withClassPin(null, 'Malkil', ['WAR']), alias, DETECTED).classes, ['WAR'])
  // A pick saved under the alias's own name before its key followed the primary still reads...
  const old = withClassPin(null, 'Malk', ['SHM'])
  assert.deepEqual(readClassPin(old, alias, DETECTED).classes, ['SHM'])
  // ...and "Use detected classes" takes it away as well, or the reset would not reset.
  assert.equal(withoutClassPin(old, alias, 'Malkil'), null)
})

test('the hand-set classes move the Pet Den`s own inputs: the slot count and the class rule', () => {
  const byHand = readClassPin(withClassPin(null, 'Malkil', ['WAR', 'MNK', 'SHM']), malkil, DETECTED).classes
  assert.equal(petSlotCount(DETECTED), 7, 'detected RNG/WIZ/MAG: 4 base + MAG 3')
  assert.equal(petSlotCount(byHand), 5, 'set by hand WAR/MNK/SHM: 4 base + SHM 1')
  const rankOf = (): number | undefined => undefined
  assert.deepEqual(petSetup(['shm'], byHand, 50, rankOf).rule.mine, ['WAR', 'MNK', 'SHM'], 'the class rule reads the hand-set classes')
})

// ---- round 2, the owner's answers (2026-12-18) ----

test('"show classes using, and show detected classes only if they differ"', () => {
  assert.equal(showDetected(DETECTED, DETECTED), false, 'following detection: one line')
  assert.equal(showDetected(['MAG', 'RNG', 'WIZ'], DETECTED), false, 'the same classes in another order: no line')
  assert.equal(showDetected(['WAR', 'MNK', 'SHM'], DETECTED), true, 'set by hand to others: Detected shows')
  assert.equal(showDetected(['MAG'], []), false, 'detection knows no loadout: nothing to show')
})

test('an empty pick goes back to the detected classes, like Use detected classes', () => {
  assert.equal(pickMeansFollow([]), true)
  assert.equal(pickMeansFollow(['MAG']), false)
})

test('"always prompt if we detect something different after that point"', () => {
  // The loadout detected when the pick was made is the record; the same detection never asks.
  assert.equal(movedTo(true, DETECTED, DETECTED), null)
  assert.equal(movedTo(true, ['WIZ', 'MAG', 'RNG'], DETECTED), null, 'order does not count as a change')
  // Detection moves: the prompt offers the new classes.
  const swapped: ClassAbbr[] = ['RNG', 'WIZ', 'ENC']
  assert.equal(movedTo(true, DETECTED, swapped), swapped)
  // Nothing detected when the pick was made, a loadout detected since: that is a change too.
  assert.equal(movedTo(true, [], DETECTED), DETECTED)
  // Following detection, no record, or detection lost: nothing to ask.
  assert.equal(movedTo(false, DETECTED, swapped), null)
  assert.equal(movedTo(true, null, swapped), null)
  assert.equal(movedTo(true, DETECTED, []), null)
})

test('Keep mine holds until the NEXT detection change; Use detected forgets the record', () => {
  const swapped: ClassAbbr[] = ['RNG', 'WIZ', 'ENC']
  let seen = withSeen(null, 'Malkil', DETECTED)
  seen = withSeen(seen, 'Twink', ['DRU'])
  assert.equal(movedTo(true, seenOf(seen, 'Malkil'), swapped), swapped, 'asked')
  // Keep mine: the record becomes today's detection, so the same detection asks no more...
  seen = withSeen(seen, 'Malkil', swapped)
  assert.equal(movedTo(true, seenOf(seen, 'Malkil'), swapped), null)
  // ...and the next change asks again.
  const again: ClassAbbr[] = ['RNG', 'WIZ', 'NEC']
  assert.equal(movedTo(true, seenOf(seen, 'Malkil'), again), again)
  // Use detected drops this character's record only.
  assert.deepEqual(withoutSeen(seen, 'Malkil'), { Twink: ['DRU'] })
  assert.equal(withoutSeen(withSeen(null, 'Malkil', DETECTED), 'Malkil'), null, 'nothing left: the key is removed')
})

test('the wanted focus card reads the hand-set classes, the rest of its loadout kept', () => {
  const base = { classes: DETECTED, deity: 'Tunare' }
  assert.equal(withClasses(base, null), base, 'following detection: the same object')
  assert.deepEqual(withClasses(base, ['WAR', 'MNK', 'SHM']), { classes: ['WAR', 'MNK', 'SHM'], deity: 'Tunare' })
})
