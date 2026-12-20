// The dump's C OR the log's `You have completed achievement:` line (src/shared/achievementLog.ts), on
// the owner's real case (2026-12-07): the achievements dump of 2026-12-06 16:33 had Race Unlock - Gnome
// `I` with Eldritch Collective `I`, and the log then printed, at 23:31:39,
//   Your faction standing with Eldritch Collective could not possibly get any better.
//   You have completed achievement: Race Unlock - Gnome
// The engine files the second line in the `achievementLog` module (achievement_log.rs, its cargo tests
// read both lines through the real parser); these tests take that row from there.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  loggedAchievements,
  withLoggedAchievements,
  withLoggedRaceUnlocks,
  type AchievementLogRow
} from '../src/shared/achievementLog'
import { mergeAchievementLog } from '../src/shared/logArchive/mergeAchievementLog'
import { hasMergeRule, mergeModule } from '../src/shared/logArchive/mergeRules'
import { CAPTURED_MODULES } from '../src/shared/logArchive/modules'
import { parseAchievementsDump, raceUnlockClaims } from '../src/shared/outputs/achievements'
import { achievementBook } from '../src/shared/outputs/achievementBook'

/** The owner's dump of 2026-12-06 16:33, its Gnome and Barbarian rows verbatim. */
const DUMP = [
  'Untapped Potential: Races',
  'I\tRace Unlock - Barbarian',
  'I\t\tGet maximum faction with Rogues of the White Rose.',
  'I\tRace Unlock - Gnome',
  'I\t\tGet maximum faction with Eldritch Collective.',
  'C\t\tGet maximum faction with Gem Choppers.',
  'C\t\tGet maximum faction with King Ak`Anon.',
  'I\t\tThis achievement will autocomplete if your character was created as a Gnome.'
].join('\r\n')

/** `[Sun Dec 06 23:31:39 2026] You have completed achievement: Race Unlock - Gnome`, as the module files it. */
const GNOME_LINE: AchievementLogRow = { ts: Date.parse('2026-12-06T23:31:39-09:00'), name: 'Race Unlock - Gnome' }

const dump = parseAchievementsDump(DUMP)

test('the dump alone lists Gnome to earn: the bug as the owner saw it', () => {
  const gnome = raceUnlockClaims(dump).find((c) => c.race === 'Gnome')
  assert.equal(gnome?.complete, false)
  assert.deepEqual(gnome?.factions.map((f) => f.complete), [false, true, true])
})

test('a race the log completed reads complete, and only that race', () => {
  const claims = withLoggedRaceUnlocks(raceUnlockClaims(dump), [GNOME_LINE])
  assert.deepEqual(
    claims.map((c) => [c.race, c.complete]),
    [
      ['Barbarian', false],
      ['Gnome', true]
    ]
  )
  // the faction lines stay as the file printed them; the panel greens them off the race
  assert.deepEqual(claims[1].factions.map((f) => f.complete), [false, true, true])
})

test('the log at any time counts: a completion never un-completes, so the order is no matter', () => {
  const before = { ...GNOME_LINE, ts: Date.parse('2026-12-01T10:00:00-09:00') }
  assert.equal(withLoggedRaceUnlocks(raceUnlockClaims(dump), [before])[1].complete, true)
})

test('no ledger, or one with nothing new, hands back the same claims', () => {
  const claims = raceUnlockClaims(dump)
  assert.equal(withLoggedRaceUnlocks(claims, null), claims)
  assert.equal(withLoggedRaceUnlocks(claims, []), claims)
  assert.equal(withLoggedRaceUnlocks(claims, [{ ts: 1, name: 'Tinkering (50)' }]), claims)
})

test('the join folds case and a trailing period, as the Achievements tab joins names', () => {
  assert.deepEqual([...loggedAchievements([{ ts: 1, name: 'race unlock - GNOME.' }])], ['race unlock - gnome'])
  assert.equal(withLoggedRaceUnlocks(raceUnlockClaims(dump), [{ ts: 1, name: 'race unlock - GNOME' }])[1].complete, true)
})

test('the Achievements tab: the logged achievement reads done, its requirement lines as printed', () => {
  const book = achievementBook(dump)
  const merged = withLoggedAchievements(book, [GNOME_LINE])
  const [barbarian, gnome] = merged.groups[0].achievements
  assert.equal(barbarian.done, false)
  assert.equal(gnome.done, true)
  assert.deepEqual(gnome.components.map((c) => c.done), [false, true, true, false])
  assert.equal(book.groups[0].achievements[1].done, false, 'the dump tree itself is not changed')
  assert.equal(withLoggedAchievements(book, [{ ts: 1, name: 'Tinkering (50)' }]), book)
  assert.equal(withLoggedAchievements(book, null), book)
})

test('across a log archive: older first, an achievement in both kept at its earliest', () => {
  const older: AchievementLogRow[] = [{ ts: 1, name: 'Eldritch Collective' }]
  const newer: AchievementLogRow[] = [GNOME_LINE, { ts: 99, name: 'eldritch collective' }]
  assert.deepEqual(mergeAchievementLog(older, newer), [{ ts: 1, name: 'Eldritch Collective' }, GNOME_LINE])
  assert.equal(mergeAchievementLog({}, []), null)
  assert.equal(mergeAchievementLog([{ ts: 1 }], []), null)
  assert.ok(hasMergeRule('achievementLog'))
  assert.ok(CAPTURED_MODULES.includes('achievementLog'))
  assert.deepEqual(mergeModule('achievementLog', [older], newer).state, [{ ts: 1, name: 'Eldritch Collective' }, GNOME_LINE])
})
